// Rock Clock Lab Quest 3S bench: local-floor, snap turn, grab/drop specimens.
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  VRInput,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";
import {
  CLOCKS,
  SPECIMENS,
  DEEP_TIME_LAYERS,
  SUPERPOSITION_NOTE,
  VR_BENCH,
  XR_BUDGET,
  createLattice,
  stepLattice,
  latticeCounts,
  measureSpecimen,
  formatRatio,
  formatAge,
} from "../rd-physics.js";

const DRAW_CALL_BUDGET = XR_BUDGET.drawCalls;
const TRIANGLE_BUDGET = XR_BUDGET.triangles;
const SNAP_TURN_DEG = 30;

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
    specimenId: "charcoal",
    heldId: null,
    inBay: null,
    playing: !calm,
    halfLives: 0,
    lattice: createLattice(XR_BUDGET.latticeCount, "C14", 21),
    measurement: measureSpecimen("charcoal", "C14"),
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
    new THREE.CircleGeometry(4.2, 32),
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

  const bayGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.22, 0.01, 0.16),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9 })
  );
  root.add(bayGlow);

  const crystal = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.018, 0.018, 0.018),
    new THREE.MeshLambertMaterial({ color: 0xffffff }),
    XR_BUDGET.latticeCount
  );
  crystal.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  crystal.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(XR_BUDGET.latticeCount * 3), 3);
  root.add(crystal);

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  const specimens = SPECIMENS.map((spec, i) => {
    const mesh = new THREE.Mesh(
      new THREE.DodecahedronGeometry(0.045, 0),
      new THREE.MeshLambertMaterial({ color: [0xe69f00, 0x56b4e9, 0x009e73, 0xf0e442, 0xd55e00, 0xcc79a7][i] })
    );
    mesh.userData.specimenId = spec.id;
    root.add(mesh);
    return mesh;
  });

  const wall = new THREE.Group();
  root.add(wall);
  const wallColors = [0xe69f00, 0x56b4e9, 0x009e73];
  DEEP_TIME_LAYERS.forEach((layer, i) => {
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.12, 0.08),
      new THREE.MeshLambertMaterial({ color: wallColors[i] })
    );
    slab.position.set(0, 0.28 - i * 0.14, 0);
    wall.add(slab);
  });

  const wallLabel = makePanel(1600, 512, 1.04);
  wall.add(wallLabel.mesh);

  const hud = makePanel(1408, 1024, 0.70);
  const board = makePanel(1408, 896, 0.72);
  scene.add(hud.mesh, board.mesh);

  const comfort = createVRComfort({
    snapAngleDeg: SNAP_TURN_DEG,
    rig,
    viewpoints: [{ id: "bench", position: [0, 0, 0], yawDeg: 0 }],
    initialViewpointId: "bench",
  });

  let vrInput = null;
  let dirty = true;
  const raycaster = new THREE.Raycaster();

  function placeWorld() {
    const y = state.benchY;
    bench.position.set(0, y, -0.72);
    bay.position.set(0.42, y + 0.07, -0.62);
    bayGlow.position.set(0.42, y + 0.12, -0.62);
    crystal.position.set(-0.28, y + 0.16, -0.70);
    wall.position.set(0, y + 0.34, -1.32);
    wallLabel.mesh.position.set(0, 0.22, 0.08);
    specimens.forEach((mesh, i) => {
      if (state.heldId === mesh.userData.specimenId) return;
      if (state.inBay === mesh.userData.specimenId) {
        mesh.position.set(0.42, y + 0.16, -0.62);
      } else {
        mesh.position.set(-0.50 + i * 0.14, y + 0.10, -0.40);
      }
    });
    hud.mesh.position.set(-0.62, y + 0.16, -0.28);
    hud.mesh.rotation.set(-0.08, 0.22, 0);
    board.mesh.position.set(0.64, y + 0.18, -0.30);
    board.mesh.rotation.set(-0.08, -0.22, 0);
    const maxY = state.standing ? 1.7 : VR_BENCH.seatedMaxY;
    hud.mesh.position.y = Math.min(hud.mesh.position.y, maxY - 0.26);
    board.mesh.position.y = Math.min(board.mesh.position.y, maxY - 0.24);
  }

  function updateCrystal() {
    const counts = latticeCounts(state.lattice);
    const n = state.lattice.count;
    const side = 8;
    for (let i = 0; i < n; i++) {
      const x = (i % side) - 3.5;
      const y = Math.floor(i / side) % 6;
      const z = Math.floor(i / (side * 6)) - 3.5;
      dummy.position.set(x * 0.024, y * 0.024, z * 0.024);
      dummy.updateMatrix();
      crystal.setMatrixAt(i, dummy.matrix);
      const atom = state.lattice.atoms[i];
      if (atom.state === "parent") color.set("#56B4E9");
      else if (atom.branch === "Ca-40") color.set("#009E73");
      else color.set("#E69F00");
      crystal.setColorAt(i, color);
    }
    crystal.instanceMatrix.needsUpdate = true;
    if (crystal.instanceColor) crystal.instanceColor.needsUpdate = true;
    return counts;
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
    ctx.font = "700 68px Segoe UI, sans-serif";
    ctx.fillText("Rock Clock Bench", 48, 92);
    ctx.font = "600 56px Segoe UI, sans-serif";
    ctx.fillStyle = "#C9D3DF";
    ctx.fillText(state.standing ? "Standing bench 1.02 m" : "Seated bench 0.88 m", 48, 164);

    const buttons = [
      { id: "clock-C14", label: "C-14", x: 48, y: 200 },
      { id: "clock-K40", label: "K-40", x: 264, y: 200 },
      { id: "clock-U238", label: "U-238", x: 480, y: 200 },
      { id: "play", label: state.playing ? "Pause" : "Play", x: 696, y: 200 },
      { id: "reset", label: "Reset", x: 912, y: 200 },
      { id: "height", label: state.standing ? "Sit" : "Stand", x: 1128, y: 200 },
      { id: "measure", label: "Measure Bay", x: 48, y: 340 },
      { id: "clear", label: "Clear Bay", x: 400, y: 340 },
    ];
    hud.buttons = buttons.map((b) => ({ ...b, w: b.id === "measure" || b.id === "clear" ? 320 : 200, h: 112 }));
    for (const b of hud.buttons) {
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
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "600 56px Segoe UI, sans-serif";
    ctx.fillText("Grab a rock, drop it in the bay.", 48, 530);
    ctx.fillStyle = "#C9D3DF";
    ctx.fillText("Snap turn is 30 deg. No smooth yaw.", 48, 610);
    ctx.fillText("Held: " + (state.heldId || "none"), 48, 690);
    ctx.fillText("Bay: " + (state.inBay || "empty"), 48, 770);
    hud.tex.needsUpdate = true;
  }

  function paintBoard() {
    const ctx = board.ctx;
    const w = board.canvas.width;
    const h = board.canvas.height;
    const m = state.measurement;
    const clock = CLOCKS[state.clockId];
    ctx.clearRect(0, 0, w, h);
    roundRect(ctx, 8, 8, w - 16, h - 16, 28);
    ctx.fillStyle = "#0E141B";
    ctx.fill();
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#E69F00";
    ctx.stroke();
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 68px Segoe UI, sans-serif";
    ctx.fillText("Telemetry Board", 48, 92);
    ctx.font = "600 56px Segoe UI, sans-serif";
    ctx.fillStyle = "#C9D3DF";
    const spec = SPECIMENS.find((s) => s.id === (state.inBay || state.specimenId));
    ctx.fillText(spec ? spec.name : "No specimen", 48, 168);
    ctx.fillStyle = "#F4EFE6";
    if (clock.id === "C14") {
      ctx.fillText("C-14 Remaining (P / N_0)", 48, 250);
      ctx.fillText(formatRatio(m.observable.value), 48, 322);
      ctx.fillText("t = -(t_half / ln 2) * ln(P / N_0)", 48, 394);
    } else {
      ctx.fillText(clock.observableLabel, 48, 250);
      ctx.fillText(formatRatio(m.observable.value), 48, 322);
      ctx.fillText(clock.formula.slice(0, 34), 48, 394);
    }
    ctx.fillText("Status: " + m.status, 48, 474);
    ctx.fillText("Age: " + m.ageLabel, 48, 546);
    ctx.fillStyle = "#C9D3DF";
    const line = (m.explanation || "").slice(0, 42);
    ctx.fillText(line, 48, 626);
    ctx.fillText("See About notes for AMS and clocks.", 48, 698);
    board.tex.needsUpdate = true;
  }

  function paintWall() {
    const ctx = wallLabel.ctx;
    ctx.clearRect(0, 0, 1600, 512);
    ctx.fillStyle = "#0E141B";
    ctx.fillRect(0, 0, 1600, 512);
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 56px Segoe UI, sans-serif";
    ctx.fillText("Deep Time Wall", 36, 70);
    ctx.font = "600 56px Segoe UI, sans-serif";
    DEEP_TIME_LAYERS.forEach((layer, i) => {
      ctx.fillText(layer.label, 36, 150 + i * 70);
    });
    ctx.font = "600 56px Segoe UI, sans-serif";
    ctx.fillStyle = "#C9D3DF";
    ctx.fillText("Bracket 66.8 Ma to 66.0 Ma.", 36, 390);
    wallLabel.tex.needsUpdate = true;
  }

  function applyControl(id) {
    if (id.startsWith("clock-")) {
      state.clockId = id.slice(6);
      state.lattice = createLattice(XR_BUDGET.latticeCount, state.clockId, 21);
      state.halfLives = 0;
    } else if (id === "play") state.playing = !state.playing;
    else if (id === "reset") {
      state.lattice = createLattice(XR_BUDGET.latticeCount, state.clockId, 22);
      state.halfLives = 0;
    } else if (id === "height") {
      state.standing = !state.standing;
      state.benchY = state.standing ? VR_BENCH.standingM : VR_BENCH.seatedM;
    } else if (id === "measure") {
      const sid = state.inBay || state.specimenId;
      state.measurement = measureSpecimen(sid, state.clockId);
    } else if (id === "clear") {
      state.inBay = null;
    }
    dirty = true;
    placeWorld();
  }

  function dropOrGrab(specimenId) {
    if (state.heldId === specimenId) {
      state.heldId = null;
      state.inBay = specimenId;
      state.specimenId = specimenId;
      state.measurement = measureSpecimen(specimenId, state.clockId);
    } else if (!state.heldId) {
      state.heldId = specimenId;
      if (state.inBay === specimenId) state.inBay = null;
    } else {
      state.heldId = specimenId;
    }
    dirty = true;
    placeWorld();
  }

  function applySimCamera() {
    const eye = state.standing ? 1.55 : 1.22;
    camera.fov = 70;
    camera.updateProjectionMatrix();
    camera.position.set(0, eye, 1.12);
    camera.lookAt(0, state.benchY + 0.28, -0.82);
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
    if (hits[0]) dropOrGrab(hits[0].object.userData.specimenId);
    const bayHit = raycaster.intersectObject(bay, false)[0];
    if (bayHit && state.heldId) dropOrGrab(state.heldId);
  }

  placeWorld();
  updateCrystal();
  paintHud();
  paintBoard();
  paintWall();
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
          if (hits[0]) dropOrGrab(hits[0].object.userData.specimenId);
        },
        onThumbstick: (i, axes) => {
          if (i === 1) comfort.processThumbstick(axes.x);
        },
      });
    },
    onSessionStart: () => { canvas.style.display = "block"; },
    onSessionEnd: () => {
      canvas.style.display = sim ? "block" : "none";
      vrInput && vrInput.dispose();
      vrInput = null;
    },
  });

  const clock = new THREE.Clock();
  function frame() {
    const dt = clock.getDelta();
    if (state.playing) {
      const half = CLOCKS[state.clockId].halfLifeYr;
      stepLattice(state.lattice, dt * half * 0.18);
      state.halfLives = state.lattice.elapsedYr / half;
      if (state.halfLives > 6) {
        state.lattice = createLattice(XR_BUDGET.latticeCount, state.clockId, 30);
      }
    }
    updateCrystal();
    if (vrInput) vrInput.update(dt);
    if (sim) {
      rig.rotation.y = comfort.yawRad || 0;
      applySimCamera();
    }
    if (dirty) {
      paintHud();
      paintBoard();
      dirty = false;
    } else {
      paintBoard();
    }
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);

  const diag = {
    moduleId: "radiometric-dating",
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() { return { ...state, lattice: undefined }; },
    budget: { drawCalls: DRAW_CALL_BUDGET, triangles: TRIANGLE_BUDGET },
    snapTurnDeg: SNAP_TURN_DEG,
    bench: VR_BENCH,
    selectControl: (id) => applyControl(id),
    dropSpecimen: (id) => { state.heldId = id; dropOrGrab(id); },
    measure: () => measureSpecimen(state.inBay || state.specimenId, state.clockId),
    wallNote: SUPERPOSITION_NOTE,
  };
  window.__POPBOARD_XRSIM__ = diag;
  window.__RD_VR__ = diag;

  return { session, state, diag, canvas, sim };
}

if (typeof window !== "undefined" && qs().get("xrsim") === "1") {
  startRadiometricVR();
}
