// Planetary Climate VR: Mercury NASA NSSDCA reference constants.
// Tesla mandatory fix: pair Bond albedo A = 0.088 with T_eq = 437.2 K.
// 439.6 K belongs only with the older albedo A = 0.068. Never mix A = 0.088 with 439.6 K.
// climate-physics.js stays read-only and does not list Mercury.

import { SIGMA, eqTemp } from "../climate-physics.js";

export const MERCURY = Object.freeze({
  name: "Mercury",
  d: 0.387,
  S: 9083,
  albedo: 0.088,
  Teq: 437.2,
  Tobs: 440,
  Tday: 700,
  Tnight: 100,
  pBar: 0,
  co2: "none"
});

export function mercuryEqTempK() {
  return eqTemp(MERCURY.S, MERCURY.albedo);
}

export function mercuryEqTempFromAlbedo(albedo, S = MERCURY.S) {
  return Math.pow((S * (1 - albedo)) / (4 * SIGMA), 0.25);
}

export const COMPARE_IDS = Object.freeze(["mercury", "venus", "earth", "mars"]);
