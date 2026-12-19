// Optics VR bench helpers. Pure functions, no DOM. Physics stays in optics-physics.js.
import {
  BENCH, IMAGE_CAP, imageDistance, imageInfo, magnification, principalRays
} from "../optics-physics.js";

export const RAIL_M_PER_CM = 0.008;
export const RAY_M_PER_CM = 0.025;
export const VERTICAL_SCALE = 2.0;
export const LENS_APERTURE_CM = BENCH.lensHalf * 2;
export const HALF_LENS_FLUX = 0.5;

export const DISCLAIMERS = Object.freeze([
  "PARAXIAL THIN-ELEMENT MODEL: Lenses and curved mirrors are ideal thin elements (t2 = t - y/f) with zero spherical or chromatic aberration.",
  "BENCH SCALE: Vertical object/image height is scaled 2x relative to horizontal rail distance for 3D clarity; all cm and magnification readouts are exact.",
  "FAR IMAGES: When |d_i| > 150 cm (object near F), rays are nearly parallel and image distance is reported as very far away."
]);

export function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

export function signedF(kind, fAbs) {
  return kind === "diverging" || kind === "convex" ? -Math.abs(fAbs) : Math.abs(fAbs);
}

export function benchXFromCm(cm, originX = 0) {
  return originX + cm * RAIL_M_PER_CM;
}

export function benchYFromCm(cm) {
  return cm * RAIL_M_PER_CM * VERTICAL_SCALE;
}

export function objectHeightM() {
  return benchYFromCm(BENCH.objH);
}

/** Collected flux after the optional half-lens shutter. Height is never clipped. */
export function collectedFlux(halfBlocked) {
  return halfBlocked ? HALF_LENS_FLUX : 1;
}

export function imageHeightCm(f, dObj, halfBlocked = false) {
  const im = imageInfo(f, dObj, BENCH.objH);
  return { height: im.height, flux: collectedFlux(halfBlocked), clipped: false };
}

/**
 * Geometric circle-of-confusion blur radius on a screen at X_screen.
 * r_blur = (D / 2) * |X_screen - d_i| / d_i
 * Distances are in cm. Virtual or far images never form a sharp screen image.
 */
export function screenBlurRadius(dObj, di, screenX, aperture = LENS_APERTURE_CM) {
  if (!isFinite(di) || di <= 0) return aperture / 2;
  return (aperture / 2) * Math.abs(screenX - di) / di;
}

export function screenImageSharp(dObj, di, screenX, tolCm = 0.4) {
  return isFinite(di) && di > 0 && Math.abs(screenX - di) <= tolCm;
}

/** Seven-ray fan from the candle tip through the lens aperture. */
export function rayFan(f, dObj, h = BENCH.objH, count = 7, half = BENCH.lensHalf) {
  const rays = [];
  for (let i = 0; i < count; i++) {
    const y = -half + (2 * half * i) / (count - 1);
    const t = (y - h) / dObj;
    rays.push({ t, y, t2: t - y / f, blocked: false });
  }
  return rays;
}

export function applyHalfLensBlock(rays, halfBlocked) {
  if (!halfBlocked) return rays.map((r) => ({ ...r, blocked: false }));
  return rays.map((r) => ({ ...r, blocked: r.y > 1e-9 }));
}

export function principalRaySet(f, dObj, h = BENCH.objH) {
  return principalRays(f, dObj, h);
}

export function imageReadout(f, dObj) {
  const im = imageInfo(f, dObj, BENCH.objH);
  const di = imageDistance(f, dObj);
  return {
    di,
    far: !isFinite(di) || Math.abs(di) > IMAGE_CAP,
    m: isFinite(di) ? magnification(dObj, di) : Infinity,
    real: im.real,
    upright: im.upright,
    size: im.size,
    height: im.height
  };
}

export function defaultOpticsState(query = "") {
  const p = new URLSearchParams(typeof query === "string" ? query : "");
  const raw = (p.get("mode") || "lenses").trim().toLowerCase();
  const aliases = {
    lenses: "lenses", lens: "lenses", mirrors: "mirrors", mirror: "mirrors",
    refraction: "refraction", refract: "refraction", tir: "tir",
    dispersion: "dispersion", prism: "dispersion", reflection: "reflection", reflect: "reflection"
  };
  const mode = aliases[raw] || "lenses";
  return {
    mode,
    kind: mode === "mirrors" ? "concave" : "converging",
    dObj: 35,
    f: 15,
    angle: mode === "dispersion" ? 50 : 40,
    mat: mode === "tir" ? "glass" : mode === "dispersion" ? "glass" : "water",
    top: "air",
    bottom: "water",
    halfBlocked: false,
    rayFan: false,
    screenX: 26.25,
    showC: false,
    equationsOpen: false,
    viewpoint: 0
  };
}
