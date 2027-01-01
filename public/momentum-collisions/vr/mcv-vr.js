// Module #27: Momentum & Collisions Lab Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Uses vendored Three.js r170, public/shared/vr-kit/, and ../momentum-physics.js. Zero em dashes.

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
  TRACK_VISUAL_SCALE,
  MCV_VIEWPOINTS,
  MCV_DISCLAIMER,
  WALL_IMPULSE_NOTE,
  GLANCING_CAVEAT,
  createMomentumVRState,
  applyMomentumPreset,
  toggleWallStops,
  stepMomentum1D,
  evaluateMomentumVR,
  getMomentumPanelButtons,
} from "./mcv-vr-model.js";

installEffectiveTextProbe();

function isSimFlag() {
  return new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "mcvVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Momentum and Collisions VR View");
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
  badge.textContent = "Momentum & Collisions VR (Quest 3S WebXR | 1D + 2D)";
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
  exitBtn.id = "mcvVrExitBtn";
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

function wrapCanvasText(ctx, text, x, y, maxW, lineH) {
  const words = String(text).split(/\s+/);
  let line = "";
  let yy = y;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  for (const word of words) {
    const trial = line ? line + " " + word : word;
    if (ctx.measureText(trial).width <= maxW) line = trial;
    else {
      if (line) ctx.fillText(line, x, yy);
      line = word;
      yy += lineH;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

function createTelemetryBoard() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 840;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.94, 0.771),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );

  function draw(state, ev) {
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 1024, 840);
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, 1000, 816);

    ctx.fillStyle = "#E6B84C";
    ctx.font = "700 70px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("MOMENTUM & IMPULSE", 40, 80);

    const drawRow = (label, value, y, valueColor) => {
      ctx.font = "600 70px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillStyle = "#B9C4D4";
      ctx.fillText(label, 40, y);
      ctx.textAlign = "right";
      ctx.fillStyle = valueColor;
      ctx.fillText(value, 984, y);
      ctx.textAlign = "left";
    };

    if (state.mode === "impulse") {
      const pu = ev.pulse;
      drawRow("Impulse J", pu.J.toFixed(2) + " N*s", 150, "#56B4E9");
      drawRow("Contact dt", Math.round(pu.dt * 1000) + " ms", 222, "#56B4E9");
      drawRow("Peak force", pu.Fpk.toFixed(1) + " N", 294, "#E69F00");
      drawRow("Average force", pu.Favg.toFixed(1) + " N", 366, "#F3EAD6");

      ctx.strokeStyle = "#56B4E9";
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let i = 0; i <= 40; i++) {
        const u = i / 40;
        const px = 80 + u * 840;
        const py = 620 - Math.sin(Math.PI * u) * 160;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();

      ctx.strokeStyle = "#E6B84C";
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      const yAvg = 620 - (2 / Math.PI) * 160;
      ctx.moveTo(80, yAvg);
      ctx.lineTo(920, yAvg);
      ctx.stroke();
      ctx.setLineDash([]);
    } else if (state.mode === "glancing") {
      const g = ev.glancing;
      drawRow("Impact b/(2R)", state.bFrac.toFixed(2), 150, "#56B4E9");
      drawRow("Angle 1", g.angle1.toFixed(1) + " deg", 222, "#F3EAD6");
      drawRow("Angle 2", g.angle2.toFixed(1) + " deg", 294, "#F3EAD6");
      drawRow("Separation", ev.glancingSepDeg.toFixed(1) + " deg", 366, "#7CE8E0");
      drawRow("px", g.p.x.toFixed(2), 438, "#E6B84C");
      drawRow("py", g.p.y.toFixed(2), 510, "#E6B84C");
      ctx.fillStyle = "#B8B2A6";
      ctx.font = "600 70px system-ui, sans-serif";
      wrapCanvasText(ctx, "Ideal pucks. Real balls can leave 90 deg.", 40, 580, 944, 70);
    } else {
      drawRow("p1", ev.p1.toFixed(2), 148, "#56B4E9");
      drawRow("p2", ev.p2.toFixed(2), 214, "#56B4E9");
      drawRow("Total p", ev.pTot.toFixed(2) + " kg*m/s", 280, "#E6B84C");
      drawRow("v_cm", ev.vCm.toFixed(2) + " m/s", 346, "#F3EAD6");
      drawRow("e", state.e.toFixed(2), 412, "#F3EAD6");
      drawRow("K", ev.kNow.toFixed(2) + " J", 478, "#7CE8E0");
      drawRow("dK", (ev.summary.keTotAfter - ev.summary.keTotBefore).toFixed(2) + " J", 544, "#7CE8E0");
      drawRow("Wall", ev.wallModeLabel, 610, "#B8B2A6");
      if (state.wallHits > 0) {
        drawRow("Wall hit", state.wallImpulseTotal.toFixed(2) + " N*s", 676, "#E69F00");
      } else {
        drawRow("Preset", state.presetId.toUpperCase(), 676, "#B8B2A6");
      }
    }

    ctx.fillStyle = "#B9C4D4";
    ctx.font = "600 70px system-ui, sans-serif";
    wrapCanvasText(ctx, "Track scaled for VR.", 40, 790, 944, 70);
    ctx.textBaseline = "alphabetic";

    tex.needsUpdate = true;
  }

  return { mesh, canvas, draw };
}

export function initMomentumVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  if (!enterBtn) return null;

  const state = createMomentumVRState("elastic");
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
  let hudTimer = 0;

  const originY = 1.05;
  const originZ = -0.95;
  const presetOrder = ["elastic", "inelastic", "sticky", "equal", "headon", "heavy"];
  let presetIdx = 0;

  let trackMesh = null;
  let airTableMesh = null;
  let cart1Mesh = null;
  let cart2Mesh = null;
  let puck1Mesh = null;
  let puck2Mesh = null;
  let comMarker = null;
  let arrowP1 = null;
  let arrowP2 = null;
  let diorama = null;

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060a14);

    camera = new THREE.PerspectiveCamera(82, window.innerWidth / window.innerHeight, 0.05, 40);
    camera.position.set(0, 1.42, 1.10);
    camera.lookAt(0, 1.05, -0.55);

    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.HemisphereLight(0xf3ead6, 0x111827, 0.95));
    const keyLight = new THREE.DirectionalLight(0xfff3d6, 0.9);
    keyLight.position.set(2.0, 3.5, 2.0);
    scene.add(keyLight);

    diorama = new THREE.Group();
    diorama.position.set(-0.40, -2.08, 0.96);
    diorama.scale.setScalar(1.96);
    scene.add(diorama);

    const table = new THREE.Mesh(
      new THREE.BoxGeometry(1.34, 0.05, 0.50),
      new THREE.MeshLambertMaterial({ color: 0x243044 })
    );
    table.position.set(0, originY - 0.14, originZ);
    diorama.add(table);

    // 1.12 m machined aluminum 1D air track
    trackMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 0.05, 0.18),
      new THREE.MeshLambertMaterial({ color: 0x8b97a8 })
    );
    trackMesh.position.set(0, originY - 0.08, originZ);
    diorama.add(trackMesh);

    // End-stop bumpers
    const stopMat = new THREE.MeshLambertMaterial({ color: 0x94a3b8 });
    const leftStop = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.18), stopMat);
    leftStop.position.set(-0.57, originY - 0.02, originZ);
    const rightStop = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.18), stopMat);
    rightStop.position.set(0.57, originY - 0.02, originZ);
    diorama.add(leftStop, rightStop);

    // 0.84 x 0.64 m 2D glancing air table
    airTableMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.84, 0.04, 0.64),
      new THREE.MeshLambertMaterial({ color: 0x111827 })
    );
    airTableMesh.position.set(0, originY - 0.08, originZ);
    airTableMesh.visible = false;
    diorama.add(airTableMesh);

    // Cart 1 (Observatory Cyan bevel-box)
    cart1Mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.09, 0.11),
      new THREE.MeshLambertMaterial({ color: 0x56b4e9 })
    );
    diorama.add(cart1Mesh);

    // Cart 2 (Signal Amber rounded-hood cylinder-capped box)
    cart2Mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.065, 0.075, 0.10, 12),
      new THREE.MeshLambertMaterial({ color: 0xe69f00 })
    );
    diorama.add(cart2Mesh);

    // 2D Glancing Pucks (Cyan cylinder vs Amber octagon)
    puck1Mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.03, 20),
      new THREE.MeshLambertMaterial({ color: 0x56b4e9 })
    );
    puck2Mesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.045, 0.03, 8),
      new THREE.MeshLambertMaterial({ color: 0xe69f00 })
    );
    puck1Mesh.visible = false;
    puck2Mesh.visible = false;
    diorama.add(puck1Mesh, puck2Mesh);

    // CoM Brass Gold Diamond Reticle
    comMarker = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.032, 0),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, toneMapped: false })
    );
    diorama.add(comMarker);

    // Momentum arrows
    arrowP1 = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.2, 0x56b4e9);
    arrowP2 = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.2, 0xe69f00);
    diorama.add(arrowP1, arrowP2);

    panel = createHudPanel({
      title: "Momentum Lab",
      width: 680,
      height: 1100,
      worldWidth: 0.80,
      columns: 2,
      fontPx: 56,
      buttonHeight: 112,
      padding: 16,
      gap: 8,
      buttons: getMomentumPanelButtons(state),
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
          .addScaledVector(forward, Math.cos(az) * 1.72)
          .addScaledVector(right, Math.sin(az) * 1.72);
        mesh.position.y = eye.y + 0.02;
        mesh.lookAt(eye.x, mesh.position.y, eye.z);
      };
      place(telemetry.mesh, -18);
      place(panel.mesh, 18);
    }

    comfort = createVRComfort({
      snapAngleDeg: 30,
      viewpoints: MCV_VIEWPOINTS,
      initialViewpointId: "front",
      rig,
    });

    syncVisuals();
    refreshHUD();
  }

  function syncVisuals() {
    const ev = evaluateMomentumVR(state);
    const is2D = state.mode === "glancing";

    trackMesh.visible = !is2D;
    cart1Mesh.visible = !is2D;
    cart2Mesh.visible = !is2D;
    airTableMesh.visible = is2D;
    puck1Mesh.visible = is2D;
    puck2Mesh.visible = is2D;

    if (!is2D) {
      const comShift = state.mode === "com" ? ev.xCm : 0;
      const x1Vis = (state.x1 - comShift) * TRACK_VISUAL_SCALE;
      const x2Vis = (state.x2 - comShift) * TRACK_VISUAL_SCALE;
      cart1Mesh.position.set(x1Vis, originY, originZ);
      cart2Mesh.position.set(x2Vis, originY, originZ);

      comMarker.visible = state.showCoM;
      comMarker.position.set((ev.xCm - comShift) * TRACK_VISUAL_SCALE, originY + 0.14, originZ);

      arrowP1.visible = Math.abs(ev.p1) > 0.02;
      arrowP1.position.set(x1Vis, originY + 0.09, originZ);
      arrowP1.setDirection(new THREE.Vector3(ev.p1 >= 0 ? 1 : -1, 0, 0));
      arrowP1.setLength(Math.min(0.32, Math.max(0.06, Math.abs(ev.p1) * 0.08)));

      arrowP2.visible = Math.abs(ev.p2) > 0.02;
      arrowP2.position.set(x2Vis, originY + 0.09, originZ);
      arrowP2.setDirection(new THREE.Vector3(ev.p2 >= 0 ? 1 : -1, 0, 0));
      arrowP2.setLength(Math.min(0.32, Math.max(0.06, Math.abs(ev.p2) * 0.08)));
    } else {
      const phase = (state.t * 0.5) % 1.0;
      const g = ev.glancing;
      const bOff = state.bFrac * 0.09;
      if (phase < 0.4) {
        const u = phase / 0.4;
        puck1Mesh.position.set(-0.30 + u * 0.24, originY - 0.04, originZ - bOff);
        puck2Mesh.position.set(0.0, originY - 0.04, originZ);
      } else {
        const u = (phase - 0.4) / 0.6;
        puck1Mesh.position.set(-0.06 + g.v1.x * u * 0.14, originY - 0.04, originZ - bOff - g.v1.y * u * 0.14);
        puck2Mesh.position.set(g.v2.x * u * 0.14, originY - 0.04, originZ - g.v2.y * u * 0.14);
      }
      comMarker.visible = false;
      arrowP1.visible = true;
      arrowP1.position.copy(puck1Mesh.position);
      const d1 = new THREE.Vector3(g.v1.x, 0, -g.v1.y).normalize();
      arrowP1.setDirection(d1.lengthSq() > 0 ? d1 : new THREE.Vector3(1, 0, 0));
      arrowP1.setLength(0.18);

      arrowP2.visible = true;
      arrowP2.position.copy(puck2Mesh.position);
      const d2 = new THREE.Vector3(g.v2.x, 0, -g.v2.y).normalize();
      arrowP2.setDirection(d2.lengthSq() > 0 ? d2 : new THREE.Vector3(1, 0, 0));
      arrowP2.setLength(0.18);
    }

    return ev;
  }

  function refreshHUD() {
    dirtyHUD = false;
    panel.mesh.visible = state.hudVisible;
    telemetry.mesh.visible = state.hudVisible;
    panel.setButtons([...getMomentumPanelButtons(state), { id: "exit", label: "Exit VR" }]);
    panel.render();
    telemetry.draw(state, evaluateMomentumVR(state));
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
        playing: state.playing,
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
      applyMomentumPreset(state, state.presetId);
    } else if (id === "preset") {
      presetIdx = (presetIdx + 1) % presetOrder.length;
      applyMomentumPreset(state, presetOrder[presetIdx]);
    } else if (id === "wall") {
      toggleWallStops(state);
    } else if (id === "play") {
      state.playing = !state.playing;
    } else if (id === "reset") {
      applyMomentumPreset(state, state.presetId);
    } else if (id === "slow") {
      state.timeScale = state.timeScale < 1 ? 1.0 : 0.25;
    } else if (id === "eCycle") {
      state.e = state.e >= 0.99 ? 0.0 : state.e < 0.4 ? 0.5 : 1.0;
    } else if (id === "dtCycle") {
      if (state.mode === "glancing") {
        state.bFrac = state.bFrac >= 0.85 ? 0.25 : +(state.bFrac + 0.25).toFixed(2);
      } else {
        state.barrierDt = state.barrierDt >= 0.04 ? 0.01 : +(state.barrierDt + 0.01).toFixed(3);
      }
    } else if (id === "comToggle") {
      state.showCoM = !state.showCoM;
    } else if (id === "view") {
      state.viewpointId = state.viewpointId === "front" ? "overhead" : "front";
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
        stepMomentum1D(state, frameDt * state.timeScale);
        syncVisuals();
        hudTimer += frameDt;
        if (hudTimer >= 0.12) {
          hudTimer = 0;
          telemetry.draw(state, evaluateMomentumVR(state));
        }
      }

      if (vrInput && sessionCtrl.isActive()) {
        vrInput.update(frameDt);
      }

      if (dirtyHUD) refreshHUD();
      renderer.render(scene, camera);

      window.__momentumVR = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        state: { ...state },
        metrics: evaluateMomentumVR(state),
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
    document.addEventListener("DOMContentLoaded", () => initMomentumVR(), { once: true });
  } else {
    initMomentumVR();
  }
}
