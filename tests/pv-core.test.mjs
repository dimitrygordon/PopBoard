// pv-core: the DOM-free controller extracted from pt-ui.js. Trace equivalence with the old closures (copied below verbatim
// minus the DOM) proves the refactor changed no behavior, so desktop and VR share one set of rules.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as M from "../public/plate-tectonics/pt-model.js";
import * as C from "../public/plate-tectonics/vr/pv-core.js";
import { createPrediction, createStreak, createChallenges, sanitizeState, decodeState } from "../public/shared/fun/fun-core.js";

const memStore = () => { const m = new Map(); return { get: (k) => (m.has(k) ? m.get(k) : null), set: (k, v) => m.set(k, String(v)), getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const fun = (store) => { const streak = createStreak({ moduleId: M.MODULE_ID, store }); return { streak, prediction: createPrediction({ judge: M.judgePrediction, streak }), engine: createChallenges({ moduleId: M.MODULE_ID, goals: M.GOALS, store }) }; };

// ---------- the old pt-ui.js closures (origin/main 85175b8e5), DOM removed, toasts logged ----------
function oracle(share, store, f) {
  const log = [];
  const st = { left: share.left || "oceanic", right: share.right || "oceanic", vx: share.vx ?? 0, vy: share.vy ?? 0, t: share.t ?? 0, hotspot: share.hotspot ?? false };
  let mode = "guided", sceneId = M.SCENES[0].id, playing = false, fault = { stress: 0, quakes: 0 }, guess = null;
  const piece = { x: 30, y: 12, solved: store.get(C.FOSSIL_KEY) === "1" };
  const pieceStart = () => { piece.x = 30; piece.y = 12; };
  const report = (e) => { const got = f.engine.report(e); if (got.length) log.push("earn:" + got.map((g) => g.tier).join(",")); };
  const toast = (m) => log.push("toast:" + m);
  function applyScene(id) { const s = M.SCENES.find((x) => x.id === id); sceneId = id; Object.assign(st, { left: s.left, right: s.right, hotspot: s.hotspot, vx: 0, vy: 0, t: 0 }); resetRun(); }
  function resetRun() { st.t = 0; playing = false; fault = { stress: 0, quakes: 0 }; }
  function setMode(m) { mode = m; playing = false; if (m === "guided") applyScene(sceneId); }
  function advance(dMyr) {
    const before = st.t; st.t = Math.min(M.MAX_TIME, Math.max(0, st.t + dMyr)); const d = st.t - before;
    if (d > 0 && M.classify(st.vx, st.vy) === "transform") { fault = M.stepFault(fault, st.vy, d); if (fault.quake) { toast("Quake! The stuck fault slipped"); report({ type: "quake" }); } }
    if (d < 0) fault.stress = 0;
  }
  function checkState(o) {
    report({ type: "state", iceland: M.isIceland(st, o), mountainKm: o.mountainKm });
    if (f.prediction.pending && o.feature !== "none" && st.t > 0) {
      const r = f.prediction.resolve(o.feature); guess = null;
      toast(r.correct ? "You called it" : `It made ${o.feature === "subduction" ? "a trench and volcano" : o.feature === "quakes" ? "earthquakes" : o.feature === "rift" ? "a rift valley" : o.feature}`);
    }
  }
  const rubberBand = C.rubberBand;
  let drag = null;
  return {
    st, piece, log,
    get state() { return { st: { ...st }, mode, sceneId, playing, fault: { stress: fault.stress, quakes: fault.quakes }, guess, piece: { x: piece.x, y: piece.y, solved: piece.solved } }; },
    setMode, applyScene,
    play() { if (st.t >= M.MAX_TIME) resetRun(); playing = !playing; },
    scrub(v) { advance(v - st.t); playing = false; },
    guess(id) { guess = guess === id ? null : id; f.prediction.predict(guess); },
    crust(side, v) { st[side] = v; resetRun(); },
    hotspot() { st.hotspot = !st.hotspot; },
    stop() { st.vx = 0; st.vy = 0; resetRun(); },
    frame(real, reduced = false) { if (mode === "fossils") return; if (playing) { const rate = f.prediction.pending && !reduced ? 1.5 : 6; advance(real * rate); if (st.t >= M.MAX_TIME) playing = false; } checkState(M.outcome(st)); },
    down() { drag = { vx0: st.vx, vy0: st.vy }; },
    move(ddx, ddy, w) { const per = w * 0.035; st.vx = rubberBand(drag.vx0 + ddx / per, -M.MAX_RATE, M.MAX_RATE, 1); st.vy = rubberBand(drag.vy0 + ddy / per, -M.MAX_RATE, M.MAX_RATE, 1); },
    up() { drag = null; st.vx = Math.max(-M.MAX_RATE, Math.min(M.MAX_RATE, Math.round(st.vx * 2) / 2)); st.vy = Math.max(-M.MAX_RATE, Math.min(M.MAX_RATE, Math.round(st.vy * 2) / 2)); if (M.classify(st.vx, st.vy) !== "none" && !playing) { if (st.t >= M.MAX_TIME) resetRun(); playing = true; } },
    pieceMove(x0, y0, du, dv) { piece.x = rubberBand(x0 + du, -20, 40, 6); piece.y = rubberBand(y0 + dv, -20, 20, 6); },
    pieceUp() { if (M.fossilFit(piece.x, piece.y)) { piece.springing = true; if (!piece.solved) { piece.solved = true; store.set(C.FOSSIL_KEY, "1"); toast("Fossils line up: these continents were once joined"); } } },
    pullApart() { piece.solved = false; pieceStart(); }
  };
}

function subject(share, store, f) {
  const core = C.createCore({ share, store, prediction: f.prediction, engine: f.engine, reduced: () => false });
  const log = [];
  core.on((e) => {
    if (e.type === "quake") log.push("toast:" + C.QUAKE_TOAST);
    else if (e.type === "resolved") log.push("toast:" + e.text);
    else if (e.type === "fossil") log.push("toast:" + C.FOSSIL_TOAST);
    else if (e.type === "earn") log.push("earn:" + e.goals.map((g) => g.tier).join(","));
  });
  let drag = null;
  return {
    core, log,
    get state() { return { st: { ...core.st }, mode: core.mode, sceneId: core.sceneId, playing: core.playing, fault: { stress: core.fault.stress, quakes: core.fault.quakes }, guess: core.guess, piece: { x: core.piece.x, y: core.piece.y, solved: core.piece.solved } }; },
    setMode: (m) => core.setMode(m), applyScene: (id) => core.applyScene(id),
    play: () => core.togglePlay(), scrub: (v) => core.scrub(v), guess: (id) => core.setGuess(id), crust: (s, v) => core.setCrust(s, v), hotspot: () => core.toggleHotspot(), stop: () => core.stopPlates(),
    frame(real) { if (core.mode === "fossils") return; core.tick(real); core.checkState(M.outcome(core.st)); },
    down() { drag = { vx0: core.st.vx, vy0: core.st.vy }; },
    move(ddx, ddy, w) { const r = C.dragToRate(drag.vx0, drag.vy0, ddx, ddy, w * C.DRAG_PER); core.st.vx = r.vx; core.st.vy = r.vy; },
    up() { drag = null; core.releasePlate(); },
    pieceMove: (x0, y0, du, dv) => core.movePiece(x0, y0, du, dv), pieceUp: () => core.releasePiece(), pullApart: () => core.pullApart()
  };
}

const SCRIPT = [
  ["setMode", "guided"], ["guess", "ridge"], ["down"], ["move", 120, 0, 900], ["move", 150, 4, 900], ["up"], ...Array(40).fill(["frame", 1 / 60]),
  ["applyScene", "himalaya"], ["guess", "mountains"], ["down"], ["move", -200, 0, 900], ["up"], ...Array(400).fill(["frame", 0.05]),
  ["play"], ["play"], ["scrub", 12.3], ["scrub", 4], ["applyScene", "sanandreas"], ["down"], ["move", 5, 160, 700], ["up"], ...Array(300).fill(["frame", 0.05]),
  ["scrub", 30], ["scrub", 10], ["setMode", "sandbox"], ["crust", "left", "oceanic"], ["crust", "right", "continental"], ["guess", "subduction"], ["down"], ["move", -400, 0, 1000], ["move", -9000, 0, 1000], ["up"], ...Array(250).fill(["frame", 0.05]),
  ["play"], ["hotspot"], ["crust", "right", "oceanic"], ["down"], ["move", 60, 0, 800], ["up"], ...Array(200).fill(["frame", 0.05]),
  ["stop"], ["guess", "quakes"], ["guess", "quakes"], ["down"], ["move", 0, 0, 800], ["up"], ["frame", 0.05],
  ["setMode", "fossils"], ["pieceMove", 30, 12, -10, -5], ["pieceUp"], ["pieceMove", 30, 12, -28, -11], ["pieceUp"], ["pullApart"], ["pieceMove", 30, 12, -29, -12], ["pieceUp"],
  ["setMode", "guided"], ...Array(20).fill(["frame", 0.05])
];

test("trace equivalence: pv-core replays the old pt-ui closures step for step", () => {
  for (const share of [{}, { left: "continental", right: "oceanic", vx: -4, t: 7, hotspot: true }]) {
    const sa = memStore(), sb = memStore(), A = oracle(share, sa, fun(sa)), B = subject(share, sb, fun(sb));
    SCRIPT.forEach((step, i) => {
      const [fn, ...args] = step; A[fn](...args); B[fn](...args);
      assert.deepEqual(B.state, A.state, "state after step " + i + " " + JSON.stringify(step));
    });
    assert.deepEqual(B.log, A.log);
    assert.ok(A.log.length >= 5, "the script exercised toasts and medals: " + A.log.join(" | "));
    assert.equal(sb.get(C.FOSSIL_KEY), "1");
  }
});

// the old syncStatus string, verbatim
function oldStatus(st, o, fault) {
  const fmt = (v) => (Math.abs(v) < 0.05 ? "0" : v.toFixed(1)), type = o.type;
  const rate = type === "transform" ? fmt(Math.abs(st.vy)) + " cm/yr sideways" : type === "none" ? "" : fmt(Math.abs(st.vx)) + " cm/yr " + (st.vx > 0 ? "apart" : "together");
  const extra = o.feature === "mountains" ? ", mountains " + o.mountainKm.toFixed(1) + " km" : o.openKm > 0 ? ", " + Math.round(o.openKm) + " km of new crust" : o.feature === "quakes" ? ", " + fault.quakes + " quakes" : "";
  return type === "none" ? M.BOUNDARY.none.blurb : M.BOUNDARY[type].blurb + " " + rate + extra + ".";
}
test("statusText equals the desktop sentence for 40 states", () => {
  let n = 0; const kinds = ["oceanic", "continental"];
  for (let i = 0; i < 40; i++) {
    const st = { left: kinds[i % 2], right: kinds[(i >> 1) % 2], vx: ((i * 37) % 21) - 10, vy: ((i * 53) % 21) - 10, t: (i * 7.3) % 60, hotspot: i % 3 === 0 };
    const o = M.outcome(st), fault = { stress: 0.3, quakes: i % 7 };
    assert.equal(C.statusText(st, o, fault), oldStatus(st, o, fault)); n++;
  }
  assert.equal(n, 40);
  assert.equal(C.boundaryTitle("convergent"), "Convergent boundary"); assert.equal(C.boundaryTitle("none"), "No motion");
});

test("springStep and rubberBand copies return exactly what shared/fun/fun-ui.js returns", () => {
  const src = readFileSync(new URL("../public/shared/fun/fun-ui.js", import.meta.url), "utf8");
  const grab = (name) => { const i = src.indexOf("export function " + name); let d = 0, j = src.indexOf("{", src.indexOf(")", i)); for (let k = j; k < src.length; k++) { if (src[k] === "{") d++; else if (src[k] === "}" && --d === 0) return new Function("return " + src.slice(i + 7, k + 1))(); } };
  const spring = grab("springStep"), band = grab("rubberBand");
  for (let i = 0; i < 200; i++) {
    const x = (i - 100) * 0.37, v = (i % 13) - 6, dt = 0.001 + (i % 50) / 1000;
    assert.deepEqual(C.springStep({ x, v }, 0, dt), spring({ x, v }, 0, dt));
    assert.equal(C.rubberBand(x, -10, 10, 1), band(x, -10, 10, 1)); assert.equal(C.rubberBand(x * 9, -20, 40, 6), band(x * 9, -20, 40, 6));
  }
});

test("VR hints (spec 2.1) and desktop hints stay separate; pt-ui.js imports the core instead of its own copies", () => {
  assert.equal(C.sceneHint("iceland", true), "Pull the plates apart, then run time.");
  assert.equal(C.sceneHint("himalaya", true), "India is the right plate. Push it toward the left plate, then run time.");
  assert.equal(C.sceneHint("sanandreas", true), "Slide the right plate sideways, toward you or away, then run time.");
  assert.equal(C.sceneHint("himalaya"), M.SCENES[1].hint);
  const ui = readFileSync(new URL("../public/plate-tectonics/pt-ui.js", import.meta.url), "utf8");
  assert.match(ui, /from "\.\/vr\/pv-core\.js/);
  assert.match(ui, /createCore\(\{ share, store, prediction, engine, reduced \}\)/);
  assert.doesNotMatch(ui, /stepFault\(/, "the fault rule lives in pv-core only");
  assert.doesNotMatch(ui, /function resetRun\(\) \{ st\.t = 0/);
  const core = readFileSync(new URL("../public/plate-tectonics/vr/pv-core.js", import.meta.url), "utf8");
  assert.doesNotMatch(core.replace(/\/\/.*$/gm, ""), /document\.|window\.|vendor\/three/);
});

test("muted presets: no toasts, quakes or medals for time applied from a URL; localStorage that throws is fine", () => {
  const bad = { get() { throw new Error("blocked"); }, set() { throw new Error("blocked"); } };
  const safe = { get(k) { try { return bad.get(k); } catch (e) { return null; } }, set(k, v) { try { bad.set(k, v); } catch (e) {} } };
  const f = fun(memStore()), core = C.createCore({ share: {}, store: safe, prediction: f.prediction, engine: f.engine });
  const seen = []; core.on((e) => seen.push(e.type));
  core.applyScene("sanandreas"); core.st.vy = 5; core.muted = true; for (let i = 0; i < 300; i++) core.advance(0.1); core.muted = false;
  assert.ok(core.fault.quakes >= 29); assert.ok(!seen.includes("quake")); assert.ok(!seen.includes("earn"));
  core.advance(1); assert.ok(seen.includes("quake"));
  core.movePiece(30, 12, -29, -12); assert.equal(core.releasePiece(), true); assert.equal(core.piece.solved, true);
  const share = sanitizeState(decodeState(core.shareHash()), M.SHARE_SCHEMA);
  assert.deepEqual(share, sanitizeState({ ...core.st }, M.SHARE_SCHEMA));
});
