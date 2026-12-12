// Plate Tectonics VR: pure diorama geometry. outcome(st) from pt-model.js in, descriptors out (meters, specimen frame).
// Specimen frame: x across the plates (right plate at +x), y up with SEA LEVEL AT y = 0, z along strike (+z toward the viewer).
// Vertical rule (Tesla override 3): below sea level the block is TRUE SCALE, 0.35 m = 700 km (1 m = 2,000 km), and every
// earthquake depth is measured from sea level on that scale. Only heights ABOVE sea level (land, mountains, volcanoes,
// islands) are stretched, and the placard says so. No three.js here, so tests/pv-geom.test.mjs runs it in node.
import { outcome, T } from "../pt-model.js";

export const M_PER_KM = 0.35 / 700;               // 0.0005 m per km, true depth scale (horizontal uses the same scale)
export const km2y = (km) => -km * M_PER_KM;
export const y2km = (y) => -y / M_PER_KM;
export const BLOCK = { w: 1.2, d: 0.6, half: 0.6, bottom: -0.38 };   // 0.38 m below sea level (760 km), so the 700 km tick fits
export const SLAB_DIP_DEG = 30;                   // LOCKED (Tesla override 1): claim 8, 200 km of slab reaches 100 km, asin(100/200)
export const SLAB_DIP = SLAB_DIP_DEG * Math.PI / 180;
export const FLAT_KM = 660;                       // slabs may flatten near 660 km
export const MAX_FOCUS_KM = 700;                  // no earthquakes below 700 km
export const LITHO_KM = { oceanic: 80, continental: 150 };   // full lithosphere (Tesla override 4): crust + rigid upper mantle
export const SLAB_KM = LITHO_KM.oceanic;          // the sinking slab is the whole oceanic lithosphere, not a crust-thin sheet
export const RELIEF = 0.005;                      // m per km ABOVE sea level only (stretched 10x so you can see it)
export const SEA_FLOOR_Y = km2y(6);               // ocean floor about 6 km down (true scale)
export const TRENCH_Y = km2y(11);                 // trench floor about 11 km down (true scale)
export const RIDGE_CREST_Y = km2y(3);             // ridge crest about 3 km down (true scale)
export const RIDGE_HALF_W = 0.04;                 // ridge swell half width (80 km each side)
export const CONT_TOP = 0.003;                    // continental surface, stretched above sea level
export const MANTLE_TOP_Y = km2y(13);              // mantle block top sits under the trench floor; the opaque plates cover it elsewhere
export const TRENCH_OFFSET = 0.15;                // the trench sits this far toward the sinking side, so the slab has room to dive
export const VOLCANO_SLAB_DEPTH_KM = T.volcanoSlabKm * Math.sin(SLAB_DIP);   // 100 km
export const VOLCANO_DX = VOLCANO_SLAB_DEPTH_KM / Math.tan(SLAB_DIP) * M_PER_KM; // inland distance from the trench (about 0.087 m)
export const PLUME_X = (feature) => (feature === "ridge" ? 0 : -0.3);

export const COLORS = {
  continental: ["#e8d3a3", "#d9a441", "#b5523b", "#6f7a3a", "#c98b6b"], oceanic: ["#c8b78a", "#3a4a5e"],
  lithMantle: "#a0714c", asthenosphere: "#4a2416", slab: "#7b8088", water: "#1a6fd0", waterTop: "#8fd0ff", ribbonHot: "#ffb04a", ribbonCool: "#e0482a",
  melt: "#f0a030", plume: "#a8452a", rock: "#8d7b68", snow: "#f2f0ea", fault: "#fff1d6", quake: "#ff6b57"
};

// ---------- exact placard wording (Tesla override 7 and section 0) ----------
export const LEGEND_TITLE = "Earthquake depth";
export const DEPTH_CLASSES = [
  { id: "shallow", name: "Shallow", km0: 0, km1: 70 },
  { id: "intermediate", name: "Intermediate", km0: 70, km1: 300 },
  { id: "deep", name: "Deep", km0: 300, km1: 700 }
];
export const FLATTEN_TEXT = "Some sinking plates flatten out near 660 km deep. Others sink deeper.";
export const MEGATHRUST_TEXT = "Megathrust: about 10 to 50 km deep";
export const FOCI_TEXT = "Most earthquakes here happen inside the cold sinking plate.";
// plinth scale plaque and the layer labels (Tesla F3, F4)
export const VR_SCALE_TEXT = "Depths are true scale: 1 m is 2,000 km. Heights above sea level are stretched 10 times (crust bands drawn thicker to read clearly).";
export const LITHO_LABEL = "Lithosphere: crust plus rigid upper mantle";
export const ASTHENO_LABEL = "Asthenosphere: hot solid rock that flows slowly";
export const CRUST_DRAWN = 2;                     // crust bands are drawn 2x thick so they read; lithosphere base and depths stay true
export const SLAB_PULL_TEXT = "Heavy sinking plates pull themselves down. This pull is the main force moving plates.";
export const DEPTH_STOPS = [[0, "#3fbf5f"], [70, "#b8d43a"], [150, "#f2a12e"], [300, "#e0562b"], [700, "#b0123a"]];
export const depthClass = (km) => (km < 70 ? "shallow" : km < 300 ? "intermediate" : "deep");
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
/** Depth ramp color [r, g, b] (0..255), linear between the stops. */
export function depthColor(km) {
  const k = Math.max(0, Math.min(700, km));
  for (let i = 1; i < DEPTH_STOPS.length; i++) {
    const [k1, c1] = DEPTH_STOPS[i];
    if (k <= k1) { const [k0, c0] = DEPTH_STOPS[i - 1], f = (k - k0) / (k1 - k0), a = hex(c0), b = hex(c1); return a.map((v, j) => Math.round(v + (b[j] - v) * f)); }
  }
  return hex(DEPTH_STOPS[DEPTH_STOPS.length - 1][1]);
}
export const RULER_KM = [0, 100, 200, 300, 400, 500, 600, 700];
export const rulerTicks = () => RULER_KM.map((km) => ({ km, y: km2y(km), label: km + " km" }));

// deterministic random numbers (mulberry32)
export function rng(seed) {
  let a = (seed >>> 0) || 1;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const bump = (x, c, hw) => Math.max(0, 1 - Math.abs(x - c) / hw);
const smooth = (x, c, hw) => { const u = clamp(Math.abs(x - c) / hw, 0, 1); return 1 - u * u * (3 - 2 * u); };
function samples(x0, x1, n = 24, extra = []) {
  const xs = []; for (let i = 0; i <= n; i++) xs.push(x0 + (x1 - x0) * i / n);
  for (const e of extra) if (e > x0 && e < x1) xs.push(e);
  return [...new Set(xs.map((v) => +v.toFixed(6)))].sort((a, b) => a - b);
}
/** Strata bands between boundary curves (top first). Each lower boundary is forced at least MIN below the one above. */
const MIN = 0.0004;
function layered(id, xs, bounds, colors) {
  const ys = xs.map((x) => { const out = []; let prev = Infinity; for (const f of bounds) { let y = f(x); if (y > prev - MIN) y = prev - MIN; out.push(y); prev = y; } return out; });
  const bands = [];
  for (let b = 0; b < bounds.length - 1; b++) {
    const top = xs.map((x, i) => [x, ys[i][b]]), bot = xs.map((x, i) => [x, ys[i][b + 1]]).reverse();
    bands.push({ id: id + ":" + b, color: colors[b], poly: top.concat(bot) });
  }
  const last = bounds.length - 1;
  return { id, x0: xs[0], x1: xs[xs.length - 1], bands, base: xs.map((x, i) => [x, ys[i][last]]), top: (x) => interp(xs, ys.map((r) => r[0]), x) };
}
function interp(xs, ys, x) {
  if (x <= xs[0]) return ys[0];
  for (let i = 1; i < xs.length; i++) if (x <= xs[i]) { const f = (x - xs[i - 1]) / (xs[i] - xs[i - 1] || 1); return ys[i - 1] + (ys[i] - ys[i - 1]) * f; }
  return ys[ys.length - 1];
}
// crust + lithosphere stacks. top(x) is the surface; extra deepens the crust (mountain root); base(x) can lift the lithosphere base.
function oceanicStack(id, xs, top, base = () => km2y(LITHO_KM.oceanic)) {
  return layered(id, xs, [top, (x) => top(x) - 0.0008 * CRUST_DRAWN, (x) => top(x) - 0.0055 * CRUST_DRAWN, base], [...COLORS.oceanic, COLORS.lithMantle]);
}
function continentalStack(id, xs, top, root = () => 0, base = () => km2y(LITHO_KM.continental)) {
  const crustBot = (x) => km2y(35 * CRUST_DRAWN) - root(x);
  const f = (k) => (x) => top(x) + (crustBot(x) - top(x)) * k / 5;
  return layered(id, xs, [top, f(1), f(2), f(3), f(4), crustBot, base], [...COLORS.continental, COLORS.lithMantle]);
}
const stack = (kind, ...a) => (kind === "continental" ? continentalStack(...a) : oceanicStack(a[0], a[1], a[2], a[4]));

/** The slab (sinking lithosphere) path: top line point at distance s km along the slab from the trench. */
export function slabPoint(s, xt, dir) {
  const sDip = FLAT_KM / Math.sin(SLAB_DIP);
  const hx = s <= sDip ? s * Math.cos(SLAB_DIP) : sDip * Math.cos(SLAB_DIP) + (s - sDip);
  const depth = s <= sDip ? s * Math.sin(SLAB_DIP) : FLAT_KM;
  return { x: xt + dir * hx * M_PER_KM, y: Math.min(TRENCH_Y, km2y(depth)), depth: Math.max(y2km(TRENCH_Y), depth), flat: s > sDip };
}
/** Slab depth reached for a given length of sinking plate (km), capped where it flattens. */
export const slabDepthKm = (shortenKm) => Math.min(Math.max(0, shortenKm) * Math.sin(SLAB_DIP), FLAT_KM);
const XLIM = BLOCK.half - 0.012;
function slabLenInBlock(xt, dir) { const sDip = FLAT_KM / Math.sin(SLAB_DIP), hDip = sDip * Math.cos(SLAB_DIP); const room = (XLIM - dir * xt) / M_PER_KM; return room <= hDip ? room / Math.cos(SLAB_DIP) : sDip + (room - hDip); }
function slabPoly(L, xt, dir) {
  const sDip = FLAT_KM / Math.sin(SLAB_DIP), th = SLAB_KM * M_PER_KM, n = [-Math.sin(SLAB_DIP) * dir, -Math.cos(SLAB_DIP)];
  const ss = []; for (let i = 0; i <= 32; i++) ss.push(L * i / 32); if (L > sDip) ss.push(sDip);
  for (let s = 2 * y2km(TRENCH_Y); s < Math.min(L, 160); s += 10) ss.push(s);   // the bend at the trench, sampled finely
  ss.sort((a, b) => a - b);
  const top = ss.map((s) => { const p = slabPoint(s, xt, dir); return [p.x, p.y]; });
  const yFlatBot = km2y(FLAT_KM) - th, bot = [];
  for (const s of ss) {
    const p = slabPoint(s, xt, dir);
    if (!p.flat) { const b = [p.x + n[0] * th, p.y + n[1] * th]; if (L <= sDip || b[1] > yFlatBot) bot.push(b); }
  }
  if (L > sDip) {
    // the inner corner of the bend: where the dipping underside meets the flat underside
    const p0 = slabPoint(0, xt, dir), b0 = [p0.x + n[0] * th, km2y(0) + n[1] * th];
    const hx = (yFlatBot - b0[1]) / -Math.tan(SLAB_DIP); bot.push([b0[0] + dir * hx, yFlatBot]);
    for (const s of ss) { const p = slabPoint(s, xt, dir); if (p.flat && dir * (p.x - (b0[0] + dir * hx)) > 0) bot.push([p.x, yFlatBot]); }
  }
  return top.concat(bot.reverse());
}

/** Everything the scene draws for a state. Pure and deterministic. */
export function diorama(st, opts = {}) {
  const o = opts.outcome || outcome(st), H = BLOCK.half, out = { o, blocks: [], features: [], anchors: {}, slab: null, melt: [], megathrust: null, placards: [] };
  const kindL = st.left, kindR = st.right;
  const oceanTop = (x) => SEA_FLOOR_Y + (RIDGE_CREST_Y - SEA_FLOOR_Y) * 0;
  const flat = (kind) => (kind === "continental" ? () => CONT_TOP : oceanTop);
  out.water = [];
  if (o.feature === "subduction") {
    const sub = o.subducting, dir = sub === "left" ? 1 : -1, xt = -dir * TRENCH_OFFSET;
    const subKind = sub === "left" ? kindL : kindR, overKind = sub === "left" ? kindR : kindL;
    const L = Math.min(Math.max(0, o.shortenKm), slabLenInBlock(xt, dir));
    const slabTopAt = (x) => { const h = dir * (x - xt) / M_PER_KM; if (h < 0) return null; const sDip = FLAT_KM / Math.sin(SLAB_DIP), hDip = sDip * Math.cos(SLAB_DIP); const s = h <= hDip ? h / Math.cos(SLAB_DIP) : sDip + (h - hDip); if (s > L) return null; return slabPoint(s, xt, dir).y; };
    const xv = xt + dir * VOLCANO_DX;
    const trenchTop = (base) => (x) => base(x) + (TRENCH_Y - base(x)) * smooth(x, xt, 0.05);
    const subTop = trenchTop(flat(subKind));
    const volcanoH = o.volcano ? (overKind === "continental" ? 0.026 : 0.02 + Math.abs(SEA_FLOOR_Y)) : 0;
    const overBase = flat(overKind);
    const overTop = (x) => { const b = overBase(x); const t0 = b + (TRENCH_Y - b) * smooth(x, xt, 0.05); return t0; };
    const overLitho = (x) => { const s = slabTopAt(x); const lb = km2y(LITHO_KM[overKind]); return s == null ? lb : Math.max(lb, s + 0.0006); };
    const subXs = dir > 0 ? samples(-H, xt, 30) : samples(xt, H, 30);
    const overXs = dir > 0 ? samples(xt, H, 60, [xv]) : samples(-H, xt, 60, [xv]);
    const subB = stack(subKind, sub, subXs, subTop, () => 0);
    const overB = overKind === "continental" ? continentalStack(sub === "left" ? "right" : "left", overXs, overTop, () => 0, overLitho) : oceanicStack(sub === "left" ? "right" : "left", overXs, overTop, overLitho);
    out.blocks.push(subB, overB);
    out.slab = { poly: slabPoly(L, xt, dir), lengthKm: L, depthKm: slabDepthKm(L), dir, xt, flat: L > FLAT_KM / Math.sin(SLAB_DIP), subducting: sub, thicknessKm: SLAB_KM };
    out.anchors.trench = { x: xt, y: TRENCH_Y };
    // megathrust: the sloping contact between the plates, about 10 to 50 km deep (Tesla override 7)
    const s0 = 2 * y2km(TRENCH_Y), s1 = Math.min(100, L);
    if (s1 > s0) out.megathrust = { pts: [s0, (s0 + s1) / 2, s1].map((s) => { const p = slabPoint(s, xt, dir); return [p.x, p.y]; }), km0: 10, km1: 50, text: MEGATHRUST_TEXT };
    if (o.volcano) {
      const ty = overTop(xv);
      out.features.push({ kind: "volcano", x: xv, base: ty, top: Math.max(ty, 0) + volcanoH, arc: overKind === "oceanic" ? "island arc" : "volcanic arc" });
      out.anchors.volcano = { x: xv, y: Math.max(ty, 0) + volcanoH };
      out.melt.push({ x: xv, y: km2y(VOLCANO_SLAB_DEPTH_KM) + 0.006, r: 0.008, where: "above the slab" });
    }
    out.features.push({ kind: "trench", x: xt, y: TRENCH_Y });
    if (L > 0) out.placards.push({ id: "foci", text: FOCI_TEXT }, { id: "pull", text: SLAB_PULL_TEXT });
    if (out.slab.flat) out.placards.push({ id: "flatten", text: FLATTEN_TEXT });
    for (const b of out.blocks) if ((b.id === "left" ? kindL : kindR) === "oceanic") out.water.push({ x0: b.x0, x1: b.x1 });
  } else if (o.type === "divergent" && o.feature !== "none") {
    const openW = Math.min(o.openKm * M_PER_KM, 0.5);
    if (o.feature === "ridge") {
      const ridgeTop = (x) => SEA_FLOOR_Y + (RIDGE_CREST_Y - SEA_FLOOR_Y) * smooth(x, 0, RIDGE_HALF_W) + (o.islandKm > 0 ? (o.islandKm * RELIEF - RIDGE_CREST_Y) * bump(x, 0, 2 * (o.islandKm * RELIEF - RIDGE_CREST_Y) + 0.004) : 0);
      const lb = (x) => Math.min(km2y(12) - Math.abs(x) * 0.12, 0) ;
      const newBase = (x) => Math.max(km2y(LITHO_KM.oceanic), lb(x));
      const ext = (kind) => (kind === "continental" ? () => CONT_TOP : ridgeTop);
      const lx = -openW / 2, rx = openW / 2;
      const L = stack(kindL, "left", samples(-H, lx, 30, [-RIDGE_HALF_W]), ext(kindL), () => 0, kindL === "oceanic" ? newBase : undefined);
      const R = stack(kindR, "right", samples(rx, H, 30, [RIDGE_HALF_W]), ext(kindR), () => 0, kindR === "oceanic" ? newBase : undefined);
      out.blocks.push(L, R);
      if (rx - lx > 0.002) out.blocks.push(oceanicStack("new", samples(lx, rx, 24, [0]), ridgeTop, newBase));
      out.anchors.ridge = { x: 0, y: Math.max(ridgeTop(0), RIDGE_CREST_Y) };
      out.features.push({ kind: "ridge", x: 0, crest: ridgeTop(0) });
      if (o.islandKm > 0) { out.features.push({ kind: "island", x: 0, top: o.islandKm * RELIEF }); out.anchors.island = { x: 0, y: o.islandKm * RELIEF }; }
      out.melt.push({ x: 0, y: km2y(30), r: 0.007, where: "under the ridge" });
      out.water.push({ x0: -H, x1: H, skip: [kindL === "continental" ? [-H, lx] : null, kindR === "continental" ? [rx, H] : null].filter(Boolean) });
    } else {
      const depth = Math.min(0.012, 0.004 + 0.008 * o.openKm / T.riftToOceanKm), hw = 0.05 + openW / 2;
      const riftTop = (x) => CONT_TOP - (CONT_TOP + depth) * smooth(x, 0, hw);
      const thin = (x) => -0.006 * smooth(x, 0, hw * 1.6);
      const L = kindL === "continental" ? continentalStack("left", samples(-H, 0, 40), riftTop, thin) : oceanicStack("left", samples(-H, 0, 30), oceanTop);
      const R = kindR === "continental" ? continentalStack("right", samples(0, H, 40), riftTop, thin) : oceanicStack("right", samples(0, H, 30), oceanTop);
      out.blocks.push(L, R);
      out.anchors.rift = { x: 0, y: CONT_TOP + 0.004 };
      out.features.push({ kind: "rift", x: 0, depth });
      for (const [b, k] of [[L, kindL], [R, kindR]]) if (k === "oceanic") out.water.push({ x0: b.x0, x1: b.x1 });
    }
  } else if (o.feature === "mountains") {
    const hKm = o.mountainKm, peak = hKm * RELIEF;
    const top = (x) => CONT_TOP + peak * 0.55 * smooth(x, 0, 0.2);
    const root = (x) => (hKm / T.mountainMaxKm) * 35 * M_PER_KM * smooth(x, 0, 0.22);
    out.blocks.push(continentalStack("left", samples(-H, 0, 40), top, root), continentalStack("right", samples(0, H, 40), top, root));
    out.features.push({ kind: "mountains", x: 0, halfW: 0.2, peak, peakKm: hKm, snowAboveKm: 6, top: CONT_TOP });
    out.anchors.mountains = { x: 0, y: CONT_TOP + peak };
  } else {
    out.blocks.push(stack(kindL, "left", samples(-H, 0, 24), flat(kindL)), stack(kindR, "right", samples(0, H, 24), flat(kindR)));
    if (o.type === "transform") {
      out.features.push({ kind: "fault", x: 0, slipM: o.slipKm * M_PER_KM });
      out.anchors.fault = { x: 0, y: Math.max(flat(kindL)(0), flat(kindR)(0)) + 0.004 };
    }
    for (const [b, k] of [[out.blocks[0], kindL], [out.blocks[1], kindR]]) if (k === "oceanic") out.water.push({ x0: b.x0, x1: b.x1 });
  }
  if (st.hotspot) {
    const px = PLUME_X(o.feature), topY = km2y(LITHO_KM.oceanic) + 0.004;
    // a narrow column of hot SOLID rock (Tesla override 5); melt only in a small pocket at its top
    out.plume = { x: px, y0: BLOCK.bottom + 0.01, y1: topY, r: 0.012, solid: true };
    out.melt.push({ x: px, y: topY + 0.006, r: 0.006, where: "top of the plume" });
  }
  out.ribbons = ribbonPaths(o, out);
  return out;
}

/** Mantle flow ribbons (Tesla override 6, F1, F2): OPEN paths at one constant slow speed. No closed or chained conveyor
 *  loops, no counter-flowing pairs. Rising and spreading only under ridges and rifts; sinking with the slab at subduction;
 *  converging and sinking under collisions; none for transforms or still plates. */
export const RIBBON_SPEED = 0.0075;   // m/s along the path in the diorama, constant, never tied to the plate drag
export function ribbonPaths(o, d = {}) {
  const yTop = km2y(170), yBot = BLOCK.bottom + 0.04, yMid = (yTop + yBot) / 2, paths = [];
  const z = [-0.18, 0, 0.18];
  if (o.feature === "subduction" && d.slab) {
    const { dir, xt } = d.slab, H = BLOCK.half - 0.05;
    // beside the slab, flowing down with it
    for (const [k, zz] of [[0.035, z[0]], [0.07, z[2]]]) {
      const pts = []; for (let i = 0; i <= 8; i++) { const p = slabPoint(80 + i * 140, xt, dir); pts.push([p.x - dir * k * 0.5 - Math.sin(SLAB_DIP) * dir * k, Math.max(yBot, p.y - Math.cos(SLAB_DIP) * k), zz]); }
      paths.push(pts.filter((p) => Math.abs(p[0]) <= H));
    }
    // slow upwelling far from the slab: it rises and stops short (no leg across toward the slab, so no conveyor cell)
    const xf = -dir * 0.44;
    paths.push([[xf, yBot, z[1]], [xf, yMid, z[1]], [xf + dir * 0.01, yTop - 0.03, z[1]]]);
  } else if (o.feature === "ridge" || o.feature === "rift") {
    // hot solid rock rises under the axis and spreads away on both sides
    for (const zz of [z[0], z[2]]) for (const s of [1, -1]) {
      paths.push([[s * 0.02, yBot, zz], [s * 0.03, yMid, zz], [s * 0.08, yTop, zz], [s * 0.3, yTop - 0.01, zz], [s * 0.5, yTop - 0.04, zz]]);
    }
  } else if (o.feature === "mountains") {
    // two plates converge and the thickened root sinks slowly
    for (const zz of [z[0], z[2]]) for (const s of [1, -1]) {
      paths.push([[s * 0.5, yTop - 0.02, zz], [s * 0.25, yTop - 0.01, zz], [s * 0.06, yTop - 0.03, zz], [s * 0.03, yMid, zz], [s * 0.02, yBot + 0.04, zz]]);
    }
  }
  return paths.filter((p) => p.length >= 2);
}

/** Deterministic earthquake foci for a state. Monotone in time: a focus that has appeared stays until the run resets.
 *  Returns [{ x, y, z, km, cls, kind }] in the specimen frame; km is the true depth below sea level. */
export const FOCI_CAP = 400;
export function foci(o, seed = 1, cap = FOCI_CAP, d = null) {
  const r = rng(seed * 7919 + 13), list = [], zr = () => (r() - 0.5) * (BLOCK.d - 0.06);
  if (o.feature === "subduction") {
    const sub = o.subducting, dir = sub === "left" ? 1 : -1, xt = -dir * TRENCH_OFFSET;
    const L = Math.min(o.shortenKm, slabLenInBlock(xt, dir)), n = [-Math.sin(SLAB_DIP) * dir, -Math.cos(SLAB_DIP)];
    const sDip = FLAT_KM / Math.sin(SLAB_DIP), sTr = 2 * y2km(TRENCH_Y);
    for (let i = 0; i < cap; i++) {
      const u = r(), w = r(), zz = zr();
      let s, off, kind;
      if (i % 7 === 0) { s = sTr + w * (100 - sTr); off = 1 + r() * 2; kind = "megathrust"; }                 // the plate contact, about 10 to 50 km
      else if (u < 0.5) { s = 2 * (20 + w * 50); off = 2 + r() * 8; kind = "slab"; }                          // shallow, inside the slab
      else if (u < 0.85) { s = 2 * (70 + Math.pow(w, 1.6) * 230); off = 2 + r() * 8; kind = "slab"; }        // intermediate, thinning with depth
      else { const dk = 300 + w * 360; s = dk >= 600 && r() < 0.4 ? sDip + r() * 260 : 2 * dk; off = 2 + r() * 8; kind = "slab"; } // deep
      if (s > L) continue;
      const p = slabPoint(s, xt, dir), nn = p.flat ? [0, -1] : n;
      const x = p.x + nn[0] * off * M_PER_KM, y = p.y + nn[1] * off * M_PER_KM, km = y2km(y);
      if (km > MAX_FOCUS_KM || Math.abs(x) > BLOCK.half - 0.008) continue;
      list.push({ x, y, z: zz, km, cls: depthClass(km), kind, s });
    }
    return list;
  }
  // shallow-only boundaries: each candidate appears once the boundary has moved far enough (monotone in time)
  let N = 0, gen = null, need = 0, kind = o.feature;
  if (o.feature === "ridge" || o.feature === "rift") { N = 120; need = o.openKm; gen = () => ({ x: (r() - 0.5) * 0.008, km: 6 + r() * 4 }); }        // 0 to 10 km band at the axis
  else if (o.feature === "quakes") { N = 140; need = o.slipKm; gen = () => ({ x: (r() - 0.5) * 0.004, km: 6 + r() * 9 }); }                         // about 2 to 15 km on the fault
  else if (o.feature === "mountains") { N = 160; need = o.shortenKm; gen = () => ({ x: (r() - 0.5) * 0.36, km: r() * 40 }); }                       // shallow thrust belt, 0 to 40 km
  for (let i = 0; i < Math.min(N, cap); i++) {
    const g = gen(), zz = zr(), thr = 5 + i * 6;
    if (need < thr) continue;
    list.push({ x: g.x, y: km2y(g.km), z: zz, km: g.km, cls: depthClass(g.km), kind });
  }
  return list;
}

/** Mountain heightfield (jittered grid, flat shaded in the scene): heights in meters above CONT_TOP. */
export function mountainField(f, seed = 3, nx = 48, nz = 24) {
  const r = rng(seed), h = [];
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    const x = -f.halfW + 2 * f.halfW * i / nx, z = -BLOCK.d / 2 + BLOCK.d * j / nz;
    const env = smooth(x, 0, f.halfW) * (0.75 + 0.25 * Math.cos(z * 9 + 1.3));
    const edge = i === 0 || i === nx || j === 0 || j === nz ? 0 : 1;
    h.push({ x, z, y: edge * f.peak * env * (0.7 + 0.3 * r()) });
  }
  return { nx, nz, h };
}

/** Polygon sanity for tests: closed, finite and not self-intersecting. */
export function polyOk(poly) {
  if (poly.length < 3 || poly.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return false;
  const n = poly.length, seg = (i) => [poly[i], poly[(i + 1) % n]];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue;
    const [a, b] = seg(i), [c, d] = seg(j);
    const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d);
    if (((d1 > 1e-12 && d2 < -1e-12) || (d1 < -1e-12 && d2 > 1e-12)) && ((d3 > 1e-12 && d4 < -1e-12) || (d3 < -1e-12 && d4 > 1e-12))) return false;
  }
  return true;
}
