// Planet Forge pixel renderer. Composites the scene in its own pixel buffer at a density P times the 320 x 180 base grid
// (P = 2 or 1.5, chosen by pf-ui.js so the whole-number display scale fits). Leo's sprites are blitted at a whole-number
// multiple; everything procedural (planet bodies, rings, moons, nebula, starfield, effects) is drawn at the finer grid with
// ordered Bayer 8x8 dithering. No gradients, no smoothing. Every animated thing steps on integer frames (pf-fx.js);
// frame 0 is the still picture used under prefers-reduced-motion and for the JPG export.
import { SCENE, STAR_CLASSES, ENV } from "./pf-config.js?v=20261211c";
import { PALETTE } from "./pf-palette.js?v=20261211c";
import { FX, rng, hashStr, starfield, driftOf, twinkle, nebulaField, shootingStar } from "./pf-fx.js?v=20261211c";
import { tint as thermTint } from "./pf-env.js?v=20261211c";
import { RINGED_KINDS } from "./pf-model.js?v=20261211c";

const B8 = PALETTE.bayer_8x8;
const thr = (x, y, s = 0) => (B8[y & 7][(x + s) & 7] + 0.5) / 64;
export const dither = (x, y, v, s = 0) => v > thr(x, y, s);

export function hex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
const TAU = Math.PI * 2;

// value noise on an integer lattice (hash based, no tables)
function h2(x, y) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vn(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi, sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const a = h2(xi, yi), b = h2(xi + 1, yi), c = h2(xi, yi + 1), d = h2(xi + 1, yi + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
const fbm = (x, y) => 0.6 * vn(x, y) + 0.3 * vn(x * 2.1 + 5, y * 2.1 + 3) + 0.1 * vn(x * 4.3, y * 4.3 + 9);

const UI = PALETTE.ui;
const VOID = hex(UI.void), OUTLINE = hex(UI.outline), WHITE = [255, 255, 255], GOLD = hex(UI.gold), CYAN = hex(UI.cyan);
const BH = PALETTE.black_hole_disk.map(hex);
const BHA = PALETTE.black_hole_accents;
const PRE = PALETTE.student_presets;

// Leo drew star sprites and corona ramps from the spec's draft tints. Tesla locked new B, A, F and G tints, so
// star pixels are remapped from Leo's ramp to the same ramp shape around the locked tint (pf-config.js).
export function lockedRamp(cls) {
  const t = hex(STAR_CLASSES[cls].tint);
  const leo = PALETTE.star_corona_ramps[cls].map(hex);
  const leoT = leo[3];
  // keep Leo's ramp shape: each shade's brightness relative to his tint
  return leo.map((c, i) => (i === 4 ? mix(t, WHITE, 0.75) : mul(t, Math.min(1.2, lum(c) / Math.max(1, lum(leoT))))));
}
export function recolorStar(px, cls) {
  const leo = PALETTE.star_corona_ramps[cls].map(hex);
  if (hex(STAR_CLASSES[cls].tint).join() === leo[3].join()) return px; // tint unchanged (O, K, M)
  const ramp = lockedRamp(cls);
  const out = new Uint8ClampedArray(px.data);
  for (let i = 0; i < out.length; i += 4) {
    if (out[i + 3] < 128) continue;
    const c = [out[i], out[i + 1], out[i + 2]];
    let best = -1, bd = 1e9;
    leo.forEach((r, k) => { const d = (r[0] - c[0]) ** 2 + (r[1] - c[1]) ** 2 + (r[2] - c[2]) ** 2; if (d < bd) { bd = d; best = k; } });
    if (bd > 900 || c.every((v) => v > 250)) continue; // white core and other colors stay
    const n = ramp[best].map((v) => Math.max(0, Math.min(255, v)));
    out[i] = n[0]; out[i + 1] = n[1]; out[i + 2] = n[2];
  }
  return { w: px.w, h: px.h, data: out };
}


const F3 = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110", E: "111100110100111", F: "111100110100100",
  G: "011100101101011", H: "101101111101101", I: "111010010010111", J: "001001001101010", K: "101101110101101", L: "100100100100111",
  M: "101111111101101", N: "110101101101101", O: "010101101101010", P: "110101110100100", Q: "010101101110011", R: "110101110101101",
  S: "011100010001110", T: "111010010010010", U: "101101101101111", V: "101101101101010", W: "101101111111101", X: "101101010101101",
  Y: "101101010010010", Z: "111001010100111", 0: "111101101101111", 1: "010110010010111", 2: "110001010100111", 3: "110001010001110",
  4: "101101111001001", 5: "111100110001110", 6: "011100111101111", 7: "111001010010010", 8: "111101111101111", 9: "111101111001110",
  "-": "000000111000000", ".": "000000000000010", "[": "110100100100110", "]": "011001001001011", "'": "010010000000000", "/": "001001010100100",
  ":": "000010000010000", "+": "000010111010000", "=": "000111000111000", "?": "110001010000010", "!": "010010010000010", " ": "000000000000000", ",": "000000000010100"
};
// ---- in-scene tag text: Press Start 2P (Leo's canvas font) at 8 px x P, thresholded to hard pixels; 3 x 5 fallback ----
const textCache = new Map();
let pixelFontReady = false;
export function setPixelFontReady(v) { pixelFontReady = v; textCache.clear(); }
function textMask(s, px, ks) {
  const key = (pixelFontReady ? "p" + px + ":" : "f" + ks + ":") + s;
  if (textCache.has(key)) return textCache.get(key);
  let m;
  if (pixelFontReady && typeof document !== "undefined") {
    const cv = document.createElement("canvas"); cv.width = s.length * px + 2; cv.height = px + 2;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.font = `${px}px "Press Start 2P"`; cx.textBaseline = "top"; cx.fillStyle = "#fff"; cx.fillText(s, 0, 1);
    const d = cx.getImageData(0, 0, cv.width, cv.height).data;
    const bits = new Uint8Array(cv.width * cv.height);
    for (let i = 0; i < bits.length; i++) bits[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    m = { w: cv.width, h: cv.height, bits };
  } else {
    const w = s.length * 4 * ks, h = 5 * ks, bits = new Uint8Array(w * h);
    [...s.toUpperCase()].forEach((ch, k) => { const g = F3[ch] || F3["?"]; for (let i = 0; i < 15; i++) if (g[i] === "1") for (let a = 0; a < ks; a++) for (let b = 0; b < ks; b++) bits[((i / 3 | 0) * ks + a) * w + k * 4 * ks + (i % 3) * ks + b] = 1; });
    m = { w, h, bits };
  }
  textCache.set(key, m);
  return m;
}
export function textWidth(s, P = 2) { return textMask(s, Math.round(8 * P), Math.max(1, Math.floor(P))).w; }

export function createRenderer(canvas, art = { sprites: {}, textures: {} }, P = 2) {
  const W = Math.round(SCENE.w * P), H = Math.round(SCENE.h * P), ks = Math.max(1, Math.floor(P));
  const u = (v) => Math.round(v * P);
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const img = ctx.createImageData(W, H);
  const buf = img.data;
  const starCache = {};
  const stars = starfield(W, H, P);
  const neb = nebulaField(W, H, 7);
  const NEB = [hex(PRE.electric_blue[2]), hex(PRE.violet[3]), hex(PRE.magenta[2]), hex(PRE.teal[2])];
  const STAR_TONES = [hex(UI.text), hex(UI.cyan), hex(UI.gold_hi), hex(UI.text), hex(PRE.violet[4])];

  const put = (x, y, c) => {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
  };
  const blend = (x, y, c, a) => {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    buf[i] += (c[0] - buf[i]) * a; buf[i + 1] += (c[1] - buf[i + 1]) * a; buf[i + 2] += (c[2] - buf[i + 2]) * a;
  };
  const dot = (x, y, c, s = 1) => { for (let j = 0; j < s; j++) for (let i = 0; i < s; i++) put(x + i, y + j, c); };
  const text = (s, x, y, c) => { const m = textMask(s, Math.round(8 * P), ks); for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if (m.bits[j * m.w + i]) put(x + i, y + j, c); };
  const tw = (s) => textWidth(s, P);
  const blit = (px, cx, cy, k = ks) => { // hard-alpha composite at a whole-number scale, centered
    const ox = Math.round(cx - (px.w * k) / 2), oy = Math.round(cy - (px.h * k) / 2);
    for (let y = 0; y < px.h; y++) for (let x = 0; x < px.w; x++) {
      const i = (y * px.w + x) * 4;
      if (px.data[i + 3] < 128) continue;
      const c = [px.data[i], px.data[i + 1], px.data[i + 2]];
      for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) put(ox + x * k + a, oy + y * k + b, c);
    }
  };
  const spriteFrame = (id, frame) => {
    const s = art.sprites && art.sprites[id];
    if (!s) return null;
    return s.frames[s.sequence[frame % s.sequence.length]];
  };
  const disk = (cx, cy, r, fn) => {
    const R = Math.ceil(r) + 1;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const dx = x + 0.5, dy = y + 0.5, d = Math.hypot(dx, dy); if (d <= r) fn(cx + x, cy + y, dx, dy, d); }
  };
  const ring = (cx, cy, r0, r1, fn) => {
    const R = Math.ceil(r1) + 1;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const dx = x + 0.5, dy = y + 0.5, d = Math.hypot(dx, dy); if (d > r0 && d <= r1) fn(cx + x, cy + y, dx, dy, d); }
  };
  const line = (x0, y0, x1, y1, c, step = 1, size = 1) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i <= n; i++) dot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, size);
  };
  const plus = (x, y, arm, c, c2 = c) => { dot(x, y, c); for (let i = 1; i <= arm; i++) { const k = i > arm * 0.6 ? c2 : c; put(x + i, y, k); put(x - i, y, k); put(x, y + i, k); put(x, y - i, k); } };
  const lightOf = (star, cx, cy) => { let lx = star.x - cx, ly = star.y - cy; const n = Math.hypot(lx, ly) || 1; return [lx / n, ly / n]; };

  // ---------- backdrop: stippled nebula, three parallax star layers, a quiet shooting star ----------
  function backdrop(f, clean) {
    for (let i = 0; i < buf.length; i += 4) { buf[i] = VOID[0]; buf[i + 1] = VOID[1]; buf[i + 2] = VOID[2]; buf[i + 3] = 255; }
    const off = Math.floor(f / FX.nebulaDrift);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = y * W + ((x + off) % W), a = neb.a[k];
      if (a < 40) continue;
      const i = (a - 40) / 215, n = h2(x, y);              // stippled: Bayer order nudged by hash noise so no grid shows
      if (i * 0.95 <= (thr(x, y) + n) / 2) continue;
      const hp = (neb.hue[k] / 255) * (NEB.length - 1) * 0.999, hk = Math.floor(hp), col = NEB[hk + (hp - hk > (thr(y, x) + n) / 2 ? 1 : 0)];
      let c = mix(VOID, col, 0.14 + 0.26 * i);
      if (i > 0.75 && n < 0.18) c = mix(col, WHITE, 0.3);
      put(x, y, c);
    }
    for (const L of stars) for (const s of L.stars) {
      const x = (((s.x - driftOf(L.speed, f)) % W) + W) % W, st = twinkle(s, f), tone = STAR_TONES[s.tone];
      const c = st === 0 ? mul(tone, 0.4) : st === 2 ? WHITE : tone;
      if (L.id === "far") { put(x, s.y, c); continue; }
      if (L.id === "mid") { put(x, s.y, c); if (s.plus || st === 2) { const d = mul(tone, 0.55); put(x + 1, s.y, d); put(x - 1, s.y, d); put(x, s.y + 1, d); put(x, s.y - 1, d); } continue; }
      plus(x, s.y, Math.max(2, Math.round(P * (st === 2 ? 2 : 1.2))), c, mul(tone, 0.5));
    }
    const ss = clean ? null : shootingStar(f);
    if (ss) {
      for (let i = 0; i < 11; i++) {
        const tt = ss.t - i * 0.012, x = (ss.x0 + ss.dx * tt) * W, y = (ss.y0 + ss.dy * tt) * H, v = 1 - i / 11;
        if (i === 0 || dither(Math.round(x), Math.round(y), v)) dot(x, y, i < 2 ? WHITE : mix(VOID, CYAN, v), i === 0 ? 2 : 1);
      }
    }
  }

  // ---------- host star: Leo's sprite (96 x 96, 1x scale) plus a stepped dither shimmer on its corona ----------
  function hostStar(cls, distance01, f) {
    const tint = hex(STAR_CLASSES[cls].tint);
    const sx = u(44 - distance01 * 14), sy = u(46 - distance01 * 10);
    const disc = (PALETTE.star_radius_feel_px[cls] || 6) * ks;
    ring(sx, sy, disc * 1.5, disc * 2.7, (x, y, dx, dy, d) => {
      const v = (1 - (d - disc * 1.5) / (disc * 1.2)) * 0.5;
      if (v > 0 && dither(x, y, v, f % 8) && dither(y, x, 0.7, f >> 1)) put(x, y, mix(VOID, tint, 0.55));
    });
    const raw = spriteFrame("host:" + cls, 0);
    if (raw) {
      starCache[cls] = starCache[cls] || recolorStar(raw, cls);
      blit(starCache[cls], sx, sy, ks);
    } else {
      disk(sx, sy, disc, (x, y, dx, dy, d) => put(x, y, d < disc * 0.55 ? WHITE : tint));
    }
    return { x: sx, y: sy, tint };
  }

  // ---------- planet bodies ----------
  const LEVELS = [0.22, 0.42, 0.64, 0.84, 1.0];
  let EMIS = false; // a texture function sets this for glowing pixels (lava, hot cracks)
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const modp = (n, m) => ((n % m) + m) % m;

  // Section 13 thermal look for the body being drawn (set per frame in draw()): { tint, day, night, lava, locked } or null.
  // tint/day/night = [rgb, alpha] from the 8-stop ramp; day/night split the disk at the terminator when tidally locked.
  let THERM = null;
  const S13 = PALETTE.section13_ramps; // Leo's Section 13 ramps (art/palette.json)
  const LAVA = [S13.lava_crust[1], ...S13.lava.slice(1)].map(hex);
  function thermal(x, y, col, nx, ny, nz, L, f, lon, lat) {
    const T = THERM;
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
  function sphere(cx, cy, r, star, f, texFn) {
    const [lx, ly] = lightOf(star, cx, cy), L = [lx * 0.8, ly * 0.8, 0.6], tint = star.tint;
    const rot = THERM && THERM.locked ? 0 : f * FX.rotation * TAU / 64; // a locked world keeps one face to its star
    disk(cx, cy, r, (x, y, dx, dy, d) => {
      const nx = dx / r, ny = dy / r, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const lat = Math.asin(Math.max(-1, Math.min(1, ny))), lon = Math.atan2(nx, nz) + rot;
      EMIS = false;
      const base = texFn(lon, lat, nx, ny, nz);
      const lam = clamp01(nx * L[0] + ny * L[1] + nz * L[2]), lv = lam * (LEVELS.length - 1);
      let k = Math.floor(lv); if (k < LEVELS.length - 1 && dither(x, y, lv - k)) k++;
      let col = EMIS ? base : mix(VOID, base, LEVELS[k]);
      if (!EMIS && k === LEVELS.length - 1) col = mix(col, tint, 0.12);
      col = thermal(x, y, col, nx, ny, nz, L, f, lon - rot, lat);
      if (d > r - 1.3 * P && nx * lx + ny * ly > 0.3) col = tint; // rim light in the host star's tint
      put(x, y, col);
    });
  }

  // texture functions: (lon, lat) on the rotating sphere -> color. f is the frame, sd a per-world seed.
  const leoTex = (tex, R5, acc, sd, look) => (lon, lat) => {
    if (!tex) return R5[2];
    const tx = modp(Math.floor((lon / TAU) * tex.w * 1.5) + (sd % tex.w), tex.w), ty = modp(Math.floor((lat / Math.PI + 0.5) * tex.h * 1.2), tex.h), ti = ty * tex.w + tx, k = tex.idx[ti];
    if (k <= 4) return R5[k];
    const c = [tex.rgb[ti * 4], tex.rgb[ti * 4 + 1], tex.rgb[ti * 4 + 2]];
    if (look === "volcanic") EMIS = true;
    return acc ? acc[Math.max(0, Math.min(4, Math.round((lum(c) / 255) * 4)))] : c;
  };
  const gasTex = (R5, storm, sd, f, hazy) => (lon, lat) => {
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
  const icyTex = (R5, crack, sd) => (lon, lat) => {
    const n = fbm(lon * 3 + sd, lat * 5), idx = n > 0.62 ? 4 : n > 0.5 ? 3 : n > 0.38 ? 2 : 1;
    if (Math.abs(vn(lon * 4 + sd, lat * 8) - 0.5) < 0.022 || Math.abs(vn(lon * 9 + 7, lat * 14 + 3) - 0.5) < 0.016) return crack;
    return R5[idx];
  };
  const ironTex = (R5, acc, sd, look) => (lon, lat) => {
    const gx = lon * 3.2, gy = lat * 3.2, cx0 = Math.floor(gx), cy0 = Math.floor(gy);
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const ci = cx0 + i, cj = cy0 + j;
      if (h2(ci + sd, cj) > 0.55) continue;
      const ox = ci + 0.2 + 0.6 * h2(ci, cj + 9), oy = cj + 0.2 + 0.6 * h2(ci + 5, cj), rad = 0.18 + 0.28 * h2(ci + 2, cj + 3), d = Math.hypot(gx - ox, gy - oy);
      if (d < rad) { const t = d / rad; return t > 0.75 ? R5[4] : t < 0.5 ? R5[0] : R5[1]; }
    }
    const n = fbm(lon * 3 + sd, lat * 5);
    if (look === "volcanic" && Math.abs(vn(lon * 5 + sd, lat * 8) - 0.5) < 0.03) { EMIS = true; return hex("#FF7A2A"); }
    if (look === "icy" && (Math.abs(lat) > 1.1 || n > 0.72)) return R5[4];
    if (acc && vn(lon * 2.2 + sd + 10, lat * 3.5) > 0.66) return acc[n > 0.55 ? 3 : n > 0.4 ? 2 : 1];
    if (Math.sin(lat * 45 + n * 6) > 0.93) return R5[4];
    return R5[n > 0.6 ? 3 : n > 0.4 ? 2 : 1];
  };

  function texFor(kind, style, pal, sd, f) {
    const R5 = pal.ramp.map(hex), acc = pal.accents ? pal.accents.map(hex) : null, look = style.look;
    const storm = (pal.storm || [pal.ramp[0], pal.ramp[2], pal.ramp[4]]).map(hex);
    const crack = pal.crack ? hex(pal.crack) : R5[1];
    const tex = art.textures && art.textures[look];
    switch (kind) {
      case "gas-giant": return gasTex(R5, storm, sd, f, 0);
      case "ice-giant": return look === "gaseous" ? gasTex(R5, storm, sd, f, 0.45) : gasTex(R5, storm, sd, f, 1);
      case "mini-neptune": return look === "oceanic" ? leoTex(tex, R5, acc, sd, look) : look === "icy" ? icyTex(R5, crack, sd) : gasTex(R5, storm, sd, f, 0.7);
      case "icy-world": return look === "icy" ? icyTex(R5, crack, sd) : leoTex(tex, R5, acc, sd, look);
      case "iron-rich": return ironTex(R5, acc, sd, look);
      default: return leoTex(tex, R5, acc, sd, look);
    }
  }

  // Planet-like body with optional rings and moons: back half of the tracks and rings, then the body, then the front half.
  function planetBody(kind, cx, cy, r, style, pal, star, f, view, core = null) {
    const glowC = hex(pal.glow), tint = star.tint;
    // 13.4 B: warm rings keep only rock dust, drawn no brighter than "faint" in #A89880
    const ringRamp = style.dustyRings ? S13.dusty_ring.slice(1).map(hex) : pal.ring.map(hex); // dusty_ring[3] is ENV.ringDustTint
    const [lx, ly] = lightOf(star, cx, cy);
    const seed = hashStr(style.name || "world"), sd = seed % 53;
    const ringed = RINGED_KINDS.includes(kind);
    const ringCfg = ringed ? { faint: { a: 1.35, b: 1.95, tilt: 0.28, rot: 0, dens: 0.45 }, saturn: { a: 1.3, b: 2.25, tilt: 0.32, rot: 0, dens: 1 }, tilted: { a: 1.3, b: 2.1, tilt: 0.55, rot: -0.38, dens: 1 } }[style.rings] : null;
    const glints = [f * 0.2, f * 0.2 + Math.PI];
    const ringPix = (front) => {
      if (!ringCfg) return;
      const cs = Math.cos(ringCfg.rot), sn = Math.sin(ringCfg.rot), ext = Math.ceil(r * ringCfg.b) + 2;
      for (let y = -ext; y <= ext; y++) for (let x = -ext; x <= ext; x++) {
        const px = x + 0.5, py = y + 0.5, rx = px * cs + py * sn, ry = -px * sn + py * cs;
        if ((ry >= 0) !== front) continue;
        const q = Math.hypot(rx / r, ry / (r * ringCfg.tilt));
        if (q < ringCfg.a || q > ringCfg.b) continue;
        if (!front && px * px + py * py <= r * r) continue;
        const k = Math.floor((q - ringCfg.a) * r * 0.45 / P * 2);
        if (k % 3 === 2) continue;
        if (style.rings === "saturn" && q > 1.74 && q < 1.84) continue;
        if (!dither(cx + x, cy + y, style.dustyRings ? Math.min(0.45, ringCfg.dens) : ringCfg.dens)) continue;
        const lit = rx * lx + ry * ly > 0, ang = Math.atan2(ry / ringCfg.tilt, rx);
        let idx = style.rings === "saturn" ? [1, 2, 3, 2][k % 4] : 2;
        let c = ringRamp[Math.max(0, idx - (lit ? 0 : 1))];
        if (!style.dustyRings) for (const g of glints) if (Math.abs(wrapA(ang - g)) < 0.1 && lit) c = ringRamp[3]; // shimmering glint along the ring
        put(cx + x, cy + y, c);
      }
      if (!style.dustyRings) for (const g of glints) { // 4-point sparkle on the ring's glint (ice glints; dust does not)
        const q = (ringCfg.a + ringCfg.b) / 2, gx = q * r * Math.cos(g), gy = q * r * ringCfg.tilt * Math.sin(g);
        const rx = gx * Math.cos(ringCfg.rot) - gy * Math.sin(ringCfg.rot), ry = gx * Math.sin(ringCfg.rot) + gy * Math.cos(ringCfg.rot);
        if ((gy >= 0) !== front || (!front && rx * rx + ry * ry <= r * r)) continue;
        if (f % 4 < 3) plus(Math.round(cx + rx), Math.round(cy + ry), Math.round(P * (f % 4 === 1 ? 2.2 : 1.4)), hex("#FFF6D8"), ringRamp[3]);
      }
    };
    const nMoons = ringed ? style.moons : 0;
    const moons = Array.from({ length: nMoons }, (_, i) => {
      const a = Math.min(u(150), r * (ringCfg ? ringCfg.b + 0.5 : 1.7) + u(10 + i * 9)), b = a * 0.3;
      const ang = i * 2.1 + 0.6 + f * (0.06 / (1 + i * 0.35));
      return { a, b, x: cx + Math.round(a * Math.cos(ang)), y: cy + Math.round(b * Math.sin(ang)), back: Math.sin(ang) < 0, rad: (1 + ((seed >> (i * 3)) % 4) * 0.75) * P };
    });
    const trackC = mul(hex(UI.hairline_hi), 0.55);
    const track = (m, back) => { // dotted orbit: the far half is drawn before the body, the near half after it
      const n = Math.max(24, Math.floor((TAU * Math.sqrt((m.a * m.a + m.b * m.b) / 2)) / (4 * P)));
      for (let j = 0; j < n; j++) { const t = (j / n) * TAU; if ((Math.sin(t) < 0) === back) put(cx + Math.round(m.a * Math.cos(t)), cy + Math.round(m.b * Math.sin(t)), trackC); }
    };
    const moonRamp = PRE.violet.map(hex);
    const moon = (m) => disk(m.x, m.y, m.rad + 0.5, (x, y, dx, dy, d) => {
      const lit = (dx * lx + dy * ly) / (m.rad + 0.5);
      put(x, y, d > m.rad - 0.4 && lit > 0.2 ? tint : moonRamp[dither(x, y, 0.5 + lit * 0.6) ? 3 : 1]);
    });
    moons.forEach((m) => track(m, true));
    moons.filter((m) => m.back).forEach(moon);
    ringPix(false);
    if (core) core();
    else {
      const airy = !view.env || view.env.kind !== "SOLID" || view.env.atm !== "None"; // 13.3: a stripped world has no halo
      const hw = 3.6 * P * (view.env && view.env.atm === "Thin" ? 0.5 : 1);
      if (airy) ring(cx, cy, r + 1, r + 1 + hw, (x, y, dx, dy, d) => { // atmosphere halo: stepped dither shimmer
        const side = 0.45 + 0.55 * clamp01((dx * lx + dy * ly) / d + 0.4);
        if (dither(x, y, (1 - (d - r - 1) / hw) * side * 0.9, f & 7) && (((x >> 1) + (y >> 1) + f) & 3) !== 0) put(x, y, glowC);
      });
      ring(cx, cy, r, r + Math.max(1, P * 0.8), (x, y) => put(x, y, OUTLINE));
      sphere(cx, cy, r, star, f, texFor(kind, style, pal, sd, f));
    }
    ringPix(true);
    moons.forEach((m) => track(m, false));
    moons.filter((m) => !m.back).forEach(moon);
  }

  // Lumpy rock or snowball: radius varies with angle, slowly tumbling. kind small-body or loose-ice.
  function lumpy(kind, cx, cy, r, style, pal, star, f) {
    const R5 = pal.ramp.map(hex), ice = kind === "loose-ice", sd = hashStr(style.name || "world") % 97;
    const amps = ice ? [0.08, 0.06, 0.04, 0.025] : [0.16, 0.11, 0.07, 0.045];
    const ph = amps.map((_, k) => h2(sd, k + 3) * TAU), om = amps.map((_, k) => (k % 2 ? -1 : 1) * 0.02 * (k + 1));
    const Rth = (th) => { let s = 1; for (let k = 0; k < amps.length; k++) s += amps[k] * Math.cos((k + 2) * th + ph[k] + om[k] * f); return r * s * (ice ? 1.0 : 0.95); };
    const ang = f * 0.04, ca = Math.cos(ang), sa = Math.sin(ang);
    const [lx, ly] = lightOf(star, cx, cy);
    const craters = Array.from({ length: ice ? 0 : 9 }, (_, i) => ({ a: h2(sd, i) * TAU, rho: 0.12 + 0.55 * h2(sd + 1, i), rad: (0.1 + 0.17 * h2(sd + 2, i)) * r }));
    const ext = Math.ceil(r * 1.4) + 2;
    for (let y = -ext; y <= ext; y++) for (let x = -ext; x <= ext; x++) {
      const dx = x + 0.5, dy = y + 0.5, d = Math.hypot(dx, dy), th = Math.atan2(dy, dx), Rt = Rth(th);
      if (d > Rt + Math.max(1, P * 0.8)) continue;
      if (d > Rt) { put(cx + x, cy + y, OUTLINE); continue; }
      const nx = dx / (Rt * 1.05), ny = dy / (Rt * 1.05), nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const lam = clamp01(nx * lx * 0.8 + ny * ly * 0.8 + nz * 0.6);
      const bx = dx * ca + dy * sa, by = -dx * sa + dy * ca; // body-frame coordinates (tumbling)
      let idx = vn(bx / (r * 0.28), by / (r * 0.28)) > 0.55 ? 3 : vn(bx / (r * 0.14) + 7, by / (r * 0.14)) > 0.5 ? 2 : 1;
      if (ice && vn(bx / (r * 0.2) + 3, by / (r * 0.2)) > 0.45) idx = 4;
      for (const c of craters) {
        const cxp = Math.cos(c.a) * c.rho * r, cyp = Math.sin(c.a) * c.rho * r, dc = Math.hypot(bx - cxp, by - cyp);
        if (dc < c.rad) { const sl = ((bx - cxp) * (ca * lx - sa * ly) + (by - cyp) * (sa * lx + ca * ly)) / c.rad; idx = sl > 0.25 ? 0 : 3; }
        else if (dc < c.rad * 1.22 && ((bx - cxp) * (ca * lx - sa * ly) + (by - cyp) * (sa * lx + ca * ly)) < 0) idx = 4;
      }
      const lv = lam * 4; let k = Math.floor(lv); if (k < 4 && dither(cx + x, cy + y, lv - k)) k++;
      let col = (style.look === "volcanic" && idx >= 3) ? LAVA[1 + ((h2(bx | 0, by | 0) * 3) | 0) % 3] : mix(VOID, R5[idx], LEVELS[k]);
      col = thermal(cx + x, cy + y, col, nx, ny, nz, [lx * 0.8, ly * 0.8, 0.6], f, bx / r, by / r);
      if (d > Rt - 1.2 * P && nx * lx + ny * ly > 0.3) col = star.tint;
      put(cx + x, cy + y, col);
    }
  }

  // 13.4 A: comet coma and tail. strength 0..1 = clamp((T_eq - 170) / 80). The tail points directly away from the star.
  function comaTail(cx, cy, r, strength, pal, star, f, sd) {
    const [lx, ly] = lightOf(star, cx, cy), glowC = hex(S13.comet_ion_tail[3]), dust = S13.comet_dust_tail.slice(0, 3).map(hex);
    const halo = r * (1.4 + 0.8 * strength);
    ring(cx, cy, r * 0.6, halo, (x, y, dx, dy, d) => { // starts inside the limb: a lumpy nucleus is not round, so no dark gap
      const v = (1 - (d - r * 0.6) / (halo - r * 0.6)) * (0.3 + 0.35 * strength) * (0.5 + vn(dx / (r * 0.35) + f * 0.3, dy / (r * 0.35)));
      if (dither(x, y, v, f & 7)) put(x, y, mix(VOID, glowC, 0.7));
    });
    const tx = -lx, ty = -ly, nxp = -ty, nyp = tx, len = r * (2 + 4.5 * strength), rg = rng(sd + 11), n = Math.round(260 + 520 * strength);
    for (let i = 0; i < n; i++) {
      const s0 = rg(), lat = (rg() - 0.5) * 2, s = (s0 + f * 0.035) % 1, spread = s * r * 1.1 * lat + (rg() - 0.5) * 2;
      const x = cx + tx * (r + s * len) + nxp * spread, y = cy + ty * (r + s * len) + nyp * spread;
      if (!dither(Math.round(x), Math.round(y), 1 - s * 0.9)) continue;
      dot(x, y, s < 0.4 ? mix(glowC, WHITE, 0.3 * (1 - s)) : mix(VOID, dust[i % 3], 1 - s * 0.5), i % 5 === 0 ? Math.max(1, Math.round(P)) : 1);
    }
  }
  // 13.3 active stripping (0.5 <= q < 2) and 13.4 E hot Jupiter outflow: a wispy pixel tail streaming straight away from
  // the star. strength 0..1 sets its length. Drawn before the body so the body covers its root.
  function escapeTail(cx, cy, r, strength, cols, star, f, sd, wide) {
    if (!(strength > 0)) return;
    const [lx, ly] = lightOf(star, cx, cy), tx = -lx, ty = -ly, nxp = -ty, nyp = tx;
    const len = r * (1.2 + (wide ? 3.2 : 4.2) * strength), rg = rng(sd + 29), n = Math.round((wide ? 900 : 650) * (0.35 + strength));
    for (let i = 0; i < n; i++) {
      const s0 = rg(), side = (rg() - 0.5) * 2, s = (s0 + f * 0.025 * (0.7 + 0.6 * rg())) % 1;
      const w = r * (wide ? 0.95 : 0.7) * (1 - 0.45 * s) + r * 0.35 * s; // starts as wide as the limb, wisps thin out
      const wob = Math.sin(s * 9 + i + f * 0.3) * r * 0.08 * s;
      const x = cx + tx * (r * 0.6 + s * len) + nxp * (side * w + wob), y = cy + ty * (r * 0.6 + s * len) + nyp * (side * w + wob);
      if (!dither(Math.round(x), Math.round(y), (1 - s) * (0.55 + 0.45 * strength), f & 3)) continue;
      dot(x, y, s < 0.3 ? cols[2] : s < 0.65 ? cols[1] : cols[0], s < 0.5 && i % 3 === 0 ? Math.max(1, Math.round(P * 0.8)) : 1);
    }
  }

  // Fluff: a wispy, semi-transparent dithered cloud. No rim, no outline, nothing round about it.
  function fluff(cx, cy, r, pal, f, sd) {
    const R5 = pal.ramp.map(hex), rc = r * 2.1, ext = Math.ceil(rc * 1.35), glowC = hex(pal.glow);
    for (let y = -ext; y <= ext; y++) for (let x = -ext; x <= ext; x++) {
      const dx = x + 0.5, dy = y + 0.5, d2 = (dx * dx + dy * dy) / (rc * rc);
      if (d2 > 1.8) continue;
      const sw = f * 0.012, ca = Math.cos(sw), sa = Math.sin(sw), qx = (dx * ca - dy * sa) / (rc * 0.5), qy = (dx * sa + dy * ca) / (rc * 0.34);
      const wisp = fbm(qx + f * 0.05 + sd, qy * 0.6 + sd * 0.3), n = 0.6 * wisp + 0.4 * fbm(qx * 2.3 - f * 0.03, qy * 1.7 + 4);
      const t = Math.pow(clamp01((n - 0.27) * 2.7), 0.95) * Math.exp(-d2 * 1.4);
      if (t < 0.04 || !dither(cx + x, cy + y, t * 1.2, f & 3)) continue;
      blend(cx + x, cy + y, t > 0.55 ? R5[4] : t > 0.34 ? R5[3] : t > 0.16 ? R5[2] : R5[1], 0.5 + 0.4 * t);
      if (t > 0.45 && h2(cx + x + f, cy + y) > 0.985) put(cx + x, cy + y, glowC);
    }
  }

  // ---------- stars and exotic objects ----------
  const starRamp = (t) => [mix(t, [0, 0, 0], 0.62), mix(t, [0, 0, 0], 0.4), mix(t, [0, 0, 0], 0.16), t, mix(t, WHITE, 0.7)];
  // A blazing plasma sphere in the locked tint: rotating granulation, limb darkening, arching flares, a shimmering corona.
  function plasmaStar(cx, cy, r, tint, giant, f) {
    const R5 = starRamp(tint), rot = f * 0.05;
    const reach = giant ? 2.3 : 1.75;
    ring(cx, cy, r * 1.02, r * reach, (x, y, dx, dy, d) => {
      const v = Math.pow(1 - (d - r) / (r * (reach - 1)), 1.6) * (0.75 + 0.25 * Math.sin(f * 0.9 + Math.atan2(dy, dx) * 5));
      if (dither(x, y, v * 0.8, f & 7)) put(x, y, v > 0.5 ? mix(tint, WHITE, 0.25) : mix(VOID, tint, 0.55 + 0.3 * v));
    });
    disk(cx, cy, r, (x, y, dx, dy, d) => {
      const nx = dx / r, ny = dy / r, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const lat = Math.asin(ny), lon = Math.atan2(nx, nz) + rot;
      let g = fbm(lon * 4 + 3, lat * 5 + f * 0.02) * 0.85 + (1 - nz) * -0.35 + 0.2;
      let idx = Math.max(0, Math.min(4, Math.floor(g * 5.2 - 0.2)));
      if (dither(x, y, g * 5.2 % 1, f & 3)) idx = Math.min(4, idx + 1);
      put(x, y, R5[Math.max(idx, nz > 0.35 ? 2 : 1)]); // limb darkening comes from the g term above
    });
    ring(cx, cy, r - 1.2 * P, r, (x, y) => put(x, y, mix(tint, WHITE, 0.5)));
    for (let k = 0; k < 3; k++) { // flares: arches that swell and fade
      const th = k * 2.1 + f * 0.012 + 0.5, hgt = r * 0.32 * (0.5 + 0.5 * Math.sin(f * 0.32 + k * 1.9));
      if (hgt < r * 0.08) continue;
      for (let i = 0; i <= 22; i++) { const t = i / 22, a = th + (t - 0.5) * 0.55, rr = r + hgt * Math.sin(Math.PI * t); dot(cx + rr * Math.cos(a), cy + rr * Math.sin(a), t > 0.2 && t < 0.8 ? mix(tint, WHITE, 0.55) : tint, Math.max(1, Math.round(P * 0.8))); }
    }
    const spike = r * (reach + 0.35 + 0.15 * Math.sin(f * 0.7));
    for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4 + 0.2, c = k % 2 ? mix(VOID, tint, 0.6) : tint; for (let i = Math.round(r * 1.05); i < spike * (k % 2 ? 0.8 : 1); i += 2) if (dither(i, k, 1 - i / spike)) put(cx + i * Math.cos(a), cy + i * Math.sin(a), c); }
  }

  // Unstable (6a): gravity wins. A flickering crimson-gold core with rings pulling inward and warning ticks.
  function unstable(cx, cy, r, pal, f) {
    const R5 = pal.ramp.map(hex), RM = Math.round(r * 2.6), span = RM - r * 0.5;
    ring(cx, cy, r * 0.8, r * 2.0, (x, y, dx, dy, d) => { if (dither(x, y, (1 - (d - r * 0.8) / (r * 1.2)) * 0.42, f & 7)) put(x, y, mix(VOID, R5[2], 0.6)); });
    for (let k = 0; k < 4; k++) {
      const rr = RM - ((f * 3.2 * P + (k * span) / 4) % span), w = Math.max(1, P * 1.2), v = 1 - (rr - r * 0.5) / span;
      ring(cx, cy, rr, rr + w, (x, y, dx, dy, d) => { if (dither(x, y, 0.35 + 0.65 * v, f & 3)) put(x, y, R5[v > 0.6 ? 4 : v > 0.3 ? 3 : 2]); });
    }
    for (let k = 0; k < 12; k++) { // ticks sliding inward along spokes
      const a = (k * TAU) / 12 + (f % 2) * 0.02, rr = RM * 0.9 - ((f * 2.4 * P + k * 7 * P) % (RM * 0.6));
      line(cx + rr * Math.cos(a), cy + rr * Math.sin(a), cx + (rr - 3 * P) * Math.cos(a), cy + (rr - 3 * P) * Math.sin(a), R5[3], 1, 1);
    }
    const pulse = 1 + 0.12 * Math.sin(f * 1.1);
    disk(cx, cy, r * 0.62 * pulse, (x, y, dx, dy, d) => {
      const g = 1 - d / (r * 0.62 * pulse) + (vn(dx / (r * 0.18) + f * 0.4, dy / (r * 0.18)) - 0.5) * 0.7;
      put(x, y, R5[Math.max(0, Math.min(4, Math.floor(g * 4.6) + 1))]);
    });
    if (f % 7 === 3) for (let y = -Math.round(r); y < r; y += 2 * ks) { const jx = Math.round((h2(f, y) - 0.5) * 8 * P); if (Math.abs(y) < r * 0.6) line(cx - r * 0.5 + jx, cy + y, cx + r * 0.5 + jx, cy + y, R5[4], 1, 1); } // glitch tear
  }

  // Too compressed (6b): pressure wins. A strained hot core, arcs of pressure pushing outward.
  function tooCompressed(cx, cy, r, pal, f) {
    const R5 = pal.ramp.map(hex), r0 = r * 0.5, span = r * 2.2;
    ring(cx, cy, r0, r0 * 2.2, (x, y, dx, dy, d) => { if (dither(x, y, (1 - (d - r0) / (r0 * 1.2)) * 0.6, f & 7)) put(x, y, mix(VOID, R5[2], 0.75)); });
    for (let k = 0; k < 4; k++) {
      const rr = r0 * 1.2 + ((f * 2.1 * P + (k * span) / 4) % span), fade = 1 - (rr - r0) / (span + r0);
      for (let j = 0; j < 5; j++) {
        const a0 = (j * TAU) / 5 + f * 0.12 + k * 0.7, len = 0.55;
        ring(cx, cy, rr, rr + Math.max(1, P * 1.4), (x, y, dx, dy, d) => { const a = wrapA(Math.atan2(dy, dx) - a0); if (a > 0 && a < len && dither(x, y, fade * 1.1)) put(x, y, R5[fade > 0.6 ? 4 : fade > 0.3 ? 3 : 2]); });
      }
    }
    const tense = 1 + 0.1 * (f % 2 ? 1 : -1);
    disk(cx, cy, r0 * tense, (x, y, dx, dy, d) => { const g = 1 - d / (r0 * tense); put(x, y, g > 0.6 ? R5[4] : g > 0.3 ? R5[3] : dither(x, y, 0.5) ? R5[2] : R5[1]); });
    for (let k = 0; k < 8; k++) { const a = (k * TAU) / 8 + f * 0.05, rr = r0 * 1.05 + (h2(k, f % 4) * 0.5) * r0; line(cx + r0 * 0.7 * Math.cos(a), cy + r0 * 0.7 * Math.sin(a), cx + rr * Math.cos(a), cy + rr * Math.sin(a), R5[4], 1, 1); } // strain cracks
  }

  function whiteDwarf(cx, cy, f, tintHex) {
    const spr = spriteFrame("object:white-dwarf", 0), tint = hex(tintHex || "#BBCCFF"), blue = hex("#BBCCFF"), sr = 5 * ks;
    ring(cx, cy, sr, sr * 3.4, (x, y, dx, dy, d) => { if (dither(x, y, (1 - (d - sr) / (sr * 2.4)) * 0.8, f & 7)) put(x, y, mix(VOID, blue, 0.7)); });
    const L = u(34) + (f % 4 === 1 ? u(6) : f % 4 === 3 ? -u(3) : 0);
    for (let i = sr; i < L; i++) { const c = i < L * 0.5 ? WHITE : mix(blue, VOID, (i - L * 0.5) / (L * 0.5)); const w = i < L * 0.35 ? 1 : 0; put(cx + i, cy, c); put(cx - i, cy, c); put(cx, cy + i, c); put(cx, cy - i, c); if (w) { put(cx + i, cy + 1, c); put(cx - i, cy - 1, c); put(cx + 1, cy - i, c); put(cx - 1, cy + i, c); } }
    for (let i = sr; i < L * 0.45; i += 2) { const c = mix(blue, VOID, i / (L * 0.45)); put(cx + i * 0.72, cy + i * 0.72, c); put(cx - i * 0.72, cy - i * 0.72, c); put(cx + i * 0.72, cy - i * 0.72, c); put(cx - i * 0.72, cy + i * 0.72, c); }
    if (spr) blit(spr, cx, cy, ks); else disk(cx, cy, sr, (x, y) => put(x, y, WHITE));
    void tint;
  }

  function neutronStar(cx, cy, f) {
    const spr = spriteFrame("object:neutron-star", f >> 1), tilt = 0.6;
    const ca = Math.cos(tilt), sa = Math.sin(tilt);
    for (const s of [u(14), u(22), u(32)]) { // dipole field lines r = s sin^2(theta) about the tilted magnetic axis
      for (let i = 1; i < 60; i++) {
        const th = (i / 60) * Math.PI, rr = s * Math.sin(th) ** 2 * 1.4, ax = rr * Math.cos(th), ay = rr * Math.sin(th);
        for (const sg of [1, -1]) {
          const x = cx + sg * (ax * ca - ay * sa), y = cy + sg * (ax * sa + ay * ca);
          if (!dither(Math.round(x), Math.round(y), 0.55)) continue;
          const bright = ((i + f * 2) % 14) < 3;
          put(x, y, bright ? WHITE : mix(VOID, CYAN, 0.8 - s / u(60)));
        }
      }
    }
    const bm = tilt + (f % 12) * (Math.PI / 6); // the pulsar beam: stepped sweep of a thin dithered cone
    for (const sg of [1, -1]) for (let i = u(4); i < u(70); i++) {
      const w = Math.max(0.6, i * 0.07), v = (1 - i / u(70)) * 0.95;
      for (let j = -w; j <= w; j += 1) { const x = cx + sg * (i * Math.cos(bm) - j * Math.sin(bm)), y = cy + sg * (i * Math.sin(bm) + j * Math.cos(bm)); if (dither(Math.round(x), Math.round(y), v * (1 - Math.abs(j) / (w + 1)))) put(x, y, Math.abs(j) < w * 0.35 ? WHITE : CYAN); }
    }
    if (spr) blit(spr, cx, cy, ks); else disk(cx, cy, u(3), (x, y) => put(x, y, WHITE));
  }

  const dust = Array.from({ length: 46 }, (_, i) => ({ a: 24 + 46 * h2(i, 3), th: h2(i, 5) * TAU, big: i % 6 === 0, dop: i % 9 === 0 }));
  function blackHoleDust(cx, cy, f) {
    const sh = 16 * ks, tilt = -0.2, ct = Math.cos(tilt), st = Math.sin(tilt);
    for (const p of dust) {
      const th = p.th + f * (0.13 / Math.pow(p.a / 30, 1.5)), a = p.a * ks, ex = a * Math.cos(th), ey = a * 0.27 * Math.sin(th);
      const x = cx + ex * ct - ey * st, y = cy + ex * st + ey * ct;
      if (Math.sin(th) < 0 && Math.hypot(x - cx, y - cy) < sh * 1.05) continue; // behind the shadow
      const k = BH[Math.max(0, Math.min(7, 7 - Math.floor(((p.a - 24) / 46) * 8)))];
      dot(x, y, p.dop && Math.cos(th) > 0.5 ? hex(BHA.doppler_speckle) : k, p.big ? Math.max(1, Math.round(P)) : 1);
    }
  }
  function blackHole(cx, cy, f) {
    const spr = spriteFrame("object:black-hole", 0);
    if (spr) blit(spr, cx, cy, ks); else { disk(cx, cy, 16 * ks + 1, (x, y, dx, dy, d) => put(x, y, d > 16 * ks ? hex(BHA.photon_ring) : [0, 0, 0])); }
    blackHoleDust(cx, cy, f);
  }

  function brownDwarf(cx, cy, f) {
    const spr = spriteFrame("object:brown-dwarf", 0), R = 30 * ks, em = [hex("#7A3522"), hex("#C2552D"), hex("#FF9F43")];
    ring(cx, cy, R, R * 1.45, (x, y, dx, dy, d) => { const v = (1 - (d - R) / (R * 0.45)) * 0.5 * (0.6 + 0.4 * vn(x / 9 + f * 0.2, y / 9 - f * 0.5)); if (dither(x, y, v, f & 7) && ((y + f) & 1)) put(x, y, mix(VOID, em[0], 0.9)); }); // heat shimmer
    if (spr) blit(spr, cx, cy, ks); else disk(cx, cy, R, (x, y) => put(x, y, em[0]));
    for (let i = 0; i < 7; i++) { const s = (h2(i, 1) + f * 0.025 * (0.6 + h2(i, 2))) % 1; dot(cx + (h2(i, 3) - 0.5) * R * 1.6 + Math.sin(s * 9 + i) * 3, cy + R * 0.9 - s * R * 2.3, mix(em[1], em[2], s), 1 + (i % 3 === 0 ? 1 : 0)); } // rising embers
  }

  // ---------- phase transitions (age counts frames since the class changed; the object is hidden while `hide` is true) ----------
  function transition(kind, age, cx, cy, tint) {
    const t = age;
    if (kind === "star") {
      const rr = t * u(7), v = 1 - t / FX.transitions.star;
      if (t < 7) disk(cx, cy, u(30) * (1 - t / 7), (x, y, dx, dy, d) => { if (dither(x, y, 0.85 - t * 0.1)) put(x, y, WHITE); });
      ring(cx, cy, rr, rr + u(6), (x, y) => { if (dither(x, y, v)) put(x, y, t < 6 ? mix(tint, WHITE, 0.6) : tint); });
      for (let k = 0; k < 12; k++) { const a = (k * TAU) / 12 + 0.3, len = u(8) * t * (1 - t / 20); for (let i = 4; i < len; i += 2) put(cx + (u(16) + i) * Math.cos(a), cy + (u(16) + i) * Math.sin(a), i % 4 ? tint : WHITE); }
      return false;
    }
    if (kind === "white-dwarf") {
      if (t < 2) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (dither(x, y, t === 0 ? 0.5 : 0.22)) blend(x, y, WHITE, 0.55);
      if (t < 8) { const rr = Math.max(u(4), u(80) - t * u(10)); disk(cx, cy, rr, (x, y, dx, dy, d) => put(x, y, d > rr - 2 * P ? hex("#BBCCFF") : WHITE)); ring(cx, cy, rr, rr + 2 * P, (x, y) => put(x, y, hex("#7DEAFF"))); }
      else if (t < 13) { const rr = (t - 7) * u(9); ring(cx, cy, rr, rr + Math.max(1, P), (x, y) => { if (dither(x, y, 1 - (t - 7) / 6)) put(x, y, WHITE); }); }
      return t < 7;
    }
    if (kind === "neutron-star") {
      if (t < 5) { const rr = u(70) * (1 - t / 5) ** 2 + u(3); ring(cx, cy, rr, rr + Math.max(1, P), (x, y) => put(x, y, t < 3 ? WHITE : CYAN)); }
      if (t >= 3) {
        const a = 0.6 + ((t - 3) * Math.PI) / 7, v = 1 - (t - 3) / 15, L = u(110);
        for (const sg of [1, -1]) for (let i = u(6); i < L; i++) { const w = Math.max(0, 2.2 * P * (1 - i / L)); for (let j = -w; j <= w; j += 1) { const x = cx + sg * (i * Math.cos(a) - j * Math.sin(a)), y = cy + sg * (i * Math.sin(a) + j * Math.cos(a)); if (dither(Math.round(x), Math.round(y), v * (1 - i / L) * (Math.abs(j) < w * 0.4 ? 1.5 : 0.8))) put(x, y, Math.abs(j) < w * 0.4 ? WHITE : CYAN); } }
      }
      return t < 3;
    }
    if (kind === "black-hole") {
      const imp = 10;
      if (t < imp) for (let i = 0; i < 70; i++) {
        const a = h2(i, 1) * TAU, r0 = u(70 + 70 * h2(i, 2)), q = 1 - t / imp, rr = r0 * q * q + u(14), tr = 3;
        for (let j = 0; j < tr; j++) { const q2 = Math.max(0, 1 - (t - j * 0.5) / imp), r2 = r0 * q2 * q2 + u(14); dot(cx + r2 * Math.cos(a + (1 - q2) * 1.4), cy + r2 * Math.sin(a + (1 - q2) * 1.4) * 0.8, mix(VOID, BH[(i + 2) % 8], 1 - j * 0.3), j ? 1 : 2); }
        void rr;
      }
      if (t >= imp && t < imp + 5) { const rr = 16 * ks, v = 1 - (t - imp) / 5; ring(cx, cy, rr, rr + Math.max(1, P) * (t - imp < 2 ? 2 : 1), (x, y) => put(x, y, hex(BHA.photon_ring))); ring(cx, cy, rr, rr * 1.45, (x, y, dx, dy, d) => { if (dither(x, y, v * (1 - (d - rr) / (rr * 0.45)))) put(x, y, BH[6]); }); }
      return t < imp;
    }
    return false;
  }

  const objRadius = (kind, r) => ({ star: r, "brown-dwarf": 30 * ks, "white-dwarf": 5 * ks, "neutron-star": 6 * ks, "black-hole": 16 * ks, fluff: r * 1.5, unstable: r * 0.8, "too-compressed": r * 0.6 }[kind] || r);

  // view: { phys, d, style, palette, scene, ownTint, animate, transition, clean }
  function draw(view, frame = 0) {
    const f = view.animate ? frame : 0;
    backdrop(f, view.clean);
    const star = hostStar(view.style.star, view.style.distance, f);
    const cx = u(182), cy = u(94), kind = view.scene.object, pal = view.palette;
    const rBase = Math.max(7, Math.min(52, 15 + (Math.log10(view.phys.R) - 5) * 7.5));
    const r = u(["small-body", "loose-ice", "fluff"].includes(kind) ? Math.max(rBase, kind === "fluff" ? 24 : 22) : rBase);
    const sd = hashStr(view.style.name || "world") % 53;
    const tr = !view.clean && view.transition && view.animate ? view.transition : null;
    let hide = false;
    if (tr) hide = transition(tr.kind, tr.age, cx, cy, hex(view.ownTint));
    // Section 13 cues for planets (pf-env.js): thermal tint, day/night split, molten day side, tails, coma
    const env = view.env || null;
    const rgbA = (t) => (t ? [hex(t[0]), t[1]] : null);
    THERM = null;
    if (env && (env.kind === "SOLID" || env.kind === "ENVELOPE") && env.tint) {
      const dn = env.cue ? [env.cue.Tday, env.cue.Tnight] : env.dayNight;
      THERM = { tint: rgbA(env.tint), locked: !!env.locked, day: dn ? rgbA(thermTint(dn[0])) : null, night: dn ? rgbA(thermTint(dn[1])) : null,
        lava: !!(env.cue && env.cue.daysideLava && env.surface !== "Lava") };
    } else if (env && env.locked && env.kind === "ENVELOPE") THERM = { tint: null, locked: true }; // brown dwarf: no tint, still locked
    const bodyR = kind === "brown-dwarf" ? 30 * ks : r;
    if (!hide && env) {
      if (env.kind === "SOLID" && env.tail > 0) escapeTail(cx, cy, bodyR, env.tail, S13.atmosphere_escape.slice(1).map(hex), star, f, sd, false);
      if (env.kind === "ENVELOPE" && env.tail > 0) escapeTail(cx, cy, bodyR, env.tail, [S13.hot_gas_outflow[2], S13.hot_gas_outflow[4], S13.hot_gas_outflow[5]].map(hex), star, f, sd, true);
      if (env.coma != null) comaTail(cx, cy, bodyR, env.coma, pal, star, f, sd);
    }
    if (!hide) switch (kind) {
      case "black-hole": blackHole(cx, cy, f); break;
      case "neutron-star": neutronStar(cx, cy, f); break;
      case "white-dwarf": whiteDwarf(cx, cy, f); break;
      case "brown-dwarf": planetBody(kind, cx, cy, bodyR, view.style, pal, star, f, view, () => brownDwarf(cx, cy, f)); break;
      case "star": {
        const rs = Math.round(Math.max(u(12), Math.min(u(52), u(24 + 9 * Math.log10(view.phys.R / 6.957e8)))));
        plasmaStar(cx, cy, rs, hex(view.ownTint), !!view.d.cls.note || view.phys.R > 7e9, f); break;
      }
      case "unstable": unstable(cx, cy, Math.max(u(14), Math.min(u(30), r)), pal, f); break;
      case "too-compressed": tooCompressed(cx, cy, Math.max(u(14), Math.min(u(26), r)), pal, f); break;
      case "fluff": fluff(cx, cy, r, pal, f, sd); break;
      case "small-body": case "loose-ice": planetBody(kind, cx, cy, r, view.style, pal, star, f, view, () => lumpy(kind, cx, cy, r, view.style, pal, star, f)); break;
      default: planetBody(kind, cx, cy, r, view.style, pal, star, f, view);
    }
    if (view.phys.altitudeOn && view.phys.h > 0) {
      const rr = Math.round(objRadius(kind, r));
      const hp = Math.max(u(3), Math.min(cy - rr - u(12), Math.round(rr * (view.phys.h / view.phys.R))));
      const cyan = CYAN, gold = GOLD;
      for (let i = 0; i < rr; i++) put(cx, cy - i, cyan);
      for (let i = 0; i <= hp; i++) if (i % 2 === 0 || i === hp) put(cx, cy - rr - i, gold);
      for (let dx = -2 * ks; dx <= 2 * ks; dx++) put(cx + dx, cy - rr - hp, gold);
      for (let t = 0; t < 720; t += 3) if ((t / 3) % 2 === 0) put(cx + Math.round((rr + hp) * Math.cos(t * Math.PI / 360)), cy + Math.round((rr + hp) * Math.sin(t * Math.PI / 360)), mul(gold, 0.55));
      text("R", cx + u(3), cy - Math.round(rr / 2) - u(4), cyan);
      text("h", cx + u(4), cy - rr - Math.round(hp / 2) - u(4), gold);
    }
    text(`[ ${(view.style.name || "UNNAMED").toUpperCase()} ]`, u(6), H - u(12), hex(UI.text_2));
    if (view.scene.override) { const t2 = `[ ${view.d.cls.label.toUpperCase()} ]`; text(t2, W - u(6) - tw(t2), u(6), GOLD); }
    if (env && env.temp != null) { // live temperature tag, bottom right, in the thermal ramp color when tinted
      const t3 = `[ ${Math.round(env.temp)} K${env.locked ? " LOCKED" : ""} ]`, tc = env.tint && env.tint[1] > 0 ? mix(hex(env.tint[0]), WHITE, 0.3) : hex(UI.text_2);
      text(t3, W - u(6) - tw(t3), H - u(12), tc);
    }
    THERM = null;
    ctx.putImageData(img, 0, 0);
  }
  return { draw, canvas, W, H, P };
}

// Largest whole-number scale that fits, in device pixels, so every logical pixel is an exact square (spec 15.2).
export function integerScale(availCssW, availCssH, dpr = 1, w = SCENE.w, h = SCENE.h) {
  const k = Math.max(1, Math.floor(Math.min((availCssW * dpr) / w, (availCssH * dpr) / h)));
  return { k, cssW: (w * k) / dpr, cssH: (h * k) / dpr };
}
// Pick the internal density: the finest grid (2x, then 1.5x) whose whole-number scale fits, favoring the larger picture
// when 2x would leave it noticeably smaller. When even 1.5x cannot fit at 1:1 (a small low-density window) the base 1x grid is used.
export function pickDensity(availCssW, availCssH, dpr = 1) {
  const fine = SCENE.densities.filter((P) => P > 1).map((P) => {
    const w = SCENE.w * P, h = SCENE.h * P;
    return { P, fits: availCssW * dpr >= w && availCssH * dpr >= h, s: integerScale(availCssW, availCssH, dpr, w, h) };
  }).filter((x) => x.fits);
  if (!fine.length) return 1;
  const best = Math.max(...fine.map((x) => x.s.cssW));
  return fine.find((x) => x.s.cssW >= best * 0.85).P;
}
