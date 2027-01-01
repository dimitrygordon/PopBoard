// Seasons, Eclipses & Celestial Geometry: page wiring.
// Physics: seasons-physics.js. Drawing: seasons-render.js.
import { forwardStudyQuery } from "./board-return.js?v=20261022a";
import * as P from "./seasons-physics.js";
import { loadArt, readTokens, drawStage, drawDiagram } from "./seasons-render.js";
import * as C from "./seasons/vr/sv-core.js?v=20261212f";

const $ = (id) => document.getElementById(id);
const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
let reducedMotion = mq.matches;
mq.addEventListener?.("change", (e) => { reducedMotion = e.matches; if (reducedMotion) setPlaying(false); });

const st = C.initialState(location.search);

const { CONTROLS, PLAY_RATE } = C, fmt = C.FMT;
const userSetDate = new URLSearchParams(location.search).has("date");
const ctl = C.createController(st, { userSetDate });
// ---------- theme: saved choice, else the system setting ----------
const THEME_KEY = "seasonsTheme";
const sysDark = window.matchMedia("(prefers-color-scheme: dark)");
function savedTheme() { try { return localStorage.getItem(THEME_KEY); } catch { return null; } }
function applyTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  const b = $("themeBtn"); if (b) { b.setAttribute("aria-pressed", String(t === "dark")); b.textContent = t === "dark" ? "Light mode" : "Dark mode"; b.setAttribute("aria-label", t === "dark" ? "Switch to light mode" : "Switch to dark mode"); }
  T = readTokens(); for (const k in cache) delete cache[k]; invalidate();
}
let T = null;
document.documentElement.setAttribute("data-theme", savedTheme() || (sysDark.matches ? "dark" : "light"));
T = readTokens();
sysDark.addEventListener?.("change", (e) => { if (!savedTheme()) applyTheme(e.matches ? "dark" : "light"); });
const cache = {};
const art = loadArt(() => invalidate());
const stage = $("stage"), diagram = $("diagram");
const sctx = stage.getContext("2d"), dctx = diagram.getContext("2d");
let quality = 1, dirty = true, raf = 0;

// ---------- tabs ----------
const tabs = $("tabs");
const mpLock = { on: false, reason: "" }; // set by the Class Session adapter (seasons/vr/sv-mp.js); never set for solo users
for (const m of P.MODES) {
  const b = document.createElement("button");
  b.type = "button"; b.role = "tab"; b.dataset.mode = m; b.textContent = P.MODE_LABELS[m];
  b.addEventListener("click", () => { if (mpLock.on) { vrApi.toast(mpLock.reason || "Teacher is demoing"); return; } setMode(m); }); // Class Session lock gate
  tabs.appendChild(b);
}
function setMode(m) {
  st.mode = m;
  for (const b of tabs.children) b.setAttribute("aria-selected", String(b.dataset.mode === m));
  // First visit to Eclipses with the default date: start at the Aug 12, 2026 total solar eclipse.
  ctl.setMode(m);
  buildControls(); invalidate();
}

// ---------- controls ----------
function buildControls() {
  const box = $("controls"); box.textContent = "";
  for (const k of CONTROLS[st.mode]) {
    const s = P.SLIDERS[k], row = document.createElement("div"); row.className = "se-row";
    const id = `sl-${k}`;
    row.innerHTML = `<label for="${id}">${s.label}</label><output id="${id}-out"></output>`;
    const inp = document.createElement("input");
    Object.assign(inp, { type: "range", id, min: s.min, max: s.max, step: s.step, value: st[k] });
    inp.addEventListener("input", () => { st[k] = Number(inp.value); syncOut(k); invalidate(); });
    row.appendChild(inp); box.appendChild(row); syncOut(k);
  }
  const chips = document.createElement("div"); chips.className = "se-chips";
  const chip = (label, fn, pressed) => { const b = document.createElement("button"); b.type = "button"; b.className = "se-chip"; b.textContent = label; if (pressed !== undefined) b.setAttribute("aria-pressed", String(pressed)); b.addEventListener("click", fn); chips.appendChild(b); };
  for (const ch of C.chips(st.mode, st)) {
    if (ch.vr) continue; // VR-only chips (Indiana latitudes) live on the headset console
    chip(ch.label, () => { ctl.applyChip(ch); buildControls(); if (ch.act.speed === undefined) invalidate(); }, ch.pressed);
  }
  const play = document.createElement("button"); play.type = "button"; play.className = "se-play"; play.id = "playBtn";
  play.addEventListener("click", () => setPlaying(!st.playing)); chips.appendChild(play);
  const reset = document.createElement("button"); reset.type = "button"; reset.className = "se-reset"; reset.id = "resetBtn"; reset.textContent = "Reset";
  reset.setAttribute("aria-label", "Reset controls to defaults");
  reset.addEventListener("click", () => { setPlaying(false); for (const k of (CONTROLS[st.mode] || [])) st[k] = P.SLIDERS[k].value; buildControls(); draw(); });
  chips.appendChild(reset);
  box.appendChild(chips); syncPlay();
  if (mpLock.on) { const n = document.createElement("p"); n.className = "mp-lock-note"; n.setAttribute("role", "status"); n.textContent = mpLock.reason || "Teacher is demoing"; box.prepend(n); } // a rebuild keeps the Class Session lock note
}
function syncOut(k) { const o = $(`sl-${k}-out`); if (o) o.textContent = fmt[k](st[k]); }
let external = false; // true while the headset view (or ?xrsim=1) runs the clock
function setPlaying(p) { st.playing = p; syncPlay(); if (p && !external) loop(); }
function syncPlay() { const b = $("playBtn"); if (b) { b.textContent = st.playing ? "Pause" : "Play"; b.setAttribute("aria-label", st.playing ? "Pause animation" : "Play animation"); } }

// ---------- render ----------
function size(cv, ctx, q) {
  const r = cv.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1) * q;
  const w = Math.max(1, Math.round(r.width * dpr)), h = Math.max(1, Math.round(r.height * dpr));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { W: r.width, H: r.height, dpr };
}
function render() {
  dirty = false;
  const t0 = performance.now();
  const snap = P.snapshot(st);
  const a = size(stage, sctx, quality), b = size(diagram, dctx, quality);
  drawStage(sctx, a.W, a.H, a.dpr, cache, art, T, st, snap);
  drawDiagram(dctx, b.W, b.H, art, T, st, snap, cache);
  const rows = P.readouts(st.mode, st, snap), dl = $("readouts"); dl.textContent = "";
  for (const r of rows) { const dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = r.label; dd.textContent = r.text; dl.append(dt, dd); }
  $("caption").textContent = P.CAPTIONS[st.mode];
  stage.setAttribute("aria-label", `${P.MODE_LABELS[st.mode]} view. ${rows.map((r) => `${r.label}: ${r.text}`).join(". ")}`);
  // adaptive resolution while animating
  const ms = performance.now() - t0;
  if (st.playing) { if (ms > 24 && quality > 0.55) quality = Math.max(0.55, quality - 0.1); else if (ms < 10 && quality < 1) quality = Math.min(1, quality + 0.05); }
  else quality = 1;
}
function invalidate() { dirty = true; if (!raf) raf = requestAnimationFrame(tick); }
let last = 0;
function tick(now) {
  raf = 0;
  if (st.playing && !external) {
    const dt = last ? Math.min(0.1, (now - last) / 1000) : 0; last = now;
    const k = ctl.advance(dt);
    if (k === "hour") { syncOut("date"); const di = $("sl-date"); if (di) di.value = st.date; }
    const inp = $(`sl-${k}`); if (inp) inp.value = st[k]; syncOut(k);
    dirty = true;
  } else last = 0;
  if (dirty) render();
  if (st.playing && !external) raf = requestAnimationFrame(tick);
}
function loop() { if (!raf) raf = requestAnimationFrame(tick); }

$("themeBtn").addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
  try { localStorage.setItem(THEME_KEY, next); } catch {}
  applyTheme(next);
});
applyTheme(document.documentElement.getAttribute("data-theme"));
$("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  forwardStudyQuery(location.search);
  location.href = "study.html" + location.search;
});
window.addEventListener("resize", () => { T = readTokens(); invalidate(); });
new ResizeObserver(() => invalidate()).observe(stage);
new ResizeObserver(() => invalidate()).observe(diagram);
setMode(st.mode);
// Read-only hook for the Playwright checks.
window.__seasons = { state: st, physics: P };

// ---------- headset: Brass & Indigo Observatory Orrery ----------
// Three.js and the sv-* files load only on the first Enter VR click (or at once for ?xrsim=1), so the screen page pays nothing.
const vrBtn = $("vrBtn"), vrMsg = $("vrMsg");
const xrSim = new URLSearchParams(location.search).get("xrsim") === "1";
const vrApi = {
  st, ctl, physics: P, art, readTokens, drawDiagram,
  reducedMotion: () => reducedMotion,
  setMode: (m) => setMode(m),
  setPlaying: (p) => setPlaying(p),
  refresh() { buildControls(); invalidate(); },
  setExternal(on) { external = on; last = 0; if (!on && st.playing) loop(); },
  say(text) { if (!vrMsg) return; vrMsg.textContent = text || ""; vrMsg.hidden = !text; },
  toast(text) { vrApi.say(text); clearTimeout(vrApi.toastT); vrApi.toastT = setTimeout(() => vrApi.say(""), 2400); },
  locked: () => mpLock.on, lockReason: () => mpLock.reason || "Teacher is demoing",
  mp: null // Class Session boot (set only when a class context is present)
};
let vrMod = null;
/** On a headset browser, fetch and parse three.js and the sv-* modules early (modulepreload does not run them), so Enter VR opens fast. */
function prefetchVR() {
  const V = "?v=20261212e", files = ["vendor/three/three.module.min.js", "vendor/three/OrbitControls.js", "seasons/vr/sv-vr.js?v=20261212f"].concat(["sv-geom", "sv-panel-layout", "sv-panel", "sv-scene"].map((f) => "seasons/vr/" + f + ".js" + V)); // sv-vr shares the import string below
  for (const href of files) { const l = document.createElement("link"); l.rel = "modulepreload"; l.href = href; document.head.appendChild(l); }
}
async function openVR(sim) {
  let session = null;
  try {
    // the session request is the first await, while the click still counts as a user gesture
    // immersive-ar (passthrough) only inside a live Class Session on a capable headset, one immersive-vr retry; solo stays immersive-vr
    const opts = { optionalFeatures: ["local-floor", "hand-tracking"] }, mp = vrApi.mp;
    let xrMode = "immersive-vr";
    if (!sim && mp && mp.arOk && mp.rt && mp.rt.st.live) { try { session = await navigator.xr.requestSession("immersive-ar", opts); xrMode = "immersive-ar"; } catch (e) { console.warn("Seasons: immersive-ar refused, using immersive-vr", e); } }
    if (!sim && !session) session = await navigator.xr.requestSession("immersive-vr", opts);
    vrMod ||= await import("./seasons/vr/sv-vr.js?v=20261212f");
    await vrMod.start(vrApi, { sim, session, xrMode });
  } catch (err) {
    if (session) session.end().catch(() => {});
    console.warn("Seasons VR did not start:", err);
    vrApi.setExternal(false);
    vrApi.say("The headset did not open. The screen version still works.");
  }
}
if (vrBtn) {
  if (xrSim) vrBtn.hidden = false;
  else if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported("immersive-vr").then((ok) => { vrBtn.hidden = !ok; if (ok) prefetchVR(); }).catch(() => {});
  vrBtn.addEventListener("click", () => openVR(xrSim));
}
// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1 ----------
if (["board", "teacher", "mp", "mplocal", "mplite"].some((k) => new URLSearchParams(location.search).has(k))) {
  const bridge = {
    st, hostParent: stage.parentElement, hdr: document.querySelector("header.se-top"), controls: $("controls"),
    setMode: (m) => setMode(m), setPlaying: (p) => setPlaying(p),
    refresh() { vrApi.refresh(); if (vrApi.vrRefresh) vrApi.vrRefresh(); },
    lock(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; },
    toast: (m) => vrApi.toast(m),
    anchor: () => (vrApi.mpAnchor ? vrApi.mpAnchor() : { x: 0, y: 0.97, z: -0.85, yaw: 0 }),
    environment: () => (vrApi.mpEnvironment ? vrApi.mpEnvironment() : []),
    sceneStats: () => (window.__seasonsVR && window.__seasonsVR.sceneStats ? window.__seasonsVR.sceneStats() : null),
    applyPassthrough: () => { if (vrApi.mpApply) vrApi.mpApply(); }
  };
  import("./seasons/vr/sv-mp.js?v=20261212f").then(async ({ startSeasonsMp }) => {
    const { boot } = await startSeasonsMp(bridge);
    if (!boot) return;
    vrApi.mp = boot;
    if (vrApi.mpReady) vrApi.mpReady();
  }).catch((e) => console.warn("Seasons: Class Session unavailable", e));
}
if (xrSim) openVR(true);
