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

export const BOLOMETRIC_CAPTION =
  "Bolometric M_bol used so L and M stay locked; cool M-dwarfs and supergiants are fainter in visible V-band than their bolometric luminosity implies.";

export const REAL_STARS = Object.freeze([
  { name: "Sirius", L: 25.4, d: 2.64, M: 1.42 },
  { name: "Vega", L: 40, d: 7.68, M: 0.58 },
  { name: "Sun", L: 1, d: 10, M: 4.83 },
  { name: "Proxima Centauri", L: 0.0017, d: 1.30, M: 15.60 },
  { name: "Betelgeuse", L: 90000, d: 168, M: -5.85 },
  { name: "Rigel", L: 120000, d: 264, M: -7.0 },
  { name: "Deneb", L: 200000, d: 802, M: -8.5 },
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

export function starDerived(s) {
  const M = absMagFromL(s.L);
  return { M, m: appMag(M, s.d, s.A || 0), F: fluxRel(s.L, s.d) };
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
    starA: { name: "Sun", L: 1, R: 1, T: T_SUN, d: 1, A: 0 },
    starB: { name: "Deneb", L: 200000, R: 200, T: 8525, d: 802, A: 0 },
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
  target.L = star.L;
  target.d = star.d;
  target.R = Math.max(0.1, Math.sqrt(Math.max(star.L, 1e-6)));
  target.T = T_SUN;
  return state;
}

export function derivedStar(star) {
  const M = absMagFromL(star.L);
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
  };
}
