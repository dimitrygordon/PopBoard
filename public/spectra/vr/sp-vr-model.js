// Light Spectra Sandbox VR: pure model mirroring public/study-spectra.html.

export const WIEN_B = 2.898e-3;
export const SIGMA = 5.670374419e-8;
export const HC_EV_NM = 1240;
export const C2 = 0.01438776877;
export const C_KMS = 299792.458;
export const T_SUN = 5778; // desktop Sun preset parity (Tesla Q2 / Q6)
export const BOHR_EV = 13.6;
export const BOHR_FOOTNOTE = "Laboratory air wavelengths; Bohr model rounded to 13.6 eV and hc = 1240 eV nm";

export const ELEMENTS = {
  H: { name: "Hydrogen (H)", lines: [[656.3, 1.0, "H-alpha"], [486.1, 0.55, "H-beta"], [434.0, 0.3, "H-gamma"], [410.2, 0.2, "H-delta"]] },
  He: { name: "Helium (He I)", lines: [[447.1, 0.7], [471.3, 0.35], [501.6, 0.4], [587.6, 1.0], [667.8, 0.6], [706.5, 0.5]] },
  Na: { name: "Sodium (Na)", lines: [[589.0, 1.0, "Na D2"], [589.6, 0.9, "Na D1"]] },
  Ca: { name: "Calcium (Ca II)", lines: [[393.4, 1.0, "Ca K"], [396.8, 0.85, "Ca H"], [422.7, 0.4]] },
  Mg: { name: "Magnesium (Mg)", lines: [[516.7, 0.6], [517.3, 0.75], [518.4, 1.0]] },
  Fe: { name: "Iron (Fe)", lines: [[404.6, 0.5], [438.4, 0.8], [440.5, 0.6], [527.0, 0.7]] },
  Ne: { name: "Neon (Ne)", lines: [[585.2, 0.8], [640.2, 1.0], [659.9, 0.6]] },
};

export function planckRel(lamNm, T) {
  const lam = lamNm * 1e-9;
  const x = C2 / (lam * T);
  if (x > 700) return 0;
  return Math.pow(1e9 / lamNm, 5) / (Math.exp(x) - 1);
}

export function wienPeakNm(T) {
  return (WIEN_B / T) * 1e9;
}

export function stefan(T) {
  return SIGMA * Math.pow(T, 4);
}

export function evFromNm(nm) {
  return HC_EV_NM / nm;
}

export function shifted(nm, z) {
  return nm * (1 + z);
}

export function continuumAt(nm, T, absEls, col, gasT, z) {
  let base = planckRel(nm, T);
  const depthBase = 0.25 + 0.65 * (col / 100);
  const width = 1.2 + (gasT / 100) * 3.5 + (col / 100) * 1.5;
  (absEls || []).forEach((k) => {
    if (!ELEMENTS[k]) return;
    ELEMENTS[k].lines.forEach((L) => {
      const c = L[0] * (1 + (z || 0));
      const d = depthBase * (0.55 + 0.45 * L[1]);
      base *= 1 - d * Math.exp(-Math.pow((nm - c) / width, 2));
    });
  });
  return base;
}

export function wavelengthColor(nm) {
  if (nm < 380 || nm > 750) return { r: 0.53, g: 0.53, b: 0.53 };
  let r = 0, g = 0, b = 0;
  if (nm < 440) { r = (440 - nm) / 60; b = 1; }
  else if (nm < 490) { g = (nm - 440) / 50; b = 1; }
  else if (nm < 510) { g = 1; b = (510 - nm) / 20; }
  else if (nm < 580) { r = (nm - 510) / 70; g = 1; }
  else if (nm < 645) { r = 1; g = (645 - nm) / 65; }
  else { r = 1; }
  let f = 1;
  if (nm < 420) f = 0.55 + 0.45 * (nm - 380) / 40;
  if (nm > 700) f = 0.55 + 0.45 * (750 - nm) / 50;
  return { r: r * f, g: g * f, b: b * f };
}

export function bohrEnergy(n) {
  return -BOHR_EV / (n * n);
}

export function bohrDeltaE(nHigh, nLow = 2) {
  return BOHR_EV * (1 / (nLow * nLow) - 1 / (nHigh * nHigh));
}

export function bohrLambdaNm(nHigh, nLow = 2) {
  return HC_EV_NM / bohrDeltaE(nHigh, nLow);
}

export function velocityNonRelKms(z) {
  return z * C_KMS;
}

export function velocityRelKms(z) {
  const zp = 1 + z;
  const beta = (zp * zp - 1) / (zp * zp + 1);
  return beta * C_KMS;
}

export function formatVelocityReadout(z) {
  const v = velocityNonRelKms(z);
  const primary = Math.round(v).toLocaleString("en-US") + " km/s";
  if (Math.abs(z) > 0.05) {
    const vr = Math.round(velocityRelKms(z));
    return primary + " (v_rel = " + vr.toLocaleString("en-US") + " km/s)";
  }
  return primary;
}

export function lowZWarning(z) {
  if (Math.abs(z) > 0.05) return "Low-z approx: v ~ z c differs from relativistic v_rel for |z| > 0.05";
  return "";
}

export function dopplerBadge(z) {
  if (z < 0) return { label: "<< BLUE (z = " + z.toFixed(3) + ")", color: "#56B4E9" };
  if (z > 0) return { label: "RED >> (z = +" + z.toFixed(3) + ")", color: "#E69F00" };
  return { label: "REST FRAME (z = 0)", color: "#94A3B8" };
}

export function gratingAngle(nm, nm0 = 380, nm1 = 750, halfFanDeg = 18) {
  const t = (nm - nm0) / (nm1 - nm0);
  return -halfFanDeg + t * 2 * halfFanDeg;
}

export function prismAngle(nm, nm0 = 380, nm1 = 750, halfFanDeg = 18) {
  // Glass prism: violet (short lambda) bends MORE than red. Reverse the fan.
  return -gratingAngle(nm, nm0, nm1, halfFanDeg);
}

export function dispersionAngle(nm, opticType) {
  return opticType === "prism" ? prismAngle(nm) : gratingAngle(nm);
}

export function defaultState() {
  return {
    mode: "continuous",
    opticType: "grating",
    T: T_SUN,
    element1: "H",
    element2: "Na",
    colDensity: 55,
    gasTemp: 40,
    z: 0,
    axis: "nm",
    zoom: "full",
    mystery: null,
    viewIndex: 0,
    cursorNm: 550,
    equationsOpen: false,
    lampOn: true,
    chamberIn: false,
    bohrN: 3,
  };
}

export function newMystery(rng = Math.random) {
  const Ts = [3500, 4500, 5778, 7500, 10000];
  const keys = Object.keys(ELEMENTS);
  const T = Ts[Math.floor(rng() * Ts.length)];
  const g1 = keys[Math.floor(rng() * keys.length)];
  const g2 = keys[Math.floor(rng() * keys.length)];
  const gases = g2 !== g1 && rng() > 0.4 ? [g1, g2] : [g1];
  return { T, gases };
}

export function zoomRange(zoom) {
  return { full: [380, 750], blue: [380, 500], red: [500, 750], halpha: [620, 690] }[zoom] || [380, 750];
}
