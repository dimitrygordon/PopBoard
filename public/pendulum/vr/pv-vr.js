// Module #17a: Single Pendulum Quest 3S WebXR experience & ?xrsim=1 desktop preview.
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
  GRAVITY_PRESETS,
  PENDULUM_DEFAULTS,
  PV_VIEWPOINTS,
  PV_DISCLAIMERS,
  radToDeg,
  smallAnglePeriod,
  exactPeriod,
  smallAngleErrorPercent,
  shmGhostAngle,
  visualRodLength,
  singlePendulumEnergy,
  singlePendulumTension,
  stepSinglePendulumRK4,
  createPendulumVRState,
  resetPendulumState,
  getPendulumPanelButtons,
} from "./pv-vr-model.js";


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


function paintVectorsLabel(panel, buttons) {
  if (!panel || !panel.canvas || !panel.getLayout) return;
  const b = panel.getLayout().buttons.find((x) => x.id === "toggle-vectors");
  const src = buttons.find((x) => x.id === "toggle-vectors");
  if (!b || !src) return;
  const words = String(src.label).split(" ");
  const ctx = panel.canvas.getContext("2d");
  ctx.save();
  ctx.font = "700 62px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.fillStyle = b.active ? "#0E141B" : "#F4EFE6";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  if (words.length > 1 && ctx.measureText(src.label).width > b.width - 20) {
    ctx.fillText(words[0], cx, cy - 34, b.width - 16);
    ctx.fillText(words.slice(1).join(" "), cx, cy + 34, b.width - 16);
  } else {
    ctx.fillText(src.label, cx, cy, b.width - 16);
  }
  ctx.restore();
  const map = panel.mesh && panel.mesh.material && panel.mesh.material.map;
  if (map) map.needsUpdate = true;
}

function isSimFlag() {
  return new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "pvVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Pendulum Physics VR View");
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
  badge.textContent = "Pendulum Physics";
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
  exitBtn.id = "pvVrExitBtn";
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
    const t0 = smallAnglePeriod(state.L, state.g);
    const tEx = exactPeriod(state.L, state.g, state.theta0);
    const errPct = smallAngleErrorPercent(state.theta0);
    const en = singlePendulumEnergy(state.theta, state.omega, state.L, state.m, state.g);
    const eMax = Math.max(0.01, state.E0);

    ctx.fillStyle = "#131B26";
    ctx.fillRect(0, 0, 1024, 768);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 1004, 748);

    ctx.fillStyle = "#E6B84C";
    ctx.font = "700 58px system-ui, sans-serif";
    ctx.fillText("Energy & Period Telemetry", 36, 74);

    ctx.fillStyle = "#F3EAD6";
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText("\u03b8: " + radToDeg(state.theta).toFixed(1) + " deg   \u03c9: " + state.omega.toFixed(2) + " rad/s", 36, 152);
    ctx.fillText("T (small angle): " + t0.toFixed(3) + " s", 36, 224);
    ctx.fillText("T (measured): " + tEx.toFixed(3) + " s", 36, 296);
    ctx.fillStyle = "#E69F00";
    ctx.textAlign = "right";
    ctx.fillText("Error +" + errPct.toFixed(1) + "%", 988, 296);
    ctx.textAlign = "left";


    // Energy bars (K Cyan, U Amber-Gold)
    const barW = 900;
    const kW = Math.min(barW, (en.K / eMax) * barW);
    const uW = Math.min(barW, (en.U / eMax) * barW);
    ctx.fillStyle = "#1D2432";
    ctx.fillRect(36, 336, barW, 44);
    ctx.fillStyle = "#56B4E9";
    ctx.fillRect(36, 336, kW, 44);
    ctx.fillStyle = "#1D2432";
    ctx.fillRect(36, 394, barW, 44);
    ctx.fillStyle = "#E6B84C";
    ctx.fillRect(36, 394, uW, 44);

    ctx.fillStyle = "#F3EAD6";
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.fillText("KE " + en.K.toFixed(2) + " J, PE " + en.U.toFixed(2) + " J, Total " + en.E.toFixed(2) + " J", 36, 510);

    if (state.showEquations) {
      ctx.fillStyle = "#1C2736";
      ctx.fillRect(32, 536, 960, 132);
      ctx.fillStyle = "#56B4E9";
      ctx.font = "600 56px Inter, system-ui, sans-serif";
      ctx.fillText("th''+(g/L)sin(th)+b*th'=0", 44, 594, 936);
      ctx.fillStyle = "#E6A82E";
      ctx.font = "600 56px Inter, system-ui, sans-serif";
      ctx.fillText(PV_DISCLAIMERS.dampingNote, 44, 654, 936);
    } else {
      ctx.fillStyle = "#B9C4D4";
      ctx.font = "600 56px Inter, system-ui, sans-serif";
      ctx.fillText("IDEAL MASSLESS RIG MODEL", 36, 600, 952);
    }

    // Swatch legend on the original legend line. No key=value text.
    ctx.font = "600 56px Inter, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#56B4E9";
    ctx.fillRect(36, 700, 40, 40);
    ctx.fillStyle = "#F3EAD6";
    ctx.fillText("real bob", 92, 720);
    const bobW = ctx.measureText("real bob").width;
    const goldX = 92 + bobW + 48;
    ctx.fillStyle = "#E6B84C";
    ctx.fillRect(goldX, 700, 40, 40);
    ctx.fillStyle = "#F3EAD6";
    ctx.fillText("simple harmonic", goldX + 56, 720);

    tex.needsUpdate = true;
  }

  return { mesh, draw };
}

export function initPendulumVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  if (!enterBtn) return null;

  const state = createPendulumVRState();
  const originY = 1.25;
  const originZ = -0.95;
  const pivotY = originY + 0.42;

  let renderer, scene, camera, rig, vrInput, sessionCtrl, comfort, overlayRefs;
  let panel, telemetry, rodMesh, bobMesh, ghostRod, ghostBob, velArrow, gravArrow, tensArrow, phaseLine;
  let dirtyHUD = true;
  let simActive = false;
  let accum = 0;
  let hudTimer = 0;
  const phasePts = [];
  const MAX_PHASE = 180;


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
    camera.position.set(0, 1.44, 0.88);
    camera.lookAt(0, originY + 0.05, originZ);


    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const dl = new THREE.DirectionalLight(0xfff3d6, 0.75);
    dl.position.set(1.5, 3, 2);
    scene.add(dl);

    // Tabletop & brushed-slate A-frame gantry
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 0.04, 0.65),
      new THREE.MeshLambertMaterial({ color: 0x111827 })
    );
    bench.position.set(0, originY - 0.45, originZ);
    scene.add(bench);

    const pillarMat = new THREE.MeshLambertMaterial({ color: 0x1d2432 });
    const leftPillar = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.028, 0.88, 12), pillarMat);
    leftPillar.position.set(-0.42, originY - 0.01, originZ - 0.08);
    scene.add(leftPillar);
    const rightPillar = leftPillar.clone();
    rightPillar.position.x = 0.42;
    scene.add(rightPillar);

    const crossbar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.90, 12), pillarMat);
    crossbar.rotation.z = Math.PI / 2;
    crossbar.position.set(0, pivotY, originZ - 0.08);
    scene.add(crossbar);

    // Brass pivot bearing
    const pivot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.14, 16),
      new THREE.MeshLambertMaterial({ color: 0xe6b84c })
    );
    pivot.rotation.x = Math.PI / 2;
    pivot.position.set(0, pivotY, originZ);
    scene.add(pivot);

    // Protractor arc (-150 to +150 deg)
    const arcGeo = new THREE.RingGeometry(0.18, 0.21, 48, 1, -Math.PI / 2 - (150 * Math.PI) / 180, (300 * Math.PI) / 180);
    const arc = new THREE.Mesh(
      arcGeo,
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
    );
    arc.position.set(0, pivotY, originZ - 0.02);
    scene.add(arc);

    // Real nonlinear rod + Observatory Cyan bob
    rodMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.007, 0.007, 1, 10),
      new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
    );
    scene.add(rodMesh);

    bobMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.042, 20, 16),
      new THREE.MeshLambertMaterial({ color: 0x56b4e9 })
    );
    scene.add(bobMesh);

    // SHM Ghost bob (Brass wireframe ring at Delta z = -0.06 m)
    ghostRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.004, 0.004, 1, 8),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, transparent: true, opacity: 0.45 })
    );
    scene.add(ghostRod);

    ghostBob = new THREE.Mesh(
      new THREE.TorusGeometry(0.042, 0.007, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, toneMapped: false })
    );
    scene.add(ghostBob);

    // 3D Force / Velocity Vector Arrows
    velArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.2, 0x56b4e9);
    gravArrow = new THREE.ArrowHelper(new THREE.Vector3(0, -1, 0), new THREE.Vector3(), 0.2, 0xe69f00);
    tensArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.2, 0xe6b84c);
    scene.add(velArrow, gravArrow, tensArrow);

    // Floating 3D Phase-Space Portrait beside gantry
    const phaseGeo = new THREE.BufferGeometry();
    phaseGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_PHASE * 3), 3));
    phaseLine = new THREE.Line(phaseGeo, new THREE.LineBasicMaterial({ color: 0x7ce8e0 }));
    scene.add(phaseLine);

    // World-space Control Console
    panel = createVRPanel({
      title: "Pendulum Controls",
      width: 1024,
      height: 1024,
      worldWidth: 0.78,
      fontPx: 62,
      columns: 3,
      buttons: getPendulumPanelButtons(state),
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
      viewpoints: PV_VIEWPOINTS,
      initialViewpointId: "front",
      rig,
    });

    syncVisuals();
    refreshHUD();
  }

  function syncVisuals() {
    const Lvis = visualRodLength(state.L);
    const bx = Lvis * Math.sin(state.theta);
    const by = pivotY - Lvis * Math.cos(state.theta);
    const bobScale = Math.cbrt(state.m);

    bobMesh.position.set(bx, by, originZ);
    bobMesh.scale.setScalar(bobScale);

    rodMesh.position.set(bx * 0.5, (pivotY + by) * 0.5, originZ);
    rodMesh.scale.set(1, Lvis, 1);
    rodMesh.rotation.z = state.theta;

    // SHM Ghost
    const gTheta = shmGhostAngle(state.theta0, state.L, state.g, state.t);
    const gx = Lvis * Math.sin(gTheta);
    const gy = pivotY - Lvis * Math.cos(gTheta);
    ghostBob.visible = state.showGhost;
    ghostRod.visible = state.showGhost;
    ghostBob.position.set(gx, gy, originZ - 0.06);
    ghostRod.position.set(gx * 0.5, (pivotY + gy) * 0.5, originZ - 0.06);
    ghostRod.scale.set(1, Lvis, 1);
    ghostRod.rotation.z = gTheta;

    // Vectors
    velArrow.visible = state.showVectors;
    gravArrow.visible = state.showVectors;
    tensArrow.visible = state.showVectors;
    if (state.showVectors) {
      const pos = bobMesh.position;
      const vMag = Math.abs(state.omega * state.L);
      const vDir = new THREE.Vector3(Math.cos(state.theta), Math.sin(state.theta), 0).multiplyScalar(Math.sign(state.omega || 1));
      velArrow.position.copy(pos);
      velArrow.setDirection(vDir.normalize());
      velArrow.setLength(Math.min(0.28, 0.03 + vMag * 0.06));

      gravArrow.position.copy(pos);
      gravArrow.setDirection(new THREE.Vector3(0, -1, 0));
      gravArrow.setLength(Math.min(0.25, 0.05 + state.m * state.g * 0.012));

      const T = Math.max(0, singlePendulumTension(state.theta, state.omega, state.L, state.m, state.g));
      const tDir = new THREE.Vector3(-Math.sin(state.theta), Math.cos(state.theta), 0).normalize();
      tensArrow.position.copy(pos);
      tensArrow.setDirection(tDir);
      tensArrow.setLength(Math.min(0.28, 0.04 + T * 0.01));
    }

    // Phase portrait point
    phasePts.push([0.58 + state.theta * 0.08, originY + 0.05 + state.omega * 0.035, originZ - 0.02]);
    if (phasePts.length > MAX_PHASE) phasePts.shift();
    const arr = phaseLine.geometry.attributes.position.array;
    for (let i = 0; i < phasePts.length; i++) {
      arr[i * 3] = phasePts[i][0];
      arr[i * 3 + 1] = phasePts[i][1];
      arr[i * 3 + 2] = phasePts[i][2];
    }
    phaseLine.geometry.setDrawRange(0, phasePts.length);
    phaseLine.geometry.attributes.position.needsUpdate = true;
  }

  function refreshHUD() {
    const buttons = getPendulumPanelButtons(state);
    // "Vectors: ON" is wider than one column at 56 px. Blank it so the kit does not
    // draw it past the button edge, then redraw it wrapped onto two lines.
    panel.setButtons(buttons.map((b) => (b.id === "toggle-vectors" ? { ...b, label: " " } : b)));
    panel.render();
    paintVectorsLabel(panel, buttons);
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
      resetPendulumState(state);
      phasePts.length = 0;
    } else if (id === "speed") {
      const speeds = [0.25, 0.5, 1.0];
      state.timeScale = speeds[(speeds.indexOf(state.timeScale) + 1) % speeds.length];
    } else if (id.startsWith("preset-")) {
      const deg = Number(id.replace("preset-", ""));
      resetPendulumState(state, deg);
      phasePts.length = 0;
    } else if (id === "toggle-ghost") {
      state.showGhost = !state.showGhost;
    } else if (id === "toggle-vectors") {
      state.showVectors = !state.showVectors;
    } else if (id === "toggle-damping") {
      state.dampingEnabled = !state.dampingEnabled;
    } else if (id === "cycle-length") {
      const lengths = [0.35, 0.60, 0.85, 1.00];
      const idx = lengths.findIndex((v) => Math.abs(v - state.L) < 0.02);
      state.L = lengths[(idx + 1) % lengths.length];
      resetPendulumState(state);
    } else if (id === "cycle-mass") {
      const masses = [0.5, 1.0, 2.0, 3.0];
      const idx = masses.findIndex((v) => Math.abs(v - state.m) < 0.05);
      state.m = masses[(idx + 1) % masses.length];
      state.E0 = singlePendulumEnergy(state.theta0, 0, state.L, state.m, state.g).E;
    } else if (id === "cycle-planet") {
      const idx = GRAVITY_PRESETS.findIndex((p) => p.id === state.planetId);
      const next = GRAVITY_PRESETS[(idx + 1) % GRAVITY_PRESETS.length];
      state.planetId = next.id;
      state.g = next.g;
      resetPendulumState(state);
    } else if (id === "toggle-eq") {
      state.showEquations = !state.showEquations;
    } else if (id === "cycle-view") {
      state.viewpointIndex = (state.viewpointIndex + 1) % PV_VIEWPOINTS.length;
      comfort.setViewpoint(PV_VIEWPOINTS[state.viewpointIndex].id);
    } else if (id === "recenter") {
      state.seated = !state.seated;
      comfort.setHeightOffset(state.seated ? -0.35 : 0);
    }
    if (id === "exit") {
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
        if (child.dataset.pvPrevVis === undefined) child.dataset.pvPrevVis = child.style.visibility || "";
        child.style.visibility = "hidden";
      } else if (child.dataset.pvPrevVis !== undefined) {
        child.style.visibility = child.dataset.pvPrevVis;
        delete child.dataset.pvPrevVis;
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
    let dragging = false;
    let dragStartX = 0;
    let dragStartTheta = 0;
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
      dragStartTheta = state.theta;
    });
    window.addEventListener("pointermove", (ev) => {
      if (!dragging || !simActive) return;
      const dx = (ev.clientX - dragStartX) / Math.max(180, window.innerWidth);
      state.theta = Math.max(-2.6, Math.min(2.6, dragStartTheta + dx * 3.0));
      state.theta0 = Math.abs(state.theta);
      state.omega = 0;
      syncVisuals();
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
        const maxSteps = PENDULUM_DEFAULTS.maxSubstepsPerFrame * 4;
        let steps = 0;
        while (accum >= PENDULUM_DEFAULTS.dt && steps < maxSteps) {
          stepSinglePendulumRK4(state, PENDULUM_DEFAULTS.dt);
          accum -= PENDULUM_DEFAULTS.dt;
          steps++;
        }
        syncVisuals();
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

      window.__pendulumVR = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        state: { ...state },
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
    document.addEventListener("DOMContentLoaded", () => initPendulumVR(), { once: true });
  } else {
    initPendulumVR();
  }
}
