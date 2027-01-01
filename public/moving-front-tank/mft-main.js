// Moving-Front Tank: page wiring. Desktop and phone use the HTML controls and a fixed camera with gentle
// orbit; a headset gets a real-size tank on a table and controller or hand rays.
import * as THREE from "../vendor/three/three.module.min.js";
import { OrbitControls } from "../vendor/three/OrbitControls.js";
import { XRInput } from "../night-sky/ns-input.js";
import { forwardStudyQuery } from "../board-return.js?v=20261022a";
import { TANK, DT_RANGE, Q_RANGE, MIX_RANGE, RESERVOIR_L, createRun, stepRun, judgePrediction, warmWedgeInfo, densities, isPiling } from "./mft-model.js?v=20261209a";
import { createApparatus, FLOOR_Y, TABLE_Y, VALVE } from "./mft-scene.js?v=20261212a";
import { createConsole, createBoard, createPrompt, CON_PW, CON_PH, CON_HEAD } from "./mft-panel.js?v=20261212a";
import * as VR from "./mft-vr.js?v=20261209a";

const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const params = new URLSearchParams(location.search);
const num = (k, d, r) => { const v = parseFloat(params.get(k)); return Number.isFinite(v) ? clamp(v, r.min, r.max) : d; };

// ---------- state ----------
const SPEEDS = [1, 2, 4, 8];
const EXAGS = [1, 3, 5];
const st = {
  mode: params.get("mode") === "warm" ? "warm" : "cold",
  dT: Math.round(num("dT", DT_RANGE.def, DT_RANGE)),
  Q: +num("Q", Q_RANGE.def, Q_RANGE).toFixed(2),
  mix: +num("mix", MIX_RANGE.def, MIX_RANGE).toFixed(2),
  speed: SPEEDS.includes(+params.get("speed")) ? +params.get("speed") : 1,
  stage: "predict",          // predict -> ready -> running -> done
  pred: null,                // { x, y } metres in the tank slice
  judged: null,
  labels: params.get("labels") !== "0",
  exag: EXAGS.includes(+params.get("exag")) ? +params.get("exag") : 1,
  autoOpenAt: 0,
  nudgeUntil: 0,             // a grab at the valve before a prediction flashes the prompt until this time
  valveUsed: false,          // the on-screen handle has been turned once: the hint goes away
  manual: false,             // test and clip hook: time only moves when advance() is called
};
let run = createRun(st);

// ---------- three ----------
const canvas = $("scene");
// alpha: true so a Class Session can switch passthrough on instantly (clear alpha 0); solo and passthrough OFF clear at alpha 1
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearAlpha(1);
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
app.setMode(st.mode); app.setExag(st.exag);
app.labels.visible = st.labels;

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;
controls.minDistance = 0.6; controls.maxDistance = 5;
controls.minPolarAngle = 0.25; controls.maxPolarAngle = 1.62;
controls.enablePan = false;

// Camera views. dir points from the target toward the camera; box is what must fit on screen (w x h, metres).
function viewBox(name) {
  const tb = app.tankBox();
  if (name === "tank" && innerWidth / innerHeight < 0.9) {   // phones: the valve handle is part of the picture, so it can be turned
    const top = VALVE.y + 0.07, bot = tb.cy - tb.h / 2 - 0.03;
    return { target: [0, (top + bot) / 2, 0], dir: [0, 0.12, 1], w: tb.w * 1.12 + 0.12, h: top - bot };
  }
  if (name === "tank") return { target: [0, tb.cy + 0.05, 0], dir: [0, 0.12, 1], w: tb.w * 1.12 + 0.12, h: tb.h + 0.3 };
  if (name === "iso") return { target: [0.1, 1.04, 0], dir: [-0.75, 0.62, 1], w: 1.95, h: 1.5 };
  return { target: [0.1, 1.04, 0], dir: [0.1, 0.2, 1], w: 1.95, h: 1.5 };
}
const VIEW_ORDER = ["wide", "tank", "iso"];
let view = VIEW_ORDER.includes(params.get("view")) ? params.get("view") : "wide";
// The controls cover part of the screen (a side card on wide screens, a bottom sheet on phones), so the view
// is shifted with setViewOffset to centre the apparatus in the uncovered part, and fitted to that part.
function freeArea() {
  const w = innerWidth, h = innerHeight, c = $("controls");
  if (document.body.classList.contains("rec") || renderer.xr.isPresenting || vrPreview || !c) return { w, h, ox: 0, oy: 0 };
  const r = c.getBoundingClientRect();
  if (innerWidth > 760) { const cw = r.width + 24; return { w: w - cw, h: h - 56, ox: cw / 2, oy: -28 }; }
  const ch = h - r.top + 8; return { w, h: h - ch - 56, ox: 0, oy: (ch - 56) / 2 };
}
function applyView(name) {
  view = name;
  const v = viewBox(name);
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
// Phones: the caption stack goes inside the scrolling bottom sheet, so it never covers the tank. Recording mode
// hides the sheet, so there the captions go back to the bottom of the screen (C still hides them).
const capsHome = $("caps") && $("caps").parentNode, capsNext = $("caps") && $("caps").nextSibling;
// The prompt line goes to the top of the same sheet on phones, so it does not cover the valve handle above the tank.
const bannerHome = $("banner") && $("banner").parentNode, bannerNext = $("banner") && $("banner").nextSibling;
function placeCaps() {
  const caps = $("caps"); if (!caps) return;
  const inSheet = innerWidth <= 760 && !document.body.classList.contains("rec");
  if (inSheet && caps.parentNode !== $("controls")) $("controls").insertBefore(caps, $("readout"));
  else if (!inSheet && caps.parentNode !== capsHome) capsHome.insertBefore(caps, capsNext);
  const ban = $("banner");
  if (inSheet && ban.parentNode !== $("controls")) $("controls").insertBefore(ban, $("controls").firstChild);
  else if (!inSheet && ban.parentNode !== bannerHome) bannerHome.insertBefore(ban, bannerNext);
}
let vrPreview = false;
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const c = $("controls");
  if (c && innerWidth <= 760) document.documentElement.style.setProperty("--sheet-h", (h - c.getBoundingClientRect().top + 8) + "px");
  placeCaps();
  if (!renderer.xr.isPresenting && !vrPreview) applyView(view);
}
addEventListener("resize", resize);
if (innerWidth / innerHeight < 0.9 && !params.get("view")) view = "tank";

// ---------- headset furniture ----------
// Table console, caption board and step arrow live in the apparatus frame, so they move with the table. They show only in
// a headset (or in the desktop headset preview used for testing).
const con = createConsole();
con.group.position.set(-0.10, TABLE_Y, 0.265);
const board = createBoard();
const prompt = createPrompt();
world.add(con.group, board.mesh, prompt.group);
con.group.visible = board.mesh.visible = false;
const vrActive = () => renderer.xr.isPresenting || vrPreview;
function layoutBoard() {
  const tb = app.tankBox();
  board.mesh.position.set(0.40, tb.cy + tb.h / 2 + 0.10 + board.usedM / 2, -0.32);   // bottom edge stays 10 cm above the tank
}
function setVrFurniture(on) { con.group.visible = on; board.mesh.visible = on; if (on) layoutBoard(); else { prompt.set(null); app.setValveHot(false); } }

// ---------- UI ----------
const ui = {
  dT: $("dT"), flow: $("flow"), dTOut: $("dTOut"), flowOut: $("flowOut"), valve: $("valveBtn"), replay: $("replayBtn"),
  reset: $("resetBtn"), speed: $("speedBtn"), readout: $("readout"), banner: $("banner"), graph: $("graph"),
  exag: $("exagBtn"),
};
ui.dT.value = st.dT; ui.flow.value = st.Q;

const INFO_LINE = "Real fronts: both air masses are moving, and cold fronts usually travel faster than warm fronts. Tank speeds are not real front speeds.";
// The warm-mode caption. Final wording cleared by Tesla; kept in this one constant so a later change is one edit.
const WARM_CAPTION = "Warm front drawn like a real one: a long, gentle slope. In this tank, warm water spreads from one feed port along the top, so real tank water would form a rounded nose like the cold front, just flipped upside down. In the atmosphere, advancing warm air slides up and over retreating cold air across hundreds of kilometers. Friction with the ground slows the cold air near the surface, so the warm air rides far ahead over it and the front stretches into a gentle slope.";
const PILE_LINE = "a cold air mass piling up, no longer a moving front.";
const LIMIT_LINE = "The top spill line removes warm water, so this layer cannot deepen. That is a limit of the apparatus, not a property of warm fronts.";
const mixLine = () => (st.mix <= 1.001 ? "Shape assumes little mixing at the port. Real mixing would make the current thicker and its dye paler." : `Port mixing m = ${st.mix.toFixed(2)}: flux times m, g\u2032 divided by m, dye paler by 1/m. The dye wisps are a drawn texture, not data.`);

function promptText() {
  if (st.stage === "predict" && st.nudgeUntil > performance.now()) return { text: "Make your prediction first. Tap the tank where the new water will go, then turn the valve.", cls: "nudge" };
  if (st.stage === "predict") return { text: "Predict first: tap the tank where the new water will go. Up, down, or straight across?", cls: "" };
  if (st.stage === "ready") return { text: "Prediction placed. Open the valve to test it.", cls: "" };
  if (st.stage === "running") {
    if (run.empty) return { text: "The reservoir is empty.", cls: "" };
    if (!run.open) return { text: "Valve closed. No inflow, so nothing spills; the current keeps spreading on its own.", cls: "" };
    return { text: "Water is flowing in. Watch where it goes.", cls: "" };
  }
  const j = st.judged;
  if (!j) return { text: "", cls: "" };
  let how;
  if (st.mode === "cold") how = "It sank from the port as a plume, ran along the floor and lifted the warm water ahead of a steep, blunt head.";
  else how = "It rose from the port and spread along the top, drawn as a long, gentle wedge.";
  return { text: `You predicted ${j.said}. The water went ${j.went}. ${how}`, cls: j.right ? "good" : "miss" };
}

/** Warm-front model only: what the drawn wedge is, kept apart from the gravity-current h and U above. */
function warmRows() {
  const w = warmWedgeInfo(run);
  if (st.mode !== "warm") return [];
  if (!w) return [["Warm wedge (drawn)", "forms after the entry plume"]];
  const cover = w.target > 0 ? w.drawn / w.target : 1;
  return [
    ["Warm wedge, inlet thickness", `${fmt(w.inlet * 100, 1)} cm (drawn)`],
    ["Warm wedge, tip thickness", `${fmt(w.tip * 100, 1)} cm`],
    ...(cover < 0.995 ? [["Warm wedge, drawn area", `${fmt(cover * 100, 0)}% of the current fluid`]] : []),
  ];
}
function fmt(v, d) { return v.toFixed(d); }
const resLeft = () => Math.max(0, RESERVOIR_L - run.vIn * 1000);
function readoutLines() {
  const p = densities(st.dT), c = run.cur;
  const showCur = c.h > 0;
  const plume = run.phase === "plume" ? `${fmt(run.pf * 100, 0)}% of the way (${fmt(run.plume.t, 1)} s)` : run.phase === "current" ? "collapsed into the current" : `${fmt(run.plume.t, 1)} s to fall or rise D/2`;
  return [
    ["Cold water", `${fmt(p.Tc, 0)} \u00b0C, ${fmt(p.rhoC, 2)} kg/m\u00b3`],
    ["Warm water", `${fmt(p.Tw, 0)} \u00b0C, ${fmt(p.rhoW, 2)} kg/m\u00b3`],
    ["\u0394\u03c1", `${fmt(p.drho, 2)} kg/m\u00b3`],
    ["g\u2032 = g\u0394\u03c1/\u03c1", `${fmt(p.gp * 100, 2)} cm/s\u00b2`],
    ["Inflow Q", run.open && !run.empty ? `${fmt(st.Q, 2)} L/s` : "0 (valve shut)"],
    ["Reservoir left", `${fmt(resLeft(), 1)} of ${RESERVOIR_L} L`],
    ["Entry plume", plume],
    ["Port mixing m", fmt(st.mix, 2)],
    ["Current depth h", showCur ? `${fmt(c.h * 100, 1)} cm` : "-"],
    ["\u221a(g\u2032h)", showCur ? `${fmt(c.c * 100, 2)} cm/s` : "-"],
    ["Front speed U", showCur ? `${fmt(c.U * 100, 2)} cm/s` : "-"],
    ["Fr = U/\u221a(g\u2032h)", showCur ? fmt(c.Fr, 2) + (c.forced ? " (pushed by inflow)" : "") : "-"],
    ...warmRows(),
    ["Front position", run.arrived ? "at the far wall" : `${fmt(run.xf * 100, 1)} cm`],
    ["Time", `${fmt(run.t, 1)} s`],
    ["In the bucket", `${fmt((run.vOutWarm + run.vOutCold) * 1000, 1)} L`],
  ];
}

let lastUi = 0;
function setCap(id, text) { const el = $(id); const on = !!text; if (el.hidden === on) el.hidden = !on; if (el.textContent !== (text || "")) el.textContent = text || ""; }
function syncCaptions() {
  setCap("capMix", mixLine());
  setCap("capWarm", st.mode === "warm" ? WARM_CAPTION : "");
  setCap("capPile", isPiling(run) ? PILE_LINE : "");
  setCap("capLimit", st.mode === "warm" && run.arrived ? LIMIT_LINE : "");
  const cap = $("recCap");
  const txt = `${st.mode === "cold" ? "Cold-front model" : "Warm-front model"} \u00b7 \u0394T ${st.dT} \u00b0C \u00b7 Q ${st.Q.toFixed(2)} L/s \u00b7 front ${run.arrived ? "at far wall" : fmt(run.xf * 100, 0) + " cm"} \u00b7 U ${fmt(run.cur.U * 100, 1)} cm/s \u00b7 ${fmt(run.t, 1)} s`;
  if (cap.textContent !== txt) cap.textContent = txt;
}
function syncUi(force) {
  ui.dTOut.textContent = `${st.dT} \u00b0C (${10} to ${10 + st.dT} \u00b0C)`;
  ui.flowOut.textContent = `${st.Q.toFixed(2)} L/s`;
  document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.mode === st.mode)));
  ui.valve.disabled = st.stage === "predict" || run.empty;
  ui.valve.textContent = run.open ? "Close valve" : "Open valve";
  ui.valve.classList.toggle("primary", !run.open);
  ui.speed.textContent = `${st.speed}x`;
  ui.exag.textContent = `Vertical exaggeration ${st.exag}x`;
  ui.exag.setAttribute("aria-pressed", String(st.exag > 1));
  const pr = promptText();
  ui.banner.textContent = pr.text; ui.banner.className = "banner " + pr.cls;
  ui.readout.innerHTML = readoutLines().map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  drawGraph();
  syncCaptions();
  if (vrActive()) drawVrFurniture();
}
function drawVrFurniture() {
  con.draw({ mode: st.mode, exag: st.exag });
  const pr = promptText();
  const lines = [{ text: INFO_LINE }, { text: mixLine(), note: true }];
  if (st.mode === "warm") lines.push({ text: WARM_CAPTION, note: true });
  if (isPiling(run)) lines.push({ text: PILE_LINE, note: true });
  if (st.mode === "warm" && run.arrived) lines.push({ text: LIMIT_LINE, note: true });
  lines.push({ text: `${st.mode === "cold" ? "Cold-front model" : "Warm-front model"}: \u0394T ${st.dT} \u00b0C, Q ${run.open ? st.Q.toFixed(2) : "0"} L/s, front ${run.arrived ? "at the far wall" : fmt(run.xf * 100, 0) + " cm"}, U ${fmt(run.cur.U * 100, 1)} cm/s, ${fmt(run.t, 0)} s` });
  board.draw({ head: pr.text, headCls: pr.cls, lines });
  layoutBoard();
}
function drawGraph() {
  const cv = ui.graph; if (!cv || cv.offsetParent === null || vrActive() || params.get("xrsim") === "1") return;
  const g = cv.getContext("2d"), W = cv.width, H = cv.height, m = { l: 46, r: 10, t: 10, b: 30 };
  g.clearRect(0, 0, W, H);
  const tMax = Math.max(60, Math.ceil((run.t + 5) / 20) * 20);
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

// Class Session: a user Reset, Replay or model change starts a new run epoch (everyone restarts from a full tank); a remote
// apply or entering the headset restarts quietly. mpLock is set by the adapter (mft-mp.js) and never for solo users.
let mpEpoch = 0;
const mpLock = { on: false, reason: "" };
function mpBlocked() { if (!mpLock.on) return false; ui.banner.textContent = mpLock.reason || "Teacher is demoing"; ui.banner.className = "banner nudge"; return true; }
function newRun({ keepPrediction, quiet } = {}) {
  if (!quiet) mpEpoch++;
  run = createRun(st);
  vrCloseValve(); endHandleDrag(); st.nudgeUntil = 0;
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
  if (st.pred && !vrActive()) st.autoOpenAt = performance.now() + 900;   // in a headset the student twists the valve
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
function cycleExag() { st.exag = EXAGS[(EXAGS.indexOf(st.exag) + 1) % EXAGS.length]; app.setExag(st.exag); layoutBoard(); if (!renderer.xr.isPresenting && !vrPreview) applyView(view); syncUi(true); }

// every shared input is gated by the Class Session lock (Demo Lock, Observer, Freeze); the prediction tap never is
const gated = (f) => (...a) => { if (!mpBlocked()) f(...a); };
document.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", gated(() => setMode(b.dataset.mode))));
ui.dT.addEventListener("input", () => { if (mpBlocked()) { ui.dT.value = st.dT; return; } setDT(+ui.dT.value); });
ui.flow.addEventListener("input", () => { if (mpBlocked()) { ui.flow.value = st.Q; return; } setQ(+ui.flow.value); });
ui.valve.addEventListener("click", gated(toggleValve));
ui.replay.addEventListener("click", gated(replay));
ui.reset.addEventListener("click", gated(() => newRun()));
ui.speed.addEventListener("click", gated(cycleSpeed));
ui.exag.addEventListener("click", gated(cycleExag));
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
  if (k === " ") { e.preventDefault(); if (!mpBlocked()) toggleValve(); }
  else if (k === "r") { if (!mpBlocked()) replay(); }
  else if (k === "h") setRec(!document.body.classList.contains("rec"));
  else if (k === "v") applyView(VIEW_ORDER[(VIEW_ORDER.indexOf(view) + 1) % VIEW_ORDER.length]);
  else if (k === "l") setLabels(!st.labels);
  else if (k === "e") { if (!mpBlocked()) cycleExag(); }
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
  if (!moved && mpXr && vrActive()) { const r = canvas.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); raycaster.setFromCamera(ndc, camera); if (mpXr.select({ origin: raycaster.ray.origin.clone(), dir: raycaster.ray.direction.clone() }, raycaster)) return; } // ?xrsim=1 review: click the strip
  if (!moved) setPrediction(tankHitFromScreen(e.clientX, e.clientY));
});
canvas.addEventListener("pointermove", (e) => {
  if (renderer.xr.isPresenting || (st.stage !== "predict" && st.stage !== "ready") || e.pointerType === "touch") { app.setHover(null); return; }
  app.setHover(tankHitFromScreen(e.clientX, e.clientY));
});

// ---------- the valve handle on screen ----------
// Mouse or finger: grab the red handle on the feed pipe and turn it. It is the same handle, mapping and lock as in a
// headset (closed for the first 18 degrees, then 0.05 to 0.25 L/s up to the 90 degree stop). When nobody holds it, the
// handle is drawn from the flow state (run.open and Q), so the panel button, the slider and a replay move it too.
const dh = { id: null, twist: new VR.ValveTwist(), frac: 0, hover: false, qAtGrab: null };
const deskFrac = () => (dh.id != null ? dh.frac : VR.flowToFrac(st.Q, run.open && !run.empty));
const _ndc = new THREE.Vector2();
function screenOf(p) {
  const r = canvas.getBoundingClientRect(), v = p.clone().project(camera);
  return [r.left + (v.x + 1) / 2 * r.width, r.top + (1 - v.y) / 2 * r.height];
}
function handleScreen() { world.updateMatrixWorld(true); const { pivot, tip } = app.valvePoints(); return { pivot: screenOf(pivot), knob: screenOf(tip) }; }
function overHandle(e) {
  if (renderer.xr.isPresenting || vrPreview) return false;
  const h = handleScreen();
  return VR.handleHit(e.clientX, e.clientY, h.pivot, h.knob, e.pointerType === "touch");
}
/** The pointer's position on the handle's own plane, in the apparatus frame (the same frame the headset code uses). */
function pointerOnHandlePlane(e) {
  const r = canvas.getBoundingClientRect();
  _ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(_ndc, camera);
  world.updateMatrixWorld(true);
  const { pivot } = app.valvePoints();
  const n = new THREE.Vector3(0, 0, 1).transformDirection(app.root.matrixWorld);
  const hit = VR.rayPlaneHit(raycaster.ray.origin.toArray(), raycaster.ray.direction.toArray(), pivot.toArray(), n.toArray());
  return hit ? world.worldToLocal(new THREE.Vector3(...hit)) : null;
}
/** Apply a handle fraction from a drag to the run, the same rules as the headset valve. */
function deskSetValve(frac) {
  dh.frac = frac;
  const want = VR.dragToValve(frac, st.Q);
  if (want.Q !== st.Q) setQ(want.Q);
  if (want.open !== run.open && !run.empty && st.stage !== "predict") {
    run.open = want.open;
    if (run.open && st.stage === "ready") st.stage = "running";
    syncUi(true);
  }
}
function endHandleDrag() {
  if (dh.id == null) return;
  try { canvas.releasePointerCapture(dh.id); } catch (e) { /* already released */ }
  // turning past the dead zone on the way shut passes through the 0.05 L/s minimum: a valve that ends shut keeps the rate it had
  if (!run.open && dh.qAtGrab != null && st.Q !== dh.qAtGrab) setQ(dh.qAtGrab);
  dh.qAtGrab = null;
  dh.id = null; dh.twist.release(); controls.enabled = !renderer.xr.isPresenting; canvas.style.cursor = dh.hover ? "grab" : "";
  syncUi(true);
}
canvas.addEventListener("pointerdown", (e) => {
  if (dh.id != null || (e.pointerType === "mouse" && e.button !== 0) || !overHandle(e)) return;
  e.stopImmediatePropagation(); e.preventDefault();    // the camera does not orbit and no prediction is placed
  if (mpBlocked()) return;
  if (VR.valveLocked(st.stage, run.empty)) {
    st.nudgeUntil = performance.now() + 2600; syncUi(true);
    const sheet = $("controls"); if (innerWidth <= 760 && sheet.scrollTo) sheet.scrollTo({ top: 0 });
    return;
  }
  const p = pointerOnHandlePlane(e); if (!p) return;
  const { pivot } = valveLocal();
  dh.qAtGrab = st.Q; dh.frac = deskFrac(); dh.id = e.pointerId; controls.enabled = false;   // read the handle's place before the drag takes it over
  dh.twist.grab(VR.angleAround(p.x, p.y, pivot.x, pivot.y), VR.angleFromFrac(dh.frac));
  st.valveUsed = true; canvas.style.cursor = "grabbing";
  try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointers cannot be captured */ }
}, true);
canvas.addEventListener("pointermove", (e) => {
  if (dh.id != null) {
    if (e.pointerId !== dh.id) return;
    const p = pointerOnHandlePlane(e); if (!p) return;
    const { pivot } = valveLocal();
    deskSetValve(VR.fracFromAngle(dh.twist.move(VR.angleAround(p.x, p.y, pivot.x, pivot.y))));
    e.stopImmediatePropagation(); return;
  }
  if (e.pointerType === "touch") return;
  const over = overHandle(e);
  if (over !== dh.hover) { dh.hover = over; canvas.style.cursor = over ? "grab" : ""; app.setValveHot(over); }
}, true);
const dragEnd = (e) => { if (e.pointerId === dh.id) { e.stopImmediatePropagation(); endHandleDrag(); } };
canvas.addEventListener("pointerup", dragEnd, true);
canvas.addEventListener("pointercancel", dragEnd, true);
canvas.addEventListener("lostpointercapture", dragEnd, true);
// the hint rides beside the knob until the handle has been used once
const hintEl = $("valveHint");
function updateHint() {
  const on = !st.valveUsed && !vrActive() && !document.body.classList.contains("rec") && $("about").hidden;
  app.setValveHint(on);
  if (hintEl.hidden === on) hintEl.hidden = !on;
  if (!on) return;
  const h = handleScreen();
  hintEl.style.left = Math.round(h.knob[0] + 30) + "px"; hintEl.style.top = Math.round(h.knob[1] - hintEl.offsetHeight / 2) + "px";
}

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
  const targets = con.group.visible ? [con.mesh, app.fluid] : [app.fluid];
  const hit = raycaster.intersectObjects(targets, false)[0];
  return hit || null;
}
const vr = {
  twist: new VR.ValveTwist(), holder: null, frac: 0, angle: 0,
  pinch: {}, fist: {}, wasGrab: {}, near: {}, poke: {}, pokeAt: {}, pokeHover: {}, rayHover: [null, null],
  injected: null, haptics: [], flashUntil: 0, debug: [],
};
function applyHover() { if (con.setHover(vr.rayHover[0] || vr.rayHover[1] || vr.pokeHover[0] || vr.pokeHover[1] || vr.pokeHover.sim || null)) drawVrFurniture(); }
const xrInput = new XRInput(THREE, renderer, scene, {
  onHover(i) {
    if (!renderer.xr.isPresenting) return;
    if (mpXr && mpXr.hoverAt(freshRay(i), raycaster)) { aimDots[i].visible = false; xrInput.setRayLength(i, 1); return; } // on the Class Session strip
    const hit = xrHit(i);
    aimDots[i].visible = !!hit; if (hit) aimDots[i].position.copy(hit.point);
    xrInput.setRayLength(i, hit ? Math.max(0.05, hit.distance) : 3);
    vr.rayHover[i] = hit && hit.object === con.mesh ? con.hitId(hit.uv) : null;
    applyHover();
    if (hit && hit.object === app.fluid && (st.stage === "predict" || st.stage === "ready")) app.setHover(app.toTank(hit.point));
    else if (!vr.rayHover[0] && !vr.rayHover[1] && i === 1) app.setHover(null);
  },
  onSelectStart(i) {
    if (vr.holder === i || vr.near[i]) return;   // a pinch at the valve is a grab, not a prediction
    if (mpXr && renderer.xr.isPresenting && mpXr.select(freshRay(i), raycaster)) return; // Class Session strip first: it sits in front of the desk
    selectWith(xrHit(i));
  },
  onSelectEnd() {},
  onScrubHours() {},
  onTogglePanel() {},
});
// the grip (squeeze) button takes hold of the valve; a controller's pointer tip can poke the console
xrInput.ctrl.forEach((s, i) => {
  s.squeezing = false;
  s.c.addEventListener("squeezestart", () => { s.squeezing = true; });
  s.c.addEventListener("squeezeend", () => { s.squeezing = false; });
});
function selectWith(hit) {
  if (!hit) return null;
  if (hit.object === con.mesh) { const id = con.hitId(hit.uv); pressConsole(id); return id; }
  if (hit.object === app.fluid) { setPrediction(app.toTank(hit.point)); return "tank"; }
  return null;
}
function exitVrPreview() {
  const sess = renderer.xr.getSession();
  if (sess) { sess.end().catch(() => {}); return; }
  const q = new URLSearchParams(location.search);
  q.delete("xrsim");
  const qs = q.toString();
  location.href = location.pathname + (qs ? "?" + qs : "");
}
function ensureVrExitPill() {
  let btn = document.getElementById("mftVrExitPill");
  if (!btn) {
    btn = document.createElement("button");
    btn.id = "mftVrExitPill";
    btn.type = "button";
    btn.className = "mft-vr-exit";
    btn.textContent = "Exit VR";
    btn.addEventListener("click", exitVrPreview);
    document.body.appendChild(btn);
  }
  btn.hidden = false;
}
function pressConsole(id) {
  if (!id) return;
  if (id === "exit") { con.flash(id); exitVrPreview(); return; }
  if (mpLock.on) { mpBlocked(); con.flash(id); drawVrFurniture(); return; }
  switch (id) {
    case "cold": case "warm": setMode(id); break;
    case "exag": cycleExag(); break;
    case "replay": replay(); break;
    case "reset": newRun(); break;
    default: return;
  }
  con.flash(id); drawVrFurniture();
}

// ---- the physical valve ----
const _v = new THREE.Vector3();
function haptic(id, intensity, ms) {
  vr.haptics.push({ id, intensity, ms });
  try {
    const gp = xrInput.ctrl[id] && xrInput.ctrl[id].source && xrInput.ctrl[id].source.gamepad;
    const act = gp && ((gp.hapticActuators && gp.hapticActuators[0]) || gp.vibrationActuator);
    if (act && act.pulse) act.pulse(intensity, ms); else if (act && act.playEffect) act.playEffect("dual-rumble", { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
  } catch (e) { /* haptics are a bonus: hands have none and some browsers do not expose them */ }
}
/** The valve handle was moved to this fraction of its swing (0 closed .. 1 open). Sets the flow it passes. */
function vrSetValve(frac) {
  vr.frac = frac;
  const f = VR.valveToFlow(frac);
  if (f.open && +f.Q.toFixed(2) !== st.Q) setQ(f.Q);
  if (f.open !== run.open && !run.empty && st.stage !== "predict") {
    run.open = f.open;
    if (run.open && st.stage === "ready") st.stage = "running";
    syncUi(true);
  }
}
function vrCloseValve() { vr.frac = 0; vr.angle = 0; vr.twist.release(); vr.holder = null; }
/** Valve pivot and knob in the apparatus frame. */
function valveLocal() {
  world.updateMatrixWorld(true);
  const { pivot, tip } = app.valvePoints();
  return { pivot: world.worldToLocal(pivot.clone()), tip: world.worldToLocal(tip.clone()) };
}
function segDist(p, a, b) {
  const ab = _v.copy(b).sub(a), t = clamp(p.clone().sub(a).dot(ab) / ab.lengthSq(), 0, 1);
  return p.distanceTo(a.clone().addScaledVector(ab, t));
}
/** Where hands and controllers are this frame. Injected samples (tests) go through exactly the same rules. */
function vrSamples() {
  if (vr.injected) return vr.injected;
  const out = [];
  xrInput.ctrl.forEach((s, i) => {
    if (!s.source) return;
    const J = (n) => { const j = s.hand && s.hand.joints && s.hand.joints[n]; return j && j.visible !== false ? j.getWorldPosition(new THREE.Vector3()).toArray() : null; };
    if (s.handInput) {
      const th = J("thumb-tip"), ix = J("index-finger-tip"), wr = J("wrist");
      if (!th || !ix || !wr) return;
      const tips = ["index-finger-tip", "middle-finger-tip", "ring-finger-tip", "pinky-finger-tip"].map(J);
      out.push({ id: i, kind: "hand", grab: th.map((v, k) => (v + ix[k]) / 2), tip: ix, pinchDist: VR.dist3(th, ix), curl: tips.every(Boolean) ? VR.fingerCurl(wr, tips) : null });
    } else {
      s.grip.updateMatrixWorld(true); s.c.updateMatrixWorld(true);
      const r = freshRay(i);
      out.push({ id: i, kind: "controller", grab: new THREE.Vector3().setFromMatrixPosition(s.grip.matrixWorld).toArray(), tip: r.origin.clone().addScaledVector(r.dir, 0.02).toArray(), squeeze: s.squeezing });
    }
  });
  return out;
}
const handKey = (s) => s.id;
function vrStep(samples, now) {
  if (!vrActive()) return;
  const { pivot, tip } = valveLocal();
  let hot = false; vr.pokeHover = {};
  const consoleOn = con.group.visible;
  if (consoleOn) { con.group.updateMatrixWorld(true); con.mesh.updateMatrixWorld(true); }
  for (const s of samples) {
    const id = handKey(s);
    // grab state: pinch and fist have hysteresis, squeeze is the controller's grip button
    let pinch = s.pinch, fist = s.fist;
    if (pinch === undefined && s.pinchDist != null) pinch = (vr.pinch[id] ||= new VR.Hysteresis(VR.PINCH_ON, VR.PINCH_OFF)).update(s.pinchDist).on;
    if (fist === undefined && s.curl != null) fist = (vr.fist[id] ||= new VR.Hysteresis(VR.FIST_ON, VR.FIST_OFF)).update(s.curl).on;
    const grabbing = VR.wantsGrab({ squeeze: s.squeeze, pinch, fist });
    const gp = world.worldToLocal(new THREE.Vector3(...s.grab));
    const near = segDist(gp, pivot, tip) <= VR.GRAB_R * 0.7 || gp.distanceTo(tip) <= VR.GRAB_R;
    vr.near[id] = near || gp.distanceTo(tip) <= VR.GRAB_R * 1.8;   // a wider guard stops a pinch near the valve making a prediction
    const rising = grabbing && !vr.wasGrab[id]; vr.wasGrab[id] = grabbing;
    if (vr.holder === id) {
      if (!grabbing) { vr.twist.release(); vr.holder = null; haptic(id, 0.15, 12); }
      else {
        const prev = vr.angle;
        const a = vr.twist.move(VR.angleAround(gp.x, gp.y, pivot.x, pivot.y));
        vr.angle = a;
        for (let k = 0; k < VR.ticksCrossed(prev, a); k++) haptic(id, VR.atStop(a) ? 0.8 : 0.25, VR.atStop(a) ? 45 : 14);
        vrSetValve(VR.fracFromAngle(a));
      }
    } else if (vr.holder == null && rising && near) {
      if (mpLock.on) { haptic(id, 0.5, 60); mpBlocked(); }
      else if (st.stage === "predict" || run.empty) { haptic(id, 0.5, 60); vr.flashUntil = now + 2200; }   // locked until a prediction is placed
      else {
        vr.holder = id; vr.twist.grab(VR.angleAround(gp.x, gp.y, pivot.x, pivot.y), vr.angle);
        haptic(id, 0.35, 25);
      }
    }
    if (near && vr.holder == null) hot = true;
    // poke the console with a fingertip or a controller tip
    if (consoleOn && s.tip) {
      const local = con.mesh.worldToLocal(new THREE.Vector3(...s.tip));
      const bid = con.hitLocal(local), z = local.z;
      vr.pokeHover[id] = bid && VR.pokeNear(z) ? bid : null;
      const tr = (vr.poke[id] ||= new VR.PokeTracker());
      if (!bid) tr.reset();
      else if (tr.update(z) && now - (vr.pokeAt[bid] || 0) > VR.POKE_COOLDOWN_MS) { vr.pokeAt[bid] = now; haptic(id, 0.4, 20); pressConsole(bid); }
    }
  }
  app.setValveHot(hot || vr.holder != null);
  applyHover();
  // step arrow
  if (st.stage !== "predict") vr.flashUntil = 0;
  let step = VR.promptStep({ stage: st.stage, run });
  if (step && now < vr.flashUntil) step = { id: "predict", text: "Make your prediction first", target: "tank" };
  let target = null;
  if (step) {
    if (step.target === "tank") target = app.tankPoint(TANK.L * 0.5, TANK.D, TANK.W / 2 + 0.04);
    else if (step.target === "valve") target = tip.clone().add(new THREE.Vector3(0, 0, 0.02));
    else target = app.tankPoint(clamp(run.xf, 0.05, TANK.L), TANK.D, TANK.W / 2 + 0.04);
    if (step.target === "tank" || step.target === "front") target.y += 0.05;
  }
  prompt.set(step, target, now / 1000);
  // debug markers for injected hands, so test screenshots show where the "hand" is
  vr.debug.forEach((m, k) => { const s = vr.injected && vr.injected[k]; m.visible = !!s; if (s) { m.position.set(...s.grab); world.updateMatrixWorld(true); const on = s.squeeze || s.pinch || s.fist; m.material.color.setHex(on ? 0xff4f9a : 0xffffff); } });
}
// headset layout: the apparatus sits on a table about 0.6 m in front of where the headset started, with the valve
// within arm's reach on the left and the console on the table's front edge
function placeForHeadset() {
  world.position.set(0.40, 0, -0.63);
  setVrFurniture(true); drawVrFurniture();
}
async function enterVR() {
  // Class Session: immersive-ar (passthrough) only inside a live session, one immersive-vr retry; solo users request immersive-vr as before
  const opts = { optionalFeatures: ["local-floor", "hand-tracking"] };
  const got = mpLab ? await mpLab.requestSession(opts) : { session: await navigator.xr.requestSession("immersive-vr", opts), mode: "immersive-vr" };
  const session = got.session;
  xrMode = got.mode;
  renderer.xr.setFoveation(1);
  try { await renderer.xr.setSession(session); } catch (err) { session.end().catch(() => {}); throw err; }
  controls.enabled = false;
  camera.clearViewOffset();
  if (st.stage === "running" || st.stage === "done") newRun({ keepPrediction: true, quiet: !!mpLab }); else vrCloseValve();   // the handle and the flow must agree
  placeForHeadset(); ensureMpXr();
  session.addEventListener("end", () => {
    xrMode = null;
    world.position.set(0, 0, 0); setVrFurniture(false); controls.enabled = true; vr.holder = null;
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

// Phones: the enlarged Feed port and Catch bucket labels sit outside the narrow tank view. Slide them inward
// so both stay fully on screen. Desktop, headset and the headset preview keep the scene positions.
// The reservoir label sits above the reservoir on the desktop and phone, clear of the prediction card, and
// stays at the shifted headset position in VR and the headset preview.
function placePhoneLabels() {
  const vr = renderer.xr.isPresenting || vrPreview;
  const phone = !vr && innerWidth / innerHeight < 0.9 && innerWidth <= 760;
  for (const sp of app.labels.children) {
    const t = sp.userData.text || "";
    if (t.startsWith("Reservoir")) {
      if (vr) sp.position.set(-0.56 + 1.15, 0.80 + 0.30 + 0.24 + 0.346 + 0.16, 0.10);
      else sp.position.set(-0.56 - (!phone ? 0.08 : 0), 0.80 + 0.30 + 0.24 + 0.346 + 0.04, 0);
      continue;
    }
    const isPort = t === "Feed port";
    const isBucket = t.startsWith("Catch bucket");
    if (!isPort && !isBucket) continue;
    if (sp.userData.appliedX == null || Math.abs(sp.position.x - sp.userData.appliedX) > 1e-6) sp.userData.baseX = sp.position.x;
    const dx = phone ? (isPort ? 0.30 : -0.34) : 0;
    sp.position.x = sp.userData.baseX + dx;
    sp.userData.appliedX = sp.position.x;
  }
}

/** One step of everything that moves. the model advances dtReal x speed. */
function tick(dtReal, nowMs) {
  if (st.stage === "running" || st.stage === "done") {
    const simDt = dtReal * st.speed, n = Math.max(1, Math.ceil(simDt / 0.02));
    for (let i = 0; i < n; i++) stepRun(run, simDt / n);
    if (st.stage === "running" && run.arrived && run.t - run.tArrive > 2.5) {
      st.stage = "done"; st.judged = st.pred ? judgePrediction(st.mode, st.pred.y) : null; syncUi(true);
    }
  } else stepRun(run, 0);
  vrStep(vrSamples(), nowMs);
  app.update(run, nowMs / 1000, dtReal * st.speed, vrActive() ? vr.frac : deskFrac());
  placePhoneLabels();
  updateHint();
}
let last = performance.now();
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (st.autoOpenAt && now >= st.autoOpenAt) { st.autoOpenAt = 0; if (!run.open && st.stage === "ready") toggleValve(); }
  if (!st.manual) tick(dt, now);
  if (now - lastUi > 200) { lastUi = now; syncUi(false); }
  if (!renderer.xr.isPresenting && controls.enabled) controls.update();
  else xrInput.update(dt);
  mpFrame(dt);
  renderer.render(scene, camera);
});

// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp= or ?mplocal=1 ----------
let mpLab = null, mpXr = null, mpXrLoading = false, xrMode = null, arGuard = null;
/** Console strip: on the table's front edge, left of the lab console, tilted up to the eye like it. */
const MP_HUD_LOCAL = new THREE.Vector3(0.5, TABLE_Y + 0.09, 0.3);   // on the table front, right of the console, inside the right edge and clear of the spill-line ring and the reservoir stand
function mpAnchor() { world.updateMatrixWorld(true); const tb = app.tankBox(), p = world.localToWorld(new THREE.Vector3(0, tb.cy, 0)); return { x: p.x, y: p.y, z: p.z, yaw: 0 }; }
const mpEnvironment = () => [app.floor];
async function ensureMpXr() {
  if (!mpLab || mpXr || mpXrLoading || !mpLab.boot.rt) return;
  mpXrLoading = true;
  try {
    mpXr = await mpLab.attachXr(THREE, {
      renderer, scene, camera, anchor: mpAnchor, environment: mpEnvironment, peerRing: mpLab.adapter.peerRing,
      hudFollow: () => { world.updateMatrixWorld(true); const p = world.localToWorld(MP_HUD_LOCAL.clone()); return { pos: p.toArray(), yaw: -0.36, pitch: -0.5 }; },
      isAr: () => xrMode === "immersive-ar", reducedMotion: () => matchMedia("(prefers-reduced-motion: reduce)").matches,
      hands: () => [0, 1].map((i) => { const s = xrInput.ctrl[i]; return s && s.source && s.grip ? s.grip.getWorldPosition(new THREE.Vector3()) : null; })
    });
  } catch (e) { console.warn("Moving-Front Tank: Class Session layer unavailable", e); }
  mpXrLoading = false;
}
function mpFrame(dt) {
  const on = vrActive();
  if (!arGuard && xrMode === "immersive-ar" && mpLab) arGuard = mpLab.arGuard(THREE, scene);
  if (arGuard) arGuard(xrMode === "immersive-ar" && !mpXr); // AR without the presence layer: an opaque room, never a bare camera feed
  if (!mpXr) return;
  const g = scene.getObjectByName("vr-mp"); if (g) g.visible = on;
  if (on) mpXr.frame(dt, renderer.xr.isPresenting ? renderer.xr.getCamera() : camera);
  else if (mpXr.passthrough.on) mpXr.passthrough.setPassthrough(false); // back on the screen: the page room is always opaque
}
/** Apply clamped remote inputs (mft-mp.js). Never fires a user action, so nothing echoes back. */
function mpApplyInputs(n, { newRun: restart }) {
  if (n.mode !== st.mode) { st.mode = n.mode; app.setMode(n.mode); }
  st.dT = n.dT; ui.dT.value = st.dT; st.Q = n.Q; ui.flow.value = st.Q; st.mix = n.mix; st.speed = n.speed;
  if (n.exag !== st.exag) { st.exag = n.exag; app.setExag(st.exag); layoutBoard(); if (!renderer.xr.isPresenting && !vrPreview) applyView(view); }
  if (restart) { mpEpoch = n.epoch; newRun({ keepPrediction: true, quiet: true }); }
  run.dT = st.dT; run.Q = st.Q; run.m = st.mix;
  if (n.open !== run.open && !run.empty) {
    run.open = n.open;
    if (run.open && (st.stage === "ready" || st.stage === "predict")) st.stage = "running"; // the class watches the teacher's run; a missing prediction is just not judged
    vr.frac = VR.flowToFrac(st.Q, run.open); vr.angle = VR.angleFromFrac(vr.frac);
  }
  syncUi(true);
}
if (["board", "teacher", "mp", "mplocal"].some((k) => params.has(k))) {
  import("./mft-mp.js?v=20261212a").then(async ({ startMftMp }) => {
    mpLab = await startMftMp({
      st, run: () => run, epoch: () => mpEpoch, applyInputs: mpApplyInputs,
      setLockedUI(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; if (on) { endHandleDrag(); if (vr.holder != null) vrCloseValve(); } syncUi(true); },
      anchor: mpAnchor, environment: mpEnvironment, sceneStats: () => window.__mft.sceneStats(), applyPassthrough: () => { if (mpXr) mpXr.applyPolicy(); }
    });
    if (mpLab && vrActive()) ensureMpXr();
  }).catch((e) => console.warn("Moving-Front Tank: Class Session unavailable", e));
}

// Test hooks. vrSim(origin, dir) runs a controller select along a world-space ray, the same path a trigger or
// pinch takes in the headset; vrLayout(eye) shows the headset layout on screen from an eye point.
// manual(true) freezes wall-clock time; advance(dt) then steps one frame of dt seconds and renders it, so clips
// come out smooth and repeatable whatever the machine's frame rate.
window.__mft = {
  st, get run() { return run; }, setPrediction, toggleValve, replay, setMode, applyView, setRec, cycleExag, setDT, setQ, newRun,
  manual(on) { st.manual = on; st.autoOpenAt = 0; },
  advance(dt) { tick(dt, performance.now()); syncUi(true); if (controls.enabled) controls.update(); renderer.render(scene, camera); },
  deskValve() { const h = handleScreen(); return { frac: deskFrac(), angleDeg: -VR.angleFromFrac(deskFrac()) * 180 / Math.PI, open: run.open, Q: st.Q, stage: st.stage, dragging: dh.id != null, pivot: h.pivot, knob: h.knob, hint: !hintEl.hidden, cursor: canvas.style.cursor, orbit: controls.enabled }; },
  vrSim(o, d) { world.updateMatrixWorld(true); con.group.updateMatrixWorld(true); return selectWith(rayHit({ origin: new THREE.Vector3(...o), dir: new THREE.Vector3(...d).normalize() })); },
  vrLayout(eye = [0, 1.56, 0.44], look = [0.46, 1.02, -0.85]) {   // standing at the front, looking along the tank to its open right end
    placeForHeadset(); controls.enabled = false; camera.clearViewOffset(); camera.fov = 90; camera.updateProjectionMatrix();
    camera.position.set(...eye); camera.lookAt(...look); document.body.classList.add("rec", "nocap"); vrPreview = true;   // the page captions are hidden: only what a headset shows is left
    setVrFurniture(true); drawVrFurniture(); ensureMpXr(); ensureVrExitPill();
    vr.debug.forEach((m) => scene.remove(m)); vr.debug = [0, 1].map(() => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.014, 14, 10), new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true, opacity: 0.9 })); m.renderOrder = 70; m.visible = false; scene.add(m); return m; });
  },
  /** Feed hand or controller samples ([{ id, grab:[x,y,z], tip:[x,y,z], squeeze, pinch, fist, pinchDist, curl }], world coordinates) to the
   *  same code the headset frame loop runs. null goes back to the real inputs. */
  vrInject(samples) { vr.injected = samples; if (!samples) vr.debug.forEach((m) => { m.visible = false; }); },
  vrInfo() { return { frac: vr.frac, angleDeg: vr.angle * 180 / Math.PI, holder: vr.holder, open: run.open, Q: st.Q, stage: st.stage, hover: con.hover, haptics: vr.haptics.length, flash: vr.flashUntil > performance.now() }; },
  /** world positions to aim test rays and pokes at */
  vrPoints() {
    world.updateMatrixWorld(true); con.group.updateMatrixWorld(true);
    const { tip, pivot } = app.valvePoints();
    const btn = (id) => { const b = VR.CONSOLE_BUTTONS.find((x) => x.id === id), r = VR.consoleRect(b); return con.mesh.localToWorld(new THREE.Vector3(((r.x + r.w / 2) / VR.CON_W - 0.5) * CON_PW, (0.5 - (r.y * 1.75 + CON_HEAD + r.h * 1.75 / 2) / (VR.CON_H * 1.75 + CON_HEAD)) * CON_PH, 0)).toArray(); };
    const faceNormal = new THREE.Vector3(0, 0, 1).transformDirection(con.mesh.matrixWorld).toArray();
    return { knob: tip.toArray(), pivot: pivot.toArray(), btn: Object.fromEntries(VR.CONSOLE_BUTTONS.map((b) => [b.id, btn(b.id)])), faceNormal, tank: app.fluid.getWorldPosition(new THREE.Vector3()).toArray() };
  },
  vrPressNow(id) { pressConsole(id); },
  /** Draw calls and texture memory as the GPU holds them (w x h x 4, a third more with a mip chain), Class Session layer apart. */
  sceneStats() {
    if (mpXr && vrActive()) mpXr.frame(1 / 72, camera);
    renderer.render(scene, camera);
    const info = renderer.info, seen = new Set(), mpG = scene.getObjectByName("vr-mp"); let bytes = 0;
    scene.traverse((o) => { if (mpG && (o === mpG || o.parent === mpG)) return; for (const m of [].concat(o.material || [])) for (const t of [m.map, m.uniforms && m.uniforms.map && m.uniforms.map.value]) if (t && t.image && !seen.has(t)) { seen.add(t); const mip = t.generateMipmaps && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter; bytes += (t.image.width || 0) * (t.image.height || 0) * 4 * (mip ? 4 / 3 : 1); } });
    const mp = mpXr ? mpXr.stats() : null;
    return { drawCalls: info.render.calls, triangles: info.render.triangles, textureMB: +(bytes / 1048576).toFixed(2), mp, totalTextureMiB: +((bytes + (mp ? mp.vramBytes : 0)) / 1048576).toFixed(2) };
  },
};
// ?xrsim=1: the headset layout on screen (review stills and Class Session checks), the same view vrLayout() gives
if (params.get("xrsim") === "1") window.__mft.vrLayout();
