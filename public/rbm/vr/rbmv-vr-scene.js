// Three.js r170 WebXR scene for RBMK Reactor Simulator VR (#40).
// STRICT ZERO-CDN GUARANTEE: imports ONLY vendored public/vendor/three/three.module.min.js (r170),
// public/shared/vr-kit/, and public/rbmk-physics.js. ZERO VR screen shake.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  VR_HUD_PALETTE,
  hexToInt,
  createVRSession,
  createVRComfort,
  VRInput
} from "../../shared/vr-kit/index.js";
import {
  PARAMS,
  VR_SCREEN_SHAKE_ENABLED,
  RBMK_TIME_SCALES,
  RBMK_SCENARIOS,
  buildScenarioState,
  computeReactorTelemetry,
  advance,
  setPumpCount,
  tripCoastingPumps
} from "./rbmv-vr-core.js";
import { createRbmHUD } from "./rbmv-vr-hud.js";

const SCENARIO_SHORT = {
  "nominal": "Nominal",
  "xenon-pit": "Xenon Pit",
  "void-cliff": "Void Cliff",
  "chernobyl": "Chernobyl"
};

// Colorblind-safe thermal power ramp: Deep Sky Blue -> Observatory Cyan -> Heirloom Brass -> Warm Ivory
const COLOR_LOW  = new THREE.Color(hexToInt("#2B6CB0"));
const COLOR_MID  = new THREE.Color(hexToInt("#56B4E9"));
const COLOR_HIGH = new THREE.Color(hexToInt("#E6B84C"));
const COLOR_PEAK = new THREE.Color(hexToInt("#F3EAD6"));

function samplePowerColor(normPower, outColor) {
  const p = Math.max(0, Math.min(2.0, normPower));
  if (p < 0.5) {
    return outColor.copy(COLOR_LOW).lerp(COLOR_MID, p * 2);
  }
  if (p < 1.15) {
    return outColor.copy(COLOR_MID).lerp(COLOR_HIGH, (p - 0.5) / 0.65);
  }
  return outColor.copy(COLOR_HIGH).lerp(COLOR_PEAK, Math.min(1, (p - 1.15) / 0.85));
}

export function mountRbmVR({ xrsim = false, onExit = null } = {}) {
  const overlay = document.createElement("div");
  overlay.className = "rbmv-vr-overlay";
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
  rig.name = "RbmVRRig";
  rig.add(camera);
  scene.add(rig);

  // Lighting (zero dynamic shadows for Quest 3S 72+ Hz)
  scene.add(new THREE.AmbientLight(0xd8e6ff, 0.72));
  const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.15);
  keyLight.position.set(1.8, 2.6, 2.0);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x56b4e9, 0.55);
  rimLight.position.set(-2.0, 1.4, -1.6);
  scene.add(rimLight);

  // Observatory floor disc
  const floorMesh = new THREE.Mesh(
    new THREE.CircleGeometry(4.5, 32),
    new THREE.MeshStandardMaterial({ color: 0x0b1220, roughness: 0.92, metalness: 0.08 })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  scene.add(floorMesh);

  let posture = "seated";
  let viewMode = "core";
  const origin = { x: 0, y: 1.05, z: -1.00 };

  const coreRoot = new THREE.Group();
  coreRoot.name = "RbmCoreDiorama";
  scene.add(coreRoot);

  // Stationary 3D RBMK-1000 Cylindrical Graphite-Stack Cutaway (radius 0.34 m, height 0.68 m, 120-deg front wedge open)
  const CORE_R = 0.34;
  const CORE_H = 0.68;
  const CUT_ARC = (240 * Math.PI) / 180;
  const CUT_START = (30 * Math.PI) / 180; // leaves 120 deg front open facing +Z

  const graphiteMat = new THREE.MeshStandardMaterial({
    color: hexToInt("#1D2432"),
    roughness: 0.78,
    metalness: 0.22,
    side: THREE.DoubleSide
  });
  const shieldMat = new THREE.MeshStandardMaterial({
    color: hexToInt("#94A3B8"),
    roughness: 0.45,
    metalness: 0.55
  });

  // Outer cutaway graphite drum
  const drumGeo = new THREE.CylinderGeometry(CORE_R, CORE_R, CORE_H, 28, 1, true, CUT_START, CUT_ARC);
  const drumMesh = new THREE.Mesh(drumGeo, graphiteMat);
  coreRoot.add(drumMesh);

  // Upper & lower biological shield rings ("Elena" lid + base plate)
  const lidMesh = new THREE.Mesh(new THREE.CylinderGeometry(CORE_R + 0.03, CORE_R + 0.03, 0.045, 28), shieldMat);
  lidMesh.position.y = CORE_H * 0.5 + 0.025;
  coreRoot.add(lidMesh);

  const basePlate = new THREE.Mesh(new THREE.CylinderGeometry(CORE_R + 0.04, CORE_R + 0.05, 0.05, 28), shieldMat);
  basePlate.position.y = -CORE_H * 0.5 - 0.025;
  coreRoot.add(basePlate);

  // Tabletop pedestal
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.10, 0.20, 0.52, 18),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.7, metalness: 0.35 })
  );
  pedestal.position.y = -CORE_H * 0.5 - 0.31;
  coreRoot.add(pedestal);

  // Midplane zone divider ring (visualizes Upper Zone vs Lower Zone)
  const midRing = new THREE.Mesh(
    new THREE.TorusGeometry(CORE_R + 0.006, 0.005, 8, 28, CUT_ARC),
    new THREE.MeshBasicMaterial({ color: hexToInt("#E6B84C") })
  );
  midRing.rotation.x = Math.PI / 2;
  midRing.rotation.z = -CUT_START;
  coreRoot.add(midRing);

  // 36 Representative Vertical Pressure-Tube Fuel Channels (split Lower & Upper instanced cylinders)
  const FUEL_COUNT = 36;
  const fuelPositions = [];
  for (let ring = 0; ring < 3; ring++) {
    const count = ring === 0 ? 6 : ring === 1 ? 12 : 18;
    const rad = ring === 0 ? 0.075 : ring === 1 ? 0.165 : 0.255;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + ring * 0.3;
      fuelPositions.push({ x: Math.cos(a) * rad, z: Math.sin(a) * rad });
    }
  }

  const fuelSegGeo = new THREE.CylinderGeometry(0.011, 0.011, CORE_H * 0.46, 8);
  const fuelMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0x16243a,
    roughness: 0.35,
    metalness: 0.2
  });
  const fuelLowerInst = new THREE.InstancedMesh(fuelSegGeo, fuelMat, FUEL_COUNT);
  const fuelUpperInst = new THREE.InstancedMesh(fuelSegGeo, fuelMat, FUEL_COUNT);
  coreRoot.add(fuelLowerInst, fuelUpperInst);

  // 12 Representative Control Rods: Upper Boron-Carbide Absorber + Lower Brass Gold Graphite Follower Tip
  const ROD_COUNT = 12;
  const rodPositions = [];
  for (let i = 0; i < ROD_COUNT; i++) {
    const ring = i < 4 ? 0.11 : 0.21;
    const a = ((i % 4) / 4) * Math.PI * 2 + (i >= 4 ? (i - 4) * (Math.PI / 4) : 0.4);
    rodPositions.push({ x: Math.cos(a) * ring, z: Math.sin(a) * ring });
  }

  const absorberGeo = new THREE.CylinderGeometry(0.013, 0.013, CORE_H * 0.72, 10);
  const absorberMat = new THREE.MeshStandardMaterial({ color: 0x222938, roughness: 0.5, metalness: 0.4 });
  const absorberInst = new THREE.InstancedMesh(absorberGeo, absorberMat, ROD_COUNT);

  const collarGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.025, 10);
  const collarMat = new THREE.MeshBasicMaterial({ color: hexToInt("#56B4E9") });
  const collarInst = new THREE.InstancedMesh(collarGeo, collarMat, ROD_COUNT);

  const tipGeo = new THREE.CylinderGeometry(0.013, 0.013, CORE_H * 0.22, 10);
  const tipMat = new THREE.MeshStandardMaterial({
    color: hexToInt("#E6B84C"),
    emissive: 0x4d3608,
    roughness: 0.35,
    metalness: 0.55
  });
  const tipInst = new THREE.InstancedMesh(tipGeo, tipMat, ROD_COUNT);
  coreRoot.add(absorberInst, collarInst, tipInst);

  // Rising Translucent Steam-Void Bubbles (96 instanced spheres driven by state.alpha)
  const VOID_COUNT = 96;
  const voidGeo = new THREE.SphereGeometry(0.012, 8, 6);
  const voidMat = new THREE.MeshBasicMaterial({
    color: hexToInt("#7CE8E0"),
    transparent: true,
    opacity: 0.55
  });
  const voidInst = new THREE.InstancedMesh(voidGeo, voidMat, VOID_COUNT);
  const voidSeeds = Array.from({ length: VOID_COUNT }, (_, i) => ({
    angle: (i * 2.39996) % (Math.PI * 2),
    radius: 0.04 + ((i * 17) % 100) / 100 * (CORE_R - 0.08),
    phase: (i * 0.37) % 1,
    speed: 0.35 + ((i * 13) % 10) * 0.05
  }));
  coreRoot.add(voidInst);

  // Floating Neutron-Flux Tracers (72 instanced dots: fast = Brass Gold, thermal = Ice Cyan)
  const NEUTRON_COUNT = 72;
  const neutronGeo = new THREE.SphereGeometry(0.007, 6, 6);
  const neutronMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const neutronInst = new THREE.InstancedMesh(neutronGeo, neutronMat, NEUTRON_COUNT);
  const neutronSeeds = Array.from({ length: NEUTRON_COUNT }, (_, i) => ({
    angle: (i * 1.61803) % (Math.PI * 2),
    radius: 0.05 + ((i * 29) % 100) / 100 * (CORE_R - 0.07),
    y: -CORE_H * 0.42 + ((i * 31) % 100) / 100 * (CORE_H * 0.84),
    fast: i % 2 === 0
  }));
  coreRoot.add(neutronInst);

  // Soft Orchid Violet Xenon-135 Core Haze Cylinder (visible when Xe > 1.15)
  const xeHazeMat = new THREE.MeshBasicMaterial({
    color: hexToInt("#CC79A7"),
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  });
  const xeHaze = new THREE.Mesh(new THREE.CylinderGeometry(CORE_R * 0.88, CORE_R * 0.88, CORE_H * 0.9, 20), xeHazeMat);
  coreRoot.add(xeHaze);

  // Clean Steam Plume on Pressure Failure > 10.6 MPa (ZERO VR screen shake!)
  const steamPlumeMat = new THREE.MeshBasicMaterial({
    color: hexToInt("#F3EAD6"),
    transparent: true,
    opacity: 0.0,
    depthWrite: false
  });
  const steamPlume = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.55, 16), steamPlumeMat);
  steamPlume.position.y = CORE_H * 0.5 + 0.30;
  steamPlume.visible = false;
  coreRoot.add(steamPlume);

  // Comfort fade-blink overlay sphere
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

  // Reactor simulation state (exact rbmk-physics.js state)
  let scenarioIndex = 0;
  let timeScaleIndex = 0;
  let paused = false;
  let simState = buildScenarioState(RBMK_SCENARIOS[scenarioIndex].id);

  function applyOrigin() {
    origin.y = posture === "standing" ? 1.20 : 1.05;
    coreRoot.position.set(origin.x, origin.y, origin.z);
    hud.placeAroundOrigin(origin);
    if (xrsim) {
      if (viewMode === "tip") {
        camera.position.set(0.0, origin.y - 0.14, -0.32);
        camera.lookAt(0, origin.y - 0.18, origin.z);
      } else {
        camera.position.set(0, origin.y + 0.08, 1.18);
        camera.lookAt(0, origin.y + 0.02, origin.z);
      }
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


  function currentUiState() {
    const scen = RBMK_SCENARIOS[scenarioIndex] || RBMK_SCENARIOS[0];
    return {
      pumpsRunning: Array.isArray(simState.pumps) ? simState.pumps.reduce((a, b) => a + (b ? 1 : 0), 0) : 6,
      timeScale: RBMK_TIME_SCALES[timeScaleIndex],
      scenarioShort: SCENARIO_SHORT[scen.id] || scen.id,
      scram: !!simState.scram,
      viewMode,
      posture,
      paused
    };
  }

  function syncConsoleUI() {
    hud.updateConsole(currentUiState());
  }

  function handleAction(actionId) {
    if (actionId === "rodsOut") {
      simState.scram = false;
      simState.rodTarget = Math.max(0, simState.rodTarget - 0.05);
    } else if (actionId === "rodsIn") {
      simState.rodTarget = Math.min(1, simState.rodTarget + 0.05);
    } else if (actionId === "pumps") {
      const curP = Array.isArray(simState.pumps) ? simState.pumps.reduce((a, b) => a + (b ? 1 : 0), 0) : 6;
      const nextPumps = curP >= 8 ? 2 : curP + 1;
      setPumpCount(simState, nextPumps);
    } else if (actionId === "tripPumps") {
      tripCoastingPumps(simState);
    } else if (actionId === "timeScale") {
      timeScaleIndex = (timeScaleIndex + 1) % RBMK_TIME_SCALES.length;
    } else if (actionId === "scenario") {
      scenarioIndex = (scenarioIndex + 1) % RBMK_SCENARIOS.length;
      const scen = RBMK_SCENARIOS[scenarioIndex];
      simState = buildScenarioState(scen.id);
      timeScaleIndex = scen.id === "xenon-pit" ? 3 : 0; // 600x for Xenon Pit Demo
    } else if (actionId === "az5") {
      simState.scram = true;
      simState.rodTarget = 1.0;
    } else if (actionId === "reset") {
      simState = buildScenarioState(RBMK_SCENARIOS[scenarioIndex].id);
    } else if (actionId === "view") {
      triggerFadeBlink(() => {
        viewMode = viewMode === "core" ? "tip" : "core";
        if (!xrsim) {
          rig.position.set(0, viewMode === "tip" ? -0.15 : 0, viewMode === "tip" ? -0.45 : 0);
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
    } else if (actionId === "playPause") {
      paused = !paused;
    }
    syncConsoleUI();
    telemetryDirty = true;
  }

  const hud = createRbmHUD(THREE, { onAction: handleAction });
  scene.add(hud.group);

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
    onSessionStart: () => syncConsoleUI(),
    onSessionEnd: () => {
      if (!xrsim) dispose();
    }
  });

  if (xrsim) {
    const bar = document.createElement("div");
    bar.style.cssText =
      "position:fixed;top:12px;left:12px;z-index:9998;display:flex;gap:8px;align-items:center;" +
      "background:#111827;border:2px solid #56B4E9;border-radius:999px;padding:6px 14px;" +
      "color:#F3EAD6;font:600 14px/1.2 system-ui,sans-serif;";
    const exitStyle = document.createElement("style");
    exitStyle.textContent =
      ".vr-kit-exit-preview{display:none!important;}" +
      ".rbmv-vr-exit-btn,.rbmv-vr-exit-btn:hover,.rbmv-vr-exit-btn:focus{" +
      "background:#2A1B18!important;color:#F4EFE6!important;border:3px solid #D55E00!important;outline:none;}";
    overlay.appendChild(exitStyle);
    bar.innerHTML = "<span>RBMK Reactor</span>";
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "rbmv-vr-exit-btn";
    closeBtn.textContent = "Exit VR Preview";
    closeBtn.style.cssText =
      "background:#2A1B18;color:#F4EFE6;border:3px solid #D55E00;border-radius:999px;" +
      "min-height:44px;padding:10px 18px;font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;";
    closeBtn.addEventListener("click", () => dispose());
    bar.appendChild(closeBtn);
    overlay.appendChild(bar);
  }

  applyOrigin();
  syncConsoleUI();
  let telemetryDirty = true;
  let lastTelemetryAt = 0;

  const frameTimes = [];
  let reduceDecorative = false;

  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();
  const fastColor = new THREE.Color(hexToInt("#E6B84C"));
  const thermColor = new THREE.Color(hexToInt("#7CE8E0"));

  function updateCoreVisuals(nowSec) {
    const normL = simState.nL / (PARAMS.Pnom * 0.5);
    const normU = simState.nU / (PARAMS.Pnom * 0.5);

    // Fuel channels: lower and upper zones colored by local thermal power
    samplePowerColor(normL, colorTmp);
    for (let i = 0; i < FUEL_COUNT; i++) {
      const p = fuelPositions[i];
      dummy.position.set(p.x, -CORE_H * 0.24, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      fuelLowerInst.setMatrixAt(i, dummy.matrix);
      fuelLowerInst.setColorAt(i, colorTmp);
    }
    fuelLowerInst.instanceMatrix.needsUpdate = true;
    if (fuelLowerInst.instanceColor) fuelLowerInst.instanceColor.needsUpdate = true;

    samplePowerColor(normU, colorTmp);
    for (let i = 0; i < FUEL_COUNT; i++) {
      const p = fuelPositions[i];
      dummy.position.set(p.x, CORE_H * 0.24, p.z);
      dummy.updateMatrix();
      fuelUpperInst.setMatrixAt(i, dummy.matrix);
      fuelUpperInst.setColorAt(i, colorTmp);
    }
    fuelUpperInst.instanceMatrix.needsUpdate = true;
    if (fuelUpperInst.instanceColor) fuelUpperInst.instanceColor.needsUpdate = true;

    // Control rods: x = 0 fully withdrawn (top), x = 1 fully inserted (bottom)
    // Graphite tip sits right below the absorber so at x in (0, 0.20) it sweeps through the lower zone!
    const rodFrac = Math.max(0, Math.min(1, simState.rod));
    const absorberCenterY = CORE_H * (0.82 - rodFrac * 0.80);
    const tipCenterY = absorberCenterY - CORE_H * 0.47;
    const collarY = absorberCenterY + CORE_H * 0.34;

    for (let i = 0; i < ROD_COUNT; i++) {
      const p = rodPositions[i];
      dummy.position.set(p.x, absorberCenterY, p.z);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      absorberInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, collarY, p.z);
      dummy.updateMatrix();
      collarInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(p.x, tipCenterY, p.z);
      dummy.updateMatrix();
      tipInst.setMatrixAt(i, dummy.matrix);
    }
    absorberInst.instanceMatrix.needsUpdate = true;
    collarInst.instanceMatrix.needsUpdate = true;
    tipInst.instanceMatrix.needsUpdate = true;

    // Steam-void bubbles (halved if frame-time governor triggers)
    const activeVoids = Math.min(
      reduceDecorative ? Math.floor(VOID_COUNT / 2) : VOID_COUNT,
      Math.max(4, Math.floor(simState.alpha * VOID_COUNT))
    );
    const bubbleScale = 0.65 + simState.alpha * 0.9;
    for (let i = 0; i < activeVoids; i++) {
      const s = voidSeeds[i];
      const frac = (s.phase + nowSec * s.speed * (0.6 + simState.alpha)) % 1;
      const y = -CORE_H * 0.45 + frac * (CORE_H * 0.90);
      dummy.position.set(Math.cos(s.angle) * s.radius, y, Math.sin(s.angle) * s.radius);
      dummy.scale.setScalar(bubbleScale);
      dummy.updateMatrix();
      voidInst.setMatrixAt(i, dummy.matrix);
    }
    voidInst.count = activeVoids;
    voidInst.instanceMatrix.needsUpdate = true;

    // Neutron-flux tracer dots
    const activeNeutrons = reduceDecorative ? Math.floor(NEUTRON_COUNT / 2) : NEUTRON_COUNT;
    const pScale = Math.max(0.25, Math.min(1.8, (simState.nL + simState.nU) / PARAMS.Pnom));
    for (let i = 0; i < activeNeutrons; i++) {
      const n = neutronSeeds[i];
      const a = n.angle + nowSec * (n.fast ? 1.8 : 0.9) * pScale;
      dummy.position.set(Math.cos(a) * n.radius, n.y, Math.sin(a) * n.radius);
      dummy.scale.setScalar(0.8 + 0.4 * pScale);
      dummy.updateMatrix();
      neutronInst.setMatrixAt(i, dummy.matrix);
      neutronInst.setColorAt(i, n.fast ? fastColor : thermColor);
    }
    neutronInst.count = activeNeutrons;
    neutronInst.instanceMatrix.needsUpdate = true;
    if (neutronInst.instanceColor) neutronInst.instanceColor.needsUpdate = true;

    // Xenon-135 Soft Orchid Violet core haze
    const xeExcess = Math.max(0, simState.Xe - 1.15);
    xeHazeMat.opacity = Math.min(0.45, xeExcess * 0.35);
    xeHaze.visible = xeHazeMat.opacity > 0.01;

    // Steam failure visual plume + lifted lid (STRICTLY ZERO VR SCREEN SHAKE)
    if (simState.failed) {
      lidMesh.position.y = CORE_H * 0.5 + 0.14;
      lidMesh.rotation.z = 0.22;
      steamPlume.visible = true;
      steamPlumeMat.opacity = 0.42 + 0.08 * Math.sin(nowSec * 3.0);
    } else {
      lidMesh.position.y = CORE_H * 0.5 + 0.025;
      lidMesh.rotation.z = 0;
      steamPlume.visible = false;
    }
  }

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

    if (!paused) {
      const scale = RBMK_TIME_SCALES[timeScaleIndex] || 1;
      advance(simState, dt * scale);
    }

    updateCoreVisuals(now / 1000);

    if (telemetryDirty || (!paused && now - lastTelemetryAt > 120)) {
      const tel = computeReactorTelemetry(simState);
      hud.updateTelemetry(tel, currentUiState());
      telemetryDirty = false;
      lastTelemetryAt = now;
    }

    if (renderer.xr.isPresenting) {
      vrInput.poll();
      const axes = vrInput.getAxes ? vrInput.getAxes(1) : null;
      comfort.update({ rightAxisX: axes ? axes.x : 0, nowMs: now });
      const hit = vrInput.intersect ? vrInput.intersect(0, hud.getInteractiveMeshes()) : null;
      if (hit) hud.handleRaycastHit(hit, false);
      else hud.clearHover();
    }

    renderer.render(scene, camera);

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
    const tel = computeReactorTelemetry(simState);
    return {
      module: "rbm",
      xrsim,
      screenShakeEnabled: VR_SCREEN_SHAKE_ENABLED,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      powerMW: tel.powerMW,
      pressureMPa: tel.pressureMPa,
      orm: tel.orm,
      xe: tel.xe,
      statusLevel: tel.badge.level
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    renderer.setAnimationLoop(null);
    window.removeEventListener("resize", onResize);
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
    hud,
    handleAction,
    getMetrics,
    dispose
  };
}
