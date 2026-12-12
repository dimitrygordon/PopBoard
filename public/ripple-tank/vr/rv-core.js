// Ripple Tank VR core (pure, DOM-free, node-testable): scale and layout math, the headset-only overlays
// (gold antinodal lines measured with a local reference, theory hyperbolas), sheet palettes with contrast
// caps, URL presets and the hand rules (bobbers, barriers, knob, poke splash, block painting).
// It never steps the water: the grid, its stepper, gain and nodal rule stay in rt-model / rt-sim / rt-paint.
import {
  TANK_CM, F_MIN, F_MAX, MAX_SOURCES, WALL_X, SLIT_A, SLIT_D, BLOCK_CM, SCENES,
  wavelength, nodalLines, antinodalLines, analyze, clamp, sanitizeConfig, NODAL_THRESHOLD
} from "../rt-model.js";
import { hex, buildPalette } from "../rt-paint.js?v=20261212c";

// ---------- scale and layout ----------
export const K = 1.5;                    // scene cm per sim cm (tank 0.60 x 0.42 m on the bench)
export const BENCH = { w: 1.6, d: 0.8, top: 0.8, z: -0.62 };
export const LEG_H = 0.12, BASE_T = 0.006, WATER_DEPTH = 0.02, WALL_T = 0.006;
export const WATER_Y = BENCH.top + LEG_H + BASE_T + WATER_DEPTH; // displayed water level, m
export const HEIGHT_MM = 6;              // displayed crest height: clamp(u x gain, -1, 1) x 6 mm (exaggerated)
export const BOB_MM = 3;                 // bobber bob: drive x 3 mm
export const TABLE_STEP = 0.1, TABLE_MAX = 0.3;
/** Sim cm (X along the tank, Y across, Y = 0 at the far edge) -> scene metres [x, z] for a tank of short side H. */
export function simToScene(X, Y, H = TANK_CM * 0.7, k = K) {
  const s = k / 100; return [(X - TANK_CM / 2) * s, BENCH.z + (Y - H / 2) * s];
}
export function sceneToSim(x, z, H = TANK_CM * 0.7, k = K) {
  const s = k / 100; return { X: x / s + TANK_CM / 2, Y: (z - BENCH.z) / s + H / 2 };
}
export const inTank = (p, H, pad = 0) => p.X >= -pad && p.Y >= -pad && p.X <= TANK_CM + pad && p.Y <= H + pad;
/** Sponge (sloped beach) width in sim cm for a grid nx wide: the createGrid rule S = max(8, round(0.14 nx)) cells. */
export const beachCm = (nx) => (Math.max(8, Math.round(nx * 0.14)) * TANK_CM) / nx;
/** Barrier pieces as scene boxes { cx, cz, w, d } from the very wallRects rectangles. */
export function wallBoxes(rects, H, k = K) {
  return rects.map((r) => { const [x0, z0] = simToScene(r.x0, r.y0, H, k), [x1, z1] = simToScene(r.x1, r.y1, H, k); return { cx: (x0 + x1) / 2, cz: (z0 + z1) / 2, w: x1 - x0, d: z1 - z0 }; });
}

// ---------- overlays ----------
export const ANTINODAL_THRESHOLD = 1.6; // display threshold: time-averaged energy above 1.6 x its LOCAL mean
export const ANTINODAL_WINDOW = 1.5;    // local mean box half-width, in wavelengths
export const ANTINODAL_MIN_OPEN = 0.7;  // a cell needs 70% open water in its box for a fair local reference (no corner bias)
export const ANTINODAL_SLIT_GAP = 1.0;  // slits: gold starts 1 wavelength past the wall (slit near field is not a hyperbola)
/**
 * Tesla override 1: the measured gold overlay exists only for two in-phase dippers or two slits.
 * A single dipper (or 3, 4, a plane wave alone, one slit) gets no gold at all.
 */
export function antinodalGate(st) {
  const a = analyze(st);
  return a.kind === "two-source" || a.kind === "two-slit";
}
/** Separable box mean with running sums (edges clamp). Reuses tmp and out (Float32Array nx * ny). */
export function boxMean(src, nx, ny, r, tmp, out) {
  const w = 2 * r + 1;
  for (let j = 0; j < ny; j++) {
    const row = j * nx; let s = 0;
    for (let i = -r; i <= r; i++) s += src[row + clamp(i, 0, nx - 1)];
    for (let i = 0; i < nx; i++) { tmp[row + i] = s / w; s += src[row + Math.min(nx - 1, i + r + 1)] - src[row + Math.max(0, i - r)]; }
  }
  for (let i = 0; i < nx; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) s += tmp[clamp(j, 0, ny - 1) * nx + i];
    for (let j = 0; j < ny; j++) { out[j * nx + i] = s / w; s += tmp[Math.min(ny - 1, j + r + 1) * nx + i] - tmp[Math.max(0, j - r) * nx + i]; }
  }
  return out;
}
/** Reusable buffers for antinodalMask (allocated once per grid size). */
export function overlayBuffers(n) {
  return { tmp: new Float32Array(n), mean: new Float32Array(n), mask: new Float32Array(n), aw: new Float32Array(n), wt: new Float32Array(n), wmean: new Float32Array(n), sm: new Float32Array(n), smt: new Float32Array(n), nn: new Float32Array(n), ns: new Float32Array(n), og: new Float32Array(n) };
}
/**
 * Gold antinodal strength 0..1 per cell into bufs.mask; returns the count of gold cells.
 * Normalised LOCALLY: avg over the box mean of open water only (box sum of avg x weight / box sum of weight, weight 1 where
 * the cell is not a wall and not damped by the sponge, and for slits only past the wall), over 1.5 lambda. So the radial
 * fall-off of 2D waves cancels and the quiet beach border never drags the reference down (no false gold along the edges).
 * Near-field cells within 0.75 lambda of a dipper are skipped, as are cells whose box is under 70% open water;
 * for slits only the water from 1 lambda past the wall counts.
 */
export function antinodalMask(g, st, H, cell, bufs, { ungated = false } = {}) {
  const { nx, ny, avg, wall, sponge } = g, mask = bufs.mask;
  mask.fill(0);
  if (!ungated && !antinodalGate(st)) return 0;
  const lam = wavelength(st.f), r = Math.max(2, Math.round((ANTINODAL_WINDOW * lam) / cell));
  const slits = st.barrier === "two", x0 = slits ? Math.ceil((WALL_X + 0.8 + ANTINODAL_SLIT_GAP * lam) / cell) : 0, near = (0.75 * lam) / cell;
  const xw = slits ? Math.ceil((WALL_X + 0.8) / cell) : 0, { aw, wt } = bufs;
  for (let k = 0; k < avg.length; k++) { const w = !wall[k] && sponge[k] > 0.97 && (k % nx) >= xw ? 1 : 0; wt[k] = w; aw[k] = avg[k] * w; }
  boxMean(aw, nx, ny, r, bufs.tmp, bufs.mean);
  boxMean(wt, nx, ny, r, bufs.tmp, bufs.wmean);
  let peak = 0; for (let k = 0; k < avg.length; k += 5) if (wt[k] && avg[k] > peak) peak = avg[k];
  const floor = peak * 1e-3;
  let count = 0;
  for (let j = 1; j < ny - 1; j++) for (let i = Math.max(1, x0); i < nx - 1; i++) {
    const k = j * nx + i;
    if (!wt[k] || avg[k] < floor || bufs.wmean[k] < ANTINODAL_MIN_OPEN) continue;
    if (!slits) { let skip = false; for (const p of st.sources) if (Math.hypot(p.x / cell - i, p.y / cell - j) < near) { skip = true; break; } if (skip) continue; }
    const q = (avg[k] * bufs.wmean[k]) / (bufs.mean[k] + 1e-12);
    if (q > ANTINODAL_THRESHOLD) { mask[k] = Math.min(1, (q - ANTINODAL_THRESHOLD) / 0.4) * Math.min(1, (sponge[k] - 0.97) / 0.03); count++; }
  }
  return count;
}

/**
 * Silky gold: two box passes over the antinodal strength, then a smoothstep envelope, gated to open water
 * (gate > 0, the same cells antinodalMask may colour) so smoothing never moves gold onto walls or the beach.
 * Reads mask, writes out; returns out. Pure and allocation free (tmp is reused).
 */
export const GOLD_SOFT = { lo: 0.12, hi: 0.45, passes: 7 }, NODAL_SOFT = { lo: 0, hi: 0.42, passes: 3 };
export function smoothMask(mask, out, tmp, nx, ny, gate, soft = GOLD_SOFT) {
  const n = nx * ny;
  for (let pass = 0; pass < soft.passes; pass++) {
    const a = pass ? out : mask;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; tmp[k] = (a[i > 0 ? k - 1 : k] + a[k] + a[i < nx - 1 ? k + 1 : k]) / 3; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; out[k] = (tmp[j > 0 ? k - nx : k] + tmp[k] + tmp[j < ny - 1 ? k + nx : k]) / 3; }
  }
  for (let k = 0; k < n; k++) { const t = (out[k] - soft.lo) / (soft.hi - soft.lo), s = t >= 1 ? 1 : t <= 0 ? 0 : t * t * (3 - 2 * t); out[k] = gate[k] > 0 ? s : 0; }
  return out;
}

/**
 * Coral nodal strength 0..1 per cell into bufs.ns: the desktop nodal rule (time-averaged energy under NODAL_THRESHOLD of the
 * reference, open water only, fading into the sponge edge, the water past a slit wall judged on its own), then the same
 * silky filter as the gold. Writes zeros when nodal is off. Returns bufs.ns.
 */
export function overlayStrength(g, avgRef, behind, nodal, bufs) {
  const { nx, ny, avg, wall, sponge } = g, { nn, og, ns, smt } = bufs;
  const inv0 = avgRef > 0 ? 1 / avgRef : 0, split = behind ? behind.split : nx, inv1 = behind && behind.avgRef > 0 ? 1 / behind.avgRef : inv0;
  for (let k = 0; k < nn.length; k++) {
    const open = !wall[k] && sponge[k] > 0.97; og[k] = open ? 1 : 0;
    if (!nodal || !open) { nn[k] = 0; continue; }
    const q = 1 - (avg[k] * ((k % nx) >= split ? inv1 : inv0)) / NODAL_THRESHOLD;
    nn[k] = q > 0 ? q * q * Math.min(1, (sponge[k] - 0.97) / 0.03) : 0;
  }
  return smoothMask(nn, ns, smt, nx, ny, og, NODAL_SOFT);
}

// ---------- theory hyperbolas (Show the math) ----------
/**
 * Foci for the theory curves: the two dippers (two-source), or (Tesla override 2) the two slit centres on the
 * back face of the wall, x = WALL_X + 0.8 cm, shown only when a / lambda <= 1. Otherwise null.
 */
export function theoryFoci(st, H) {
  const a = analyze(st);
  if (a.kind === "two-source") return { kind: "two-source", s1: { x: st.sources[0].x, y: st.sources[0].y }, s2: { x: st.sources[1].x, y: st.sources[1].y }, downstream: false };
  if (a.kind === "two-slit" && a.ratio <= 1) { const x = WALL_X + 0.8; return { kind: "two-slit", s1: { x, y: H / 2 - st.d / 2 }, s2: { x, y: H / 2 + st.d / 2 }, downstream: true }; }
  return null;
}
/** Path differences drawn: antinodal m lambda with |m lambda| < d; nodal (m + 1/2) lambda for m < floor(d/lambda + 1/2). Counts equal antinodalLines / nodalLines. */
export function pathDifferences(d, lam) {
  const anti = [], nodal = [];
  if (d <= 0) return { anti, nodal };
  anti.push(0); for (let m = 1; m * lam < d - 1e-9; m++) anti.push(m * lam, -m * lam);
  for (let m = 0; m < Math.floor(d / lam + 0.5); m++) { const D = Math.min(d, (m + 0.5) * lam); nodal.push(D, -D); }
  return { anti, nodal };
}
/**
 * Exact hyperbolas |r1 - r2| = Delta through the tank: [{ type: "antinodal" | "nodal", delta, lines: [[[X, Y], ...], ...] }].
 * Each curve is split into the runs that lie inside the tank (and past the wall for slits).
 */
export function theoryCurves(st, H, samples = 64) {
  const F = theoryFoci(st, H); if (!F) return { kind: null, curves: [] };
  const lam = wavelength(st.f), dx = F.s2.x - F.s1.x, dy = F.s2.y - F.s1.y, d = Math.hypot(dx, dy);
  if (d < 1e-6) return { kind: F.kind, curves: [] };
  const ex = dx / d, ey = dy / d, nx = ey, ny = -ex, cx = (F.s1.x + F.s2.x) / 2, cy = (F.s1.y + F.s2.y) / 2, c = d / 2;
  const { anti, nodal } = pathDifferences(d, lam), out = [];
  const curve = (delta, type) => {
    const a = Math.abs(delta) / 2, b = Math.sqrt(Math.max(1e-9, c * c - a * a)), sgn = delta === 0 ? 0 : Math.sign(delta);
    const T = Math.asinh(80 / b), t0 = F.downstream ? 0 : -T, lines = []; let run = [];
    for (let s = 0; s <= samples; s++) {
      const t = t0 + (T - t0) * (s / samples), u = sgn * a * Math.cosh(t), v = b * Math.sinh(t);
      const X = cx + ex * u + nx * v, Y = cy + ey * u + ny * v;
      const ok = X >= 0 && X <= TANK_CM && Y >= 0 && Y <= H && (!F.downstream || X >= F.s1.x - 1e-9);
      if (ok) run.push([X, Y]); else if (run.length) { if (run.length > 1) lines.push(run); run = []; }
    }
    if (run.length > 1) lines.push(run);
    out.push({ type, delta, lines });
  };
  // the two curves for (m + 1/2) lambda = d (if any) are degenerate rays along the focal line; drawn as such
  for (const D of anti) curve(D, "antinodal");
  for (const D of nodal) curve(D, "nodal");
  return { kind: F.kind, curves: out, foci: F, lambda: lam, d };
}
/** Path difference at a sim point for the two foci. */
export const pathDiff = (F, X, Y) => Math.hypot(X - F.s1.x, Y - F.s1.y) - Math.hypot(X - F.s2.x, Y - F.s2.y);

// ---------- sheet palettes and contrast caps (Tesla override 3) ----------
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
export const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
export const contrastRatio = (a, b) => { const la = luminance(a), lb = luminance(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
export const CAP = { normal: 3, gentle: 2 };   // crest to trough luminance ratio on the rendered sheet colours
export const SAFETY_NOTE = "Contrast caps and Gentle mode are design choices, not a medical safety certification.";
// Warm lamp-lit sheet: crest = bright, trough = dark (the desktop convention, simplified projection).
export const SHEET = {
  normal: { lo: "#8c929a", mid: "#c4b392", hi: "#fff6e3", accent: "#fff1d2", ink: "#7a7266", paper: "#f6f4ee", node: "#ff6b57", nodeMax: 0.6 },
  gentle: { lo: "#aab0b6", mid: "#d6c9ae", hi: "#fbf0dc", accent: "#f8ecd2", ink: "#8a8274", paper: "#f6f4ee", node: "#ff6b57", nodeMax: 0.5 }
};
export const GOLD = "#ffc21a", CORAL = "#ff6b57";
/** Crest curve: tanh S-curve on the 256-step pattern value. The extremes (+1 and -1) map to themselves, so the crest-to-trough
 * ratio, and with it the contrast cap, is unchanged; only the mid-tones move, giving white crest plateaus and sharper edges. */
export const CREST_K = 1.7;
export const crestCurve = (v, k = CREST_K) => Math.tanh(k * v) / Math.tanh(k);
export function sheetPalette(gentle) {
  const pal = buildPalette(gentle ? SHEET.gentle : SHEET.normal), wave = new Uint32Array(256), plain = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { const j = Math.max(0, Math.min(255, Math.round((crestCurve(i / 127.5 - 1) + 1) * 127.5))); wave[i] = pal.wave[j]; plain[i] = pal.plain[j]; }
  return { ...pal, wave, plain };
}
/** Max crest-to-trough luminance ratio over the 256-entry moving-pattern LUTs (wave and plain) of a palette. */
export function lutContrast(pal) {
  let lo = Infinity, hi = -Infinity;
  for (const lut of [pal.wave, pal.plain]) for (let i = 0; i < 256; i++) { const c = lut[i], L = luminance([c & 255, (c >> 8) & 255, (c >> 16) & 255]); if (L < lo) lo = L; if (L > hi) hi = L; }
  return (hi + 0.05) / (lo + 0.05);
}
/** Gold tint into a painted sheet (Uint32 little-endian RGBA), strength from the antinodal mask. */
export function tintGold(px, mask, amount = 0.55) {
  const [gr, gg, gb] = hex(GOLD);
  for (let k = 0; k < mask.length; k++) {
    const t = mask[k] * amount; if (t <= 0) continue;
    const c = px[k], r = c & 255, g = (c >> 8) & 255, b = (c >> 16) & 255;
    px[k] = ((255 << 24) | ((b + (gb - b) * t) << 16) | ((g + (gg - g) * t) << 8) | (r + (gr - r) * t)) >>> 0;
  }
  return px;
}

// ---------- science copy shown in the headset ----------
export const CORK_PLACARD = "The cork mostly bobs up and down and stays in place. The wave travels, but the water does not travel across the tank.";
export const HEIGHT_NOTE = "Heights exaggerated: 6 mm drawn for every crest. Water depth not to scale.";
export const BEACH_NOTE = "Sloped edges absorb waves (schematic). Walls and blocks reflect.";
export const SHEET_NOTE = "Lamp light on the sheet: bright bands are crests, dark bands are troughs (simplified projection).";
export const MATH_NOTE = "Gold: path difference m\u00a0\u03bb. Coral: (m\u00a0+\u00a01/2)\u00a0\u03bb.";
export const ANTI_NOTE = "Gold lines: the water moves most. Shown for two dippers or two slits only.";
export const REAL_SPEED_NOTE = "Real speed: the pattern changes 3 to 10 times a second.";
export const TAKEAWAY = { "two-source": "Two dippers: count the still lines", "one-slit": "Narrow slit: waves fan out", "two-slit": "Two slits: bright and dark fans", free: "Frequency sets the wavelength" };

// ---------- texture memory budget (Quest) ----------
// Every texture the headset scene makes, [width, height, mipmapped]. Canvas cards are seen at or above 1:1 so they skip
// mipmaps (LinearFilter); the two grid textures are the largest grid (200 x 140). Mipmaps add a third.
export const TEX = {
  console: [1024, 1024, false], board: [1024, 640, false], card: [1024, 192, false], plaque: [384, 192, false], pool: [128, 128, false],
  sheet: [200, 140, false], film: [200, 140, false]
};
export const VRAM_BUDGET_MB = 8;
export const textureBytes = ([w, h, mip]) => w * h * 4 * (mip ? 4 / 3 : 1);
export const textureMB = (list = Object.values(TEX)) => list.reduce((s, t) => s + textureBytes(t), 0) / 1048576;

// ---------- leaving the headset ----------
/** Desktop Slow after a session: the value saved on entry, unless the student changed Slow or Gentle in the headset. */
export const restoreSlow = (savedSlow, touched, current) => (touched ? current : savedSlow);

// ---------- URL presets for ?xrsim=1 ----------
const num = (q, k) => { if (!q.has(k)) return undefined; const v = Number(q.get(k)); return Number.isFinite(v) ? v : undefined; };
export const TABS = ["scenes", "tools", "dials", "view"];
export const TAB_ALIAS = { scenes: "scenes", scene: "scenes", guided: "scenes", tools: "tools", sandbox: "tools", tool: "tools", dials: "dials", sliders: "dials", controls: "dials", view: "view", overlays: "view", display: "view" };
export const CAMS = ["bench", "top", "sheet", "side", "close", "console", "board", "floor"];
/** Parse the headset preview URL (all optional, all clamped, unknown values ignored). */
export function readParams(search) {
  const q = new URLSearchParams(search), out = { cfg: {}, view: {} };
  const sc = (q.get("scene") || "").toLowerCase();
  if (SCENES.some((s) => s.id === sc)) out.scene = sc;
  const m = (q.get("mode") || "").toLowerCase(); if (m === "guided" || m === "sandbox") out.mode = m;
  for (const k of ["f", "a", "d"]) { const v = num(q, k); if (v !== undefined) out.cfg[k] = v; }
  const b = (q.get("barrier") || "").toLowerCase(); if (["none", "one", "two"].includes(b)) out.cfg.barrier = b;
  for (const k of ["line", "nodal", "slow"]) if (q.has(k)) out.cfg[k] = q.get(k) === "1";
  if (q.has("src")) {
    const pts = (q.get("src") || "").split(";").map((s) => s.split(",").map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite)).slice(0, MAX_SOURCES);
    out.cfg.sources = pts.map(([x, y]) => ({ x, y }));
  }
  // overlay=nodal | antinodal | both | all (nodal + antinodal) | off, plus "math" alone or in a list (overlay=all,math)
  const ovs = (q.get("overlay") || "").toLowerCase().split(/[,+ ]/).filter(Boolean);
  if (ovs.length) {
    const has = (k) => ovs.includes(k), both = has("both") || has("all");
    if (has("off")) Object.assign(out.view, { nodal: false, anti: false, math: false });
    else if (has("nodal") || has("antinodal") || both) Object.assign(out.view, { nodal: has("nodal") || both, anti: has("antinodal") || both, math: false });
    if (has("math")) out.view.math = true;
  }
  const tab = (q.get("vrtab") || "").toLowerCase(); if (TAB_ALIAS[tab]) out.view.page = TAB_ALIAS[tab];
  else if (tab === "about" || tab === "board") out.view.boardPage = tab;
  const cam = (q.get("vrcam") || "").toLowerCase(); out.cam = CAMS.includes(cam) ? cam : "bench";
  if (q.has("gentle")) out.view.gentle = q.get("gentle") === "1";
  const sh = num(q, "sharpen"); if (sh !== undefined) out.view.sharpen = [0, 0.5, 1].reduce((p, c) => (Math.abs(c - sh) < Math.abs(p - sh) ? c : p), 0.5);
  if (q.has("tank")) out.view.tankTrue = q.get("tank") === "1" || q.get("tank") === "1.0";
  if (q.has("cork")) out.view.cork = q.get("cork") === "1";
  out.settle = q.get("vrsettle") === "1";
  out.frame = clamp(Math.round(num(q, "vrframe") || 0), 0, 3000);
  out.panel = q.get("vrpanel") !== "0";
  out.seed = Math.round(num(q, "vrseed") ?? 7);
  out.forceMs = clamp(num(q, "vrforceMs") || 0, 0, 100);
  out.paused = q.get("vrpause") === "1";
  return out;
}

// ---------- hand rules ----------
/** Frequency knob: 270 degrees of travel over 3 to 10 Hz in 0.5 Hz detents (15 ticks). */
export const KNOB_SPAN = (270 * Math.PI) / 180, KNOB_TICKS = Math.round((F_MAX - F_MIN) / 0.5) + 1;
export const snapHalf = (v, lo, hi) => clamp(Math.round(v * 2) / 2, lo, hi);
export function knobValue(f0, dAngle) { return snapHalf(f0 + (dAngle / KNOB_SPAN) * (F_MAX - F_MIN), F_MIN, F_MAX); }
export const knobAngle = (f) => ((f - F_MIN) / (F_MAX - F_MIN)) * KNOB_SPAN - KNOB_SPAN / 2;
/** Thumbscrew steppers: 0.5 cm a step inside the desktop ranges. */
export function stepSlit(st, key, dir) { const R = key === "a" ? SLIT_A : SLIT_D; return snapHalf(st[key] + 0.5 * dir, R.min, R.max); }
/**
 * Bobber release. i = index of a carried tank bobber, or -1 for a fresh one from the tray.
 * Over the water: move or add (clamped like the desktop drag end). Off the tank: remove (or nothing for a tray bobber).
 */
export function releaseBobber(st, i, p, H, overWater) {
  const inside = overWater && inTank(p, H);
  if (inside) {
    const s = { x: clamp(p.X, 0.5, TANK_CM - 0.5), y: clamp(p.Y, 0.5, H - 0.5) };
    if (i >= 0) { st.sources[i] = s; return "move"; }
    if (st.sources.length >= MAX_SOURCES) return "full";
    st.sources.push(s); return "add";
  }
  if (i >= 0) { st.sources.splice(i, 1); return "remove"; }
  return "none";
}
export const trayCount = (st) => MAX_SOURCES - st.sources.length;
/** Barrier slot: a carried frame released within 3 sim cm of the slot (over the tank) snaps in; elsewhere it goes back to the rack. */
export const SLOT_SNAP_CM = 3;
export function releaseBarrier(st, kind, p, H, overTank) {
  const near = overTank && Math.abs(p.X - (WALL_X + 0.4)) <= SLOT_SNAP_CM && p.Y >= -2 && p.Y <= H + 2;
  if (near) { st.barrier = kind; return "slot"; }
  if (st.barrier === kind) { st.barrier = "none"; return "out"; }
  return "rack";
}
/** Poke splash: arm 2 cm above the water, splash at 6 mm, once per entry, 250 ms cooldown, repeat every 1.2 cm while dragging under. */
export function createPoke() {
  let armed = false, under = false, last = null, at = -1e9;
  return {
    update(h, p, now) {
      if (h > 0.02) { armed = true; under = false; last = null; return null; }
      if (h > 0.006) { if (!under) armed = true; return null; }
      if (armed && !under && now - at >= 250) { armed = false; under = true; at = now; last = p; return p; }
      if (under && last && Math.hypot(p.X - last.X, p.Y - last.Y) > 1.2) { last = p; return p; }
      return null;
    },
    get armed() { return armed; }
  };
}
/** Block painting cadence: a new block every 0.9 x BLOCK_CM along the path, up to 200. */
export function paintBlock(st, last, p) {
  if (st.blocks.length >= 200) return false;
  if (last && Math.hypot(p.X - last.X, p.Y - last.Y) <= BLOCK_CM * 0.9) return false;
  st.blocks.push({ x: p.X, y: p.Y }); return true;
}
/** Apply parsed URL presets to the shared sim config (through sanitizeConfig). */
export function presetConfig(st, cfg, H) { return sanitizeConfig({ ...st, ...cfg }, TANK_CM, H); }
export { nodalLines, antinodalLines };
