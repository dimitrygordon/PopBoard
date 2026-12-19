// Pure P-T field geometry for the Rock Cycle lab. No DOM.
// Depth-to-pressure uses rho = 2800 kg/m^3 and g = 9.8 m/s^2.

export const RHO_KG_M3 = 2800;
export const G_M_S2 = 9.8;
export const GRADIENT_PA_PER_M = RHO_KG_M3 * G_M_S2; // 27440
export const GRADIENT_MPA_PER_KM = 27.44;
export const GRADIENT_GPA_PER_KM = 0.02744;
export const KBAR_PER_GPA = 10; // 1 kbar = 0.1 GPa, so 1 GPa = 10 kbar
export const T_MIN_C = 20;
export const T_MAX_C = 1300;
export const DEPTH_MIN_KM = 0;
export const DEPTH_MAX_KM = 40;
export const DIAGRAM_LABEL = "Simplified teaching diagram";

export const GEOTHERM_COPY =
  "Typical continental geotherm: temperature rises by about 25 degrees C per kilometer near the surface and curves more gently deeper in the crust, staying below melting under normal conditions.";

export const MELT_COPY =
  "Partial melting starts at the solidus line and becomes completely molten above the liquidus line. Adding water lowers the melting temperature by hundreds of degrees.";

export const MANTLE_COPY =
  "Magma forms by partial melting in small zones. The mantle is solid rock, not a magma ocean.";

export const NOT_TYPICAL_CAPTION = "Too cold for this depth in Earth's crust";

export const FIELD = Object.freeze({
  MELT: "MELT / MAGMA",
  PARTIAL: "PARTIAL MELT",
  SURFACE: "SURFACE / SHALLOW",
  DIAGENESIS: "DIAGENESIS",
  NOT_TYPICAL: "NOT TYPICAL ON EARTH",
  CONTACT: "CONTACT (LOW P, HIGH T)",
  LOW: "LOW GRADE",
  MEDIUM: "MEDIUM GRADE",
  HIGH: "HIGH GRADE",
});

export const COMPOSITIONS = Object.freeze(["felsic", "intermediate", "mafic"]);

export function clamp(n, lo, hi) {
  const x = Number(n);
  if (!Number.isFinite(x)) return lo;
  return Math.min(hi, Math.max(lo, x));
}

export function pressureGPa(depthKm) {
  return clamp(depthKm, DEPTH_MIN_KM, DEPTH_MAX_KM) * GRADIENT_GPA_PER_KM;
}

export function pressureMPa(depthKm) {
  return clamp(depthKm, DEPTH_MIN_KM, DEPTH_MAX_KM) * GRADIENT_MPA_PER_KM;
}

export function pressureKbar(depthKm) {
  return pressureGPa(depthKm) * KBAR_PER_GPA;
}

export function depthKmFromPressureGPa(pGPa) {
  return Number(pGPa) / GRADIENT_GPA_PER_KM;
}

export function formatGPa3(gpa) {
  return Number(gpa.toFixed(3));
}

export function formatKbar3(kbar) {
  return Number(kbar.toFixed(2));
}

export function pressureBenchmarks() {
  return [10, 20, 35, 40].map((z) => {
    const gpa = pressureGPa(z);
    const kbar = pressureKbar(z);
    return {
      depthKm: z,
      gpa,
      kbar,
      gpa3: formatGPa3(gpa),
      kbar3: formatKbar3(kbar),
    };
  });
}

/** Continental geotherm: T_geo(z) = 15 + 25 z - 0.25 z^2, z in km, T in C. */
export function geothermC(depthKm) {
  const z = clamp(depthKm, DEPTH_MIN_KM, DEPTH_MAX_KM);
  return 15 + 25 * z - 0.25 * z * z;
}

export function geothermBenchmarks() {
  return [0, 10, 20, 35, 40].map((z) => ({ depthKm: z, tempC: geothermC(z) }));
}

export function solidusC(composition, water, pressureGPaValue) {
  const P = Math.max(0, Number(pressureGPaValue) || 0);
  const wet = !!water;
  if (composition === "mafic") {
    return wet ? 820 + 180 * Math.exp(-P / 0.30) : 1100 + 110 * P;
  }
  if (composition === "intermediate") {
    return wet ? 680 + 160 * Math.exp(-P / 0.25) : 1000 + 60 * P;
  }
  return wet ? 615 + 185 * Math.exp(-P / 0.22) : 950 + 60 * P;
}

export function liquidusOffsetC(composition) {
  return composition === "mafic" ? 120 : 150;
}

export function liquidusC(composition, water, pressureGPaValue) {
  return solidusC(composition, water, pressureGPaValue) + liquidusOffsetC(composition);
}

export function meltState(tempC, composition, water, depthKm) {
  const P = pressureGPa(depthKm);
  const Ts = solidusC(composition, water, P);
  const Tl = liquidusC(composition, water, P);
  const T = Number(tempC);
  if (T >= Tl) return FIELD.MELT;
  if (T >= Ts) return FIELD.PARTIAL;
  return "SOLID";
}

/**
 * Exhaustive non-overlapping P-T partition.
 * Precedence is deterministic over T in [20, 1300] C and depth in [0, 40] km.
 */
export function lookupField({ tempC, depthKm, composition = "felsic", water = true } = {}) {
  const T = clamp(tempC, T_MIN_C, T_MAX_C);
  const z = clamp(depthKm, DEPTH_MIN_KM, DEPTH_MAX_KM);
  const P = pressureGPa(z);
  const Ts = solidusC(composition, water, P);
  const Tl = liquidusC(composition, water, P);

  if (T >= Tl) return FIELD.MELT;
  if (T >= Ts) return FIELD.PARTIAL;
  if (z <= 1 && T < 200) return FIELD.SURFACE;
  if (T < 200 && z <= 10) return FIELD.DIAGENESIS;
  if (T < 200 && z > 10) return FIELD.NOT_TYPICAL;
  if (T >= 200 && z <= 10) return FIELD.CONTACT;
  if (T >= 200 && z > 10) {
    if (T < 350) return FIELD.LOW;
    if (T < 550) return FIELD.MEDIUM;
    if (T < Ts) return FIELD.HIGH;
  }
  return FIELD.HIGH;
}

export function sampleCurve(fn, steps = 40) {
  const out = [];
  for (let i = 0; i <= steps; i++) {
    const z = (DEPTH_MAX_KM * i) / steps;
    out.push({ depthKm: z, tempC: fn(z), pressureGPa: pressureGPa(z) });
  }
  return out;
}

export function geothermCurve(steps = 40) {
  return sampleCurve((z) => geothermC(z), steps);
}

export function solidusCurve(composition, water, steps = 40) {
  return sampleCurve((z) => solidusC(composition, water, pressureGPa(z)), steps);
}

export function liquidusCurve(composition, water, steps = 40) {
  return sampleCurve((z) => liquidusC(composition, water, pressureGPa(z)), steps);
}

export function geothermStaysBelowWetFelsicSolidus() {
  for (let z = 0; z <= DEPTH_MAX_KM; z += 0.25) {
    const Tgeo = geothermC(z);
    const Ts = solidusC("felsic", true, pressureGPa(z));
    if (!(Tgeo < Ts)) return false;
  }
  return true;
}

export function diagramPoint(tempC, depthKm, width, height, pad = 36) {
  const T = clamp(tempC, T_MIN_C, T_MAX_C);
  const z = clamp(depthKm, DEPTH_MIN_KM, DEPTH_MAX_KM);
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const x = pad + ((T - T_MIN_C) / (T_MAX_C - T_MIN_C)) * innerW;
  const y = pad + (z / DEPTH_MAX_KM) * innerH;
  return { x, y };
}

export function diagramInverse(x, y, width, height, pad = 36) {
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;
  const T = T_MIN_C + ((x - pad) / innerW) * (T_MAX_C - T_MIN_C);
  const z = ((y - pad) / innerH) * DEPTH_MAX_KM;
  return {
    tempC: clamp(T, T_MIN_C, T_MAX_C),
    depthKm: clamp(z, DEPTH_MIN_KM, DEPTH_MAX_KM),
  };
}

export function fieldColor(field) {
  switch (field) {
    case FIELD.MELT: return "#E69F00";
    case FIELD.PARTIAL: return "#E6B84C";
    case FIELD.SURFACE: return "#F0E442";
    case FIELD.DIAGENESIS: return "#56B4E9";
    case FIELD.NOT_TYPICAL: return "#7B8794";
    case FIELD.CONTACT: return "#D55E00";
    case FIELD.LOW: return "#CC79A7";
    case FIELD.MEDIUM: return "#0072B2";
    case FIELD.HIGH: return "#009E73";
    default: return "#94A3B8";
  }
}
