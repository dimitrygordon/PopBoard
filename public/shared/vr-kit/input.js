// Quest 3S input wrapper compatible with PopBoard XRInput (night-sky/ns-input.js) conventions.
// Supports controller laser rays, trigger and hand-pinch select, squeeze, thumbstick with deadzone,
// B/Y secondary buttons, joint-sphere hand visualization, and raycaster hit-testing.

import { VR_HUD_HEX } from "./palette.js";
import { getRegisteredVRRigs, getRegisteredVRRigVersion } from "./comfort.js";
import { installGuardedAnimationLoop } from "./session.js";

const handScratchByThree = new WeakMap();
function getHandScratch(THREE) {
  let s = handScratchByThree.get(THREE);
  if (!s) {
    s = {
      mat4: new THREE.Matrix4(),
      inv: new THREE.Matrix4(),
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
    };
    handScratchByThree.set(THREE, s);
  }
  return s;
}

export const DEFAULT_DEADZONE = 0.2;
export const DEFAULT_RAY_LENGTH = 5;
export const MAX_HAND_JOINTS = 25;
export const SECONDARY_BUTTON_INDEX = 5; // B (right) or Y (left) on Quest Touch controllers
export const RAY_OPACITY = 0.85;
export const HAND_RAY_LENGTH = 5;
export const HAND_RETICLE_RADIUS = 0.012;

function isSceneRoot(obj) {
  return !!obj && (obj.isScene === true || (obj.type === "Scene" && !obj.parent));
}

function isAncestorOf(ancestor, node) {
  let p = node;
  let guard = 0;
  while (p && guard++ < 64) {
    if (p === ancestor) return true;
    p = p.parent;
  }
  return false;
}

/**
 * Find the moving player rig for a camera: walk up from the camera and return the
 * top-most ancestor below the scene root. Returns null when the camera sits directly
 * in the scene (no rig) or is not attached.
 */
export function findCameraRig(camera) {
  if (!camera || !camera.parent) return null;
  let node = camera.parent;
  let guard = 0;
  while (node.parent && !isSceneRoot(node.parent) && guard++ < 64) {
    node = node.parent;
  }
  if (isSceneRoot(node)) return null;
  return node;
}

function findCamerasUnder(root) {
  const cams = [];
  if (!root) return cams;
  if (typeof root.traverse === "function") {
    root.traverse((o) => {
      if (o && o.isCamera && !o.isArrayCamera) cams.push(o);
    });
  } else if (Array.isArray(root.children)) {
    const stack = root.children.slice();
    while (stack.length) {
      const o = stack.pop();
      if (!o) continue;
      if (o.isCamera && !o.isArrayCamera) cams.push(o);
      if (Array.isArray(o.children)) stack.push(...o.children);
    }
  }
  return cams;
}

/** Apply radial/axis deadzone with smooth rescaling to [-1, 1]. */
export function applyDeadzone(value, deadzone = DEFAULT_DEADZONE) {
  const v = Number(value) || 0;
  const dz = Math.max(0, Math.min(0.95, Number(deadzone) || 0));
  const abs = Math.abs(v);
  if (abs < dz) return 0;
  const scaled = (abs - dz) / (1 - dz);
  return Math.sign(v) * Math.min(1, scaled);
}

/** Build an InstancedMesh of small spheres for Quest hand-tracking joints (no rigged hand models). */
export function buildHandJointSpheres(
  THREE,
  { radius = 0.006, color = VR_HUD_HEX.handJoint, maxJoints = MAX_HAND_JOINTS } = {}
) {
  const geo = new THREE.SphereGeometry(radius, 8, 6);
  const mat = new THREE.MeshBasicMaterial({ color });
  const mesh = new THREE.InstancedMesh(geo, mat, maxJoints);
  mesh.count = 0;
  mesh.frustumCulled = false;
  return mesh;
}

/** Update joint-sphere InstancedMesh transforms from a WebXR hand object. */
export function updateHandJointSpheres(THREE, jointsMesh, hand, maxJoints = MAX_HAND_JOINTS) {
  if (!jointsMesh) return 0;
  const jointsMap = hand && hand.joints ? hand.joints : null;
  if (!jointsMap) {
    if (jointsMesh.count !== 0) {
      jointsMesh.count = 0;
      if (jointsMesh.instanceMatrix) jointsMesh.instanceMatrix.needsUpdate = true;
    }
    return 0;
  }

  let hasVisible = false;
  for (const key in jointsMap) {
    const j = jointsMap[key];
    if (j && j.visible) {
      hasVisible = true;
      break;
    }
  }
  if (!hasVisible) {
    if (jointsMesh.count !== 0) {
      jointsMesh.count = 0;
      if (jointsMesh.instanceMatrix) jointsMesh.instanceMatrix.needsUpdate = true;
    }
    return 0;
  }

  const scratch = getHandScratch(THREE);
  const { mat4, inv, pos, quat, scale } = scratch;

  // Joint positions are read in world space. If the joint mesh is parented to a moving
  // rig, convert them into the mesh's local space so the rig transform is not applied twice.
  let toLocal = null;
  const parent = jointsMesh.parent;
  if (
    parent &&
    !isSceneRoot(parent) &&
    typeof jointsMesh.updateWorldMatrix === "function" &&
    jointsMesh.matrixWorld &&
    typeof inv.copy === "function" &&
    typeof inv.invert === "function" &&
    typeof pos.applyMatrix4 === "function"
  ) {
    jointsMesh.updateWorldMatrix(true, false);
    inv.copy(jointsMesh.matrixWorld).invert();
    toLocal = inv;
  }

  let count = 0;
  for (const key in jointsMap) {
    const joint = jointsMap[key];
    if (!joint || !joint.visible) continue;
    if (typeof joint.getWorldPosition === "function") {
      joint.getWorldPosition(pos);
    } else if (joint.position) {
      pos.copy(joint.position);
    }
    if (toLocal) pos.applyMatrix4(toLocal);
    mat4.compose(pos, quat, scale);
    jointsMesh.setMatrixAt(count++, mat4);
    if (count >= maxJoints) break;
  }
  jointsMesh.count = count;
  if (jointsMesh.instanceMatrix) {
    jointsMesh.instanceMatrix.needsUpdate = true;
  }
  return count;
}

/**
 * Quest 3S controller and hand-tracking input manager.
 * Compatible with XRInput callbacks while adding deadzone filtering, B/Y edge detection,
 * squeeze callbacks, raycaster hit-testing, and clean disposal.
 */
export class VRInput {
  constructor(THREE, renderer, scene, callbacks = {}, options = {}) {
    this.THREE = THREE;
    this.renderer = renderer;
    this.scene = scene;
    this.explicitRig = options.rig || null;
    this.camera = options.camera || null;
    this.attachParent = scene;
    this.showHandRay = options.showHandRay !== false;
    this.cb = callbacks || {};
    this.deadzone = options.deadzone !== undefined ? options.deadzone : DEFAULT_DEADZONE;
    this.rayLength = options.rayLength !== undefined ? options.rayLength : DEFAULT_RAY_LENGTH;
    this.maxJoints = options.maxJoints !== undefined ? options.maxJoints : MAX_HAND_JOINTS;
    this.controllerCount = options.controllerCount !== undefined ? options.controllerCount : 2;
    this.ctrl = [];
    this._raycaster = typeof THREE.Raycaster === "function" ? new THREE.Raycaster() : null;
    this._rigSynced = false;
    this._lastRigVersion = -1;
    this._lastSceneChildCount = -1;
    this._lastCameraParent = null;
    installGuardedAnimationLoop(renderer, { label: "input" });

    const rayColor = options.rayColor !== undefined ? options.rayColor : VR_HUD_HEX.ray;
    const knobColor = options.knobColor !== undefined ? options.knobColor : VR_HUD_HEX.ray;
    const jointColor = options.jointColor !== undefined ? options.jointColor : VR_HUD_HEX.handJoint;

    this._rayGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0, 0, -1),
    ]);

    for (let i = 0; i < this.controllerCount; i++) {
      const c = renderer.xr.getController(i);
      const grip = renderer.xr.getControllerGrip(i);
      const hand = renderer.xr.getHand(i);

      const rayMat = new THREE.LineBasicMaterial({ color: rayColor, transparent: true, opacity: RAY_OPACITY });
      const ray = new THREE.Line(this._rayGeo, rayMat);
      ray.scale.z = this.rayLength;
      ray.renderOrder = 50;
      c.add(ray);

      const knobGeo = new THREE.SphereGeometry(0.015, 12, 8);
      const knobMat = new THREE.MeshBasicMaterial({ color: knobColor });
      const knob = new THREE.Mesh(knobGeo, knobMat);
      grip.add(knob);

      const joints = buildHandJointSpheres(THREE, { color: jointColor, maxJoints: this.maxJoints });

      // Hand-tracking aim cursor (CC-1): gold dot with a parchment ring at the ray hit,
      // or at the end of the ray when nothing is hit. Hidden for controllers.
      let reticle = null;
      let reticleDot = null;
      let reticleRing = null;
      if (typeof THREE.Group === "function" && typeof THREE.RingGeometry === "function") {
        reticle = new THREE.Group();
        const dotColor = options.cursorColor !== undefined ? options.cursorColor : VR_HUD_HEX.cursorDot;
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(HAND_RETICLE_RADIUS, 12, 8),
          new THREE.MeshBasicMaterial({ color: dotColor, depthTest: false })
        );
        reticleDot = dot;
        reticleRing = new THREE.Mesh(
          new THREE.RingGeometry(HAND_RETICLE_RADIUS * 1.5, HAND_RETICLE_RADIUS * 2.1, 24),
          new THREE.MeshBasicMaterial({
            color: VR_HUD_HEX.cursorRing !== undefined ? VR_HUD_HEX.cursorRing : 0xf4efe6,
            side: THREE.DoubleSide,
            depthTest: false,
            transparent: true,
            opacity: 0.9,
          })
        );
        dot.renderOrder = 52;
        reticleRing.renderOrder = 51;
        reticle.add(dot, reticleRing);
        reticle.visible = false;
        reticle.name = "vr-kit-hand-reticle";
        c.add(reticle);
        reticle.position.set(0, 0, -this.rayLength);
      }

      const st = {
        index: i,
        c,
        grip,
        hand,
        ray,
        rayMat,
        knob,
        knobGeo,
        knobMat,
        joints,
        reticle,
        reticleDot,
        reticleRing,
        reticleDistance: this.rayLength,
        _rayOrigin: new THREE.Vector3(),
        _rayDir: new THREE.Vector3(0, 0, -1),
        _ray: null,
        source: null,
        handInput: false,
        selecting: false,
        squeezing: false,
        secondaryWas: false,
        listeners: [],
      };

      const on = (target, type, fn) => {
        target.addEventListener(type, fn);
        st.listeners.push([target, type, fn]);
      };

      on(c, "connected", (e) => {
        const src = e && e.data ? e.data : null;
        st.source = src;
        st.handInput = !!(src && src.hand);
        // CC-1: hand-tracking pinch still raycasts through this controller, so keep a
        // visible aim ray for hands too. Controllers are unchanged.
        ray.visible = st.handInput ? this.showHandRay : true;
        knob.visible = !st.handInput;
        if (st.reticle) st.reticle.visible = st.handInput && this.showHandRay;
        this.syncRigParent(true);
        if (typeof this.cb.onConnect === "function") this.cb.onConnect(i, src);
      });

      on(c, "disconnected", () => {
        st.source = null;
        st.handInput = false;
        st.selecting = false;
        st.squeezing = false;
        st.secondaryWas = false;
        ray.visible = false;
        knob.visible = false;
        if (st.reticle) st.reticle.visible = false;
        joints.count = 0;
        if (typeof this.cb.onDisconnect === "function") this.cb.onDisconnect(i);
      });

      on(c, "selectstart", () => {
        st.selecting = true;
        this.setPinchVisual(st, true);
        if (typeof this.cb.onSelectStart === "function") {
          this.cb.onSelectStart(i, this.rayOf(i), st.source);
        }
      });

      on(c, "selectend", () => {
        st.selecting = false;
        this.setPinchVisual(st, false);
        if (typeof this.cb.onSelectEnd === "function") {
          this.cb.onSelectEnd(i, this.rayOf(i), st.source);
        }
      });

      on(c, "squeezestart", () => {
        st.squeezing = true;
        if (typeof this.cb.onSqueezeStart === "function") {
          this.cb.onSqueezeStart(i, this.rayOf(i), st.source);
        }
      });

      on(c, "squeezeend", () => {
        st.squeezing = false;
        if (typeof this.cb.onSqueezeEnd === "function") {
          this.cb.onSqueezeEnd(i, this.rayOf(i), st.source);
        }
      });

      st._ray = { origin: st._rayOrigin, dir: st._rayDir };
      scene.add(c, grip, hand);
      this.ctrl.push(st);
    }
    this.syncRigParent(true);
  }

  /** Pinch-pressed state for hand rays: gold ray and a larger reticle ring while pinching. */
  setPinchVisual(st, pressed) {
    if (!st || !st.handInput) return;
    if (st.rayMat && st.rayMat.color && typeof st.rayMat.color.set === "function") {
      const gold = VR_HUD_HEX.cursorDot !== undefined ? VR_HUD_HEX.cursorDot : 0xe6a82e;
      const base = VR_HUD_HEX.ray;
      st.rayMat.color.set(pressed ? gold : base);
    }
    if (st.reticle) st.reticle.scale.setScalar(pressed ? 1.35 : 1);
  }

  /**
   * Resolve the object controllers, grips, hands and joint spheres should follow.
   * Priority: explicit options.rig, a rig registered by createVRComfort, the camera's rig
   * (options.camera or a camera found under the passed parent), else the passed parent.
   */
  resolveAttachParent() {
    const root = this.scene;
    if (!root) return root;
    if (this.explicitRig) return this.explicitRig;

    if (this.camera) {
      const rig = findCameraRig(this.camera);
      if (rig && (rig === root || isAncestorOf(root, rig))) return rig;
      if (this.camera.parent === root) return root;
    }

    for (const rig of getRegisteredVRRigs()) {
      if (!rig) continue;
      if (rig === root) return root;
      if (isAncestorOf(root, rig)) return rig;
    }

    const cams = findCamerasUnder(root);
    for (const cam of cams) {
      const rig = findCameraRig(cam);
      if (rig && rig !== root && isAncestorOf(root, rig)) return rig;
    }
    return root;
  }

  /** Guard against attaching controllers beneath themselves (would create a scene cycle). */
  _isControllerDescendant(target) {
    for (const st of this.ctrl) {
      if (
        isAncestorOf(st.c, target) ||
        isAncestorOf(st.grip, target) ||
        isAncestorOf(st.hand, target) ||
        isAncestorOf(st.joints, target)
      ) {
        return true;
      }
    }
    return false;
  }

  /** Re-parent controllers, grips, hands and joints if the rig changed or appeared later. */
  syncRigParent(force = false) {
    const root = this.scene;
    const regVer = getRegisteredVRRigVersion();
    const childCount = root && Array.isArray(root.children) ? root.children.length : -1;
    const camParent = this.camera ? this.camera.parent : null;
    const st0 = this.ctrl[0];
    const attachedOk = !st0 || st0.c.parent === undefined || st0.c.parent === this.attachParent;

    if (
      !force &&
      this._rigSynced &&
      attachedOk &&
      regVer === this._lastRigVersion &&
      childCount === this._lastSceneChildCount &&
      camParent === this._lastCameraParent
    ) {
      return this.attachParent;
    }

    this._lastRigVersion = regVer;
    this._lastSceneChildCount = childCount;
    this._lastCameraParent = camParent;
    this._rigSynced = true;

    const target = this.resolveAttachParent();
    if (!target || typeof target.add !== "function" || this._isControllerDescendant(target)) {
      return this.attachParent;
    }
    if (target === this.attachParent && attachedOk) {
      return target;
    }
    for (const st of this.ctrl) {
      target.add(st.c, st.grip, st.hand, st.joints);
    }
    this.attachParent = target;
    this._lastSceneChildCount = root && Array.isArray(root.children) ? root.children.length : -1;
    return target;
  }

  /** The object controllers are currently attached to (rig or scene). */
  getAttachParent() {
    return this.attachParent;
  }

  /** World-space origin and forward direction for controller i (reuses scratch vectors). */
  rayOf(i) {
    const st = this.ctrl[i];
    const c = st.c;
    st._rayOrigin.setFromMatrixPosition(c.matrixWorld);
    st._rayDir.set(0, 0, -1).transformDirection(c.matrixWorld);
    return st._ray;
  }

  /** Set laser ray length for controller i. */
  setRayLength(i, len) {
    if (this.ctrl[i] && this.ctrl[i].ray) {
      this.ctrl[i].ray.scale.z = len;
    }
  }

  /** Intersect a controller ray against world-space panels or 3D grab targets. */
  hitTest(ray, targets, raycaster = this._raycaster) {
    if (!ray || !targets || !targets.length || !raycaster) return [];
    raycaster.set(ray.origin, ray.dir);
    return raycaster.intersectObjects(targets, true);
  }

  /** Poll connected controllers each frame for hover, thumbstick axes, B/Y buttons, and hand joints. */
  update(dt = 0) {
    this.syncRigParent();
    for (let i = 0; i < this.ctrl.length; i++) {
      const st = this.ctrl[i];
      if (!st.source) continue;

      const ray = this.rayOf(i);
      if (typeof this.cb.onHover === "function") {
        this.cb.onHover(i, ray);
      }

      const gp = st.source.gamepad;
      if (gp) {
        const axes = gp.axes || [];
        const rawX = axes.length >= 4 ? axes[2] : (axes[0] || 0);
        const rawY = axes.length >= 4 ? axes[3] : (axes[1] || 0);
        const x = applyDeadzone(rawX, this.deadzone);
        const y = applyDeadzone(rawY, this.deadzone);
        if (typeof this.cb.onThumbstick === "function") {
          this.cb.onThumbstick(i, { x, y, rawX, rawY }, dt, st.source);
        }

        const btn = gp.buttons && gp.buttons[SECONDARY_BUTTON_INDEX];
        const pressed = !!(btn && btn.pressed);
        if (pressed && !st.secondaryWas) {
          if (typeof this.cb.onSecondaryButton === "function") {
            this.cb.onSecondaryButton(i, st.source.handedness || "none", st.source);
          }
          if (typeof this.cb.onTogglePanel === "function") {
            this.cb.onTogglePanel(i);
          }
        }
        st.secondaryWas = pressed;
      }

      if (st.hand) {
        updateHandJointSpheres(this.THREE, st.joints, st.hand, this.maxJoints);
      }
      if (st.handInput && st.reticle) this.updateHandReticle(i);
    }
  }

  /**
   * Place the hand reticle at the nearest hit among registered targets, or at the ray end.
   * Targets come from options.reticleTargets (array or function returning an array).
   */
  updateHandReticle(i, targets = null) {
    const st = this.ctrl[i];
    if (!st || !st.reticle) return;
    let dist = this.rayLength;
    let list = targets;
    if (!list && typeof this.cb.getReticleTargets === "function") list = this.cb.getReticleTargets();
    if (Array.isArray(list) && list.length) {
      const hits = this.hitTest(this.rayOf(i), list);
      if (hits && hits.length && Number.isFinite(hits[0].distance)) dist = hits[0].distance;
    }
    st.reticleDistance = dist;
    st.reticle.position.set(0, 0, -dist);
    // Keep the ring facing the ray origin.
  }

  /** Remove listeners, scene objects, and GPU resources. */
  dispose() {
    for (const st of this.ctrl) {
      for (const [target, type, fn] of st.listeners) {
        if (typeof target.removeEventListener === "function") {
          target.removeEventListener(type, fn);
        }
      }
      st.listeners.length = 0;

      for (const obj of [st.c, st.grip, st.hand, st.joints]) {
        if (!obj) continue;
        const parent = obj.parent || this.attachParent || this.scene;
        if (parent && typeof parent.remove === "function") parent.remove(obj);
        else if (this.scene && typeof this.scene.remove === "function") this.scene.remove(obj);
      }
      if (st.reticle) {
        st.c && typeof st.c.remove === "function" && st.c.remove(st.reticle);
      }
      st.reticleDot && st.reticleDot.geometry && st.reticleDot.geometry.dispose && st.reticleDot.geometry.dispose();
      st.reticleDot && st.reticleDot.material && st.reticleDot.material.dispose && st.reticleDot.material.dispose();
      st.reticleRing && st.reticleRing.geometry && st.reticleRing.geometry.dispose && st.reticleRing.geometry.dispose();
      st.reticleRing && st.reticleRing.material && st.reticleRing.material.dispose && st.reticleRing.material.dispose();
      st.rayMat && st.rayMat.dispose && st.rayMat.dispose();
      st.knobGeo && st.knobGeo.dispose && st.knobGeo.dispose();
      st.knobMat && st.knobMat.dispose && st.knobMat.dispose();
      st.joints && st.joints.geometry && st.joints.geometry.dispose && st.joints.geometry.dispose();
      st.joints && st.joints.material && st.joints.material.dispose && st.joints.material.dispose();
    }
    this._rayGeo && this._rayGeo.dispose && this._rayGeo.dispose();
    this.ctrl.length = 0;
  }
}

export { VRInput as XRInputAdapter };
