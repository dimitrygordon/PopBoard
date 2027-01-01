// Three.js r170 WebXR scene for Mechanics Playground VR (#39).
// Uses ONLY vendored Three.js r170, vendored Planck.js, and public/shared/vr-kit/.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  VR_HUD_PALETTE,
  hexToInt,
  createVRSession,
  createVRComfort,
  VRInput
} from "../../shared/vr-kit/index.js";
import {
  VR_MECHANICS_CONSTANTS,
  VR_MATERIAL_STYLE,
  VR_PRESET_LIST,
  VR_GRAVITY_LIST,
  createVRMechanicsSim,
  physicsToShadowbox,
  shadowboxToPhysics
} from "./mpv-vr-sync.js";
import { createMechanicsHUD } from "./mpv-vr-hud.js";

const PRESET_SHORT = {
  "friction": "Friction 35 deg",
  "incline": "Incline 30d",
  "pulley": "Atwood 3v1",
  "lever-catapult": "Lever/Catap",
  "rube": "Rube Chain",
  "sandbox": "Sandbox"
};

const MATERIAL_ORDER = ["ice", "wood", "rubber"];
const VECTOR_COLORS = {
  gravity:  hexToInt("#E69F00"),
  normal:   hexToInt("#56B4E9"),
  friction: hexToInt("#D55E00"),
  tension:  hexToInt("#CC79A7"),
  velocity: hexToInt("#7CE8E0"),
  applied:  hexToInt("#E6B84C")
};

export function mountMechanicsVR({ xrsim = false, onExit = null } = {}) {
  const planck = globalThis.planck;
  if (!planck || typeof planck.World !== "function") {
    throw new Error("[mpv-vr] Vendored Planck.js is not loaded on window.planck.");
  }

  // Fullscreen overlay container for WebXR / ?xrsim=1 preview
  const overlay = document.createElement("div");
  overlay.className = "mpv-vr-overlay";
  overlay.style.cssText =
    "position:fixed;inset:0;z-index:9990;background:#060A14;display:block;overflow:hidden;";
  document.body.appendChild(overlay);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.xr.enabled = true;
  if ("SRGBColorSpace" in THREE) renderer.outputColorSpace = THREE.SRGBColorSpace;
  overlay.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(hexToInt("#060A14"));

  const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.05, 40);
  const rig = new THREE.Group();
  rig.name = "MechanicsVRRig";
  rig.add(camera);
  scene.add(rig);

  // Lighting: warm key + cool fill + subtle ambient (zero dynamic shadows for Quest 3S 72+ Hz)
  scene.add(new THREE.AmbientLight(0xdbe8ff, 0.75));
  const keyLight = new THREE.DirectionalLight(0xfff4df, 1.15);
  keyLight.position.set(1.6, 2.8, 2.2);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x7ce8e0, 0.45);
  rimLight.position.set(-2.0, 1.6, -1.8);
  scene.add(rimLight);

  // Observatory floor disc + brass-and-glass shadowbox tabletop frame
  const floorGeo = new THREE.CircleGeometry(4.5, 32);
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.92, metalness: 0.08 });
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  scene.add(floorMesh);

  let posture = "seated";
  let viewMode = "front";
  const origin = { x: 0, y: 1.05, z: -0.98 };

  const dioramaRoot = new THREE.Group();
  dioramaRoot.name = "MechanicsDiorama";
  scene.add(dioramaRoot);

  // Shadowbox frame (1.20 m x 0.80 m x 0.12 m)
  const frameGroup = new THREE.Group();
  const frameMat = new THREE.MeshStandardMaterial({ color: hexToInt("#E6B84C"), roughness: 0.35, metalness: 0.65 });
  const backMat = new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.85, metalness: 0.1 });
  const W = VR_MECHANICS_CONSTANTS.SHADOWBOX_WIDTH;
  const H = VR_MECHANICS_CONSTANTS.SHADOWBOX_HEIGHT;
  const D = VR_MECHANICS_CONSTANTS.EXTRUSION_DEPTH;
  const barT = 0.024;

  const backPlate = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.014), backMat);
  backPlate.position.set(0, 0, -D * 0.55);
  frameGroup.add(backPlate);

  const topBar = new THREE.Mesh(new THREE.BoxGeometry(W + barT * 2, barT, D + 0.03), frameMat);
  topBar.position.set(0, H * 0.5 + barT * 0.5, 0);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(W + barT * 2, barT, D + 0.03), frameMat);
  botBar.position.set(0, -H * 0.5 - barT * 0.5, 0);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barT, H, D + 0.03), frameMat);
  leftBar.position.set(-W * 0.5 - barT * 0.5, 0, 0);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barT, H, D + 0.03), frameMat);
  rightBar.position.set(W * 0.5 + barT * 0.5, 0, 0);
  frameGroup.add(topBar, botBar, leftBar, rightBar);

  // Subtle brass pedestal stand under shadowbox
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.06, 0.16, 0.62, 16),
    new THREE.MeshStandardMaterial({ color: 0x1d2432, roughness: 0.6, metalness: 0.4 })
  );
  pedestal.position.set(0, -H * 0.5 - 0.32, -0.02);
  frameGroup.add(pedestal);
  dioramaRoot.add(frameGroup);

  // Instanced meshes for extruded 3D bodies (keeps draw calls <= 35)
  const MAX_INST = VR_MECHANICS_CONSTANTS.MAX_BODIES;
  const boxGeo = new THREE.BoxGeometry(1, 1, D);
  const boxMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.42, metalness: 0.15 });
  const boxInst = new THREE.InstancedMesh(boxGeo, boxMat, MAX_INST);
  boxInst.count = 0;
  boxInst.frustumCulled = false;
  dioramaRoot.add(boxInst);

  const cylGeo = new THREE.CylinderGeometry(1, 1, D, 20);
  cylGeo.rotateX(Math.PI / 2);
  const cylMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.35, metalness: 0.22 });
  const cylInst = new THREE.InstancedMesh(cylGeo, cylMat, MAX_INST);
  cylInst.count = 0;
  cylInst.frustumCulled = false;
  dioramaRoot.add(cylInst);

  // Wedge pool (static triangular ramps extruded in Z)
  const wedgeGroup = new THREE.Group();
  dioramaRoot.add(wedgeGroup);
  const wedgeCache = new Map();

  // Joint connector struts (instanced cylinders)
  const jointGeo = new THREE.CylinderGeometry(0.008, 0.008, 1, 8);
  const jointMat = new THREE.MeshStandardMaterial({ color: hexToInt("#94A3B8"), roughness: 0.4, metalness: 0.5 });
  const jointInst = new THREE.InstancedMesh(jointGeo, jointMat, VR_MECHANICS_CONSTANTS.MAX_JOINTS);
  jointInst.count = 0;
  jointInst.frustumCulled = false;
  dioramaRoot.add(jointInst);

  // Force vector arrows (instanced shafts + cones)
  const MAX_VECS = 48;
  const vecShaftGeo = new THREE.CylinderGeometry(0.006, 0.006, 1, 8);
  vecShaftGeo.translate(0, 0.5, 0);
  const vecMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const vecShaftInst = new THREE.InstancedMesh(vecShaftGeo, vecMat, MAX_VECS);
  vecShaftInst.count = 0;
  vecShaftInst.frustumCulled = false;
  dioramaRoot.add(vecShaftInst);

  const vecHeadGeo = new THREE.ConeGeometry(0.016, 0.04, 8);
  const vecHeadInst = new THREE.InstancedMesh(vecHeadGeo, vecMat, MAX_VECS);
  vecHeadInst.count = 0;
  vecHeadInst.frustumCulled = false;
  dioramaRoot.add(vecHeadInst);

  // Comfort fade-blink overlay sphere attached to camera
  const blinkMat = new THREE.MeshBasicMaterial({
    color: hexToInt("#060A14"),
    transparent: true,
    opacity: 0,
    depthTest: false,
    side: THREE.BackSide
  });
  const blinkSphere = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), blinkMat);
  blinkSphere.renderOrder = 999;
  blinkSphere.visible = false;
  camera.add(blinkSphere);

  let blinkPhase = null;
  function triggerFadeBlink(onMidpoint) {
    blinkPhase = { start: performance.now(), half: 150, swapped: false, onMidpoint };
    blinkSphere.visible = true;
  }

  // Simulation state
  const vrSim = createVRMechanicsSim(planck, "friction");
  let presetIndex = 0;
  let gravityIndex = 0;
  let materialIndex = 0;

  function activePresetMeta() {
    return VR_PRESET_LIST[presetIndex] || VR_PRESET_LIST[0];
  }

  function applyOrigin() {
    origin.y = posture === "standing" ? 1.20 : 1.05;
    dioramaRoot.position.set(origin.x, origin.y, origin.z);
    hud.placeAroundOrigin(origin);
    if (xrsim) {
      if (viewMode === "depth") {
        camera.position.set(0.65, origin.y + 0.16, 1.18);
      } else {
        camera.position.set(0, origin.y + 0.08, 1.32);
      }
      camera.lookAt(0, origin.y + 0.02, origin.z);
      fitXrsimPreviewCamera();
    }
  }
  const previewCorner = new THREE.Vector3();
  const previewBack = new THREE.Vector3();
  function hudMeshesFit(margin = 0.96) {
    camera.updateWorldMatrix(true, false);
    const meshes = [];
    hud.group.traverse((obj) => {
      if (obj.isMesh && obj.geometry && obj.geometry.attributes && obj.geometry.attributes.position) {
        meshes.push(obj);
      }
    });
    for (const mesh of meshes) {
      mesh.updateWorldMatrix(true, false);
      const pos = mesh.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        previewCorner.fromBufferAttribute(pos, i);
        mesh.localToWorld(previewCorner);
        previewCorner.project(camera);
        if (Math.abs(previewCorner.x) > margin || Math.abs(previewCorner.y) > margin) return false;
      }
    }
    return true;
  }
  function fitXrsimPreviewCamera() {
    if (!xrsim) return;
    const basePos = camera.position.clone();
    const dolly = (dist) => {
      camera.position.copy(basePos);
      camera.getWorldDirection(previewBack);
      camera.position.addScaledVector(previewBack, -dist);
      camera.updateWorldMatrix(true, false);
    };
    if (hudMeshesFit()) return;
    let lo = 0;
    let hi = 0.5;
    while (hi < 10) {
      dolly(hi);
      if (hudMeshesFit()) break;
      hi *= 1.6;
    }
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      dolly(mid);
      if (hudMeshesFit()) hi = mid;
      else lo = mid;
    }
    dolly(hi);
  }


  function syncConsoleUI() {
    const snap = vrSim.snapshot();
    const pMeta = activePresetMeta();
    const gMeta = VR_GRAVITY_LIST[gravityIndex] || VR_GRAVITY_LIST[0];
    const mStyle = VR_MATERIAL_STYLE[vrSim.getMaterial()] || VR_MATERIAL_STYLE.ice;
    hud.updateConsole({
      paused: snap.paused,
      presetShort: PRESET_SHORT[pMeta.id] || pMeta.id,
      gravityLabel: gMeta.label,
      materialLabel: mStyle.label,
      airDrag: vrSim.getAirDrag(),
      showVectors: vrSim.getShowVectors(),
      viewMode,
      posture
    });
  }

  function clearWedgeCache() {
    for (const mesh of wedgeCache.values()) {
      wedgeGroup.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    wedgeCache.clear();
  }

  function handleAction(actionId) {
    if (actionId === "playPause") {
      const snap = vrSim.snapshot();
      vrSim.sim.setPaused(!snap.paused);
    } else if (actionId === "reset") {
      clearWedgeCache();
      vrSim.loadPreset(activePresetMeta().id);
    } else if (actionId === "preset") {
      presetIndex = (presetIndex + 1) % VR_PRESET_LIST.length;
      clearWedgeCache();
      vrSim.loadPreset(activePresetMeta().id);
      vrSim.sim.setGravity(VR_GRAVITY_LIST[gravityIndex].g);
    } else if (actionId === "gravity") {
      gravityIndex = (gravityIndex + 1) % VR_GRAVITY_LIST.length;
      vrSim.sim.setGravity(VR_GRAVITY_LIST[gravityIndex].g);
    } else if (actionId === "spawnBox") {
      vrSim.spawnPart("box");
    } else if (actionId === "spawnBall") {
      vrSim.spawnPart("ball");
    } else if (actionId === "material") {
      materialIndex = (materialIndex + 1) % MATERIAL_ORDER.length;
      vrSim.setMaterial(MATERIAL_ORDER[materialIndex]);
    } else if (actionId === "airDrag") {
      vrSim.setAirDragEnabled(!vrSim.getAirDrag());
    } else if (actionId === "vectors") {
      vrSim.setVectorsVisible(!vrSim.getShowVectors());
    } else if (actionId === "view") {
      triggerFadeBlink(() => {
        viewMode = viewMode === "front" ? "depth" : "front";
        if (!xrsim) {
          rig.position.set(viewMode === "depth" ? 0.52 : 0, 0, viewMode === "depth" ? -0.18 : 0);
          rig.rotation.y = viewMode === "depth" ? 0.42 : 0;
        }
        applyOrigin();
        syncConsoleUI();
      });
      return;
    } else if (actionId === "posture") {
      posture = posture === "seated" ? "standing" : "seated";
      applyOrigin();
    } else if (actionId === "recenter") {
      comfort.resetHeight();
      applyOrigin();
    }
    syncConsoleUI();
    telemetryDirty = true;
  }

  const hud = createMechanicsHUD(THREE, { onAction: handleAction });
  scene.add(hud.group);

  // Comfort + VRInput + Session (build rig BEFORE setSession!)
  const comfort = createVRComfort({ rig, camera });
  const vrInput = new VRInput(THREE, renderer, rig, {
    onSelectStart: (idx) => {
      const hit = vrInput.intersect(idx, hud.getInteractiveMeshes());
      if (hit) {
        const clicked = hud.handleRaycastHit(hit, true);
        if (clicked) vrInput.haptic(idx, 0.25, 20);
      }
    },
    onSecondaryPress: () => hud.setVisible(!hud.isVisible())
  });
  const sessionController = createVRSession({
    renderer,
    rig,
    scene,
    onSessionStart: () => {
      syncConsoleUI();
    },
    onSessionEnd: () => {
      if (!xrsim) dispose();
    }
  });

  // Preview mode status & exit pill for ?xrsim=1
  if (xrsim) {
    const bar = document.createElement("div");
    bar.style.cssText =
      "position:fixed;top:12px;left:12px;z-index:9998;display:flex;gap:8px;align-items:center;" +
      "background:#111827;border:2px solid #56B4E9;border-radius:999px;padding:6px 14px;" +
      "color:#F3EAD6;font:600 14px/1.2 system-ui,sans-serif;";
    const exitStyle = document.createElement("style");
    exitStyle.textContent =
      ".vr-kit-exit-preview{display:none!important;}" +
      ".mpv-vr-exit-btn,.mpv-vr-exit-btn:hover,.mpv-vr-exit-btn:focus{" +
      "background:#2A1B18!important;color:#F4EFE6!important;border:3px solid #D55E00!important;outline:none;}";
    overlay.appendChild(exitStyle);
    bar.innerHTML = "<span>Mechanics Playground</span>";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "mpv-vr-exit-btn";
    closeBtn.textContent = "Exit VR Preview";
    closeBtn.style.cssText =
      "background:#2A1B18;color:#F4EFE6;border:3px solid #D55E00;border-radius:999px;" +
      "min-height:44px;padding:10px 18px;font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;";
    closeBtn.addEventListener("click", () => dispose());
    bar.appendChild(closeBtn);
    overlay.appendChild(bar);
  }

  // Initial sync & placement
  applyOrigin();
  syncConsoleUI();
  let telemetryDirty = true;
  let lastTelemetryAt = 0;

  // Frame-time governor (rolling 30-frame JS time)
  const frameTimes = [];
  let reduceDecorative = false;

  // Reusable Three.js scratch objects (zero per-frame allocations)
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  const upVec = new THREE.Vector3(0, 1, 0);
  const dirVec = new THREE.Vector3();
  const quatTmp = new THREE.Quaternion();

  function getOrCreateWedgeMesh(body, scale) {
    let mesh = wedgeCache.get(body.id);
    if (mesh) return mesh;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(body.run * scale, 0);
    shape.lineTo(body.run * scale, body.rise * scale);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: D, bevelEnabled: false });
    geo.translate(0, 0, -D * 0.5);
    const matStyle = VR_MATERIAL_STYLE[body.material] || VR_MATERIAL_STYLE.custom;
    const mat = new THREE.MeshStandardMaterial({
      color: hexToInt(matStyle.color),
      roughness: 0.5,
      metalness: 0.15
    });
    mesh = new THREE.Mesh(geo, mat);
    wedgeGroup.add(mesh);
    wedgeCache.set(body.id, mesh);
    return mesh;
  }

  function syncBodiesTo3D(snap) {
    const view = activePresetMeta();
    const scale = view.scale;
    const halfW = W * 0.48;
    const halfH = H * 0.48;

    let boxCount = 0;
    let cylCount = 0;

    for (const body of snap.bodies) {
      const lx = (body.x - view.centerX) * scale;
      const ly = (body.y - view.centerY) * scale;
      const matStyle = VR_MATERIAL_STYLE[body.material] || VR_MATERIAL_STYLE.custom;
      colorTmp.setHex(hexToInt(matStyle.color));

      if (body.type === "wedge") {
        const mesh = getOrCreateWedgeMesh(body, scale);
        mesh.position.set(lx, ly, 0);
        mesh.rotation.set(0, 0, body.angle || 0);
      } else if (body.shape === "circle") {
        if (cylCount >= MAX_INST) continue;
        const r = Math.max(0.012, (body.radius || 0.2) * scale);
        dummy.position.set(
          Math.max(-halfW, Math.min(halfW, lx)),
          Math.max(-halfH, Math.min(halfH, ly)),
          0
        );
        dummy.rotation.set(0, 0, body.angle || 0);
        dummy.scale.set(r, r, 1);
        dummy.updateMatrix();
        cylInst.setMatrixAt(cylCount, dummy.matrix);
        cylInst.setColorAt(cylCount, colorTmp);
        cylCount++;
      } else {
        if (boxCount >= MAX_INST) continue;
        const bw = Math.min(W * 0.96, Math.max(0.018, (body.width || 0.4) * scale));
        const bh = Math.min(H * 0.96, Math.max(0.018, (body.height || 0.4) * scale));
        dummy.position.set(
          Math.max(-halfW, Math.min(halfW, lx)),
          Math.max(-halfH, Math.min(halfH, ly)),
          0
        );
        dummy.rotation.set(0, 0, body.angle || 0);
        dummy.scale.set(bw, bh, 1);
        dummy.updateMatrix();
        boxInst.setMatrixAt(boxCount, dummy.matrix);
        boxInst.setColorAt(boxCount, colorTmp);
        boxCount++;
      }
    }

    boxInst.count = boxCount;
    boxInst.instanceMatrix.needsUpdate = true;
    if (boxInst.instanceColor) boxInst.instanceColor.needsUpdate = true;

    cylInst.count = cylCount;
    cylInst.instanceMatrix.needsUpdate = true;
    if (cylInst.instanceColor) cylInst.instanceColor.needsUpdate = true;

    // Joints
    let jCount = 0;
    for (const joint of snap.joints) {
      if (jCount >= VR_MECHANICS_CONSTANTS.MAX_JOINTS) break;
      const ax = (joint.ax - view.centerX) * scale;
      const ay = (joint.ay - view.centerY) * scale;
      const bx = (joint.bx - view.centerX) * scale;
      const by = (joint.by - view.centerY) * scale;
      const dx = bx - ax;
      const dy = by - ay;
      const len = Math.hypot(dx, dy);
      if (len < 0.005) continue;
      dummy.position.set((ax + bx) * 0.5, (ay + by) * 0.5, 0.02);
      dirVec.set(dx / len, dy / len, 0);
      quatTmp.setFromUnitVectors(upVec, dirVec);
      dummy.quaternion.copy(quatTmp);
      dummy.scale.set(1, len, 1);
      dummy.updateMatrix();
      jointInst.setMatrixAt(jCount, dummy.matrix);
      jCount++;
    }
    jointInst.count = jCount;
    jointInst.instanceMatrix.needsUpdate = true;

    // Force vectors (halved if frame-time governor triggers)
    let vCount = 0;
    const maxV = reduceDecorative ? Math.floor(MAX_VECS / 2) : MAX_VECS;
    if (vrSim.getShowVectors()) {
      for (const vec of snap.vectors) {
        if (vCount >= maxV) break;
        const mag = Math.hypot(vec.fx, vec.fy);
        if (mag < 0.05) continue;
        const len = Math.min(0.22, Math.max(0.035, mag * 0.012));
        const ox = (vec.x - view.centerX) * scale;
        const oy = (vec.y - view.centerY) * scale;
        dirVec.set(vec.fx / mag, vec.fy / mag, 0);
        quatTmp.setFromUnitVectors(upVec, dirVec);

        dummy.position.set(ox, oy, D * 0.55);
        dummy.quaternion.copy(quatTmp);
        dummy.scale.set(1, len, 1);
        dummy.updateMatrix();
        vecShaftInst.setMatrixAt(vCount, dummy.matrix);

        dummy.position.set(ox + dirVec.x * len, oy + dirVec.y * len, D * 0.55);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        vecHeadInst.setMatrixAt(vCount, dummy.matrix);

        colorTmp.setHex(VECTOR_COLORS[vec.kind] || 0xffffff);
        vecShaftInst.setColorAt(vCount, colorTmp);
        vecHeadInst.setColorAt(vCount, colorTmp);
        vCount++;
      }
    }
    vecShaftInst.count = vCount;
    vecShaftInst.instanceMatrix.needsUpdate = true;
    if (vecShaftInst.instanceColor) vecShaftInst.instanceColor.needsUpdate = true;
    vecHeadInst.count = vCount;
    vecHeadInst.instanceMatrix.needsUpdate = true;
    if (vecHeadInst.instanceColor) vecHeadInst.instanceColor.needsUpdate = true;
  }

  // Controller input & snap turn
  let lastTrigger = false;
  let lastSecondary = false;
  let lastPrimary = false;
  let lastFrameTime = performance.now();
  let disposed = false;

  function updateLoop(now) {
    if (disposed) return;
    const t0 = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - lastFrameTime) / 1000));
    lastFrameTime = now;

    // Fade-blink comfort transition
    if (blinkPhase) {
      const elapsed = now - blinkPhase.start;
      if (elapsed < blinkPhase.half) {
        blinkMat.opacity = elapsed / blinkPhase.half;
      } else if (elapsed < blinkPhase.half * 2) {
        if (!blinkPhase.swapped) {
          blinkPhase.swapped = true;
          blinkPhase.onMidpoint();
        }
        blinkMat.opacity = 1 - (elapsed - blinkPhase.half) / blinkPhase.half;
      } else {
        blinkMat.opacity = 0;
        blinkSphere.visible = false;
        blinkPhase = null;
      }
    }

    // Step physics
    vrSim.sim.advance(dt);
    const snap = vrSim.snapshot();
    syncBodiesTo3D(snap);

    // Update telemetry on dirty flag or throttled 10 Hz when running
    if (telemetryDirty || (!snap.paused && now - lastTelemetryAt > 100)) {
      const pMeta = activePresetMeta();
      hud.updateTelemetry(snap, {
        presetId: pMeta.id,
        presetLabel: pMeta.label,
        airDrag: vrSim.getAirDrag()
      });
      telemetryDirty = false;
      lastTelemetryAt = now;
    }

    // VR controller interaction (30-deg snap turn only, raycast HUD, A/X recenter, B/Y toggle HUD)
    if (renderer.xr.isPresenting) {
      vrInput.poll();
      const axes = vrInput.getAxes ? vrInput.getAxes(1) : null;
      comfort.update({ rightAxisX: axes ? axes.x : 0, nowMs: now });
      const hit = vrInput.intersect ? vrInput.intersect(0, hud.getInteractiveMeshes()) : null;
      if (hit) hud.handleRaycastHit(hit, false);
      else hud.clearHover();
    }

    renderer.render(scene, camera);

    // Rolling 30-frame JS budget governor
    const jsMs = performance.now() - t0;
    frameTimes.push(jsMs);
    if (frameTimes.length > 30) frameTimes.shift();
    if (frameTimes.length === 30) {
      const avg = frameTimes.reduce((a, b) => a + b, 0) / 30;
      reduceDecorative = avg > 11.0;
    }
  }

  function onResize() {
    if (disposed || renderer.xr.isPresenting) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    if (xrsim) applyOrigin();
  }
  window.addEventListener("resize", onResize);

  renderer.setAnimationLoop(updateLoop);

  function getMetrics() {
    const snap = vrSim.snapshot();
    return {
      module: "mechanics",
      xrsim,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      bodyCount: snap.bodies.length,
      jointCount: snap.joints.length,
      presetId: vrSim.getPresetId(),
      airDrag: vrSim.getAirDrag()
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", onResize);
    clearWedgeCache();
    hud.dispose();
    vrInput.dispose();
    renderer.dispose();
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    if (typeof onExit === "function") onExit();
  }

  return {
    scene,
    camera,
    renderer,
    sessionController,
    vrSim,
    hud,
    handleAction,
    getMetrics,
    dispose
  };
}
