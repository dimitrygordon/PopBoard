// Planet Forge 3D voxel builder for the WebXR mode. Pure: no DOM, no three.js, so Node tests can count every cube.
// Every celestial object is built from real cubes on the 320 x 180 base grid (P = 1): one 2D pixel = one voxel of VOX.size
// meters, so a world keeps the size it has in the 2D picture. Bodies are hollow shells one voxel thick. Colors come from the
// shared sampler (pf-sample.js): Leo's ramps, Bayer 8x8 dithering and the stepped 5-level light, baked per voxel (no
// scene lighting), recomputed on the same 10 fps frame counter as the 2D scene.
// Coordinates: base-grid px, origin at the body's center, y up, z toward the student. The sampler works y down, so its
// normals are (x, -y, z). ctx.L = unit light vector (toward the host star) and ctx.eye = unit vector toward the student,
// both in the body's own frame (pf-vr.js turns them when the student grip-rotates the world).
import { FX, rng, hashStr, twinkle, driftOf } from "./pf-fx.js?v=20261211c";
import { PALETTE } from "./pf-palette.js?v=20261211c";
import { STAR_CLASSES } from "./pf-config.js?v=20261211c";
import { RINGED_KINDS } from "./pf-model.js?v=20261211c";
import { hex, mix, mul, clamp01, TAU, h2, vn, fbm, dither, LEVELS, wrapA, LAVA, S13, VOID, WHITE, thermal, sphereColorAt, texFor, thermOf } from "./pf-sample.js?v=20261212a";
import { F3, lockedRamp } from "./pf-render.js?v=20261212d";
import { nebulaField } from "./pf-fx.js?v=20261211c";

export const VOX = {
  size: 0.009,        // meters per base-grid px: Earth (r 28.5 px) is 0.51 m across
  maxShellR: 38,      // bodies wider than this are built on a coarser grid with bigger cubes (same size in meters)
  budget: 50000,      // hard ceiling for all instances in the scene (Quest: 72-90 fps)
  caps: { halo: 8000, rings: 10000, corona: 6000, field: 2500, beam: 3000, disk: 3600, tail: 2600, fluff: 9000, sky: 4200, host: 3500, fx: 4000 },
  moonOrbitMax: 100   // px; the 2D picture allows 150, which would swing a moon past the student's face
};

const UI = PALETTE.ui;
const OUTLINE = hex(UI.outline), GOLD = hex(UI.gold), CYAN = hex(UI.cyan);
const BH = PALETTE.black_hole_disk.map(hex);
const BHA = PALETTE.black_hole_accents;
const PRE = PALETTE.student_presets;
const STAR_TONES = [hex(UI.text), hex(UI.cyan), hex(UI.gold_hi), hex(UI.text), hex(PRE.violet[4])];

// ---------- small vector helpers ----------
const norm = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function basis(d) { const a = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]; const u = norm(cross(a, d)); return [u, cross(d, u)]; }
// rotate v about unit axis k by angle a (Rodrigues)
export function rotAxis(v, k, a) {
  const c = Math.cos(a), s = Math.sin(a), kv = dot3(k, v), kx = cross(k, v);
  return [v[0] * c + kx[0] * s + k[0] * kv * (1 - c), v[1] * c + kx[1] * s + k[1] * kv * (1 - c), v[2] * c + kx[2] * s + k[2] * kv * (1 - c)];
}
// integer cell for the Bayer test: a voxel's grid position folded to 2D so neighbors on any face get different thresholds
const cx2 = (x, y, z) => Math.round(x) + 3 * Math.round(z);
const cy2 = (x, y, z) => -Math.round(y) + 5 * Math.round(z);
const ditherAt = (x, y, z, v, s = 0) => dither(cx2(x, y, z), cy2(x, y, z), v, s);

// ---------- layers ----------
// A layer is one InstancedMesh in pf-vr.js: n cubes, pos (px), col (sRGB bytes), cube edge in px.
// key: when two builds give the same key the positions did not move (pf-vr.js skips the matrix upload).
// Frame pacing on Quest: with reuse on (pf-vr.js), builds recycle their scratch arrays and output typed buffers instead of
// allocating new ones every 100 ms step, so the garbage collector has nothing to do mid-frame. The returned layers are only
// valid until the next build (pf-vr.js uploads them at once). Off by default, so tests and tools keep independent results.
let REUSE = false, seq = new Map();
const scratch = new Map();
const nextKey = (id) => { const n = (seq.get(id) || 0) + 1; seq.set(id, n); return id + "#" + n; };
function grabbed(key) { let g = scratch.get(key); if (!g) scratch.set(key, (g = { p: [], c: [], pos: new Float32Array(0), scl: new Float32Array(0), col: new Uint8Array(0), cols: new Map() })); return g; }
class Layer {
  constructor(id, size = 1, opts = {}) {
    this.id = id; this.size = size;
    if (REUSE) { this.g = grabbed(nextKey(id)); this.p = this.g.p; this.c = this.g.c; this.p.length = 0; this.c.length = 0; } else { this.p = []; this.c = []; }
    Object.assign(this, opts);
  }
  add(x, y, z, c, s = 0) { this.p.push(x, y, z, s); this.c.push(c[0], c[1], c[2]); }
  get n() { return this.c.length / 3; }
  cap(max) { // keep an even spread of max cubes (deterministic)
    const n = this.n; if (n <= max) return this;
    let o = 0;
    for (let i = 0; i < n; i++) if (Math.floor(((i + 1) * max) / n) > Math.floor((i * max) / n)) {
      for (let j = 0; j < 4; j++) this.p[o * 4 + j] = this.p[i * 4 + j];
      for (let j = 0; j < 3; j++) this.c[o * 3 + j] = this.c[i * 3 + j];
      o++;
    }
    this.p.length = o * 4; this.c.length = o * 3; return this;
  }
  done() {
    const n = this.n, g = this.g;
    let pos, scl, col;
    if (g) { // recycled buffers (grown when needed), returned as views of exactly n cubes
      if (g.pos.length < n * 3) { const m = Math.ceil(n * 1.25); g.pos = new Float32Array(m * 3); g.scl = new Float32Array(m); g.col = new Uint8Array(m * 3); }
      pos = g.pos.subarray(0, n * 3); scl = g.scl.subarray(0, n); col = g.col.subarray(0, n * 3);
    } else { pos = new Float32Array(n * 3); scl = new Float32Array(n); col = new Uint8Array(n * 3); }
    for (let i = 0; i < n; i++) { pos[i * 3] = this.p[i * 4]; pos[i * 3 + 1] = this.p[i * 4 + 1]; pos[i * 3 + 2] = this.p[i * 4 + 2]; scl[i] = this.p[i * 4 + 3] || this.size; }
    for (let i = 0; i < col.length; i++) col[i] = Math.max(0, Math.min(255, Math.round(this.c[i])));
    const out = { id: this.id, n, pos, scl, col, size: this.size };
    for (const k of ["key", "overlay", "quat", "frame"]) if (this[k] !== undefined) out[k] = this[k];
    return out;
  }
}

// ---------- hollow shells ----------
const shellCache = new Map();
// Surface voxels of the ball |p| <= R: inside, with at least one face neighbor outside. One voxel thick and watertight.
export function hollowShell(R) {
  const key = R.toFixed(3);
  if (shellCache.has(key)) return shellCache.get(key);
  const m = Math.ceil(R) + 1, R2 = R * R, out = [];
  const inside = (x, y, z) => x * x + y * y + z * z <= R2;
  for (let z = -m; z <= m; z++) for (let y = -m; y <= m; y++) for (let x = -m; x <= m; x++) {
    if (!inside(x, y, z)) continue;
    if (inside(x + 1, y, z) && inside(x - 1, y, z) && inside(x, y + 1, z) && inside(x, y - 1, z) && inside(x, y, z + 1) && inside(x, y, z - 1)) continue;
    out.push(x, y, z);
  }
  const a = Int16Array.from(out);
  if (shellCache.size > 64) shellCache.clear();
  shellCache.set(key, a);
  return a;
}
export const shellCount = (R) => hollowShell(R).length / 3;
// A body of radius r px built on a grid of at most VOX.maxShellR cells: cube edge k px.
export function gridOf(r) { const rv = Math.min(r, VOX.maxShellR); return { rv, k: r / rv }; }

// ---------- lit, textured sphere shells (planets, brown dwarfs, stars) ----------
const L2 = (L) => [L[0], -L[1], L[2]]; // sampler light (y down)
function rimLit(n, ctx) { return Math.abs(dot3(n, ctx.eye)) < 0.3 && dot3(n, ctx.L) > 0.3; }

// Positions, normals and (lat, lon) of a shell, cached: only the colors change from frame to frame.
const geoCache = new Map();
function shellGeo(rv, k) {
  const key = rv.toFixed(3) + ":" + k.toFixed(4);
  if (geoCache.has(key)) return geoCache.get(key);
  const sh = hollowShell(rv), n = sh.length / 3;
  const pos = new Float32Array(n * 3), scl = new Float32Array(n).fill(k), nrm = new Float32Array(n * 3), ll = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const x = sh[i * 3], y = sh[i * 3 + 1], z = sh[i * 3 + 2], d = Math.hypot(x, y, z) || 1;
    pos[i * 3] = x * k; pos[i * 3 + 1] = y * k; pos[i * 3 + 2] = z * k;
    nrm[i * 3] = x / d; nrm[i * 3 + 1] = y / d; nrm[i * 3 + 2] = z / d;
    ll[i * 2] = Math.asin(Math.max(-1, Math.min(1, -y / d))); ll[i * 2 + 1] = Math.atan2(x / d, z / d);
  }
  const g = { pos, scl, nrm, ll };
  if (geoCache.size > 32) geoCache.clear();
  geoCache.set(key, g);
  return g;
}
// The planet shell. Returns a layer plus a job that fills its colors (pf-vr.js runs the job in slices between frames).
const shellCols = new Map();
function shellCol(key, len) { let c = shellCols.get(key); if (!c) { if (shellCols.size > 8) shellCols.clear(); shellCols.set(key, (c = new Uint8Array(len))); } return c; }
function planetShell(id, r, ctx, colorAt) {
  const { rv, k } = gridOf(r), sh = hollowShell(rv), n = sh.length / 3;
  const g = shellGeo(rv, k), { pos, scl, nrm, ll } = g;
  const col = REUSE ? shellCol(id + ":" + rv + ":" + n, n * 3) : new Uint8Array(n * 3);
  const run = (a = 0, b = n, out = col) => {
    for (let i = a; i < b; i++) {
      const nv = [nrm[i * 3], nrm[i * 3 + 1], nrm[i * 3 + 2]];
      const c = colorAt(nv, sh[i * 3], sh[i * 3 + 1], sh[i * 3 + 2], ll[i * 2], ll[i * 2 + 1]);
      out[i * 3] = c[0] < 0 ? 0 : c[0] > 255 ? 255 : Math.round(c[0]);
      out[i * 3 + 1] = c[1] < 0 ? 0 : c[1] > 255 ? 255 : Math.round(c[1]);
      out[i * 3 + 2] = c[2] < 0 ? 0 : c[2] > 255 ? 255 : Math.round(c[2]);
    }
  };
  const layer = { id, n, pos, scl, col, size: k, key: id + ":" + rv.toFixed(3) + ":" + k.toFixed(4), job: ctx.deferShell ? { n, run } : null };
  if (!ctx.deferShell) run();
  return layer;
}
function sphereSampler(r, ctx, star, f, texFn, therm) {
  const L = L2(ctx.L), tint = star.tint;
  const rot = therm && therm.locked ? 0 : f * FX.rotation * TAU / 64; // a locked world keeps one face to its star
  return (n, x, y, z, lat, lon0) => {
    const c = sphereColorAt(cx2(x, y, z), cy2(x, y, z), n[0], -n[1], n[2], lat, lon0, rot, L, tint, f, texFn, therm);
    return rimLit(n, ctx) ? tint : c; // rim light in the host star's tint
  };
}

// ---------- sparse shells: halos, coronas, glows ----------
// Candidates on concentric hollow shells, kept where test(n, d, x, y, z) returns a color.
const candCache = new Map();
function shellCands(R) { // unit normals and distances of a hollow shell, cached
  const key = R.toFixed(3);
  if (candCache.has(key)) return candCache.get(key);
  const sh = hollowShell(R), n = sh.length / 3, nrm = new Float32Array(n * 3), dist = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = sh[i * 3], y = sh[i * 3 + 1], z = sh[i * 3 + 2], d = Math.hypot(x, y, z) || 1; nrm[i * 3] = x / d; nrm[i * 3 + 1] = y / d; nrm[i * 3 + 2] = z / d; dist[i] = d; }
  const c = { sh, n, nrm, dist };
  if (candCache.size > 64) candCache.clear();
  candCache.set(key, c);
  return c;
}
// Glow voxels in front of (or behind) the body hide it, so a glow keeps only the voxels that project outside the body's
// disc as seen from the eye (plus a small margin), like the 2D rim glow. Rebuilt every step, so it follows the head.
const outside = (n, d, r, eye, m = 0.06) => Math.abs(n[0] * eye[0] + n[1] * eye[1] + n[2] * eye[2]) < Math.sqrt(Math.max(0, 1 - (r / d) * (r / d))) + m;
function sparseShells(layer, radii, k, test) {
  const nv = [0, 0, 0];
  for (const R of radii) {
    const { sh, n, nrm, dist } = shellCands(R);
    for (let i = 0; i < n; i++) {
      const x = sh[i * 3], y = sh[i * 3 + 1], z = sh[i * 3 + 2];
      nv[0] = nrm[i * 3]; nv[1] = nrm[i * 3 + 1]; nv[2] = nrm[i * 3 + 2];
      const c = test(nv, dist[i] * k, x, y, z);
      if (c) layer.add(x * k, y * k, z * k, c);
    }
  }
  return layer;
}
const solidBall = (layer, cx, cy, cz, R, colorAt, size = 1) => {
  const m = Math.ceil(R);
  for (let z = -m; z <= m; z++) for (let y = -m; y <= m; y++) for (let x = -m; x <= m; x++) {
    const d = Math.hypot(x, y, z); if (d > R) continue;
    const c = colorAt(x, y, z, d); if (c) layer.add(cx + x * size, cy + y * size, cz + z * size, c, size);
  }
};
const voxLine = (layer, a, b, c, step = 1, size = 0) => {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / step));
  for (let i = 0; i <= n; i++) layer.add(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, a[2] + ((b[2] - a[2]) * i) / n, c, size);
};
const plus3 = (layer, p, arm, c, c2 = c) => { layer.add(p[0], p[1], p[2], c); for (let i = 1; i <= arm; i++) { const k = i > arm * 0.6 ? c2 : c; layer.add(p[0] + i, p[1], p[2], k); layer.add(p[0] - i, p[1], p[2], k); layer.add(p[0], p[1] + i, p[2], k); layer.add(p[0], p[1] - i, p[2], k); } };
// 3 x 5 pixel font in the view plane (labels R and h)
function text3(layer, s, x, y, z, c) {
  [...s.toUpperCase()].forEach((ch, k) => { const g = F3[ch] || F3["?"]; for (let i = 0; i < 15; i++) if (g[i] === "1") layer.add(x + k * 4 + (i % 3), y - Math.floor(i / 3), z, c); });
}

// ---------- the star field around the student (world frame) ----------
// Unit directions on the sky sphere; pf-vr.js puts them 30 m out. Three layers drift slowly, stars twinkle on the frame clock.
let skyCache = null;
export function skyStars() {
  if (skyCache) return skyCache;
  const r = rng(424242), out = [];
  FX.layers.forEach((L, li) => {
    const n = Math.round(L.count * 6.5);
    for (let i = 0; i < n; i++) {
      const u = r() * 2 - 1, a = r() * TAU, s = Math.sqrt(1 - u * u);
      out.push({ dir: [s * Math.cos(a), u, s * Math.sin(a)], layer: li, speed: L.speed, plus: r() < L.plusShare, phase: Math.floor(r() * 14), period: 6 + Math.floor(r() * 9), tone: Math.floor(r() * 5) });
    }
  });
  return (skyCache = out);
}
// The far nebula: Leo's 2D stippled clouds (pf-fx.js nebulaField, same seed and palette) wrapped around the sky as a faint
// low-contrast purple band. Built once; it drifts with the slowest star layer.
const NEB_COLORS = [PRE.electric_blue[2], PRE.violet[3], PRE.magenta[2], PRE.teal[2]].map(hex);
let nebCache = null;
function nebulaVoxels() {
  if (nebCache) return nebCache;
  const W = 220, Hh = 96, nf = nebulaField(W, Hh, 7), out = [];
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const k = y * W + x, a = nf.a[k];
    if (a < 32) continue;
    const i = (a - 32) / 223, n = h2(x, y);
    if (i * 1.3 + 0.12 <= (dither(x, y, 0.5) ? 0.3 : 0.6) * 0.5 + n * 0.5) continue; // stippled, no grid
    const hp = (nf.hue[k] / 255) * (NEB_COLORS.length - 1) * 0.999, hk = Math.floor(hp), c0 = NEB_COLORS[hk + (hp - hk > n ? 1 : 0)], col = c0 === NEB_COLORS[3] ? NEB_COLORS[1] : c0; // teal patches go indigo: the band stays purple
    const az = (x / W) * TAU, el = (0.5 - y / Hh) * Math.PI * 0.85, ce = Math.cos(el);
    out.push({ dir: [ce * Math.cos(az), Math.sin(el), ce * Math.sin(az)], c: mix(VOID, col, 0.35 + 0.2 * i), s: 0.55 + 0.35 * i });
  }
  return (nebCache = out);
}
export function buildSky(f, reuse = false) {
  REUSE = reuse; seq = new Map();
  try { return skyInner(f); } finally { REUSE = false; }
}
function skyInner(f) {
  const lay = new Layer("sky", 1, { frame: "sky" }), stars = skyStars();
  const nAng = (driftOf(FX.layers[0].speed, f) / 320) * TAU * 0.25, nca = Math.cos(nAng), nsa = Math.sin(nAng);
  for (const nb of nebulaVoxels()) lay.add((nb.dir[0] * nca - nb.dir[2] * nsa) * 33, nb.dir[1] * 33, (nb.dir[0] * nsa + nb.dir[2] * nca) * 33, nb.c, nb.s);
  const sizes = [0.07, 0.1, 0.15]; // meters at 30 m
  for (const s of stars) {
    const ang = (driftOf(s.speed, f) / 320) * TAU * 0.25, ca = Math.cos(ang), sa = Math.sin(ang); // stepped drift about the vertical axis
    const d = [s.dir[0] * ca - s.dir[2] * sa, s.dir[1], s.dir[0] * sa + s.dir[2] * ca];
    const st = twinkle(s, f), tone = STAR_TONES[s.tone];
    const c = st === 0 ? mul(tone, 0.4) : st === 2 ? WHITE : tone, sz = sizes[s.layer] * (st === 2 ? 1.4 : 1);
    lay.add(d[0] * 30, d[1] * 30, d[2] * 30, c, sz);
    if (s.layer === 2 || (s.plus && st === 2)) { const dim = mul(tone, 0.55), [u, v] = basis(d); for (const sg of [1, -1]) { lay.add(d[0] * 30 + u[0] * sz * sg, d[1] * 30 + u[1] * sz * sg, d[2] * 30 + u[2] * sz * sg, dim, sz * 0.7); lay.add(d[0] * 30 + v[0] * sz * sg, d[1] * 30 + v[1] * sz * sg, d[2] * 30 + v[2] * sz * sg, dim, sz * 0.7); } }
  }
  return lay.cap(VOX.caps.sky).done();
}

// ---------- the host star (world frame, placed up and to the left by pf-vr.js) ----------
export function buildHostStar(cls, f, eye = [0.6, -0.4, 0.7], reuse = false) {
  REUSE = reuse; seq = new Map();
  try { return hostStarInner(cls, f, eye); } finally { REUSE = false; }
}
function hostStarInner(cls, f, eye) {
  const tint = hex(STAR_CLASSES[cls].tint), ramp = lockedRamp(cls); // Leo's corona ramp around the locked tint
  const warm = PALETTE.star_corona_ramps[cls].map(hex); // Leo's own corona stops: warm gold and peach for G (the locked G tint is near-white)
  const disc = (PALETTE.star_radius_feel_px[cls] || 6), k = Math.max(1, disc / 8), dv = disc / k;
  const lay = new Layer("host", k, { frame: "host" });
  for (const [x, y, z] of chunk3(hollowShell(dv))) {
    const d = Math.hypot(x, y, z) || 1, nz = Math.abs((x * eye[0] + y * eye[1] + z * eye[2]) / d), rad = Math.sqrt(Math.max(0, 1 - nz * nz));
    lay.add(x * k, y * k, z * k, rad < 0.55 ? WHITE : rad < 0.85 ? ramp[4] : tint);
  }
  // corona: stepped dither shimmer in Leo's warm upper stops (never mixed toward the void, so it stays gold, not grey)
  sparseShells(lay, [dv * 1.5, dv * 1.85, dv * 2.2], k, (n, d, x, y, z) => {
    if (!outside(n, d, disc, eye, 0.1)) return null;
    const t = (d - disc) / (disc * 1.3), v = (1 - t) * 0.55;
    return v > 0 && ditherAt(x, y, z, v, f % 8) ? (t < 0.4 ? warm[3] : t < 0.8 ? warm[2] : mix(warm[2], warm[1], 0.5)) : null;
  });
  // four diffraction spikes facing the student, crisp and tapering
  const [u, v] = basis(eye), L = disc * 3.4;
  for (const d of [u, v, mul(u, -1), mul(v, -1)]) for (let i = disc * 1.1; i < L; i += 1) {
    const t = (i - disc) / (L - disc), c = t < 0.3 ? WHITE : t < 0.65 ? warm[3] : warm[2];
    lay.add(d[0] * i, d[1] * i, d[2] * i, c, k * (t < 0.3 ? 1.45 : Math.max(0.4, 1.45 - (t - 0.3) * 1.5))); // chunky base, cubes overlap so the spike is not dotted
    if (t < 0.3) for (const sg of [1]) { const s2 = d === u || d === mul(u, -1) ? v : u; lay.add(d[0] * i + s2[0] * sg * k, d[1] * i + s2[1] * sg * k, d[2] * i + s2[2] * sg * k, c, k * 0.8); } // 2-voxel wide base
  }
  return lay.cap(VOX.caps.host).done();
}
function* chunk3(a) { for (let i = 0; i < a.length; i += 3) yield [a[i], a[i + 1], a[i + 2]]; }

// ---------- the object at the center: every class builds its own cubes ----------
const objRadius = (kind, r) => ({ "brown-dwarf": 30, "white-dwarf": 6, "neutron-star": 3.5, "black-hole": 16, fluff: r * 1.5, unstable: r * 0.8, "too-compressed": r * 0.6 }[kind] || r);
export const starRadius = (R) => Math.round(Math.max(12, Math.min(52, 24 + 9 * Math.log10(R / 6.957e8))));
export function bodyRadius(view) {
  const kind = view.scene.object;
  const rBase = Math.max(7, Math.min(52, 15 + (Math.log10(view.phys.R) - 5) * 7.5));
  return ["small-body", "loose-ice", "fluff"].includes(kind) ? Math.max(rBase, kind === "fluff" ? 24 : 22) : rBase;
}

// view: the page's view() (pf-ui.js): { phys, d, env, style, palette, scene, ownTint, animate, transition, clean }
// ctx: { L, eye, textures, deferShell }. Returns { layers, total, kind, r, R } (R = outer size of the object in px).
export function buildVoxels(view, frame = 0, ctx0 = {}) {
  REUSE = !!ctx0.reuse; seq = new Map();
  try { return buildVoxelsInner(view, frame, ctx0); } finally { REUSE = false; }
}
function buildVoxelsInner(view, frame, ctx0) {
  const ctx = { L: norm(ctx0.L || [-0.72, 0.5, 0.48]), eye: norm(ctx0.eye || [0, 0, 1]), textures: ctx0.textures || {}, deferShell: !!ctx0.deferShell };
  const f = view.animate ? frame : 0;
  const kind = view.scene.object, pal = view.palette, style = view.style, env = view.env || null;
  const r = bodyRadius(view);
  const sd = hashStr(style.name || "world") % 53;
  const star = { tint: hex(STAR_CLASSES[style.star].tint) };
  const layers = [];
  const fx = new Layer("fx", 1);
  const tr = !view.clean && view.transition && view.animate ? view.transition : null;
  let hide = false;
  if (tr) hide = transition3(fx, tr.kind, tr.age, hex(view.ownTint));
  const therm = thermOf(env);
  const bodyR = kind === "brown-dwarf" ? 30 : r;
  if (!hide && env) {
    if (env.kind === "SOLID" && env.tail > 0) escapeTail(fx, bodyR, env.tail, S13.atmosphere_escape.slice(1).map(hex), ctx, f, sd, false);
    if (env.kind === "ENVELOPE" && env.tail > 0) escapeTail(fx, bodyR, env.tail, [S13.hot_gas_outflow[2], S13.hot_gas_outflow[4], S13.hot_gas_outflow[5]].map(hex), ctx, f, sd, true);
    if (env.coma != null) comaTail(fx, bodyR, env.coma, pal, ctx, f, sd);
  }
  const B = { layers, ctx, f, sd, star, therm, view };
  if (!hide) switch (kind) {
    case "black-hole": blackHole(B); break;
    case "neutron-star": neutronStar(B); break;
    case "white-dwarf": whiteDwarf(B); break;
    case "star": plasmaStar(B, starRadius(view.phys.R), hex(view.ownTint), !!view.d.cls.note || view.phys.R > 7e9); break;
    case "unstable": unstable(B, Math.max(14, Math.min(30, r)), pal); break;
    case "too-compressed": tooCompressed(B, Math.max(14, Math.min(26, r)), pal); break;
    case "fluff": fluff(B, r, pal); break;
    default: planetBody(B, kind, kind === "brown-dwarf" ? 30 : r);
  }
  if (view.phys.altitudeOn && view.phys.h > 0) altitude(layers, Math.round(objRadius(kind, r)), view.phys);
  if (fx.n) layers.push(fx.cap(VOX.caps.fx + VOX.caps.tail).done());
  const total = layers.reduce((s, l) => s + l.n, 0);
  return { layers, total, kind, r, R: outerRadius(kind, r, view) };
}
function outerRadius(kind, r, view) {
  if (kind === "star") return starRadius(view.phys.R) * 2.3;
  return ({ "black-hole": 70, "neutron-star": 70, "white-dwarf": 34, unstable: 80, "too-compressed": 60, fluff: r * 2.8 }[kind]) || r * 2.3;
}

// ---------- planets with rings and moons ----------
function planetBody(B, kind, r) {
  const { layers, ctx, f, star, view, therm } = B, style = view.style, pal = view.palette, env = view.env;
  const seed = hashStr(style.name || "world"), sd = seed % 53;
  // body
  if (kind === "small-body" || kind === "loose-ice") layers.push(lumpy(B, kind, r));
  else if (kind === "brown-dwarf") brownDwarf(B, r);
  else {
    const texFn = texFor(kind, style, pal, sd, f, ctx.textures);
    layers.push(planetShell("shell", r, ctx, sphereSampler(r, ctx, star, f, texFn, therm)));
    // atmosphere halo: sparse, stepped dither shimmer; none on a stripped world, half width when Thin (13.3)
    const airy = !env || env.kind !== "SOLID" || env.atm !== "None";
    if (airy) {
      const { rv, k } = gridOf(r), thin = env && env.atm === "Thin", hw = 3.6 * (thin ? 0.5 : 1), glowC = hex(pal.glow);
      const radii = thin ? [rv + 1.4 / k] : [rv + 1.4 / k, rv + 2.9 / k];
      const halo = new Layer("halo", k);
      sparseShells(halo, radii, k, (n, d, x, y, z) => {
        if (!outside(n, d, r, ctx.eye)) return null;
        const t = clamp01((d - r - 1) / hw), side = Math.pow(clamp01(dot3(n, ctx.L) * 0.8 + 0.25), 1.6); // lit limb first, nothing on the night side
        const keep = ((cx2(x, y, z) >> 1) + (cy2(x, y, z) >> 1) + f) & 3; // 1 of 4 voxels, shimmering
        return keep === 0 && ditherAt(x, y, z, (1 - t) * side * 0.85, f & 7) ? (t < 0.5 ? glowC : mix(glowC, VOID, 0.45)) : null;
      });
      layers.push(halo.cap(VOX.caps.halo).done());
    }
  }
  if (!RINGED_KINDS.includes(kind)) return;
  const ringCfg = { faint: { a: 1.35, b: 1.95, tilt: 0.28, rot: 0, dens: 0.45 }, saturn: { a: 1.3, b: 2.25, tilt: 0.32, rot: 0, dens: 1 }, tilted: { a: 1.3, b: 2.1, tilt: 0.55, rot: -0.38, dens: 1 } }[style.rings];
  if (ringCfg) layers.push(rings(B, r, ringCfg));
  if (style.moons > 0) moons(B, r, ringCfg, seed);
}
// The ring plane: (u, w) in the plane, tipped toward the student by asin(tilt), turned by rot in the view plane.
function ringFrame(cfg) {
  const e = Math.asin(cfg.tilt), ce = Math.cos(e), se = Math.sin(e), cr = Math.cos(-cfg.rot), sr = Math.sin(-cfg.rot);
  return (u, h, w) => { const x = u, y = h * ce - w * se, z = h * se + w * ce; return [x * cr - y * sr, x * sr + y * cr, z]; };
}
function rings(B, r, cfg) {
  const { ctx, f, view } = B, style = view.style, pal = view.palette;
  const ringRamp = style.dustyRings ? S13.dusty_ring.slice(1).map(hex) : pal.ring.map(hex); // 13.4 B: warm rings keep only rock dust
  const toW = ringFrame(cfg), lay = new Layer("rings", 1);
  const glints = [f * 0.2, f * 0.2 + Math.PI], dens = style.dustyRings ? Math.min(0.45, cfg.dens) : cfg.dens;
  const R = ringCells(r, cfg, style.rings, dens, toW), L = ctx.L;
  for (const cell of R) {
    const p = cell.p, along = dot3(p, L), off = Math.hypot(p[0] - L[0] * along, p[1] - L[1] * along, p[2] - L[2] * along);
    const lit = along > 0 || !(off < r); // the half toward the star is lit; the planet's shadow falls on the far half
    const idx = cell.idx;
    let c = ringRamp[Math.max(0, idx - (lit && along > -r * 0.2 ? 0 : 1))];
    if (!style.dustyRings) for (const g of glints) if (Math.abs(wrapA(cell.ang - g)) < 0.1 && lit) c = ringRamp[3]; // glint sweeping the ring
    lay.add(p[0], p[1], p[2], c);
    if (idx === 3 && !style.dustyRings) lay.add(cell.p2[0], cell.p2[1], cell.p2[2], c); // the bright band is two cubes thick
  }
  if (!style.dustyRings) for (const g of glints) { // 4-point sparkle on each glint (ice glints; dust does not)
    const q = ((cfg.a + cfg.b) / 2) * r, p = toW(q * Math.cos(g), 1.5, q * Math.sin(g));
    if (f % 4 < 3 && dot3(norm(p), ctx.L) > 0) plus3(lay, p, Math.round(f % 4 === 1 ? 2.2 : 1.4), hex("#FFF6D8"), ringRamp[3]);
  }
  return lay.cap(VOX.caps.rings).done();
}
// Ring cells that pass the band, gap and density tests (static for a ring style and planet size), cached.
const ringCache = new Map();
function ringCells(r, cfg, kind, dens, toW) {
  const key = [r.toFixed(3), kind, dens].join(":");
  if (ringCache.has(key)) return ringCache.get(key);
  const out = [], ext = Math.ceil(r * cfg.b) + 1;
  for (let w = -ext; w <= ext; w++) for (let u = -ext; u <= ext; u++) {
    const q = Math.hypot(u, w) / r;
    if (q < cfg.a || q > cfg.b) continue;
    const k = Math.floor((q - cfg.a) * r * 0.45 * 2);
    if (k % 3 === 2) continue;
    if (kind === "saturn" && q > 1.74 && q < 1.84) continue; // Cassini division
    if (!dither(u, w, dens)) continue;
    out.push({ p: toW(u, 0, w), p2: toW(u, 1, w), ang: Math.atan2(w, u), idx: kind === "saturn" ? [1, 2, 3, 2][k % 4] : 2 });
  }
  if (ringCache.size > 16) ringCache.clear();
  ringCache.set(key, out);
  return out;
}
function moons(B, r, cfg, seed) {
  const { layers, ctx, f, view, star } = B, style = view.style;
  const lay = new Layer("moons", 1), track = new Layer("tracks", 0.6, { key: "" });
  const e = Math.asin(0.3), ce = Math.cos(e), se = Math.sin(e), moonRamp = PRE.violet.map(hex), trackC = mul(hex(UI.hairline_hi), 0.55);
  const at = (a, t) => [a * Math.cos(t), -a * Math.sin(t) * se, a * Math.sin(t) * ce];
  let key = "";
  for (let i = 0; i < style.moons; i++) {
    const a = Math.min(VOX.moonOrbitMax, r * (cfg ? cfg.b + 0.5 : 1.7) + 10 + i * 9);
    const ang = i * 2.1 + 0.6 + f * (0.06 / (1 + i * 0.35)), rad = 1 + ((seed >> (i * 3)) % 4) * 0.75;
    const n = Math.max(24, Math.floor((TAU * a) / 4)); key += a.toFixed(2) + ",";
    for (let j = 0; j < n; j++) { const p = at(a, (j / n) * TAU); track.add(p[0], p[1], p[2], trackC); } // dotted orbit track
    const c = at(a, ang);
    solidBall(lay, c[0], c[1], c[2], rad + 0.5, (x, y, z, d) => {
      const nv = norm([x, y, z]), lit = dot3(nv, ctx.L);
      return d > rad - 0.4 && lit > 0.2 && Math.abs(dot3(nv, ctx.eye)) < 0.5 ? star.tint : moonRamp[ditherAt(c[0] + x, c[1] + y, c[2] + z, 0.5 + lit * 0.6) ? 3 : 1];
    });
  }
  track.key = "tracks:" + key;
  layers.push(track.done(), lay.done());
}

// Lumpy rock or snowball: radius varies with direction, the whole body tumbles (pf-vr.js turns the layer by quat).
function lumpy(B, kind, r) {
  const { ctx, f, view, star, therm } = B, style = view.style, pal = view.palette;
  const R5 = pal.ramp.map(hex), ice = kind === "loose-ice", sd = hashStr(style.name || "world") % 97;
  const amps = ice ? [0.08, 0.06, 0.04, 0.025] : [0.16, 0.11, 0.07, 0.045];
  const ph = amps.map((_, k) => h2(sd, k + 3) * TAU);
  const Rdir = (x, y, z) => { const th = Math.atan2(y, x), phi = Math.atan2(z, Math.hypot(x, y)); let s = 1; for (let k = 0; k < amps.length; k++) s += amps[k] * Math.cos((k + 2) * th + ph[k]) * (0.6 + 0.4 * Math.cos((k + 1) * phi * 2 + ph[k])); return r * s * (ice ? 1.0 : 0.95); };
  const axis = norm([0.3, 1, 0.2]), ang = f * 0.04;
  const Lb = rotAxis(ctx.L, axis, -ang), eyeB = rotAxis(ctx.eye, axis, -ang); // light and student seen from the tumbling body
  const geo = lumpyGeo(kind, r, sd, Rdir);
  const craters = Array.from({ length: ice ? 0 : 9 }, (_, i) => ({ dir: norm([Math.cos(h2(sd, i) * TAU), (h2(sd + 1, i) - 0.5) * 1.6, Math.sin(h2(sd, i) * TAU)]), rad: 0.1 + 0.17 * h2(sd + 2, i) }));
  const lay = new Layer("shell", 1, { quat: [axis[0] * Math.sin(ang / 2), axis[1] * Math.sin(ang / 2), axis[2] * Math.sin(ang / 2), Math.cos(ang / 2)] });
  const Ls = [Lb[0], -Lb[1], Lb[2]];
  lay.size = geo.s;
  for (let i = 0; i < geo.p.length; i += 3) {
    const X = geo.p[i], Y = geo.p[i + 1], Z = geo.p[i + 2];
    const nv = norm([X, Y, Z]), lam = clamp01(dot3(nv, Lb));
    let idx = vn(X / (r * 0.28) + Z * 0.05, Y / (r * 0.28)) > 0.55 ? 3 : vn(X / (r * 0.14) + 7, Y / (r * 0.14) + Z / (r * 0.2)) > 0.5 ? 2 : 1;
    if (ice && vn(X / (r * 0.2) + 3, Y / (r * 0.2) + Z / (r * 0.3)) > 0.45) idx = 4;
    for (const c of craters) {
      const dc = Math.acos(Math.max(-1, Math.min(1, dot3(nv, c.dir))));
      if (dc < c.rad) idx = dot3(norm([nv[0] - c.dir[0], nv[1] - c.dir[1], nv[2] - c.dir[2]]), Lb) > 0.25 ? 0 : 3; // the wall that faces away is dark
      else if (dc < c.rad * 1.22 && dot3(norm([nv[0] - c.dir[0], nv[1] - c.dir[1], nv[2] - c.dir[2]]), Lb) < 0) idx = 4;
    }
    const cx = cx2(X, Y, Z), cy = cy2(X, Y, Z), lv = lam * 4; let kk = Math.floor(lv); if (kk < 4 && dither(cx, cy, lv - kk)) kk++;
    let col = (style.look === "volcanic" && idx >= 3) ? LAVA[1 + ((h2(X | 0, Y | 0) * 3) | 0) % 3] : mix(VOID, R5[idx], LEVELS[kk]);
    col = thermal(therm, cx, cy, col, nv[0], -nv[1], nv[2], Ls, f, X / r, -Y / r);
    if (Math.abs(dot3(nv, eyeB)) < 0.3 && dot3(nv, Lb) > 0.3) col = star.tint;
    lay.add(X, Y, Z, col);
  }
  lay.key = "lumpy:" + kind + ":" + r.toFixed(2) + ":" + sd;
  return lay.done();
}

// The lumpy surface (static: the body tumbles as a whole), cached per kind, size and seed.
const lumpyCache = new Map();
function lumpyGeo(kind, r, sd, Rdir) {
  const key = kind + ":" + r.toFixed(3) + ":" + sd;
  if (lumpyCache.has(key)) return lumpyCache.get(key);
  const { k } = gridOf(r * 1.25), s = k, m = Math.ceil((r * 1.25) / s) + 1, p = [];
  const inside = (x, y, z) => { const d = Math.hypot(x, y, z); return d === 0 || d <= Rdir(x, y, z); };
  for (let z = -m; z <= m; z++) for (let y = -m; y <= m; y++) for (let x = -m; x <= m; x++) {
    const X = x * s, Y = y * s, Z = z * s;
    if (!inside(X, Y, Z)) continue;
    if (inside(X + s, Y, Z) && inside(X - s, Y, Z) && inside(X, Y + s, Z) && inside(X, Y - s, Z) && inside(X, Y, Z + s) && inside(X, Y, Z - s)) continue;
    p.push(X, Y, Z);
  }
  const g = { p: Float32Array.from(p), s };
  if (lumpyCache.size > 16) lumpyCache.clear();
  lumpyCache.set(key, g);
  return g;
}

// Brown dwarf: a banded, glowing ember ball with heat shimmer and rising embers. Wears rings and moons like a planet.
function brownDwarf(B, R) {
  const { layers, ctx, f, star, sd, therm } = B;
  const em = [hex("#7A3522"), hex("#C2552D"), hex("#FF9F43")];
  const ramp = [mix(VOID, em[0], 0.55), em[0], mix(em[0], em[1], 0.5), em[1], em[2]];
  const gas = texFor("gas-giant", { look: "gaseous" }, { ramp: ramp.map(rgbHex), storm: [rgbHex(em[0]), rgbHex(em[1]), rgbHex(em[2])], ring: PALETTE.ring_ramp }, sd, f, {});
  layers.push(planetShell("shell", R, ctx, sphereSampler(R, ctx, { tint: mix(star.tint, em[2], 0.5) }, f, gas, therm)));
  const { rv, k } = gridOf(R), glow = new Layer("halo", k);
  sparseShells(glow, [rv * 1.12, rv * 1.3], k, (n, d, x, y, z) => { // heat shimmer
    if (!outside(n, d, R, ctx.eye, 0.1)) return null;
    const v = (1 - (d - R) / (R * 0.45)) * 0.5 * (0.6 + 0.4 * vn(x / 9 + f * 0.2, y / 9 - f * 0.5));
    return ditherAt(x, y, z, v, f & 7) && ((Math.round(y) + f) & 1) ? mix(VOID, em[0], 0.9) : null;
  });
  layers.push(glow.cap(VOX.caps.halo).done());
  const emb = new Layer("embers", 1.4);
  for (let i = 0; i < 9; i++) { // rising embers, wrapped around the body
    const s = (h2(i, 1) + f * 0.025 * (0.6 + h2(i, 2))) % 1, az = h2(i, 3) * TAU, y = -R * 0.9 + s * R * 2.3, ring = Math.sqrt(Math.max(0, R * R - Math.min(R * R, y * y))) + 2;
    emb.add(Math.cos(az) * ring + Math.sin(s * 9 + i) * 3, y, Math.sin(az) * ring, mix(em[1], em[2], s), i % 3 === 0 ? 2 : 1.2);
  }
  layers.push(emb.done());
}
const rgbHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("").toUpperCase();

// ---------- stars and remnants ----------
const starRamp = (t) => [mix(t, [0, 0, 0], 0.62), mix(t, [0, 0, 0], 0.4), mix(t, [0, 0, 0], 0.16), t, mix(t, WHITE, 0.7)];
// A blazing plasma ball in the locked tint: turning granulation, limb darkening, arching flares, corona and spikes.
function plasmaStar(B, r, tint, giant, f0) {
  const { layers, ctx, f } = B, R5 = starRamp(tint), rot = f * 0.05, reach = giant ? 2.3 : 1.75;
  layers.push(planetShell("shell", r, ctx, (n, x, y, z) => {
    const nz = Math.abs(dot3(n, ctx.eye)), lat = Math.asin(Math.max(-1, Math.min(1, -n[1]))), lon = Math.atan2(n[0], n[2]) + rot;
    if (nz < 0.25) return mix(tint, WHITE, 0.5); // bright limb
    const g = fbm(lon * 4 + 3, lat * 5 + f * 0.02) * 0.85 + (1 - nz) * -0.35 + 0.2;
    let idx = Math.max(0, Math.min(4, Math.floor(g * 5.2 - 0.2)));
    if (ditherAt(x, y, z, g * 5.2 % 1, f & 3)) idx = Math.min(4, idx + 1);
    return R5[Math.max(idx, nz > 0.35 ? 2 : 1)];
  }));
  const { rv, k } = gridOf(r), cor = new Layer("halo", k);
  const radii = giant ? [rv * 1.15, rv * 1.45, rv * 1.8] : [rv * 1.12, rv * 1.4];
  sparseShells(cor, radii, k, (n, d, x, y, z) => {
    if (!outside(n, d, r, ctx.eye, 0.1)) return null;
    const v = Math.pow(Math.max(0, 1 - (d - r) / (r * (reach - 1))), 1.6) * (0.75 + 0.25 * Math.sin(f * 0.9 + Math.atan2(y, x) * 5));
    return ditherAt(x, y, z, v * 0.8, f & 7) ? (v > 0.5 ? mix(tint, WHITE, 0.25) : mix(VOID, tint, 0.55 + 0.3 * v)) : null;
  });
  layers.push(cor.cap(VOX.caps.corona).done());
  const fl = new Layer("flares", 1.2), [u, v] = basis(ctx.eye);
  const inView = (a, rr) => [u[0] * Math.cos(a) * rr + v[0] * Math.sin(a) * rr, u[1] * Math.cos(a) * rr + v[1] * Math.sin(a) * rr, u[2] * Math.cos(a) * rr + v[2] * Math.sin(a) * rr];
  for (let kk = 0; kk < 3; kk++) { // flares: arches that swell and fade
    const th = kk * 2.1 + f * 0.012 + 0.5, hgt = r * 0.32 * (0.5 + 0.5 * Math.sin(f * 0.32 + kk * 1.9));
    if (hgt < r * 0.08) continue;
    for (let i = 0; i <= 22; i++) { const t = i / 22, a = th + (t - 0.5) * 0.55, rr = r + hgt * Math.sin(Math.PI * t); fl.add(...inView(a, rr), t > 0.2 && t < 0.8 ? mix(tint, WHITE, 0.55) : tint); }
  }
  const spike = r * (reach + 0.35 + 0.15 * Math.sin(f * 0.7));
  for (let kk = 0; kk < 8; kk++) { const a = kk * Math.PI / 4 + 0.2, c = kk % 2 ? mix(VOID, tint, 0.6) : tint; for (let i = Math.round(r * 1.05); i < spike * (kk % 2 ? 0.8 : 1); i += 2) if (dither(i, kk, 1 - i / spike)) fl.add(...inView(a, i), c); }
  layers.push(fl.done());
  void f0;
}

function whiteDwarf(B) {
  const { layers, ctx, f } = B, ice = hex("#DDEBFF"), sr = 6, lay = new Layer("body", 1);
  // a blazing ice-white core; no halo (a real white dwarf has none), only the camera's own diffraction cross
  solidBall(lay, 0, 0, 0, sr, (x, y, z, d) => (d > sr - 1 ? (Math.abs(dot3(norm([x, y, z]), ctx.eye)) < 0.3 ? ice : WHITE) : null));
  const L = 38 + (f % 4 === 1 ? 6 : f % 4 === 3 ? -3 : 0), sp = new Layer("spikes", 1), [u, v] = basis(ctx.eye);
  // tight 1-2 voxel pale cyan/white shimmer hugging the core edge (not a halo)
  sparseShells(sp, [sr + 1.1, sr + 2.1], 1, (n, d, x, y, z) => (ditherAt(x, y, z, d < sr + 1.6 ? 0.2 : 0.08, f % 8) ? (d < sr + 1.6 ? mix(WHITE, ice, 0.35) : mix(WHITE, CYAN, 0.45)) : null));
  for (let i = sr + 1; i < L; i++) {
    const t = (i - sr) / (L - sr), c = t < 0.45 ? WHITE : mix(WHITE, ice, (t - 0.45) / 0.55);
    for (const d of [u, v, mul(u, -1), mul(v, -1)]) {
      sp.add(d[0] * i, d[1] * i, d[2] * i, c, Math.max(0.4, 1 - t * 0.6));
      if (t < 0.3) { const s2 = d === u || d === mul(u, -1) ? v : u; for (const sg of t < 0.12 ? [1, -1] : [1]) sp.add(d[0] * i + s2[0] * sg, d[1] * i + s2[1] * sg, d[2] * i + s2[2] * sg, c, 0.8); } // tapered base: 3 voxels, then 2
    }
  }
  layers.push(lay.done(), sp.done());
}

// Pulsar: the magnetic axis leans 0.6 rad off the spin axis and sweeps around it in 30 degree steps (12 frames a turn);
// dipole field lines r = s sin^2(theta) ride with it, and a thin dithered cone of light shines out of both poles.
export function pulsarAxis(f) { const tilt = 0.6, phi = (f % 12) * (Math.PI / 6); return [Math.sin(tilt) * Math.cos(phi), Math.cos(tilt), Math.sin(tilt) * Math.sin(phi)]; }
function neutronStar(B) {
  const { layers, f } = B, m = pulsarAxis(f), [e1, e2] = basis(m);
  const body = new Layer("body", 1);
  solidBall(body, 0, 0, 0, 3.5, (x, y, z, d) => (d > 1.8 ? ((x + y + z + f) & 3 ? WHITE : CYAN) : null)); // 7 cubes across: smaller than the Earth-sized white dwarf
  const field = new Layer("field", 1);
  for (const s of [14, 22, 32]) for (let az = 0; az < 4; az++) {
    const ca = Math.cos(az * Math.PI / 2 + 0.4), sa = Math.sin(az * Math.PI / 2 + 0.4);
    for (let i = 1; i < 60; i++) {
      const th = (i / 60) * Math.PI, rr = s * Math.sin(th) ** 2 * 1.4, ax = rr * Math.cos(th), ay = rr * Math.sin(th);
      const p = [m[0] * ax + (e1[0] * ca + e2[0] * sa) * ay, m[1] * ax + (e1[1] * ca + e2[1] * sa) * ay, m[2] * ax + (e1[2] * ca + e2[2] * sa) * ay];
      if (!ditherAt(p[0], p[1], p[2], 0.62)) continue;
      field.add(p[0], p[1], p[2], ((i + f * 2) % 14) < 3 ? WHITE : mix(VOID, CYAN, 0.8 - s / 60));
    }
  }
  const beam = new Layer("beam", 1);
  for (const sg of [1, -1]) for (let i = 3; i < 70; i++) {
    const w = Math.max(0.6, i * 0.07), v = (1 - i / 70) * 0.95;
    for (let a = -w; a <= w; a += 1) for (let b = -w; b <= w; b += 1) {
      const j = Math.hypot(a, b); if (j > w) continue;
      const p = [sg * m[0] * i + e1[0] * a + e2[0] * b, sg * m[1] * i + e1[1] * a + e2[1] * b, sg * m[2] * i + e1[2] * a + e2[2] * b];
      if (ditherAt(p[0], p[1], p[2], v * (1 - j / (w + 1)))) beam.add(p[0], p[1], p[2], j < w * 0.35 ? WHITE : CYAN);
    }
  }
  layers.push(body.done(), field.cap(VOX.caps.field).done(), beam.cap(VOX.caps.beam).done());
}

// Black hole: a true black ball (the shadow), a photon ring around it, and dust on Kepler orbits in a tipped disk.
const dust = Array.from({ length: 46 }, (_, i) => ({ a: 24 + 46 * h2(i, 3), th: h2(i, 5) * TAU, big: i % 6 === 0, dop: i % 9 === 0 }));
const disk = (() => { const r = rng(777); return Array.from({ length: 2800 }, () => ({ a: 20 + 50 * Math.pow(r(), 1.25), th: r() * TAU, y: (r() - 0.5) * 2 })); })();
function blackHole(B) {
  const { layers, ctx, f } = B, sh = 16, lay = new Layer("body", 1);
  for (const [x, y, z] of chunk3(hollowShell(sh))) lay.add(x, y, z, [0, 0, 0]);
  // photon ring: three voxels deep, warm white at the lip falling to amber outward, and a little depth along the line of sight
  const pr = new Layer("photon", 1), [u, v] = basis(ctx.eye), ph = hex(BHA.photon_ring), ringC = [ph, mix(ph, BH[5], 0.55), BH[4]];
  for (let t = 0; t < 3; t++) {
    const rr = sh + 1 + t, n = Math.round(TAU * rr);
    for (let dz = t === 2 ? 0 : -1; dz <= (t === 2 ? 0 : 1); dz++) for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, cu = Math.cos(a) * rr, sv = Math.sin(a) * rr, e = 2 + dz;
      pr.add(u[0] * cu + v[0] * sv + ctx.eye[0] * e, u[1] * cu + v[1] * sv + ctx.eye[1] * e, u[2] * cu + v[2] * sv + ctx.eye[2] * e, ringC[t]);
    }
  }
  const tilt = -0.2, toW = ringFrame({ tilt: 0.27, rot: tilt }), dl = new Layer("disk", 1);
  for (const p of disk) { // the faint accretion disk: inner dust turns faster (Kepler)
    const th = p.th + f * (0.13 / Math.pow(p.a / 30, 1.5)), q = toW(p.a * Math.cos(th), p.y, p.a * Math.sin(th));
    const kk = BH[Math.max(0, Math.min(7, 7 - Math.floor(((p.a - 20) / 50) * 8)))];
    const inner = p.a < 42; // the hot inner disk is denser and brighter
    if (dither(Math.round(p.a), Math.round(th * 8), inner ? 0.9 : 0.62)) dl.add(q[0], q[1], q[2], mix(VOID, kk, inner ? 1 : 0.9), inner ? 1.15 : 1);
  }
  for (const p of dust) { // the bright clumps, as in the 2D picture
    const th = p.th + f * (0.13 / Math.pow(p.a / 30, 1.5)), q = toW(p.a * Math.cos(th), 0, p.a * Math.sin(th));
    const kk = BH[Math.max(0, Math.min(7, 7 - Math.floor(((p.a - 24) / 46) * 8)))];
    dl.add(q[0], q[1], q[2], p.dop && Math.cos(th) > 0.5 ? hex(BHA.doppler_speckle) : kk, p.big ? 2 : 1.3);
  }
  layers.push(lay.done(), pr.done(), dl.cap(VOX.caps.disk).done());
}

// ---------- Row 6a / 6b ----------
const ICO = (() => { const t = (1 + Math.sqrt(5)) / 2; return [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(norm); })();
const RING_NORMALS = [[0, 0, 1], [1, 0, 0], [0, 1, 0], norm([1, 1, 1])];
function circle(layer, nrm, rr, cb) { const [u, v] = basis(nrm), n = Math.max(12, Math.round(TAU * rr)); for (let i = 0; i < n; i++) { const a = (i / n) * TAU, p = [u[0] * Math.cos(a) * rr + v[0] * Math.sin(a) * rr, u[1] * Math.cos(a) * rr + v[1] * Math.sin(a) * rr, u[2] * Math.cos(a) * rr + v[2] * Math.sin(a) * rr]; const c = cb(p, a); if (c) layer.add(p[0], p[1], p[2], c); } }
// Unstable (6a): gravity wins. A flickering core with rings closing in from every side and ticks sliding inward.
function unstable(B, r, pal) {
  const { layers, ctx, f } = B, R5 = pal.ramp.map(hex), RM = Math.round(r * 2.6), span = RM - r * 0.5;
  const pulse = 1 + 0.12 * Math.sin(f * 1.1), rc = r * 0.62 * pulse;
  layers.push(planetShell("shell", rc, { ...ctx, deferShell: false }, (n, x, y, z) => {
    const g = 0.15 + 0.75 * Math.abs(dot3(n, ctx.eye)) + (vn(x / (rc * 0.3) + f * 0.4, y / (rc * 0.3) + z * 0.1) - 0.5) * 0.7;
    return R5[Math.max(0, Math.min(4, Math.floor(g * 4.6) + 1))];
  }));
  const lay = new Layer("fx6", 1);
  sparseShells(lay, [r * 1.25], 1, (n, d, x, y, z) => (ditherAt(x, y, z, 0.18, f & 7) ? mix(VOID, R5[2], 0.6) : null));
  for (let k = 0; k < 4; k++) {
    const rr = RM - ((f * 3.2 + (k * span) / 4) % span), v = 1 - (rr - r * 0.5) / span;
    circle(lay, RING_NORMALS[k], rr, (p) => (ditherAt(p[0], p[1], p[2], 0.35 + 0.65 * v, f & 3) ? R5[v > 0.6 ? 4 : v > 0.3 ? 3 : 2] : null));
  }
  ICO.forEach((d, k) => { const rr = RM * 0.9 - ((f * 2.4 + k * 7) % (RM * 0.6)); voxLine(lay, mul(d, rr), mul(d, rr - 3), R5[3]); });
  if (f % 7 === 3) for (let y = -Math.round(r * 0.6); y < r * 0.6; y += 2) { const jx = Math.round((h2(f, y) - 0.5) * 8); voxLine(lay, [-r * 0.5 + jx, y, rc + 1], [r * 0.5 + jx, y, rc + 1], R5[4]); } // glitch tear
  layers.push(lay.done());
}
// Too compressed (6b): pressure wins. A strained hot core, arcs of pressure pushing outward, strain cracks.
function tooCompressed(B, r, pal) {
  const { layers, ctx, f } = B, R5 = pal.ramp.map(hex), r0 = r * 0.5, span = r * 2.2, tense = 1 + 0.1 * (f % 2 ? 1 : -1);
  layers.push(planetShell("shell", r0 * tense, { ...ctx, deferShell: false }, (n, x, y, z) => { const g = Math.abs(dot3(n, ctx.eye)); return g > 0.6 ? R5[4] : g > 0.3 ? R5[3] : ditherAt(x, y, z, 0.5) ? R5[2] : R5[1]; }));
  const lay = new Layer("fx6", 1);
  sparseShells(lay, [r0 * 1.6], 1, (n, d, x, y, z) => (ditherAt(x, y, z, 0.3, f & 7) ? mix(VOID, R5[2], 0.75) : null));
  for (let k = 0; k < 4; k++) {
    const rr = r0 * 1.2 + ((f * 2.1 + (k * span) / 4) % span), fade = 1 - (rr - r0) / (span + r0);
    for (const nrm of RING_NORMALS.slice(0, 3)) for (let j = 0; j < 5; j++) {
      const a0 = (j * TAU) / 5 + f * 0.12 + k * 0.7;
      circle(lay, nrm, rr, (p, a) => { const da = wrapA(a - a0); return da > 0 && da < 0.55 && ditherAt(p[0], p[1], p[2], fade * 1.1) ? R5[fade > 0.6 ? 4 : fade > 0.3 ? 3 : 2] : null; });
    }
  }
  for (let k = 0; k < 8; k++) { const d = ICO[k], rr = r0 * 1.05 + (h2(k, f % 4) * 0.5) * r0; voxLine(lay, mul(d, r0 * 0.7), mul(d, rr), R5[4]); } // strain cracks
  layers.push(lay.cap(VOX.caps.fx).done());
}

// Fluff: a wispy dithered cloud. No rim, no outline, nothing round about it. Built on a coarser grid of bigger cubes.
function fluff(B, r, pal) {
  const { layers, f, sd } = B, R5 = pal.ramp.map(hex), glowC = hex(pal.glow), rc = r * 2.1, st = Math.max(1, (rc * 2) / 28), ext = Math.ceil((rc * 1.35) / st);
  const lay = new Layer("cloud", st * 0.92);
  for (let k = -Math.ceil(ext * 0.55); k <= Math.ceil(ext * 0.55); k++) for (let j = -ext; j <= ext; j++) for (let i = -ext; i <= ext; i++) {
    const dx = i * st, dy = -j * st, dz = k * st, d2 = (dx * dx + dy * dy + (dz / 0.55) ** 2) / (rc * rc);
    if (d2 > 1.8) continue;
    const sw = f * 0.012, ca = Math.cos(sw), sa = Math.sin(sw), qx = (dx * ca - dy * sa) / (rc * 0.5), qy = (dx * sa + dy * ca) / (rc * 0.34), qz = dz / (rc * 0.4);
    const wisp = fbm(qx + f * 0.05 + sd + qz * 0.35, qy * 0.6 + sd * 0.3 - qz * 0.25), n = 0.6 * wisp + 0.4 * fbm(qx * 2.3 - f * 0.03 + qz, qy * 1.7 + 4);
    const t = Math.pow(clamp01((n - 0.27) * 2.7), 0.95) * Math.exp(-d2 * 1.4);
    if (t < 0.04 || !dither(i + k * 3, j + k * 5, t * 1.2, f & 3)) continue;
    let c = mix(VOID, t > 0.55 ? R5[4] : t > 0.34 ? R5[3] : t > 0.16 ? R5[2] : R5[1], 0.5 + 0.4 * t); // the 2D cloud blends over the void
    if (t > 0.45 && h2(i + f, j + k) > 0.985) c = glowC;
    lay.add(dx, dy, dz, c);
  }
  layers.push(lay.cap(VOX.caps.fluff).done());
}

// ---------- Section 13 tails ----------
// 13.3 active stripping and 13.4 E hot Jupiter outflow: a wispy tail streaming straight away from the star.
function escapeTail(lay, r, strength, cols, ctx, f, sd, wide) {
  if (!(strength > 0)) return;
  const t = mul(ctx.L, -1), [n1, n2] = basis(t), len = r * (1.2 + (wide ? 3.2 : 4.2) * strength), rg = rng(sd + 29), n = Math.round((wide ? 900 : 650) * (0.35 + strength));
  for (let i = 0; i < n; i++) {
    const s0 = rg(), side = (rg() - 0.5) * 2, s = (s0 + f * 0.025 * (0.7 + 0.6 * rg())) % 1, side2 = (h2(i, sd + 3) - 0.5) * 2;
    const w = r * (wide ? 0.95 : 0.7) * (1 - 0.45 * s) + r * 0.35 * s, wob = Math.sin(s * 9 + i + f * 0.3) * r * 0.08 * s;
    const a = r * 0.6 + s * len, p = [t[0] * a + n1[0] * (side * w + wob) + n2[0] * side2 * w * 0.8, t[1] * a + n1[1] * (side * w + wob) + n2[1] * side2 * w * 0.8, t[2] * a + n1[2] * (side * w + wob) + n2[2] * side2 * w * 0.8];
    if (Math.hypot(p[0], p[1], p[2]) < r) continue;
    if (!ditherAt(p[0], p[1], p[2], (1 - s) * (0.55 + 0.45 * strength), f & 3)) continue;
    lay.add(p[0], p[1], p[2], s < 0.3 ? cols[2] : s < 0.65 ? cols[1] : cols[0], s < 0.5 && i % 3 === 0 ? 1.6 : 1);
  }
}
// 13.4 A: comet coma and tail. The tail points directly away from the star.
function comaTail(lay, r, strength, pal, ctx, f, sd) {
  const glowC = hex(S13.comet_ion_tail[3]), dustC = S13.comet_dust_tail.slice(0, 3).map(hex), halo = r * (1.4 + 0.8 * strength), rh = rng(sd + 5);
  for (let i = 0; i < 900; i++) { // the coma: a dithered glow around the nucleus
    const u = rh() * 2 - 1, a = rh() * TAU, s = Math.sqrt(1 - u * u), d = r * 0.95 + rh() * (halo - r * 0.95), dir = [s * Math.cos(a), u, s * Math.sin(a)];
    const v = (1 - (d - r * 0.6) / (halo - r * 0.6)) * (0.3 + 0.35 * strength) * (0.5 + vn(dir[0] * 3 + f * 0.3, dir[1] * 3 + dir[2]));
    const p = mul(dir, d); if (ditherAt(p[0], p[1], p[2], v, f & 7)) lay.add(p[0], p[1], p[2], mix(VOID, glowC, 0.7));
  }
  const t = mul(ctx.L, -1), [n1, n2] = basis(t), len = r * (2 + 4.5 * strength), rg = rng(sd + 11), n = Math.round(260 + 520 * strength);
  for (let i = 0; i < n; i++) {
    const s0 = rg(), lat = (rg() - 0.5) * 2, s = (s0 + f * 0.035) % 1, spread = s * r * 1.1 * lat + (rg() - 0.5) * 2, sp2 = (h2(i, sd) - 0.5) * s * r * 0.9;
    const a = r + s * len, p = [t[0] * a + n1[0] * spread + n2[0] * sp2, t[1] * a + n1[1] * spread + n2[1] * sp2, t[2] * a + n1[2] * spread + n2[2] * sp2];
    if (!ditherAt(p[0], p[1], p[2], 1 - s * 0.9)) continue;
    lay.add(p[0], p[1], p[2], s < 0.4 ? mix(glowC, WHITE, 0.3 * (1 - s)) : mix(VOID, dustC[i % 3], 1 - s * 0.5), i % 5 === 0 ? 1.5 : 1);
  }
}

// ---------- the altitude overlay: R in cyan, h in gold, the orbit circle at r = R + h, labels ----------
// Drawn like the 2D overlay: on top of the body (pf-vr.js turns off the depth test for this layer), in the view plane.
function altitude(layers, rr, phys) {
  const lay = new Layer("altitude", 1, { overlay: true }), cy = 94;
  const hp = Math.max(3, Math.min(cy - rr - 12, Math.round(rr * (phys.h / phys.R))));
  for (let i = 0; i < rr; i++) lay.add(0, i, 0, CYAN);
  for (let i = 0; i <= hp; i++) if (i % 2 === 0 || i === hp) lay.add(0, rr + i, 0, GOLD);
  for (let dx = -2; dx <= 2; dx++) lay.add(dx, rr + hp, 0, GOLD);
  for (let t = 0; t < 720; t += 3) if ((t / 3) % 2 === 0) lay.add(Math.round((rr + hp) * Math.cos(t * Math.PI / 360)), Math.round((rr + hp) * Math.sin(t * Math.PI / 360)), 0, mul(GOLD, 0.55));
  text3(lay, "R", 3, Math.round(rr / 2) + 4, 0, CYAN);
  text3(lay, "h", 4, rr + Math.round(hp / 2) + 4, 0, GOLD);
  layers.push(lay.done());
}

// ---------- phase transitions (age = frames since the class changed; the object hides while it returns true) ----------
function transition3(lay, kind, t, tint) {
  if (kind === "star") {
    const rr = t * 7, v = 1 - t / FX.transitions.star;
    if (t < 7) sparseShells(lay, [Math.max(1, 30 * (1 - t / 7))], 1, (n, d, x, y, z) => (ditherAt(x, y, z, 0.85 - t * 0.1) ? WHITE : null));
    if (rr > 1) sparseShells(lay, [rr], 1, (n, d, x, y, z) => (ditherAt(x, y, z, v * 0.5) ? (t < 6 ? mix(tint, WHITE, 0.6) : tint) : null));
    ICO.forEach((d) => { const len = 8 * t * (1 - t / 20); for (let i = 4; i < len; i += 2) lay.add(...mul(d, 16 + i), i % 4 ? tint : WHITE); });
    return false;
  }
  if (kind === "white-dwarf") {
    if (t < 2) sparseShells(lay, [60], 1, (n, d, x, y, z) => (ditherAt(x, y, z, t === 0 ? 0.25 : 0.1) ? WHITE : null));
    if (t < 8) { const rr = Math.max(4, 80 - t * 10); sparseShells(lay, [rr], 1, (n, d, x, y, z) => (ditherAt(x, y, z, 0.6) ? (Math.abs(n[2]) < 0.3 ? hex("#7DEAFF") : WHITE) : null)); }
    else if (t < 13) { const rr = (t - 7) * 9; circle(lay, [0, 0, 1], rr, (p) => (ditherAt(p[0], p[1], p[2], 1 - (t - 7) / 6) ? WHITE : null)); }
    return t < 7;
  }
  if (kind === "neutron-star") {
    if (t < 5) { const rr = 70 * (1 - t / 5) ** 2 + 3; for (const nrm of RING_NORMALS) circle(lay, nrm, rr, () => (t < 3 ? WHITE : CYAN)); }
    if (t >= 3) {
      const m = pulsarAxis(t), [e1, e2] = basis(m), v = 1 - (t - 3) / 15, L = 110;
      for (const sg of [1, -1]) for (let i = 6; i < L; i += 1) { const w = Math.max(0, 2.2 * (1 - i / L)); for (let a = -w; a <= w; a += 1) { const p = [sg * m[0] * i + e1[0] * a, sg * m[1] * i + e1[1] * a, sg * m[2] * i + e1[2] * a]; if (ditherAt(p[0], p[1], p[2], v * (1 - i / L) * (Math.abs(a) < w * 0.4 ? 1.5 : 0.8))) lay.add(p[0], p[1], p[2], Math.abs(a) < w * 0.4 ? WHITE : CYAN); void e2; } }
    }
    return t < 3;
  }
  if (kind === "black-hole") {
    const imp = 10;
    if (t < imp) for (let i = 0; i < 70; i++) {
      const a = h2(i, 1) * TAU, el = (h2(i, 4) - 0.5) * 1.6, r0 = 70 + 70 * h2(i, 2);
      for (let j = 0; j < 3; j++) { const q2 = Math.max(0, 1 - (t - j * 0.5) / imp), r2 = r0 * q2 * q2 + 14, aa = a + (1 - q2) * 1.4; lay.add(r2 * Math.cos(aa) * Math.cos(el), r2 * Math.sin(el) * 0.8, r2 * Math.sin(aa) * Math.cos(el), mix(VOID, BH[(i + 2) % 8], 1 - j * 0.3), j ? 1 : 2); }
    }
    if (t >= imp && t < imp + 5) { const v = 1 - (t - imp) / 5; circle(lay, [0, 0, 1], 17.2, () => hex(BHA.photon_ring)); sparseShells(lay, [16 * 1.25], 1, (n, d, x, y, z) => (ditherAt(x, y, z, v * 0.5) ? BH[6] : null)); }
    return t < imp;
  }
  return false;
}

// Instance totals for the whole scene: the object, the host star and the sky.
export function sceneTotal(view, frame = 0, ctx = {}) {
  const b = buildVoxels(view, frame, ctx), host = buildHostStar(view.style.star, frame).n, sky = buildSky(frame).n;
  return { object: b.total, host, sky, total: b.total + host + sky, layers: Object.fromEntries(b.layers.map((l) => [l.id, l.n])) };
}
