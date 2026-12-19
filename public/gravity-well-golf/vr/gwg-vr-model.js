// Gravity Well Golf VR pure state & geometry model (Node-testable, no DOM/WebGL).
// Imports gwg-physics.js read-only to guarantee 100% desktop/VR physics parity.

import {
  MODULE_ID,
  CAVEAT,
  MODEL_LABEL,
  CUP_LABEL,
  W,
  H,
  BALL_R,
  KINDS,
  HOLE_SCALE,
  P,
  COURSE,
  TRAY_KINDS,
  massRadius,
  accel,
  depth,
  energy,
  puttVelocity,
  step,
  simulate,
  scoreName,
  canPlace,
  GOALS,
  judgePrediction,
  packMasses,
  unpackMasses,
} from "../gwg-physics.js";

import { OKABE_ITO, VR_HUD_PALETTE, OKABE_ITO_HEX, VR_HUD_HEX } from "../../shared/vr-kit/palette.js";

export {
  MODULE_ID,
  CAVEAT,
  MODEL_LABEL,
  CUP_LABEL,
  W,
  H,
  BALL_R,
  KINDS,
  HOLE_SCALE,
  P,
  COURSE,
  TRAY_KINDS,
  massRadius,
  accel,
  depth,
  energy,
  puttVelocity,
  step,
  simulate,
  scoreName,
  canPlace,
  GOALS,
  judgePrediction,
  packMasses,
  unpackMasses,
};

export const EMBEDDING_CAVEAT =
  "The sheet bends a flat 2D space into a third dimension so we can see it. Real spacetime curves in four dimensions, and the ball's motion here is computed from Newton's 1/r^2 pull, not from general relativity.";

export const SHEET_ANALOGY_LABEL = "The sheet is a model of curved spacetime.";
export const LAB_PROMPT_TEXT = "Predict how the moon will bend your putt. Use the bend to reach the cup.";
export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

// Spatial diorama constants (meters, local-floor)
export const UNIT_TO_METERS = 0.0625; // 16 x 10 game units -> 1.00 m x 0.625 m
export const FIELD_WIDTH_M = W * UNIT_TO_METERS;
export const FIELD_HEIGHT_M = H * UNIT_TO_METERS;
export const MAX_WELL_DEPTH_UNITS = 2.2;
export const MAX_WELL_DEPTH_M = MAX_WELL_DEPTH_UNITS * UNIT_TO_METERS; // 0.1375 m
export const SEATED_CENTER_Y = 0.95;
export const STANDING_CENTER_Y = 1.25;
export const TABLE_Z = -0.95;

// Visual ball sphere enlarged from 0.015625 m to 0.022 m for Quest 3S legibility;
// collision physics in gwg-physics.js stays strictly at BALL_R = 0.25 game units.
export const BALL_PHYSICAL_RADIUS_M = BALL_R * UNIT_TO_METERS;
export const BALL_VISUAL_RADIUS_M = 0.022;
export const BALL_COLLISION_RADIUS_UNITS = BALL_R;

export const AIM_ANGLE_STEP_DEG = 3;
export const AIM_POWER_STEP_PCT = 5;

export const GWG_VIEWPOINTS = Object.freeze([
  { id: "oblique", label: "Oblique Tabletop", tableTiltDeg: 0, position: [0, 0, 0], yawDeg: 0 },
  { id: "low-side", label: "Low Side (Well Depth)", tableTiltDeg: 60, position: [0, 0, 0], yawDeg: 0 },
  { id: "top-down", label: "Top-Down Aim", tableTiltDeg: 78, position: [0, 0, 0], yawDeg: 0 },
]);

export const GWG_PALETTE = Object.freeze({
  voidHex: 0x060a14,
  sheetBase: "#111827",
  sheetGrid: "#2B6CB0",
  sheetContour: OKABE_ITO.skyBlue,
  sheetSteep: "#7CE8E0",
  massSphere: "#E6B84C",
  cupRing: "#7CE8E0",
  ball: "#F3EAD6",
  sunkBadge: OKABE_ITO.skyBlue,
  missedBadge: OKABE_ITO.orange,
  invalidRing: OKABE_ITO.orange,
  hudBg: VR_HUD_PALETTE.bg,
  hudText: VR_HUD_PALETTE.text,
  hudHex: VR_HUD_HEX,
  okabeHex: OKABE_ITO_HEX,
});

export const GWG_BUDGET = Object.freeze({
  targetHz: 72,
  frameBudgetMs: 13.9,
  maxDrawCalls: 60,
  ceilingDrawCalls: 85,
  maxTriangles: 120000,
  ceilingTriangles: 180000,
  sheetSegX: 64,
  sheetSegY: 40,
});

export function fieldToTableMeters(x, y, zDepth = 0) {
  return {
    x: x * UNIT_TO_METERS,
    y: zDepth * UNIT_TO_METERS,
    z: -y * UNIT_TO_METERS,
  };
}

export function massVisualRadiusMeters(kind) {
  const k = KINDS[kind];
  if (!k) return BALL_VISUAL_RADIUS_M;
  return Math.max(BALL_VISUAL_RADIUS_M, k.scale * BALL_R * 0.45 * UNIT_TO_METERS);
}

export function createGwgVRState({
  mode = "course",
  holeIndex = 0,
  calm = false,
} = {}) {
  const safeHoleIndex = Math.max(0, Math.min(COURSE.length - 1, holeIndex | 0));
  const hole = COURSE[safeHoleIndex];

  const state = {
    mode: mode === "sandbox" ? "sandbox" : "course",
    holeIndex: safeHoleIndex,
    hole,
    masses: hole.masses.map((m) => ({ ...m })),
    tray: [...(hole.tray || [])],
    ball: { x: hole.tee.x, y: hole.tee.y, vx: 0, vy: 0 },
    moving: false,
    sunk: false,
    strokes: 0,
    aimAngleDeg: 0,
    aimPowerPct: 45,
    friction: true,
    showTrail: true,
    trail: [{ x: hole.tee.x, y: hole.tee.y }],
    predictMode: true,
    predictionGuess: null,
    predictionResult: null,
    caveatDismissed: false,
    caveatVisible: true,
    consoleVisible: true,
    standing: false,
    viewpointIndex: 0,
    selfCheck: null,
    calm: Boolean(calm),
    elapsedPuttSec: 0,
  };

  function getActiveHole() {
    if (state.mode === "sandbox") {
      return {
        n: 0,
        name: "Sandbox",
        par: 3,
        tee: { x: -6, y: 0 },
        cup: { x: 6, y: 0 },
        masses: state.masses,
        tray: TRAY_KINDS,
      };
    }
    return state.hole;
  }

  function loadHole(idx) {
    state.holeIndex = Math.max(0, Math.min(COURSE.length - 1, idx | 0));
    state.hole = COURSE[state.holeIndex];
    state.masses = state.hole.masses.map((m) => ({ ...m }));
    state.tray = [...(state.hole.tray || [])];
    resetBall();
  }

  function resetBall() {
    const h = getActiveHole();
    state.ball = { x: h.tee.x, y: h.tee.y, vx: 0, vy: 0 };
    state.moving = false;
    state.sunk = false;
    state.strokes = 0;
    state.elapsedPuttSec = 0;
    state.trail = [{ x: h.tee.x, y: h.tee.y }];
    state.predictionGuess = null;
    state.predictionResult = null;
  }

  function setMode(nextMode) {
    state.mode = nextMode === "sandbox" ? "sandbox" : "course";
    if (state.mode === "sandbox") {
      state.masses = [];
      state.tray = [...TRAY_KINDS];
      resetBall();
    } else {
      loadHole(state.holeIndex);
    }
  }

  function stepAimAngle(deltaSteps) {
    state.aimAngleDeg = (state.aimAngleDeg + deltaSteps * AIM_ANGLE_STEP_DEG + 360) % 360;
  }

  function stepAimPower(deltaSteps) {
    state.aimPowerPct = Math.max(5, Math.min(100, state.aimPowerPct + deltaSteps * AIM_POWER_STEP_PCT));
  }

  function getAimPullVector() {
    const maxPull = P.maxPutt / P.pullToSpeed;
    const pullMag = (state.aimPowerPct / 100) * maxPull;
    const rad = (state.aimAngleDeg * Math.PI) / 180;
    return {
      pullX: -Math.cos(rad) * pullMag,
      pullY: -Math.sin(rad) * pullMag,
    };
  }

  function getAimPreviewPoints(steps = 18) {
    const { pullX, pullY } = getAimPullVector();
    const v = puttVelocity(pullX, pullY);
    const h = getActiveHole();
    const sim = { x: state.ball.x, y: state.ball.y, vx: v.vx, vy: v.vy };
    const pts = [{ x: sim.x, y: sim.y, z: depth(sim.x, sim.y, state.masses) }];
    for (let i = 0; i < steps; i++) {
      for (let sub = 0; sub < 8; sub++) {
        step(sim, h, { masses: state.masses, friction: state.friction, dt: P.dt });
      }
      pts.push({ x: sim.x, y: sim.y, z: depth(sim.x, sim.y, state.masses) });
    }
    return pts;
  }

  function puttFromPull(pullX, pullY) {
    if (state.moving) return false;
    const v = puttVelocity(pullX, pullY);
    if (Math.hypot(v.vx, v.vy) < 0.05) return false;
    state.ball.vx = v.vx;
    state.ball.vy = v.vy;
    state.moving = true;
    state.sunk = false;
    state.strokes += 1;
    state.elapsedPuttSec = 0;
    state.trail = [{ x: state.ball.x, y: state.ball.y }];
    return true;
  }

  function puttFromAim() {
    const { pullX, pullY } = getAimPullVector();
    return puttFromPull(pullX, pullY);
  }

  function advancePhysics(dtSec) {
    if (!state.moving) return { events: [], finished: false };
    const h = getActiveHole();
    const clampedDt = Math.min(0.05, Math.max(0, dtSec));
    const substeps = Math.max(1, Math.round(clampedDt / P.dt));
    const subDt = clampedDt / substeps;
    const allEvents = [];
    for (let i = 0; i < substeps; i++) {
      const ev = step(state.ball, h, { masses: state.masses, friction: state.friction, dt: subDt });
      state.elapsedPuttSec += subDt;
      if (ev && ev.length) allEvents.push(...ev);
      if (ev && ev.some((e) => e.type === "cup")) {
        state.moving = false;
        state.sunk = true;
        if (state.predictionGuess !== null) {
          state.predictionResult = {
            guess: state.predictionGuess,
            sunk: true,
            correct: judgePrediction(state.predictionGuess, true),
          };
        }
        return { events: allEvents, finished: true, sunk: true };
      }
      if ((ev && ev.some((e) => e.type === "stop")) || state.elapsedPuttSec >= 25) {
        state.moving = false;
        state.sunk = false;
        if (state.predictionGuess !== null) {
          state.predictionResult = {
            guess: state.predictionGuess,
            sunk: false,
            correct: judgePrediction(state.predictionGuess, false),
          };
        }
        return { events: allEvents, finished: true, sunk: false };
      }
    }
    state.trail.push({ x: state.ball.x, y: state.ball.y });
    if (state.trail.length > 240) state.trail.shift();
    return { events: allEvents, finished: false, sunk: false };
  }

  function placeMass(kind, x, y) {
    const h = getActiveHole();
    if (!KINDS[kind]) return { ok: false, reason: "unknown-kind" };
    if (state.mode === "sandbox" && state.masses.length >= 12) return { ok: false, reason: "max-masses" };
    const candidateHole = { ...h, masses: state.masses };
    if (!canPlace(kind, x, y, candidateHole)) return { ok: false, reason: "invalid-spot" };
    state.masses.push({ kind, x, y });
    if (state.mode === "course") {
      const idx = state.tray.indexOf(kind);
      if (idx >= 0) state.tray.splice(idx, 1);
    }
    return { ok: true };
  }

  function setPrediction(guessBool) {
    state.predictionGuess = Boolean(guessBool);
    state.predictionResult = null;
  }

  function dismissCaveat() {
    state.caveatDismissed = true;
    state.caveatVisible = false;
  }

  function toggleCaveat() {
    state.caveatVisible = !state.caveatVisible;
  }

  function cycleViewpoint() {
    state.viewpointIndex = (state.viewpointIndex + 1) % GWG_VIEWPOINTS.length;
    return GWG_VIEWPOINTS[state.viewpointIndex];
  }

  function toggleHeight() {
    state.standing = !state.standing;
    return state.standing ? STANDING_CENTER_Y : SEATED_CENTER_Y;
  }

  function getDioramaCenterY() {
    return state.standing ? STANDING_CENTER_Y : SEATED_CENTER_Y;
  }

  function getSnapshot() {
    const h = getActiveHole();
    return {
      mode: state.mode,
      holeNumber: h.n,
      holeName: h.name,
      par: h.par,
      strokes: state.strokes,
      scoreWord: state.sunk ? scoreName(state.strokes, h.par) : "none",
      moving: state.moving,
      sunk: state.sunk,
      ball: { ...state.ball },
      ballVisualRadiusM: BALL_VISUAL_RADIUS_M,
      ballCollisionRadiusUnits: BALL_COLLISION_RADIUS_UNITS,
      massCount: state.masses.length,
      aimAngleDeg: state.aimAngleDeg,
      aimPowerPct: state.aimPowerPct,
      friction: state.friction,
      showTrail: state.showTrail,
      caveat: CAVEAT,
      embeddingCaveat: EMBEDDING_CAVEAT,
      modelLabel: MODEL_LABEL,
      cupLabel: CUP_LABEL,
      sheetAnalogyLabel: SHEET_ANALOGY_LABEL,
      caveatVisible: state.caveatVisible,
      consoleVisible: state.consoleVisible,
      standing: state.standing,
      dioramaCenterY: getDioramaCenterY(),
      viewpoint: GWG_VIEWPOINTS[state.viewpointIndex].id,
      predictionGuess: state.predictionGuess,
      predictionResult: state.predictionResult,
      selfCheck: state.selfCheck || "none",
      specificEnergy: energy(state.ball, state.masses),
    };
  }

  return {
    state,
    getActiveHole,
    loadHole,
    resetBall,
    setMode,
    stepAimAngle,
    stepAimPower,
    getAimPullVector,
    getAimPreviewPoints,
    puttFromPull,
    puttFromAim,
    advancePhysics,
    placeMass,
    setPrediction,
    dismissCaveat,
    toggleCaveat,
    cycleViewpoint,
    toggleHeight,
    getDioramaCenterY,
    getSnapshot,
  };
}
