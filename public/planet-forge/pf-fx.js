// Planet Forge animation helpers. Pure: no DOM, no canvas, so Node tests can import them.
// Everything here is stepped (integer frames) and deterministic: the same frame number always gives the same picture.
// Frames tick at SCENE.fps (pf-config.js). Under prefers-reduced-motion the page holds frame 0 and never starts a transition.

export const FX = {
  // Phase transitions (extreme classes). Length in frames; at 10 fps, 16 frames is 1.6 s.
  transitions: { star: 16, "white-dwarf": 14, "neutron-star": 18, "black-hole": 24 },
  // A quiet shooting star: one streak per cycle, visible for `len` frames, far from frame 0 so a still frame never shows one.
  shooting: { cycle: 170, offset: 96, len: 15 },
  // Parallax layers: px of drift per frame in 320-grid pixels, star counts per 320x180 of area.
  layers: [
    { id: "far", speed: 0.08, count: 70, plusShare: 0 },
    { id: "mid", speed: 0.18, count: 34, plusShare: 0.3 },
    { id: "near", speed: 0.36, count: 12, plusShare: 1 }
  ],
  nebulaDrift: 8,   // frames per 1 px of nebula drift
  rotation: 0.5     // planet surface texels per frame (stepped sampling, no interpolation)
};
export const TRANSITION_KINDS = Object.keys(FX.transitions);

// ---- deterministic randomness ----
export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function hashStr(s) { let h = 2166136261; for (const ch of String(s)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }

// ---- phase transitions ----
// A transition starts when the class id changes into Star, White Dwarf, Neutron Star or Black Hole.
export function transitionFor(prevId, nextId) {
  return prevId != null && prevId !== nextId && TRANSITION_KINDS.includes(nextId) ? nextId : null;
}
// Age in frames, or -1 once the transition is over.
export function transitionAge(kind, framesSinceStart) {
  const len = FX.transitions[kind];
  return len && framesSinceStart >= 0 && framesSinceStart < len ? framesSinceStart : -1;
}

// ---- shooting star ----
// Returns null, or { t: 0..1 progress, x0, y0, dx, dy, age } in 0..1 screen fractions.
export function shootingStar(frame) {
  const { cycle, offset, len } = FX.shooting;
  const n = Math.floor(frame / cycle), local = frame - n * cycle - offset;
  if (frame < 0 || local < 0 || local >= len) return null;
  const r = rng(1000 + n);
  const dir = r() < 0.5 ? 1 : -1;
  return { age: local, t: local / len, x0: dir > 0 ? 0.08 + r() * 0.25 : 0.92 - r() * 0.25, y0: 0.06 + r() * 0.3, dx: dir * (0.34 + r() * 0.1), dy: 0.1 + r() * 0.08 };
}

// ---- starfield: three parallax layers, 4-point stars on the nearer two ----
// Coordinates are in a w x h grid. x wraps with drift, so a star at frame f sits at (x0 - drift) mod w.
export function starfield(w, h, density = 1) {
  const area = (w * h) / (320 * 180);
  const r = rng(424242);
  return FX.layers.map((L, li) => {
    const n = Math.round(L.count * area);
    const stars = Array.from({ length: n }, () => ({
      x: Math.floor(r() * w), y: Math.floor(r() * h), plus: r() < L.plusShare,
      phase: Math.floor(r() * 14), period: 6 + Math.floor(r() * 9), tone: Math.floor(r() * 5)
    }));
    return { id: L.id, speed: L.speed * density, stars };
  });
}
export const driftOf = (speed, frame) => Math.floor(speed * frame);
// Twinkle state 0 (dim), 1 (normal), 2 (flare) for a star at a frame.
export function twinkle(star, frame) {
  const k = (frame + star.phase) % star.period;
  return k === 0 ? 2 : k < star.period * 0.4 ? 0 : 1;
}

// ---- nebula: stippled colour clouds, periodic in x so it can drift forever ----
function lattice(r, nx, ny) { return Float32Array.from({ length: nx * ny }, () => r()); }
function sample(L, nx, ny, u, v) { // u wraps, v clamps; smoothstep value noise
  const fx = u * nx, fy = Math.min(v * ny, ny - 1.0001);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), tx = fx - x0, ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
  const g = (x, y) => L[y * nx + (((x % nx) + nx) % nx)];
  const a = g(x0, y0), b = g(x0 + 1, y0), c = g(x0, y0 + 1), d = g(x0 + 1, y0 + 1);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
// Returns { w, h, a: Uint8Array density 0..255, hue: Uint8Array 0..255 }.
export function nebulaField(w, h, seed = 7) {
  const r = rng(seed);
  const octs = [[4, 3, 0.46], [9, 6, 0.28], [19, 11, 0.16], [41, 24, 0.1]].map(([nx, ny, amp]) => ({ nx, ny, amp, L: lattice(r, nx, ny) }));
  const hueL = { nx: 4, ny: 3, L: lattice(r, 4, 3) };
  const a = new Uint8Array(w * h), hue = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    for (let x = 0; x < w; x++) {
      const u = x / w;
      let n = 0;
      for (const o of octs) n += o.amp * sample(o.L, o.nx, o.ny, u, v);
      // a soft diagonal band, like a galactic arm, plus a second smaller cloud
      const band = Math.exp(-(((v - (0.64 - 0.22 * Math.sin(u * Math.PI * 2 + 0.6) * 0.5)) / 0.2) ** 2));
      const cloud = 0.55 * Math.exp(-((((u - 0.18 + 1) % 1 - 0.0) / 0.16) ** 2 + ((v - 0.2) / 0.18) ** 2));
      const dens = Math.max(0, Math.min(1, (n - 0.33) * 2.2 * (0.2 + 0.9 * Math.max(band, cloud))));
      a[y * w + x] = Math.round(dens * 255);
      hue[y * w + x] = Math.round(255 * Math.max(0, Math.min(1, sample(hueL.L, hueL.nx, hueL.ny, u, v) * 0.7 + 0.3 * n)));
    }
  }
  return { w, h, a, hue };
}
