// Plate Tectonics: the DOM-free controller shared by the desktop page (pt-ui.js) and the VR diorama (pv-vr.js).
// It owns the run state (st, mode, scene, playing, fault, guess, fossil piece) and the flow rules that used to live in
// pt-ui.js closures: scenes, reset, time advance with the fault and its quakes, prediction resolution, the status
// sentence, drag to rate, release snap and autoplay, and the fossil piece. Every science rule stays in pt-model.js.
// No DOM, no three.js: tests/pv-core.test.mjs runs it in node and proves it matches the old closures step for step.
import { MAX_RATE, MAX_TIME, BOUNDARY, SCENES, SHARE_SCHEMA, classify, stepFault, isIceland, fossilFit } from "../pt-model.js";
import { sanitizeState, encodeState } from "../../shared/fun/fun-core.js";

export const FOSSIL_KEY = "popboard.fun.plate-tectonics.pangaea";
export const RUN_RATE = 6;        // Myr per second while time runs
export const PREDICT_RATE = 1.5;  // Myr per second while a prediction waits (unless reduced motion)
export const DRAG_PER = 0.035;    // one cm/yr of rate per 3.5 percent of the plate width dragged
export const PIECE_START = { x: 30, y: 12 };
export const PIECE_CLAMP = { x: [-20, 40], y: [-20, 20], dim: 6 };

// VR wording for the guided hints (spec 2.1). The desktop hint stays in pt-model.js SCENES.
export const VR_HINTS = {
  iceland: "Pull the plates apart, then run time.",
  himalaya: "India is the right plate. Push it toward the left plate, then run time.",
  sanandreas: "Slide the right plate sideways, toward you or away, then run time."
};
export const sceneHint = (id, vr = false) => { const s = SCENES.find((x) => x.id === id) || SCENES[0]; return vr ? VR_HINTS[s.id] : s.hint; };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const fmt = (v) => (Math.abs(v) < 0.05 ? "0" : v.toFixed(1));

// Tested copies of the two pure helpers in shared/fun/fun-ui.js (that file touches the DOM at import time).
// tests/pv-core.test.mjs checks that they return exactly what the originals return.
export function springStep(s, target, dt, { response = 0.35, damping = 1.0 } = {}) {
  const k = (2 * Math.PI / response) ** 2, c = 4 * Math.PI * damping / response;
  const a = -k * (s.x - target) - c * s.v;
  const v = s.v + a * dt;
  return { x: s.x + v * dt, v };
}
export function rubberBand(x, min, max, dim = 100, c = 0.55) {
  if (x < min) return min - (1 - 1 / ((min - x) * c / dim + 1)) * dim;
  if (x > max) return max + (1 - 1 / ((x - max) * c / dim + 1)) * dim;
  return x;
}

// ---------- strings (identical to the old syncStatus / checkState text) ----------
export const boundaryTitle = (type) => BOUNDARY[type].name + (type === "none" ? "" : " boundary");
export function statusText(st, o, fault) {
  const type = o.type;
  const rate = type === "transform" ? fmt(Math.abs(st.vy)) + " cm/yr sideways" : type === "none" ? "" : fmt(Math.abs(st.vx)) + " cm/yr " + (st.vx > 0 ? "apart" : "together");
  const extra = o.feature === "mountains" ? ", mountains " + o.mountainKm.toFixed(1) + " km" : o.openKm > 0 ? ", " + Math.round(o.openKm) + " km of new crust" : o.feature === "quakes" ? ", " + fault.quakes + " quakes" : "";
  return type === "none" ? BOUNDARY.none.blurb : BOUNDARY[type].blurb + " " + rate + extra + ".";
}
export const madeText = (feature) => "It made " + (feature === "subduction" ? "a trench and volcano" : feature === "quakes" ? "earthquakes" : feature === "rift" ? "a rift valley" : feature);
export const QUAKE_TOAST = "Quake! The stuck fault slipped";
export const FOSSIL_TOAST = "Fossils line up: these continents were once joined";
// The one feature tag the desktop shows, and which anchor it sits on.
export function featureTag(o) {
  if (o.feature === "mountains") return { text: "Fold mountains", anchor: "mountains" };
  if (o.feature === "subduction") return o.volcano ? { text: "Volcano", anchor: "volcano" } : { text: "Trench", anchor: "trench" };
  if (o.feature === "rift") return { text: "Rift valley", anchor: "rift" };
  if (o.feature === "quakes") return { text: "Transform fault", anchor: "fault" };
  return null;
}

// ---------- drag math (desktop pixels or VR meters: per = plate width x DRAG_PER) ----------
export function dragToRate(vx0, vy0, ddx, ddy, per) {
  return { vx: rubberBand(vx0 + ddx / per, -MAX_RATE, MAX_RATE, 1), vy: rubberBand(vy0 + ddy / per, -MAX_RATE, MAX_RATE, 1) };
}
export const snapRate = (v) => Math.max(-MAX_RATE, Math.min(MAX_RATE, Math.round(v * 2) / 2));
export const nudgeRate = (v, d) => Math.max(-MAX_RATE, Math.min(MAX_RATE, v + d));

/** The controller. share: sanitized hash state. store: { get, set } (localStorage wrapper that never throws).
 *  prediction: createPrediction(...) from fun-core. engine: createChallenges(...) or null. reduced(): reduced motion. */
export function createCore({ share = {}, store = null, prediction = null, engine = null, reduced = () => false } = {}) {
  const st = { left: share.left || "oceanic", right: share.right || "oceanic", vx: share.vx ?? 0, vy: share.vy ?? 0, t: share.t ?? 0, hotspot: share.hotspot ?? false };
  const piece = { x: PIECE_START.x, y: PIECE_START.y, solved: !!store && store.get(FOSSIL_KEY) === "1" };
  const subs = new Set();
  const emit = (e) => { if (c.muted && e.type !== "reset") return; for (const f of subs) f(e); };
  const c = {
    st, piece, prediction,
    mode: "guided", sceneId: SCENES[0].id, playing: false, fault: { stress: 0, quakes: 0 }, guess: null,
    on(f) { subs.add(f); return () => subs.delete(f); },
    emit,
    muted: false,   // true while a URL preset is applied: no toasts, buzz or medals for time that nobody watched
    report(e) { if (c.muted) return []; const got = engine ? engine.report(e) : []; if (got.length) emit({ type: "earn", goals: got }); return got; },
    applyScene(id) {
      const s = SCENES.find((x) => x.id === id) || SCENES[0];
      c.sceneId = s.id; Object.assign(st, { left: s.left, right: s.right, hotspot: s.hotspot, vx: 0, vy: 0, t: 0 }); c.resetRun();
    },
    resetRun() { st.t = 0; c.playing = false; c.fault = { stress: 0, quakes: 0 }; emit({ type: "reset" }); },
    /** Mode switch without the DOM part: guided re-applies the current scene. Returns true when the UI should re-render. */
    setMode(m) { c.mode = m; c.playing = false; if (m === "guided") { c.applyScene(c.sceneId); return false; } return true; },
    setCrust(side, v) { if (v !== "oceanic" && v !== "continental") return; st[side] = v; c.resetRun(); },
    toggleHotspot() { st.hotspot = !st.hotspot; emit({ type: "change" }); },
    stopPlates() { st.vx = 0; st.vy = 0; c.resetRun(); },
    togglePlay() { if (st.t >= MAX_TIME) c.resetRun(); c.playing = !c.playing; emit({ type: "time" }); },
    setGuess(id) { c.guess = c.guess === id ? null : id; prediction?.predict(c.guess); emit({ type: "guess" }); },
    /** Move time by dMyr (clamped to 0..MAX_TIME). Transform faults load and slip; scrubbing back clears the stress. */
    advance(dMyr) {
      const before = st.t; st.t = clamp(st.t + dMyr, 0, MAX_TIME); const d = st.t - before;
      if (d > 0 && classify(st.vx, st.vy) === "transform") {
        c.fault = stepFault(c.fault, st.vy, d);
        if (c.fault.quake) { emit({ type: "quake" }); c.report({ type: "quake" }); }
      }
      if (d < 0) c.fault.stress = 0;
      return d;
    },
    scrub(t) { c.advance(t - st.t); c.playing = false; emit({ type: "time" }); },
    /** One frame of the time loop: real seconds, at the predict rate while a guess waits. */
    tick(real) {
      if (!c.playing) return;
      const rate = prediction?.pending && !reduced() ? PREDICT_RATE : RUN_RATE;
      c.advance(real * rate); if (st.t >= MAX_TIME) c.playing = false;
      emit({ type: "time" });
    },
    /** Challenges and prediction resolution for the current outcome. */
    checkState(o) {
      c.report({ type: "state", iceland: isIceland(st, o), mountainKm: o.mountainKm });
      if (prediction?.pending && o.feature !== "none" && st.t > 0) {
        const r = prediction.resolve(o.feature); c.guess = null;
        emit({ type: "resolved", result: r, text: r.correct ? "You called it" : madeText(o.feature) });
        return r;
      }
      return null;
    },
    /** Release of the right plate: snap rates to 0.5 cm/yr and run time when the plates now move. */
    releasePlate() {
      st.vx = snapRate(st.vx); st.vy = snapRate(st.vy);
      if (classify(st.vx, st.vy) !== "none" && !c.playing) { if (st.t >= MAX_TIME) c.resetRun(); c.playing = true; emit({ type: "time" }); return true; }
      return false;
    },
    // ---------- fossil piece (box units, 100 x 100) ----------
    movePiece(x0, y0, du, dv) { piece.x = rubberBand(x0 + du, PIECE_CLAMP.x[0], PIECE_CLAMP.x[1], PIECE_CLAMP.dim); piece.y = rubberBand(y0 + dv, PIECE_CLAMP.y[0], PIECE_CLAMP.y[1], PIECE_CLAMP.dim); },
    /** Returns true the first time the pieces fit (solved flag written to the shared key). */
    releasePiece() {
      if (!fossilFit(piece.x, piece.y)) return false;
      piece.springing = true;
      if (piece.solved) return false;
      piece.solved = true; store?.set(FOSSIL_KEY, "1"); emit({ type: "fossil" });
      return true;
    },
    pullApart() { piece.solved = false; piece.x = PIECE_START.x; piece.y = PIECE_START.y; emit({ type: "change" }); },
    springPiece(real) {
      if (!piece.springing) return;
      c._back = c._back || { x: { v: 0 }, y: { v: 0 } };
      const bx = springStep({ x: piece.x, v: c._back.x.v || 0 }, 0, real), by = springStep({ x: piece.y, v: c._back.y.v || 0 }, 0, real);
      c._back = { x: bx, y: by }; piece.x = bx.x; piece.y = by.x;
      if (reduced() || Math.hypot(piece.x, piece.y) < 0.02) { piece.x = piece.y = 0; piece.springing = false; c._back = null; }
    },
    shareHash() { return encodeState(sanitizeState({ ...st }, SHARE_SCHEMA)); }
  };
  return c;
}
