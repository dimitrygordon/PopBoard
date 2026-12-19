// Lunar Tides VR: equilibrium-tide science helpers.
// Tesla mandatory fix: h_0 is the P_2 amplitude (0.36 m, exact 0.357 m).
// Peak-to-trough lunar range is 1.5 * h_0 = 0.54 m. Never plug 0.54 m into h_0 * P_2.

export const SYNODIC_DAYS = 29.53059;
export const LUNAR_DAY_HOURS = 1 / (1 / 24 - 1 / (SYNODIC_DAYS * 24));
export const HIGH_TIDE_INTERVAL_HOURS = LUNAR_DAY_HOURS / 2;
export const SPRING_NEAP_DAYS = SYNODIC_DAYS / 2;
export const MOON_DIST_KM = 384400;
export const SUN_DIST_KM = 149600000;
export const MOON_MASS = 7.342e22;
export const SUN_MASS = 1.989e30;
export const EARTH_MASS = 5.9722e24;
export const EARTH_R_KM = 6371;
export const EARTH_R_M = 6371000;

/** Exact P_2 amplitude from (M_M / M_E) * (R_E^4 / r_M^3). */
export const H0_EXACT_M = (MOON_MASS / EARTH_MASS) * (EARTH_R_M ** 4) / ((MOON_DIST_KM * 1000) ** 3);
/** Classroom P_2 multiplier. High tide +0.36 m, low tide -0.18 m. */
export const H0_M = 0.36;
/** Lunar equilibrium peak-to-trough range, 1.5 * h_0. */
export const LUNAR_RANGE_M = 1.5 * H0_M;
export const SNAP_TURN_DEG = 30;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const A_VIS_M = 0.032;

export function norm360(d) {
  return ((Number(d) % 360) + 360) % 360;
}

export function p2(x) {
  return (3 * x * x - 1) / 2;
}

export function tidalRatioSunMoon() {
  return (SUN_MASS / MOON_MASS) * Math.pow(MOON_DIST_KM / SUN_DIST_KM, 3);
}

export function gravityRatioSunMoon() {
  return (SUN_MASS / MOON_MASS) * Math.pow(MOON_DIST_KM / SUN_DIST_KM, 2);
}

export function tidalScaling(f) {
  return 1 / Math.pow(f, 3);
}

export function geometryAt(tHours) {
  return {
    phaseDeg: norm360(360 * tHours / (SYNODIC_DAYS * 24)),
    observerDeg: norm360(360 * tHours / 24)
  };
}

/**
 * Equilibrium sea level in meters.
 * h = h_0 * [ (r_M0/r_M)^3 P_2(cos psi_M) + 0.46 P_2(cos psi_S) ]
 * with h_0 = 0.36 m.
 */
export function seaLevelAt(tHours, opts = {}) {
  const g = geometryAt(tHours);
  const moonF = tidalScaling(opts.moonDistF || 1);
  const sunF = tidalScaling(opts.sunDistF || 1);
  const sunAmp = opts.useSun === false ? 0 : tidalRatioSunMoon() * sunF;
  const incl = ((opts.inclDeg == null ? 5.14 : opts.inclDeg) * Math.PI) / 180;
  const dec = incl * Math.sin((g.phaseDeg * Math.PI) / 180);
  const lat = ((opts.latDeg || 0) * Math.PI) / 180;
  const haM = ((g.observerDeg - g.phaseDeg) * Math.PI) / 180;
  const haS = (g.observerDeg * Math.PI) / 180;
  const cosM = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(haM);
  const cosS = Math.cos(lat) * Math.cos(haS);
  let h = H0_M * (moonF * p2(cosM) + sunAmp * p2(cosS));
  const coast = opts.coast || "semi";
  if (coast !== "semi") {
    const diurnal = 0.42 * Math.cos(lat) * Math.cos(haM - 0.6);
    if (coast === "diurnal") h = h * 0.25 + diurnal;
    else if (coast === "fundy") h = h * 8.0;
    else h = h * 0.7 + 0.55 * diurnal;
  }
  return h;
}

export function rangeOver(tStart, opts) {
  let mn = 1e9;
  let mx = -1e9;
  for (let i = 0; i <= 240; i++) {
    const h = seaLevelAt(tStart + (i / 240) * LUNAR_DAY_HOURS, opts);
    if (h < mn) mn = h;
    if (h > mx) mx = h;
  }
  return mx - mn;
}

/**
 * Daily range with the Moon held at phaseDeg while Earth rotates one lunar day.
 * Holding phase isolates the spring/neap geometry so the ratio matches
 * (1 + 0.46) / (1 - 0.46) = 2.70 at the equator.
 */
export function rangeAtPhase(phaseDeg, opts = {}) {
  const phase = norm360(phaseDeg);
  let mn = 1e9;
  let mx = -1e9;
  for (let i = 0; i <= 240; i++) {
    const observerDeg = (i / 240) * 360;
    const incl = ((opts.inclDeg == null ? 0 : opts.inclDeg) * Math.PI) / 180;
    const dec = incl * Math.sin((phase * Math.PI) / 180);
    const lat = ((opts.latDeg || 0) * Math.PI) / 180;
    const haM = ((observerDeg - phase) * Math.PI) / 180;
    const haS = (observerDeg * Math.PI) / 180;
    const cosM = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(haM);
    const cosS = Math.cos(lat) * Math.cos(haS);
    const moonF = tidalScaling(opts.moonDistF || 1);
    const sunAmp = opts.useSun === false ? 0 : tidalRatioSunMoon();
    const h = H0_M * (moonF * p2(cosM) + sunAmp * p2(cosS));
    if (h < mn) mn = h;
    if (h > mx) mx = h;
  }
  return mx - mn;
}

export function lunarHighM() {
  return H0_M * p2(1);
}

export function lunarLowM() {
  return H0_M * p2(0);
}

export function lunarPeakToTroughM() {
  return lunarHighM() - lunarLowM();
}

export function tideRegime(phaseDeg) {
  const d = norm360(phaseDeg);
  const nearSyzygy = d < 35 || d > 325 || Math.abs(d - 180) < 35;
  return nearSyzygy ? "spring" : "neap";
}

export function defaultTidesState(reduceMotion = false) {
  return {
    tHours: (20 / 360) * SYNODIC_DAYS * 24 + 5,
    playing: !reduceMotion,
    speedHrsPerSec: 6,
    moonDistF: 1,
    showSun: true,
    showVec: true,
    splitBulges: false,
    showEquations: false,
    latDeg: 42,
    coast: "semi",
    viewpoint: "table",
    heightMode: "seated"
  };
}

export const DISCLAIMER_RANGE =
  "Real open-ocean lunar equilibrium range is ~0.54 m peak-to-trough (+0.36 m high, -0.18 m low)";
export const DISCLAIMER_BULGE =
  "BULGE EXAGGERATED ~1,000,000x: Real open-ocean equilibrium bulge is ~0.54 m on a 6,371 km Earth.";
export const DISCLAIMER_MODEL =
  "EQUILIBRIUM MODEL: Real oceans slosh in continental basins with Coriolis amphidromic points and phase lag. Not for navigation.";
