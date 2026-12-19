// Rock Clock Lab Quest 3S bench: local-floor, snap turn, grab/drop specimens.
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  VRInput,
  createVRComfort,
  isReducedMotion,
  isWebXRSupported,
} from "../../shared/vr-kit/index.js";
import {
  CLOCKS,
  SPECIMENS,
  DEEP_TIME_LAYERS,
  SUPERPOSITION_NOTE,
  TIMELINE_MARKS,
  VR_BENCH,
  XR_BUDGET,
  createLattice,
  stepLattice,
  latticeCounts,
  measureSpecimen,
  formatRatio,
  formatAge,
  formatPercent,
  decayCurve,
} from "../rd-physics.js";

const DRAW_CALL_BUDGET = XR_BUDGET.drawCalls;
const TRIANGLE_BUDGET = XR_BUDGET.triangles;
const SNAP_TURN_DEG = 30;
const HUD_W = 1440;
const HUD_H = 1100;
const BOARD_W = 1440;
const BOARD_H = 1440;
const TRACE_SAMPLE = 0.15;
const SPECIMEN_SPACING = 0.24;
const SPECIMEN_LABEL_W = 0.15;
const SPECIMEN_ROW_X0 = -0.46;

let bootPromise = null;

function qs() {
  return new URLSearchParams(location.search);
}

function makePanel(w, h, worldW) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW, worldW * (h / w)),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );
  return { canvas, ctx: canvas.getContext("2d"), tex, mesh, buttons: [] };
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function hitButtons(panel, u, v) {
  const x = u * panel.canvas.width;
  const y = (1 - v) * panel.canvas.height;
  return panel.buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) || null;
}

function wrapText(ctx, text, x, y, maxWidth, lineH) {
  const words = String(text || "").split(/\s+/);
  let line = "";
  let yy = y;
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineH;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

export async function startRadiometricVR() {
  if (bootPromise) return bootPromise;
  bootPromise = boot();
  return bootPromise;
}

async function boot() {
  const sim = qs().get("xrsim") === "1";
  const calm = qs().get("calm") === "1" || isReducedMotion();

  const state = {
    standing: false,
    benchY: VR_BENCH.seatedM,
    clockId: "C14",
    specimenId: "mammoth",
    heldId: null,
    inBay: null,
    playing: !calm,
    halfLives: 0,
    lattice: createLattice(XR_BUDGET.latticeCount, "C14", 21),
    measurement: measureSpecimen("mammoth", "C14"),
    viewpoint: "bench",
    panelsVisible: true,
    scanT: 0,
    dated: {},
    ready: false,
    trace: [{ t: 0, p: 1 }],
  };

  const canvas = document.createElement("canvas");
  canvas.className = "rd-xr-canvas";
  canvas.setAttribute("aria-label", "Rock Clock VR geochronology bench");
  canvas.style.display = sim ? "block" : "none";
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  renderer.xr.setFramebufferScaleFactor?.(1.0);
  try { renderer.xr.setFoveation?.(1); } catch { /* optional */ }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b16);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 24);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);

  const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x2a2118, 1.0);
  const key = new THREE.DirectionalLight(0xfff1d6, 0.85);
  key.position.set(0.6, 2.2, 1.1);
  scene.add(hemi, key);

  const root = new THREE.Group();
  scene.add(root);

  const floor = new THREE.Mesh(
    new THREE.CircleGeometry(4.2, 24),
    new THREE.MeshLambertMaterial({ color: 0x141a28 })
  );
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  const bench = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.06, 0.78),
    new THREE.MeshLambertMaterial({ color: 0x3b2a1c })
  );
  root.add(bench);

  const bay = new THREE.Mesh(
    new THREE.BoxGeometry(0.28, 0.08, 0.22),
    new THREE.MeshLambertMaterial({ color: 0x1d3348 })
  );
  root.add(bay);

  const scanPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(0.26, 0.18),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9, transparent: true, opacity: 0, side: THREE.DoubleSide })
  );
  scanPlane.rotation.x = -Math.PI / 2;
  root.add(scanPlane);

  const parentMesh = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.011, 8, 6),
    new THREE.MeshLambertMaterial({ color: 0x56b4e9 }),
    XR_BUDGET.latticeCount
  );
  const daughterMesh = new THREE.InstancedMesh(
    new THREE.OctahedronGeometry(0.012, 0),
    new THREE.MeshLambertMaterial({ color: 0xe69f00 }),
    XR_BUDGET.latticeCount
  );
  const caMesh = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.018, 0.018, 0.018),
    new THREE.MeshLambertMaterial({ color: 0x94a3b8 }),
    XR_BUDGET.latticeCount
  );
  const flashMesh = new THREE.InstancedMesh(
    new THREE.TorusGeometry(0.016, 0.003, 6, 12),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 }),
    16
  );
  parentMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  daughterMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  caMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  flashMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(parentMesh, daughterMesh, caMesh, flashMesh);

  const dummy = new THREE.Object3D();
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);

  const specimenGeos = [
    new THREE.SphereGeometry(0.045, 10, 8),
    new THREE.CylinderGeometry(0.03, 0.035, 0.09, 8),
    new THREE.ConeGeometry(0.05, 0.08, 6),
    new THREE.BoxGeometry(0.08, 0.04, 0.06),
    new THREE.OctahedronGeometry(0.048, 0),
    new THREE.DodecahedronGeometry(0.045, 0),
  ];
  function makeSpecimenLabel(text) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#0E141B";
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = "#F4EFE6";
    g.font = "700 56px Segoe UI, sans-serif";
    g.fillText(text, 16, 80);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(SPECIMEN_LABEL_W, SPECIMEN_LABEL_W * (128 / 512)),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide })
    );
    return mesh;
  }

  const specimens = SPECIMENS.map((spec, i) => {
    const mesh = new THREE.Mesh(
      specimenGeos[i],
      new THREE.MeshLambertMaterial({ color: [0xe69f00, 0x56b4e9, 0x009e73, 0xf0e442, 0xd55e00, 0xcc79a7][i] })
    );
    mesh.userData.specimenId = spec.id;
    const label = makeSpecimenLabel(spec.shortName);
    label.position.set(0, 0.16, 0.05);
    mesh.userData.label = label;
    mesh.add(label);
    root.add(mesh);
    return mesh;
  });

  const trapRim = new THREE.Mesh(
    new THREE.TorusGeometry(0.06, 0.006, 8, 16),
    new THREE.MeshBasicMaterial({ color: 0xe69f00 })
  );
  trapRim.visible = false;
  root.add(trapRim);

  const nameplate = makePanel(1408, 180, 1.35);
  root.add(nameplate.mesh);

  const wall = new THREE.Group();
  root.add(wall);
  const wallColors = [0xe69f00, 0xc2a36b, 0x009e73];
  const WALL_SEGS = 7;
  DEEP_TIME_LAYERS.forEach((layer, i) => {
    for (let s = 0; s < WALL_SEGS; s++) {
      const t = (s + 0.5) / WALL_SEGS - 0.5;
      const ang = t * 0.55;
      const slab = new THREE.Mesh(
        new THREE.BoxGeometry(1.8 / WALL_SEGS + 0.01, 0.22, 0.12),
        new THREE.MeshLambertMaterial({ color: wallColors[i] })
      );
      slab.position.set(Math.sin(ang) * 1.7, 0.28 - i * 0.24, (1 - Math.cos(ang)) * 0.35);
      slab.rotation.y = ang;
      wall.add(slab);
    }
  });

  const pins = TIMELINE_MARKS.map((mark, i) => {
    const pin = new THREE.Mesh(
      new THREE.SphereGeometry(0.025, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0x56b4e9 })
    );
    const t = i / (TIMELINE_MARKS.length - 1) - 0.5;
    const ang = t * 0.55;
    pin.position.set(Math.sin(ang) * 1.7, -0.42, (1 - Math.cos(ang)) * 0.35 + 0.08);
    pin.userData.markId = mark.id;
    wall.add(pin);
    return pin;
  });

  const wallLabel = makePanel(1600, 420, 1.65);
  wall.add(wallLabel.mesh);

  const hud = makePanel(HUD_W, HUD_H, 0.62);
  const board = makePanel(BOARD_W, BOARD_H, 0.64);
  scene.add(hud.mesh, board.mesh);

  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({ color: 0x060a14, transparent: true, opacity: 0, depthTest: false })
  );
  fade.position.set(0, 0, -0.4);
  fade.renderOrder = 99;
  camera.add(fade);

  const viewpoints = [
    { id: "bench", position: [0, 0, 0], yawDeg: 0 },
    { id: "crystal", position: [0.05, 0.02, -0.28], yawDeg: 0 },
    { id: "wall", position: [0, 0.04, -0.42], yawDeg: 0 },
  ];
  const comfort = createVRComfort({
    snapAngleDeg: SNAP_TURN_DEG,
    rig,
    viewpoints,
    initialViewpointId: "bench",
    onBlink: () => { fadeT = 0.18; },
  });

  let vrInput = null;
  let hudDirty = true;
  let boardDirty = true;
  let nameplateDirty = true;
  let boardAccum = 0;
  let fadeT = 0;
  let boardPaints = 0;
  let sessionHeightChecked = false;
  let traceNext = TRACE_SAMPLE;
  const raycaster = new THREE.Raycaster();
  const labelCamPos = new THREE.Vector3();

  function markAllDirty() {
    hudDirty = true;
    boardDirty = true;
    nameplateDirty = true;
  }

  function refreshMeasurement() {
    const sid = state.inBay || state.specimenId;
    state.measurement = measureSpecimen(sid, state.clockId);
    markAllDirty();
  }

  function placeWorld() {
    const y = state.benchY;
    bench.position.set(0, y, -0.72);
    bay.position.set(0.42, y + 0.07, -0.62);
    scanPlane.position.set(0.42, y + 0.13, -0.62);
    parentMesh.position.set(-0.22, y + 0.16, -0.70);
    daughterMesh.position.copy(parentMesh.position);
    caMesh.position.copy(parentMesh.position);
    flashMesh.position.copy(parentMesh.position);
    wall.position.set(0, y + 0.42, -1.48);
    wallLabel.mesh.position.set(0, 0.62, 0.08);
    nameplate.mesh.position.set(0, y - 0.02, -0.28);
    nameplate.mesh.rotation.set(-1.05, 0, 0);
    specimens.forEach((mesh, i) => {
      if (state.heldId === mesh.userData.specimenId) return;
      if (state.inBay === mesh.userData.specimenId) {
        mesh.position.set(0.42, y + 0.16, -0.62);
      } else {
        mesh.position.set(SPECIMEN_ROW_X0 + i * SPECIMEN_SPACING, y + 0.10, -0.48);
      }
    });
    const trap = state.measurement && state.measurement.trap;
    trapRim.visible = !!trap && !!state.inBay;
    if (trapRim.visible) trapRim.position.set(0.42, y + 0.16, -0.62);
    hud.mesh.position.set(-1.04, y + 0.34, -0.62);
    hud.mesh.rotation.set(-0.08, 0.48, 0);
    board.mesh.position.set(0.94, y + 0.56, -0.62);
    board.mesh.rotation.set(-0.08, -0.48, 0);
    hud.mesh.visible = state.panelsVisible;
    board.mesh.visible = state.panelsVisible;
    const maxY = state.standing ? 1.7 : VR_BENCH.seatedMaxY;
    hud.mesh.position.y = Math.min(hud.mesh.position.y, maxY - 0.18);
  }

  function atomPos(i) {
    const side = 8;
    const x = (i % side) - 3.5;
    const y = Math.floor(i / side) % 6;
    const z = Math.floor(i / (side * 6)) - 3.5;
    return [x * 0.024, y * 0.024, z * 0.024];
  }

  function updateCrystal() {
    const now = performance.now();
    let pCount = 0;
    let dCount = 0;
    let cCount = 0;
    let fCount = 0;
    for (let i = 0; i < state.lattice.count; i++) {
      const atom = state.lattice.atoms[i];
      const [x, y, z] = atomPos(i);
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      if (atom.state === "parent") {
        parentMesh.setMatrixAt(pCount++, dummy.matrix);
      } else if (atom.branch === "Ca-40") {
        caMesh.setMatrixAt(cCount++, dummy.matrix);
      } else {
        daughterMesh.setMatrixAt(dCount++, dummy.matrix);
      }
      if (!calm && atom.flashUntil > now && fCount < 16) {
        flashMesh.setMatrixAt(fCount++, dummy.matrix);
      }
    }
    parentMesh.count = pCount;
    daughterMesh.count = dCount;
    caMesh.count = cCount;
    flashMesh.count = fCount;
    parentMesh.instanceMatrix.needsUpdate = true;
    daughterMesh.instanceMatrix.needsUpdate = true;
    caMesh.instanceMatrix.needsUpdate = true;
    flashMesh.instanceMatrix.needsUpdate = true;
    for (let i = pCount; i < XR_BUDGET.latticeCount; i++) parentMesh.setMatrixAt(i, hidden);
    return latticeCounts(state.lattice);
  }

  function paintHud() {
    const ctx = hud.ctx;
    const w = hud.canvas.width;
    const h = hud.canvas.height;
    ctx.clearRect(0, 0, w, h);
    roundRect(ctx, 8, 8, w - 16, h - 16, 28);
    ctx.fillStyle = "#0E141B";
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#56B4E9";
    ctx.stroke();
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 72px Segoe UI, sans-serif";
    ctx.fillText("Rock Clock Bench", 48, 92);
    ctx.font = "600 56px Segoe UI, sans-serif";
    ctx.fillStyle = "#C9D3DF";
    ctx.fillText(state.standing ? "Standing bench 1.02 m" : "Seated bench 0.88 m", 48, 148);

    const buttons = [
      { id: "clock-C14", label: "C-14", x: 48, y: 200, w: 416, h: 112 },
      { id: "clock-K40", label: "K-40", x: 496, y: 200, w: 416, h: 112 },
      { id: "clock-U238", label: "U-238", x: 944, y: 200, w: 416, h: 112 },
      { id: "play", label: state.playing ? "Pause" : "Play", x: 48, y: 344, w: 416, h: 112 },
      { id: "reset", label: "Reset", x: 496, y: 344, w: 416, h: 112 },
      { id: "height", label: state.standing ? "Sit" : "Stand", x: 944, y: 344, w: 416, h: 112 },
      { id: "measure", label: "Measure Bay", x: 48, y: 488, w: 640, h: 112 },
      { id: "clear", label: "Clear Bay", x: 720, y: 488, w: 640, h: 112 },
      { id: "half", label: "+1 Half-Life", x: 48, y: 632, w: 416, h: 112 },
      { id: "recenter", label: "Recenter", x: 496, y: 632, w: 416, h: 112 },
      { id: "view-bench", label: "Bench", x: 944, y: 632, w: 416, h: 112 },
      { id: "view-crystal", label: "Crystal", x: 48, y: 776, w: 416, h: 112 },
      { id: "view-wall", label: "Wall", x: 496, y: 776, w: 416, h: 112 },
      { id: "turn-left", label: "-30 deg", x: 944, y: 776, w: 416, h: 112 },
      { id: "turn-right", label: "+30 deg", x: 48, y: 920, w: 416, h: 112 },
    ];
    hud.buttons = buttons;
    for (const b of buttons) {
      const active = b.id === "clock-" + state.clockId;
      roundRect(ctx, b.x, b.y, b.w, b.h, 18);
      ctx.fillStyle = active ? "#E69F00" : "#18222E";
      ctx.fill();
      ctx.lineWidth = 4;
      ctx.strokeStyle = active ? "#F0E442" : "#56B4E9";
      ctx.stroke();
      ctx.fillStyle = active ? "#0E141B" : "#F4EFE6";
      ctx.font = "700 56px Segoe UI, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
    }
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    hud.tex.needsUpdate = true;
  }

  function paintBoard() {
    boardPaints += 1;
    const ctx = board.ctx;
    const w = board.canvas.width;
    const h = board.canvas.height;
    const m = state.measurement;
    const clock = CLOCKS[state.clockId];
    const counts = latticeCounts(state.lattice);
    ctx.clearRect(0, 0, w, h);
    roundRect(ctx, 8, 8, w - 16, h - 16, 28);
    ctx.fillStyle = "#0E141B";
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = m.trap ? "#E69F00" : "#56B4E9";
    ctx.stroke();
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 72px Segoe UI, sans-serif";
    ctx.fillText("Telemetry Board", 48, 92);
    ctx.font = "600 56px Segoe UI, sans-serif";
    const spec = SPECIMENS.find((s) => s.id === (state.inBay || state.specimenId));
    ctx.fillText(spec ? spec.name : "No specimen", 48, 160);
    if (clock.id === "C14") {
      ctx.fillText("C-14 Remaining (P / N_0)", 48, 220);
      ctx.fillText(m.trap ? "n/a" : formatRatio(m.observable.value), 48, 280);
      wrapText(ctx, "t = -(t_half / ln 2) * ln(P / N_0)", 48, 340, w - 96, 60);
    } else {
      wrapText(ctx, clock.observableLabel, 48, 220, w - 96, 60);
      ctx.fillText(m.trap ? m.ratioDisplay : formatRatio(m.observable.value), 48, 280);
      wrapText(ctx, clock.formula, 48, 340, w - 96, 60);
    }
    if (clock.id === "K40") {
      ctx.fillText("% Ar-40 " + (m.trap ? "n/a" : formatPercent(m.ar40Fraction)), 48, 470);
      ctx.fillText("% Decayed (Ar-40 + Ca-40) " + (m.trap ? "n/a" : formatPercent(m.totalDecayedFraction)), 48, 530);
    } else {
      ctx.fillText("P% " + (m.trap ? "n/a" : formatPercent(m.remaining)) + "   D% " + (m.trap ? "n/a" : formatPercent(m.daughterFraction)), 48, 470);
    }
    roundRect(ctx, 48, 556, 620, 80, 16);
    ctx.fillStyle = m.trap ? "#E69F00" : "#56B4E9";
    ctx.fill();
    ctx.fillStyle = "#0E141B";
    ctx.font = "700 56px Segoe UI, sans-serif";
    ctx.fillText((m.trap ? "! " : "✓ ") + m.status, 68, 610);
    ctx.fillStyle = "#F4EFE6";
    ctx.fillText("Age: " + m.ageLabel, 700, 610);
    ctx.fillStyle = "#C9D3DF";
    ctx.font = "600 56px Segoe UI, sans-serif";
    const explainBottom = wrapText(ctx, m.explanation, 48, 700, w - 96, 60);

    const pts = decayCurve(state.clockId, 6, 40);
    const curveTop = explainBottom + 48;
    ctx.strokeStyle = "rgba(201,211,223,0.35)";
    ctx.beginPath();
    ctx.moveTo(48, curveTop - 16);
    ctx.lineTo(w - 48, curveTop - 16);
    ctx.stroke();
    ctx.strokeStyle = "#E69F00";
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const x = 48 + (pt.halfLives / 6) * 520;
      const y = curveTop + 110 - pt.remaining * 90;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = "#56B4E9";
    ctx.beginPath();
    state.trace.forEach((pt, i) => {
      const x = 48 + (Math.min(6, pt.t) / 6) * 520;
      const y = curveTop + 110 - pt.p * 90;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    board.tex.needsUpdate = true;
  }

  function paintWall() {
    const ctx = wallLabel.ctx;
    ctx.clearRect(0, 0, 1600, 420);
    ctx.fillStyle = "#0E141B";
    ctx.fillRect(0, 0, 1600, 420);
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 72px Segoe UI, sans-serif";
    ctx.fillText("Deep Time Wall", 36, 80);
    ctx.font = "600 56px Segoe UI, sans-serif";
    DEEP_TIME_LAYERS.forEach((layer, i) => {
      ctx.fillText(layer.label, 36, 160 + i * 64);
    });
    ctx.fillStyle = "#C9D3DF";
    ctx.fillText("Present   10 ka   66 Ma   4.374 Ga   4.57 Ga", 36, 360);
    const core = SPECIMENS.filter((s) => s.track === "core" && state.dated[s.id]).length;
    const bonus = SPECIMENS.filter((s) => s.track === "bonus" && state.dated[s.id]).length;
    ctx.fillText("Core " + core + "/3 · Bonus " + bonus + "/2", 36, 410);
    wallLabel.tex.needsUpdate = true;
    pins.forEach((pin) => {
      const lit = (
        (pin.userData.markId === "10ka" && (state.dated.mammoth || state.dated.cedar)) ||
        (pin.userData.markId === "66ma" && state.dated.kpg_ash) ||
        (pin.userData.markId === "4.374ga" && state.dated.jack_hills_zircon) ||
        (pin.userData.markId === "4.57ga" && state.dated.allende_meteorite)
      );
      pin.material.color.set(lit ? 0xe69f00 : 0x56b4e9);
    });
  }

  function paintNameplate() {
    const ctx = nameplate.ctx;
    ctx.clearRect(0, 0, 1408, 160);
    ctx.fillStyle = "#0E141B";
    ctx.fillRect(0, 0, 1408, 160);
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 56px Segoe UI, sans-serif";
    const spec = SPECIMENS.find((s) => s.id === (state.heldId || state.inBay || state.specimenId));
    ctx.fillText(spec ? spec.name : "Specimen bench", 32, 96);
    nameplate.tex.needsUpdate = true;
  }

  function resetTrace() {
    state.trace = [{ t: 0, p: 1 }];
    traceNext = TRACE_SAMPLE;
  }

  function recordTrace(force) {
    const t = state.halfLives;
    const p = latticeCounts(state.lattice).remaining;
    const last = state.trace[state.trace.length - 1];
    if (force) {
      if (!last || Math.abs(last.t - t) > 1e-6) state.trace.push({ t, p });
      while (traceNext <= t + 1e-9) traceNext += TRACE_SAMPLE;
      return;
    }
    if (t + 1e-9 >= traceNext) {
      if (!last || Math.abs(last.t - t) > 1e-6) state.trace.push({ t, p });
      while (traceNext <= t + 1e-9) traceNext += TRACE_SAMPLE;
    }
  }

  function billboardLabels() {
    const cam = renderer.xr.isPresenting && renderer.xr.getCamera ? renderer.xr.getCamera() : camera;
    cam.getWorldPosition(labelCamPos);
    specimens.forEach((mesh) => {
      const label = mesh.userData.label;
      if (label) label.lookAt(labelCamPos);
    });
  }

  function maybeApplySessionHeight() {
    if (sessionHeightChecked || !renderer.xr.isPresenting) return;
    const cam = renderer.xr.getCamera ? renderer.xr.getCamera() : camera;
    const camY = cam && cam.position ? cam.position.y : 0;
    if (!(camY > 0.3)) return;
    sessionHeightChecked = true;
    state.standing = !(camY < 1.35);
    state.benchY = state.standing ? VR_BENCH.standingM : VR_BENCH.seatedM;
    placeWorld();
    markAllDirty();
  }

  function applyControl(id) {
    if (id.startsWith("clock-")) {
      state.clockId = id.slice(6);
      state.lattice = createLattice(XR_BUDGET.latticeCount, state.clockId, 21);
      state.halfLives = 0;
      resetTrace();
      refreshMeasurement();
    } else if (id === "play") state.playing = !state.playing;
    else if (id === "reset") {
      state.lattice = createLattice(XR_BUDGET.latticeCount, state.clockId, 22);
      state.halfLives = 0;
      resetTrace();
    } else if (id === "height") {
      state.standing = !state.standing;
      state.benchY = state.standing ? VR_BENCH.standingM : VR_BENCH.seatedM;
    } else if (id === "measure") {
      refreshMeasurement();
      state.scanT = 0.8;
      if (state.measurement.ok) state.dated[state.measurement.specimenId] = state.measurement;
    } else if (id === "clear") {
      state.inBay = null;
      refreshMeasurement();
    } else if (id === "half") {
      const half = CLOCKS[state.clockId].halfLifeYr;
      stepLattice(state.lattice, half, performance.now());
      state.halfLives = state.lattice.elapsedYr / half;
      recordTrace(true);
    } else if (id === "recenter") {
      comfort.reset();
      setViewpoint("bench");
    } else if (id === "view-bench") setViewpoint("bench");
    else if (id === "view-crystal") setViewpoint("crystal");
    else if (id === "view-wall") setViewpoint("wall");
    else if (id === "turn-left") comfort.snapTurn(1);
    else if (id === "turn-right") comfort.snapTurn(-1);
    markAllDirty();
    placeWorld();
  }

  function grabSpecimen(specimenId) {
    state.heldId = specimenId;
    if (state.inBay === specimenId) state.inBay = null;
    markAllDirty();
    placeWorld();
    paintNameplate();
  }

  function dropSpecimen() {
    if (!state.heldId) return;
    state.inBay = state.heldId;
    state.specimenId = state.heldId;
    state.heldId = null;
    state.scanT = 0.8;
    refreshMeasurement();
    if (state.measurement.ok) state.dated[state.measurement.specimenId] = state.measurement;
    pulseHaptics();
    placeWorld();
    paintWall();
    paintNameplate();
  }

  function pulseHaptics() {
    const sessionXr = renderer.xr.getSession && renderer.xr.getSession();
    const sources = sessionXr && sessionXr.inputSources ? sessionXr.inputSources : [];
    for (const src of sources) {
      const act = src && src.gamepad && src.gamepad.hapticActuators && src.gamepad.hapticActuators[0];
      if (act && typeof act.pulse === "function") act.pulse(0.35, 60);
    }
  }

  function loadSpecimen(id) {
    state.heldId = id;
    dropSpecimen();
  }

  function setViewpoint(id) {
    state.viewpoint = id;
    fadeT = 0.18;
    comfort.setViewpoint(id, { blink: false });
    if (sim) applySimCamera();
  }

  function applySimCamera() {
    const eye = state.standing ? 1.55 : 1.22;
    camera.fov = 70;
    camera.updateProjectionMatrix();
    if (state.viewpoint === "crystal") {
      camera.position.set(0.05, eye - 0.08, 0.22);
      camera.lookAt(-0.18, state.benchY + 0.18, -0.70);
    } else if (state.viewpoint === "wall") {
      camera.position.set(0, eye, 0.05);
      camera.lookAt(0, state.benchY + 0.55, -1.48);
    } else {
      camera.position.set(0, eye, 0.72);
      camera.lookAt(0, state.benchY + 0.22, -0.82);
    }
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  function pointerSelect(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hudHit = raycaster.intersectObject(hud.mesh, false)[0];
    if (hudHit && hudHit.uv) {
      const btn = hitButtons(hud, hudHit.uv.x, hudHit.uv.y);
      if (btn) applyControl(btn.id);
      return;
    }
    const hits = raycaster.intersectObjects(specimens, false);
    if (hits[0]) {
      if (state.heldId === hits[0].object.userData.specimenId) dropSpecimen();
      else grabSpecimen(hits[0].object.userData.specimenId);
    }
    const bayHit = raycaster.intersectObject(bay, false)[0];
    if (bayHit && state.heldId) dropSpecimen();
  }

  placeWorld();
  updateCrystal();
  paintHud();
  paintBoard();
  paintWall();
  paintNameplate();
  resize();
  window.addEventListener("resize", resize);

  if (sim) {
    applySimCamera();
    canvas.style.display = "block";
    const bar = document.createElement("div");
    bar.className = "rd-xr-bar";
    bar.innerHTML = "<span>Quest 3S preview. Q/E snap turn. Click rocks and the HUD.</span>";
    document.body.appendChild(bar);
    window.addEventListener("keydown", (e) => {
      if (e.key === "q" || e.key === "Q") comfort.snapTurn(1);
      if (e.key === "e" || e.key === "E") comfort.snapTurn(-1);
      if (e.key === "r" || e.key === "R") applyControl("height");
      if (e.key === "1") setViewpoint("bench");
      if (e.key === "2") setViewpoint("crystal");
      if (e.key === "3") setViewpoint("wall");
    });
    canvas.addEventListener("pointerdown", (e) => pointerSelect(e.clientX, e.clientY));
  }

  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, scene, {
        onSelectStart: (i, ray) => {
          raycaster.set(ray.origin, ray.dir);
          const hudHit = raycaster.intersectObject(hud.mesh, false)[0];
          if (hudHit && hudHit.uv) {
            const btn = hitButtons(hud, hudHit.uv.x, hudHit.uv.y);
            if (btn) applyControl(btn.id);
            return;
          }
          const hits = raycaster.intersectObjects(specimens, false);
          if (hits[0]) grabSpecimen(hits[0].object.userData.specimenId);
        },
        onSelectEnd: () => {
          if (state.heldId) dropSpecimen();
        },
        onSqueezeStart: (i, ray) => {
          raycaster.set(ray.origin, ray.dir);
          const hits = raycaster.intersectObjects(specimens, false);
          if (hits[0]) grabSpecimen(hits[0].object.userData.specimenId);
        },
        onSqueezeEnd: () => {
          if (state.heldId) dropSpecimen();
        },
        onThumbstick: (i, axes) => {
          if (i === 1) comfort.processThumbstick(axes.x);
          if (i === 0 && Math.abs(axes.y) > 0.55) {
            const half = CLOCKS[state.clockId].halfLifeYr;
            stepLattice(state.lattice, Math.sign(axes.y) * half * 0.08, performance.now());
            state.halfLives = state.lattice.elapsedYr / half;
            recordTrace(false);
            boardDirty = true;
          }
        },
        onSecondaryButton: () => {
          state.panelsVisible = !state.panelsVisible;
          placeWorld();
        },
      });
    },
    onSessionStart: () => {
      canvas.style.display = "block";
      sessionHeightChecked = false;
      placeWorld();
      markAllDirty();
    },
    onSessionEnd: () => {
      canvas.style.display = sim ? "block" : "none";
      vrInput && vrInput.dispose();
      vrInput = null;
    },
  });

  const clock = new THREE.Clock();
  function frame() {
    const dt = clock.getDelta();
    if (fadeT > 0) {
      fadeT -= dt;
      fade.material.opacity = Math.min(1, Math.max(0, fadeT / 0.18));
    } else fade.material.opacity = 0;
    if (state.scanT > 0) {
      state.scanT -= dt;
      scanPlane.material.opacity = Math.max(0, state.scanT / 0.8) * 0.7;
    } else scanPlane.material.opacity = 0;
    maybeApplySessionHeight();
    if (state.playing) {
      const half = CLOCKS[state.clockId].halfLifeYr;
      stepLattice(state.lattice, dt * half * 0.18, performance.now());
      state.halfLives = state.lattice.elapsedYr / half;
      if (state.halfLives > 6) {
        state.lattice = createLattice(XR_BUDGET.latticeCount, state.clockId, 30);
        state.halfLives = 0;
        resetTrace();
      } else {
        recordTrace(false);
      }
      boardAccum += dt;
    }
    updateCrystal();
    billboardLabels();
    if (vrInput) vrInput.update(dt);
    pollRecenterButtons();
    if (sim) {
      rig.rotation.y = comfort.yawRad || 0;
      applySimCamera();
    }
    if (hudDirty) {
      paintHud();
      hudDirty = false;
    }
    if (nameplateDirty) {
      paintNameplate();
      nameplateDirty = false;
    }
    if (boardDirty || (state.playing && boardAccum >= 0.25)) {
      paintBoard();
      boardDirty = false;
      boardAccum = 0;
    }
    renderer.render(scene, camera);
  }

  let recenterWas = false;
  function pollRecenterButtons() {
    const sessionXr = renderer.xr.getSession && renderer.xr.getSession();
    if (!sessionXr || !sessionXr.inputSources) return;
    let pressed = false;
    for (const src of sessionXr.inputSources) {
      const buttons = src.gamepad && src.gamepad.buttons;
      if (buttons && buttons[4] && buttons[4].pressed) pressed = true;
    }
    if (pressed && !recenterWas) {
      comfort.reset();
      setViewpoint("bench");
    }
    recenterWas = pressed;
  }
  renderer.setAnimationLoop(frame);

  function getStats() {
    return {
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      boardPaints,
      snapTurnDeg: SNAP_TURN_DEG,
      viewpoints: viewpoints.map((v) => v.id),
    };
  }

  const diag = {
    ready: true,
    module: "radiometric-dating",
    moduleId: "radiometric-dating",
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() { return { ...state, lattice: undefined }; },
    budget: { drawCalls: DRAW_CALL_BUDGET, triangles: TRIANGLE_BUDGET },
    snapTurnDeg: SNAP_TURN_DEG,
    bench: VR_BENCH,
    getState: () => ({
      clockId: state.clockId,
      specimenId: state.specimenId,
      inBay: state.inBay,
      measurement: state.measurement,
      viewpoint: state.viewpoint,
      standing: state.standing,
      benchY: state.benchY,
    }),
    setClock: (id) => applyControl("clock-" + id),
    stepHalfLife: () => {
      const half = CLOCKS[state.clockId].halfLifeYr;
      stepLattice(state.lattice, half, performance.now());
      state.halfLives = state.lattice.elapsedYr / half;
      recordTrace(true);
      boardDirty = true;
    },
    loadSpecimen,
    setViewpoint,
    snapTurn: (dir) => comfort.snapTurn(dir >= 0 ? 1 : -1),
    recenter: () => {
      comfort.reset();
      setViewpoint("bench");
    },
    getStats,
    selectControl: (id) => applyControl(id),
    dropSpecimen: (id) => loadSpecimen(id),
    measure: () => measureSpecimen(state.inBay || state.specimenId, state.clockId),
    wallNote: SUPERPOSITION_NOTE,
    hudLayout: hud.buttons,
  };
  state.ready = true;
  window.__POPBOARD_XRSIM__ = diag;
  window.__RD_VR__ = diag;

  return { session, state, diag, canvas, sim };
}

if (typeof window !== "undefined" && qs().get("xrsim") === "1") {
  startRadiometricVR();
}

export { isWebXRSupported };
