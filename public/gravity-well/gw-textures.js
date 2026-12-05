// Gravity Well Sandbox VR: procedural placeholder textures (canvas), until Angelo's WebP textures arrive.
// Planet maps are equirectangular, sampled from 3D value noise on the unit sphere so there is no seam and no pole pinch.
// Name labels are drawn here too: the only text in the headset (no text is ever baked into an asset).
import { LOOK } from "./gw-config.js";

function hash3(x, y, z, s) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1440662683) + Math.imul(s, 144665)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967295; }
const fade = (t) => t * t * (3 - 2 * t);
function vnoise(x, y, z, s) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), xf = fade(x - xi), yf = fade(y - yi), zf = fade(z - zi);
  const L = (a, b, t) => a + (b - a) * t;
  const c = (dx, dy, dz) => hash3(xi + dx, yi + dy, zi + dz, s);
  return L(L(L(c(0, 0, 0), c(1, 0, 0), xf), L(c(0, 1, 0), c(1, 1, 0), xf), yf), L(L(c(0, 0, 1), c(1, 0, 1), xf), L(c(0, 1, 1), c(1, 1, 1), xf), yf), zf);
}
export function fbm(x, y, z, s, oct = 4) { let a = 0, amp = 0.5, f = 1; for (let i = 0; i < oct; i++) { a += amp * vnoise(x * f, y * f, z * f, s + i * 17); f *= 2.03; amp *= 0.5; } return a / (1 - Math.pow(0.5, oct)); }
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const sm = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
const hex = (h) => [(h >> 16) & 255, (h >> 8) & 255, h & 255];

function canvas(w, h) { const c = typeof OffscreenCanvas !== "undefined" && typeof document === "undefined" ? new OffscreenCanvas(w, h) : document.createElement("canvas"); c.width = w; c.height = h; return c; }

/** Paint an equirect map: fn(lat, lon, p=[x,y,z]) returns [r,g,b]. */
function paint(w, h, fn) {
  const c = canvas(w, h), g = c.getContext("2d"), img = g.createImageData(w, h), d = img.data;
  for (let j = 0; j < h; j++) {
    const lat = Math.PI / 2 - (j + 0.5) / h * Math.PI, cl = Math.cos(lat), y = Math.sin(lat);
    for (let i = 0; i < w; i++) {
      const lon = (i + 0.5) / w * Math.PI * 2, x = cl * Math.cos(lon), z = cl * Math.sin(lon);
      const col = fn(lat, lon, x, y, z); const k = (j * w + i) * 4;
      d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0); return c;
}
function craters(x, y, z, s, n) { // soft dark rims and bright floors from a cellular-ish field
  let v = 0;
  for (let i = 0; i < n; i++) {
    const cx = hash3(i, 1, 2, s) * 2 - 1, cy = hash3(i, 3, 4, s) * 2 - 1, cz = hash3(i, 5, 6, s) * 2 - 1, l = Math.hypot(cx, cy, cz) || 1;
    const r = 0.06 + 0.22 * Math.pow(hash3(i, 7, 8, s), 3), d = Math.hypot(x - cx / l, y - cy / l, z - cz / l) / r;
    if (d < 1.25) v += d < 1 ? -0.18 * (1 - d * d) + 0.25 * sm(0.75, 1, d) : 0.12 * (1 - sm(1, 1.25, d));
  }
  return v;
}

const LOOKS = {
  pluto: (lat, lon, x, y, z) => { const n = fbm(x * 3, y * 3, z * 3, 11); const heart = sm(0.55, 0.35, Math.hypot(x - 0.55, y + 0.1, z - 0.8)); let c = mix([150, 110, 80], [225, 200, 170], n); c = mix(c, [90, 55, 40], sm(0.2, -0.2, y) * sm(0.55, 0.7, fbm(x * 5, y * 5, z * 5, 3)) * 0.8); return mix(c, [245, 236, 222], heart * 0.9); },
  moon: (lat, lon, x, y, z) => { const n = fbm(x * 2.5, y * 2.5, z * 2.5, 21); const mare = sm(0.52, 0.62, fbm(x * 1.6, y * 1.6, z * 1.6, 5)); let g = 150 + 60 * n - 60 * mare + 120 * craters(x, y, z, 2, 40); g = Math.max(40, Math.min(235, g)); return [g, g, g * 0.98]; },
  mercury: (lat, lon, x, y, z) => { const n = fbm(x * 3, y * 3, z * 3, 31); let g = 120 + 70 * n + 110 * craters(x, y, z, 9, 55); g = Math.max(40, Math.min(230, g)); return [g * 1.02, g * 0.94, g * 0.86]; },
  mars: (lat, lon, x, y, z) => { const n = fbm(x * 2.2, y * 2.2, z * 2.2, 41); let c = mix([150, 62, 30], [214, 120, 70], n); c = mix(c, [86, 40, 28], sm(0.5, 0.65, fbm(x * 1.4, y * 1.4, z * 1.4, 8)) * 0.75); c = mix(c, [120, 70, 50], 0.35 * craters(x, y, z, 4, 20) + 0.0); return mix(c, [240, 236, 230], sm(0.86, 0.93, Math.abs(y))); },
  earth: (lat, lon, x, y, z) => {
    const land = fbm(x * 1.8, y * 1.8, z * 1.8, 51, 5), cl = fbm(x * 3.2 + 4, y * 5, z * 3.2, 77, 5);
    let c = mix([18, 52, 120], [36, 92, 168], fbm(x * 4, y * 4, z * 4, 2));
    if (land > 0.53) { const dry = sm(0.35, 0.05, Math.abs(y)) * sm(0.45, 0.7, fbm(x * 3, y * 3, z * 3, 6)); c = mix(mix([52, 110, 48], [120, 150, 70], fbm(x * 6, y * 6, z * 6, 3)), [190, 160, 105], dry); }
    c = mix(c, [240, 244, 250], sm(0.82, 0.9, Math.abs(y)));
    return mix(c, [250, 252, 255], sm(0.56, 0.72, cl) * 0.85);
  },
  neptune: (lat, lon, x, y, z) => { const b = Math.sin(y * 9 + fbm(x * 2, y * 2, z * 2, 61) * 2.5) * 0.5 + 0.5; let c = mix([34, 64, 170], [72, 120, 225], b); const spot = sm(0.22, 0.12, Math.hypot(x - 0.6, y + 0.35, z - 0.7)); c = mix(c, [18, 28, 90], spot); return mix(c, [190, 215, 255], sm(0.7, 0.85, fbm(x * 6, y * 14, z * 6, 9)) * 0.35); },
  saturn: (lat, lon, x, y, z) => { const t = y * 7 + fbm(x * 3, y * 3, z * 3, 71) * 0.8; const b = Math.sin(t * 2.1) * 0.5 + 0.5, b2 = Math.sin(t * 5.3) * 0.5 + 0.5; return mix(mix([196, 160, 104], [236, 214, 160], b), [170, 130, 82], b2 * 0.3); },
  jupiter: (lat, lon, x, y, z) => {
    const w = fbm(x * 3, y * 3, z * 3, 81) * 1.2, t = y * 10 + w; const b = Math.sin(t) * 0.5 + 0.5;
    let c = mix([150, 100, 70], [236, 222, 196], b); c = mix(c, [190, 120, 80], sm(0.6, 0.9, Math.sin(t * 2.3 + 1)) * 0.35);
    const sx = x - 0.75, sy = (y + 0.38) * 1.8, sz = z - 0.55; const spot = sm(0.3, 0.12, Math.hypot(sx, sy, sz));
    return mix(c, [190, 80, 50], spot * 0.9);
  },
};
export const LOOK_KEYS = Object.freeze(Object.keys(LOOKS));
export function planetCanvas(look, w = 512) { return paint(w, w / 2, LOOKS[look] || LOOKS.moon); }

/** Saturn's ring: a 1D strip, u across the ring from inner to outer edge, with alpha gaps. */
export function ringCanvas(w = 256) {
  const c = canvas(w, 4), g = c.getContext("2d"), img = g.createImageData(w, 4), d = img.data;
  for (let i = 0; i < w; i++) {
    const u = i / (w - 1); let a = 0.25 + 0.6 * fbm(u * 40, 0.5, 0.5, 5, 3);
    if (u > 0.62 && u < 0.67) a *= 0.08;    // the Cassini gap
    a *= sm(0, 0.06, u) * sm(1, 0.92, u);
    const col = mix([170, 150, 120], [230, 214, 180], fbm(u * 25, 1, 1, 7, 2));
    for (let j = 0; j < 4; j++) { const k = (j * w + i) * 4; d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = Math.round(255 * a); }
  }
  g.putImageData(img, 0, 0); return c;
}
/** Sun granulation (greyscale; the shader tints it). */
export function sunCanvas(w = 256) { return paint(w, w / 2, (lat, lon, x, y, z) => { const n = fbm(x * 9, y * 9, z * 9, 91, 4); const g = 160 + 95 * n; return [g, g, g]; }); }
/** Sheet starfield backdrop points are drawn in the scene; this is the soft round glow sprite they and the sun corona share. */
export function glowCanvas(w = 128, inner = 0.0) {
  const c = canvas(w, w), g = c.getContext("2d"), r = w / 2, grd = g.createRadialGradient(r, r, r * inner, r, r, r);
  grd.addColorStop(0, "rgba(255,255,255,1)"); grd.addColorStop(0.25, "rgba(255,255,255,0.45)"); grd.addColorStop(0.6, "rgba(255,255,255,0.10)"); grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd; g.fillRect(0, 0, w, w); return c;
}
/** A name label: rounded dark pill, light text. Returns { canvas, aspect }. */
export function labelCanvas(text, px = 44) {
  const c = canvas(8, 8); let g = c.getContext("2d"); const font = `600 ${px}px Inter, "Segoe UI", system-ui, sans-serif`;
  g.font = font; const tw = Math.ceil(g.measureText(text).width), pad = Math.round(px * 0.55), w = tw + pad * 2, h = Math.round(px * 1.6);
  c.width = w; c.height = h; g = c.getContext("2d"); g.font = font;
  const r = h / 2; g.fillStyle = LOOK.labelBg; g.beginPath(); g.moveTo(r, 0); g.lineTo(w - r, 0); g.arc(w - r, r, r, -Math.PI / 2, Math.PI / 2); g.lineTo(r, h); g.arc(r, r, r, Math.PI / 2, Math.PI * 1.5); g.fill();
  g.fillStyle = LOOK.label; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(text, w / 2, h / 2 + px * 0.04);
  return { canvas: c, aspect: w / h };
}
export const hexRGB = hex;
