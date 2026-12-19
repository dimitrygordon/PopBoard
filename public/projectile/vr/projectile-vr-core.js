// Pure logic, state, isotropic scaling, and telemetry formatting for #12 Projectile Motion VR.
// Imports projectile-physics.js read-only so VR numbers match desktop 1-to-1.
// Horizontal wind is intentionally left OUT for Wave 2 per Tesla science review Q9.

import {
  G_STANDARD,
  RHO_SEA_LEVEL,
  CD_SPHERE,
  WORLDS,
  WORLD_IDS,
  BALLS,
  BALL_IDS,
  MODES,
  BULLSEYE_R,
  CART_HALF,
  parseQuery,
  components,
  ideal,
  idealAt,
  levelRange,
  idealPath,
  dragK,
  terminalSpeed,
  simulate,
  sampleAt,
  bestAngle,
  scoreBullseye,
  scoreCart,
  newTarget,
} from "../projectile-physics.js";

export const BASE_DIORAMA_SCALE = 0.016; // 1 m = 1.6 cm
export const TALL_DIORAMA_SCALE = 0.008; // 1 m = 0.8 cm when h > 40 m (uniform isotropic!)
export const MAX_DIORAMA_WIDTH_M = 1.15;
export const MAX_DIORAMA_HEIGHT_M = 0.85;
export const MAX_STORED_PATHS = 10;
export const PROJECTILE_SCALE_NOTE = "Art is not to scale.";

export const SITES = Object.freeze({
  ground: Object.freeze({ id: "ground", label: "Ground", defaultH: 0 }),
  cliff: Object.freeze({ id: "cliff", label: "Cliff", defaultH: 20 }),
  tower: Object.freeze({ id: "tower", label: "Tower", defaultH: 60 }),
});

export const PROJECTILE_VIEWPOINTS = Object.freeze([
  Object.freeze({ id: "side", label: "Side view", position: [0, 0, 0.25], yawDeg: 0 }),
  Object.freeze({ id: "launch", label: "Launch close-up", position: [-0.35, 0.05, 0.05], yawDeg: 10 }),
  Object.freeze({ id: "overview", label: "Three-quarter overview", position: [0.35, 0.35, 0.35], yawDeg: -20 }),
]);

export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

export function fmtVal(x, digits = 3) {
  if (!Number.isFinite(x)) return "n/a";
  if (Math.abs(x) < 1e-9) return "0";
  return Number(x.toPrecision(digits)).toString();
}

/**
 * Format isotropic diorama scale in cm per meter (e.g. "1 m = 1.6 cm", "1 m = 0.8 cm").
 */
export function formatScaleLabel(scaleMPerM) {
  const cm = scaleMPerM * 100;
  const rounded = cm >= 0.5 ? Number(cm.toFixed(1)) : Number(cm.toFixed(2));
  return "1 m = " + rounded + " cm";
}

/**
 * Mandatory Tesla Correction 2: Uniform isotropic scaling (scaleX === scaleY ALWAYS).
 * Never compresses vertical height independently of horizontal range so launch angles
 * and parabolic curvature remain geometrically true in stereo VR.
 */
export function computeDioramaScale({
  h = 0,
  maxHeight = 0,
  range = 0,
  baseScale = BASE_DIORAMA_SCALE,
  maxWidthM = MAX_DIORAMA_WIDTH_M,
  maxHeightM = MAX_DIORAMA_HEIGHT_M,
} = {}) {
  let scale = h > 40 ? Math.min(baseScale, TALL_DIORAMA_SCALE) : baseScale;
  const peakY = Math.max(h, maxHeight, 1);
  const spanX = Math.max(range, 1);

  if (peakY * scale > maxHeightM) {
    scale = Math.min(scale, maxHeightM / peakY);
  }
  if (spanX * scale > maxWidthM) {
    scale = Math.min(scale, maxWidthM / spanX);
  }

  return {
    scale,
    scaleX: scale,
    scaleY: scale,
    isotropic: true,
    compressed: scale < baseScale,
    scaleLabel: formatScaleLabel(scale),
  };
}

/**
 * Analytical optimal launch angle from height h (no air), verified by Tesla Q11:
 * sin^2(theta_opt) = v0^2 / (2 * (v0^2 + g * h)).
 */
export function optimalAngleDeg(v0, h = 0, g = G_STANDARD) {
  const v2 = v0 * v0;
  const sin2 = v2 / (2 * (v2 + g * Math.max(0, h)));
  return (Math.asin(Math.sqrt(Math.max(0, Math.min(1, sin2)))) * 180) / Math.PI;
}

export function createProjectileVRState(search = "", { calm = false } = {}) {
  const parsed = parseQuery(search) || {};
  const mode = MODES.includes(parsed.mode) ? parsed.mode : "launch";
  const worldId = WORLDS[parsed.world] ? parsed.world : "earth";
  const ballId = BALLS[parsed.ball] ? parsed.ball : "cannonball";
  const isSandbox = mode === "sandbox";

  const state = {
    mode,
    worldId,
    ballId,
    site: isSandbox ? "cliff" : "cliff",
    angle: isSandbox ? 40 : 45,
    speed: isSandbox ? 25 : 20,
    h: isSandbox ? 15 : 20,
    gCustom: WORLDS[worldId].g,
    dragOn: mode === "drag",
    showNoAir: mode === "drag",
    showComponents: mode === "components",
    showStrobe: mode === "components",
    keepOldPaths: false,
    targetKind: "bullseye",
    target: newTarget(0.5, "bullseye"),
    targetScore: 0,
    targetTries: 0,
    paused: Boolean(calm),
    standing: false,
    selfCheck: null,
    playbackT: 0,
    activePath: null,
    noAirPath: null,
    storedPaths: [],
  };

  fireShot(state, { recordTry: false });
  return state;
}

export function getActiveGravity(state) {
  if (state.mode === "sandbox") return state.gCustom;
  return (WORLDS[state.worldId] || WORLDS.earth).g;
}

export function getShotParams(state) {
  const ball = BALLS[state.ballId] || BALLS.cannonball;
  const g = getActiveGravity(state);
  const h = state.site === "ground" ? 0 : state.h;
  const useDrag = state.dragOn && state.worldId === "earth";
  return {
    v: state.speed,
    angle: state.angle,
    h,
    g,
    drag: useDrag,
    rho: RHO_SEA_LEVEL,
    cd: CD_SPHERE,
    m: ball.m,
    d: ball.d,
  };
}

export function fireShot(state, { recordTry = true } = {}) {
  const p = getShotParams(state);
  const sim = simulate(p);
  const noAir = ideal(p);
  const noAirPts = idealPath(p, 96);

  state.activePath = sim;
  state.noAirPath = { ...noAir, pts: noAirPts };
  state.playbackT = 0;

  if (state.keepOldPaths) {
    state.storedPaths.push(sim);
    if (state.storedPaths.length > MAX_STORED_PATHS) {
      state.storedPaths.shift();
    }
  } else {
    state.storedPaths = [sim];
  }

  if (recordTry && state.mode === "target" && state.target) {
    state.targetTries += 1;
    if (state.targetKind === "cart") {
      const res = scoreCart(sim.range, state.target.x);
      if (res.caught) state.targetScore += 10;
    } else {
      const res = scoreBullseye(sim.pts, state.target.x, state.target.y || 1.5);
      state.targetScore += res.points || 0;
    }
  }

  return sim;
}

export function setLaunchSite(state, siteId) {
  if (!SITES[siteId]) return state;
  state.site = siteId;
  state.h = SITES[siteId].defaultH;
  fireShot(state, { recordTry: false });
  return state;
}

export function setAngleDeg(state, angleDeg) {
  state.angle = Math.max(5, Math.min(85, Math.round(angleDeg)));
  fireShot(state, { recordTry: false });
  return state;
}

export function setHeightM(state, hMeters) {
  state.h = Math.max(0, Math.min(100, Number(hMeters) || 0));
  if (state.h === 0) state.site = "ground";
  else if (state.site === "ground") state.site = "cliff";
  fireShot(state, { recordTry: false });
  return state;
}

export function stepProjectileVR(state, dtSec) {
  if (state.paused || dtSec <= 0 || !state.activePath) return;
  const maxT = Math.max(0.1, state.activePath.tFlight || 1);
  state.playbackT = (state.playbackT + Math.min(dtSec, 0.05)) % (maxT + 0.5);
}

export function getProjectileTelemetry(state) {
  const p = getShotParams(state);
  const id = ideal(p);
  const sim = state.activePath || simulate(p);
  const best = bestAngle(p);
  const optDeg = optimalAngleDeg(p.v, p.h, p.g);
  const scaleInfo = computeDioramaScale({
    h: p.h,
    maxHeight: Math.max(sim.maxHeight, id.maxHeight),
    range: Math.max(sim.range, id.range),
  });
  const world = WORLDS[state.worldId] || WORLDS.earth;
  const ball = BALLS[state.ballId] || BALLS.cannonball;

  return {
    mode: state.mode,
    title: "Projectile Motion (" + world.name + ", g=" + p.g + " m/s^2)",
    scaleInfo,
    disclaimer: PROJECTILE_SCALE_NOTE,
    hasWindControl: false,
    ideal: id,
    simulated: sim,
    bestAngleDeg: best.angle,
    optimalAngleNoAirDeg: optDeg,
    readouts: [
      { id: "vel", label: "vx / vy", value: fmtVal(id.vx, 3) + " / " + fmtVal(id.vy, 3) + " m/s (" + p.angle + " deg)" },
      { id: "rng", label: "Range / Max h", value: fmtVal(sim.range, 3) + " m / " + fmtVal(sim.maxHeight, 3) + " m" },
      { id: "time", label: "Flight / Best ang", value: fmtVal(sim.tFlight, 3) + " s, best " + best.angle + " deg" },
      { id: "scale", label: "Diorama scale", value: scaleInfo.scaleLabel + " (isotropic)" },
      { id: "ball", label: "Ball / World", value: ball.name + " on " + world.name + " | " + PROJECTILE_SCALE_NOTE },
    ],
  };
}

export {
  G_STANDARD,
  RHO_SEA_LEVEL,
  CD_SPHERE,
  WORLDS,
  WORLD_IDS,
  BALLS,
  BALL_IDS,
  MODES,
  components,
  ideal,
  idealAt,
  levelRange,
  idealPath,
  dragK,
  terminalSpeed,
  simulate,
  sampleAt,
  bestAngle,
  scoreBullseye,
  scoreCart,
  newTarget,
};
