// Plate Tectonics: input (drag the right plate with springs), guided / sandbox / fossil match modes,
// the time scrubber, predict-then-run and the fun layer. Model: pt-model.js. View: pt-scene.js.
import { forwardStudyQuery } from "../board-return.js?v=20261022a";
import {
  MODULE_ID, RIDGE_CAPTION, MANTLE_LABEL, MANTLE_INFO, SCALE_LABEL, MAX_RATE, MAX_TIME, BOUNDARY, T, FUN, GOALS, PREDICT, SCENES, SHARE_SCHEMA, FOSSILS,
  classify, outcome, stepFault, judgePrediction, isIceland, fossilFit
} from "./pt-model.js";
import { createScene, loadArt, FX_MS } from "./pt-scene.js";
import {
  initFun, pressFeedback, smoothTheme, prefers, challengeCard, disclosure, createChallenges, createStreak, createPrediction,
  TIERS, bottomSheet, springStep, rubberBand, encodeState, decodeState, sanitizeState, shareLink, celebrate, tick, buzz, sound
} from "../shared/fun/fun-ui.js";
import { createCore, statusText, boundaryTitle, dragToRate, nudgeRate, QUAKE_TOAST, FOSSIL_TOAST, RUN_RATE, PREDICT_RATE } from "./vr/pv-core.js?v=20261212a";

const phone = matchMedia("(max-width: 600px)"), wide = matchMedia("(min-width: 900px)");
const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const THEME_KEY = "popboard.plate-tectonics.theme";
initFun(); pressFeedback();
const reduced = () => prefers.reducedMotion;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids); return n; };
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
// Chrome logs an error for vibrate before the first tap (a preset URL can earn a medal on load), so buzz only after one.
const activated = () => !navigator.userActivation || navigator.userActivation.hasBeenActive;
const fmt = (v) => (Math.abs(v) < 0.05 ? "0" : v.toFixed(1));

// ---------- about card ("?") ----------
$("aboutMantle").textContent = MANTLE_INFO;
$("aboutScale").textContent = SCALE_LABEL + " Plates move a few centimeters a year, so time here runs in millions of years.";
const syncLabel = () => { $("modelLabel").textContent = phone.matches ? "Mantle: solid rock that flows slowly. Not to scale." : MANTLE_LABEL + " " + SCALE_LABEL; };
let lastFocus = null;
function openAbout() { lastFocus = document.activeElement; $("about").hidden = false; $("aboutOk").focus(); }
function closeAbout() { $("about").hidden = true; (lastFocus || $("scene")).focus?.(); }
$("helpBtn").addEventListener("click", openAbout);
$("aboutOk").addEventListener("click", closeAbout);
$("about").addEventListener("keydown", (e) => { if (e.key === "Escape") closeAbout(); if (e.key === "Tab") { e.preventDefault(); $("aboutOk").focus(); } });

// ---------- theme, sound, back ----------
const canvas = $("scene");
const imgs = await loadArt();
const scene = createScene(canvas, imgs);
function palette() {
  const light = root.getAttribute("data-theme") === "light";
  return light
    ? { ink: "#231c17", inkOn: "#231c17", dim: "#5a4c40", accent: "#a4492a", handle: "#fbf6ee", sky: "#efe6d8", sea: "rgba(80, 88, 96, 0.22)", flow: "rgba(35, 28, 23, 0.55)", plume: "rgba(164, 73, 42, 0.16)", fossil: ["rgba(35,28,23,0.30)", "rgba(35,28,23,0.18)", "rgba(164,73,42,0.30)"] }
    : { ink: "#14100d", inkOn: "#1b1714", dim: "#c2b5a6", accent: "#c0623d", handle: "#f3ece4", sky: "#1b1714", sea: "rgba(150, 160, 170, 0.4)", flow: "rgba(20, 16, 13, 0.6)", plume: "rgba(192, 98, 61, 0.18)", fossil: ["rgba(20,16,13,0.34)", "rgba(20,16,13,0.2)", "rgba(192,98,61,0.38)"] };
}
function syncTheme() {
  const light = root.getAttribute("data-theme") === "light";
  $("themeLabel").textContent = light ? "Dark" : "Paper";
  $("themeBtn").setAttribute("aria-label", light ? "Switch to the dark theme" : "Switch to the Paper theme");
  scene.setPalette(palette());
}
$("themeBtn").addEventListener("click", () => {
  smoothTheme(); const t = root.getAttribute("data-theme") === "light" ? "dark" : "light";
  root.setAttribute("data-theme", t); store.set(THEME_KEY, t); syncTheme();
});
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

// ---------- fun layer ----------
const chip = el("button", { type: "button", className: "fun-chip", id: "funChip" });
const pop = el("section", { id: "funCard", className: "fun-pop" });
$("funBox").append(chip, pop);
const card = challengeCard(pop, GOALS);
disclosure(chip, pop, false);
const engine = createChallenges({ moduleId: MODULE_ID, goals: GOALS, onEarn: (g) => { if (activated()) card.flash(g.tier); } });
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
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2400); }
const report = (e) => core.report(e);

// ---------- state ----------
const share = sanitizeState(decodeState(location.hash), SHARE_SCHEMA);
// Run state and flow rules live in vr/pv-core.js, shared with the VR diorama (one state, no duplicated rules).
const core = createCore({ share, store, prediction, engine, reduced });
const st = core.st, piece = core.piece;
let lastType = null, lastPuff = 0, vrActive = false;
const fx = { puffs: [], shake: 0, reduced: false };
core.on((e) => {
  if (e.type === "reset") { fx.puffs.length = 0; renderMode(); }
  else if (e.type === "earn") { chipSync(); if (activated()) celebrate(); }
  else if (e.type === "quake") { fx.puffs.push({ kind: "quake", t: performance.now() }); fx.shake = performance.now(); if (activated()) buzz(20); tick(180); toast(QUAKE_TOAST); }
  else if (e.type === "resolved") { card.streak(e.result.streak.count, e.result.streak.best); toast(e.text); renderMode(); }
  else if (e.type === "fossil") { if (activated()) celebrate(); toast(FOSSIL_TOAST); renderMode(); }
});
const applyScene = (id) => core.applyScene(id);
const resetRun = () => core.resetRun();

// ---------- modes / controls ----------
const body = $("modeBody");
for (const t of document.querySelectorAll(".tabs [role=tab]")) t.addEventListener("click", () => setMode(t.dataset.mode));
function setMode(m) {
  for (const t of document.querySelectorAll(".tabs [role=tab]")) t.setAttribute("aria-selected", String(t.dataset.mode === m));
  if (core.setMode(m)) renderMode();
  $("status").hidden = m === "fossils"; $("modelLabel").hidden = m === "fossils";
  layoutUI();
}
const btn = (label, on, cls = "") => { const b = el("button", { type: "button", textContent: label, className: cls }); b.addEventListener("click", on); return b; };
const pressed = (b, v) => { b.setAttribute("aria-pressed", String(!!v)); return b; };
let timeOut = null, timeIn = null, playBtn = null, meter = null;
function timeRow() {
  playBtn = btn(core.playing ? "Pause" : "Run time", () => { core.togglePlay(); syncTime(); }, "primary");
  timeIn = el("input", { type: "range", min: 0, max: MAX_TIME, step: 0.1, value: st.t }); timeIn.setAttribute("aria-label", "Time in millions of years");
  timeIn.addEventListener("input", () => { advance(Number(timeIn.value) - st.t); core.playing = false; syncTime(); });
  timeOut = el("output"); syncTime();
  return el("div", { className: "row time-row" }, playBtn, timeIn, timeOut);
}
function syncTime() { if (!timeIn) return; timeIn.value = st.t; timeOut.textContent = `${st.t.toFixed(1)} million yr`; playBtn.textContent = core.playing ? "Pause" : st.t >= MAX_TIME ? "Run again" : "Run time"; }
function predictRow() {
  const row = el("div", { className: "row fun-predict" }, el("span", { className: "dim", textContent: "What will form?" }));
  for (const p of PREDICT) row.appendChild(pressed(btn(p.label, () => { core.setGuess(p.id); renderMode(); }), core.guess === p.id));
  return row;
}
// The crust buttons always reflect st, even when st changes outside the buttons (share links, scenes, hooks).
let shownCrust = "";
function crustPick(side) {
  shownCrust = st.left + "/" + st.right;
  const row = el("div", { className: "row" }, el("span", { className: "dim", textContent: side === "left" ? "Left plate" : "Right plate" }));
  for (const [v, label] of [["oceanic", "Oceanic"], ["continental", "Continental"]]) { const b = pressed(btn(label, () => core.setCrust(side, v)), st[side] === v); b.dataset.crust = side; row.appendChild(b); }
  return row;
}
function renderMode() {
  body.replaceChildren(); timeIn = null; meter = null;
  if (core.mode === "fossils") {
    body.append(el("p", { className: "dim", textContent: piece.solved ? "Pangaea back together: the same fossils sit on both sides." : "Drag Africa until the coasts and the fossil bands line up with South America." }),
      el("p", { className: "dim", textContent: FOSSILS.map((f) => `${f.name}, ${f.note}`).join(". ") + "." }),
      el("div", { className: "row" }, btn("Pull them apart", () => { core.pullApart(); renderMode(); })));
  } else {
    if (core.mode === "guided") {
      const s = SCENES.find((x) => x.id === core.sceneId);
      body.append(el("div", { className: "row" }, ...SCENES.map((x) => pressed(btn(x.name, () => applyScene(x.id)), x.id === core.sceneId))), el("p", { className: "dim", textContent: s.hint }));
    } else {
      const hs = pressed(btn("Hotspot", () => { core.toggleHotspot(); pressed(hs, st.hotspot); }), st.hotspot);
      const sh = btn("Share my setup", async () => { const r = await shareLink(encodeState(sanitizeState({ ...st }, SHARE_SCHEMA))); sh.textContent = r.copied ? "Link copied" : "Link in address bar"; setTimeout(() => { sh.textContent = "Share my setup"; }, 1600); });
      body.append(crustPick("left"), crustPick("right"), el("div", { className: "row" }, hs, sh));
    }
    meter = el("span"); 
    body.append(timeRow(), predictRow(), el("div", { className: "row" }, el("span", { className: "dim", textContent: "Fault stress" }), el("div", { className: "meter", role: "presentation" }, meter), btn("Stop plates", () => core.stopPlates())));
  }
  sheet?.layout(); requestFit();
}

// ---------- time ----------
function advance(dMyr) {
  if (shownCrust && shownCrust !== st.left + "/" + st.right && body.querySelector("[data-crust]")) renderMode();
  core.advance(dMyr);
}
const checkState = (o) => core.checkState(o);
function syncStatus(o) {
  const type = o.type;
  if (type !== lastType) {
    $("boundary").textContent = boundaryTitle(type);
    if (lastType !== null && type !== "none") { tick(520); buzz(10); snap.s = { x: 0.82, v: 0 }; }
    lastType = type;
  }
  const text = statusText(st, o, core.fault);
  if ($("readout").textContent !== text) { const h = $("status").offsetHeight; $("readout").textContent = text; if ($("status").offsetHeight !== h) requestFit(); }
  canvas.setAttribute("aria-label", `Cross-section: ${st.left} plate on the left, ${st.right} plate on the right. ${$("readout").textContent}`);
}
const snap = { s: { x: 1, v: 0 } };

// ---------- input: drag the right plate or the fossil piece ----------
let drag = null, back = { x: { x: 0, v: 0 }, y: { x: 0, v: 0 } };
const mpLock = { on: false, reason: "" }; // set by the Class Session adapter (vr/pv-mp.js); never set for solo users
const local = (e) => { const r = canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
canvas.addEventListener("pointerdown", (e) => {
  const p = local(e);
  if (vrActive) return;
  if (mpLock.on && core.mode !== "fossils") { toast(mpLock.reason || "Teacher is demoing"); return; } // Class Session: Demo Lock, Observer or Freeze
  if (core.mode === "fossils") { const u = scene.puzzleToUnits(p.x, p.y); if (u.x > 45 + piece.x - 12) { drag = { kind: "piece", u, x0: piece.x, y0: piece.y }; canvas.setPointerCapture?.(e.pointerId); } return; }
  if (!scene.hitRight(p.x, p.y)) return;
  const g = scene.geo;
  drag = { kind: "plate", p, vx0: st.vx, vy0: st.vy, inMap: p.y < g.y + g.mapH, dx: 0, dy: 0 };
  canvas.setPointerCapture?.(e.pointerId);
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag) return;
  const p = local(e);
  if (drag.kind === "piece") { const u = scene.puzzleToUnits(p.x, p.y); core.movePiece(drag.x0, drag.y0, u.x - drag.u.x, u.y - drag.u.y); return; }
  const g = scene.geo, per = g.w * 0.035, ddx = p.x - drag.p.x, ddy = drag.inMap ? p.y - drag.p.y : 0;
  drag.dx = rubberBand(ddx, -g.w * 0.3, g.w * 0.3, 30); drag.dy = rubberBand(ddy, -g.mapH * 0.4, g.mapH * 0.4, 20);
  const r = dragToRate(drag.vx0, drag.vy0, ddx, ddy, per); st.vx = r.vx; st.vy = r.vy;
});
const endDrag = () => {
  if (!drag) return;
  const d = drag; drag = null;
  if (d.kind === "piece") {
    core.releasePiece();
    return;
  }
  back = { x: { x: d.dx, v: 0 }, y: { x: d.dy, v: 0 } };
  if (core.releasePlate()) syncTime();
};
canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("keydown", (e) => {
  if (mpLock.on) return;
  const k = { ArrowLeft: [-0.5, 0], ArrowRight: [0.5, 0], ArrowUp: [0, -0.5], ArrowDown: [0, 0.5] }[e.key];
  if (k && core.mode !== "fossils") { e.preventDefault(); st.vx = nudgeRate(st.vx, k[0]); st.vy = nudgeRate(st.vy, k[1]); }
  if (e.key === " " && core.mode !== "fossils") { e.preventDefault(); core.playing = !core.playing; syncTime(); }
});

// ---------- layout: stage box and bottom sheet (opens at the half stop on phones) ----------
let sheet = null;
const snaps = () => { const tabs = $("controls").querySelector(".tabs"); const peek = Math.ceil(tabs.offsetHeight + 56); const full = Math.max(peek + 40, Math.ceil(tabs.offsetHeight + body.scrollHeight + 64)); return [peek, Math.max(peek + 1, Math.round((peek + full) / 2)), full]; };
function phoneSync() {
  if (phone.matches && !sheet) { $("controls").classList.add("fun-sheet-on", "fun-sheet"); sheet = bottomSheet($("controls"), $("sheetHandle"), { getSnaps: snaps, start: 1, onSnap: () => setTimeout(requestFit, 350) }); $("controls").dataset.snap = "half"; }
  else if (!phone.matches && sheet) { sheet.destroy(); sheet = null; $("controls").classList.remove("fun-sheet-on", "fun-sheet"); }
}
let fitQueued = false;
function requestFit() { if (fitQueued) return; fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fit(); }); }
function fit() {
  const ctl = $("controls").getBoundingClientRect();
  root.style.setProperty("--pt-ctl", Math.max(0, innerHeight - ctl.top) + "px");
  const top = (core.mode === "fossils" ? 64 : $("readout").getBoundingClientRect().bottom) + 12;
  if (wide.matches) {
    const w = Math.min(innerWidth - 416, 1100), bottom = innerHeight - (core.mode === "fossils" ? 16 : 40);
    scene.setBox({ x: 12 + (innerWidth - 416 - w) / 2, y: top, w, h: Math.max(160, bottom - top) }); return;
  }
  const bottom = Math.min(innerHeight, ctl.top) - (core.mode === "fossils" ? 12 : phone.matches ? 44 : 36);
  const w = Math.min(innerWidth - 24, 1100);
  scene.setBox({ x: (innerWidth - w) / 2, y: top, w, h: Math.max(160, bottom - top) });
}
function layoutUI() { syncLabel(); phoneSync(); sheet?.layout(); requestFit(); }
phone.addEventListener?.("change", layoutUI); wide.addEventListener?.("change", layoutUI);
addEventListener("resize", () => { scene.resize(); layoutUI(); });

// ---------- loop ----------
const place = (node, a) => { if (!a) { node.hidden = true; return; } node.hidden = false; node.style.left = Math.round(a.x) + "px"; node.style.top = Math.round(a.y) + "px"; };
let last = performance.now();
function frame(now) {
  const real = Math.min(0.05, (now - last) / 1000); last = now; fx.reduced = reduced();
  if (vrActive) { requestAnimationFrame(frame); return; } // the VR diorama runs the shared core while it is open
  if (core.mode === "fossils") {
    if (piece.springing) { back.x = springStep({ x: piece.x, v: back.x.v || 0 }, 0, real); back.y = springStep({ x: piece.y, v: back.y.v || 0 }, 0, real); piece.x = back.x.x; piece.y = back.y.x; if (reduced() || Math.hypot(piece.x, piece.y) < 0.02) { piece.x = piece.y = 0; piece.springing = false; } }
    scene.drawPuzzle(piece, piece.solved && !drag);
    $("ridgeCaption").hidden = true; $("featureTag").hidden = true;
  } else {
    if (core.playing) {
      // Predict, then run: time runs slow until the key moment while a guess is waiting.
      const rate = prediction.pending && !reduced() ? PREDICT_RATE : RUN_RATE;
      advance(real * rate); if (st.t >= MAX_TIME) core.playing = false; syncTime();
    }
    if (!drag) for (const k of ["x", "y"]) { back[k] = springStep(back[k], 0, real); if (reduced() || Math.abs(back[k].x) < 0.3) back[k] = { x: 0, v: 0 }; }
    const off = drag ? { dx: drag.dx, dy: drag.dy } : { dx: back.x.x, dy: back.y.x };
    const { o, anchors } = scene.draw(st, now, fx, off); lastCrest = anchors.crest || null;
    if (o.volcano && core.playing && now - lastPuff > 1300) { fx.puffs.push({ kind: "plume", t: now }); lastPuff = now; }
    fx.puffs = fx.puffs.filter((p) => now - p.t < FX_MS[p.kind]);
    syncStatus(o); checkState(o);
    // Live text over the art: the ridge caption (Leo) and one tag for the main feature.
    $("ridgeCaption").textContent = RIDGE_CAPTION; place($("ridgeCaption"), o.feature === "ridge" ? anchors.ridge : null);
    const tag = o.feature === "mountains" ? ["Fold mountains", anchors.mountains] : o.feature === "subduction" ? [o.volcano ? "Volcano" : "Trench", o.volcano ? anchors.volcano : anchors.trench]
      : o.feature === "rift" ? ["Rift valley", anchors.rift] : o.feature === "quakes" ? ["Transform fault", anchors.fault] : null;
    $("featureTag").textContent = tag ? tag[0] : ""; place($("featureTag"), tag && tag[1]);
    if (meter) meter.style.width = Math.round((classify(st.vx, st.vy) === "transform" ? core.fault.stress : 0) * 100) + "%";
    snap.s = reduced() ? { x: 1, v: 0 } : springStep(snap.s, 1, real); $("boundary").style.transform = `scale(${snap.s.x.toFixed(3)})`;
  }
  requestAnimationFrame(frame);
}
scene.resize();
if (Object.keys(share).length) setMode("sandbox"); else setMode("guided");
requestAnimationFrame(frame);
let lastCrest = null;
window.__pt = { get crest() { return lastCrest; }, st, piece, setMode, applyScene, openAbout, closeAbout, advance, get playing() { return core.playing; }, set playing(v) { core.playing = v; }, T, FUN, outcome: () => outcome(st), get fault() { return core.fault; }, core };

// ---------- VR diorama (vr/pv-vr.js, loaded on demand: the desktop page pays zero extra bytes) ----------
const xrSim = new URLSearchParams(location.search).get("xrsim") === "1";
const vrApi = {
  core, reduced, toast, tick, buzz, sound, engine, streak, setMode,
  outcome: () => outcome(st), earned: () => engine.earned(),
  locked: () => mpLock.on, lockReason: () => mpLock.reason || "Teacher is demoing",
  mp: null, // Class Session boot (set only when a class context is present)
  setActive(on) {
    vrActive = !!on; $("vrBtn").setAttribute("aria-pressed", String(vrActive));
    if (on) return;
    // back on the screen: show the state VR left behind (no scene re-apply, so nothing resets)
    last = performance.now();
    for (const t of document.querySelectorAll(".tabs [role=tab]")) t.setAttribute("aria-selected", String(t.dataset.mode === core.mode));
    $("status").hidden = core.mode === "fossils"; $("modelLabel").hidden = core.mode === "fossils";
    renderMode(); syncTime(); chipSync(); layoutUI();
  }
};
// Two caches, both cleared when they reject, so one failed load never sticks (a retry loads again).
let vrImport = null, vrLoad = null, opening = false;
const importVR = () => (vrImport ||= import("./vr/pv-vr.js?v=20261212f").catch((err) => { vrImport = null; throw err; }));
const loadVR = () => (vrLoad ||= importVR().then((m) => m.createPlateVR(vrApi)).catch((err) => { vrLoad = null; throw err; }));
const VR_FAIL = "The headset did not open. The screen version still works.";
$("vrBtn").addEventListener("click", async () => {
  if (opening) return;                                   // one open at a time: a second tap never starts a second session
  opening = true;
  try {
    if (!navigator.xr) { (await loadVR()).startSim(); return; }
    // requestSession is the first await, so the click's user activation still counts on Quest
    // immersive-ar (passthrough) only inside a live Class Session on a capable headset, one immersive-vr retry; solo stays immersive-vr
    const opts = { optionalFeatures: ["local-floor", "hand-tracking"] }, mp = vrApi.mp;
    let session = null, xrMode = "immersive-vr";
    if (mp && mp.arOk && mp.rt && mp.rt.st.live) { try { session = await navigator.xr.requestSession("immersive-ar", opts); xrMode = "immersive-ar"; } catch (e) { console.warn("Plate Tectonics: immersive-ar refused, using immersive-vr", e); } }
    if (!session) session = await navigator.xr.requestSession("immersive-vr", opts);
    let vr = null;
    try { vr = await loadVR(); await vr.enterVR(session, xrMode); }
    catch (err) { if (!vr) { try { await session.end(); } catch (e) { /* already ended */ } } throw err; }   // enterVR closes its own session; a failed load closes it here
  } catch (err) { console.warn(err); toast(VR_FAIL); }
  finally { opening = false; }
});
// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1 ----------
if (["board", "teacher", "mp", "mplocal", "mplite"].some((k) => new URLSearchParams(location.search).has(k))) {
  const bridge = {
    core, setMode, toast,
    refresh() { renderMode(); syncTime(); },
    lock(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; if (on && drag && drag.kind === "plate") drag = null; },
    anchor: () => (vrApi.mpAnchor ? vrApi.mpAnchor() : { x: 0, y: 1.0, z: -0.85, yaw: 0 }),
    environment: () => (vrApi.mpEnvironment ? vrApi.mpEnvironment() : []),
    sceneStats: () => (window.__ptVR && window.__ptVR.sceneStats ? window.__ptVR.sceneStats() : null),
    applyPassthrough: () => { if (vrApi.mpApply) vrApi.mpApply(); }
  };
  import("./vr/pv-mp.js?v=20261212f").then(async ({ startPlateMp }) => {
    const { boot } = await startPlateMp(bridge);
    if (!boot) return;
    vrApi.mp = boot;
    if (vrApi.mpReady) vrApi.mpReady();
  }).catch((e) => console.warn("Plate Tectonics: Class Session unavailable", e));
}
(async () => {
  let ok = false;
  try { ok = !!(navigator.xr && navigator.xr.isSessionSupported) && await navigator.xr.isSessionSupported("immersive-vr"); } catch (e) { ok = false; }
  $("vrBtn").hidden = !(ok || xrSim);
  if (ok) importVR().catch(() => {});                    // warm the module cache so the click path after requestSession stays short
  if (xrSim) loadVR().then((vr) => vr.startSim()).catch((err) => { console.warn(err); toast(VR_FAIL); });
})();

document.getElementById("resetBtn")?.addEventListener("click", () => {
  const rb = document.querySelector("[data-reset], #ptReset, button[data-act=reset]");
  if (rb) { rb.click(); return; }
  const tSlider = document.getElementById("timeSlider") || document.querySelector("input[type=range]");
  if (tSlider) { tSlider.value = "0"; tSlider.dispatchEvent(new Event("input", { bubbles: true })); }
});
