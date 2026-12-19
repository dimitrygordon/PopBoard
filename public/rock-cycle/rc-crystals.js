// Cooling-rate to crystal-size analytic model. No DOM.
// Advisory 1: reported crystalSizeMm uses the unclamped analytic law.
// Only the rendered visual instance count is clamped (N_render <= 600).

export const D_REF_MM = 3;
export const T_REF_YEARS = 100000;
export const N_RENDER_MAX = 600;
export const SIZE_EXPONENT = 0.25;

export const COOLING = Object.freeze({
  QUENCH: "quench",
  VOLCANIC: "volcanic",
  SHALLOW: "shallow",
  DEEP: "deep",
});

export const COOLING_YEARS = Object.freeze({
  quench: 0,
  volcanic: T_REF_YEARS * Math.pow(0.2 / D_REF_MM, 1 / SIZE_EXPONENT),
  shallow: T_REF_YEARS * Math.pow(1.0 / D_REF_MM, 1 / SIZE_EXPONENT),
  deep: T_REF_YEARS,
});

export const SIZE_RANGES_MM = Object.freeze({
  quench: { min: 0, max: 0, texture: "glassy" },
  volcanic: { min: 0.05, max: 0.5, texture: "aphanitic" },
  shallow: { min: 0.5, max: 2, texture: "porphyritic" },
  deep: { min: 1, max: 10, typicalMin: 2, typicalMax: 5, texture: "phaneritic" },
});

export const PEGMATITE_NOTE =
  "Pegmatite has very large crystals. It forms from water-rich late fluids, not just from slow cooling.";

/** Unclamped analytic law: d(t_c) = d_ref * (t_c / t_ref)^0.25. Quench reports 0 mm. */
export function crystalSizeMm(coolingYears, { quench = false } = {}) {
  if (quench) return 0;
  const t = Number(coolingYears);
  if (!Number.isFinite(t) || t <= 0) return 0;
  return D_REF_MM * Math.pow(t / T_REF_YEARS, SIZE_EXPONENT);
}

export function coolingYearsFor(mode) {
  if (mode === COOLING.QUENCH) return 0;
  return COOLING_YEARS[mode] ?? COOLING_YEARS.deep;
}

export function crystalSizeForCooling(mode) {
  if (mode === COOLING.QUENCH) return 0;
  return crystalSizeMm(coolingYearsFor(mode));
}

export function textureForCooling(mode) {
  if (mode === COOLING.QUENCH) return "glassy";
  if (mode === COOLING.VOLCANIC) return "aphanitic";
  if (mode === COOLING.SHALLOW) return "porphyritic";
  return "phaneritic";
}

/** Visual instance count only. Never used to rewrite the reported millimetre size. */
export function renderCrystalCount(sizeMm) {
  const d = Number(sizeMm);
  if (!Number.isFinite(d) || d <= 0) return 0;
  const raw = Math.round(48 / d);
  return Math.max(8, Math.min(N_RENDER_MAX, raw));
}

export function microscopeGrainCount(cooling, sizeMm) {
  if (cooling === COOLING.QUENCH || !(Number(sizeMm) > 0)) return 0;
  return Math.max(6, Math.min(28, renderCrystalCount(sizeMm) || 8));
}

export const COOLING_TICKS = Object.freeze([
  { id: "quench", label: "Quench", years: 1 / (365.25 * 24 * 3600) },
  { id: "volcanic", label: "Volcanic", years: COOLING_YEARS.volcanic },
  { id: "shallow", label: "Shallow", years: COOLING_YEARS.shallow },
  { id: "deep", label: "Deep", years: COOLING_YEARS.deep },
]);

export function coolingFromYears(years) {
  const y = Math.max(1 / (365.25 * 24 * 3600), Number(years) || 0);
  if (y < COOLING_YEARS.volcanic * 0.2) return COOLING.QUENCH;
  if (y < (COOLING_YEARS.volcanic + COOLING_YEARS.shallow) / 2) return COOLING.VOLCANIC;
  if (y < (COOLING_YEARS.shallow + COOLING_YEARS.deep) / 2) return COOLING.SHALLOW;
  return COOLING.DEEP;
}

export function yearsFromSlider(t) {
  const u = Math.max(0, Math.min(1, Number(t) || 0));
  const minY = 1 / (365.25 * 24 * 3600);
  const maxY = 3e6;
  return minY * Math.pow(maxY / minY, u);
}

export function sliderFromYears(years) {
  const minY = 1 / (365.25 * 24 * 3600);
  const maxY = 3e6;
  const y = Math.max(minY, Math.min(maxY, Number(years) || minY));
  return Math.log(y / minY) / Math.log(maxY / minY);
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic nucleation and growth seed data for the microscope and VR cutaway. */
export function nucleationSeeds(count, seed = 17) {
  const n = Math.max(0, Math.min(N_RENDER_MAX, Math.floor(count) || 0));
  const rand = mulberry32(seed);
  const grains = [];
  for (let i = 0; i < n; i++) {
    grains.push({
      id: i,
      x: rand(),
      y: rand(),
      z: rand(),
      phase: rand() * Math.PI * 2,
      mineral: i % 4,
      growth: 0.35 + rand() * 0.65,
    });
  }
  return grains;
}

export function growthProgress(elapsedSec, coolingMode, { calm = false } = {}) {
  if (coolingMode === COOLING.QUENCH) return 1;
  const rate = coolingMode === COOLING.DEEP ? 0.18 : coolingMode === COOLING.SHALLOW ? 0.35 : 0.7;
  const t = Math.max(0, Number(elapsedSec) || 0);
  if (calm) return Math.min(1, Math.floor(t * 2) / 8);
  return Math.min(1, 1 - Math.exp(-rate * t));
}

export function sizeInRange(mode, sizeMm) {
  const r = SIZE_RANGES_MM[mode];
  if (!r) return false;
  if (mode === COOLING.QUENCH) return sizeMm === 0;
  return sizeMm >= r.min - 1e-9 && sizeMm <= r.max + 1e-9;
}
