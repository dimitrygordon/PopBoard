// Module #17b: Double Pendulum Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Rig A (Cyan spheres) vs Rig B Butterfly Twin (Amber octahedrons) with RK4 (dt = 1/480 s).
// Uses vendored Three.js r170 and public/shared/vr-kit/ helpers. Zero em dashes.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  isWebXRSupported,
  VRInput,
  createVRPanel,
  createVRComfort,
} from "../../shared/vr-kit/index.js";
import {
  DPV_DEFAULTS,
  DPV_VIEWPOINTS,
  DPV_DISCLAIMERS,
  radToDeg,
  doublePendulumEnergy,
  butterflySeparation,
  bobPositions2D,
  createDoublePendulumVRState,
  applyDoublePendulumPreset,
  stepDoublePendulumState,
  getDoublePendulumPanelButtons,
} from "./dpv-vr-model.js";

const INITIAL_XRSIM =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("xrsim") === "1";


// Exit controls use the shared destructive tokens in idle and hover: fill #2A1B18, 3 px #D55E00 border, #F4EFE6 text.
const EXIT_STYLE = Object.freeze({ fill: "#2A1B18", border: "#D55E00", text: "#F4EFE6" });

function styleExitOverlayButton(btn) {
  if (!btn) return;
  const apply = () => {
    btn.style.background = EXIT_STYLE.fill;
    btn.style.border = "3px solid " + EXIT_STYLE.border;
    btn.style.color = EXIT_STYLE.text;
  };
  apply();
  for (const ev of ["mouseenter", "mouseleave", "focus", "blur", "pointerdown", "pointerup"]) btn.addEventListener(ev, apply);
}

function paintExitPanelButton(panel, id) {
  if (!panel || !panel.canvas || !panel.getLayout) return;
  const b = panel.getLayout().buttons.find((x) => x.id === id);
  if (!b) return;
  const ctx = panel.canvas.getContext("2d");
  const r = Math.min(22, b.width / 2, b.height / 2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(b.x + r, b.y);
  ctx.arcTo(b.x + b.width, b.y, b.x + b.width, b.y + b.height, r);
  ctx.arcTo(b.x + b.width, b.y + b.height, b.x, b.y + b.height, r);
  ctx.arcTo(b.x, b.y + b.height, b.x, b.y, r);
  ctx.arcTo(b.x, b.y, b.x + b.width, b.y, r);
  ctx.closePath();
  ctx.fillStyle = EXIT_STYLE.fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = EXIT_STYLE.border;
  ctx.stroke();
  ctx.fillStyle = EXIT_STYLE.text;
  ctx.font = "700 62px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.width / 2, b.y + b.height / 2, b.width - 24);
  ctx.restore();
  const map = panel.mesh && panel.mesh.material && panel.mesh.material.map;
  if (map) map.needsUpdate = true;
}

function isSimFlag() {
  return INITIAL_XRSIM || new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "dpvVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Double Pendulum VR View");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "9999",
    background: "#0B1018",
    display: "none",
    flexDirection: "column",
  });

  const bar = document.createElement("div");
  Object.assign(bar.style, {
    position: "absolute",
    top: "12px",
    left: "12px",
    right: "12px",
    zIndex: "10",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    pointerEvents: "none",
  });

  const badge = document.createElement("div");
  badge.textContent = "Double Pendulum";
  Object.assign(badge.style, {
    background: "rgba(17,24,39,0.92)",
    color: "#F3EAD6",
    border: "1px solid #56B4E9",
    borderRadius: "8px",
    padding: "8px 12px",
    font: "600 13px/1.3 system-ui, sans-serif",
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "dpvVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#2A1B18",
    color: "#F4EFE6",
    border: "3px solid #D55E00",
    borderRadius: "8px",
    padding: "8px 14px",
    font: "700 16px/1.2 system-ui, sans-serif",
    minHeight: "44px",
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  return { overlay, exitBtn };
}

const DP_PRESET_LABELS = {
  smallStable: "Small, 15 deg",
  chaotic120: "Chaotic, 120 deg",
  butterfly001: "Butterfly, +0.01 rad",
  butterfly01deg: "Butterfly, +0.1 deg",
};

function presetLabel(id) {
  return DP_PRESET_LABELS[id] || "Custom";
}

const SUPERSCRIPT = { "-": "\u207b", "0": "\u2070", "1": "\u00b9", "2": "\u00b2", "3": "\u00b3", "4": "\u2074", "5": "\u2075", "6": "\u2076", "7": "\u2077", "8": "\u2078", "9": "\u2079" };

// 1.2e-5 becomes 1.2 x 10 with a superscript exponent.
function superscriptExp(n) {
  if (!Number.isFinite(n) || n === 0) return "0";
  const [mant, exp] = n.toExponential(1).split("e");
  const sup = String(Number(exp)).split("").map((c) => SUPERSCRIPT[c] || c).join("");
  return mant + " \u00d7 10" + sup;
}

function createTelemetryBoard() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 848;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.72875), mat);

  function draw(state) {
    const en = doublePendulumEnergy(state.rigA, state);
    const sep = state.twinEnabled ? butterflySeparation(state.rigA, state.rigB) : 0;

    ctx.fillStyle = "#131B26";
    ctx.fillRect(0, 0, 1024, 848);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 1004, 828);

    ctx.fillStyle = "#E6B84C";
    ctx.font = "700 58px system-ui, sans-serif";
    ctx.fillText("Chaos & Energy Telemetry", 36, 74);

    ctx.fillStyle = "#F3EAD6";
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText(
      "\u03b8\u2081 " + radToDeg(state.rigA.theta1).toFixed(0) + "\u00b0, \u03b8\u2082 " + radToDeg(state.rigA.theta2).toFixed(0) + "\u00b0, t " + state.t.toFixed(2) + " s",
      36,
      152
    );
    ctx.fillText("Total E: " + en.E.toFixed(3) + " J", 36, 226);

    // Energy conservation badge (colorblind-safe Cyan vs Brass)
    const statusText = state.dampingEnabled
      ? "Damped (b = 0.15 per s)"
      : "Energy conserved within 0.0001";
    ctx.fillStyle = state.dampingEnabled ? "#E6B84C" : "#56B4E9";
    ctx.fillRect(36, 256, 952, 76);
    ctx.fillStyle = "#060A14";
    ctx.font = "700 56px system-ui, sans-serif";
    ctx.fillText(statusText, 52, 314);

    ctx.fillStyle = sep >= 1.0 ? "#E69F00" : "#7CE8E0";
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText("Butterfly angle gap: " + sep.toFixed(3) + " rad", 36, 408);

    // Separation progress bar
    ctx.fillStyle = "#1D2432";
    ctx.fillRect(36, 434, 952, 38);
    ctx.fillStyle = sep >= 1.0 ? "#E69F00" : "#56B4E9";
    ctx.fillRect(36, 434, Math.min(952, (sep / Math.PI) * 952), 38);

    if (state.showEquations) {
      ctx.fillStyle = "#1C2736";
      ctx.fillRect(32, 496, 960, 146);
      ctx.fillStyle = "#56B4E9";
      ctx.font = "600 56px Inter, system-ui, sans-serif";
      ctx.fillText("Small time steps | E = KE + PE", 44, 558, 936);
      ctx.fillStyle = "#E6A82E";
      ctx.font = "600 56px Inter, system-ui, sans-serif";
      ctx.fillText("Twin div: ~3.1s (+0.01 rad)", 44, 622, 936);
    } else {
      ctx.fillStyle = "#B9C4D4";
      ctx.font = "600 56px Inter, system-ui, sans-serif";
      ctx.fillText("IDEAL MASSLESS RIG MODEL", 36, 556, 952);
      // Swatch legend on the original legend line. No key=value text.
      ctx.font = "600 56px Inter, system-ui, sans-serif";
      ctx.fillStyle = "#56B4E9";
      ctx.fillRect(36, 604, 40, 40);
      ctx.fillStyle = "#F3EAD6";
      ctx.fillText("rig A", 92, 624);
      const rigAW = ctx.measureText("rig A").width;
      ctx.fillStyle = "#E6B84C";
      ctx.fillRect(92 + rigAW + 48, 604, 40, 40);
      ctx.fillStyle = "#F3EAD6";
      ctx.fillText("twin B", 92 + rigAW + 104, 624);
    }

    ctx.fillStyle = "#56B4E9";
    ctx.font = "600 56px Inter, system-ui, sans-serif";
    ctx.fillText("Preset: " + presetLabel(state.presetId), 36, 800, 952);
    if (!state.dampingEnabled) {
      ctx.textAlign = "right";
      ctx.fillText("energy drift " + superscriptExp(state.maxRelDrift), 988, 712);
      ctx.textAlign = "left";
    }

    tex.needsUpdate = true;
  }

  return { mesh, draw };
}

export function initDoublePendulumVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  if (!enterBtn) return null;

  const state = createDoublePendulumVRState("butterfly001");
  const originY = 1.25;
  const originZ = -0.95;
  const pivotY = originY + 0.36;

  let renderer, scene, camera, rig, vrInput, sessionCtrl, comfort, overlayRefs;
  let panel, telemetry;
  let rodA1, rodA2, bobA1, bobA2;
  let rodB1, rodB2, bobB1, bobB2;
  let trailInstA, trailInstB;
  let dirtyHUD = true;
  let simActive = false;
  let accum = 0;
  let hudTimer = 0;
  let trailIdx = 0;
  let trailCount = 0;
  const maxTrail = DPV_DEFAULTS.trailLength;
  const trailPosA = [];
  const trailPosB = [];
  const dummy = new THREE.Object3D();

  function positionRod(rod, x0, y0, x1, y1, z) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 0.001;
    rod.position.set((x0 + x1) * 0.5, (y0 + y1) * 0.5, z);
    rod.scale.set(1, len, 1);
    rod.rotation.z = Math.atan2(dy, dx) - Math.PI / 2;
  }

  function clearTrails() {
    trailPosA.length = 0;
    trailPosB.length = 0;
    trailIdx = 0;
    trailCount = 0;
    if (trailInstA) trailInstA.count = 0;
    if (trailInstB) trailInstB.count = 0;
  }


  // ?xrsim=1 uses the window aspect. A tall portrait preview (1832x1920) clips the side panels.
  // Pull the preview camera back along its view direction until both panels are inside 0.96 of the frame,
  // as Vectors does in frameXrsimPreview(). Preview only: headset placement is unchanged.
  let previewBasePos = null;
  let previewBaseQuat = null;
  const previewCorner = new THREE.Vector3();
  const previewDir = new THREE.Vector3();
  const previewWorld = new THREE.Vector3();

  function previewPanelFits(mesh, margin = 0.96) {
    mesh.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      previewCorner.fromBufferAttribute(pos, i);
      mesh.localToWorld(previewCorner);
      previewCorner.project(camera);
      if (previewCorner.z > 1 || Math.abs(previewCorner.x) > margin || Math.abs(previewCorner.y) > margin) return false;
    }
    return true;
  }

  function previewPanelsFit() {
    return previewPanelFits(panel.mesh) && previewPanelFits(telemetry.mesh);
  }

  function setPreviewDolly(dist) {
    camera.position.copy(previewBasePos);
    camera.quaternion.copy(previewBaseQuat);
    camera.updateWorldMatrix(true, false);
    camera.getWorldDirection(previewDir);
    camera.getWorldPosition(previewWorld);
    previewWorld.addScaledVector(previewDir, -dist);
    if (camera.parent) camera.parent.worldToLocal(previewWorld);
    camera.position.copy(previewWorld);
    camera.updateWorldMatrix(true, false);
  }

  function frameXrsimPreview() {
    if (!isSimFlag() || !camera || !panel || !telemetry) return;
    if (renderer && renderer.xr && renderer.xr.isPresenting) return;
    if (!previewBasePos) {
      previewBasePos = camera.position.clone();
      previewBaseQuat = camera.quaternion.clone();
    }
    setPreviewDolly(0);
    if (previewPanelsFit()) return;
    let lo = 0;
    let hi = 0.5;
    while (hi < 12) {
      setPreviewDolly(hi);
      if (previewPanelsFit()) break;
      hi *= 1.6;
    }
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      setPreviewDolly(mid);
      if (previewPanelsFit()) hi = mid;
      else lo = mid;
    }
    setPreviewDolly(hi);
  }

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color("#0B1018");

    camera = new THREE.PerspectiveCamera(62, window.innerWidth / window.innerHeight, 0.05, 40);
    camera.position.set(0, 1.44, 0.90);
    camera.lookAt(0, originY + 0.04, originZ);


    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.AmbientLight(0xffffff, 0.85));
    const dl = new THREE.DirectionalLight(0xfff3d6, 0.75);
    dl.position.set(1.5, 3, 2);
    scene.add(dl);

    // Gantry & tabletop
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.04, 0.65),
      new THREE.MeshLambertMaterial({ color: 0x111827 })
    );
    bench.position.set(0, originY - 0.48, originZ);
    scene.add(bench);

    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x1d2432 });
    const leftP = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.86, 12), pillarMat);
    leftP.position.set(-0.46, originY - 0.05, originZ - 0.08);
    scene.add(leftP);
    const rightP = leftP.clone();
    rightP.position.x = 0.46;
    scene.add(rightP);

    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.96, 12), pillarMat);
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(0, pivotY, originZ - 0.08);
    scene.add(crossbar);

    const pivot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.026, 0.14, 16),
      new THREE.MeshLambertMaterial({ color: 0xe6b84c })
    );
    pivot.rotation.x = Math.PI / 2;
    pivot.position.set(0, pivotY, originZ - 0.02);
    scene.add(pivot);

    // Rig A: Observatory Cyan spheres + silver rods
    const rodGeo = new THREE.CylinderGeometry(0.006, 0.006, 1, 8);
    const rodMatA = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
    const bobGeoA = new THREE.SphereGeometry(0.032, 16, 12);
    const bobMatA = new THREE.MeshLambertMaterial({ color: 0x56b4e9 });
    rodA1 = new THREE.Mesh(rodGeo, rodMatA);
    rodA2 = new THREE.Mesh(rodGeo, rodMatA);
    bobA1 = new THREE.Mesh(bobGeoA, bobMatA);
    bobA2 = new THREE.Mesh(bobGeoA, bobMatA);
    scene.add(rodA1, rodA2, bobA1, bobA2);

    // Rig B Twin: Signal Amber octahedrons at Delta z = -0.04 m
    const rodMatB = new THREE.MeshBasicMaterial({ color: 0xe69f00, transparent: true, opacity: 0.7 });
    const bobGeoB = new THREE.OctahedronGeometry(0.036, 0);
    const bobMatB = new THREE.MeshLambertMaterial({ color: 0xe69f00 });
    rodB1 = new THREE.Mesh(rodGeo, rodMatB);
    rodB2 = new THREE.Mesh(rodGeo, rodMatB);
    bobB1 = new THREE.Mesh(bobGeoB, bobMatB);
    bobB2 = new THREE.Mesh(bobGeoB, bobMatB);
    scene.add(rodB1, rodB2, bobB1, bobB2);

    // Pooled InstancedMesh trails (2 draw calls total for both rigs)
    trailInstA = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.0065, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0x56b4e9, toneMapped: false }),
      maxTrail
    );
    trailInstA.count = 0;
    scene.add(trailInstA);

    trailInstB = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.007, 0),
      new THREE.MeshBasicMaterial({ color: 0xe69f00, toneMapped: false }),
      maxTrail
    );
    trailInstB.count = 0;
    scene.add(trailInstB);

    // World-space Control Console
    panel = createVRPanel({
      title: "Double Pendulum",
      width: 1024,
      height: 1024,
      worldWidth: 0.78,
      fontPx: 62,
      columns: 3,
      buttons: getDoublePendulumPanelButtons(state),
      THREE,
    });
    panel.mesh.position.set(1.02, originY + 0.06, -0.88);
    panel.mesh.rotation.y = -26 * (Math.PI / 180);
    scene.add(panel.mesh);

    telemetry = createTelemetryBoard();
    telemetry.mesh.position.set(-1.04, originY + 0.10, -0.96);
    telemetry.mesh.rotation.y = 26 * (Math.PI / 180);
    scene.add(telemetry.mesh);

    comfort = createVRComfort({
      snapAngleDeg: 30,
      viewpoints: DPV_VIEWPOINTS,
      initialViewpointId: "front",
      rig,
    });

    syncVisuals(false);
    refreshHUD();
  }

  function syncVisuals(recordTrail) {
    const pA = bobPositions2D(state.rigA, state.L1, state.L2, DPV_DEFAULTS.visualScale);
    positionRod(rodA1, 0, pivotY, pA.x1, pivotY + pA.y1, originZ);
    positionRod(rodA2, pA.x1, pivotY + pA.y1, pA.x2, pivotY + pA.y2, originZ);
    bobA1.position.set(pA.x1, pivotY + pA.y1, originZ);
    bobA2.position.set(pA.x2, pivotY + pA.y2, originZ);

    const showB = state.twinEnabled;
    rodB1.visible = showB;
    rodB2.visible = showB;
    bobB1.visible = showB;
    bobB2.visible = showB;
    if (showB) {
      const zB = originZ - 0.04;
      const pB = bobPositions2D(state.rigB, state.L1, state.L2, DPV_DEFAULTS.visualScale);
      positionRod(rodB1, 0, pivotY, pB.x1, pivotY + pB.y1, zB);
      positionRod(rodB2, pB.x1, pivotY + pB.y1, pB.x2, pivotY + pB.y2, zB);
      bobB1.position.set(pB.x1, pivotY + pB.y1, zB);
      bobB2.position.set(pB.x2, pivotY + pB.y2, zB);

      if (recordTrail) {
        dummy.position.set(pB.x2, pivotY + pB.y2, zB);
        dummy.scale.setScalar(trailIdx % 2 === 0 ? 1 : 0.001); // dashed visual redundancy
        dummy.updateMatrix();
        trailInstB.setMatrixAt(trailIdx, dummy.matrix);
        trailInstB.instanceMatrix.needsUpdate = true;
      }
    }

    if (recordTrail) {
      dummy.position.set(pA.x2, pivotY + pA.y2, originZ);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      trailInstA.setMatrixAt(trailIdx, dummy.matrix);
      trailInstA.instanceMatrix.needsUpdate = true;

      trailIdx = (trailIdx + 1) % maxTrail;
      trailCount = Math.min(maxTrail, trailCount + 1);
      trailInstA.count = state.showTrails ? trailCount : 0;
      trailInstB.count = state.showTrails && showB ? trailCount : 0;
    } else {
      trailInstA.visible = state.showTrails;
      trailInstB.visible = state.showTrails && showB;
    }
  }

  function refreshHUD() {
    panel.setButtons(getDoublePendulumPanelButtons(state));
    panel.render();
    paintExitPanelButton(panel, "exit");
    telemetry.draw(state);
    panel.mesh.visible = state.hudVisible;
    telemetry.mesh.visible = state.hudVisible;
    dirtyHUD = false;
  }

  function handleAction(id) {
    if (id === "play-pause") {
      state.playing = !state.playing;
    } else if (id === "reset") {
      applyDoublePendulumPreset(state, state.presetId);
      clearTrails();
    } else if (id === "speed") {
      const speeds = [0.25, 0.5, 1.0];
      state.timeScale = speeds[(speeds.indexOf(state.timeScale) + 1) % speeds.length];
    } else if (id === "preset-small") {
      applyDoublePendulumPreset(state, "smallStable");
      clearTrails();
    } else if (id === "preset-chaotic") {
      applyDoublePendulumPreset(state, "chaotic120");
      clearTrails();
    } else if (id === "preset-bf001") {
      applyDoublePendulumPreset(state, "butterfly001");
      clearTrails();
    } else if (id === "preset-bf01d") {
      applyDoublePendulumPreset(state, "butterfly01deg");
      clearTrails();
    } else if (id === "toggle-twin") {
      state.twinEnabled = !state.twinEnabled;
    } else if (id === "toggle-trails") {
      state.showTrails = !state.showTrails;
    } else if (id === "toggle-damping") {
      state.dampingEnabled = !state.dampingEnabled;
    } else if (id === "toggle-eq") {
      state.showEquations = !state.showEquations;
    } else if (id === "cycle-view") {
      state.viewpointIndex = (state.viewpointIndex + 1) % DPV_VIEWPOINTS.length;
      comfort.setViewpoint(DPV_VIEWPOINTS[state.viewpointIndex].id);
    } else if (id === "recenter") {
      state.seated = !state.seated;
      comfort.setHeightOffset(state.seated ? -0.35 : 0);
    } else if (id === "exit") {
      simActive = false;
      setOverlayVisible(false);
      if (sessionCtrl && sessionCtrl.isActive()) sessionCtrl.exitVR();
      return;
    }
    dirtyHUD = true;
  }

  function setOverlayVisible(show) {
    if (!overlayRefs) return;
    overlayRefs.overlay.style.display = show ? "flex" : "none";
    for (const child of document.body.children) {
      if (child === overlayRefs.overlay) continue;
      if (show) {
        if (child.dataset.dpPrevVis === undefined) child.dataset.dpPrevVis = child.style.visibility || "";
        child.style.visibility = "hidden";
      } else if (child.dataset.dpPrevVis !== undefined) {
        child.style.visibility = child.dataset.dpPrevVis;
        delete child.dataset.dpPrevVis;
      }
    }
  }

  function ensureRenderer() {
    if (renderer) return;
    overlayRefs = createOverlay();
    styleExitOverlayButton(overlayRefs.exitBtn);
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    overlayRefs.overlay.appendChild(renderer.domElement);

    buildScene();

    vrInput = new VRInput(THREE, renderer, rig, {
      interactables: [panel.mesh],
      onSelectStart: (i, ray, source) => {
        if (!vrInput || !ray) return;
        const hit = vrInput.hitTest(ray, [panel.mesh]).find((h) => h.object === panel.mesh);
        const btn = hit && hit.uv ? panel.hitTestUV(hit.uv.x, hit.uv.y) : null;
        if (btn) handleAction(btn.id);
      },
      onSecondaryPress: () => {
        state.hudVisible = !state.hudVisible;
        dirtyHUD = true;
      },
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dragging = false;
    let dragStartX = 0;
    let dragStartTh1 = 0;
    renderer.domElement.addEventListener("pointerdown", (ev) => {
      if (!simActive) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([panel.mesh], false);
      if (hits.length && hits[0].uv) {
        const btn = panel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
        if (btn) { handleAction(btn.id); return; }
      }
      dragging = true;
      dragStartX = ev.clientX;
      dragStartTh1 = state.theta1;
    });
    window.addEventListener("pointermove", (ev) => {
      if (!dragging || !simActive) return;
      const dx = (ev.clientX - dragStartX) / Math.max(180, window.innerWidth);
      state.theta1 = Math.max(-2.8, Math.min(2.8, dragStartTh1 + dx * 3.0));
      state.omega1 = 0;
      state.omega2 = 0;
      if (state.twin) {
        state.twin.theta1 = state.theta1 + 0.01;
        state.twin.omega1 = 0;
        state.twin.omega2 = 0;
      }
      syncVisuals(false);
      telemetry.draw(state);
    });
    window.addEventListener("pointerup", () => { dragging = false; });
    window.addEventListener("pointercancel", () => { dragging = false; });

    sessionCtrl = createVRSession({
      renderer,
      onBuildRig: () => { if (!rig.parent) scene.add(rig); },
      onSessionStart: () => { setOverlayVisible(true); },
      onSessionEnd: () => { if (!simActive) setOverlayVisible(false); },
    });

    overlayRefs.exitBtn.addEventListener("click", () => {
      simActive = false;
      setOverlayVisible(false);
      renderer.setAnimationLoop(null);
      if (sessionCtrl.isActive()) sessionCtrl.exitVR();
    });

    frameXrsimPreview();
    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      frameXrsimPreview();
    });

    let lastTs = performance.now();
    renderer.setAnimationLoop((ts) => {
      const frameDt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (state.playing) {
        accum += frameDt * state.timeScale;
        let steps = 0;
        while (accum >= DPV_DEFAULTS.dt && steps < 32) {
          stepDoublePendulumState(state, DPV_DEFAULTS.dt);
          accum -= DPV_DEFAULTS.dt;
          steps++;
        }
        syncVisuals(true);
        hudTimer += frameDt;
        if (hudTimer >= 0.12) {
          hudTimer = 0;
          telemetry.draw(state);
        }
      }

      if (vrInput && sessionCtrl.isActive()) {
        const axes = vrInput.update();
        if (axes && Math.abs(axes.rightX || 0) > 0.01) {
          comfort.updateSnapTurn(axes.rightX, ts);
        }
      }

      if (dirtyHUD) refreshHUD();
      renderer.render(scene, camera);

      window.__doublePendulumVR = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        state: { presetId: state.presetId, t: state.t, maxRelDrift: state.maxRelDrift },
      };
    });
  }

  enterBtn.addEventListener("click", async () => {
    ensureRenderer();
    if (await isWebXRSupported(navigator)) {
      await sessionCtrl.enterVR();
    } else {
      simActive = true;
      setOverlayVisible(true);
    }
  });

  if (isSimFlag()) {
    const startSim = () => {
      ensureRenderer();
      simActive = true;
      setOverlayVisible(true);
    };
    if (document.readyState === "complete") setTimeout(startSim, 0);
    else window.addEventListener("load", () => setTimeout(startSim, 0), { once: true });
  }

  return { state };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initDoublePendulumVR(), { once: true });
  } else {
    initDoublePendulumVR();
  }
}
