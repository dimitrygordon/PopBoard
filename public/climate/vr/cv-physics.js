// Planetary Climate VR: wrappers around climate-physics.js plus the ice-albedo demonstrator.
// climate-physics.js is imported read-only.

import {
  SIGMA, S0, PLANETS, eqTemp, absorbed, reflected, emitted, oneLayer, epsFor,
  layersTemp, layersFor, forcing, F2X, ECS, warmingFor, FEEDBACKS, AR6_NET,
  feedbackSum, responseTo, solarAt, waterState, T_FREEZE, T_BOIL, toC, C0
} from "../climate-physics.js";
import { MERCURY, mercuryEqTempK } from "./cv-planets.js";

export {
  SIGMA, S0, PLANETS, eqTemp, absorbed, reflected, emitted, oneLayer, epsFor,
  layersTemp, layersFor, forcing, F2X, ECS, warmingFor, FEEDBACKS, AR6_NET,
  feedbackSum, responseTo, solarAt, waterState, T_FREEZE, T_BOIL, toC, C0,
  MERCURY, mercuryEqTempK
};

export const SNAP_TURN_DEG = 30;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const EARTH_TE = eqTemp(PLANETS.earth.S, PLANETS.earth.albedo);
export const EARTH_EPS = epsFor(EARTH_TE, PLANETS.earth.Tobs);
export const AR6_NET_LABEL = "-1.16 (AR6 total)";

export function clamp(x, a, b) {
  return Math.max(a, Math.min(b, x));
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/** Pedagogical ice-albedo map: A_eff(T_s) = clamp(0.15 + 0.50 * smoothstep(295, 255, T_s), 0.15, 0.65). */
export function iceAlbedoEffective(Ts) {
  return clamp(0.15 + 0.50 * smoothstep(295, 255, Ts), 0.15, 0.65);
}

export function iceCapFraction(Ts, albedo) {
  const fromTemp = clamp((T_FREEZE + 8 - Ts) / 40, 0, 1);
  const fromAlbedo = clamp((albedo - 0.2) / 0.45, 0, 1);
  return clamp(0.55 * fromTemp + 0.45 * fromAlbedo, 0, 1);
}

/**
 * Iterate the 0D ice-albedo loop to equilibrium in at most 20 damped steps.
 * Returns the converged { Ts, Te, albedo, steps, ok }.
 */
export function iterateIceAlbedo({
  S = PLANETS.earth.S,
  albedo = PLANETS.earth.albedo,
  eps = EARTH_EPS,
  iceFeedback = false,
  maxSteps = 20,
  damp = 0.45
} = {}) {
  let A = albedo;
  let Te = eqTemp(S, A);
  let Ts = eps > 0 ? oneLayer(Te, eps).Ts : Te;
  if (!iceFeedback) {
    return { Ts, Te, albedo: A, steps: 0, ok: Number.isFinite(Ts) };
  }
  let steps = 0;
  for (; steps < maxSteps; steps++) {
    const targetA = iceAlbedoEffective(Ts);
    const nextA = A + damp * (targetA - A);
    const nextTe = eqTemp(S, nextA);
    const nextTs = eps > 0 ? oneLayer(nextTe, Math.min(0.95, Math.max(0, eps))).Ts : nextTe;
    const dT = Math.abs(nextTs - Ts);
    A = nextA;
    Te = nextTe;
    Ts = nextTs;
    if (!Number.isFinite(Ts) || !Number.isFinite(A)) {
      return { Ts, Te, albedo: A, steps: steps + 1, ok: false };
    }
    if (dT < 0.02 && Math.abs(targetA - A) < 0.002) {
      steps += 1;
      break;
    }
  }
  return { Ts, Te, albedo: A, steps, ok: Number.isFinite(Ts) };
}

export function planetCompareRecord(id) {
  if (id === "mercury") {
    const Te = mercuryEqTempK();
    return {
      id: "mercury",
      name: MERCURY.name,
      d: MERCURY.d,
      S: MERCURY.S,
      albedo: MERCURY.albedo,
      Te,
      TeqLabel: 437.2,
      Tobs: MERCURY.Tobs,
      pBar: MERCURY.pBar
    };
  }
  const p = PLANETS[id];
  const Te = eqTemp(p.S, p.albedo);
  return {
    id,
    name: p.name,
    d: p.d,
    S: p.S,
    albedo: p.albedo,
    Te,
    TeqLabel: Te,
    Tobs: p.Tobs,
    pBar: p.pBar
  };
}

export function defaultClimateState(reduceMotion = false) {
  return {
    mode: "energy",
    planet: "earth",
    albedo: PLANETS.earth.albedo,
    eps: EARTH_EPS,
    dAU: 1,
    ppm: 427,
    atmosphere: true,
    iceFeedback: false,
    showEquations: false,
    viewpoint: "globe",
    heightMode: "seated",
    playing: !reduceMotion,
    spin: !reduceMotion
  };
}

export function climateSnapshot(state) {
  const S = solarAt(state.dAU);
  const ice = iterateIceAlbedo({
    S,
    albedo: state.albedo,
    eps: state.atmosphere ? state.eps : 0,
    iceFeedback: !!state.iceFeedback
  });
  const A = state.iceFeedback ? ice.albedo : state.albedo;
  const Te = eqTemp(S, A);
  const Ts = state.atmosphere ? oneLayer(Te, state.eps).Ts : Te;
  return {
    S,
    albedo: A,
    Te,
    Ts,
    water: waterState(Ts),
    absorbed: absorbed(S, A),
    reflected: reflected(S, A),
    surfUp: emitted(Ts),
    ice
  };
}
