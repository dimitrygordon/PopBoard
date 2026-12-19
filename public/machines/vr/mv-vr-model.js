// Module #25: Simple Machines VR model (pure ES module, no DOM/WebGL).
// Imports pure analyzers directly from ../../machines-physics.js without modifying it.
// Zero em dashes.

import {
  G,
  analyzeLever,
  analyzePulley,
  analyzePlane,
  analyzeWheelAxle,
  analyzeWedge,
  analyzeScrew,
  analyzeWorkbench,
  analyzeBuild,
} from "../../machines-physics.js";

export { G };

export const MV_MODES = Object.freeze([
  { id: "lever", label: "Lever" },
  { id: "pulley", label: "Pulley" },
  { id: "plane", label: "Plane" },
  { id: "wheel-axle", label: "Wheel" },
  { id: "wedge", label: "Wedge" },
  { id: "screw", label: "Screw" },
  { id: "workbench", label: "Bench" },
  { id: "build", label: "2-Stage" },
]);

export const MV_LEVER_PRESETS = Object.freeze({
  seesaw: Object.freeze({ id: "seesaw", label: "Seesaw C1", leverClass: 1, length: 2.4, effortArm: 1.6, loadArm: 0.8, loadMass: 10, idealEta: 0.95 }),
  wheelbarrow: Object.freeze({ id: "wheelbarrow", label: "Barrow C2", leverClass: 2, length: 1.2, effortArm: 1.2, loadArm: 0.4, loadMass: 20, idealEta: 1.0 }),
  tweezers: Object.freeze({ id: "tweezers", label: "Tweezer C3", leverClass: 3, length: 0.12, effortArm: 0.06, loadArm: 0.12, loadMass: 0.5, idealEta: 1.0 }),
});

export const MV_VIEWPOINTS = Object.freeze([
  { id: "front", label: "Front View", position: [0, 0, 0], yaw: 0 },
  { id: "side", label: "Stroke View", position: [0.55, 0, -0.35], yaw: 0.55 },
]);

export const MV_DISCLAIMER =
  "SCALE TABLETOP MODEL | MASSLESS ROPES & RIGID BARS (TOGGLE FRICTION FOR REAL LOSS)";

export const SELF_LOCKING_BADGE = "SELF-LOCKING (eta <= 50%)";

export function createMachinesVRState() {
  return {
    mode: "lever",
    leverPreset: "seesaw",
    leverClass: 1,
    effortArm: 1.6,
    loadArm: 0.8,
    loadMass: 10,
    liftHeight: 0.25,
    frictionOn: true,
    leverEffTarget: 0.95,
    pulleySegments: 4,
    pulleyFrictionF: 0.05,
    pulleyRedirectSheave: true,
    planeLength: 4.0,
    planeHeight: 1.0,
    planeMu: 0.15,
    wheelRadius: 0.30,
    axleRadius: 0.06,
    wheelFrictionTorque: 0.0,
    wedgeLength: 0.20,
    wedgeThickness: 0.04,
    wedgeMu: 0.15,
    screwRadius: 0.15,
    screwPitch: 0.005,
    screwMu: 0.15,
    screwUnrolled: false,
    strokeProgress: 0.5,
    playing: true,
    seated: false,
    hudVisible: true,
    viewpointId: "front",
  };
}

export function applyLeverPreset(state, presetId) {
  const p = MV_LEVER_PRESETS[presetId];
  if (!p) return state;
  state.mode = "lever";
  state.leverPreset = p.id;
  state.leverClass = p.leverClass;
  state.effortArm = p.effortArm;
  state.loadArm = p.loadArm;
  state.loadMass = p.loadMass;
  state.leverEffTarget = p.idealEta;
  return state;
}

// Pulley tension cascade with optional redirect sheave:
// T_i = T_0 * (1 + f)^i, sum_{i=0}^{N-1} T_i = F_load, F_effort = T_0 * (1 + f)^N (when redirectSheave=true)
export function analyzePulleyCascade(segments, loadMass, liftHeight, f = 0.05, redirectSheave = true, g = G) {
  const base = analyzePulley({
    segments,
    loadMass,
    liftHeight,
    pulleyFriction: f > 0,
    frictionRatio: 1 + Math.max(0, f),
    includePulleyMass: false,
    g,
  });
  if (!redirectSheave || f <= 0) {
    const fOut = base.outputForce;
    const fIn = base.appliedForce;
    const dOut = base.outputDisplacement;
    const dIn = base.inputDisplacement;
    const ama = fOut / fIn;
    return {
      mode: "pulley",
      ima: base.idealMA,
      ama,
      eta: (ama / base.idealMA) * 100,
      fOut,
      fIdeal: base.ideal.appliedForce,
      fIn,
      dOut,
      dIn,
      wOut: fOut * dOut,
      wIn: fIn * dIn,
      wLoss: Math.max(0, fIn * dIn - fOut * dOut),
      selfLocking: false,
      selfLockingBadge: "",
      raw: base,
    };
  }
  const r = 1 + f;
  const fOut = loadMass * g;
  const dOut = liftHeight;
  const dIn = segments * liftHeight;
  const fIn = base.appliedForce * r;
  const ama = fOut / fIn;
  const wOut = fOut * dOut;
  const wIn = fIn * dIn;
  return {
    mode: "pulley",
    ima: segments,
    ama,
    eta: (ama / segments) * 100,
    fOut,
    fIdeal: fOut / segments,
    fIn,
    dOut,
    dIn,
    wOut,
    wIn,
    wLoss: Math.max(0, wIn - wOut),
    selfLocking: false,
    selfLockingBadge: "",
    raw: base,
  };
}

export function isSelfLocking(mu, thetaRad) {
  if (!(mu > 0) || !(thetaRad > 0) || !(thetaRad < Math.PI / 2)) return false;
  return mu >= Math.tan(thetaRad) - 1e-12;
}

export function evaluateMachinesVR(state) {
  const fOn = !!state.frictionOn;

  if (state.mode === "lever") {
    const fLoad = state.loadMass * G;
    const effFrac = fOn ? Math.min(1, Math.max(0.2, state.leverEffTarget)) : 1.0;
    const tauLoad = fLoad * state.loadArm;
    const frictionTorque = effFrac < 1 ? tauLoad * (1 / effFrac - 1) : 0;
    const raw = analyzeLever({
      leverClass: state.leverClass,
      effortArm: state.effortArm,
      loadArm: state.loadArm,
      loadMass: state.loadMass,
      outputDisplacement: state.liftHeight,
      frictionTorque,
    });
    const ama = raw.outputForce / raw.appliedForce;
    return {
      mode: "lever",
      ima: raw.idealMA,
      ama,
      eta: raw.efficiency,
      fOut: raw.outputForce,
      fIdeal: raw.ideal.appliedForce,
      fIn: raw.appliedForce,
      dOut: raw.outputDisplacement,
      dIn: raw.inputDisplacement,
      wOut: raw.outputWork,
      wIn: raw.inputWork,
      wLoss: Math.max(0, raw.inputWork - raw.outputWork),
      selfLocking: false,
      selfLockingBadge: "",
      raw,
    };
  }

  if (state.mode === "pulley") {
    const f = fOn ? state.pulleyFrictionF : 0;
    return analyzePulleyCascade(
      state.pulleySegments,
      state.loadMass,
      state.liftHeight,
      f,
      state.pulleyRedirectSheave,
      G
    );
  }

  if (state.mode === "plane") {
    const L = Math.max(state.planeHeight + 0.1, state.planeLength);
    const h = Math.min(state.planeHeight, L - 0.1);
    const theta = Math.asin(h / L);
    const mu = fOn ? state.planeMu : 0;
    const raw = analyzePlane({
      mass: state.loadMass,
      angle: theta,
      height: h,
      mu,
    });
    const ama = raw.outputForce / raw.appliedForce;
    const locked = isSelfLocking(mu, theta);
    return {
      mode: "plane",
      ima: raw.idealMA,
      ama,
      eta: raw.efficiency,
      fOut: raw.outputForce,
      fIdeal: raw.ideal.appliedForce,
      fIn: raw.appliedForce,
      dOut: raw.outputDisplacement,
      dIn: raw.inputDisplacement,
      wOut: raw.outputWork,
      wIn: raw.inputWork,
      wLoss: Math.max(0, raw.inputWork - raw.outputWork),
      thetaRad: theta,
      selfLocking: locked,
      selfLockingBadge: locked ? SELF_LOCKING_BADGE : "",
      raw,
    };
  }

  if (state.mode === "wheel-axle") {
    const R = Math.max(state.axleRadius + 0.02, state.wheelRadius);
    const r = Math.min(state.axleRadius, R - 0.02);
    const tauF = fOn ? state.wheelFrictionTorque : 0;
    const raw = analyzeWheelAxle({
      wheelRadius: R,
      axleRadius: r,
      loadMass: state.loadMass,
      outputDisplacement: state.liftHeight,
      frictionTorque: tauF,
    });
    const ama = raw.outputForce / raw.appliedForce;
    return {
      mode: "wheel-axle",
      ima: raw.idealMA,
      ama,
      eta: raw.efficiency,
      fOut: raw.outputForce,
      fIdeal: raw.ideal.appliedForce,
      fIn: raw.appliedForce,
      dOut: raw.outputDisplacement,
      dIn: raw.inputDisplacement,
      wOut: raw.outputWork,
      wIn: raw.inputWork,
      wLoss: Math.max(0, raw.inputWork - raw.outputWork),
      selfLocking: false,
      selfLockingBadge: "",
      raw,
    };
  }

  if (state.mode === "wedge") {
    const L = Math.max(state.wedgeThickness + 0.02, state.wedgeLength);
    const t = Math.min(state.wedgeThickness, L - 0.02);
    const mu = fOn ? state.wedgeMu : 0;
    const raw = analyzeWedge({
      length: L,
      thickness: t,
      loadMass: state.loadMass,
      mu,
    });
    const theta = Math.asin(t / L);
    const ama = raw.outputForce / raw.appliedForce;
    const locked = isSelfLocking(mu, theta);
    return {
      mode: "wedge",
      ima: raw.idealMA,
      ama,
      eta: raw.efficiency,
      fOut: raw.outputForce,
      fIdeal: raw.ideal.appliedForce,
      fIn: raw.appliedForce,
      dOut: raw.outputDisplacement,
      dIn: raw.inputDisplacement,
      wOut: raw.outputWork,
      wIn: raw.inputWork,
      wLoss: Math.max(0, raw.inputWork - raw.outputWork),
      thetaRad: theta,
      selfLocking: locked,
      selfLockingBadge: locked ? SELF_LOCKING_BADGE : "",
      raw,
    };
  }

  if (state.mode === "screw") {
    const R = state.screwRadius;
    const p = state.screwPitch;
    const mu = fOn ? state.screwMu : 0;
    const raw = analyzeScrew({
      handleRadius: R,
      pitch: p,
      loadMass: state.loadMass,
      mu,
    });
    const theta = Math.asin(p / (2 * Math.PI * R));
    const ama = raw.outputForce / raw.appliedForce;
    const locked = isSelfLocking(mu, theta);
    return {
      mode: "screw",
      ima: raw.idealMA,
      ama,
      eta: raw.efficiency,
      fOut: raw.outputForce,
      fIdeal: raw.ideal.appliedForce,
      fIn: raw.appliedForce,
      dOut: raw.outputDisplacement,
      dIn: raw.inputDisplacement,
      wOut: raw.outputWork,
      wIn: raw.inputWork,
      wLoss: Math.max(0, raw.inputWork - raw.outputWork),
      thetaRad: theta,
      selfLocking: locked,
      selfLockingBadge: locked ? SELF_LOCKING_BADGE : "",
      raw,
    };
  }

  if (state.mode === "workbench") {
    const raw = analyzeWorkbench({
      mass: 20,
      height: 0.5,
      lever: { leverClass: 1, effortArm: 1.6, loadArm: 0.8, frictionTorque: 0 },
      pulley: { segments: 4, pulleyFriction: fOn, frictionRatio: fOn ? 1 + state.pulleyFrictionF : 1 },
      plane: { angle: Math.asin(1 / 4), mu: fOn ? state.planeMu : 0 },
    });
    const l = raw.lever;
    const ama = l.outputForce / l.appliedForce;
    return {
      mode: "workbench",
      ima: l.idealMA,
      ama,
      eta: l.efficiency,
      fOut: l.outputForce,
      fIdeal: l.ideal.appliedForce,
      fIn: l.appliedForce,
      dOut: l.outputDisplacement,
      dIn: l.inputDisplacement,
      wOut: l.outputWork,
      wIn: l.inputWork,
      wLoss: Math.max(0, l.inputWork - l.outputWork),
      selfLocking: false,
      selfLockingBadge: "",
      compare: {
        lever: raw.lever,
        pulley: raw.pulley,
        plane: raw.plane,
      },
      raw,
    };
  }

  // Compound build: Class 2 Lever (IMA = 3, 95% when frictionOn) + N=4 Pulley (f = 0.05)
  const pulleyStage = analyzePulleyCascade(4, state.loadMass, state.liftHeight, fOn ? state.pulleyFrictionF : 0, state.pulleyRedirectSheave, G);
  const leverEta = fOn ? 0.95 : 1.0;
  const leverIma = 3.0;
  const imaTotal = leverIma * pulleyStage.ima;
  const etaTotalFrac = leverEta * (pulleyStage.eta / 100);
  const amaTotal = imaTotal * etaTotalFrac;
  const fOut = state.loadMass * G;
  const fIdeal = fOut / imaTotal;
  const fIn = fOut / amaTotal;
  const dOut = state.liftHeight;
  const dIn = dOut * imaTotal;
  const wOut = fOut * dOut;
  const wIn = fIn * dIn;
  // Also run desktop analyzeBuild for parity verification
  const raw = analyzeBuild({
    loadMass: state.loadMass,
    outputDisplacement: dOut,
    stages: [
      { type: "lever", leverClass: 2, effortArm: 1.2, loadArm: 0.4, frictionTorque: 0 },
      { type: "pulley", segments: 4, pulleyFriction: fOn, frictionRatio: fOn ? 1 + state.pulleyFrictionF : 1 },
    ],
  });
  return {
    mode: "build",
    ima: imaTotal,
    ama: amaTotal,
    eta: etaTotalFrac * 100,
    fOut,
    fIdeal,
    fIn,
    dOut,
    dIn,
    wOut,
    wIn,
    wLoss: Math.max(0, wIn - wOut),
    selfLocking: false,
    selfLockingBadge: "",
    raw,
  };
}

export function getMachinesPanelButtons(state) {
  return [
    { id: "mode:lever", label: "Lever", active: state.mode === "lever" },
    { id: "mode:pulley", label: "Pulley", active: state.mode === "pulley" },
    { id: "mode:plane", label: "Plane", active: state.mode === "plane" },
    { id: "mode:wheel-axle", label: "Wheel", active: state.mode === "wheel-axle" },
    { id: "mode:wedge", label: "Wedge", active: state.mode === "wedge" },
    { id: "mode:screw", label: "Screw", active: state.mode === "screw" },
    { id: "mode:workbench", label: "Bench", active: state.mode === "workbench" },
    { id: "mode:build", label: "2-Stage", active: state.mode === "build" },
    { id: "friction", label: state.frictionOn ? "Fric ON" : "Ideal", active: state.frictionOn },
    { id: "mass-", label: "Mass -", active: false },
    { id: "mass+", label: "Mass +", active: false },
    { id: "param+", label: state.mode === "screw" ? (state.screwUnrolled ? "Roll" : "Unroll") : "Tune +", active: state.mode === "screw" && state.screwUnrolled },
    { id: "preset", label: "Preset", active: false },
    { id: "view", label: state.viewpointId === "front" ? "Side" : "Front", active: state.viewpointId !== "front" },
    { id: "recenter", label: state.seated ? "Stand" : "Seat", active: state.seated },
  ];
}
