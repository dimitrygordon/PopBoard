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
    background: "#060A14",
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
  badge.textContent = "Double Pendulum Chaos VR (Quest 3S WebXR | RK4 dt=1/480s)";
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
    background: "#1D2432",
    color: "#F3EAD6",
    border: "2px solid #E6B84C",
    borderRadius: "8px",
    padding: "8px 14px",
    font: "700 13px/1.2 system-ui, sans-serif",
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  return { overlay, exitBtn };
}

function createTelemetryBoard() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 0.66), mat);

  function draw(state) {
    const en = doublePendulumEnergy(state.rigA, state);
    const sep = state.twinEnabled ? butterflySeparation(state.rigA, state.rigB) : 0;

    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 1024, 768);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 1004, 748);

    ctx.fillStyle = "#E6B84C";
    ctx.font = "700 58px system-ui, sans-serif";
    ctx.fillText("Chaos & Energy Telemetry", 36, 74);

    ctx.fillStyle = "#F3EAD6";
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText(
      "th1:" + radToDeg(state.rigA.theta1).toFixed(0) + "d th2:" + radToDeg(state.rigA.theta2).toFixed(0) + "d  t:" + state.t.toFixed(2) + "s",
      36,
      152
    );
    ctx.fillText("Total E: " + en.E.toFixed(3) + " J", 36, 226);

    // Energy conservation badge (colorblind-safe Cyan vs Brass)
    const statusText = state.dampingEnabled
      ? "DAMPED (b = 0.15 s^-1)"
      : "CONSERVED < 1e-4 (" + state.maxRelDrift.toExponential(1) + ")";
    ctx.fillStyle = state.dampingEnabled ? "#E6B84C" : "#56B4E9";
    ctx.fillRect(36, 256, 952, 76);
    ctx.fillStyle = "#060A14";
    ctx.font = "700 56px system-ui, sans-serif";
    ctx.fillText(statusText, 52, 314);

    ctx.fillStyle = sep >= 1.0 ? "#E69F00" : "#7CE8E0";
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText("Butterfly |dth|: " + sep.toFixed(3) + " rad", 36, 408);

    // Separation progress bar
    ctx.fillStyle = "#1D2432";
    ctx.fillRect(36, 434, 952, 38);
    ctx.fillStyle = sep >= 1.0 ? "#E69F00" : "#56B4E9";
    ctx.fillRect(36, 434, Math.min(952, (sep / Math.PI) * 952), 38);

    if (state.showEquations) {
      ctx.fillStyle = "#1D2432";
      ctx.fillRect(32, 496, 960, 140);
      ctx.fillStyle = "#7CE8E0";
      ctx.font = "600 24px system-ui, sans-serif";
      ctx.fillText("Coupled Lagrangian RK4 (dt = 1/480 s)  |  E = T + V", 46, 534);
      ctx.fillStyle = "#E6B84C";
      ctx.font = "500 21px system-ui, sans-serif";
      ctx.fillText(DPV_DISCLAIMERS.dampingNote, 46, 576);
      ctx.fillStyle = "#F3EAD6";
      ctx.fillText("Presets: +0.01 rad diverges ~3.14 s | +0.1 deg diverges ~4.98 s", 46, 616);
    } else {
      ctx.fillStyle = "#B8B2A6";
      ctx.font = "500 22px system-ui, sans-serif";
      ctx.fillText(DPV_DISCLAIMERS.idealRig, 36, 536);
      ctx.fillText(DPV_DISCLAIMERS.tabletopScale, 36, 576);
      ctx.fillStyle = "#E6B84C";
      ctx.fillText("Rig A: Cyan Spheres (Solid)  |  Rig B Twin: Amber Octahedrons (Dashed)", 36, 624);
    }

    ctx.fillStyle = "#56B4E9";
    ctx.font = "600 24px system-ui, sans-serif";
    ctx.fillText("Preset: " + state.presetId + "  |  30-deg Snap Turn Only", 36, 714);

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

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color("#060A14");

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
    }
    dirtyHUD = true;
  }

  function ensureRenderer() {
    if (renderer) return;
    overlayRefs = createOverlay();
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    overlayRefs.overlay.appendChild(renderer.domElement);

    buildScene();

    vrInput = new VRInput(THREE, renderer, rig, {
      interactables: [panel.mesh],
      onSelect: (hit) => {
        if (hit && hit.object === panel.mesh && hit.uv) {
          const btn = panel.hitTestUV(hit.uv.x, hit.uv.y);
          if (btn) handleAction(btn.id);
        }
      },
      onSecondaryPress: () => {
        state.hudVisible = !state.hudVisible;
        dirtyHUD = true;
      },
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    renderer.domElement.addEventListener("pointerdown", (ev) => {
      if (!simActive) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([panel.mesh], false);
      if (hits.length && hits[0].uv) {
        const btn = panel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
        if (btn) handleAction(btn.id);
      }
    });

    sessionCtrl = createVRSession({
      renderer,
      onBuildRig: () => { if (!rig.parent) scene.add(rig); },
      onSessionStart: () => { overlayRefs.overlay.style.display = "flex"; },
      onSessionEnd: () => { if (!simActive) overlayRefs.overlay.style.display = "none"; },
    });

    overlayRefs.exitBtn.addEventListener("click", () => {
      simActive = false;
      overlayRefs.overlay.style.display = "none";
      renderer.setAnimationLoop(null);
      if (sessionCtrl.isActive()) sessionCtrl.exitVR();
    });

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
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
      overlayRefs.overlay.style.display = "flex";
    }
  });

  if (isSimFlag()) {
    ensureRenderer();
    simActive = true;
    overlayRefs.overlay.style.display = "flex";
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
