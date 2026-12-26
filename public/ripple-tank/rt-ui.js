// Ripple Tank: free-form touch water. Guided scenes + Sandbox, the fun layer, the adaptive grid.
// Model and grid: rt-model.js. Drawing: rt-scene.js.
import { forwardStudyQuery } from "../board-return.js?v=20261022a";
import {
  MODULE_ID, TANK_CM, F_MIN, F_MAX, MAX_SOURCES, SLIT_A, SLIT_D, TANK_CAPTION, MODEL_NOTE, NODAL_NOTE, BLOCK_CM,
  settleTime, sanitizeConfig, wallRects, blockRects, analyze, GOALS, PREDICT, trend, judgePrediction, SCENES,
  SHARE_SCHEMA, toShare, fromShare, splash, clamp
} from "./rt-model.js";
import { createScene, CAPTION_GAP } from "./rt-scene.js?v=20261212c";
import { createSim, readoutLines } from "./rt-sim.js?v=20261212c";
import {
  initFun, pressFeedback, smoothTheme, prefers, challengeCard, disclosure, createChallenges, createStreak, createPrediction,
  TIERS, bottomSheet, encodeState, decodeState, sanitizeState, shareLink, celebrate, tick, buzz, sound
} from "../shared/fun/fun-ui.js";

const phone = matchMedia("(max-width: 600px)"), wide = matchMedia("(min-width: 900px)");
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const THEME_KEY = "popboard.ripple-tank.theme";
initFun(); pressFeedback();
const reduced = () => prefers.reducedMotion;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
$("tankCap").textContent = TANK_CAPTION;
$("aboutNote").textContent = MODEL_NOTE;
$("nodalNote").textContent = NODAL_NOTE;
$("wavesLink").href = "study-waves.html" + location.search;

// ---------- theme, sound, back, about ----------
const canvas = $("scene"), scene = createScene(canvas);
function syncTheme() {
  const light = root.getAttribute("data-theme") === "light";
  $("themeLabel").textContent = light ? "Dark" : "Paper";
  $("themeBtn").setAttribute("aria-label", light ? "Switch to the dark theme" : "Switch to the Paper theme");
  scene.setTheme(light ? "light" : "dark");
}
$("themeBtn").addEventListener("click", () => { smoothTheme(); const t = root.getAttribute("data-theme") === "light" ? "dark" : "light"; root.setAttribute("data-theme", t); store.set(THEME_KEY, t); syncTheme(); });
syncTheme();
function syncSound() { $("soundBtn").setAttribute("aria-pressed", String(sound.on)); $("soundBtn").setAttribute("aria-label", sound.on ? "Sound is on" : "Sound is off"); }
$("soundBtn").addEventListener("click", () => { sound.on = !sound.on; syncSound(); if (sound.on) tick(660); });
syncSound();
$("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  const qs = forwardStudyQuery(location.search).toString();
  history.replaceState(null, "", qs ? "?" + qs : location.pathname);
  location.href = "study.html" + location.search;
});
const openAbout = () => { $("about").hidden = false; $("aboutOk").focus(); };
$("helpBtn").addEventListener("click", openAbout);
$("aboutOk").addEventListener("click", () => { $("about").hidden = true; $("helpBtn").focus(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("about").hidden) $("about").hidden = true; });

// ---------- fun layer ----------
const chip = el("button", { type: "button", className: "fun-chip", id: "funChip" });
const pop = el("section", { id: "funCard", className: "fun-pop" });
$("funBox").append(chip, pop);
const card = challengeCard(pop, GOALS);
disclosure(chip, pop, false);
const engine = createChallenges({ moduleId: MODULE_ID, goals: GOALS, onEarn: (g) => { card.flash(g.tier); toast(`${g.tier[0].toUpperCase() + g.tier.slice(1)} medal: ${g.title}`); } });
const streak = createStreak({ moduleId: MODULE_ID });
const prediction = createPrediction({ judge: judgePrediction, streak });
function chipSync() {
  const earned = engine.earned(), top = TIERS.filter((t) => earned.includes(t)).pop();
  chip.replaceChildren();
  if (top) chip.appendChild(el("span", { className: "fun-medal fun-badge " + top }));
  chip.append(`${top ? top[0].toUpperCase() + top.slice(1) : "Challenges"} ${earned.length}/${GOALS.length}`);
  chip.setAttribute("aria-label", `Challenges: ${earned.length} of ${GOALS.length} medals earned. Show list`);
  card.update(earned);
}
chipSync(); card.streak(0, streak.best);
// Toasts live in the control panel, never on top of the tank.
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; sheet?.layout(); }, 2600); sheet?.layout(); }

// ---------- state ----------
let mode = "guided", sceneId = "two", tool = "source", guess = null, guessBefore = 0;
// Grid, clocks, governor and the frame-loop body live in rt-sim.js (shared with the headset view).
const H = () => scene.view.H;
const sim = createSim({ H, st: sanitizeConfig({ slow: reduced() }) });
let external = false; // true while the headset view (or ?xrsim=1) steps the grid
function rebuild(keep = false) { sim.rebuild(keep); }
function walls() { sim.walls(); }
function configChanged() { sim.configChanged(); readout(); }
function applyScene(id) {
  sceneId = id; sim.applyScene(id);
  guess = null; prediction.predict(null); configChanged(); renderMode();
}

// ---------- readout + challenges ----------
function readout() {
  const r = readoutLines(sim.st);
  $("lambda").textContent = r.lambda;
  $("readout").textContent = r.lines.join("\n");
  canvas.setAttribute("aria-label", `Ripple tank. ${r.lambda}. ${r.lines.join(". ")}`);
  return r.analysis;
}

function report() {
  if (engine.report(sim.event()).length) { chipSync(); celebrate(); }
}
function resolvePrediction() {
  if (!prediction.pending) return;
  const a = analyze(sim.st); if (a.kind !== "two-source") return;
  const r = prediction.resolve(trend(guessBefore, a.nodal)); guess = null; card.streak(r.streak.count, r.streak.best);
  toast(r.correct ? "You called it" : `Not quite: now ${a.nodal} dark lines, was ${guessBefore}`); renderMode();
}

// ---------- controls ----------
const body = $("modeBody");
for (const t of document.querySelectorAll(".tabs [role=tab]")) t.addEventListener("click", () => setMode(t.dataset.mode));
function setMode(m) { mode = m; for (const t of document.querySelectorAll(".tabs [role=tab]")) t.setAttribute("aria-selected", String(t.dataset.mode === m)); if (m === "guided") applyScene(sceneId); else renderMode(); layoutUI(); }
const btn = (label, on, cls = "", aria) => { const b = el("button", { type: "button", textContent: label, className: cls }); if (aria) b.setAttribute("aria-label", aria); b.addEventListener("click", on); return b; };
const pressed = (b, v) => { b.setAttribute("aria-pressed", String(!!v)); return b; };
function slider(id, label, min, max, stepv, get, set, fmt) {
  const out = el("output", { id: id + "Out", textContent: fmt(get()) });
  const input = el("input", { type: "range", id, min, max, step: stepv, value: get() }); input.setAttribute("aria-label", label);
  input.addEventListener("input", () => { set(+input.value); out.textContent = fmt(get()); configChanged(); });
  input.addEventListener("change", resolvePrediction);
  return el("label", { className: "row slider-row" }, el("span", { className: "dim", textContent: label }), input, out);
}
function common() {
  const rows = [slider("freq", "Frequency", F_MIN, F_MAX, 0.5, () => sim.st.f, (v) => { sim.st.f = v; }, (v) => `${f1(v)} Hz`)];
  if (sim.st.barrier !== "none") rows.push(slider("slitA", "Slit width", SLIT_A.min, SLIT_A.max, 0.5, () => sim.st.a, (v) => { sim.st.a = v; }, (v) => `${f1(v)} cm`));
  if (sim.st.barrier === "two") rows.push(slider("slitD", "Slit spacing", SLIT_D.min, SLIT_D.max, 0.5, () => sim.st.d, (v) => { sim.st.d = v; }, (v) => `${f1(v)} cm`));
  rows.push(el("div", { className: "row" },
    pressed(btn("Nodal lines", () => { sim.st.nodal = !sim.st.nodal; renderMode(); }), sim.st.nodal),
    pressed(btn("Slow motion", () => { sim.st.slow = !sim.st.slow; renderMode(); }), sim.st.slow)));
  if (sim.st.nodal) rows.push(el("p", { className: "dim nodal-note", textContent: NODAL_NOTE }));
  if (analyze(sim.st).kind === "two-source") {
    const row = el("div", { className: "row fun-predict" }, el("span", { className: "dim", textContent: "Next change: more or fewer dark lines?" }));
    for (const p of PREDICT) row.appendChild(pressed(btn(p.label, () => predict(p.id)), guess === p.id));
    rows.push(row);
  }
  return rows;
}
function renderMode() {
  body.replaceChildren();
  if (mode === "guided") {
    const s = SCENES.find((x) => x.id === sceneId);
    body.append(el("div", { className: "row" }, ...SCENES.map((x) => pressed(btn(x.name, () => applyScene(x.id)), x.id === sceneId))),
      el("p", { className: "dim", textContent: s.hint }), ...common());
  } else {
    body.append(el("div", { className: "row", role: "group", ariaLabel: "Tap the water to" },
      el("span", { className: "dim", textContent: "Tap adds:" }),
      ...[["source", "Dipper"], ["splash", "Splash"], ["block", "Block"]].map(([id, label]) => pressed(btn(label, () => { tool = id; renderMode(); }), tool === id))),
      el("div", { className: "row" },
        pressed(btn("Straight dipper", () => { sim.st.line = !sim.st.line; configChanged(); renderMode(); }), sim.st.line),
        ...[["none", "No wall"], ["one", "One slit"], ["two", "Two slits"]].map(([id, label]) => pressed(btn(label, () => { sim.st.barrier = id; configChanged(); renderMode(); }), sim.st.barrier === id))),
      ...common());
    const sh = btn("Share my tank", async () => { const r = await shareLink(encodeState(sanitizeState(toShare(sim.st), SHARE_SCHEMA))); sh.textContent = r.copied ? "Link copied" : "Link in address bar"; setTimeout(() => { sh.textContent = "Share my tank"; }, 1600); });
    body.append(el("div", { className: "row" },
      btn("Clear tank", clearTank), sh));
  }
  readout(); sheet?.layout();
}

function clearTank() { sim.st.sources = []; sim.st.blocks = []; sim.st.line = false; sim.st.barrier = "none"; sim.g.u.fill(0); sim.g.prev.fill(0); sim.g.avg.fill(0); configChanged(); renderMode(); }
function predict(id) { guess = guess === id ? null : id; guessBefore = analyze(sim.st).nodal; prediction.predict(guess); renderMode(); }

// ---------- input ----------
let drag = null, lastSplash = null;
const mpLock = { on: false, reason: "" }; // set by the Class Session adapter (vr/rv-mp.js); never set for solo users
const simAt = (e) => { const r = canvas.getBoundingClientRect(); return scene.toSim(e.clientX - r.left, e.clientY - r.top); };
const inTank = (p, pad = 0) => p.X >= -pad && p.Y >= -pad && p.X <= TANK_CM + pad && p.Y <= H() + pad;
const cellOf = (p) => [Math.round(p.X / sim.cell), Math.round(p.Y / sim.cell)];
function doSplash(p) { const [i, j] = cellOf(p); splash(sim.g, i, j, 0.9 / sim.cell); buzz(4); }
canvas.addEventListener("pointerdown", (e) => {
  const p = simAt(e); if (!inTank(p)) return;
  if (mpLock.on) { toast(mpLock.reason || "Teacher is demoing"); return; } // Class Session: Demo Lock, Observer or Freeze
  const hitR = Math.max(1.2, 18 / scene.view.scale);
  const hit = sim.st.sources.findIndex((s) => Math.hypot(s.x - p.X, s.y - p.Y) < hitR);
  canvas.setPointerCapture?.(e.pointerId);
  if (hit >= 0) { drag = { kind: "source", i: hit, moved: false }; tick(500); return; }
  const t = mode === "guided" ? "splash" : tool;
  if (t === "source") {
    if (sim.st.sources.length >= MAX_SOURCES) { toast(`Up to ${MAX_SOURCES} dippers`); return; }
    sim.st.sources.push({ x: p.X, y: p.Y }); drag = { kind: "source", i: sim.st.sources.length - 1, moved: true }; configChanged(); renderMode(); tick(700);
  } else if (t === "splash") { doSplash(p); lastSplash = p; drag = { kind: "splash" }; }
  else { sim.st.blocks.push({ x: p.X, y: p.Y }); lastSplash = p; drag = { kind: "block" }; configChanged(); }
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return; const p = simAt(e);
  if (drag.kind === "source") { sim.st.sources[drag.i] = { x: p.X, y: p.Y }; drag.moved = true; readout(); }
  else if (inTank(p) && Math.hypot(p.X - lastSplash.X, p.Y - lastSplash.Y) > (drag.kind === "block" ? BLOCK_CM * 0.9 : 1.2)) {
    lastSplash = p; if (drag.kind === "splash") doSplash(p); else if (sim.st.blocks.length < 200) { sim.st.blocks.push({ x: p.X, y: p.Y }); walls(); }
  }
});
const endDrag = () => {
  if (!drag) return; const d = drag; drag = null;
  if (d.kind === "source") {
    const s = sim.st.sources[d.i];
    if (!inTank({ X: s.x, Y: s.y })) { sim.st.sources.splice(d.i, 1); toast("Dipper removed"); renderMode(); }
    else sim.st.sources[d.i] = { x: clamp(s.x, 0.5, TANK_CM - 0.5), y: clamp(s.y, 0.5, H() - 0.5) };
    configChanged(); resolvePrediction();
  } else if (d.kind === "block") configChanged();
};
canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("keydown", (e) => { if ((e.key === " " || e.key === "Enter") && !mpLock.on) { e.preventDefault(); doSplash({ X: TANK_CM * 0.6, Y: H() / 2 }); } });

// ---------- layout: stage box and bottom sheet (opens at the half stop on phones) ----------
let sheet = null;
const snaps = () => { const tabs = $("controls").querySelector(".tabs"); const peek = Math.ceil(tabs.offsetHeight + 56); const full = Math.max(peek + 40, Math.ceil(tabs.offsetHeight + body.scrollHeight + ($("toast").hidden ? 0 : $("toast").offsetHeight + 8) + 64)); // The half stop rises to just under the tank caption, so no empty band is left between them.
  const capB = $("tankCap").getBoundingClientRect().bottom, room = capB > 0 ? Math.floor(innerHeight - capB - 12) : 0;
  const half = Math.min(full, Math.max(Math.round((peek + full) / 2), room));
  return [peek, Math.max(peek + 1, half), Math.max(full, half + 1)]; };
function phoneSync() {
  if (phone.matches && !sheet) { $("controls").classList.add("fun-sheet-on", "fun-sheet"); sheet = bottomSheet($("controls"), $("sheetHandle"), { getSnaps: snaps, start: 1, onSnap: () => setTimeout(requestFit, 350) }); $("controls").dataset.snap = "half"; }
  else if (!phone.matches && sheet) { sheet.destroy(); sheet = null; $("controls").classList.remove("fun-sheet-on", "fun-sheet"); }
}
let fitQueued = false;
function requestFit() { if (fitQueued) return; fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fit(); }); }
function fit() {
  const ctl = $("controls").getBoundingClientRect(), stt = $("status").getBoundingClientRect(), capH = $("tankCap").offsetHeight || 20;
  const top = stt.bottom + 10;
  const box = wide.matches ? { x: 16, y: top, w: innerWidth - 404 - 16, h: innerHeight - top - 12 } : { x: 12, y: top, w: innerWidth - 24, h: Math.max(160, Math.min(innerHeight, ctl.top) - 10 - top) };
  const oldH = scene.view.H, v = scene.setBox(box, TANK_CM, capH, !wide.matches); // phones and tablets: the tank sits right under the readout, so the sheet can sit higher
  $("tankCap").style.left = Math.round(v.x + v.w / 2) + "px"; $("tankCap").style.top = Math.round(v.y + v.h + CAPTION_GAP) + "px";
  $("tankCap").style.maxWidth = Math.round(Math.max(200, v.w)) + "px";
  if (Math.abs(oldH - v.H) > 0.05 || !sim.g) { sim.st = sanitizeConfig(sim.st, TANK_CM, v.H); rebuild(); configChanged(); }
}
function layoutUI() { phoneSync(); sheet?.layout(); requestFit(); }
phone.addEventListener?.("change", layoutUI); wide.addEventListener?.("change", layoutUI);
addEventListener("resize", () => { scene.resize(); layoutUI(); });
if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(() => requestFit()); ro.observe($("status")); ro.observe($("controls")); }

// ---------- loop ----------
// Each frame: advance the grid by real time (or a quarter of it in slow motion), capped so a slow
// Chromebook falls behind gracefully instead of spiralling. The governor drops grid resolution
// when frames stay slow.
let last = performance.now(), frames = 0, forceMs = 0;
function frame(now) {
  const ms = now - last, real = Math.min(1 / 20, ms / 1000); last = now; frames++;
  if (!external) {
    const change = sim.advance(real, forceMs || ms); // rt-sim.js: governor, stepping, energy average, gain
    if (change) toast(change === "down" ? "Smoother waves: using a coarser grid" : "Sharper waves: grid detail back up");
    scene.draw(sim.g, sim.st, { gain: sim.gain, avgRef: sim.avgRef, behind: sim.behind, walls: [...wallRects(sim.st, H()), ...blockRects(sim.st)], drag: drag?.kind === "source" ? drag.i : null });
    if (frames % 20 === 0) report();
  }
  requestAnimationFrame(frame);
}

// ---------- start ----------
scene.resize(); phoneSync(); fit();
const shared = sanitizeState(decodeState(location.hash), SHARE_SCHEMA);
if (Object.keys(shared).length) { mode = "sandbox"; sim.st = sanitizeConfig(fromShare(shared), TANK_CM, H()); for (const t of document.querySelectorAll(".tabs [role=tab]")) t.setAttribute("aria-selected", String(t.dataset.mode === "sandbox")); configChanged(); renderMode(); }
else applyScene("two");
layoutUI();
requestAnimationFrame(frame);
window.__rt = {
  get st() { return sim.st; }, set st(v) { sim.st = sanitizeConfig(v, TANK_CM, H()); configChanged(); renderMode(); }, applyScene, setMode, get gov() { return sim.gov; }, get grid() { return sim.g; },
  get view() { return scene.view; }, CAPTION_GAP, forceFrameMs(ms) { forceMs = ms; }, settle() { sim.simT += settleTime() + 0.1; report(); }, get mode() { return mode; }, openAbout
};

// ---------- headset: Illuminated Glass Tabletop Tank ----------
// Three.js and the rv-* files load only on the first Enter VR click (or at once for ?xrsim=1), so the screen page pays nothing.
// The headset steps this page's own sim object; while it runs, the frame loop above stops stepping (external).
const vrBtn = $("vrBtn"), vrMsg = $("vrMsg");
const xrSim = new URLSearchParams(location.search).get("xrsim") === "1";
if (xrSim) document.documentElement.classList.add("rv-vr-sim");
const vrApi = {
  sim, reducedMotion: reduced,
  get mode() { return mode; }, get sceneId() { return sceneId; }, get tool() { return tool; }, get guess() { return guess; },
  setMode: (m) => setMode(m), applyScene: (id) => applyScene(id), setTool(t) { tool = t; renderMode(); },
  predict, resolvePrediction, clearTank, configChanged, readout, report, earned: () => engine.earned(),
  refresh() { renderMode(); },
  setExternal(on) { external = on; document.documentElement.classList.toggle("rv-vr-sim", !!on); last = performance.now(); if (!on) report(); },
  locked: () => mpLock.on, lockReason: () => mpLock.reason || "Teacher is demoing",
  mp: null, // Class Session boot (set only when a class context is present)
  say(text) { vrMsg.textContent = text || ""; vrMsg.hidden = !text; },
  writeShare() {
    try {
      const q = new URLSearchParams(location.search);
      for (const k of [...q.keys()]) if (k.startsWith("vr") || k === "xrsim") q.delete(k);
      const qs = q.toString();
      history.replaceState(null, "", location.pathname + (qs ? "?" + qs : "") + encodeState(sanitizeState(toShare(sim.st), SHARE_SCHEMA)));
    } catch (e) { /* URL writes are best effort */ }
  }
};
let vrMod = null, opening = false;
async function openVR(simOnly) {
  if (opening) return; // a double tap must not ask for two sessions
  opening = true;
  let session = null;
  try {
    // the session request is the first await, while the click still counts as a user gesture
    // Class Session: immersive-ar first (passthrough), one immersive-vr retry; solo users request immersive-vr as before
    let mode = "immersive-vr";
    if (!simOnly) {
      const opts = { optionalFeatures: ["local-floor", "hand-tracking"] };
      // immersive-ar only inside a live Class Session: a solo or not-yet-live board student gets the full virtual room
      const mpLive = !!(vrApi.mp && vrApi.mp.rt && vrApi.mp.rt.st && vrApi.mp.rt.st.live);
      if (mpXr.mode === "immersive-ar" && mpLive) { try { session = await navigator.xr.requestSession("immersive-ar", opts); mode = "immersive-ar"; } catch (e) { console.warn("Ripple Tank: immersive-ar refused, using immersive-vr", e); } }
      if (!session) session = await navigator.xr.requestSession("immersive-vr", opts);
    }
    vrMod ||= await import("./vr/rv-vr.js?v=20261212f");
    await vrMod.start(vrApi, { sim: simOnly, session, mode });
  } catch (err) {
    if (session) session.end().catch(() => {});
    console.warn("Ripple Tank VR did not start:", err);
    vrApi.setExternal(false);
    vrApi.say("The headset did not open. The screen version still works.");
  } finally { opening = false; }
}
// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp= or ?mplocal=1 ----------
const mpXr = { mode: "immersive-vr" };
if (["board", "teacher", "mp", "mplocal"].some((k) => new URLSearchParams(location.search).has(k))) {
  const bridge = {
    sim, H, configChanged, refresh: () => renderMode(), inVR: () => external,
    setLockedUI(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; if (on) drag = null; },
    anchor: () => (vrApi.mpAnchor ? vrApi.mpAnchor() : { x: 0, y: 0.8, z: -0.62 }),
    environment: () => (vrApi.mpEnvironment ? vrApi.mpEnvironment() : []),
    sceneStats: () => (window.__rtVR && window.__rtVR.sceneStats ? window.__rtVR.sceneStats() : null),
    applyPassthrough: () => { if (vrApi.mpApply) vrApi.mpApply(); }
  };
  import("./vr/rv-mp.js?v=20261212f").then(async ({ startRippleMp }) => {
    const { boot } = await startRippleMp(bridge);
    if (!boot) return;
    vrApi.mp = boot;
    try { if (navigator.xr && navigator.xr.isSessionSupported && await navigator.xr.isSessionSupported("immersive-ar")) mpXr.mode = "immersive-ar"; } catch (e) { /* immersive-vr */ }
    if (vrApi.mpReady) vrApi.mpReady();
  }).catch((e) => console.warn("Ripple Tank: Class Session unavailable", e));
}
if (xrSim) vrBtn.hidden = false;
else if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported("immersive-vr").then((ok) => { vrBtn.hidden = !ok; }).catch(() => {});
vrBtn.addEventListener("click", () => openVR(xrSim));
if (xrSim) openVR(true);

document.getElementById("resetBtn")?.addEventListener("click", () => {
  const activeScene = document.querySelector("[data-scene][aria-pressed='true']") || document.querySelector("[data-scene]");
  if (activeScene) activeScene.click();
});
