// Module #26: Hooke's Law & Springs VR model (pure ES module, no DOM/WebGL).
// RK4 fixed-timestep dt = 1/240 s. Zero em dashes.

export const G = 9.80665;
export const RK4_DT = 1 / 240;

export const SV_MODES = Object.freeze([
  { id: "playground", label: "Hooke F=-kx" },
  { id: "equilibrium", label: "Vertical Eq" },
  { id: "shm", label: "SHM Energy" },
  { id: "elasticity", label: "Elasticity" },
  { id: "series", label: "Ser / Par" },
  { id: "damping", label: "Damping" },
]);

export const ELASTIC_MATERIALS = Object.freeze({
  A: Object.freeze({ id: "A", name: "Material A (Steel-like)", k: 800, Fp: 64, Fe: 80, Fmax: 120 }),
  B: Object.freeze({ id: "B", name: "Material B (Alloy-like)", k: 350, Fp: 35, Fe: 49, Fmax: 100 }),
  C: Object.freeze({ id: "C", name: "Material C (Polymer-like)", k: 120, Fp: 14.4, Fe: 24, Fmax: 70 }),
});

export const ELASTIC_CAPTION = "ILLUSTRATIVE MATERIAL CURVE";
export const SV_DISCLAIMER =
  "IDEAL MASSLESS SPRING MODEL (TOGGLE ELASTICITY MODE FOR YIELD / PLASTIC LIMITS)";

export const SV_VIEWPOINTS = Object.freeze([
  { id: "front", label: "Front Stand", position: [0, 0, 0], yaw: 0 },
  { id: "graph", label: "Graph Focus", position: [-0.45, 0, -0.35], yaw: -0.45 },
]);

export function staticEquilibrium(m, k, g = G) {
  return (m * g) / k;
}

export function naturalFrequency(k, m) {
  return Math.sqrt(k / m);
}

export function harmonicPeriod(m, k) {
  return 2 * Math.PI * Math.sqrt(m / k);
}

export function seriesStiffness(k1, k2) {
  return (k1 * k2) / (k1 + k2);
}

export function parallelStiffness(k1, k2) {
  return k1 + k2;
}

export function criticalDamping(m, k) {
  return 2 * Math.sqrt(m * k);
}

export function dampingRatio(c, m, k) {
  return c / criticalDamping(m, k);
}

export function dampedFrequency(k, m, c) {
  const w0 = naturalFrequency(k, m);
  const gamma = c / (2 * m);
  const disc = w0 * w0 - gamma * gamma;
  return disc > 0 ? Math.sqrt(disc) : 0;
}

export function dampingRegime(zeta) {
  if (Math.abs(zeta - 1) <= 0.02) return "CRITICALLY DAMPED";
  return zeta < 1 ? "UNDERDAMPED" : "OVERDAMPED";
}

export function drivenAmplitude(F0, fd, k, m, c) {
  const w = 2 * Math.PI * fd;
  const re = k - m * w * w;
  const im = c * w;
  return F0 / Math.hypot(re, im);
}

// Origin-locked least-squares slope fit for restoring force points { x, F } where F = -k * x
export function fitKThroughOrigin(points) {
  let num = 0;
  let den = 0;
  for (const pt of points) {
    num += -pt.x * pt.F;
    den += pt.x * pt.x;
  }
  return den > 1e-12 ? num / den : 0;
}

// Piecewise elasticity curve matching desktop parity:
// linear x = F / k for F <= Fp; tangent 0.35*k for Fp < F <= Fe; plastic tangent 0.25*k for F > Fe.
export function evaluateMaterialForce(materialId, F) {
  const mat = ELASTIC_MATERIALS[materialId] || ELASTIC_MATERIALS.A;
  const Fclamped = Math.max(0, Math.min(mat.Fmax, F));
  const xp = mat.Fp / mat.k;
  const xe = xp + (mat.Fe - mat.Fp) / (0.35 * mat.k);
  if (Fclamped <= mat.Fp) {
    return {
      material: mat,
      F: Fclamped,
      x: Fclamped / mat.k,
      permanentOffset: 0,
      region: "PROPORTIONAL (HOOKE)",
      caption: ELASTIC_CAPTION,
    };
  }
  if (Fclamped <= mat.Fe) {
    return {
      material: mat,
      F: Fclamped,
      x: xp + (Fclamped - mat.Fp) / (0.35 * mat.k),
      permanentOffset: 0,
      region: "NONLINEAR ELASTIC",
      caption: ELASTIC_CAPTION,
    };
  }
  const x = xe + (Fclamped - mat.Fe) / (0.25 * mat.k);
  const permanentOffset = Math.max(0, x - Fclamped / mat.k - (xe - mat.Fe / mat.k));
  return {
    material: mat,
    F: Fclamped,
    x,
    permanentOffset,
    region: "PERMANENT DEFORMATION",
    caption: ELASTIC_CAPTION,
  };
}

export function springEnergy(state) {
  const k = state.k;
  const m = state.m;
  const K = 0.5 * m * state.v * state.v;
  const Us = 0.5 * k * state.x * state.x;
  if (!state.vertical) {
    return { K, Us, Ug: 0, E: K + Us };
  }
  const xEq = staticEquilibrium(m, k, G);
  const Ug = -m * G * state.x;
  const Eosc = 0.5 * m * state.v * state.v + 0.5 * k * (state.x - xEq) * (state.x - xEq);
  return { K, Us, Ug, E: Eosc, Etotal: K + Us + Ug };
}

export function stepSpringRK4(state, dt = RK4_DT) {
  const { k, m, c, vertical, driveOn, F0, fd } = state;
  const gTerm = vertical ? m * G : 0;

  const accel = (x, v, t) => {
    const fDrive = driveOn ? F0 * Math.cos(2 * Math.PI * fd * t) : 0;
    return (gTerm + fDrive - c * v - k * x) / m;
  };

  const t0 = state.t;
  const x0 = state.x;
  const v0 = state.v;

  const k1x = v0;
  const k1v = accel(x0, v0, t0);

  const k2x = v0 + 0.5 * dt * k1v;
  const k2v = accel(x0 + 0.5 * dt * k1x, k2x, t0 + 0.5 * dt);

  const k3x = v0 + 0.5 * dt * k2v;
  const k3v = accel(x0 + 0.5 * dt * k2x, k3x, t0 + 0.5 * dt);

  const k4x = v0 + dt * k3v;
  const k4v = accel(x0 + dt * k3x, k4x, t0 + dt);

  state.x = x0 + (dt / 6) * (k1x + 2 * k2x + 2 * k3x + k4x);
  state.v = v0 + (dt / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
  state.t = t0 + dt;
  return state;
}

export function createSpringsVRState() {
  return {
    mode: "shm",
    k: 100,
    k1: 100,
    k2: 300,
    m: 1.5,
    c: 0.0,
    x: 0.20,
    v: 0.0,
    t: 0.0,
    vertical: false,
    driveOn: false,
    F0: 8.0,
    fd: 1.2,
    materialId: "C",
    appliedForce: 18.0,
    recordedPoints: [
      { x: 0.10, F: -10.0 },
      { x: 0.20, F: -20.0 },
      { x: 0.30, F: -30.0 },
    ],
    timeScale: 1.0,
    playing: true,
    seated: false,
    hudVisible: true,
    viewpointId: "front",
  };
}

export function getSpringsPanelButtons(state) {
  return [
    { id: "mode:playground", label: "Hooke's Law", height: 140, active: state.mode === "playground" },
    { id: "mode:equilibrium", label: "Vertical", height: 140, active: state.mode === "equilibrium" },
    { id: "mode:shm", label: "SHM", active: state.mode === "shm" },
    { id: "mode:elasticity", label: "Limits", active: state.mode === "elasticity" },
    { id: "mode:series", label: "Series / Parallel", height: 140, active: state.mode === "series" },
    { id: "mode:damping", label: "Damping", active: state.mode === "damping" },
    { id: "orient", label: state.vertical ? "Vertical on" : "Horizontal", height: 140, colSpan: 2, active: state.vertical },
    { id: "play", label: state.playing ? "Pause" : "Play", active: state.playing },
    { id: "reset", label: "Reset", active: false },
    { id: "k+", label: "k +50", active: false },
    { id: "m+", label: "m +0.5", active: false },
    { id: "cCrit", label: state.mode === "elasticity" ? "Material " + state.materialId : "Critical damping", height: 140, active: state.c > 0 },
    { id: "slow", label: state.timeScale < 1 ? "0.25x" : "1.0x", active: state.timeScale < 1 },
    { id: "view", label: state.viewpointId === "front" ? "Graph" : "Stand", active: state.viewpointId !== "front" },
    { id: "recenter", label: state.seated ? "Standing" : "Seated", height: 140, active: state.seated },
    { id: "exit", label: "Exit VR", active: false },
  ];
}
