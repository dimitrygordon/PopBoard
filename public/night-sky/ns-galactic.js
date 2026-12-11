// Night Sky: galactic coordinates and the procedural Milky Way map. Pure (no DOM, no three.js), node-testable.
//
// Frames
//   Equatorial J2000 (ICRS): the sky frame of ns-astro.js, v = (cos d cos a, cos d sin a, sin d).
//   Galactic (IAU 1958, as fixed on J2000): X to the Galactic Center (l 0, b 0), Y to l 90, Z to the north galactic pole.
// The rotation is built from the three J2000 numbers that define it (Hipparcos Vol. 1, section 1.5.3):
//   north galactic pole  RA 192.85948, Dec +27.12825
//   north celestial pole l 122.93192 (the galactic longitude of the NCP)
// The Milky Way is drawn as a texture in (l, b), so the sphere it is painted on needs only this one matrix to sit on
// the right constellations; the sky matrix of ns-astro.js then carries it with the stars (time, date and place).
import { DEG, RAD } from "./ns-astro.js";

export const NGP_RA_DEG = 192.85948, NGP_DEC_DEG = 27.12825, L_NCP_DEG = 122.93192;
export const GC_RA_DEG = 266.405, GC_DEC_DEG = -28.936; // reference values, used by the tests to check the matrix

const unit = (ra, dec) => [Math.cos(dec * DEG) * Math.cos(ra * DEG), Math.cos(dec * DEG) * Math.sin(ra * DEG), Math.sin(dec * DEG)];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const n = Math.hypot(a[0], a[1], a[2]); return [a[0] / n, a[1] / n, a[2] / n]; };

/** Equatorial J2000 unit vectors of the three galactic axes. Z is the pole. The NCP, seen from the pole, lies at
 *  longitude l_NCP, so X = cos(l) e - sin(l) (Z x e) and Y = sin(l) e + cos(l) (Z x e) with e the in-plane NCP direction. */
function galacticAxes() {
  const Z = unit(NGP_RA_DEG, NGP_DEC_DEG), ncp = [0, 0, 1];
  const k = dot(ncp, Z), e = norm([ncp[0] - k * Z[0], ncp[1] - k * Z[1], ncp[2] - k * Z[2]]), f = cross(Z, e);
  const c = Math.cos(L_NCP_DEG * DEG), s = Math.sin(L_NCP_DEG * DEG);
  const X = [c * e[0] - s * f[0], c * e[1] - s * f[1], c * e[2] - s * f[2]];
  const Y = [s * e[0] + c * f[0], s * e[1] + c * f[1], s * e[2] + c * f[2]];
  return { X, Y, Z };
}
const AX = galacticAxes();
/** Row-major 3x3: v_galactic = GAL_FROM_EQ * v_equatorial(J2000). */
export const GAL_FROM_EQ = [...AX.X, ...AX.Y, ...AX.Z];
/** Row-major 3x3: v_equatorial(J2000) = EQ_FROM_GAL * v_galactic. The matrix the Milky Way mesh wears inside skyGroup. */
export const EQ_FROM_GAL = [AX.X[0], AX.Y[0], AX.Z[0], AX.X[1], AX.Y[1], AX.Z[1], AX.X[2], AX.Y[2], AX.Z[2]];

const mulV = (m, v) => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const mod = (x, m) => ((x % m) + m) % m;

/** J2000 RA/Dec (degrees) to galactic l in [0, 360) and b in [-90, 90]. */
export function equatorialToGalactic(raDeg, decDeg) {
  const g = mulV(GAL_FROM_EQ, unit(raDeg, decDeg));
  return { l: mod(Math.atan2(g[1], g[0]) * RAD, 360), b: Math.asin(Math.max(-1, Math.min(1, g[2]))) * RAD };
}
/** Galactic l, b (degrees) to J2000 RA in [0, 360) and Dec. */
export function galacticToEquatorial(lDeg, bDeg) {
  const v = mulV(EQ_FROM_GAL, unit(lDeg, bDeg));
  return { ra: mod(Math.atan2(v[1], v[0]) * RAD, 360), dec: Math.asin(Math.max(-1, Math.min(1, v[2]))) * RAD };
}

// ---------------------------------------------------------------------------------------------------------------
// The map. An artist's model of the naked-eye Milky Way in (l, b), with features at their real galactic positions.
// It is not a photograph: it is a smooth band whose brightness along the plane follows the well known pattern
// (Sagittarius, Scutum, Cygnus and Carina star clouds bright, the anticenter faint), with a warm central bulge, the
// Great Rift and the Coalsack as dust, a few pink emission nebulae, and organic patchiness from periodic noise.
// ---------------------------------------------------------------------------------------------------------------
export const MW_MAP = { width: 1536, height: 384, bMax: 40 };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const wrap180 = (l) => mod(l + 180, 360) - 180;
const gauss = (x, s) => Math.exp(-(x * x) / (2 * s * s));

// Lattice value noise, periodic in l so the map has no seam at l = 0 / 360 (the Galactic Center).
function hash(ix, iy, seed) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, y, nx, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const x0 = mod(ix, nx), x1 = mod(ix + 1, nx);
  const a = hash(x0, iy, seed), b = hash(x1, iy, seed), c = hash(x0, iy + 1, seed), d = hash(x1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const AMPS = [0.5, 0.26, 0.14, 0.07, 0.03];
/** Fractal noise in [0, 1], stretched along the plane: base cells are 6 deg of l by 3 deg of b. */
function fbm(l, b, seed, octaves = 5) {
  let n = 0, tot = 0;
  for (let k = 0; k < octaves; k++) {
    const f = 1 << k;
    n += AMPS[k] * vnoise(l / 360 * 60 * f, (b + 60) / 3 * f, 60 * f, seed + k * 17); tot += AMPS[k];
  }
  return n / tot;
}

// Brightness along the plane (relative surface brightness of the naked-eye band at b = 0), l in degrees.
const LON_PROFILE = [[0, 1.0], [10, 0.95], [20, 0.88], [30, 0.78], [40, 0.62], [50, 0.58], [60, 0.58], [70, 0.68], [80, 0.78], [90, 0.52], [100, 0.4],
  [110, 0.32], [120, 0.3], [130, 0.28], [140, 0.3], [150, 0.22], [160, 0.16], [180, 0.12], [200, 0.13], [210, 0.15], [220, 0.17], [230, 0.19],
  [240, 0.23], [250, 0.3], [260, 0.36], [270, 0.42], [280, 0.52], [288, 0.72], [295, 0.7], [301, 0.76], [310, 0.7], [320, 0.7], [330, 0.82], [340, 0.92], [350, 1.0], [360, 1.0]];
function lonProfile(l) {
  l = mod(l, 360);
  let i = 1; while (i < LON_PROFILE.length - 1 && LON_PROFILE[i][0] < l) i++;
  const [l0, v0] = LON_PROFILE[i - 1], [l1, v1] = LON_PROFILE[i];
  const t = (l - l0) / (l1 - l0), s = t * t * (3 - 2 * t);
  return v0 + (v1 - v0) * s;
}
// Bright star clouds and dark clouds: [l, b, sigma_l, sigma_b, amount]
const STAR_CLOUDS = [[4, -1.5, 6, 3, 0.5], [26, -0.5, 5, 2.5, 0.45], [76, 1.0, 7, 3, 0.3], [287, -0.8, 6, 2.6, 0.38], [301, 0.5, 5, 2.6, 0.3], [335, -1.0, 7, 2.8, 0.3], [135, -3, 5, 2.2, 0.1], [212, -1.5, 7, 3, 0.07]];
const DARK_CLOUDS = [[303, 1.0, 3.2, 3.0, 0.92], [353, 16.5, 5, 5, 0.38], [338, 15, 5, 4, 0.22], [108, 14, 8, 6, 0.25], [302, -9, 3, 4, 0.3], [172, -15, 7, 5, 0.3], [0.5, 4.8, 3.5, 2.6, 0.5]];
// The Great Rift ribbon, by wrapped longitude: [l, b of the lane, half width, depth]. Cygnus to Aquila to Ophiuchus and on past Scorpius to Centaurus.
const RIFT = [[-62, 1.2, 2.5, 0], [-58, 1.2, 2.5, 0.25], [-40, 0.8, 2.5, 0.3], [-28, 0.8, 3, 0.38], [-20, 3, 4, 0.3], [-10, 6, 4.5, 0.45], [0, 5.8, 4.5, 0.6], [10, 4.8, 3.8, 0.65],
  [20, 3.2, 3.5, 0.6], [30, 2, 3.2, 0.65], [42, 1, 2.8, 0.85], [55, 0.6, 2.4, 0.92], [70, 0.5, 2.4, 0.92], [82, 0.6, 2.1, 0.7], [88, 0.5, 2, 0]];
function riftAt(lw) {
  if (lw <= RIFT[0][0] || lw >= RIFT[RIFT.length - 1][0]) return null;
  let i = 1; while (RIFT[i][0] < lw) i++;
  const a = RIFT[i - 1], c = RIFT[i], t = (lw - a[0]) / (c[0] - a[0]);
  return { b: a[1] + (c[1] - a[1]) * t, w: a[2] + (c[2] - a[2]) * t, d: a[3] + (c[3] - a[3]) * t };
}
// Pink emission nebulae: [l, b, sigma_l, sigma_b, r, g, bl, amount]
const EMISSION = [[287.6, -0.7, 2.5, 2, 1, 0.45, 0.5, 0.3], [6, -1.2, 1.7, 1.4, 1, 0.5, 0.55, 0.22], [85, -0.5, 2.2, 1.8, 1, 0.42, 0.5, 0.2], [206.3, -2.1, 2, 2, 1, 0.45, 0.5, 0.12],
  [209, -19, 3, 4, 1, 0.5, 0.6, 0.12], [20.9, -0.7, 1.4, 1.2, 1, 0.45, 0.55, 0.12]];

/** Dust transmission in (0, 1] at (l, b): 1 is clear, small is the dark lane. detail adds the noisy ragged edges. */
export function dustTransmission(l, b, detail = true) {
  const lw = wrap180(l);
  const bw = detail ? b + 2.4 * (fbm(l, b, 71, 3) - 0.5) * 2 : b;
  let d = 0;
  const r = riftAt(lw);
  if (r) {
    let depth = r.d;
    if (detail) depth *= 0.55 + 0.75 * fbm(l + 40, b, 53, 4); // patchy: the lane breaks into clouds
    d += depth * gauss(bw - r.b, r.w);
  }
  for (const [cl, cb, sl, sb, a] of DARK_CLOUDS) d += a * gauss(wrap180(l - cl), sl) * gauss(bw - cb, sb);
  return 1 - Math.min(0.94, d);
}

/** Linear sky brightness at (l, b), about 0 to 1.6. detail false returns the smooth model (noise free) for tests. */
export function milkyWayBrightness(l, b, detail = true) {
  const lw = wrap180(l), bulge = gauss(lw, 32);
  const h = 4.6 + 2.8 * bulge, b0 = -1.0 * bulge;
  const dy = Math.abs(b - b0) / h;
  const vert = Math.exp(-Math.pow(dy, 1.25));
  let I = lonProfile(l) * vert;
  I += 0.9 * gauss(lw, 10) * gauss(b - b0, 5.5);                       // central bulge
  for (const [cl, cb, sl, sb, a] of STAR_CLOUDS) I += a * gauss(wrap180(l - cl), sl) * gauss(b - cb, sb);
  if (I < 0.002) return 0;
  if (detail) I *= 0.5 + 1.0 * fbm(l, b, 11, 5);                       // star-cloud patchiness along the plane
  I *= dustTransmission(l, b, detail);
  // soft fade at the top and bottom of the map so the strip has no edge
  return I * (1 - smooth(MW_MAP.bMax - 12, MW_MAP.bMax, Math.abs(b)));
}

const COOL = [0.72, 0.80, 1.0], WARM = [1.0, 0.84, 0.62];
/** Display colour [r, g, b] in 0..1 for (l, b): warm and rich toward the Galactic Center, cooler toward the anticenter. */
export function milkyWayRGB(l, b, detail = true) {
  const I = milkyWayBrightness(l, b, detail);
  const lw = wrap180(l);
  const warm = Math.min(1, gauss(lw, 42) * 1.25) * (0.55 + 0.45 * gauss(b, 9));
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) out[c] = COOL[c] + (WARM[c] - COOL[c]) * warm;
  const x = 1 - Math.exp(-1.35 * I), V = Math.pow(x, 1.3) * 0.68;
  const t = dustTransmission(l, b, detail);
  for (let c = 0; c < 3; c++) out[c] *= V;
  for (const [el, eb, sl, sb, r, g, bl, a] of EMISSION) {
    const w = a * gauss(wrap180(l - el), sl) * gauss(b - eb, sb) * (0.35 + 0.65 * t);
    out[0] += r * w * 0.5; out[1] += g * w * 0.5; out[2] += bl * w * 0.5;
  }
  return out;
}

/** Row-by-row map builder, so a headset can spread the cost over several frames. pixels is RGBA8, row 0 is b = -bMax. */
export function createMilkyWayBuilder({ width = MW_MAP.width, height = MW_MAP.height, bMax = MW_MAP.bMax } = {}) {
  const pixels = new Uint8Array(width * height * 4);
  let row = 0;
  return {
    width, height, pixels,
    get rowsDone() { return row; },
    get done() { return row >= height; },
    /** Build up to n more rows. Returns true when the map is complete. */
    step(n = 8) {
      const end = Math.min(height, row + n);
      for (; row < end; row++) {
        const b = -bMax + ((row + 0.5) / height) * 2 * bMax;
        for (let x = 0; x < width; x++) {
          const l = ((x + 0.5) / width) * 360;
          const c = milkyWayRGB(l, b);
          const g = 0.88 + 0.24 * hash(x, row, 5);                       // unresolved starlight: fine grain
          const dither = hash(x, row, 9) - 0.5;                           // breaks 8-bit banding in the dim gradients
          const o = (row * width + x) * 4;
          for (let k = 0; k < 3; k++) pixels[o + k] = Math.max(0, Math.min(255, c[k] * g * 255 + dither));
          pixels[o + 3] = 255;
        }
      }
      return row >= height;
    },
  };
}
export function buildMilkyWayPixels(opts) { const b = createMilkyWayBuilder(opts); b.step(b.height); return b; }
