// Planet Forge shared color sampler. The per-pixel shading the 2D renderer (pf-render.js) and the 3D voxel builder
// (pf-voxel.js) both use: hash noise, ordered Bayer 8x8 dithering, the stepped 5-level light ramp, Leo's texture functions
// and the Section 13 thermal look. Pure: no DOM, no canvas, no three.js. Moved here verbatim from pf-render.js, so the 2D
// picture is unchanged (tests/planet-forge-vr.test.mjs holds golden hashes taken before the move).
import { PALETTE } from "./pf-palette.js?v=20261211c";
import { tint as thermTint } from "./pf-env.js?v=20261211c";

const B8 = PALETTE.bayer_8x8;
export const thr = (x, y, s = 0) => (B8[y & 7][(x + s) & 7] + 0.5) / 64;
export const dither = (x, y, v, s = 0) => v > thr(x, y, s);

export function hex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
export const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
export const TAU = Math.PI * 2;

// value noise on an integer lattice (hash based, no tables)
export function h2(x, y) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
export function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
export const fbm = (x, y) => 0.6 * vn(x, y) + 0.3 * vn(x * 2.1 + 5, y * 2.1 + 3) + 0.1 * vn(x * 4.3, y * 4.3 + 9);

const UI = PALETTE.ui;
export const VOID = hex(UI.void), WHITE = [255, 255, 255];
export const LEVELS = [0.22, 0.42, 0.64, 0.84, 1.0];
// A texture function sets TEX.emis for glowing pixels (lava, hot cracks); the shader reads it right after the call.
export const TEX = { emis: false };
export const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const modp = (n, m) => ((n % m) + m) % m;
export const S13 = PALETTE.section13_ramps; // Leo's Section 13 ramps (art/palette.json)
export const LAVA = [S13.lava_crust[1], ...S13.lava.slice(1)].map(hex);

// Section 13 thermal look. T = { tint, day, night, lava, locked } or null (set per frame by the caller).
// tint/day/night = [rgb, alpha] from the 8-stop ramp; day/night split the body at the terminator when tidally locked.
export function thermal(T, x, y, col, nx, ny, nz, L, f, lon, lat) {
  if (!T) return col;
  const sun = nx * L[0] + ny * L[1] + nz * L[2];
  let tt = T.tint;
  if (T.day) tt = dither(x, y, clamp01((sun + 0.1) / 0.2)) ? T.day : T.night; // stepped, dithered terminator
  if (tt && tt[1] > 0) col = mix(col, tt[0], tt[1]);
  if (T.lava && sun > 0.45) { // molten patch around the substellar point, day side only
    const n = vn(lon * 5 + 11, lat * 7) * 0.6 + vn(lon * 11, lat * 13 + 4) * 0.4, edge = 0.62 - (sun - 0.45) * 0.9;
    if (n > edge) col = LAVA[Math.min(3, 1 + ((((x >> 1) + (y >> 1) + (f >> 1)) & 3) === 0 ? 2 : n > edge + 0.12 ? 1 : 0))];
    else if (n > edge - 0.05 && dither(x, y, 0.5, f & 3)) col = LAVA[0];
  }
  return col;
}

// The thermal look for a planet's environment (pf-env.js environment()), or null for stars and remnants.
export function thermOf(env) {
  const rgbA = (t) => (t ? [hex(t[0]), t[1]] : null);
  if (env && (env.kind === "SOLID" || env.kind === "ENVELOPE") && env.tint) {
    const dn = env.cue ? [env.cue.Tday, env.cue.Tnight] : env.dayNight;
    return { tint: rgbA(env.tint), locked: !!env.locked, day: dn ? rgbA(thermTint(dn[0])) : null, night: dn ? rgbA(thermTint(dn[1])) : null,
      lava: !!(env.cue && env.cue.daysideLava && env.surface !== "Lava") };
  }
  if (env && env.locked && env.kind === "ENVELOPE") return { tint: null, locked: true }; // brown dwarf: no tint, still locked
  return null;
}

// Stepped light: lam 0..1 picks one of the 5 LEVELS, the step between two levels is Bayer-dithered at (x, y).
// The brightest step takes a touch of the host star's tint. Emissive pixels skip the ramp.
export function shade(x, y, base, lam, tint, emis = false) {
  const lv = lam * (LEVELS.length - 1);
  let k = Math.floor(lv); if (k < LEVELS.length - 1 && dither(x, y, lv - k)) k++;
  let col = emis ? base : mix(VOID, base, LEVELS[k]);
  if (!emis && k === LEVELS.length - 1) col = mix(col, tint, 0.12);
  return col;
}

// One sample of a lit, textured sphere. (nx, ny, nz) is the unit normal with y down and z toward the viewer, rot the
// stepped spin, L the light vector, (x, y) the integer cell used for dithering (a pixel in 2D, a voxel in 3D).
export function sphereColor(x, y, nx, ny, nz, rot, L, tint, f, texFn, therm) {
  return sphereColorAt(x, y, nx, ny, nz, Math.asin(Math.max(-1, Math.min(1, ny))), Math.atan2(nx, nz), rot, L, tint, f, texFn, therm);
}
// The same sample with the normal's latitude and unspun longitude already known (the voxel shells cache them).
export function sphereColorAt(x, y, nx, ny, nz, lat, lon0, rot, L, tint, f, texFn, therm) {
  const lon = lon0 + rot;
  TEX.emis = false;
  const base = texFn(lon, lat, nx, ny, nz);
  const lam = clamp01(nx * L[0] + ny * L[1] + nz * L[2]);
  return thermal(therm, x, y, shade(x, y, base, lam, tint, TEX.emis), nx, ny, nz, L, f, lon - rot, lat);
}

// texture functions: (lon, lat) on the rotating sphere -> color. f is the frame, sd a per-world seed.
export const leoTex = (tex, R5, acc, sd, look) => (lon, lat) => {
  if (!tex) return R5[2];
  const tx = modp(Math.floor((lon / TAU) * tex.w * 1.5) + (sd % tex.w), tex.w), ty = modp(Math.floor((lat / Math.PI + 0.5) * tex.h * 1.2), tex.h), ti = ty * tex.w + tx, k = tex.idx[ti];
  if (k <= 4) return R5[k];
  const c = [tex.rgb[ti * 4], tex.rgb[ti * 4 + 1], tex.rgb[ti * 4 + 2]];
  if (look === "volcanic") TEX.emis = true;
  return acc ? acc[Math.max(0, Math.min(4, Math.round((lum(c) / 255) * 4)))] : c;
};
export const gasTex = (R5, storm, sd, f, hazy) => (lon, lat) => {
  const lonS = lon + f * 0.018 * Math.cos(lat * 2.6);
  const w = 0.35 * Math.sin(lonS * 3 + lat * 7 + sd) + 0.2 * Math.sin(lonS * 5 - lat * 11 + 1.3);
  const t = Math.sin(lat * (hazy ? 7 : 11) + w * 2) * (1 - hazy * 0.55) + (vn(lonS * 6 + sd, lat * 16) - 0.5) * (0.7 - hazy * 0.35);
  const idx = Math.max(0, Math.min(4, Math.floor((t * 0.5 + 0.5) * 4.999)));
  if (!hazy) {
    const a = wrapA(lonS - 0.4), e = (a / 0.55) ** 2 + ((lat + 0.38) / 0.2) ** 2;
    if (e < 1) return e < 0.28 ? storm[2] : e < 0.7 ? storm[1] : storm[0];
  } else {
    if (vn(lonS * 3 + sd, lat * 20) > 0.8) return R5[4];                   // thin storm wisps
    const a = wrapA(lonS + 1.2), e = (a / 0.4) ** 2 + ((lat - 0.3) / 0.13) ** 2;
    if (e < 1) return e < 0.5 ? R5[0] : R5[1];                              // a dark spot
  }
  return R5[idx];
};
export const icyTex = (R5, crack, sd) => (lon, lat) => {
  const n = fbm(lon * 3 + sd, lat * 5), idx = n > 0.62 ? 4 : n > 0.5 ? 3 : n > 0.38 ? 2 : 1;
  if (Math.abs(vn(lon * 4 + sd, lat * 8) - 0.5) < 0.022 || Math.abs(vn(lon * 9 + 7, lat * 14 + 3) - 0.5) < 0.016) return crack;
  return R5[idx];
};
export const ironTex = (R5, acc, sd, look) => (lon, lat) => {
  const gx = lon * 3.2, gy = lat * 3.2, cx0 = Math.floor(gx), cy0 = Math.floor(gy);
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const ci = cx0 + i, cj = cy0 + j;
    if (h2(ci + sd, cj) > 0.55) continue;
    const ox = ci + 0.2 + 0.6 * h2(ci, cj + 9), oy = cj + 0.2 + 0.6 * h2(ci + 5, cj), rad = 0.18 + 0.28 * h2(ci + 2, cj + 3), d = Math.hypot(gx - ox, gy - oy);
    if (d < rad) { const t = d / rad; return t > 0.75 ? R5[4] : t < 0.5 ? R5[0] : R5[1]; }
  }
  const n = fbm(lon * 3 + sd, lat * 5);
  if (look === "volcanic" && Math.abs(vn(lon * 5 + sd, lat * 8) - 0.5) < 0.03) { TEX.emis = true; return hex("#FF7A2A"); }
  if (look === "icy" && (Math.abs(lat) > 1.1 || n > 0.72)) return R5[4];
  if (acc && vn(lon * 2.2 + sd + 10, lat * 3.5) > 0.66) return acc[n > 0.55 ? 3 : n > 0.4 ? 2 : 1];
  if (Math.sin(lat * 45 + n * 6) > 0.93) return R5[4];
  return R5[n > 0.6 ? 3 : n > 0.4 ? 2 : 1];
};

export function texFor(kind, style, pal, sd, f, textures) {
  const R5 = pal.ramp.map(hex), acc = pal.accents ? pal.accents.map(hex) : null, look = style.look;
  const storm = (pal.storm || [pal.ramp[0], pal.ramp[2], pal.ramp[4]]).map(hex);
  const crack = pal.crack ? hex(pal.crack) : R5[1];
  const tex = textures && textures[look];
  switch (kind) {
    case "gas-giant": return gasTex(R5, storm, sd, f, 0);
    case "ice-giant": return look === "gaseous" ? gasTex(R5, storm, sd, f, 0.45) : gasTex(R5, storm, sd, f, 1);
    case "mini-neptune": return look === "oceanic" ? leoTex(tex, R5, acc, sd, look) : look === "icy" ? icyTex(R5, crack, sd) : gasTex(R5, storm, sd, f, 0.7);
    case "icy-world": return look === "icy" ? icyTex(R5, crack, sd) : leoTex(tex, R5, acc, sd, look);
    case "iron-rich": return ironTex(R5, acc, sd, look);
    default: return leoTex(tex, R5, acc, sd, look);
  }
}
