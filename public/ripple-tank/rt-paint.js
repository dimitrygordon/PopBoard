// Ripple Tank field painter (pure, DOM-free): grid -> packed RGBA pixels, one pixel per grid cell.
// The desktop canvas (rt-scene.js) and the headset projection sheet (ripple-tank/vr/) both call
// paintField, so the sheet shows the very pixels the screen shows for the same palette.
import { NODAL_THRESHOLD } from "./rt-model.js";

export const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
export const mix = (a, b, t) => a.map((x, i) => Math.round(x + (b[i] - x) * t));
export const LE = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
export const pack = ([r, g, b]) => (LE ? (255 << 24) | (b << 16) | (g << 8) | r : (r << 24) | (g << 16) | (b << 8) | 255) >>> 0;

/** Lookup tables from a palette spec { lo, mid, hi, accent, ink, paper, node, nodeMax }. */
export function buildPalette(P) {
  const lo = hex(P.lo), mid = hex(P.mid), hi = hex(P.hi), ac = hex(P.accent), nd = hex(P.node);
  const wave = new Uint32Array(256), plain = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 127.5 - 1, base = v < 0 ? mix(mid, lo, -v) : mix(mid, hi, v);
    plain[i] = pack(base);
    wave[i] = pack(v > 0.6 ? mix(base, ac, Math.min(1, (v - 0.6) / 0.4) * 0.6) : base); // accent only on the tops of crests
  }
  return { ...P, wave, plain, nodeRGB: nd, wallRGB: pack(hex(P.ink)) };
}

export function palettes(theme) {
  const light = theme === "light";
  return buildPalette(light ? { lo: "#7d8790", mid: "#c9ced2", hi: "#f4f5f4", accent: "#2f6690", ink: "#1d232a", paper: "#fbfaf6", node: "#7fa7c8", nodeMax: 0.5 }
    : { lo: "#0d1116", mid: "#38424c", hi: "#aeb8c1", accent: "#6fa3cf", ink: "#e8edf1", paper: "#1b222a", node: "#6fa3cf", nodeMax: 0.6 });
}

/**
 * Paint the field into px (Uint32Array of nx * ny, reused by the caller).
 * Light bands are crests, dark bands are troughs; walls in ink; nodal tint where the time-averaged
 * energy is under NODAL_THRESHOLD of the reference (fading into the sponge edge), the water past a
 * slit wall judged on its own (behind = { split, gain, avgRef }).
 */
export function paintField(px, g, pal, gain, nodal, avgRef, behind) {
  const lut = nodal ? pal.plain : pal.wave, { nx, ny, u, wall, avg } = g;
  const nodeT = nodal ? pal.nodeRGB : null, inv0 = avgRef > 0 ? 1 / avgRef : 0, split = behind ? behind.split : nx;
  const inv1 = behind && behind.avgRef > 0 ? 1 / behind.avgRef : inv0, gain1 = behind ? behind.gain : gain;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, o = k, far = i >= split, inv = far ? inv1 : inv0, gn = far ? gain1 : gain;
    if (wall[k]) { px[o] = pal.wallRGB; continue; }
    let v = u[k] * gn; v = v > 1 ? 1 : v < -1 ? -1 : v;
    let c = lut[(v + 1) * 127.5 | 0];
    if (nodeT && g.sponge[k] > 0.97 && avg[k] * inv < NODAL_THRESHOLD) {
      // Nodal line: the water here barely moves. A light tint, strongest only at the very center,
      // so the bands read as thin guides over the ripples.
      const q = 1 - avg[k] * inv / NODAL_THRESHOLD, t = pal.nodeMax * q * q * Math.min(1, (g.sponge[k] - 0.97) / 0.03); // fades out into the sponge edge
      const r = c & 255, gg = (c >> 8) & 255, b = (c >> 16) & 255;
      c = LE ? ((255 << 24) | ((b + (nodeT[2] - b) * t) << 16) | ((gg + (nodeT[1] - gg) * t) << 8) | (r + (nodeT[0] - r) * t)) >>> 0 : c;
    }
    px[o] = c;
  }
  return px;
}
