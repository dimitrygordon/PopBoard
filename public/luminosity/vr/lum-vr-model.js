// Luminosity & Brightness VR: pure physics model (no DOM).
// Mirrors window.LuminositySandbox and starDerived() from public/study-luminosity.html.

export const M_SUN = 4.83;
export const PC_LY = 3.26156;
export const L_SUN = 3.828e26;
export const R_SUN = 6.957e8;
export const T_SUN = 5772; // IAU 2015 B3 (Tesla Q2)
export const SIGMA_SB = 5.670374419e-8;
export const WIEN_B = 2.897771955e-3;
export const PC_M = 3.085677581491367e16;

export const M_BOL_SUN = 4.74;
export const BOLOMETRIC_CAPTION =
  "This magnitude is calculated from the star's total light, using the Sun's 4.83. Cool stars give off much of their light as infrared we can't see, so their visible M_V is fainter. Proxima's visible M_V is 15.60, even though its total luminosity is 0.0017 times the Sun's. M_bol,Sun is 4.74.";
export const CATALOG_MV_CAPTION =
  "This board shows catalog visible M_V. Cool stars emit mostly infrared, so visible M_V is fainter than a magnitude from total light.";
export const MAG_FROM_TOTAL_LIGHT = "Magnitude from total light";

export const REAL_STARS = Object.freeze([
  { name: "Sirius", L: 25.4, d: 2.64, M: 1.42, T: 9940 },
  { name: "Vega", L: 40, d: 7.68, M: 0.58, T: 9602 },
  { name: "Sun", L: 1, d: 10, M: 4.83, T: 5772 },
  { name: "Proxima Centauri", L: 0.0017, d: 1.30, M: 15.60, T: 3042 },
  { name: "Betelgeuse", L: 90000, d: 168, M: -5.85, T: 3600 },
  { name: "Rigel", L: 120000, d: 264, M: -7.0, T: 12100 },
  { name: "Deneb", L: 200000, d: 802, M: -8.5, T: 8525 },
]);

export function fluxRel(L, dPc) {
  return L / Math.pow(dPc / 10, 2);
}

// Desktop fluxSI is proportional (Lsun / pc^2). Physical SI flux is fluxSI_Wm2.
export function fluxSI(L, dPc) {
  return L / (4 * Math.PI * dPc * dPc);
}

export function fluxSI_Wm2(L, dPc) {
  return (L * L_SUN) / (4 * Math.PI * Math.pow(dPc * PC_M, 2));
}

export function formatFluxSI(F) {
  return Number(F).toExponential(2) + " W/m^2";
}

export function absMagFromL(L) {
  return M_SUN - 2.5 * Math.log10(L);
}

export function lumFromAbsMag(M) {
  return Math.pow(10, (M_SUN - M) / 2.5);
}

export function appMag(M, dPc, A = 0) {
  return M + 5 * Math.log10(dPc) - 5 + A;
}

export function distanceModulus(dPc) {
  return 5 * Math.log10(dPc) - 5;
}

export function distFromModulus(dm) {
  return Math.pow(10, (dm + 5) / 5);
}

export function ratioFromDeltaM(dm) {
  return Math.pow(10, -0.4 * dm);
}

export function combinedMag(mags) {
  let s = 0;
  for (let i = 0; i < mags.length; i++) s += Math.pow(10, -0.4 * mags[i]);
  return -2.5 * Math.log10(s);
}

export function deltaMagFromFraction(x) {
  return -2.5 * Math.log10(1 + x);
}

export function catalogPreset(star) {
  if (!star) return null;
  const key = star.preset || star.name;
  const found = REAL_STARS.find((row) => row.name === key);
  if (!found) return null;
  if (Math.abs(star.L - found.L) > 1e-9) return null;
  return found;
}

export function magnitudeReadout(star) {
  const preset = catalogPreset(star);
  if (preset) {
    return { M: preset.M, label: "M_V", catalog: true, shortLabel: "M_V" };
  }
  return {
    M: absMagFromL(star.L),
    label: MAG_FROM_TOTAL_LIGHT,
    catalog: false,
    shortLabel: "M total",
  };
}

export function starDerived(s) {
  const mag = magnitudeReadout(s);
  return { M: mag.M, m: appMag(mag.M, s.d, s.A || 0), F: fluxRel(s.L, s.d), catalog: mag.catalog, magLabel: mag.label };
}

export function radiusFromLT(L, T) {
  return Math.sqrt(Math.max(L, 1e-12)) * Math.pow(T_SUN / T, 2);
}

export function clearCatalogPreset(star) {
  if (star) star.preset = null;
  return star;
}

export function stefanBoltzmannL(Rsun, Tkelvin) {
  return Math.pow(Rsun, 2) * Math.pow(Tkelvin / T_SUN, 4);
}

export function luminosityWatts(Rsun, Tkelvin) {
  const R = Rsun * R_SUN;
  return 4 * Math.PI * R * R * SIGMA_SB * Math.pow(Tkelvin, 4);
}

export function wienPeakNm(T) {
  return (WIEN_B / T) * 1e9;
}

export function shellFluxRatio(k) {
  return 1 / (k * k);
}

export function dustDistanceFactor(A) {
  return Math.pow(10, A / 5);
}

export function starColorRgb(T) {
  const t = T / 100;
  let r, g, b;
  if (t <= 66) {
    r = 255;
    g = 99.47 * Math.log(t) - 161.12;
    b = t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  } else {
    r = 329.7 * Math.pow(t - 60, -0.1332);
    g = 288.12 * Math.pow(t - 60, -0.0755);
    b = 255;
  }
  const c = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return { r: c(r), g: c(g), b: c(b) };
}

export function visualRadiusM(Rsun) {
  const x = Math.log10(Math.max(0.1, Rsun));
  return 0.05 + 0.08 * Math.max(0, Math.min(1, (x + 1) / 3));
}

export function defaultState() {
  return {
    mode: "shell",
    starA: { name: "Sun", preset: "Sun", L: 1, R: 1, T: T_SUN, d: 1, A: 0 },
    starB: { name: "Deneb", preset: "Deneb", L: 200000, R: radiusFromLT(200000, 8525), T: 8525, d: 802, A: 0 },
    dustA: 0,
    shellMode: true,
    d0: 1,
    viewIndex: 0,
    compare: false,
    graphLog: true,
    equationsOpen: false,
    playing: true,
  };
}

export function applyPreset(state, name, which = "A") {
  const star = REAL_STARS.find((s) => s.name === name || (name === "Sun" && s.name === "Sun"));
  if (!star) return state;
  const target = which === "B" ? state.starB : state.starA;
  target.name = star.name;
  target.preset = star.name;
  target.L = star.L;
  target.d = star.d;
  target.T = star.T;
  target.R = radiusFromLT(star.L, star.T);
  return state;
}

export function derivedStar(star) {
  const mag = magnitudeReadout(star);
  const M = mag.M;
  const m = appMag(M, star.d, star.A || 0);
  const Frel = fluxRel(star.L, star.d);
  const Fsi = fluxSI_Wm2(star.L, star.d);
  return {
    M,
    m,
    Frel,
    Fsi,
    FsiLabel: formatFluxSI(Fsi),
    dLy: star.d * PC_LY,
    modulus: distanceModulus(star.d),
    catalog: mag.catalog,
    magLabel: mag.label,
    magShortLabel: mag.shortLabel,
  };
}
