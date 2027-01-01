// Module #25: Simple Machines Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Uses vendored Three.js r170 and public/shared/vr-kit/ helpers. Zero em dashes.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  isWebXRSupported,
  VRInput,
  createVRComfort,
} from "../../shared/vr-kit/index.js";
import { installEffectiveTextProbe, publishEffectiveText } from "./effective-text.js";
import { createHudPanel } from "./hud-panel.js";
import {
  MV_VIEWPOINTS,
  MV_DISCLAIMER,
  createMachinesVRState,
  applyLeverPreset,
  evaluateMachinesVR,
  getMachinesPanelButtons,
} from "./mv-vr-model.js";

installEffectiveTextProbe();

function isSimFlag() {
  return new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "mvVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Simple Machines VR View");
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
  badge.textContent = "Simple Machines VR (Quest 3S WebXR | 8 Rigs)";
  Object.assign(badge.style, {
    background: "rgba(17,24,39,0.92)",
    color: "#F3EAD6",
    border: "1px solid #56B4E9",
    borderRadius: "8px",
    padding: "8px 12px",
    font: "600 14px/1.3 system-ui, sans-serif",
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "mvVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#1D2432",
    color: "#F3EAD6",
    border: "2px solid #D55E00",
    borderRadius: "8px",
    padding: "10px 16px",
    minHeight: "44px",
    font: "700 14px/1.2 system-ui, sans-serif",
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
  canvas.height = 940;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.94, 0.863),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );

  function draw(state, res) {
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 1024, 940);
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, 1000, 916);

    ctx.fillStyle = "#E6B84C";
    ctx.font = "700 70px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("MA & WORK TELEMETRY", 40, 82);

    const rows = [
      ["IMA", res.ima.toFixed(2), "#56B4E9"],
      ["AMA", res.ama.toFixed(2), "#56B4E9"],
      ["Efficiency", res.eta.toFixed(1) + "%", "#F3EAD6"],
      ["Input force", res.fIn.toFixed(1) + " N", "#56B4E9"],
      ["Output force", res.fOut.toFixed(1) + " N", "#E6B84C"],
    ];
    rows.forEach((row, i) => {
      const y = 146 + i * 70;
      ctx.font = "600 70px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#B9C4D4";
      ctx.fillText(row[0], 40, y);
      ctx.textAlign = "right";
      ctx.fillStyle = row[2];
      ctx.fillText(row[1], 984, y);
    });
    ctx.textAlign = "left";

    // Work bars (W_in Cyan, W_out Brass, W_loss Amber)
    const maxW = Math.max(1, res.wIn, res.wOut);
    const barW = 860;
    ctx.fillStyle = "#1D2432";
    ctx.fillRect(40, 500, barW, 18);
    ctx.fillStyle = "#56B4E9";
    ctx.fillRect(40, 500, Math.min(barW, (res.wIn / maxW) * barW), 18);

    ctx.fillStyle = "#1D2432";
    ctx.fillRect(40, 526, barW, 18);
    ctx.fillStyle = "#E6B84C";
    ctx.fillRect(40, 526, Math.min(barW, (res.wOut / maxW) * barW), 18);

    if (res.wLoss > 1e-4) {
      const wOutPx = Math.min(barW, (res.wOut / maxW) * barW);
      const wLossPx = Math.min(barW - wOutPx, (res.wLoss / maxW) * barW);
      ctx.fillStyle = "#E69F00";
      ctx.fillRect(40 + wOutPx, 526, wLossPx, 18);
    }

    const workRows = [
      ["Work in", res.wIn.toFixed(1) + " J", "#F3EAD6"],
      ["Work out", res.wOut.toFixed(1) + " J", "#F3EAD6"],
      ["Mode", state.mode.toUpperCase() + (state.frictionOn ? " REAL" : " IDEAL"), "#B9C4D4"],
    ];
    workRows.forEach((row, i) => {
      const y = 620 + i * 72;
      ctx.font = "600 70px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#B9C4D4";
      ctx.fillText(row[0], 40, y);
      ctx.textAlign = "right";
      ctx.fillStyle = row[2];
      ctx.fillText(row[1], 984, y);
    });
    ctx.textAlign = "left";

    ctx.textBaseline = "middle";
    if (res.selfLocking) {
      ctx.fillStyle = "#E69F00";
      ctx.fillRect(40, 800, 944, 68);
      ctx.fillStyle = "#060A14";
      ctx.font = "700 70px system-ui, sans-serif";
      ctx.fillText(res.selfLockingBadge, 64, 834);
    }

    ctx.fillStyle = "#B9C4D4";
    ctx.font = "600 70px system-ui, sans-serif";
    ctx.fillText("Friction shows loss.", 40, res.selfLocking ? 900 : 840);

    tex.needsUpdate = true;
  }

  return { mesh, canvas, draw };
}

export function initMachinesVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  if (!enterBtn) return null;

  const state = createMachinesVRState();
  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let overlayRefs = null;
  let sessionCtrl = null;
  let vrInput = null;
  let comfort = null;
  let panel = null;
  let telemetry = null;
  let simActive = false;
  let dirtyHUD = true;

  // 3D rig meshes (low draw-call budget)
  const originY = 1.05;
  const originZ = -0.95;
  let leverBeam = null;
  let leverFulcrum = null;
  let loadCube = null;
  let effortHandle = null;
  let planeRamp = null;
  let pulleyWheel = null;
  let screwHelix = null;
  let effortArrow = null;
  let loadArrow = null;
  let lossArrow = null;
  let diorama = null;

  const presetOrder = ["seesaw", "wheelbarrow", "tweezers"];
  let presetIdx = 0;

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060a14);

    camera = new THREE.PerspectiveCamera(82, window.innerWidth / window.innerHeight, 0.05, 40);
    camera.position.set(0, 1.42, 1.16);
    camera.lookAt(0, 1.10, -0.20);

    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.HemisphereLight(0xf3ead6, 0x111827, 0.95));
    const keyLight = new THREE.DirectionalLight(0xfff3d6, 0.9);
    keyLight.position.set(2.0, 3.5, 2.0);
    scene.add(keyLight);

    diorama = new THREE.Group();
    diorama.position.set(0, -0.74, 1.02);
    diorama.scale.setScalar(1.42);
    scene.add(diorama);

    // Tabletop workbench
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(1.12, 0.06, 0.64),
      new THREE.MeshLambertMaterial({ color: 0x3d4a5c })
    );
    bench.position.set(0, originY - 0.18, originZ);
    diorama.add(bench);

    // Back stroke ruler bar
    const ruler = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.02, 0.02),
      new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
    );
    ruler.position.set(0, originY - 0.13, originZ - 0.24);
    diorama.add(ruler);

    // Fulcrum / wedge prism
    leverFulcrum = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.16, 3),
      new THREE.MeshLambertMaterial({ color: 0xe6b84c })
    );
    leverFulcrum.position.set(0, originY - 0.07, originZ);
    diorama.add(leverFulcrum);

    // Lever / ramp beam
    leverBeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.032, 0.08),
      new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
    );
    leverBeam.position.set(0, originY + 0.03, originZ);
    diorama.add(leverBeam);

    // Inclined plane / wedge body
    planeRamp = new THREE.Mesh(
      new THREE.BoxGeometry(0.82, 0.025, 0.26),
      new THREE.MeshLambertMaterial({ color: 0x2b6cb0 })
    );
    planeRamp.position.set(0, originY - 0.03, originZ);
    planeRamp.visible = false;
    diorama.add(planeRamp);

    // Pulley / wheel-axle drum
    pulleyWheel = new THREE.Mesh(
      new THREE.TorusGeometry(0.11, 0.022, 12, 24),
      new THREE.MeshLambertMaterial({ color: 0xe6b84c })
    );
    pulleyWheel.position.set(0, originY + 0.24, originZ);
    pulleyWheel.visible = false;
    diorama.add(pulleyWheel);

    // Screw helix cylinder
    screwHelix = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.34, 16),
      new THREE.MeshLambertMaterial({ color: 0x7ce8e0 })
    );
    screwHelix.position.set(0, originY + 0.06, originZ);
    screwHelix.visible = false;
    diorama.add(screwHelix);

    // Brass Load Mass (F_out)
    loadCube = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.12),
      new THREE.MeshLambertMaterial({ color: 0xe6b84c })
    );
    loadCube.position.set(-0.28, originY + 0.11, originZ);
    diorama.add(loadCube);

    // Cyan Effort Handle (F_in)
    effortHandle = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 16, 12),
      new THREE.MeshLambertMaterial({ color: 0x56b4e9 })
    );
    effortHandle.position.set(0.32, originY + 0.11, originZ);
    diorama.add(effortHandle);

    // Colorblind-safe 3D Force Arrows
    effortArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.22, 0x56b4e9);
    loadArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.22, 0xe6b84c);
    lossArrow = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(), 0.16, 0xe69f00);
    diorama.add(effortArrow, loadArrow, lossArrow);

    // World-space Control Console
    panel = createHudPanel({
      title: "Simple Machines",
      width: 780,
      height: 880,
      worldWidth: 0.84,
      columns: 3,
      fontPx: 56,
      buttonHeight: 112,
      padding: 16,
      gap: 8,
      buttons: getMachinesPanelButtons(state),
      THREE,
    });
    scene.add(panel.mesh);

    telemetry = createTelemetryBoard();
    scene.add(telemetry.mesh);
    placeHudPanels();

    function placeHudPanels() {
      const eye = new THREE.Vector3();
      camera.getWorldPosition(eye);
      const forward = new THREE.Vector3();
      camera.getWorldDirection(forward);
      const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
      const place = (mesh, azDeg) => {
        const az = (azDeg * Math.PI) / 180;
        mesh.position.copy(eye)
          .addScaledVector(forward, Math.cos(az) * 1.88)
          .addScaledVector(right, Math.sin(az) * 1.88);
        mesh.position.y = eye.y + 0.18;
        mesh.lookAt(eye.x, mesh.position.y, eye.z);
      };
      place(telemetry.mesh, -20);
      place(panel.mesh, 20);
    }

    comfort = createVRComfort({
      snapAngleDeg: 30,
      viewpoints: MV_VIEWPOINTS,
      initialViewpointId: "front",
      rig,
    });

    syncVisuals();
    refreshHUD();
  }

  function syncVisuals() {
    const res = evaluateMachinesVR(state);
    const phase = Math.sin(state.strokeProgress * Math.PI * 2);

    const isLever = state.mode === "lever" || state.mode === "workbench" || state.mode === "build";
    const isPlane = state.mode === "plane" || state.mode === "wedge";
    const isWheel = state.mode === "pulley" || state.mode === "wheel-axle" || state.mode === "build";
    const isScrew = state.mode === "screw";

    leverBeam.visible = isLever;
    leverFulcrum.visible = isLever || state.mode === "wedge";
    planeRamp.visible = isPlane || (isScrew && state.screwUnrolled);
    pulleyWheel.visible = isWheel;
    screwHelix.visible = isScrew && !state.screwUnrolled;

    if (isLever) {
      const tilt = phase * 0.22;
      leverBeam.rotation.z = tilt;
      loadCube.position.set(-0.28, originY + 0.09 - Math.sin(tilt) * 0.28, originZ);
      effortHandle.position.set(0.32, originY + 0.09 + Math.sin(tilt) * 0.32, originZ);
    } else if (isPlane) {
      const ang = res.thetaRad || 0.25;
      planeRamp.rotation.z = ang;
      const slide = phase * 0.24;
      loadCube.position.set(slide * Math.cos(ang), originY + 0.04 + slide * Math.sin(ang), originZ);
      effortHandle.position.set(0.34, originY + 0.14, originZ);
    } else if (isWheel) {
      pulleyWheel.rotation.z = phase * Math.PI;
      loadCube.position.set(-0.18, originY + 0.02 + phase * 0.09, originZ);
      effortHandle.position.set(0.24, originY + 0.10 - phase * 0.16, originZ);
    } else if (isScrew) {
      screwHelix.rotation.y = state.strokeProgress * Math.PI * 4;
      planeRamp.rotation.z = state.screwUnrolled ? 0.16 : 0;
      loadCube.position.set(0, originY + 0.24 + phase * 0.04, originZ);
      effortHandle.position.set(0.22 * Math.cos(state.strokeProgress * 6.28), originY + 0.16, originZ + 0.22 * Math.sin(state.strokeProgress * 6.28));
    }

    const scaleF = 0.0018;
    effortArrow.position.copy(effortHandle.position);
    effortArrow.setDirection(new THREE.Vector3(0, -1, 0));
    effortArrow.setLength(Math.min(0.36, Math.max(0.10, res.fIn * scaleF)));

    loadArrow.position.copy(loadCube.position);
    loadArrow.setDirection(new THREE.Vector3(0, 1, 0));
    loadArrow.setLength(Math.min(0.36, Math.max(0.10, res.fOut * scaleF)));

    lossArrow.visible = res.wLoss > 1e-3;
    lossArrow.position.set(0, originY - 0.08, originZ + 0.16);
    lossArrow.setLength(Math.min(0.32, Math.max(0.08, (res.wLoss / Math.max(1, res.wIn)) * 0.30)));

    return res;
  }

  function refreshHUD() {
    dirtyHUD = false;
    panel.mesh.visible = state.hudVisible;
    telemetry.mesh.visible = state.hudVisible;
    panel.setButtons([...getMachinesPanelButtons(state), { id: "exit", label: "Exit VR" }]);
    panel.render();
    telemetry.draw(state, evaluateMachinesVR(state));
    publishEffectiveText([
      { id: "telemetry", mesh: telemetry.mesh, canvas: telemetry.canvas },
      { id: "console", mesh: panel.mesh, canvas: panel.canvas },
    ]);
    const rects = panel.getRects();
    const canvasW = panel.canvas.width;
    const worldW = panel.mesh.geometry.parameters.width;
    const minCanvasH = Math.min(...rects.map((rect) => rect.height));
    window.__vrButtons = {
      minCanvasH,
      canvasW,
      worldW,
      standardPx: minCanvasH * (worldW / canvasW) * (1024 / 0.80),
    };
    window.__vrPreview = {
      camera,
      panels: [telemetry.mesh, panel.mesh],
      subjectRoot: diorama,
      controlMesh: panel.mesh,
      controlCanvas: panel.canvas,
      telemetryCanvas: telemetry.canvas,
      getControlButtons: () => panel.getRects(),
    };
    window.__vrSessionApi = {
      get input() { return vrInput; },
      isSessionActive: () => !!(sessionCtrl && sessionCtrl.isActive()),
      getState: () => ({
        mode: state.mode,
        exited: !(overlayRefs && overlayRefs.overlay.style.display !== "none"),
      }),
      rayForButton(id) {
        const button = panel.getRects().find((rect) => rect.id === id);
        if (!button) return null;
        panel.mesh.updateWorldMatrix(true, false);
        const u = (button.x + button.width / 2) / panel.canvas.width;
        const v = 1 - (button.y + button.height / 2) / panel.canvas.height;
        const local = new THREE.Vector3(
          (u - 0.5) * panel.mesh.geometry.parameters.width,
          (v - 0.5) * panel.mesh.geometry.parameters.height,
          0
        );
        const target = local.applyMatrix4(panel.mesh.matrixWorld);
        const origin = new THREE.Vector3();
        camera.getWorldPosition(origin);
        return { origin, dir: target.clone().sub(origin).normalize() };
      },
    };
    window.__vrContrastPairs = [
      ["#F3EAD6", "#111827"],
      ["#B9C4D4", "#111827"],
      ["#E6B84C", "#111827"],
      ["#56B4E9", "#111827"],
      ["#0B1130", "#E6B84C"],
      ["#F4EFE6", "#2A1B18"],
      ["#F3EAD6", "#1D2432"],
    ];
  }

  function handleAction(id) {
    if (id === "exit") {
      if (sessionCtrl && sessionCtrl.isActive()) sessionCtrl.exitVR();
      if (overlayRefs && overlayRefs.exitBtn) overlayRefs.exitBtn.click();
      return;
    }
    if (id.startsWith("mode:")) {
      state.mode = id.slice(5);
      if (state.mode === "pulley") state.loadMass = 40;
      else if (state.mode === "plane" || state.mode === "workbench") state.loadMass = 20;
      else if (state.mode === "lever") applyLeverPreset(state, state.leverPreset);
    } else if (id === "friction") {
      state.frictionOn = !state.frictionOn;
    } else if (id === "mass-") {
      state.loadMass = Math.max(2, state.loadMass - 5);
    } else if (id === "mass+") {
      state.loadMass = Math.min(50, state.loadMass + 5);
    } else if (id === "param+") {
      if (state.mode === "screw") {
        state.screwUnrolled = !state.screwUnrolled;
      } else if (state.mode === "pulley") {
        state.pulleySegments = state.pulleySegments >= 6 ? 1 : state.pulleySegments + 1;
      } else if (state.mode === "plane") {
        state.planeMu = state.planeMu >= 0.45 ? 0.05 : +(state.planeMu + 0.10).toFixed(2);
      } else if (state.mode === "wedge") {
        state.wedgeMu = state.wedgeMu >= 0.45 ? 0.05 : +(state.wedgeMu + 0.10).toFixed(2);
      } else {
        state.liftHeight = state.liftHeight >= 0.75 ? 0.25 : +(state.liftHeight + 0.25).toFixed(2);
      }
    } else if (id === "preset") {
      presetIdx = (presetIdx + 1) % presetOrder.length;
      applyLeverPreset(state, presetOrder[presetIdx]);
    } else if (id === "view") {
      state.viewpointId = state.viewpointId === "front" ? "side" : "front";
      comfort.jumpToViewpoint(state.viewpointId);
    } else if (id === "recenter") {
      state.seated = !state.seated;
      comfort.setHeightOffset(state.seated ? -0.35 : 0);
    }
    syncVisuals();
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
      onSelectStart: (_index, ray) => {
        if (!vrInput || !ray) return;
        const hit = vrInput.hitTest(ray, [panel.mesh])[0];
        if (hit && hit.object === panel.mesh && hit.uv) {
          const btn = panel.hitTestUV(hit.uv.x, hit.uv.y);
          if (btn) handleAction(btn.id);
        }
      },
      onThumbstick: (index, axes) => {
        if (index === 1 && axes) comfort.processThumbstick(axes.x);
      },
      onSecondaryButton: () => {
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
      enterBtn.hidden = false;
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
        state.strokeProgress = (state.strokeProgress + frameDt * 0.18) % 1;
        syncVisuals();
      }

      if (vrInput && sessionCtrl.isActive()) {
        vrInput.update(frameDt);
      }

      if (dirtyHUD) refreshHUD();
      renderer.render(scene, camera);

      window.__machinesVR = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        state: { ...state },
        metrics: evaluateMachinesVR(state),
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
      enterBtn.hidden = true;
    }
  });

  if (isSimFlag()) {
    ensureRenderer();
    simActive = true;
    overlayRefs.overlay.style.display = "flex";
    enterBtn.hidden = true;
  }

  return { state };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initMachinesVR(), { once: true });
  } else {
    initMachinesVR();
  }
}
