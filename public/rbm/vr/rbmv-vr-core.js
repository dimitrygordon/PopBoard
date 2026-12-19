// Pure nuclear-kinetics bridge, verified benchmarks, and colorblind-safe status classifier for RBMK VR (#40).
// Zero DOM dependencies; zero CDN imports; direct read-only parity with public/rbmk-physics.js.

import {
  PARAMS,
  nominalState,
  cloneState,
  advance,
  reactivity,
  thermalTargets,
  ormOf,
  powerOf,
  setPumpCount,
  tripCoastingPumps,
  stateSavePoint1
} from "../../rbmk-physics.js";

export const VR_SCREEN_SHAKE_ENABLED = false;

// Tesla Mandatory Fix 2: exact live rbmk-physics.js Xenon-135 pit benchmark.
export const XENON_PIT_BENCHMARK = Object.freeze({
  peakXe: 2.2115,
  peakXeRounded: 2.212,
  peakTimeHr: 8.92,
  peakRhoXePcm: -3392.3,
  simHalfLifeIHr: PARAMS.halfLifeI,
  simHalfLifeXeHr: PARAMS.halfLifeXe,
  nndcHalfLifeIHr: 6.57,
  nndcHalfLifeXeHr: 9.14
});

export const RBMK_OKABE_ITO_STATUS = Object.freeze({
  NOMINAL: Object.freeze({
    level: "NOMINAL",
    symbol: "[OK]",
    color: "#56B4E9",
    shortLabel: "NOMINAL"
  }),
  WARNING: Object.freeze({
    level: "WARNING",
    symbol: "/!\\",
    color: "#E69F00",
    shortLabel: "WARNING"
  }),
  SCRAM: Object.freeze({
    level: "SCRAM",
    symbol: "[##]",
    color: "#D55E00",
    shortLabel: "SCRAM / OFF SCALE"
  })
});

export const RBMK_TIME_SCALES = Object.freeze([1, 10, 60, 600]);

export const RBMK_SCENARIOS = Object.freeze([
  { id: "nominal",   label: "Nominal 3200 MWth" },
  { id: "xenon-pit", label: "Xenon Pit Demo (600x)" },
  { id: "void-cliff", label: "Positive Void Cliff" },
  { id: "chernobyl", label: "Chernobyl Decision Pt" }
]);

/** Build an initial reactor state for a named VR scenario using rbmk-physics.js verbatim. */
export function buildScenarioState(scenarioId = "nominal") {
  if (scenarioId === "chernobyl") {
    return cloneState(stateSavePoint1());
  }
  if (scenarioId === "xenon-pit") {
    const s = nominalState();
    s.rod = 1.0;
    s.rodTarget = 1.0;
    s.scram = true;
    s.nL = 0;
    s.nU = 0;
    s.cL = 0;
    s.cU = 0;
    return s;
  }
  if (scenarioId === "void-cliff") {
    const s = nominalState();
    setPumpCount(s, 4);
    s.rod = 0.24;
    s.rodTarget = 0.24;
    return s;
  }
  return nominalState();
}

/**
 * Colorblind-safe Okabe-Ito status classifier (zero red/green-only states).
 * Pairs distinct hue (Cyan / Amber / Vermilion) with distinct ASCII glyph and text label.
 */
export function getReactorStatusBadge(state) {
  const P = powerOf(state);
  const orm = ormOf(state.rod);
  if (state.failed) {
    return {
      ...RBMK_OKABE_ITO_STATUS.SCRAM,
      detail: "STEAM FAILURE (>10.6 MPa)"
    };
  }
  if (state.scram || P > PARAMS.Pnom * 1.35 || state.pressure > 9.2) {
    return {
      ...RBMK_OKABE_ITO_STATUS.SCRAM,
      detail: state.scram ? "AZ-5 SCRAM ACTIVE" : "OFF SCALE / OVERPOWER"
    };
  }
  if (orm < PARAMS.ormSafe || state.alpha > 0.55 || state.pressure > 8.0) {
    return {
      ...RBMK_OKABE_ITO_STATUS.WARNING,
      detail: orm < PARAMS.ormSafe ? ("ORM < " + PARAMS.ormSafe + " (" + orm.toFixed(1) + ")") : "HIGH VOID / PRESSURE"
    };
  }
  return {
    ...RBMK_OKABE_ITO_STATUS.NOMINAL,
    detail: "NOMINAL (ORM >= " + PARAMS.ormSafe + ")"
  };
}

/**
 * Run a 24-hour Xenon-135 shutdown pit trace directly through rbmk-physics.js advance().
 * Used by both classroom Xenon Pit verification and tests/rbm-vr.test.mjs (Mandatory Fix 2).
 */
export function runXenonPitShutdown(hours = 24, stepSec = 20) {
  const s = nominalState();
  s.rod = 1.0;
  s.rodTarget = 1.0;
  s.scram = true;
  s.nL = 0;
  s.nU = 0;
  s.cL = 0;
  s.cU = 0;

  let peakXe = s.Xe;
  let peakTimeSec = 0;
  const totalSec = hours * 3600;
  for (let t = 0; t < totalSec; t += stepSec) {
    advance(s, stepSec);
    if (s.Xe > peakXe) {
      peakXe = s.Xe;
      peakTimeSec = s.t;
    }
  }
  const peakRhoXePcm = -PARAMS.aXe * (peakXe - 1);
  return {
    peakXe,
    peakTimeHr: peakTimeSec / 3600,
    peakRhoXePcm
  };
}

/** Compute live telemetry summary directly from rbmk-physics.js. */
export function computeReactorTelemetry(state) {
  const P = powerOf(state);
  const orm = ormOf(state.rod);
  const rho = reactivity(state);
  const targets = thermalTargets(state);
  const badge = getReactorStatusBadge(state);
  return {
    powerMW: P,
    powerLowerMW: state.nL,
    powerUpperMW: state.nU,
    pressureMPa: state.pressure,
    voidPct: state.alpha * 100,
    orm,
    rodPct: state.rod * 100,
    rodTargetPct: state.rodTarget * 100,
    xe: state.Xe,
    iodine: state.I,
    pumpsRunning: Array.isArray(state.pumps) ? state.pumps.reduce((a, b) => a + (b ? 1 : 0), 0) : 6,
    pumpsStandby: Array.isArray(state.pumps) ? state.pumps.reduce((a, b) => a + (b ? 0 : 1), 0) : 2,
    failed: !!state.failed,
    scram: !!state.scram,
    rho,
    lowerDollars: rho.lower / (PARAMS.beta * 1e5),
    upperDollars: rho.upper / (PARAMS.beta * 1e5),
    targets,
    badge
  };
}

export {
  PARAMS,
  nominalState,
  cloneState,
  advance,
  reactivity,
  thermalTargets,
  ormOf,
  powerOf,
  setPumpCount,
  tripCoastingPumps,
  stateSavePoint1
};
