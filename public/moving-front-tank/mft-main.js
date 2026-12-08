// Moving-Front Tank: page wiring. Desktop and phone use the HTML controls and a fixed camera with gentle
// orbit; a headset gets a real-size tank on a table, a control panel, and controller or hand rays.
import * as THREE from "../vendor/three/three.module.min.js";
import { OrbitControls } from "../vendor/three/OrbitControls.js";
import { XRInput } from "../night-sky/ns-input.js";
import { forwardStudyQuery } from "../board-return.js?v=20261022a";
import { TANK, DT_RANGE, Q_RANGE, createRun, stepRun, judgePrediction, densities } from "./mft-model.js";
import { createApparatus, FLOOR_Y, TABLE_Y } from "./mft-scene.js";
import { createPanel } from "./mft-panel.js";

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const params = new URLSearchParams(location.search);
const num = (k, d, r) => { const v = parseFloat(params.get(k)); return Number.isFinite(v) ? clamp(v, r.min, r.max) : d; };

// ---------- state ----------
const SPEEDS = [1, 2, 4];
const st = {
  mode: params.get("mode") === "warm" ? "warm" : "cold",
  dT: Math.round(num("dT", DT_RANGE.def, DT_RANGE)),
  Q: +num("Q", Q_RANGE.def, Q_RANGE).toFixed(2),
  speed: SPEEDS.includes(+params.get("speed")) ? +params.get("speed") : 1,
  stage: "predict",          // predict -> ready -> running -> done
  pred: null,                // { x, y } metres in the tank slice
  judged: null,
  labels: params.get("labels") !== "0",
  autoOpenAt: 0,
};
let run = createRun(st);

// ---------- three ----------
const canvas = $("scene");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.xr.enabled = true;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0xe6ebf1);
scene.add(new THREE.HemisphereLight(0xffffff, 0xb9c2cc, 2.2));
const sun = new THREE.DirectionalLight(0xffffff, 1.6); sun.position.set(1.2, 3, 2.5); scene.add(sun);
const camera = new THREE.PerspectiveCamera(35, 1, 0.03, 30);
const world = new THREE.Group(); scene.add(world);
const app = createApparatus(); world.add(app.root);
app.setMode(st.mode);
app.labels.visible = st.labels;

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 0.6; controls.maxDistance = 5;
controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.62;
controls.enablePan = false;

// Camera views. dir points from the target toward the camera; box is what must fit on screen (w x h, metres).
const VIEWS = {
  wide: { target: [0.06, 1.0, 0], dir: [0.1, 0.2, 1], w: 1.9, h: 1.25 },
  tank: { target: [0, FLOOR_Y + 0.15, 0], dir: [0, 0.12, 1], w: 1.12, h: 0.42 },
  iso: { target: [0.04, 1.0, 0], dir: [-0.75, 0.62, 1], w: 1.8, h: 1.3 },
};
const VIEW_ORDER = ["wide", "tank", "iso"];
let view = VIEWS[params.get("view")] ? params.get("view") : "wide";
// The controls cover part of the screen (a side card on wide screens, a bottom sheet on phones), so the view
// is shifted with setViewOffset to centre the apparatus in the uncovered part, and fitted to that part.
function freeArea() {
  const w = innerWidth, h = innerHeight, c = $("controls");
  if (document.body.classList.contains("rec") || renderer.xr.isPresenting || !c) return { w, h, ox: 0, oy: 0 };
  const r = c.getBoundingClientRect();
  if (innerWidth > 760) { const cw = r.width + 24; return { w: w - cw, h: h - 56, ox: cw / 2, oy: -28 }; }
  const ch = h - r.top + 8; return { w, h: h - ch - 56, ox: 0, oy: (ch - 56) / 2 };
}
function applyView(name) {
  view = name;
  const v = VIEWS[name];
  const fa = freeArea();
  const W = innerWidth, H = innerHeight;
  camera.setViewOffset(W, H, fa.ox, fa.oy, W, H);
  const vf = THREE.MathUtils.degToRad(camera.fov) / 2;
  const hf = Math.atan(Math.tan(vf) * fa.w / Math.max(1, H));
  const vfa = Math.atan(Math.tan(vf) * fa.h / H);
  const dist = Math.max(v.h / 2 / Math.tan(vfa), v.w / 2 / Math.tan(hf)) * 1.06 + 0.12;
  const dir = new THREE.Vector3(...v.dir).normalize();
  controls.target.set(...v.target);
  camera.position.copy(controls.target).addScaledVector(dir, dist);
  controls.update();
}
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  if (!renderer.xr.isPresenting) applyView(view);
}
addEventListener("resize", resize);
if (innerWidth / innerHeight < 0.9 && !params.get("view")) view = "tank";
resize();

// ---------- headset panel ----------
const panel = createPanel();
scene.add(panel.mesh);
panel.mesh.visible = false;

// ---------- UI ----------
const ui = {
  dT: $("dT"), flow: $("flow"), dTOut: $("dTOut"), flowOut: $("flowOut"), valve: $("valveBtn"), replay: $("replayBtn"),
  reset: $("resetBtn"), speed: $("speedBtn"), readout: $("readout"), banner: $("banner"), graph: $("graph"),
};
ui.dT.value = st.dT; ui.flow.value = st.Q;
const newWord = () => (st.mode === "cold" ? "cold" : "warm");

function promptText() {
  if (st.stage === "predict") return { text: `Predict first: tap the tank where the new ${newWord()} water will go.`, cls: "" };
  if (st.stage === "ready") return { text: "Prediction placed. Open the valve to test it.", cls: "" };
  if (st.stage === "running") {
    if (run.empty) return { text: "The reservoir is empty.", cls: "" };
    if (!run.open) return { text: "Valve closed. No inflow, so nothing spills; the front keeps spreading on its own.", cls: "" };
    return { text: st.mode === "cold" ? "Cold water is flowing in. Watch where it goes." : "Warm water is flowing in. Watch where it goes.", cls: "" };
  }
  const j = st.judged;
  if (!j) return { text: "", cls: "" };
  const how = st.mode === "cold" ? "it slid in along the floor and lifted the warm water, with a steep, blunt nose" : "it spread over the cold water in a long, thin wedge";
  return { text: `You predicted ${j.said}. The ${newWord()} water went ${j.went}: ${how}.`, cls: j.right ? "good" : "miss" };
}

function fmt(v, d) { return v.toFixed(d); }
function readoutLines() {
  const p = densities(st.dT), c = run.cur;
  const showCur = c.h > 0;
  return [
    ["Cold water", `${fmt(p.Tc, 0)} \u00b0C, ${fmt(p.rhoC, 2)} kg/m\u00b3`],
    ["Warm water", `${fmt(p.Tw, 0)} \u00b0C, ${fmt(p.rhoW, 2)} kg/m\u00b3`],
    ["\u0394\u03c1", `${fmt(p.drho, 2)} kg/m\u00b3`],
    ["g\u2032 = g\u0394\u03c1/\u03c1", `${fmt(p.gp * 100, 2)} cm/s\u00b2`],
    ["Inflow Q", run.open && !run.empty ? `${fmt(st.Q, 2)} L/s` : "0 (valve shut)"],
    ["Current depth h", showCur ? `${fmt(c.h * 100, 1)} cm` : "\u2013"],
    ["\u221a(g\u2032h)", showCur ? `${fmt(c.c * 100, 2)} cm/s` : "\u2013"],
    ["Front speed U", showCur ? `${fmt(c.U * 100, 2)} cm/s` : "\u2013"],
    ["Fr = U/\u221a(g\u2032h)", showCur ? fmt(c.Fr, 2) + (c.forced ? " (pushed by inflow)" : "") : "\u2013"],
    ["Front position", `${fmt(run.xf * 100, 1)} cm`],
    ["Time", `${fmt(run.t, 1)} s`],
    ["In the bucket", `${fmt((run.vOutWarm + run.vOutCold) * 1000, 1)} L`],
  ];
}

let lastUi = 0;
function syncUi(force) {
  ui.dTOut.textContent = `${st.dT} \u00b0C (${10} to ${10 + st.dT} \u00b0C)`;
  ui.flowOut.textContent = `${st.Q.toFixed(2)} L/s`;
  document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === st.mode)));
  ui.valve.disabled = st.stage === "predict" || run.empty;
  ui.valve.textContent = run.open ? "Close valve" : "Open valve";
  ui.valve.classList.toggle("primary", !run.open);
  ui.speed.textContent = `${st.speed}x`;
  const pr = promptText();
  ui.banner.textContent = pr.text; ui.banner.className = "banner " + pr.cls;
  ui.readout.innerHTML = readoutLines().map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  drawGraph();
  const cap = $("recCap");
  cap.textContent = `${st.mode === "cold" ? "Cold front" : "Warm front"} \u00b7 \u0394T ${st.dT} \u00b0C \u00b7 Q ${st.Q.toFixed(2)} L/s \u00b7 front ${fmt(run.xf * 100, 0)} cm \u00b7 U ${fmt(run.cur.U * 100, 1)} cm/s \u00b7 ${fmt(run.t, 1)} s`;
  // the headset panel is a 1024 px canvas texture: redraw it at most twice a second unless something was pressed
  const now = performance.now();
  if (force || (panel.mesh.visible && now - lastPanel > 500)) { lastPanel = now; drawPanel(); }
}
let lastPanel = 0;
function drawPanel() {
  const pr = promptText(); const c = run.cur;
  panel.draw({
    mode: st.mode, dT: st.dT, Q: st.Q, open: run.open, canOpen: st.stage !== "predict" && !run.empty, speed: st.speed, labels: st.labels,
    prompt: pr.text, promptColor: pr.cls === "good" ? "#1f7a46" : pr.cls === "miss" ? "#b03a20" : "#1c232b",
    lines: [
      `g\u2032 ${fmt(densities(st.dT).gp * 100, 2)} cm/s\u00b2   h ${fmt(c.h * 100, 1)} cm   \u221a(g\u2032h) ${fmt(c.c * 100, 2)} cm/s`,
      `Front speed U ${fmt(c.U * 100, 2)} cm/s   Fr ${fmt(c.Fr, 2)}${c.forced ? " (pushed)" : ""}`,
      `Front at ${fmt(run.xf * 100, 1)} cm   time ${fmt(run.t, 1)} s`,
    ],
  });
}
function drawGraph() {
  const cv = ui.graph; if (!cv || cv.offsetParent === null) return;
  const g = cv.getContext("2d"), W = cv.width, H = cv.height, m = { l: 46, r: 10, t: 10, b: 30 };
  g.clearRect(0, 0, W, H);
  const tMax = Math.max(40, Math.ceil((run.t + 5) / 10) * 10);
  const X = (t) => m.l + t / tMax * (W - m.l - m.r), Y = (x) => H - m.b - x / TANK.L * (H - m.t - m.b);
  g.strokeStyle = "#c6ced6"; g.lineWidth = 1; g.font = "20px system-ui, sans-serif"; g.fillStyle = "#4c5865";
  for (let x = 0; x <= 1.0001; x += 0.5) { g.beginPath(); g.moveTo(m.l, Y(x)); g.lineTo(W - m.r, Y(x)); g.stroke(); g.fillText(`${Math.round(x * 100)}`, 6, Y(x) + 7); }
  g.fillText("front position (cm)", m.l + 6, m.t + 18);
  g.fillText(`time (s), 0 to ${tMax}`, m.l + 4, H - 6);
  g.strokeStyle = st.mode === "cold" ? "#2b62b8" : "#c4472a"; g.lineWidth = 3; g.beginPath();
  run.track.forEach(([t, x], i) => (i ? g.lineTo(X(t), Y(x)) : g.moveTo(X(t), Y(x))));
  if (run.t > 0) g.lineTo(X(run.t), Y(run.xf));
  g.stroke();
}

function newRun({ keepPrediction } = {}) {
  run = createRun(st);
  st.judged = null;
  if (!keepPrediction) { st.pred = null; st.stage = "predict"; app.setPrediction(null); }
  else st.stage = st.pred ? "ready" : "predict";
  syncUi(true);
}
function setMode(m) { if (m === st.mode) return; st.mode = m; app.setMode(m); newRun(); }
function toggleValve() {
  if (st.stage === "predict" || run.empty) return;
  run.open = !run.open;
  if (run.open && st.stage === "ready") st.stage = "running";
  syncUi(true);
}
function replay() {
  newRun({ keepPrediction: true });
  if (st.pred) st.autoOpenAt = performance.now() + 900;
}
function setPrediction(p) {
  if (!p || (st.stage !== "predict" && st.stage !== "ready")) return false;
  st.pred = p; st.stage = "ready"; app.setPrediction(p); syncUi(true);
  return true;
}
function setDT(v) { st.dT = clamp(Math.round(v), DT_RANGE.min, DT_RANGE.max); run.dT = st.dT; ui.dT.value = st.dT; syncUi(true); }
function setQ(v) { st.Q = +clamp(v, Q_RANGE.min, Q_RANGE.max).toFixed(2); run.Q = st.Q; ui.flow.value = st.Q; syncUi(true); }
function cycleSpeed() { st.speed = SPEEDS[(SPEEDS.indexOf(st.speed) + 1) % SPEEDS.length]; syncUi(true); }
function setLabels(on) { st.labels = on; app.labels.visible = on; syncUi(true); }

document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.mode)));
ui.dT.addEventListener("input", () => setDT(+ui.dT.value));
ui.flow.addEventListener("input", () => setQ(+ui.flow.value));
ui.valve.addEventListener("click", toggleValve);
ui.replay.addEventListener("click", replay);
ui.reset.addEventListener("click", () => newRun());
ui.speed.addEventListener("click", cycleSpeed);
$("viewBtn").addEventListener("click", () => applyView(VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length]));
function setRec(on) {
  document.body.classList.toggle("rec", on);
  $("recCap").hidden = !on;
  if (on && params.get("cap") === "0") document.body.classList.add("nocap");
  $("recExit").hidden = !on;
  resize();
}
$("recBtn").addEventListener("click", () => setRec(true));
$("recExit").addEventListener("click", () => setRec(false));
$("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  const qs = forwardStudyQuery(location.search).toString();
  history.replaceState(null, "", qs ? "?" + qs : location.pathname);
  location.href = "study.html" + location.search;
});
const openAbout = () => { $("about").hidden = false; $("aboutOk").focus(); };
$("helpBtn").addEventListener("click", openAbout);
$("aboutOk").addEventListener("click", () => { $("about").hidden = true; $("helpBtn").focus(); });
addEventListener("keydown", (e) => {
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.key !== "Escape") return;
  if (e.key === "Escape") { if (!$("about").hidden) $("about").hidden = true; else if (document.body.classList.contains("rec")) setRec(false); return; }
  if (e.target && e.target.closest && e.target.closest("button") && (e.key === " " || e.key === "Enter")) return;
  const k = e.key.toLowerCase();
  if (k === " ") { e.preventDefault(); toggleValve(); }
  else if (k === "r") replay();
  else if (k === "h") setRec(!document.body.classList.contains("rec"));
  else if (k === "v") applyView(VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length]);
  else if (k === "l") setLabels(!st.labels);
  else if (k === "c") document.body.classList.toggle("nocap");
});

// prediction by tap or click on the tank (a drag orbits the camera instead)
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function tankHitFromScreen(cx, cy) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = raycaster.intersectObject(app.fluid, false)[0];
  return hit ? app.toTank(hit.point) : null;
}
let down = null;
canvas.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener("pointerup", (e) => {
  if (!down) return;
  const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6; down = null;
  if (!moved) setPrediction(tankHitFromScreen(e.clientX, e.clientY));
});
canvas.addEventListener("pointermove", (e) => {
  if (renderer.xr.isPresenting || (st.stage !== "predict" && st.stage !== "ready") || e.pointerType === "touch") { app.setHover(null); return; }
  app.setHover(tankHitFromScreen(e.clientX, e.clientY));
});

// ---------- headset ----------
const aimDots = [0, 1].map(() => {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.008, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffc21a, depthTest: false, transparent: true }));
  m.renderOrder = 60; m.visible = false; scene.add(m); return m;
});
function freshRay(i) {
  const c = xrInput.ctrl[i] && xrInput.ctrl[i].c; if (!c) return null;
  c.updateMatrixWorld(true);
  const o = new THREE.Vector3().setFromMatrixPosition(c.matrixWorld);
  const d = new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld);
  return { origin: o, dir: d };
}
function xrHit(i) { return rayHit(freshRay(i)); }
function rayHit(ray) {
  if (!ray) return null;
  raycaster.set(ray.origin, ray.dir);
  const targets = panel.mesh.visible ? [panel.mesh, app.fluid] : [app.fluid];
  const hit = raycaster.intersectObjects(targets, false)[0];
  return hit || null;
}
const hoverIds = [null, null];
const xrInput = new XRInput(THREE, renderer, scene, {
  onHover(i) {
    if (!renderer.xr.isPresenting) return;
    const hit = xrHit(i);
    aimDots[i].visible = !!hit; if (hit) aimDots[i].position.copy(hit.point);
    xrInput.setRayLength(i, hit ? Math.max(0.05, hit.distance) : 3);
    hoverIds[i] = hit && hit.object === panel.mesh ? panel.hitId(hit.uv) : null;
    if (panel.setHover(hoverIds[0] || hoverIds[1])) drawPanel();
    if (hit && hit.object === app.fluid && (st.stage === "predict" || st.stage === "ready")) app.setHover(app.toTank(hit.point));
    else if (!hoverIds[0] && !hoverIds[1] && i === 1) app.setHover(null);
  },
  onSelectStart(i) { selectWith(xrHit(i)); },
  onSelectEnd() {},
  onScrubHours() {},
  onTogglePanel() { panel.mesh.visible = !panel.mesh.visible; if (panel.mesh.visible) drawPanel(); },
});
function selectWith(hit) {
  if (!hit) return null;
  if (hit.object === panel.mesh) { const id = panel.hitId(hit.uv); pressPanel(id); return id; }
  if (hit.object === app.fluid) { setPrediction(app.toTank(hit.point)); return "tank"; }
  return null;
}
function pressPanel(id) {
  switch (id) {
    case "cold": case "warm": setMode(id); break;
    case "labels": setLabels(!st.labels); break;
    case "dT-": setDT(st.dT - 1); break;
    case "dT+": setDT(st.dT + 1); break;
    case "Q-": setQ(st.Q - 0.05); break;
    case "Q+": setQ(st.Q + 0.05); break;
    case "valve": toggleValve(); break;
    case "replay": replay(); break;
    case "reset": newRun(); break;
    case "speed": cycleSpeed(); break;
    default: return;
  }
  drawPanel();
}
// headset layout: the tank front glass sits about 0.85 m in front of where the headset started
function placeForHeadset() {
  world.position.set(0, 0, -0.9);
  panel.mesh.position.set(0.62, TABLE_Y + 0.24, -0.42);
  panel.mesh.rotation.set(-0.5, -0.85, 0, "YXZ"); // faces the starting head position, tilted up
  panel.mesh.visible = true; drawPanel();
}
async function enterVR() {
  const session = await navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "hand-tracking"] });
  renderer.xr.setFoveation(1);
  await renderer.xr.setSession(session);
  controls.enabled = false;
  camera.clearViewOffset();
  placeForHeadset();
  session.addEventListener("end", () => {
    world.position.set(0, 0, 0); panel.mesh.visible = false; controls.enabled = true;
    aimDots.forEach((d) => { d.visible = false; }); app.setHover(null); resize();
  });
}
if (navigator.xr && navigator.xr.isSessionSupported) {
  navigator.xr.isSessionSupported("immersive-vr").then((ok) => { $("vrBtn").hidden = !ok; }).catch(() => {});
}
$("vrBtn").addEventListener("click", () => enterVR().catch(() => { ui.banner.textContent = "The headset did not open. The screen version still works."; }));

// ---------- loop ----------
if (params.get("rec") === "1") setRec(true);
// ?pred=x,y (metres) places a prediction for scripted takes; ?open=1 opens the valve once one is placed
if (params.get("pred")) {
  const [px, py] = params.get("pred").split(",").map(Number);
  if (Number.isFinite(px) && Number.isFinite(py)) setPrediction({ x: clamp(px, 0, TANK.L), y: clamp(py, 0, TANK.D) });
}
if (params.get("open") === "1" && st.pred) st.autoOpenAt = performance.now() + 1200;
syncUi(true);
resize();

let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (st.autoOpenAt && now >= st.autoOpenAt) { st.autoOpenAt = 0; if (!run.open && st.stage === "ready") toggleValve(); }
  if (st.stage === "running" || st.stage === "done") {
    const simDt = dt * st.speed, n = Math.ceil(simDt / 0.02);
    for (let i = 0; i < n; i++) stepRun(run, simDt / n);
    if (st.stage === "running" && run.arrived && run.t - run.tArrive > 2.5) {
      st.stage = "done"; st.judged = st.pred ? judgePrediction(st.mode, st.pred.y) : null; syncUi(true);
    }
  } else stepRun(run, 0);
  app.update(run, now / 1000, dt * st.speed);
  if (now - lastUi > 200) { lastUi = now; syncUi(false); }
  if (!renderer.xr.isPresenting && controls.enabled) controls.update();
  else xrInput.update(dt);
  renderer.render(scene, camera);
});
// Test hooks. vrSim(origin, dir) runs a controller select along a world-space ray, the same path a trigger or
// pinch takes in the headset; vrLayout(eye) shows the headset layout on screen from an eye point.
window.__mft = {
  st, get run() { return run; }, setPrediction, toggleValve, replay, setMode, applyView, setRec,
  vrSim(o, d) { world.updateMatrixWorld(true); panel.mesh.updateMatrixWorld(true); return selectWith(rayHit({ origin: new THREE.Vector3(...o), dir: new THREE.Vector3(...d).normalize() })); },
  vrLayout(eye = [0, 1.45, 0]) {
    placeForHeadset(); controls.enabled = false; camera.clearViewOffset(); camera.fov = 90; camera.updateProjectionMatrix();
    camera.position.set(...eye); camera.lookAt(0.1, 1.0, -0.8); document.body.classList.add("rec"); this.vr = true;
  },
  panelPoint(px, py) { // panel canvas pixel to a world point, to aim test rays at buttons
    panel.mesh.updateMatrixWorld(true);
    return new THREE.Vector3((px / 1024 - 0.5) * 0.52, (0.5 - py / 760) * 0.52 * 760 / 1024, 0).applyMatrix4(panel.mesh.matrixWorld).toArray();
  },
};
