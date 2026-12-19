// Module #27: Momentum & Collisions Lab VR model (pure ES module, no DOM/WebGL).
// Imports pure physics directly from ../momentum-physics.js without modifying it.
// Zero em dashes.

import {
  collide1D,
  summary,
  momentum,
  kinetic,
  centerOfMassVelocity,
  reducedMass,
  keLost,
  barrierPulse,
  glancing,
  PRESETS,
  SLIDERS,
  TRACK,
  CART,
  CONTACT,
  PUCK_R,
  G,
} from "../momentum-physics.js";

export {
  collide1D,
  summary,
  momentum,
  kinetic,
  centerOfMassVelocity,
  reducedMass,
  keLost,
  barrierPulse,
  glancing,
  PRESETS,
  SLIDERS,
  TRACK,
  CART,
  CONTACT,
  PUCK_R,
  G,
};

export const TRACK_VISUAL_SCALE = 0.35; // 3.2 m physical track -> 1.12 m VR tabletop

export const MCV_MODES = Object.freeze([
  { id: "carts", label: "1D Cart" },
  { id: "impulse", label: "Impulse" },
  { id: "com", label: "CoM Frame" },
  { id: "glancing", label: "2D Glancing" },
]);

export const MCV_VIEWPOINTS = Object.freeze([
  { id: "front", label: "Front Track", position: [0, 0, 0], yaw: 0 },
  { id: "overhead", label: "Overhead 2D", position: [0, 0.35, -0.35], yaw: 0 },
]);

export const MCV_DISCLAIMER =
  "RIGID-BODY IMPULSE MODEL | CONTACT DURATION & TRACK SCALE ADJUSTED FOR VR CLARITY";

export const WALL_IMPULSE_NOTE =
  "EXTERNAL WALL IMPULSE: End-stop impact changes 2-cart p_tot";

export const GLANCING_CAVEAT =
  "Ideal frictionless, spinless pucks: real billiard balls deviate slightly from 90 deg due to rolling friction and spin.";

export function createMomentumVRState(presetId = "elastic") {
  const p = PRESETS[presetId] || PRESETS.elastic;
  return {
    mode: "carts",
    presetId,
    m1: p.m1,
    v1: p.v1,
    m2: p.m2,
    v2: p.v2,
    e: p.e,
    x1: -0.9,
    x2: 0.3,
    t: 0,
    hit: false,
    eWall: 1.0, // Default 1.0; toggleable to 0.0 (Sticky / Absorbing Stops)
    wallImpulseTotal: 0,
    wallHits: 0,
    barrierDt: 0.02, // 20 ms default
    bFrac: 0.5, // 2D glancing impact parameter b / (2R)
    glancingSpeed: 2.0,
    showCoM: true,
    timeScale: 1.0,
    playing: true,
    seated: false,
    hudVisible: true,
    viewpointId: "front",
  };
}

export function applyMomentumPreset(state, presetId) {
  const p = PRESETS[presetId];
  if (!p) return state;
  state.presetId = presetId;
  state.m1 = p.m1;
  state.v1 = p.v1;
  state.m2 = p.m2;
  state.v2 = p.v2;
  state.e = p.e;
  state.x1 = -0.9;
  state.x2 = 0.3;
  state.t = 0;
  state.hit = false;
  state.wallImpulseTotal = 0;
  state.wallHits = 0;
  return state;
}

export function toggleWallStops(state) {
  state.eWall = state.eWall > 0.5 ? 0.0 : 1.0;
  return state;
}

export function computeCoMPosition(state) {
  return (state.m1 * state.x1 + state.m2 * state.x2) / (state.m1 + state.m2);
}

// Step 1D tabletop air-track with exact cart-cart collision + wall bounce (eWall = 1.0 or 0.0)
export function stepMomentum1D(state, dt) {
  if (!(dt > 0)) return state;
  let left = dt;

  // Cart-cart collision check
  if (state.v1 > state.v2) {
    const gap = state.x2 - state.x1 - CONTACT;
    const tc = gap / (state.v1 - state.v2);
    if (tc >= 0 && tc <= left) {
      state.x1 += state.v1 * tc;
      state.x2 += state.v2 * tc;
      state.t += tc;
      left -= tc;
      const a = collide1D(state.m1, state.v1, state.m2, state.v2, state.e);
      state.v1 = a.v1;
      state.v2 = a.v2;
      state.hit = true;
    }
  }

  state.x1 += state.v1 * left;
  state.x2 += state.v2 * left;
  state.t += left;

  const minX = TRACK.x0 + CART.half;
  const maxX = TRACK.x1 - CART.half;

  // Left wall impact (Cart 1)
  if (state.x1 < minX) {
    state.x1 = minX;
    if (state.v1 < 0) {
      const vNew = state.eWall === 0 ? 0 : -state.eWall * state.v1;
      state.wallImpulseTotal += state.m1 * (vNew - state.v1);
      state.wallHits += 1;
      state.v1 = vNew;
    }
  }
  // Right wall impact (Cart 2)
  if (state.x2 > maxX) {
    state.x2 = maxX;
    if (state.v2 > 0) {
      const vNew = state.eWall === 0 ? 0 : -state.eWall * state.v2;
      state.wallImpulseTotal += state.m2 * (vNew - state.v2);
      state.wallHits += 1;
      state.v2 = vNew;
    }
  }

  // Prevent interpenetration if stuck at a sticky wall
  if (state.x2 - state.x1 < CONTACT) {
    const mid = 0.5 * (state.x1 + state.x2);
    state.x1 = mid - 0.5 * CONTACT;
    state.x2 = mid + 0.5 * CONTACT;
  }

  return state;
}

export function evaluateMomentumVR(state) {
  const sum = summary(state.m1, state.v1, state.m2, state.v2, state.e);
  const p1 = momentum(state.m1, state.v1);
  const p2 = momentum(state.m2, state.v2);
  const pTot = p1 + p2;
  const vCm = centerOfMassVelocity(state.m1, state.v1, state.m2, state.v2);
  const xCm = computeCoMPosition(state);
  const kNow = kinetic(state.m1, state.v1) + kinetic(state.m2, state.v2);
  const pulse = barrierPulse(state.m1, Math.max(0.1, Math.abs(state.v1)), state.e, state.barrierDt);
  const gl = glancing(state.m1, state.m2, state.glancingSpeed, state.bFrac, state.e);
  const angleSep = Math.abs(gl.angle1 - gl.angle2);

  return {
    p1,
    p2,
    pTot,
    vCm,
    xCm,
    kNow,
    summary: sum,
    pulse,
    glancing: gl,
    glancingSepDeg: angleSep,
    wallModeLabel: state.eWall > 0.5 ? "Elastic Stops (e_w=1)" : "Sticky Stops (e_w=0)",
    wallImpulseNote: WALL_IMPULSE_NOTE,
    glancingCaveat: GLANCING_CAVEAT,
  };
}

export function getMomentumPanelButtons(state) {
  return [
    { id: "mode:carts", label: "1D Cart", active: state.mode === "carts" },
    { id: "mode:impulse", label: "Impulse", active: state.mode === "impulse" },
    { id: "mode:com", label: "CoM", active: state.mode === "com" },
    { id: "mode:glancing", label: "2D Puck", active: state.mode === "glancing" },
    { id: "preset", label: "Preset", active: false },
    { id: "wall", label: state.eWall > 0.5 ? "Wall e=1" : "Wall e=0", active: state.eWall < 0.5 },
    { id: "play", label: state.playing ? "Pause" : "Play", active: state.playing },
    { id: "reset", label: "Launch", active: false },
    { id: "slow", label: state.timeScale < 1 ? "0.25x" : "1.0x", active: state.timeScale < 1 },
    { id: "eCycle", label: "e=" + state.e.toFixed(1), active: false },
    { id: "dtCycle", label: state.mode === "glancing" ? "b=" + state.bFrac.toFixed(2) : "dt=" + Math.round(state.barrierDt * 1000), active: false },
    { id: "comToggle", label: state.showCoM ? "CoM ON" : "CoM OFF", active: state.showCoM },
    { id: "view", label: state.viewpointId === "front" ? "Top 2D" : "Front", active: state.viewpointId !== "front" },
    { id: "recenter", label: state.seated ? "Stand" : "Seat", active: state.seated },
  ];
}
