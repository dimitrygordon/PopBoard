// Pure testable physics and layout model for Module #17a: Single Pendulum VR.
// Exact nonlinear ODE with RK4 (dt = 1/240 s) and AGM elliptic-integral period.
// Zero DOM or Three.js dependencies. Zero em dashes.

export const G_EARTH = 9.80665;

export const GRAVITY_PRESETS = Object.freeze([
  { id: "moon", label: "Moon", g: 1.62 },
  { id: "mars", label: "Mars", g: 3.72 },
  { id: "earth", label: "Earth", g: G_EARTH },
  { id: "jupiter", label: "Jupiter", g: 24.79 },
]);

export const PENDULUM_DEFAULTS = Object.freeze({
  L: 0.60,
  m: 1.0,
  g: G_EARTH,
  theta0Deg: 60,
  dampingEnabled: false,
  dampingCoeff: 0.15,
  dt: 1 / 240,
  maxSubstepsPerFrame: 4,
});

export const PV_BUDGET = Object.freeze({
  maxDrawCalls: 80,
  maxTriangles: 50000,
  minFontPx: 56,
  minButtonPx: 112,
  snapTurnDeg: 30,
});

export const PV_VIEWPOINTS = Object.freeze([
  { id: "front", label: "Front Lab Bench", position: [0, 0, 0], yawDeg: 0 },
  { id: "phase", label: "Phase-Space Side", position: [0.95, 0.05, -0.35], yawDeg: 45 },
]);

export const PV_DISCLAIMERS = Object.freeze({
  idealRig: "IDEAL RIG MODEL: Massless rigid rods, point masses, frictionless pivot (toggle Air Damping for loss).",
  tabletopScale: "TABLETOP SCALE: Visual rod length scaled to fit 0.55 m VR reach while physics uses exact L in meters.",
  dampingNote: "Air Damping uses linear damping (-b*omega); real air drag also has a quadratic (-c*v|v|) term at higher bob speeds.",
});

export function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad) {
  return (rad * 180) / Math.PI;
}

export function smallAnglePeriod(L, g = G_EARTH) {
  return 2 * Math.PI * Math.sqrt(L / g);
}

/** Arithmetic-Geometric Mean AGM(a, b) to machine precision in <= 6 iterations. */
export function agm(a, b) {
  let x = a;
  let y = b;
  for (let i = 0; i < 8; i++) {
    const nextX = 0.5 * (x + y);
    const nextY = Math.sqrt(x * y);
    x = nextX;
    y = nextY;
    if (Math.abs(x - y) < 1e-15) break;
  }
  return x;
}

/** Exact nonlinear pendulum period T(theta0) = T0 / AGM(1, cos(theta0 / 2)). */
export function exactPeriod(L, g, theta0Rad) {
  const t0 = smallAnglePeriod(L, g);
  const absTheta = Math.min(Math.abs(theta0Rad), Math.PI - 1e-6);
  if (absTheta < 1e-9) return t0;
  return t0 / agm(1, Math.cos(absTheta * 0.5));
}

export function smallAngleErrorPercent(theta0Rad) {
  const absTheta = Math.min(Math.abs(theta0Rad), Math.PI - 1e-6);
  if (absTheta < 1e-9) return 0;
  const ratio = 1 / agm(1, Math.cos(absTheta * 0.5));
  return (ratio - 1) * 100;
}

export function shmGhostAngle(theta0Rad, L, g, t) {
  return theta0Rad * Math.cos(Math.sqrt(g / L) * t);
}

export function visualRodLength(L) {
  return L <= 0.60 ? L : L * 0.55;
}

export function singlePendulumEnergy(theta, omega, L, m, g) {
  const K = 0.5 * m * L * L * omega * omega;
  const U = m * g * L * (1 - Math.cos(theta));
  return { K, U, E: K + U };
}

export function singlePendulumTension(theta, omega, L, m, g) {
  return m * g * Math.cos(theta) + m * L * omega * omega;
}

export function singlePendulumDerivs(theta, omega, L, g, b) {
  return {
    dTheta: omega,
    dOmega: -(g / L) * Math.sin(theta) - b * omega,
  };
}

export function stepSinglePendulumRK4(state, dt = PENDULUM_DEFAULTS.dt) {
  const { L, g } = state;
  const b = state.dampingEnabled ? state.dampingCoeff : 0;
  const th = state.theta;
  const om = state.omega;

  const k1 = singlePendulumDerivs(th, om, L, g, b);
  const k2 = singlePendulumDerivs(th + 0.5 * dt * k1.dTheta, om + 0.5 * dt * k1.dOmega, L, g, b);
  const k3 = singlePendulumDerivs(th + 0.5 * dt * k2.dTheta, om + 0.5 * dt * k2.dOmega, L, g, b);
  const k4 = singlePendulumDerivs(th + dt * k3.dTheta, om + dt * k3.dOmega, L, g, b);

  state.theta = th + (dt / 6) * (k1.dTheta + 2 * k2.dTheta + 2 * k3.dTheta + k4.dTheta);
  state.omega = om + (dt / 6) * (k1.dOmega + 2 * k2.dOmega + 2 * k3.dOmega + k4.dOmega);
  state.t += dt;
  return state;
}

export function createPendulumVRState(overrides = {}) {
  const L = overrides.L ?? PENDULUM_DEFAULTS.L;
  const m = overrides.m ?? PENDULUM_DEFAULTS.m;
  const g = overrides.g ?? PENDULUM_DEFAULTS.g;
  const theta0Deg = overrides.theta0Deg ?? PENDULUM_DEFAULTS.theta0Deg;
  const theta0 = degToRad(theta0Deg);
  const energy0 = singlePendulumEnergy(theta0, 0, L, m, g).E;
  return {
    L,
    m,
    g,
    planetId: overrides.planetId ?? "earth",
    theta0,
    theta: theta0,
    omega: 0,
    t: 0,
    E0: energy0,
    playing: true,
    timeScale: 1.0,
    showGhost: true,
    showVectors: true,
    dampingEnabled: overrides.dampingEnabled ?? false,
    dampingCoeff: PENDULUM_DEFAULTS.dampingCoeff,
    showEquations: false,
    viewpointIndex: 0,
    seated: false,
    hudVisible: true,
  };
}

export function resetPendulumState(state, theta0Deg = null) {
  if (theta0Deg !== null) {
    state.theta0 = degToRad(theta0Deg);
  }
  state.theta = state.theta0;
  state.omega = 0;
  state.t = 0;
  state.E0 = singlePendulumEnergy(state.theta0, 0, state.L, state.m, state.g).E;
  return state;
}

function planetLabel(id) {
  const p = GRAVITY_PRESETS.find((g) => g.id === id);
  return p ? p.label : String(id);
}

export function getPendulumPanelButtons(state) {
  return [
    { id: "play-pause", label: state.playing ? "Pause" : "Play", active: state.playing },
    { id: "reset", label: "Reset", active: false },
    { id: "speed", label: "Speed " + state.timeScale + "x", active: state.timeScale !== 1.0 },
    { id: "preset-15", label: "15 deg", active: Math.abs(radToDeg(state.theta0) - 15) < 1 },
    { id: "preset-30", label: "30 deg", active: Math.abs(radToDeg(state.theta0) - 30) < 1 },
    { id: "preset-60", label: "60 deg", active: Math.abs(radToDeg(state.theta0) - 60) < 1 },
    { id: "preset-90", label: "90 deg", active: Math.abs(radToDeg(state.theta0) - 90) < 1 },
    { id: "toggle-ghost", label: state.showGhost ? "Ghost: ON" : "Ghost: OFF", active: state.showGhost },
    { id: "toggle-vectors", label: state.showVectors ? "Vectors: ON" : "Vectors: OFF", height: 140, active: state.showVectors },
    { id: "toggle-damping", label: state.dampingEnabled ? "Damp ON" : "Damp OFF", active: state.dampingEnabled },
    { id: "cycle-length", label: "L: " + state.L.toFixed(2) + " m", active: false },
    { id: "cycle-mass", label: "m: " + state.m.toFixed(1) + " kg", active: false },
    { id: "cycle-planet", label: planetLabel(state.planetId), active: false },
    { id: "toggle-eq", label: state.showEquations ? "Eq: OPEN" : "Equations", active: state.showEquations },
    { id: "cycle-view", label: "View", active: false },
    { id: "recenter", label: state.seated ? "Seated" : "Standing", active: false },
    { id: "exit", label: "Exit VR", active: false },
  ];
}
