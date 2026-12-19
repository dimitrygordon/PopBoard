// Quest 3S input wrapper compatible with PopBoard XRInput (night-sky/ns-input.js) conventions.
// Supports controller laser rays, trigger and hand-pinch select, squeeze, thumbstick with deadzone,
// B/Y secondary buttons, joint-sphere hand visualization, and raycaster hit-testing.

import { VR_HUD_HEX } from "./palette.js";

export const DEFAULT_DEADZONE = 0.2;
export const DEFAULT_RAY_LENGTH = 5;
export const MAX_HAND_JOINTS = 25;
export const SECONDARY_BUTTON_INDEX = 5; // B (right) or Y (left) on Quest Touch controllers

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
  const joints = hand && hand.joints ? Object.values(hand.joints) : [];
  const mat4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3(1, 1, 1);

  let count = 0;
  for (const joint of joints) {
    if (!joint || !joint.visible) continue;
    if (typeof joint.getWorldPosition === "function") {
      joint.getWorldPosition(pos);
    } else if (joint.position) {
      pos.copy(joint.position);
    }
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
    this.cb = callbacks || {};
    this.deadzone = options.deadzone !== undefined ? options.deadzone : DEFAULT_DEADZONE;
    this.rayLength = options.rayLength !== undefined ? options.rayLength : DEFAULT_RAY_LENGTH;
    this.maxJoints = options.maxJoints !== undefined ? options.maxJoints : MAX_HAND_JOINTS;
    this.controllerCount = options.controllerCount !== undefined ? options.controllerCount : 2;
    this.ctrl = [];
    this._raycaster = typeof THREE.Raycaster === "function" ? new THREE.Raycaster() : null;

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

      const rayMat = new THREE.LineBasicMaterial({ color: rayColor, transparent: true, opacity: 0.65 });
      const ray = new THREE.Line(this._rayGeo, rayMat);
      ray.scale.z = this.rayLength;
      ray.renderOrder = 50;
      c.add(ray);

      const knobGeo = new THREE.SphereGeometry(0.015, 12, 8);
      const knobMat = new THREE.MeshBasicMaterial({ color: knobColor });
      const knob = new THREE.Mesh(knobGeo, knobMat);
      grip.add(knob);

      const joints = buildHandJointSpheres(THREE, { color: jointColor, maxJoints: this.maxJoints });
      scene.add(joints);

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
        ray.visible = !st.handInput;
        knob.visible = !st.handInput;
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
        joints.count = 0;
        if (typeof this.cb.onDisconnect === "function") this.cb.onDisconnect(i);
      });

      on(c, "selectstart", () => {
        st.selecting = true;
        if (typeof this.cb.onSelectStart === "function") {
          this.cb.onSelectStart(i, this.rayOf(i), st.source);
        }
      });

      on(c, "selectend", () => {
        st.selecting = false;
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

      scene.add(c, grip, hand);
      this.ctrl.push(st);
    }
  }

  /** World-space origin and forward direction for controller i. */
  rayOf(i) {
    const T = this.THREE;
    const c = this.ctrl[i].c;
    const origin = new T.Vector3().setFromMatrixPosition(c.matrixWorld);
    const dir = new T.Vector3(0, 0, -1).transformDirection(c.matrixWorld);
    return { origin, dir };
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
    }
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

      if (this.scene && typeof this.scene.remove === "function") {
        this.scene.remove(st.c, st.grip, st.hand, st.joints);
      }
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
