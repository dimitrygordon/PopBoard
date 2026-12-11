// Planet Forge pixel renderer. Composites a 320 x 180 logical scene in its own pixel buffer: Leo's sprites
// (hard alpha) plus procedural layers that must scale with the student's numbers (planet body from Leo's texture
// masks, rim, halo, rings, moons, altitude marks). Every shade uses ordered Bayer 8x8 dithering. No gradients,
// no smoothing. The page scales the canvas by whole numbers only.
import { SCENE, STAR_CLASSES, HUD } from "./pf-config.js?v=20261211a";
import { PALETTE } from "./pf-palette.js?v=20261211a";

const W = SCENE.w, H = SCENE.h;
const B8 = PALETTE.bayer_8x8;
const thr = (x, y, s = 0) => (B8[y & 7][(x + s) & 7] + 0.5) / 64;
export const dither = (x, y, v, s = 0) => v > thr(x, y, s);

export function hex(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const lum = (c) => 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function hashStr(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

const UI = PALETTE.ui;
const VOID = hex(UI.void), OUTLINE = hex(UI.outline), WHITE = [255, 255, 255];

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

// ---- in-scene tag text: Press Start 2P at 8 px (Leo's canvas font), thresholded to hard pixels; 3 x 5 fallback ----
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
const textCache = new Map();
let pixelFontReady = false;
export function setPixelFontReady(v) { pixelFontReady = v; textCache.clear(); }
function textMask(s) {
  const key = (pixelFontReady ? "p:" : "f:") + s;
  if (textCache.has(key)) return textCache.get(key);
  let m;
  if (pixelFontReady && typeof document !== "undefined") {
    const cv = document.createElement("canvas"); cv.width = s.length * 8 + 2; cv.height = 10;
    const cx = cv.getContext("2d", { willReadFrequently: true });
    cx.font = '8px "Press Start 2P"'; cx.textBaseline = "top"; cx.fillStyle = "#fff"; cx.fillText(s, 0, 1);
    const d = cx.getImageData(0, 0, cv.width, cv.height).data;
    const bits = new Uint8Array(cv.width * cv.height);
    for (let i = 0; i < bits.length; i++) bits[i] = d[i * 4 + 3] > 127 ? 1 : 0;
    m = { w: cv.width, h: cv.height, bits };
  } else {
    const w = s.length * 4, bits = new Uint8Array(w * 5);
    [...s.toUpperCase()].forEach((ch, k) => { const g = F3[ch] || F3["?"]; for (let i = 0; i < 15; i++) if (g[i] === "1") bits[(i / 3 | 0) * w + k * 4 + (i % 3)] = 1; });
    m = { w, h: 5, bits };
  }
  textCache.set(key, m);
  return m;
}
export function textWidth(s) { return textMask(s).w; }

export function createRenderer(canvas, art = { sprites: {}, textures: {} }) {
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = false;
  const img = ctx.createImageData(W, H);
  const buf = img.data;
  const starCache = {};
  const put = (x, y, c) => {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 4;
    buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2]; buf[i + 3] = 255;
  };
  const text = (s, x, y, c) => { const m = textMask(s); for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) if (m.bits[j * m.w + i]) put(x + i, y + j, c); };
  const blit = (px, cx, cy, k = 1) => { // hard-alpha composite, whole-number scale k, centered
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
  const spikes = (cx, cy, len, c, c2) => {
    for (let i = 1; i <= len; i++) {
      if (i > len * 0.6 && i % 2) continue;
      const col = i > len * 0.6 ? c2 : c;
      put(cx + i, cy, col); put(cx - i, cy, col); put(cx, cy + i, col); put(cx, cy - i, col);
    }
  };

  function background(frame) {
    const bd = spriteFrame("backdrop", 0);
    if (bd) buf.set(bd.data.subarray(0, buf.length));
    else for (let i = 0; i < buf.length; i += 4) { buf[i] = VOID[0]; buf[i + 1] = VOID[1]; buf[i + 2] = VOID[2]; buf[i + 3] = 255; }
    // stepped twinkle: a few stars swap between two brightness frames
    const r = rng(11);
    for (let i = 0; i < 14; i++) {
      const x = (r() * W) | 0, y = (r() * H) | 0, c = [hex(UI.text), hex(UI.cyan), hex(UI.gold_hi)][i % 3];
      put(x, y, (frame + i) % 6 < 3 ? c : mul(c, 0.4));
    }
  }

  function hostStar(cls, distance01, frame) {
    const tint = hex(STAR_CLASSES[cls].tint);
    // Leo's 96 x 96 host sprites, always 1x (the disc size already encodes class, per palette star_size_rule).
    // Distance slides the star toward the corner; it never scales the sprite.
    const sx = 44 - Math.round(distance01 * 14), sy = 46 - Math.round(distance01 * 10);
    const raw = spriteFrame("host:" + cls, 0);
    if (raw) {
      starCache[cls] = starCache[cls] || recolorStar(raw, cls);
      blit(starCache[cls], sx, sy, 1);
    } else {
      const core = Math.max(2, Math.round(3 + 3 * Math.log2(1 + STAR_CLASSES[cls].relDiameter) * (1.2 - distance01)));
      ring(sx, sy, core, core * 2.6, (x, y, dx, dy, d) => { const v = 1 - (d - core) / (core * 1.6); if (dither(x, y, v * 0.85, frame & 1)) put(x, y, v > 0.55 ? tint : mix(VOID, tint, 0.55)); });
      disk(sx, sy, core, (x, y, dx, dy, d) => put(x, y, d < core * 0.55 ? WHITE : tint));
      spikes(sx, sy, core * 2 + 4, tint, mix(VOID, tint, 0.6));
    }
    return { x: sx, y: sy, tint };
  }

  // Styled planet: Leo's texture index mask recolored with the student's ramp, then star lighting by dithering.
  function planet(cx, cy, r, style, pal, star, frame, view) {
    const ramp = pal.ramp.map(hex), glowC = hex(pal.glow), tint = star.tint, ringRamp = pal.ring.map(hex);
    const accents = pal.accents ? pal.accents.map(hex) : null;
    let lx = star.x - cx, ly = star.y - cy; const ln = Math.hypot(lx, ly) || 1; lx /= ln; ly /= ln;
    const L = [lx * 0.8, ly * 0.8, 0.6];
    const seed = hashStr(style.name || "world");
    const tex = art.textures && art.textures[style.look];
    const LEVELS = [0.22, 0.42, 0.64, 0.84, 1.0];
    const ringCfg = { faint: { a: 1.35, b: 1.95, tilt: 0.28, rot: 0, dens: 0.45 }, saturn: { a: 1.3, b: 2.25, tilt: 0.32, rot: 0, dens: 1 }, tilted: { a: 1.3, b: 2.1, tilt: 0.55, rot: -0.38, dens: 1 } }[style.rings];
    const ringPix = (front) => {
      if (!ringCfg) return;
      const cs = Math.cos(ringCfg.rot), sn = Math.sin(ringCfg.rot), ext = Math.ceil(r * ringCfg.b) + 2;
      for (let y = -ext; y <= ext; y++) for (let x = -ext; x <= ext; x++) {
        const px = x + 0.5, py = y + 0.5;
        const rx = px * cs + py * sn, ry = -px * sn + py * cs;
        if ((ry >= 0) !== front) continue;
        const q = Math.hypot(rx / r, ry / (r * ringCfg.tilt));
        if (q < ringCfg.a || q > ringCfg.b) continue;
        if (!front && px * px + py * py <= r * r) continue;
        const k = Math.floor((q - ringCfg.a) * r * 0.9);
        if (k % 3 === 2) continue;
        if (style.rings === "saturn" && q > 1.74 && q < 1.84) continue; // Cassini-style gap
        if (!dither(cx + x, cy + y, ringCfg.dens)) continue;
        const lit = rx * lx + ry * ly > 0;
        const idx = style.rings === "saturn" ? [1, 2, 3, 2][k % 4] : 2;
        put(cx + x, cy + y, ringRamp[Math.max(0, idx - (lit ? 0 : 1))]);
      }
    };
    const moons = Array.from({ length: style.moons }, (_, i) => {
      const a = Math.min(150, r * (ringCfg ? ringCfg.b + 0.5 : 1.7) + 10 + i * 9), b = a * 0.3;
      const ang = i * 2.1 + 0.6 + (view.animate ? Math.floor(frame) * (0.09 / (1 + i * 0.35)) : 0);
      return { a, b, x: cx + Math.round(a * Math.cos(ang)), y: cy + Math.round(b * Math.sin(ang)), back: Math.sin(ang) < 0, rad: 1 + ((seed >> (i * 3)) % 4) * 0.75 };
    });
    const trackC = hex(UI.hairline_hi);
    const track = (m) => { for (let t = 0; t < 360; t += 2) if ((t / 2) % 3 === 0) put(cx + Math.round(m.a * Math.cos(t * Math.PI / 180)), cy + Math.round(m.b * Math.sin(t * Math.PI / 180)), mul(trackC, 0.55)); };
    const moonRamp = PALETTE.student_presets.violet.map(hex);
    const moon = (m) => disk(m.x, m.y, m.rad + 0.5, (x, y, dx, dy, d) => {
      const lit = (dx * lx + dy * ly) / (m.rad + 0.5);
      put(x, y, d > m.rad - 0.2 && lit > 0.2 ? tint : moonRamp[dither(x, y, 0.5 + lit * 0.6) ? 3 : 1]);
    });
    moons.forEach(track);
    moons.filter((m) => m.back).forEach(moon);
    ringPix(false);
    ring(cx, cy, r + 1, r + 4.5, (x, y, dx, dy, d) => { // dithered halo
      const side = 0.45 + 0.55 * clamp01((dx * lx + dy * ly) / d + 0.4);
      if (dither(x, y, (1 - (d - r - 1) / 3.6) * side * 0.9, view.animate ? frame & 7 : 0)) put(x, y, glowC);
    });
    ring(cx, cy, r, r + 1, (x, y) => put(x, y, OUTLINE));
    disk(cx, cy, r, (x, y, dx, dy, d) => {
      const nx = dx / r, ny = dy / r, nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      let base = ramp[2], emissive = false;
      if (tex) {
        const u = Math.floor((Math.asin(Math.max(-1, Math.min(1, nx))) / (Math.PI / 2)) * r * 1.2 + (seed % 64)), v = Math.floor((Math.asin(Math.max(-1, Math.min(1, ny))) / (Math.PI / 2)) * r * 1.2 + 64);
        const tx = ((u % tex.w) + tex.w) % tex.w, ty = ((v % tex.h) + tex.h) % tex.h, ti = ty * tex.w + tx;
        const k = tex.idx[ti];
        if (k <= 4) base = ramp[k];
        else {
          const c = [tex.rgb[ti * 4], tex.rgb[ti * 4 + 1], tex.rgb[ti * 4 + 2]];
          base = accents ? accents[Math.max(0, Math.min(4, Math.round((lum(c) / 255) * 4)))] : c;
          emissive = style.look === "volcanic"; // lava glows on the night side too
        }
      }
      const lam = clamp01(nx * L[0] + ny * L[1] + nz * L[2]);
      const lv = lam * (LEVELS.length - 1);
      let k = Math.floor(lv); if (k < LEVELS.length - 1 && dither(x, y, lv - k)) k++;
      let col = emissive ? base : mix(VOID, base, LEVELS[k]);
      if (!emissive && k === LEVELS.length - 1) col = mix(col, tint, 0.12);
      if (d > r - 1.6 && (nx * lx + ny * ly) > 0.3) col = tint; // rim light in the host star's tint
      put(x, y, col);
    });
    ringPix(true);
    moons.filter((m) => !m.back).forEach(moon);
  }

  // Procedural fallbacks for the extreme objects (used only if Leo's sprite fails to load)
  function fallbackObject(obj, cx, cy, frame, tintHex) {
    const tint = hex(tintHex || "#FFF4EA");
    const rr = { star: 26, "brown-dwarf": 14, "white-dwarf": 4, "neutron-star": 2, "black-hole": 13 }[obj] || 6;
    if (obj === "black-hole") { disk(cx, cy, rr + 1, (x, y, dx, dy, d) => put(x, y, d > rr ? hex(PALETTE.black_hole_accents.photon_ring) : [0, 0, 0])); return; }
    ring(cx, cy, rr, rr * 1.9, (x, y, dx, dy, d) => { if (dither(x, y, 1 - (d - rr) / (rr * 0.9))) put(x, y, mix(VOID, tint, 0.6)); });
    disk(cx, cy, rr, (x, y) => put(x, y, obj === "brown-dwarf" ? hex("#7A3522") : tint));
  }
  // object sizes in logical pixels (for the altitude marks), matching Leo's sprites
  const OBJ_R = { star: 50, "brown-dwarf": 30, "white-dwarf": 5, "neutron-star": 4, "black-hole": 16 }; // black hole: 2.6 r_s shadow = 16 px

  // view: { phys, d, style, palette, scene, ownTint, animate }
  function draw(view, frame = 0) {
    const anim = !!view.animate;
    const f = anim ? frame : 0;
    background(f);
    const star = hostStar(view.style.star, view.style.distance, f);
    const cx = 182, cy = 94;
    const r = Math.max(6, Math.min(44, Math.round(10 + (Math.log10(view.phys.R) - 5) * 7)));
    const obj = view.scene.object;
    if (obj === "planet") planet(cx, cy, r, view.style, view.palette, star, f, view);
    else {
      const spr = spriteFrame("object:" + obj, f);
      if (spr) blit(spr, cx, cy, 1); else fallbackObject(obj, cx, cy, f, view.ownTint);
    }
    if (view.phys.altitudeOn && view.phys.h > 0) {
      const rr = obj === "planet" ? r : OBJ_R[obj] || 6;
      const hp = Math.max(3, Math.min(cy - rr - 12, Math.round(rr * (view.phys.h / view.phys.R))));
      const cyan = hex(UI.cyan), gold = hex(UI.gold);
      for (let i = 0; i < rr; i++) put(cx, cy - i, cyan);
      for (let i = 0; i <= hp; i++) if (i % 2 === 0 || i === hp) put(cx, cy - rr - i, gold);
      for (let dx = -2; dx <= 2; dx++) put(cx + dx, cy - rr - hp, gold);
      for (let t = 0; t < 360; t += 3) if ((t / 3) % 2 === 0) put(cx + Math.round((rr + hp) * Math.cos(t * Math.PI / 180)), cy + Math.round((rr + hp) * Math.sin(t * Math.PI / 180)), mul(gold, 0.55));
      text("R", cx + 3, cy - Math.round(rr / 2) - 4, cyan);
      text("h", cx + 4, cy - rr - Math.round(hp / 2) - 4, gold);
    }
    const tag = `[ ${(view.style.name || "UNNAMED").toUpperCase()} ]`;
    text(tag, 6, H - 12, hex(UI.text_2));
    if (view.scene.override) { const t2 = `[ ${view.d.cls.label.toUpperCase()} ]`; text(t2, W - 6 - textWidth(t2), 6, hex(UI.gold)); }
    ctx.putImageData(img, 0, 0);
  }
  return { draw, canvas, W, H };
}

// Largest whole-number scale that fits, in device pixels, so every logical pixel is an exact square (spec 15.2).
export function integerScale(availCssW, availCssH, dpr = 1, w = W, h = H) {
  const k = Math.max(1, Math.floor(Math.min((availCssW * dpr) / w, (availCssH * dpr) / h)));
  return { k, cssW: (w * k) / dpr, cssH: (h * k) / dpr };
}
