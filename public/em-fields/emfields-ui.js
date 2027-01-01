// E&M Field Sandbox: page wiring.
// Physics and data: emfields-physics.js. Drawing: emfields-render.js.

import { forwardStudyQuery } from "../board-return.js?v=20261022a";
import {
  loadImages, readTokens, viewOf, drawCharges, drawWires, drawFieldLines, drawVectorGrid, drawEquipotentials,
  drawBLines, drawCompasses, drawTestCharge, drawParticle, drawUniformB, drawScaleBar, drawSelector
} from "./emfields-render.js";
import {
  PARTICLES, PARTICLE_IDS, eField, eFieldFrom, bField, selectorPath, SELECTOR, CHARGE_R, VIEW, VIEW_H, MODES, parseQuery, fmt, fromSlider, toSlider
} from "./emfields-physics.js";
// State, presets, limits, sliders, motion and readout text live in vr/ev-core.js, shared with the VR bench.
import { createCore, readouts, NOTES, HINTS, SEL_SLOWMO, decodeShare } from "./vr/ev-core.js?v=20261212a";

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const THEME_KEY = "popboard.emfields.theme";
let T = readTokens();
const q = parseQuery(location.search);

const img = loadImages(["charge-positive", "charge-negative", "test-charge", "electron", "compass-housing", "compass-needle",
  "compass-needle-north-mask", "wire-segment-copper"], () => { dirty = true; });

const core = createCore({ query: q, reduced: reducedMotion });
const st = core.st;
// A headset session leaves its state in the hash (#ev=...), so the screen version continues where VR stopped.
{ const shared = decodeShare(location.hash); if (shared) core.applyShare(shared); }
let vrActive = false;
let dirty = true;

// ---------- theme ----------
function applyTheme(t, save) {
  document.documentElement.setAttribute("data-theme", t);
  if (save) { try { localStorage.setItem(THEME_KEY, t); } catch (e) {} }
  $("themeBtn").setAttribute("aria-pressed", String(t === "dark"));
  $("themeLabel").textContent = t === "dark" ? "Light" : "Dark";
  $("themeBtn").setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode");
  T = readTokens(); dirty = true;
}
$("themeBtn").addEventListener("click", () => applyTheme(T.dark ? "light" : "dark", true));
const darkMQ = window.matchMedia("(prefers-color-scheme: dark)");
darkMQ.addEventListener?.("change", (e) => {
  let saved = null; try { saved = localStorage.getItem(THEME_KEY); } catch (err) {}
  if (!saved) applyTheme(e.matches ? "dark" : "light", false);
});
applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light", false);

// ---------- particles buttons ----------
for (const host of $$("[data-particles]")) {
  const which = host.dataset.particles;
  for (const id of PARTICLE_IDS) {
    if (which !== "box" && id === "electron") continue;   // electron circles are too small to see at these scales
    const b = document.createElement("button");
    b.type = "button"; b.dataset.part = id; b.textContent = PARTICLES[id].name; b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => {
      core.setParticle(which, id);
      sync();
    });
    host.appendChild(b);
  }
}

// ---------- scene helpers ----------
const panel = () => $$(`[data-panel="${st.mode}"]`)[0];
const selCharge = () => core.selCharge();

for (const b of $$("[data-preset]")) b.addEventListener("click", () => { core.applyPreset(b.dataset.preset); sync(); });
document.getElementById("resetBtn")?.addEventListener("click", () => {
  if (st.mode === "magnetic") core.applyWirePreset("parallel");
  else if (st.mode === "cyclotron" || st.mode === "selector" || st.mode === "sandbox") core.reset();
  else core.applyPreset("dipole");
  sync();
});
for (const b of $$("[data-wpreset]")) b.addEventListener("click", () => { core.applyWirePreset(b.dataset.wpreset); sync(); });
for (const b of $$("[data-add]")) b.addEventListener("click", () => { if (core.addCharge(b.dataset.add)) sync(); });
for (const b of $$("[data-flip]")) b.addEventListener("click", () => { core.flipCharge(); sync(); });
for (const b of $$("[data-remove]")) b.addEventListener("click", () => { if (!core.selCharge()) return; core.removeCharge(); sync(); });
for (const b of $$("[data-addwire]")) b.addEventListener("click", () => { if (core.addWire(b.dataset.addwire)) sync(); });
for (const b of $$("[data-flipwire]")) b.addEventListener("click", () => { core.flipWire(); sync(); });
for (const b of $$("[data-removewire]")) b.addEventListener("click", () => { if (!core.selWire()) return; core.removeWire(); sync(); });
for (const b of $$("[data-toggle]")) b.addEventListener("click", () => { core.toggle(b.dataset.toggle); sync(); });
for (const b of $$("[data-bdir]")) b.addEventListener("click", () => { core.setCycDir(b.dataset.bdir); sync(); });
for (const b of $$("[data-edir]")) b.addEventListener("click", () => { core.setEdir(b.dataset.edir); sync(); });
for (const b of $$("[data-boxbdir]")) b.addEventListener("click", () => { core.setBoxBdir(b.dataset.boxbdir); sync(); });
for (const b of $$("[data-vdir]")) b.addEventListener("click", () => { core.setVdir(b.dataset.vdir); sync(); });
for (const b of $$("[data-tool]")) b.addEventListener("click", () => { core.setTool(b.dataset.tool); sync(); });
for (const b of $$("[data-run]")) b.addEventListener("click", () => { core.run(); sync(); });
for (const b of $$("[data-reset]")) b.addEventListener("click", () => { core.reset(); sync(); });
for (const b of $$("[data-clear]")) b.addEventListener("click", () => { core.clearAll(); sync(); });
for (const b of $$("[data-match]")) b.addEventListener("click", () => { core.matchSel(); sync(); });

// ---------- sliders (all log, 200 steps) ----------
for (const el of $$("[data-slider]")) {
  el.addEventListener("input", () => { core.sliderSet[el.dataset.slider](fromSlider(el.dataset.slider, Number(el.value))); sync(); });
}

// ---------- pointer ----------
const canvas = $("fieldCanvas"), ctx = canvas.getContext("2d");
let W = 0, H = 0, dpr = Math.min(2, window.devicePixelRatio || 1);
function view() {
  if (st.mode === "cyclotron") return viewOf(W, H, 0.6, 0.48);
  if (st.mode === "selector") return viewOf(W, H, 0.48, 0.16, SELECTOR.L / 2 + 0.01, 0);
  return viewOf(W, H, VIEW, VIEW_H);
}
let drag = null;
function pick(px, py) {
  const V = view(), hit = (o, r = 26) => Math.hypot(V.toX(o.x) - px, V.toY(o.y) - py) <= r;
  if (st.mode === "field" || st.mode === "potential") {
    if (hit(st.test)) return { o: st.test };
    const c = [...st.charges].reverse().find((c) => hit(c, Math.max(26, CHARGE_R * V.s)));
    if (c) { st.sel = c; return { o: c }; }
  } else if (st.mode === "magnetic") {
    if (hit(st.probe)) return { o: st.probe };
    const w = [...st.wires].reverse().find((w) => hit(w)); if (w) { st.selWire = w; return { o: w }; }
  } else if (st.mode === "sandbox") {
    const b = st.box;
    const c = [...b.charges].reverse().find((c) => hit(c, Math.max(26, CHARGE_R * V.s)));
    const w = [...b.wires].reverse().find((w) => hit(w));
    if (b.tool === "erase") { core.eraseAt(c, w); return null; }
    if (b.tool === "move") {
      if (hit(b.launch)) return { o: b.launch, launch: true };
      if (c) { core.boxSel = c; return { o: c }; }
      if (w) { core.boxSelWire = w; return { o: w }; }
      return null;
    }
    return core.placeAt(b.tool, V.fromX(px), V.fromY(py));
  }
  return null;
}
const mpLock = { on: false, reason: "" }; // set by the Class Session adapter (vr/ev-mp.js); never set for solo users
const mpBlocked = () => { if (!mpLock.on) return false; $("canvasHint").textContent = mpLock.reason || "Teacher is demoing"; return true; };
canvas.addEventListener("pointerdown", (e) => {
  if (vrActive) return;
  if (mpBlocked()) return; // Class Session: Demo Lock, Observer or Freeze
  const r = canvas.getBoundingClientRect();
  drag = pick(e.clientX - r.left, e.clientY - r.top);
  if (drag) canvas.setPointerCapture(e.pointerId);
  sync();
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const r = canvas.getBoundingClientRect(), V = view();
  const b = V.bounds, m = 0.01;
  drag.o.x = Math.min(b.x1 - m, Math.max(b.x0 + m, V.fromX(e.clientX - r.left)));
  drag.o.y = Math.min(b.y1 - m, Math.max(b.y0 + m, V.fromY(e.clientY - r.top)));
  if (st.mode === "sandbox" && !st.box.running) core.resetBox();
  sync();
});
const endDrag = () => { drag = null; };
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("keydown", (e) => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (!d || mpBlocked()) return;
  const o = st.mode === "magnetic" ? st.probe : st.mode === "sandbox" ? st.box.launch : st.test;
  if (st.mode === "cyclotron" || st.mode === "selector") return;
  e.preventDefault();
  o.x += d[0] * 0.005; o.y += d[1] * 0.005;
  if (st.mode === "sandbox") core.resetBox();
  sync();
});

// ---------- sync ----------
function showPanels() {
  for (const s of $$("[data-panel]")) s.hidden = s.dataset.panel !== st.mode;
  for (const b of $$(".toolbar .tool")) b.setAttribute("aria-pressed", String(b.dataset.show === st.mode));
  sync();
}
function setMode(m) { core.setMode(m); showPanels(); }
for (const b of $$(".toolbar .tool")) b.addEventListener("click", () => { if (!mpBlocked()) setMode(b.dataset.show); });

function writeUrl() {
  const p = new URLSearchParams(location.search);
  p.set("mode", st.mode);
  history.replaceState(null, "", "?" + p.toString());
}
function sync() {
  const P = panel(); if (!P) return;
  for (const el of $$("[data-slider]", P)) {
    const k = el.dataset.slider, v = core.sliderGet[k]();
    el.value = String(toSlider(k, v));
    const out = $$(`[data-out="${k}"]`, P)[0]; if (out) out.textContent = core.sliderFmt[k](v);
    el.disabled = core.sliderDisabled(k);
  }
  for (const b of $$("[data-toggle]", P)) {
    const on = core.toggleOn(b.dataset.toggle);
    b.setAttribute("aria-pressed", String(!!on));
  }
  for (const b of $$("[data-tool]", P)) b.setAttribute("aria-pressed", String(b.dataset.tool === st.box.tool));
  for (const b of $$("[data-bdir]", P)) b.setAttribute("aria-pressed", String(Number(b.dataset.bdir) === st.cyc.dir));
  for (const b of $$("[data-edir]", P)) b.setAttribute("aria-pressed", String(st.box.Eon && Number(b.dataset.edir) === st.box.Edir));
  for (const b of $$("[data-boxbdir]", P)) b.setAttribute("aria-pressed", String(st.box.Bon && Number(b.dataset.boxbdir) === st.box.Bdir));
  for (const b of $$("[data-vdir]", P)) b.setAttribute("aria-pressed", String(Number(b.dataset.vdir) === st.box.vdir));
  const partOf = { cyclotron: st.cyc.part, selector: st.selr.part, sandbox: st.box.part }[st.mode];
  for (const b of $$("[data-part]", P)) b.setAttribute("aria-pressed", String(b.dataset.part === partOf));
  for (const b of $$("[data-flip], [data-remove]", P)) b.disabled = !selCharge();
  for (const b of $$("[data-flipwire], [data-removewire]", P)) b.disabled = !core.selWire();
  for (const b of $$("[data-run]", P)) b.textContent = st.mode === "cyclotron" ? (st.cyc.running ? "Pause" : "Play") : (st.box.running ? "Pause" : "Run");
  $$("[data-read]", P)[0].textContent = readouts(st);
  $$("[data-note]", P)[0].textContent = NOTES[st.mode];
  $("canvasHint").textContent = st.mode === "sandbox" ? (st.box.tool === "move" ? HINTS.sandboxMove : HINTS.sandboxTool) : HINTS[st.mode];
  writeUrl();
  dirty = true;
}

// ---------- draw ----------
function resize() {
  const r = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(r.width)), h = Math.max(1, Math.round(r.height));
  if (w === W && h === H) return;
  W = w; H = h; canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); dirty = true;
}
function draw(now) {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = T.paper; ctx.fillRect(0, 0, W, H);
  const V = view();
  if (st.mode === "field" || st.mode === "potential") {
    if (st.mode === "potential") drawEquipotentials(ctx, V, T, st.charges);
    if (st.mode === "field" ? st.show.lines : st.show.potLines) drawFieldLines(ctx, V, T, st.charges);
    if (st.mode === "field" && st.show.vectors) drawVectorGrid(ctx, V, T, (x, y) => eField(st.charges, x, y), T.efield, 300);
    drawCharges(ctx, V, T, img, st.charges, st.sel);
    let parts = null;
    if (st.mode === "field") {
      const list = st.show.parts && st.charges.length > 1 ? st.charges.map((c) => ({ ...eFieldFrom(c, st.test.x, st.test.y), color: c.q > 0 ? T.pos : T.neg })) : [];
      parts = { list, net: eField(st.charges, st.test.x, st.test.y), ref: 300 };
    }
    drawTestCharge(ctx, V, T, img, st.test, parts);
    drawScaleBar(ctx, V, T, 0.05, "5 cm");
  } else if (st.mode === "magnetic") {
    if (st.show.blines) drawBLines(ctx, V, T, st.wires);
    if (st.show.compass) drawCompasses(ctx, V, T, img, st.wires);
    drawWires(ctx, V, T, st.wires, st.selWire);
    const B = bField(st.wires, st.probe.x, st.probe.y);
    drawTestCharge(ctx, V, T, {}, st.probe, { list: [], net: B, ref: 3e-6 });
    drawScaleBar(ctx, V, T, 0.05, "5 cm");
  } else if (st.mode === "cyclotron") {
    drawUniformB(ctx, V, T, st.cyc.dir);
    const c = core.cycState();
    ctx.strokeStyle = T.path; ctx.globalAlpha = 0.35; ctx.lineWidth = 1.5; ctx.setLineDash([5, 5]);
    ctx.beginPath(); ctx.arc(V.toX(0), V.toY(0), c.r * V.s, 0, 7); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    drawParticle(ctx, V, T, img, c, null, c.P);
    drawScaleBar(ctx, V, T, 0.1, "10 cm");
  } else if (st.mode === "selector") {
    const s = st.selr, P = PARTICLES[s.part];
    if (!s.path) s.path = selectorPath(P, s.v, s.E, s.B);
    drawSelector(ctx, V, T, img, s);
    const pts = s.path.pts;
    const tNow = reducedMotion ? Infinity : (now - s.t0) / 1000 * SEL_SLOWMO;
    const shown = pts.filter((p) => p.t <= tNow);
    const last = shown[shown.length - 1] || pts[0];
    let vx = s.v, vy = 0;
    const k = shown.length;
    if (k > 1) { vx = (last.x - shown[k - 2].x); vy = (last.y - shown[k - 2].y); }
    drawParticle(ctx, V, T, img, { x: last.x, y: last.y, vx, vy }, shown, P);
    if (shown.length < pts.length) dirty = true;
    drawScaleBar(ctx, V, T, 0.05, "5 cm");
  } else {
    const b = st.box;
    drawUniformB(ctx, V, T, b.Bon ? b.Bdir : 0);
    if (st.show.equip) drawEquipotentials(ctx, V, T, b.charges, false);
    if (st.show.blines) drawBLines(ctx, V, T, b.wires);
    if (st.show.lines) drawFieldLines(ctx, V, T, b.charges);
    if (st.show.vectors) { const f = core.boxFields(); drawVectorGrid(ctx, V, T, (x, y) => { const e = f(x, y); return { x: e.Ex, y: e.Ey }; }, T.efield, 300); }
    drawCharges(ctx, V, T, img, b.charges, core.boxSel);
    drawWires(ctx, V, T, b.wires, core.boxSelWire);
    ctx.strokeStyle = T.gold; ctx.lineWidth = 2; ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.arc(V.toX(b.launch.x), V.toY(b.launch.y), 22, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    if (b.Eon) {
      const rad = b.Edir * Math.PI / 180;
      ctx.fillStyle = T.ink; ctx.font = "12px ui-monospace, Menlo, monospace"; ctx.textAlign = "right";
      ctx.fillText(`uniform E ${fmt(b.E, "V/m")}`, W - 40, 22);
      drawArrowSmall(W - 22, 18, Math.cos(rad), -Math.sin(rad));
    }
    drawParticle(ctx, V, T, img, b.p, b.trail, PARTICLES[b.part]);
    drawScaleBar(ctx, V, T, 0.05, "5 cm");
  }
}
function drawArrowSmall(x, y, ux, uy) {
  ctx.strokeStyle = T.ink; ctx.fillStyle = T.ink; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(x - ux * 12, y - uy * 12); ctx.lineTo(x + ux * 8, y + uy * 8); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + ux * 14, y + uy * 14); ctx.lineTo(x + ux * 6 - uy * 5, y + uy * 6 + ux * 5); ctx.lineTo(x + ux * 6 + uy * 5, y + uy * 6 - ux * 5); ctx.fill();
}

let last = performance.now(), readTick = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (vrActive) { requestAnimationFrame(frame); return; }   // the VR bench drives the shared core while it is open
  if (!document.hidden && !reducedMotion) {
    const boxRunning = st.mode === "sandbox" && st.box.running;
    if (core.tick(dt)) dirty = true;
    if (boxRunning && (now - readTick > 200 || !st.box.running)) { readTick = now; sync(); }
  } else if (reducedMotion && st.mode === "sandbox" && st.box.running) { core.precomputeBox(); sync(); }
  if (dirty) { dirty = false; resize(); draw(now); }
  requestAnimationFrame(frame);
}

$("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  // Back to the Study library with the board return keys only: drop this
  // module's mode, preset and particle from the URL, then hand over the query.
  const qs = forwardStudyQuery(location.search).toString();
  history.replaceState(null, "", qs ? "?" + qs : location.pathname);
  location.href = "study.html" + location.search;
});

window.addEventListener("resize", () => { resize(); dirty = true; });
new ResizeObserver(() => { resize(); dirty = true; }).observe(canvas);
if (reducedMotion) st.cyc.running = false;
setMode(MODES.includes(st.mode) ? st.mode : "field");
requestAnimationFrame(frame);
// Read-only hook for the browser checks.
window.__emfields = { state: st, core };

// ---------- VR bench (vr/ev-vr.js, loaded on demand: the desktop page pays zero extra bytes) ----------
const xrSim = new URLSearchParams(location.search).get("xrsim") === "1";
const VR_FAIL = "The headset did not open. The screen version still works.";
const vrApi = {
  core, reduced: () => reducedMotion,
  locked: () => mpLock.on, lockReason: () => mpLock.reason || "Teacher is demoing",
  mp: null, // Class Session boot (set only when a class context is present)
  setActive(on) {
    vrActive = !!on; $("vrBtn").setAttribute("aria-pressed", String(vrActive));
    if (on) return;
    last = performance.now(); showPanels();   // back on the screen: show the state the bench left behind
  },
  toast(msg) { $("canvasHint").textContent = msg; }
};
// Both caches are cleared when they reject, so one failed load never sticks (a retry loads again).
let vrImport = null, vrLoad = null, opening = false;
const importVR = () => (vrImport ||= import("./vr/ev-vr.js?v=20261212b").catch((err) => { vrImport = null; throw err; }));
const loadVR = () => (vrLoad ||= importVR().then((m) => m.createFieldsVR(vrApi)).catch((err) => { vrLoad = null; throw err; }));
$("vrBtn").addEventListener("click", async () => {
  if (opening) return;                                   // one open at a time: a second tap never starts a second session
  opening = true;
  try {
    if (!navigator.xr) { (await loadVR()).startSim(); return; }
    // requestSession is the first await, so the click's user activation still counts on Quest
    // immersive-ar (passthrough) only inside a live Class Session on a capable headset, one immersive-vr retry; solo stays immersive-vr
    const opts = { optionalFeatures: ["local-floor", "hand-tracking"] }, mp = vrApi.mp;
    let session = null, xrMode = "immersive-vr";
    if (mp && mp.arOk && mp.rt && mp.rt.st.live) { try { session = await navigator.xr.requestSession("immersive-ar", opts); xrMode = "immersive-ar"; } catch (e) { console.warn("E&M Fields: immersive-ar refused, using immersive-vr", e); } }
    if (!session) session = await navigator.xr.requestSession("immersive-vr", opts);
    try { await (await loadVR()).enterVR(session, xrMode); }
    catch (err) { try { await session.end(); } catch (e) { /* already ended */ } throw err; }   // never leave a headset session open behind a failed start
  } catch (err) { console.warn(err); vrApi.toast(VR_FAIL); }
  finally { opening = false; }
});
// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1 ----------
if (["board", "teacher", "mp", "mplocal", "mplite"].some((k) => new URLSearchParams(location.search).has(k))) {
  const bridge = {
    core, hostParent: canvas.parentElement, toast: (m) => vrApi.toast(m),
    refresh() { showPanels(); },
    lock(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; if (on) drag = null; },
    anchor: () => (vrApi.mpAnchor ? vrApi.mpAnchor() : { x: 0, y: 0.96, z: -0.62, yaw: 0 }),
    environment: () => (vrApi.mpEnvironment ? vrApi.mpEnvironment() : []),
    sceneStats: () => (window.__emfieldsVR && window.__emfieldsVR.sceneStats ? window.__emfieldsVR.sceneStats() : null),
    applyPassthrough: () => { if (vrApi.mpApply) vrApi.mpApply(); }
  };
  import("./vr/ev-mp.js?v=20261212a").then(async ({ startFieldsMp }) => {
    const { boot } = await startFieldsMp(bridge);
    if (!boot) return;
    vrApi.mp = boot;
    if (vrApi.mpReady) vrApi.mpReady();
  }).catch((e) => console.warn("E&M Fields: Class Session unavailable", e));
}
(async () => {
  let ok = false;
  try { ok = !!(navigator.xr && navigator.xr.isSessionSupported) && await navigator.xr.isSessionSupported("immersive-vr"); } catch (e) { ok = false; }
  $("vrBtn").hidden = !(ok || xrSim);
  if (ok) importVR().catch(() => {});                    // warm the module cache so the click path after requestSession stays short
  if (xrSim) loadVR().then((vr) => vr.startSim()).catch((err) => { console.warn(err); vrApi.toast(VR_FAIL); });
})();
