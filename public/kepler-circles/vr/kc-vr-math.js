// Pure Kepler VR math, Kepler's 2nd Law equal-area wedge solver (M = E - e sin E),
// circular-motion vector rules (STRICTLY ZERO outward force arrows), and Galilean moons 3rd Law table.

import {
  emptyFocus,
  ellipseCenter,
  bodyOrbit,
  galilean,
  resolvePreset,
} from "../kc-model.js";
import { OKABE_ITO } from "../../shared/vr-kit/palette.js";

const TWO_PI = Math.PI * 2;

export const KEPLER_DIORAMA = Object.freeze({
  seatedCenter: Object.freeze([0, 0.95, -1.05]),
  standingCenter: Object.freeze([0, 1.25, -1.05]),
  maxBubbleRadiusM: 1.4,
  circleRadiusM: 0.30,
  allToScaleMetersPerAU: 0.0165,
  planetsCloseupMetersPerAU: 0.20,
  jupiterRadiusM: 0.06,
  metersPerRj: 0.0152,
  fadeBlinkMs: 150,
  snapVignetteMs: 120,
  snapTurnDeg: 30,
  smoothFlyThrough: false,
  maxDrawCallsPerEye: 60,
});

export const KEPLER_VIEWPOINTS = Object.freeze([
  Object.freeze({
    id: "oblique-tabletop",
    label: "Oblique Tabletop",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: 0.22,
  }),
  Object.freeze({
    id: "top-down",
    label: "Top-Down",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: 0,
  }),
  Object.freeze({
    id: "edge-on",
    label: "Edge-On (75 deg)",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: (75 * Math.PI) / 180,
  }),
]);

export const KEPLER_DISCLAIMERS = Object.freeze({
  enlarged: "Bodies enlarged, not to scale; orbits to scale.",
  planarHalley: "Planar view: Halley's 162.2 degree tilt is not shown.",
  emptyFocus: "There is nothing at the second focus.",
  halleyClipped: "comet orbit continues beyond view",
  equalAreas: "Equal times sweep equal areas.",
  noOutwardForce: "Only inward central gravity acts on the orbiting body; no outward force exists.",
});

export const KEPLER_COLORS = Object.freeze({
  sunCore: "#FFF3D6",
  emptyFocusRing: "#E6B84C",
  centerCross: "#CBD5E1",
  velocityArrow: OKABE_ITO.skyBlue,
  inwardForceArrow: OKABE_ITO.orange,
  wedgeA: OKABE_ITO.skyBlue,
  wedgeB: "#E6B84C",
  wedgeOpacity: 0.28,
  gridSlate: "#2B6CB0",
  spaceBg: "#060A14",
});

/**
 * Solve Kepler's equation M = E - e * sin(E) for eccentric anomaly E (radians)
 * using Newton-Raphson iteration. Supports 0 <= e < 1 (including Halley e = 0.967).
 */
export function solveKeplerEquation(M, e, tol = 1e-11, maxIter = 60) {
  if (!Number.isFinite(M) || !Number.isFinite(e)) {
    throw new Error("solveKeplerEquation requires finite M and e");
  }
  if (e < 0 || e >= 1) {
    throw new Error("solveKeplerEquation requires elliptical eccentricity 0 <= e < 1");
  }
  if (e === 0) return M;

  const revs = Math.floor(M / TWO_PI);
  let mNorm = M - revs * TWO_PI;
  if (mNorm < 0) mNorm += TWO_PI;

  // Robust initial guess for both low and high eccentricities (up to e = 0.99).
  let E = e < 0.8 ? mNorm + e * Math.sin(mNorm) : (mNorm < Math.PI ? Math.PI : Math.PI);
  if (e >= 0.8) {
    E = mNorm <= Math.PI
      ? Math.min(Math.PI, mNorm + 0.85 * e)
      : Math.max(Math.PI, mNorm - 0.85 * e);
  }

  for (let i = 0; i < maxIter; i++) {
    const f = E - e * Math.sin(E) - mNorm;
    if (Math.abs(f) < tol) break;
    const fp = 1 - e * Math.cos(E);
    const step = f / fp;
    E -= step;
    if (Math.abs(step) < tol) break;
  }

  return E + revs * TWO_PI;
}

/** Convert eccentric anomaly E to true anomaly theta via exact half-angle relation. */
export function eccentricToTrueAnomaly(E, e) {
  const halfE = E / 2;
  return 2 * Math.atan2(
    Math.sqrt(1 + e) * Math.sin(halfE),
    Math.sqrt(1 - e) * Math.cos(halfE)
  );
}

/**
 * Position on an ellipse at mean anomaly M, with the occupied focus (Sun) at (0, 0)
 * and perihelion along +X.
 */
export function orbitalPositionAtMeanAnomaly(a, e, M) {
  const E = solveKeplerEquation(M, e);
  const theta = eccentricToTrueAnomaly(E, e);
  const r = a * (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e);
  const y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  return { x, y, z: 0, r, E, theta, M };
}

/** Shoelace polygon area for 2D vertices [{x, y}, ...]. */
export function polygonArea2D(points) {
  let sum = 0;
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    const q = points[(i + 1) % n];
    sum += p.x * q.y - q.x * p.y;
  }
  return Math.abs(sum) * 0.5;
}

/**
 * Compute Kepler's 2nd Law equal-area wedges around the occupied focus (0, 0)
 * over equal mean-anomaly intervals dM = 2*pi / numWedges.
 * Alternating Okabe-Ito skyBlue and Brass Gold colors (opacity 0.28).
 */
export function computeEqualAreaWedges(a, e, numWedges = 12, samplesPerWedge = 32) {
  const b = a * Math.sqrt(1 - e * e);
  const analyticArea = (Math.PI * a * b) / numWedges;
  const dM = TWO_PI / numWedges;
  const wedges = [];

  for (let i = 0; i < numWedges; i++) {
    const mStart = i * dM;
    const mEnd = (i + 1) * dM;
    const arcPoints = [];
    for (let s = 0; s <= samplesPerWedge; s++) {
      const m = mStart + (dM * s) / samplesPerWedge;
      const pos = orbitalPositionAtMeanAnomaly(a, e, m);
      arcPoints.push({ x: pos.x, y: pos.y, z: 0 });
    }
    const polygon = [{ x: 0, y: 0, z: 0 }, ...arcPoints];
    const numericArea = polygonArea2D(polygon);
    const relativeError = analyticArea > 0 ? Math.abs(numericArea - analyticArea) / analyticArea : 0;

    wedges.push({
      index: i,
      mStart,
      mEnd,
      dM,
      focus: { x: 0, y: 0, z: 0 },
      arcPoints,
      polygon,
      analyticArea,
      numericArea,
      relativeError,
      color: i % 2 === 0 ? KEPLER_COLORS.wedgeA : KEPLER_COLORS.wedgeB,
      opacity: KEPLER_COLORS.wedgeOpacity,
    });
  }

  return wedges;
}

/**
 * Uniform circular motion vectors at angleRad on a circle of radius r.
 * HARD SCIENCE RULE: NEVER creates an outward (centrifugal) force arrow.
 * Only tangent velocity v and inward central force F_inward exist.
 */
export function computeCircularMotionVectors(radius, angleRad, speed = 1) {
  const cos = Math.cos(angleRad);
  const sin = Math.sin(angleRad);
  const position = { x: radius * cos, y: radius * sin, z: 0 };
  const tangentDir = { x: -sin, y: cos, z: 0 };
  const inwardDir = { x: -cos, y: -sin, z: 0 };
  const velocity = { x: tangentDir.x * speed, y: tangentDir.y * speed, z: 0 };
  const accelMag = radius > 0 ? (speed * speed) / radius : 0;
  const inwardForce = { x: inwardDir.x * accelMag, y: inwardDir.y * accelMag, z: 0 };

  const arrows = Object.freeze([
    Object.freeze({
      id: "velocity",
      label: "v (tangent)",
      direction: tangentDir,
      color: KEPLER_COLORS.velocityArrow,
      isOutward: false,
    }),
    Object.freeze({
      id: "inward-force",
      label: "F (inward)",
      direction: inwardDir,
      color: KEPLER_COLORS.inwardForceArrow,
      isOutward: false,
    }),
  ]);

  return {
    position,
    tangentDir,
    inwardDir,
    velocity,
    inwardForce,
    arrows,
    hasOutwardForce: false,
    outwardForce: null,
  };
}

/** Straight-line inertial path along the tangent after cutting the inward pull. */
export function computeReleasedTrajectory(radius, cutAngleRad, speed, dtAfterCut) {
  const vecs = computeCircularMotionVectors(radius, cutAngleRad, speed);
  return {
    x: vecs.position.x + vecs.velocity.x * dtAfterCut,
    y: vecs.position.y + vecs.velocity.y * dtAfterCut,
    z: 0,
    velocity: vecs.velocity,
    inwardForce: { x: 0, y: 0, z: 0 },
    hasOutwardForce: false,
  };
}

/** Kepler's 3rd Law table for the four Galilean moons (T in days, a in R_J). */
export function computeGalileanThirdLaw(kepler) {
  return galilean(kepler).map((m) => {
    const periodDays = m.period_s / 86400;
    const ratio = (periodDays * periodDays) / (m.a * m.a * m.a);
    return {
      name: m.name,
      aRj: m.a,
      e: m.e,
      periodDays,
      t2OverA3: ratio,
    };
  });
}

/** Stateful Kepler and Circles VR controller (pure JS, runnable in Node or browser). */
export function createKeplerVRState(kepler, lessons, presetId = "l2-s5") {
  const resolved = resolvePreset(lessons, presetId);
  const id = resolved ? resolved.id : "l2-s5";
  const initialMode = id === "l3-s6" ? "ellipses" : id === "jupiter-moons" ? "moons" : "circles";

  const bodies = {
    Earth: bodyOrbit(kepler, "Earth"),
    Mars: bodyOrbit(kepler, "Mars"),
    Halley: bodyOrbit(kepler, "Halley"),
  };
  const moonsTable = computeGalileanThirdLaw(kepler);

  const state = {
    presetId: id,
    mode: initialMode,
    seated: true,
    viewpointId: "oblique-tabletop",
    paused: false,
    // Circles mode state
    circleAngleRad: 0,
    circleSpeed: 0.45,
    pullCut: false,
    cutAngleRad: 0,
    dtAfterCut: 0,
    // Ellipses mode state
    highlightedBody: "Earth",
    scalePreset: "planets-closeup", // "planets-closeup" | "all-to-scale"
    customEccentricity: null,
    customSemiMajorAU: null,
    showEqualAreaWedges: true,
    meanAnomalyRad: 0,
    // Moons mode state
    showThirdLawTable: true,
    selfCheck: null,
  };

  function setMode(mode) {
    if (mode === "circles" || mode === "ellipses" || mode === "moons") {
      state.mode = mode;
    }
    return state.mode;
  }

  function cutPull() {
    if (state.pullCut) return false;
    state.pullCut = true;
    state.cutAngleRad = state.circleAngleRad;
    state.dtAfterCut = 0;
    return true;
  }

  function resetCircle() {
    state.pullCut = false;
    state.dtAfterCut = 0;
    return true;
  }

  function selectBody(name) {
    if (bodies[name]) {
      state.highlightedBody = name;
      state.customEccentricity = null;
      state.customSemiMajorAU = null;
    }
    return state.highlightedBody;
  }

  function getActiveEllipse() {
    const base = bodies[state.highlightedBody] || bodies.Earth;
    const a = state.customSemiMajorAU !== null ? state.customSemiMajorAU : base.a;
    const e = state.customEccentricity !== null ? state.customEccentricity : base.e;
    return {
      name: base.name,
      a,
      e,
      perihelion: a * (1 - e),
      aphelion: a * (1 + e),
      emptyFocus: emptyFocus(a, e),
      center: ellipseCenter(a, e),
    };
  }

  function stepEccentricity(delta) {
    const cur = getActiveEllipse().e;
    state.customEccentricity = Math.max(0, Math.min(0.95, Number((cur + delta).toFixed(3))));
    return state.customEccentricity;
  }

  function toggleScalePreset() {
    state.scalePreset = state.scalePreset === "planets-closeup" ? "all-to-scale" : "planets-closeup";
    return state.scalePreset;
  }

  function toggleWedges() {
    state.showEqualAreaWedges = !state.showEqualAreaWedges;
    return state.showEqualAreaWedges;
  }

  function toggleSeated() {
    state.seated = !state.seated;
    return state.seated;
  }

  function getDioramaCenter() {
    return state.seated ? KEPLER_DIORAMA.seatedCenter : KEPLER_DIORAMA.standingCenter;
  }

  function cycleViewpoint() {
    const idx = KEPLER_VIEWPOINTS.findIndex((v) => v.id === state.viewpointId);
    const next = KEPLER_VIEWPOINTS[(idx + 1) % KEPLER_VIEWPOINTS.length];
    state.viewpointId = next.id;
    return next;
  }

  function setSelfCheck(choice) {
    if (choice === "got-it" || choice === "getting-there" || choice === "got-stuck") {
      state.selfCheck = choice;
    }
    return state.selfCheck;
  }

  function getCircleVectors() {
    return computeCircularMotionVectors(
      KEPLER_DIORAMA.circleRadiusM,
      state.circleAngleRad,
      state.circleSpeed
    );
  }

  function snapshot() {
    return {
      ...state,
      dioramaCenter: getDioramaCenter(),
      activeEllipse: getActiveEllipse(),
      circleVectors: getCircleVectors(),
      moonsTable,
      disclaimers: KEPLER_DISCLAIMERS,
      hasOutwardForceArrow: false,
    };
  }

  return {
    bodies,
    moonsTable,
    state,
    setMode,
    cutPull,
    resetCircle,
    selectBody,
    getActiveEllipse,
    stepEccentricity,
    toggleScalePreset,
    toggleWedges,
    toggleSeated,
    getDioramaCenter,
    cycleViewpoint,
    setSelfCheck,
    getCircleVectors,
    snapshot,
  };
}
