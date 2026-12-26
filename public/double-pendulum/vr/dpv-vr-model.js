// Pure testable physics and layout model for Module #17b: Double Pendulum VR.
// Exact coupled Lagrangian ODEs with RK4 (dt = 1/480 s) and Butterfly Twin presets.
// Zero DOM or Three.js dependencies. Zero em dashes.

export const G_EARTH = 9.80665;

export const DPV_DEFAULTS = Object.freeze({
  m1: 1.0,
  m2: 1.0,
  L1: 0.50,
  L2: 0.50,
  g: G_EARTH,
  dampingCoeff: 0.15,
  dt: 1 / 480,
  visualScale: 0.55,
  trailLength: 240,
});

export const DPV_BUDGET = Object.freeze({
  maxDrawCalls: 80,
  maxTriangles: 50000,
  minFontPx: 56,
  minButtonPx: 112,
  snapTurnDeg: 30,
});

export const DPV_VIEWPOINTS = Object.freeze([
  { id: "front", label: "Front Lab Bench", position: [0, 0, 0], yawDeg: 0 },
  { id: "phase", label: "Phase-Space Side", position: [0.95, 0.05, -0.35], yawDeg: 45 },
]);

export const DPV_DISCLAIMERS = Object.freeze({
  idealRig: "IDEAL RIG MODEL: Massless rigid rods, point masses, frictionless pivot (toggle Air Damping for loss).",
  tabletopScale: "TABLETOP SCALE: Visual rod length scaled 0.55x to fit VR reach while physics uses exact L in meters.",
  dampingNote: "Air Damping uses linear damping (-b*omega); real air drag also has a quadratic (-c*v|v|) term at higher bob speeds.",
});

export const DPV_PRESETS = Object.freeze({
  smallStable: {
    id: "smallStable",
    label: "Small 15d",
    theta1Deg: 15,
    theta2Deg: 15,
    deltaRad: 0.01,
    twinEnabled: true,
  },
  chaotic120: {
    id: "chaotic120",
    label: "Chaos 120",
    theta1Deg: 120,
    theta2Deg: 120,
    deltaRad: 0.01,
    twinEnabled: false,
  },
  butterfly001: {
    id: "butterfly001",
    label: "Butterfly +0.01 rad",
    theta1Deg: 120,
    theta2Deg: 120,
    deltaRad: 0.01,
    twinEnabled: true,
  },
  butterfly01deg: {
    id: "butterfly01deg",
    label: "Butterfly +0.1 deg",
    theta1Deg: 120,
    theta2Deg: 120,
    deltaRad: (0.1 * Math.PI) / 180,
    twinEnabled: true,
  },
});

export function degToRad(deg) {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad) {
  return (rad * 180) / Math.PI;
}

export function doublePendulumEnergy(rig, params) {
  const { m1, m2, L1, L2, g } = params;
  const { theta1, omega1, theta2, omega2 } = rig;
  const T =
    0.5 * (m1 + m2) * L1 * L1 * omega1 * omega1 +
    0.5 * m2 * L2 * L2 * omega2 * omega2 +
    m2 * L1 * L2 * omega1 * omega2 * Math.cos(theta1 - theta2);
  const V =
    (m1 + m2) * g * L1 * (1 - Math.cos(theta1)) +
    m2 * g * L2 * (1 - Math.cos(theta2));
  return { T, V, E: T + V };
}

export function doublePendulumDerivs(theta1, omega1, theta2, omega2, params) {
  const { m1, m2, L1, L2, g } = params;
  const b = params.dampingEnabled ? params.dampingCoeff : 0;
  const delta = theta1 - theta2;
  const sinD = Math.sin(delta);
  const cosD = Math.cos(delta);
  const denom = 2 * m1 + m2 - m2 * Math.cos(2 * delta);

  const dOmega1 =
    (-g * (2 * m1 + m2) * Math.sin(theta1) -
      m2 * g * Math.sin(theta1 - 2 * theta2) -
      2 * sinD * m2 * (omega2 * omega2 * L2 + omega1 * omega1 * L1 * cosD)) /
      (L1 * denom) -
    b * omega1;

  const dOmega2 =
    (2 *
      sinD *
      (omega1 * omega1 * L1 * (m1 + m2) +
        g * (m1 + m2) * Math.cos(theta1) +
        omega2 * omega2 * L2 * m2 * cosD)) /
      (L2 * denom) -
    b * omega2;

  return {
    dTheta1: omega1,
    dOmega1,
    dTheta2: omega2,
    dOmega2,
  };
}

export function stepRigRK4(rig, params, dt = DPV_DEFAULTS.dt) {
  const { theta1: th1, omega1: om1, theta2: th2, omega2: om2 } = rig;

  const k1 = doublePendulumDerivs(th1, om1, th2, om2, params);
  const k2 = doublePendulumDerivs(
    th1 + 0.5 * dt * k1.dTheta1,
    om1 + 0.5 * dt * k1.dOmega1,
    th2 + 0.5 * dt * k1.dTheta2,
    om2 + 0.5 * dt * k1.dOmega2,
    params
  );
  const k3 = doublePendulumDerivs(
    th1 + 0.5 * dt * k2.dTheta1,
    om1 + 0.5 * dt * k2.dOmega1,
    th2 + 0.5 * dt * k2.dTheta2,
    om2 + 0.5 * dt * k2.dOmega2,
    params
  );
  const k4 = doublePendulumDerivs(
    th1 + dt * k3.dTheta1,
    om1 + dt * k3.dOmega1,
    th2 + dt * k3.dTheta2,
    om2 + dt * k3.dOmega2,
    params
  );

  rig.theta1 = th1 + (dt / 6) * (k1.dTheta1 + 2 * k2.dTheta1 + 2 * k3.dTheta1 + k4.dTheta1);
  rig.omega1 = om1 + (dt / 6) * (k1.dOmega1 + 2 * k2.dOmega1 + 2 * k3.dOmega1 + k4.dOmega1);
  rig.theta2 = th2 + (dt / 6) * (k1.dTheta2 + 2 * k2.dTheta2 + 2 * k3.dTheta2 + k4.dTheta2);
  rig.omega2 = om2 + (dt / 6) * (k1.dOmega2 + 2 * k2.dOmega2 + 2 * k3.dOmega2 + k4.dOmega2);
  return rig;
}

export function butterflySeparation(rigA, rigB) {
  return Math.hypot(rigA.theta1 - rigB.theta1, rigA.theta2 - rigB.theta2);
}

export function bobPositions2D(rig, L1, L2, scale = DPV_DEFAULTS.visualScale) {
  const x1 = L1 * scale * Math.sin(rig.theta1);
  const y1 = -L1 * scale * Math.cos(rig.theta1);
  const x2 = x1 + L2 * scale * Math.sin(rig.theta2);
  const y2 = y1 - L2 * scale * Math.cos(rig.theta2);
  return { x1, y1, x2, y2 };
}

export function createDoublePendulumVRState(presetId = "butterfly001") {
  const preset = DPV_PRESETS[presetId] || DPV_PRESETS.butterfly001;
  const th1 = degToRad(preset.theta1Deg);
  const th2 = degToRad(preset.theta2Deg);
  const params = {
    m1: DPV_DEFAULTS.m1,
    m2: DPV_DEFAULTS.m2,
    L1: DPV_DEFAULTS.L1,
    L2: DPV_DEFAULTS.L2,
    g: DPV_DEFAULTS.g,
    dampingEnabled: false,
    dampingCoeff: DPV_DEFAULTS.dampingCoeff,
  };
  const rigA = { theta1: th1, omega1: 0, theta2: th2, omega2: 0 };
  const rigB = { theta1: th1 + preset.deltaRad, omega1: 0, theta2: th2, omega2: 0 };
  const E0 = doublePendulumEnergy(rigA, params).E;

  return {
    presetId: preset.id,
    deltaRad: preset.deltaRad,
    ...params,
    rigA,
    rigB,
    E0,
    maxRelDrift: 0,
    t: 0,
    playing: true,
    timeScale: 1.0,
    twinEnabled: preset.twinEnabled,
    showTrails: true,
    showEquations: false,
    viewpointIndex: 0,
    seated: false,
    hudVisible: true,
  };
}

export function applyDoublePendulumPreset(state, presetId) {
  const preset = DPV_PRESETS[presetId] || DPV_PRESETS.butterfly001;
  state.presetId = preset.id;
  state.deltaRad = preset.deltaRad;
  state.twinEnabled = preset.twinEnabled;
  const th1 = degToRad(preset.theta1Deg);
  const th2 = degToRad(preset.theta2Deg);
  state.rigA = { theta1: th1, omega1: 0, theta2: th2, omega2: 0 };
  state.rigB = { theta1: th1 + preset.deltaRad, omega1: 0, theta2: th2, omega2: 0 };
  state.E0 = doublePendulumEnergy(state.rigA, state).E;
  state.maxRelDrift = 0;
  state.t = 0;
  return state;
}

export function stepDoublePendulumState(state, dt = DPV_DEFAULTS.dt) {
  stepRigRK4(state.rigA, state, dt);
  if (state.twinEnabled) {
    stepRigRK4(state.rigB, state, dt);
  }
  state.t += dt;
  if (!state.dampingEnabled && state.E0 > 1e-9) {
    const eNow = doublePendulumEnergy(state.rigA, state).E;
    const rel = Math.abs(eNow - state.E0) / state.E0;
    if (rel > state.maxRelDrift) state.maxRelDrift = rel;
  }
  return state;
}

export function getDoublePendulumPanelButtons(state) {
  return [
    { id: "play-pause", label: state.playing ? "Pause" : "Play", active: state.playing },
    { id: "reset", label: "Reset", active: false },
    { id: "speed", label: "Speed " + state.timeScale + "x", active: state.timeScale !== 1.0 },
    { id: "preset-small", label: "Small", active: state.presetId === "smallStable" },
    { id: "preset-chaotic", label: "Chaotic", active: state.presetId === "chaotic120" },
    { id: "preset-bf001", label: "+0.01 rad", active: state.presetId === "butterfly001" },
    { id: "preset-bf01d", label: "+0.1 deg", active: state.presetId === "butterfly01deg" },
    { id: "toggle-twin", label: state.twinEnabled ? "Twin: ON" : "Twin: OFF", active: state.twinEnabled },
    { id: "toggle-trails", label: state.showTrails ? "Trails: ON" : "Trails: OFF", active: state.showTrails },
    { id: "toggle-damping", label: state.dampingEnabled ? "Damp ON" : "Damp OFF", active: state.dampingEnabled },
    { id: "toggle-eq", label: state.showEquations ? "Eq: OPEN" : "Equations", active: state.showEquations },
    { id: "cycle-view", label: "View", active: false },
    { id: "recenter", label: state.seated ? "Seated" : "Standing", active: false },
    { id: "exit", label: "Exit VR", active: false },
  ];
}
