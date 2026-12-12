// Ripple Tank VR (Build #4, Illuminated Glass Tabletop Tank): shared-sim parity, Tesla's four locked overrides,
// geometry and Quest budgets, hand rules, console layout and wrapping. Pure node tests (no browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as M from "../public/ripple-tank/rt-model.js";
import { createSim, readoutLines } from "../public/ripple-tank/rt-sim.js";
import { paintField, palettes, LE } from "../public/ripple-tank/rt-paint.js";
import * as C from "../public/ripple-tank/vr/rv-core.js";
import * as L from "../public/ripple-tank/vr/rv-panel-layout.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const H = 28;
function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function settled(cfg, { level = 1, frames = 520 } = {}) {
  const s = createSim(); s.gov.level = level; s.rebuild(); s.setConfig(cfg);
  for (let i = 0; i < frames; i++) s.advance(1 / 72, null);
  return s;
}

// ---------- reference copies of the pre-refactor desktop code (rt-ui.js frame loop, readout, rt-scene.js painter) ----------
function oldLoop(stInit, dts) {
  let st = M.sanitizeConfig(stInit, M.TANK_CM, H), simT = 0, acc = 0, g = null, cell = 0.2, dtStep = 0.004, avgRef = 0, gain = 1.6, behind = null;
  const gov = M.createGovernor(), decisions = [];
  const walls = () => { if (g) M.fillWalls(g, [...M.wallRects(st, H), ...M.blockRects(st)], cell); };
  const rebuild = () => { const nx = M.LEVELS[gov.level], ny = Math.max(16, Math.round(nx * H / M.TANK_CM)); g = M.createGrid(nx, ny); cell = M.TANK_CM / nx; dtStep = (M.COURANT * cell) / M.WAVE_SPEED; walls(); };
  rebuild();
  for (const ms of dts) {
    const real = Math.min(1 / 20, ms / 1000), change = gov.sample(ms); decisions.push(change);
    if (change) rebuild();
    const simDt = real / (st.slow ? M.SLOW : 1);
    acc += simDt; let n = Math.min(8, Math.floor(acc / dtStep)); acc = Math.min(acc - n * dtStep, dtStep);
    const w = 2 * Math.PI * st.f, li = Math.max(1, Math.round(1.5 / cell));
    for (let s = 0; s < n; s++) {
      simT += dtStep; const drive = Math.sin(w * simT);
      for (const p of st.sources) { const i = M.clamp(Math.round(p.x / cell), 1, g.nx - 2), j = M.clamp(Math.round(p.y / cell), 1, g.ny - 2); g.u[j * g.nx + i] = drive; }
      if (st.line) for (let j = 1; j < g.ny - 1; j++) { const k = j * g.nx + li; if (!g.wall[k]) g.u[k] = 0.35 * drive; }
      M.step(g);
    }
    const { u, avg } = g, N = u.length, split = st.barrier !== "none" ? Math.min(g.nx - 1, Math.ceil((M.WALL_X + 0.8) / cell)) : g.nx;
    let s0 = 0, c0 = 0, s1 = 0, c1 = 0;
    for (let k = 0; k < N; k++) { avg[k] += (u[k] * u[k] - avg[k]) * 0.04; }
    for (let k = 0; k < N; k += 7) { if (g.wall[k] || g.sponge[k] < 0.97) continue; if (k % g.nx >= split) { s1 += avg[k]; c1++; } else { s0 += avg[k]; c0++; } }
    const ref = (s, c) => (c ? (s / c) * 2.4 : 0), gn = (s, c) => M.clamp(0.75 / Math.sqrt(s / Math.max(1, c) + 1e-6), 0.8, 6);
    avgRef = ref(s0, c0); gain = gn(s0, c0);
    behind = split < g.nx && c1 ? { split, gain: gn(s1, c1), avgRef: ref(s1, c1) } : null;
  }
  return { g, decisions, gain, avgRef, behind, simT };
}
const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
function oldReadout(st) {
  const a = M.analyze(st);
  const lambda = `\u03bb = ${f1(a.lambda)} cm`;
  const lines = [`f = ${f1(st.f)} Hz, v = ${M.WAVE_SPEED} cm/s, \u03bb = v/f`];
  if (a.kind === "two-source") lines.push(`Dippers ${f1(a.d)} cm apart = ${f1(a.ratio)} \u03bb: ${a.nodal} dark line${a.nodal === 1 ? "" : "s"}`);
  else if (a.kind === "one-slit") lines.push(`Slit ${f1(st.a)} cm = ${f1(a.ratio)} \u03bb: ${a.ratio <= 1 ? "waves spread out widely" : "waves mostly go straight through"}`);
  else if (a.kind === "two-slit") lines.push(`Slits ${f1(st.a)} cm wide, ${f1(st.d)} cm apart = ${f1(a.dRatio)} \u03bb`);
  else lines.push(st.sources.length ? `${st.sources.length} dipper${st.sources.length > 1 ? "s" : ""} in step` : "Tap the water to add a dipper.");
  return { lambda, lines };
}
function oldPaint(px, g, pal, gain, nodal, avgRef, behind) {
  const lut = nodal ? pal.plain : pal.wave, { nx, ny, u, wall, avg } = g;
  const nodeT = nodal ? pal.nodeRGB : null, inv0 = avgRef > 0 ? 1 / avgRef : 0, split = behind ? behind.split : nx;
  const inv1 = behind && behind.avgRef > 0 ? 1 / behind.avgRef : inv0, gain1 = behind ? behind.gain : gain;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, o = k, far = i >= split, inv = far ? inv1 : inv0, gn = far ? gain1 : gain;
    if (wall[k]) { px[o] = pal.wallRGB; continue; }
    let v = u[k] * gn; v = v > 1 ? 1 : v < -1 ? -1 : v;
    let c = lut[(v + 1) * 127.5 | 0];
    if (nodeT && g.sponge[k] > 0.97 && avg[k] * inv < M.NODAL_THRESHOLD) {
      const q = 1 - avg[k] * inv / M.NODAL_THRESHOLD, t = pal.nodeMax * q * q * Math.min(1, (g.sponge[k] - 0.97) / 0.03);
      const r = c & 255, gg = (c >> 8) & 255, b = (c >> 16) & 255;
      c = LE ? ((255 << 24) | ((b + (nodeT[2] - b) * t) << 16) | ((gg + (nodeT[1] - gg) * t) << 8) | (r + (nodeT[0] - r) * t)) >>> 0 : c;
    }
    px[o] = c;
  }
}

// ---------- shared simulation parity (Phase A) ----------
test("rt-sim advance() traces the old desktop frame loop exactly (grid, energy, gain, governor) over 2000 frames", () => {
  for (const [seed, cfg] of [[1, { f: 8, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }], nodal: true }], [2, { f: 5, line: true, barrier: "two", a: 3, d: 9, slow: true }], [3, { f: 6.5, line: true, barrier: "one", a: 2, blocks: [{ x: 25, y: 10 }, { x: 26, y: 10 }] }]]) {
    const r = rng(seed), dts = Array.from({ length: 2000 }, () => 4 + r() * 36);
    const ref = oldLoop(cfg, dts);
    const sim = createSim({ H: () => H, st: M.sanitizeConfig(cfg, M.TANK_CM, H) }); sim.rebuild(); sim.configChanged();
    const dec = dts.map((ms) => sim.advance(Math.min(1 / 20, ms / 1000), ms));
    assert.deepEqual(dec, ref.decisions, "governor decisions");
    assert.equal(sim.g.nx, ref.g.nx); assert.equal(sim.simT, ref.simT);
    assert.deepEqual(sim.g.u, ref.g.u, "g.u identical"); assert.deepEqual(sim.g.avg, ref.g.avg, "g.avg identical");
    assert.equal(sim.gain, ref.gain); assert.equal(sim.avgRef, ref.avgRef); assert.deepEqual(sim.behind, ref.behind);
  }
});
test("readoutLines gives the desktop strings for 50 random states", () => {
  const r = rng(9);
  for (let n = 0; n < 50; n++) {
    const pick = Math.floor(r() * 4), src = Array.from({ length: Math.floor(r() * 5) }, () => ({ x: r() * 40, y: r() * 28 }));
    const st = M.sanitizeConfig({ f: 3 + Math.round(r() * 14) / 2, a: 1 + Math.round(r() * 14) / 2, d: 3 + Math.round(r() * 26) / 2, line: pick > 0, barrier: ["none", "none", "one", "two"][pick], sources: pick ? [] : src }, 40, H);
    const a = readoutLines(st), b = oldReadout(st);
    assert.equal(a.lambda, b.lambda); assert.deepEqual(a.lines, b.lines);
  }
});
test("paintField is byte-identical to the old desktop painter for 20 seeded grids (nodal on/off, wall split)", () => {
  const r = rng(4);
  for (let n = 0; n < 20; n++) {
    const g = M.createGrid(60 + n * 3, 40 + n * 2);
    for (let k = 0; k < g.u.length; k++) { g.u[k] = (r() - 0.5) * 1.5; g.avg[k] = r() * 0.4; g.wall[k] = r() < 0.03 ? 1 : 0; }
    const pal = palettes(n % 2 ? "light" : "dark"), nodal = n % 3 !== 0, behind = n % 4 === 0 ? { split: Math.floor(g.nx / 2), gain: 2.5, avgRef: 0.11 } : null;
    const a = new Uint32Array(g.u.length), b = new Uint32Array(g.u.length);
    paintField(a, g, pal, 1.2 + n * 0.1, nodal, 0.2, behind); oldPaint(b, g, pal, 1.2 + n * 0.1, nodal, 0.2, behind);
    assert.deepEqual(a, b);
  }
});
test("desktop page drives the shared controller; headset files never step or rebuild the water themselves", () => {
  const ui = read("ripple-tank/rt-ui.js");
  assert.match(ui, /createSim\(/); assert.match(ui, /sim\.advance\(real, forceMs \|\| ms\)/); assert.doesNotMatch(ui, /\bstep\(g\)|createGrid\(/);
  assert.match(read("ripple-tank/rt-scene.js"), /paintPixels\(px, g, pal, gain, nodal, avgRef, behind\)/);
  for (const f of readdirSync(new URL("ripple-tank/vr/", pub))) {
    const src = read("ripple-tank/vr/" + f);
    assert.doesNotMatch(src, /\bcreateGrid\(|fillWalls\(|\bM\.step\(|import \{[^}]*\bstep\b[^}]*\} from "\.\.\/rt-model/, f);
    assert.doesNotMatch(src, /\u2014|\u2013/, f + " has no em or en dashes");
  }
  assert.match(read("ripple-tank/vr/rv-vr.js"), /sm\.advance\(/); // the headset steps the desktop's own sim object
});

// ---------- Tesla override 1: gold antinodal overlay ----------
test("Tesla 1: gold is gated to two in-phase dippers or two slits; a single dipper paints zero gold", () => {
  assert.equal(C.ANTINODAL_THRESHOLD, 1.6);
  const off = [{ f: 8, sources: [{ x: 14, y: 14 }] }, { f: 8, sources: [{ x: 8, y: 8 }, { x: 8, y: 14 }, { x: 8, y: 20 }] }, { f: 6, line: true }, { f: 6, line: true, barrier: "one", a: 3 }];
  for (const cfg of off) assert.equal(C.antinodalGate(M.sanitizeConfig(cfg, 40, H)), false, JSON.stringify(cfg));
  assert.ok(C.antinodalGate(M.sanitizeConfig({ f: 8, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }] }, 40, H)));
  assert.ok(C.antinodalGate(M.sanitizeConfig({ f: 5, line: true, barrier: "two", a: 3, d: 10 }, 40, H)));
  const one = settled({ f: 8, sources: [{ x: 14, y: 14 }] }), b = C.overlayBuffers(one.g.u.length);
  assert.equal(C.antinodalMask(one.g, one.st, H, one.cell, b), 0);
  assert.equal(b.mask.reduce((s, v) => s + v, 0), 0, "single dipper: zero gold");
});
test("Tesla 1: local normalisation cancels radial decay (far less false gold than a global 1.6 x mean rule)", () => {
  const one = settled({ f: 8, sources: [{ x: 14, y: 14 }] }), b = C.overlayBuffers(one.g.u.length);
  const local = C.antinodalMask(one.g, one.st, H, one.cell, b, { ungated: true });
  let mean = 0, c = 0; for (let k = 0; k < one.g.avg.length; k++) if (one.g.sponge[k] > 0.97) { mean += one.g.avg[k]; c++; }
  mean /= c; let glob = 0; for (let k = 0; k < one.g.avg.length; k++) if (one.g.sponge[k] > 0.97 && one.g.avg[k] > 1.6 * mean) glob++;
  assert.ok(local * 4 < glob, `local ${local} vs global ${glob}`);
});
test("Tesla 1: measured gold sits on the theory antinodal hyperbolas (two dippers and two slits)", () => {
  for (const cfg of [{ f: 8, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }] }, { f: 6, sources: [{ x: 10, y: 10 }, { x: 10, y: 18 }] }, { f: 5, line: true, barrier: "two", a: 3, d: 10 }]) {
    const s = settled(cfg), b = C.overlayBuffers(s.g.u.length), n = C.antinodalMask(s.g, s.st, H, s.cell, b), th = C.theoryCurves(s.st, H);
    let near = 0, tot = 0;
    for (let k = 0; k < b.mask.length; k++) if (b.mask[k] > 0) { tot++; const D = C.pathDiff(th.foci, (k % s.g.nx) * s.cell, Math.floor(k / s.g.nx) * s.cell) / th.lambda; if (Math.abs(D - Math.round(D)) < 0.25) near++; }
    assert.ok(n > 200 && near / tot > 0.8, `${JSON.stringify(cfg)}: ${near}/${tot}`);
  }
});

// ---------- Tesla override 2: exact two-slit hyperbolas ----------
test("Tesla 2: two-slit theory lines are exact hyperbolas from the slit centres at x = 12.8 cm, only when a / lambda <= 1", () => {
  const st = M.sanitizeConfig({ f: 5, line: true, barrier: "two", a: 3, d: 10 }, 40, H), th = C.theoryCurves(st, H), lam = M.wavelength(5);
  assert.equal(th.kind, "two-slit"); assert.equal(th.foci.s1.x, M.WALL_X + 0.8); assert.equal(th.foci.s2.x, 12.8);
  assert.equal(th.foci.s2.y - th.foci.s1.y, 10);
  assert.equal(th.curves.filter((c) => c.type === "antinodal").length, M.antinodalLines(10, lam));
  assert.equal(th.curves.filter((c) => c.type === "nodal").length, M.nodalLines(10, lam));
  for (const c of th.curves) for (const line of c.lines) for (const [X, Y] of line) {
    assert.ok(X >= 12.8 - 1e-9, "downstream of the wall only");
    assert.ok(Math.abs(C.pathDiff(th.foci, X, Y) - c.delta) < 1e-6, "|r1 - r2| = delta");
  }
  // not far-field rays: near the wall the m = 1 bright line is well off the asin(m lambda / d) ray
  const m1 = th.curves.find((c) => c.type === "antinodal" && Math.abs(c.delta - lam) < 1e-9), mid = th.foci.s1.y + 5;
  const pt = m1.lines[0].find(([X]) => X > 15 && X < 20), ang = Math.asin(lam / 10), rayY = mid - (pt[0] - 12.8) * Math.tan(ang);
  assert.ok(Math.abs(Math.abs(pt[1] - mid) - Math.abs(rayY - mid)) > 0.3, "hyperbola departs from the far-field ray near the barrier");
  assert.equal(C.theoryFoci(M.sanitizeConfig({ f: 6, line: true, barrier: "two", a: 6, d: 10 }, 40, H), H), null, "a / lambda = 1.5: no lines");
  assert.ok(C.theoryFoci(M.sanitizeConfig({ f: 6, line: true, barrier: "two", a: 4, d: 10 }, 40, H), H), "a / lambda = 1: lines");
});
test("two dippers: theory counts equal nodalLines / antinodalLines and the simulated dark line lies on the coral curve", () => {
  for (const [d, f] of [[6, 8], [4, 6], [12, 10], [6, 4]]) {
    const st = M.sanitizeConfig({ f, sources: [{ x: 10, y: 14 - d / 2 }, { x: 10, y: 14 + d / 2 }] }, 40, H), th = C.theoryCurves(st, H), lam = M.wavelength(f);
    assert.equal(th.curves.filter((c) => c.type === "nodal").length, M.nodalLines(d, lam));
    assert.equal(th.curves.filter((c) => c.type === "antinodal").length, M.antinodalLines(d, lam));
  }
  const s = settled({ f: 8, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }] }, { level: 0, frames: 700 }), th = C.theoryCurves(s.st, H);
  const nodal = th.curves.find((c) => c.type === "nodal" && Math.abs(c.delta - 1.5) < 1e-9);
  const onR = (line, r) => line.reduce((best, p) => (Math.abs(Math.hypot(p[0] - 8, p[1] - 14) - r) < Math.abs(Math.hypot(best[0] - 8, best[1] - 14) - r) ? p : best));
  const p = onR(nodal.lines.flat(), 16), at = (X, Y) => s.g.avg[Math.round(Y / s.cell) * s.g.nx + Math.round(X / s.cell)];
  assert.ok(at(p[0], p[1]) < 0.3 * at(24, 14), `node ${at(p[0], p[1])} vs centre ${at(24, 14)}`);
  assert.equal(C.theoryCurves(M.sanitizeConfig({ f: 8, sources: [{ x: 8, y: 14 }] }, 40, H), H).curves.length, 0, "1 dipper: no math");
  assert.equal(C.theoryCurves(M.sanitizeConfig({ f: 8, sources: [{ x: 8, y: 8 }, { x: 8, y: 14 }, { x: 8, y: 20 }] }, 40, H), H).curves.length, 0, "3 dippers: no math");
  assert.equal(C.theoryCurves(M.sanitizeConfig({ f: 8, sources: [{ x: 8, y: 8 }, { x: 8, y: 14 }, { x: 8, y: 20 }, { x: 9, y: 9 }] }, 40, H), H).curves.length, 0, "4 dippers: no math");
});

// ---------- Tesla override 3: photosensitivity and Gentle mode ----------
test("Tesla 3: sheet contrast caps measured on the rendered sheet colours (3:1 default, 2:1 Gentle)", () => {
  const n = C.lutContrast(C.sheetPalette(false)), g = C.lutContrast(C.sheetPalette(true));
  assert.ok(n < C.CAP.normal && n >= 2.5, "default " + n); assert.ok(g < C.CAP.gentle && g >= 1.6, "gentle " + g);
  assert.equal(C.CAP.normal, 3); assert.equal(C.CAP.gentle, 2);
  assert.ok(C.lutContrast(palettes("dark")) > 9, "the desktop dark palette is about 9.4:1, so VR never reuses it on the sheet");
  assert.match(C.SAFETY_NOTE, /design choices, not a medical safety certification/);
  assert.match(read("ripple-tank/vr/rv-scene.js"), /clamp\(s, lo, hi\)/, "sharpening is clamped to the local range so it cannot raise contrast");
});
test("Tesla 3: every headset entry starts in Gentle slow motion (0.75 to 2.5 Hz, under 3 Hz) and paused", () => {
  const src = read("ripple-tank/vr/rv-vr.js");
  assert.match(src, /paused: true, gentle: true/); assert.match(src, /api\.sim\.st\.slow = true/);
  assert.equal(M.SLOW, 4); assert.ok(M.F_MAX / M.SLOW < 3 && M.F_MIN / M.SLOW === 0.75);
  const lay = L.boardPages(M.sanitizeConfig({}, 40, H), {}, { paused: false }).map((p) => p.rows.map((r) => r.text).join(" ")).join(" ");
  assert.match(lay.replace(/\u00a0/g, " "), /not a medical safety certification/);
});

// ---------- Tesla override 4: dispersion, cork wording, cleanup ----------
test("Tesla 4: grid dispersion allowance (about 1.5% at 150 cells and 10 Hz, about 6% at 80 cells)", () => {
  const lam = (level, f) => {
    const s = settled({ f, line: true }, { level, frames: Math.round(1.6 * 72) }), g = s.g, j = Math.floor(g.ny / 2), xs = [];
    for (let i = Math.round(6 / s.cell); i < Math.round(32 / s.cell); i++) { const a = g.u[j * g.nx + i], b = g.u[j * g.nx + i + 1]; if (a < 0 && b >= 0) xs.push((i + a / (a - b)) * s.cell); }
    return (xs[xs.length - 1] - xs[0]) / (xs.length - 1);
  };
  const short150 = 1 - lam(1, 10) / 2.4, short80 = 1 - lam(3, 10) / 2.4;
  assert.ok(short150 > 0 && short150 <= 0.02, "150 cells: " + short150);
  assert.ok(short80 > 0 && short80 <= 0.07, "80 cells: " + short80);
});
test("Tesla 4: cork placard wording and stale TODO-TESLA comments removed", () => {
  assert.equal(C.CORK_PLACARD, "The cork mostly bobs up and down and stays in place. The wave travels, but the water does not travel across the tank.");
  assert.doesNotMatch(read("ripple-tank/rt-model.js"), /TODO-TESLA/);
  assert.ok(L.boardPages(M.sanitizeConfig({}, 40, H), {}, {}).some((p) => p.rows.map((r) => r.text).join(" ").replace(/\u00a0/g, " ").includes("The cork mostly bobs")));
});

// ---------- geometry and budgets ----------
test("layout: 1.5 scale, transform round trip, barrier boxes from wallRects, beach = sponge width", () => {
  for (const [X, Y] of [[0, 0], [40, 28], [12.4, 9.9]]) { const [x, z] = C.simToScene(X, Y, H), p = C.sceneToSim(x, z, H); assert.ok(Math.abs(p.X - X) < 1e-9 && Math.abs(p.Y - Y) < 1e-9); }
  assert.ok(Math.abs(C.simToScene(40, 0, H)[0] - C.simToScene(0, 0, H)[0] - 0.6) < 1e-9, "tank 0.60 m long");
  const st = M.sanitizeConfig({ barrier: "two", a: 3, d: 9 }, 40, H), rects = M.wallRects(st, H), boxes = C.wallBoxes(rects, H);
  rects.forEach((r, i) => { assert.ok(Math.abs(boxes[i].w - (r.x1 - r.x0) * 0.015) < 1e-12); assert.ok(Math.abs(boxes[i].d - (r.y1 - r.y0) * 0.015) < 1e-12); });
  for (const nx of M.LEVELS) assert.equal(C.beachCm(nx), Math.max(8, Math.round(nx * 0.14)) * 40 / nx);
  assert.ok(Math.abs(C.beachCm(200) - 5.6) < 1e-9);
});
test("Quest budget numbers: water mesh, grid start level, VR governor, texture size", () => {
  const scene = read("ripple-tank/vr/rv-scene.js"), vr = read("ripple-tank/vr/rv-vr.js");
  const [sx, sz] = scene.match(/SEG_X = (\d+), SEG_Z = (\d+)/).slice(1).map(Number);
  assert.ok((sx - 1) * (sz - 1) * 2 <= 14000 && sx <= 100 && sz <= 70);
  assert.match(vr, /slowMs: 11, fastMs: 8, window: 45/); assert.match(vr, /sm\.gov\.level = Math\.max\(1,/);
  assert.equal(M.LEVELS[1], 150); assert.ok(200 * 140 * 4 <= 112000 + 1, "sheet upload at most 112 KB");
  assert.match(scene, /frustumCulled = false/); assert.match(vr, /setFoveation\(1\)/); assert.match(vr, /setAnimationLoop\(frame\)/); assert.match(vr, /updateMatrixWorld\(true\)/);
  assert.ok(vr.indexOf("const ctrls = [0, 1]") < vr.indexOf("setSession(session)"), "controller rig before setSession");
  assert.ok(C.textureMB() < C.VRAM_BUDGET_MB, "all headset textures, mip chains counted: " + C.textureMB().toFixed(2) + " MB");
  assert.equal(C.VRAM_BUDGET_MB, 8); assert.deepEqual(C.TEX.board, [1024, 640, false]); assert.equal(L.BOARD_H, 640);
  for (const t of Object.values(C.TEX)) assert.equal(t[2], false, "cards are seen at or above 1:1: no mip chain");
  // every canvas texture goes through the no-mip helpers, sized from C.TEX
  assert.equal((scene.match(/new THREE\.CanvasTexture\(/g) || []).length, 1); assert.match(scene, /t\.generateMipmaps = false; t\.minFilter = THREE\.LinearFilter/);
  assert.equal((scene.match(/canvasTex\(C\.TEX\.\w+\)/g) || []).length, 3);
  assert.match(vr, /noMip\(new THREE\.CanvasTexture\(conCv\)\)/); assert.match(vr, /noMip\(new THREE\.CanvasTexture\(brdCv\)\)/);
  assert.match(vr, /t\.generateMipmaps && t\.minFilter !== THREE\.LinearFilter/, "sceneStats counts mip chains");
  assert.match(vr, /catch \(err\) \{ \/\/ never strand the page/);
});

// ---------- hand rules ----------
test("bobbers: place clamps like the desktop drag, off-tank removes, four at most", () => {
  const st = M.sanitizeConfig({ sources: [{ x: 5, y: 5 }] }, 40, H);
  assert.equal(C.releaseBobber(st, 0, { X: 39.9, Y: 0.1 }, H, true), "move"); assert.deepEqual(st.sources[0], { x: 39.5, y: 0.5 });
  assert.equal(C.releaseBobber(st, -1, { X: 10, Y: 10 }, H, true), "add"); assert.equal(st.sources.length, 2);
  assert.equal(C.releaseBobber(st, 1, { X: 50, Y: 10 }, H, true), "remove"); assert.equal(st.sources.length, 1);
  assert.equal(C.releaseBobber(st, -1, { X: 10, Y: 10 }, H, false), "none");
  st.sources.push({ x: 1, y: 1 }, { x: 2, y: 2 }, { x: 3, y: 3 }); assert.equal(C.trayCount(st), 0);
  assert.equal(C.releaseBobber(st, -1, { X: 10, Y: 10 }, H, true), "full"); assert.equal(st.sources.length, 4);
});
test("barrier slot snaps within 3 cm of x = 12.4 cm; pulling the slotted frame out empties the slot", () => {
  const st = M.sanitizeConfig({}, 40, H);
  assert.equal(C.releaseBarrier(st, "two", { X: 14.9, Y: 10 }, H, true), "slot"); assert.equal(st.barrier, "two");
  assert.equal(C.releaseBarrier(st, "two", { X: 20, Y: 10 }, H, true), "out"); assert.equal(st.barrier, "none");
  assert.equal(C.releaseBarrier(st, "one", { X: 12, Y: 10 }, H, false), "rack"); assert.equal(st.barrier, "none");
  assert.equal(M.wallRects({ ...st, barrier: "one", a: 3 }, H)[0].x0, M.WALL_X);
});
test("frequency knob: 15 detents of 0.5 Hz over 270 degrees; thumbscrews in 0.5 cm steps inside the desktop ranges", () => {
  assert.equal(C.KNOB_TICKS, 15);
  const step = C.KNOB_SPAN / 14; assert.equal(C.knobValue(6, step), 6.5); assert.equal(C.knobValue(6, -step * 1.4), 5.5); assert.equal(C.knobValue(9.5, 10), 10); assert.equal(C.knobValue(3, -10), 3);
  const st = M.sanitizeConfig({ a: 7.5, d: 3 }, 40, H);
  assert.equal(C.stepSlit(st, "a", 1), 8); assert.equal(C.stepSlit({ ...st, a: 8 }, "a", 1), 8); assert.equal(C.stepSlit(st, "d", -1), 3); assert.equal(C.stepSlit(st, "d", 1), 3.5);
});
test("poke splash: once per entry, 250 ms cooldown, repeats every 1.2 cm while dragging under", () => {
  const p = C.createPoke(), P = (X) => ({ X, Y: 10 });
  assert.equal(p.update(0.05, P(10), 0), null); assert.deepEqual(p.update(0.004, P(10), 10), P(10));
  assert.equal(p.update(0.003, P(10.5), 20), null, "no double splash on one entry");
  assert.deepEqual(p.update(0.003, P(11.3), 30), P(11.3), "drag repeat");
  assert.equal(p.update(0.05, P(12), 40), null); assert.equal(p.update(0.004, P(12), 100), null, "cooldown");
  assert.equal(p.update(0.05, P(12), 300), null); assert.deepEqual(p.update(0.004, P(12), 320), P(12));
});
test("block painting: every 0.9 x BLOCK_CM along the path, never more than 200", () => {
  const st = M.sanitizeConfig({}, 40, H);
  assert.ok(C.paintBlock(st, null, { X: 10, Y: 10 })); assert.ok(!C.paintBlock(st, { X: 10, Y: 10 }, { X: 11, Y: 10 })); assert.ok(C.paintBlock(st, { X: 10, Y: 10 }, { X: 11.5, Y: 10 }));
  st.blocks = Array.from({ length: 200 }, () => ({ x: 1, y: 1 })); assert.ok(!C.paintBlock(st, null, { X: 30, Y: 10 }));
});

// ---------- console and board ----------
const UIS = [{ mode: "guided", sceneId: "two", tool: "source", guess: null }, { mode: "sandbox", sceneId: "two", tool: "block", guess: "more" }];
const STS = [{ f: 8, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }], nodal: true }, { f: 5, line: true, barrier: "two", a: 3, d: 9 }, { f: 10, line: true, barrier: "one", a: 8 }, {}];
function allLayouts() {
  const out = [];
  for (const page of L.PAGES.map((p) => p[0])) for (const ui of UIS) for (const cfg of STS) for (const v of [{ paused: true, tableOffset: -0.3, sharpen: 0 }, { paused: false, tableOffset: 0.3, sharpen: 1, tankTrue: true, anti: true, math: true, gentle: true, cork: true }])
    out.push(L.consoleLayout(M.sanitizeConfig(cfg, 40, H), ui, { page, ...v }));
  return out;
}
test("console: 56 px text fits every label on one line (pessimistic width), hit targets at least 112 px, no overlaps, inside the canvas", () => {
  for (const lay of allLayouts()) {
    for (const it of lay.items) {
      const r = it.rect;
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= L.CON_W && r.y + r.h <= L.CON_H, it.id);
      if (L.PRESSABLE(it) || it.kind === "chip") assert.ok(r.h >= L.MIN_HIT && r.w >= L.MIN_HIT, it.id + " hit target");
      if (it.lines && it.kind !== "note") assert.equal(it.lines.length, 1, it.id + ": " + it.label);
      if (it.lines && it.kind === "note") assert.ok(it.lines.length * 64 <= r.h, it.id + " note fits its box");
    }
    for (let i = 0; i < lay.items.length; i++) for (let j = i + 1; j < lay.items.length; j++) {
      const a = lay.items[i].rect, b = lay.items[j].rect;
      assert.ok(!(a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h), lay.items[i].id + " overlaps " + lay.items[j].id);
    }
  }
});
test("console: hit testing is pure math and returns the pressable item; disabled steppers at range ends", () => {
  const lay = L.consoleLayout(M.sanitizeConfig({ f: 10, line: true, barrier: "two", a: 1, d: 16 }, 40, H), UIS[0], { page: "dials", tableOffset: 0 });
  const plusF = lay.items.find((i) => i.id === "plus:f"), minusA = lay.items.find((i) => i.id === "minus:a"), sl = lay.items.find((i) => i.id === "slider:d");
  assert.ok(plusF.disabled && minusA.disabled); assert.equal(L.consoleHit(lay, plusF.rect.x + 5, plusF.rect.y + 5), null);
  assert.equal(L.consoleHit(lay, sl.rect.x + sl.rect.w / 2, sl.rect.y + 10).id, "slider:d");
  assert.equal(L.sliderValueAt(sl, sl.rect.x + L.MIN_HIT / 2), 3); assert.equal(L.sliderValueAt(sl, sl.rect.x + sl.rect.w), 16);
  assert.equal(L.consoleHit(lay, 2, 2), null);
});
test("wrapping is by measured width and never splits a number from its unit, lambda or a bracketed group", () => {
  for (const w of [260, 380, 520, 700]) {
    const lines = L.wrap("Dippers 6.0 cm apart = 2.0 \u03bb: 4 dark lines [ two sources ] at 8 Hz", w, 56);
    const flat = lines.join("|");
    for (const glued of ["6.0\u00a0cm", "2.0\u00a0\u03bb:", "8\u00a0Hz", "[\u00a0two\u00a0sources\u00a0]"]) assert.ok(flat.includes(glued), w + ": " + flat);
    assert.equal(lines.join(" ").replace(/\u00a0/g, " "), "Dippers 6.0 cm apart = 2.0 \u03bb: 4 dark lines [ two sources ] at 8 Hz", "nothing dropped");
  }
});
test("board: every page fits the 1024 x 640 board, readout page leads with the big lambda and the desktop lines", () => {
  for (const cfg of STS) for (const v of [{}, { anti: true, math: true }, { paused: true }]) {
    const st = M.sanitizeConfig(cfg, 40, H), pages = L.boardPages(st, {}, v, { toast: cfg.f === 10 ? "Smoother waves: using a coarser grid" : null });
    for (const p of pages) { const h = p.rows.reduce((s, r) => s + L.rowHeight(r), 0); assert.ok(L.BOARD_TOP + h <= L.BOARD_H - 16, p.title + " height " + h); for (const r of p.rows) assert.ok(r.size >= L.MIN_TEXT); }
    assert.ok(pages.some((p) => p.rows.some((r) => r.tone === "medals")), "the three challenges are labelled on the readout");
    assert.equal(pages[0].rows[0].text.replace(/\u00a0/g, " "), readoutLines(st).lambda);
    const flat = pages[0].rows.map((r) => r.text).join(" ").replace(/\u00a0/g, " ");
    for (const l of readoutLines(st).lines) assert.ok(flat.includes(l), l);
  }
});
test("?xrsim=1 presets parse, clamp and alias", () => {
  const p = C.readParams("?xrsim=1&scene=double&f=99&a=0.2&barrier=two&overlay=all&vrtab=sliders&vrcam=sheet&vrframe=99999&vrsettle=1&src=1,2;3,4;x,1&gentle=0&sharpen=0.8&tank=1&cork=1");
  assert.equal(p.scene, "double"); assert.equal(p.cfg.f, 99); assert.equal(C.presetConfig(M.sanitizeConfig({}, 40, H), p.cfg, H).f, M.F_MAX);
  assert.deepEqual(p.cfg.sources, [{ x: 1, y: 2 }, { x: 3, y: 4 }]); assert.equal(p.view.page, "dials"); assert.equal(p.cam, "sheet"); assert.equal(p.frame, 3000);
  assert.ok(p.view.nodal && p.view.anti && !p.view.math && p.view.cork && p.view.tankTrue && !p.view.gentle, "overlay=all is nodal + antinodal only"); assert.equal(p.view.sharpen, 1); assert.ok(p.settle);
  const m = C.readParams("?overlay=all,math&vrcam=board"); assert.ok(m.view.nodal && m.view.anti && m.view.math); assert.equal(m.cam, "board");
  const m2 = C.readParams("?overlay=math"); assert.deepEqual(m2.view, { math: true });
  const q = C.readParams("?vrcam=nope&vrtab=nope&scene=nope"); assert.equal(q.cam, "bench"); assert.equal(q.scene, undefined); assert.equal(q.view.page, undefined);
});
test("page wiring: gated Enter VR button, lazy import, requestSession first, cache strings bumped, VR flag in study.html", () => {
  const html = read("study-ripple-tank.html"), ui = read("ripple-tank/rt-ui.js");
  assert.match(html, /<button id="vrBtn" type="button" class="vr-btn" hidden>Enter VR<\/button>/);
  assert.match(html, /rt-ui\.js\?v=20261212d/); assert.match(html, /ripple-tank-theme\.css\?v=20261212c/);
  assert.match(ui, /isSessionSupported\("immersive-vr"\)/); assert.match(ui, /import\("\.\/vr\/rv-vr\.js\?v=20261212d"\)/);
  const open = ui.slice(ui.indexOf("async function openVR"));
  assert.ok(open.indexOf("requestSession") < open.indexOf("await import"), "requestSession is the first await");
  assert.doesNotMatch(ui.slice(0, ui.indexOf("// ---------- headset")), /three\.module/);
  assert.match(read("study.html").split('id: "ripple-tank"')[1].split("}")[0], /vr: true/);
});

// ---------- Round 2 ----------
test("Tesla F1: gold off the theory hyperbolas (more than 0.25 lambda away) stays under 3% at 150 cells; no edge bars", () => {
  for (const cfg of [{ f: 8, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }] }, { f: 6, sources: [{ x: 10, y: 10 }, { x: 10, y: 18 }] }, { f: 10, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }] }, { f: 5, line: true, barrier: "two", a: 3, d: 10 }, { f: 6, line: true, barrier: "two", a: 2, d: 8 }]) {
    const s = settled(cfg, { level: 1 }), b = C.overlayBuffers(s.g.u.length), n = C.antinodalMask(s.g, s.st, H, s.cell, b), th = C.theoryCurves(s.st, H);
    assert.equal(s.g.nx, 150);
    let off = 0, tot = 0, border = 0;
    for (let k = 0; k < b.mask.length; k++) if (b.mask[k] > 0) {
      tot++; const i = k % s.g.nx, X = i * s.cell, Y = Math.floor(k / s.g.nx) * s.cell, D = C.pathDiff(th.foci, X, Y) / th.lambda;
      if (Math.abs(D - Math.round(D)) > 0.25) off++;
      if (s.g.sponge[k] < 0.99) border += b.mask[k]; // strength on the beach transition (mask fades to 0 at sponge 0.97)
    }
    assert.ok(n > 300, JSON.stringify(cfg) + " gold " + n);
    assert.ok(off / tot < 0.03, JSON.stringify(cfg) + ": off-hyperbola " + (100 * off / tot).toFixed(1) + "%");
    assert.ok(border / tot < 0.02, JSON.stringify(cfg) + ": gold on the damped border " + border.toFixed(1));
  }
});
test("Tesla F1: the local mean ignores walls and sponge (weighted box mean), so a uniform field gives q = 1 right up to the beach", () => {
  const g = M.createGrid(150, 105), st = M.sanitizeConfig({ f: 8, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }] }, 40, H), b = C.overlayBuffers(g.u.length);
  for (let k = 0; k < g.avg.length; k++) g.avg[k] = g.sponge[k] > 0.97 ? 1 : 0.01; // quiet border, as the sponge makes it
  assert.equal(C.antinodalMask(g, st, H, 40 / 150, b), 0, "an even open field has no gold, even next to the quiet border");
  for (let k = 0; k < g.avg.length; k++) if (b.wt[k]) assert.ok(Math.abs(b.mean[k] / b.wmean[k] - 1) < 1e-5);
});
test("Tesla polish: real-speed note when Slow goes off, cork jumps the board to the Model page, caps note in the docs", () => {
  assert.equal(C.REAL_SPEED_NOTE, "Real speed: the pattern changes 3 to 10 times a second.");
  const vr = read("ripple-tank/vr/rv-vr.js");
  assert.match(vr, /if \(!s\.slow\) \{ v\.gentle = false; toast\(C\.REAL_SPEED_NOTE\); \}/);
  assert.match(vr, /if \(v\.cork\) v\.boardPage = Math\.max\(0, boardPages\(\)\.findIndex\(\(p\) => p\.title\.startsWith\("Model"\)\)\)/);
  const pages = L.boardPages(M.sanitizeConfig({}, 40, H), {}, {}); const mi = pages.findIndex((p) => p.title.startsWith("Model"));
  assert.ok(mi > 0 && pages[mi].rows.map((r) => r.text).join(" ").replace(/\u00a0/g, " ").startsWith("The cork mostly bobs"), "placard leads the Model page");
  assert.match(readFileSync(new URL("../docs/ripple-tank-vr-science.md", import.meta.url), "utf8"), /caps apply to the sheet palette/);
});
test("leaving the headset restores the desktop Slow setting unless the student changed Slow or Gentle in VR", () => {
  assert.equal(C.restoreSlow(false, false, true), false, "VR forced slow on; desktop goes back to normal speed");
  assert.equal(C.restoreSlow(true, false, true), true);
  assert.equal(C.restoreSlow(false, true, true), true, "student chose Slow in VR: keep it");
  assert.equal(C.restoreSlow(true, true, false), false, "student turned Slow off in VR: keep it");
  const vr = read("ripple-tank/vr/rv-vr.js");
  assert.match(vr, /R\.saved = \{ gov: sm\.gov, slow: sm\.st\.slow \}; R\.slowTouched = false;/);
  assert.match(vr, /sm\.st\.slow = C\.restoreSlow\(R\.saved\.slow, R\.slowTouched, sm\.st\.slow\)/);
  assert.equal((vr.match(/R\.slowTouched = true/g) || []).length, 2, "Slow and Gentle presses mark it");
});
test("hands: visible fingertips and reticle drawn on top; a pinch only grabs within reach, the console is poked", () => {
  const vr = read("ripple-tank/vr/rv-vr.js");
  assert.match(vr, /tipMat = new THREE\.MeshBasicMaterial\(\{[^}]*depthTest: false/); assert.match(vr, /dotMat = new THREE\.MeshBasicMaterial\(\{[^}]*depthTest: false/);
  assert.match(vr, /\["index-finger-tip", "thumb-tip"\]/);
  assert.match(vr, /if \(s\.handInput\) \{ tryGrab\(s\.i, pt, "select"\); return; \}/, "no far press from a missed pinch");
  assert.match(vr, /const hp = pokeStep\(c, now\); if \(hp\) hov = hp;/, "fingertip hover lights the console item");
  const ui = read("ripple-tank/rt-ui.js"); assert.match(ui, /if \(opening\) return;/); assert.match(ui, /finally \{ opening = false; \}/);
  assert.match(read("shared/fun/fun-ui.js"), /navigator\.userActivation && !navigator\.userActivation\.hasBeenActive\) return;/);
});
test("console View tab: toggles with a check, tank size as a two-part segmented control; Dials shows the live wavelength", () => {
  const view = L.consoleLayout(M.sanitizeConfig({ nodal: true }, 40, H), UIS[0], { page: "view", anti: true, tankTrue: false, sharpen: 1 });
  const t15 = view.items.find((i) => i.id === "tank:1.5"), t10 = view.items.find((i) => i.id === "tank:1.0");
  assert.ok(t15.on && !t10.on && t15.seg === "first" && t10.seg === "last" && t15.rect.y === t10.rect.y);
  assert.ok(["ov:nodal", "ov:anti", "ov:math", "slow", "gentle", "sharpen", "cork"].every((id) => view.items.find((i) => i.id === id).toggle));
  const tabs = view.items.filter((i) => i.kind === "tab"); assert.ok(tabs[0].rect.w > tabs[3].rect.w, "Scenes gets the widest tab");
  const dials = L.consoleLayout(M.sanitizeConfig({ f: 8 }, 40, H), UIS[0], { page: "dials" });
  const lam = dials.items.find((i) => i.id === "lambda"); assert.equal(lam.label.replace(/\u00a0/g, " "), "\u03bb = 3.0 cm"); assert.equal(lam.sub, "v = 24 cm/s");
  assert.ok(dials.items.find((i) => i.id === "dialHint"));
  const d3 = L.consoleLayout(M.sanitizeConfig({ f: 8, line: true, barrier: "two" }, 40, H), UIS[0], { page: "dials" });
  assert.ok(!d3.items.find((i) => i.id === "dialHint"));
  const press = read("ripple-tank/vr/rv-vr.js"); assert.match(press, /id\.startsWith\("tank:"\)\) v\.tankTrue = id === "tank:1\.0"/);
});
test("wrapping keeps a count with its noun: never '4' / 'dark lines'", () => {
  for (const w of [300, 420, 560, 700, 912]) for (const n of ["0 dark lines", "1 dark line", "4 dark lines"]) {
    const lines = L.wrap("Dippers 6.0 cm apart = 2.0 \u03bb: " + n, w, 56);
    assert.ok(lines.some((l) => l.endsWith(n.replace(/ /g, "\u00a0"))), w + ": " + lines.join(" | "));
  }
});
test("scene: no bright rail across the water, sheet wider than the tank, legs outside the glass, plaques at 56 px or more", () => {
  const scene = read("ripple-tank/vr/rv-scene.js");
  assert.doesNotMatch(scene, /slotRail/); assert.match(scene, /darkBrass = std\(0x8a6d2b/);
  assert.match(scene, /SHEET_W = 0\.84, SHEET_D = 0\.6/); assert.match(scene, /paper: \{ value: new THREE\.Color\(0xf6f4ee\) \}/); assert.match(scene, /sharpen: \{ value: 1 \}/);
  assert.match(scene, /a \* \(fW \/ 2 - FR \/ 2\)/, "stand legs sit on the frame outside the glass");
  assert.match(scene, /hw = 0\.00075 \/ S; \/\/ 1\.5 mm/); assert.match(scene, /filmMat\.opacity = ribbons\.visible \? 0\.36 : 0\.9/); assert.match(scene, /C\.overlayStrength\(g, sim\.avgRef, sim\.behind, st\.nodal, bufs\)/);
  for (const m of scene.matchAll(/size: (\d+)/g)) assert.ok(Number(m[1]) >= 56, "bench text " + m[1] + " px");
  assert.match(read("ripple-tank/vr/rv-vr.js"), /sharpen: 1,/);
});

// ---------- Round 3: silky overlays, crisp sheet, framings ----------
test("Round 3: crest curve keeps the extremes, so the contrast caps hold, while the mid-tones get steeper", () => {
  assert.ok(Math.abs(C.crestCurve(1) - 1) < 1e-12 && Math.abs(C.crestCurve(-1) + 1) < 1e-12 && C.crestCurve(0) === 0);
  for (let v = 0.05; v < 1; v += 0.05) assert.ok(C.crestCurve(v) > v, "steeper at " + v);
  for (let v = -0.95; v < 1; v += 0.1) assert.ok(C.crestCurve(v + 0.05) > C.crestCurve(v), "monotone");
  const n = C.lutContrast(C.sheetPalette(false)), g = C.lutContrast(C.sheetPalette(true));
  assert.ok(n < 3 && n > 2.8, "normal " + n); assert.ok(g < 2 && g > 1.85, "gentle " + g);
  const white = (c) => [c & 255, (c >> 8) & 255, (c >> 16) & 255];
  for (const gentle of [false, true]) { const p = C.sheetPalette(gentle), top = C.luminance(white(p.plain[255])), mid = C.luminance(white(p.plain[128])); assert.ok(top > 0.85 && mid < top, "white crest plateau"); }
  assert.ok(C.SHEET.normal.lo.match(/^#8c929a$/) && C.luminance(white(C.sheetPalette(false).plain[0])) < 0.3, "cool-gray troughs");
});
test("Round 3: smoothMask is bounded, gated to open water, spreads at most passes cells and has no cell-sized steps", () => {
  const nx = 40, ny = 30, n = nx * ny, m = new Float32Array(n), o = new Float32Array(n), tmp = new Float32Array(n), gate = new Float32Array(n).fill(1);
  for (let j = 12; j < 18; j++) for (let i = 18; i < 22; i++) m[j * nx + i] = 1;
  for (let j = 0; j < ny; j++) gate[j * nx + 10] = 0; // a wall column
  C.smoothMask(m, o, tmp, nx, ny, gate);
  let max = 0, outside = 0, wall = 0;
  for (let k = 0; k < n; k++) { if (o[k] > max) max = o[k]; const i = k % nx, j = Math.floor(k / nx); if (o[k] > 0 && (i < 18 - C.GOLD_SOFT.passes - 1 || i > 21 + C.GOLD_SOFT.passes + 1 || j < 12 - C.GOLD_SOFT.passes - 1 || j > 17 + C.GOLD_SOFT.passes + 1)) outside++; if (gate[k] === 0 && o[k] !== 0) wall++; }
  assert.ok(max <= 1 && max > 0.9); assert.equal(outside, 0); assert.equal(wall, 0);
  let jump = 0; for (let j = 14; j < 16; j++) for (let i = 1; i < nx; i++) jump = Math.max(jump, Math.abs(o[j * nx + i] - o[j * nx + i - 1]));
  assert.ok(jump < 0.6, "(raw mask steps by 1.0) largest step between neighbouring cells " + jump);
  const spiky = new Float32Array(n); spiky[15 * nx + 20] = 1; C.smoothMask(spiky, o, tmp, nx, ny, gate);
  assert.ok(Math.max(...o) < 0.5, "a lone cell does not become a bright blob");
});
test("Round 3: smoothed gold stays on the theory hyperbolas (off-hyperbola under 3%) and never leaves open water", () => {
  for (const cfg of [{ f: 8, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }] }, { f: 5, line: true, barrier: "two", a: 3, d: 10 }]) {
    const s = settled(cfg, { level: 1 }), b = C.overlayBuffers(s.g.u.length), th = C.theoryCurves(s.st, H);
    assert.ok(C.antinodalMask(s.g, s.st, H, s.cell, b) > 300); C.smoothMask(b.mask, b.sm, b.smt, s.g.nx, s.g.ny, b.wt, C.GOLD_SOFT);
    let off = 0, tot = 0;
    for (let k = 0; k < b.sm.length; k++) if (b.sm[k] > 0.5) {
      tot++; assert.ok(b.wt[k] > 0 && s.g.sponge[k] > 0.97 && !s.g.wall[k]);
      const D = C.pathDiff(th.foci, (k % s.g.nx) * s.cell, Math.floor(k / s.g.nx) * s.cell) / th.lambda; if (Math.abs(D - Math.round(D)) > 0.25) off++;
    }
    assert.ok(tot > 100 && off / tot < 0.03, JSON.stringify(cfg) + ": smoothed off-hyperbola " + (100 * off / tot).toFixed(1) + "%");
  }
});
test("Round 3: overlayStrength is the desktop nodal rule, open water only, zero when nodal is off", () => {
  const s = settled({ f: 8, nodal: true, sources: [{ x: 8, y: 11 }, { x: 8, y: 17 }] }, { level: 1 }), b = C.overlayBuffers(s.g.u.length), g = s.g;
  const on = C.overlayStrength(g, s.avgRef, s.behind, true, b); let lit = 0;
  for (let k = 0; k < on.length; k++) { assert.ok(on[k] >= 0 && on[k] <= 1); if (on[k] > 0.05) { lit++; assert.ok(g.sponge[k] > 0.97 && !g.wall[k]); } }
  assert.ok(lit > 80, "nodal cells " + lit);
  const off = C.overlayStrength(g, s.avgRef, s.behind, false, b); assert.equal(off.reduce((a, v) => a + v, 0), 0);
});
test("Round 3: scene reads strengths through one shared overlay texture; sheet keeps the paper border and the clamped sharpen", () => {
  const scene = read("ripple-tank/vr/rv-scene.js");
  assert.match(scene, /sampleCR\(map, t\)/); assert.match(scene, /tintMap/); assert.match(scene, /filmTex\.colorSpace = THREE\.NoColorSpace/);
  assert.doesNotMatch(scene, /blurRGB|FILM_PAL|tintGold\(px/); assert.match(scene, /SHEET_W = 0\.84, SHEET_D = 0\.6/);
  assert.match(scene, /clamp\(s, lo, hi\)/); assert.match(scene, /opacity = ribbons\.visible \? 0\.36 : 0\.9/);
  assert.equal(C.TEX.film.join(), "200,140,false"); assert.ok(C.textureMB() < C.VRAM_BUDGET_MB, "VRAM " + C.textureMB());
  const p = C.readParams("?overlay=all"); assert.equal(p.view.nodal, true); assert.equal(p.view.anti, true); assert.equal(p.view.math, false);
});
test("Round 3: camera framings (side shows the whole readout, sheet fills with pattern, phone bench has clean margins and no console)", () => {
  const vr = read("ripple-tank/vr/rv-vr.js");
  assert.match(vr, /side: \[\[0\.95, 1\.0, 0\.14\], \[-0\.12, 1\.16, -0\.72\], 58\]/);
  assert.match(vr, /sheet: \[\[-0\.02, 0\.9, -0\.3\], \[-0\.08, 0\.754, -0\.6\], 40\]/);
  assert.match(vr, /bench: \[\[-0\.11, 1\.55, 0\.66\], \[-0\.14, 0\.96, -0\.62\], 88\]/);
  assert.match(vr, /R\.con\.visible = R\.prm\.panel && !\(portrait && name === "bench"\)/);
});
