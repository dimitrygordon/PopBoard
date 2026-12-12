// pv-geom: outcome(st) to diorama descriptors. Covers spec section 9 and the 7 Tesla Science Pre-Check Overrides.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as M from "../public/plate-tectonics/pt-model.js";
import * as G from "../public/plate-tectonics/vr/pv-geom.js";

const S = (left, right, vx, vy, t, hotspot = false) => ({ left, right, vx, vy, t, hotspot });
const PAIRS = [["oceanic", "continental"], ["continental", "oceanic"], ["oceanic", "oceanic"], ["continental", "continental"]];
const inPoly = (x, y, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };

test("override 1: slab dip locked at 30 degrees, from claim 8 (200 km of slab reaches 100 km)", () => {
  assert.equal(G.SLAB_DIP_DEG, 30);
  assert.ok(Math.abs(G.VOLCANO_SLAB_DEPTH_KM - 100) < 1e-9);
  assert.equal(M.T.volcanoSlabKm, 200);
  const d = G.diorama(S("oceanic", "continental", -5, 0, 20));
  const a = G.slabPoint(400, d.slab.xt, d.slab.dir), b = G.slabPoint(800, d.slab.xt, d.slab.dir);
  assert.ok(Math.abs(Math.atan2(a.y - b.y, Math.abs(b.x - a.x)) * 180 / Math.PI - 30) < 1e-6);
  assert.ok(!/45/.test(readFileSync(new URL("../public/plate-tectonics/vr/pv-geom.js", import.meta.url), "utf8").match(/SLAB_DIP_DEG = [^;]+/)[0]));
});

test("override 2: slab, foci, megathrust and arc mirror together with out.subducting, for all crust pairs", () => {
  for (const [l, r] of PAIRS) {
    const st = S(l, r, -6, 0, 40), o = M.outcome(st), d = G.diorama(st);
    if (l === "continental" && r === "continental") { assert.equal(o.feature, "mountains"); assert.equal(d.slab, null); assert.equal(d.megathrust, null); assert.ok(!d.features.some((f) => f.kind === "volcano")); continue; }
    const dir = o.subducting === "left" ? 1 : -1;
    assert.equal(d.slab.subducting, o.subducting); assert.equal(d.slab.dir, dir);
    assert.ok(Math.sign(d.slab.xt) === -dir, "trench sits on the sinking side");
    const v = d.features.find((f) => f.kind === "volcano"); assert.ok(v, "volcano at 40 Myr");
    assert.ok(dir * (v.x - d.slab.xt) > 0, "arc on the overriding plate");
    assert.equal(v.arc, (o.subducting === "left" ? r : l) === "oceanic" ? "island arc" : "volcanic arc");
    for (const p of d.megathrust.pts) assert.ok(dir * (p[0] - d.slab.xt) >= 0);
    for (const f of G.foci(o, 3)) assert.ok(dir * (f.x - d.slab.xt) >= -0.002, "foci on the slab side");
  }
  assert.equal(M.outcome(S("oceanic", "continental", -5, 0, 4)).subducting, "left");
  assert.equal(M.outcome(S("oceanic", "oceanic", -5, 0, 4)).subducting, "right");
});

test("override 3: at least 0.35 m below sea level, 700 km tick fits, depths on the true scale from sea level", () => {
  assert.ok(Math.abs(G.M_PER_KM * 700 - 0.35) < 1e-12);
  assert.ok(G.BLOCK.bottom <= -0.35 - 0.02, "700 km tick fits with room");
  const ticks = G.rulerTicks();
  assert.deepEqual(ticks.map((t) => t.km), [0, 100, 200, 300, 400, 500, 600, 700]);
  for (let i = 1; i < ticks.length; i++) assert.ok(Math.abs((ticks[i].y - ticks[i - 1].y) - (-0.05)) < 1e-12, "linear ruler");
  const o = M.outcome(S("oceanic", "continental", -8, 0, 50));
  for (const f of G.foci(o, 1)) assert.ok(Math.abs(G.y2km(f.y) - f.km) < 1e-9, "depth read straight off y, no crust offset");
  assert.ok(G.SEA_FLOOR_Y >= G.km2y(7) && G.TRENCH_Y >= G.km2y(12), "below sea level the ocean floor and trench are not stretched");
});

test("override 4: plates and the sinking slab are full lithosphere, not crust-thin sheets", () => {
  assert.ok(G.LITHO_KM.oceanic >= 50 && G.LITHO_KM.oceanic <= 100);
  assert.ok(G.LITHO_KM.continental >= 100 && G.LITHO_KM.continental <= 250);
  assert.equal(G.SLAB_KM, G.LITHO_KM.oceanic);
  const d = G.diorama(S("continental", "oceanic", -5, 0, 30));
  for (const b of d.blocks) {
    const ys = b.bands.flatMap((x) => x.poly.map((p) => p[1])), bottom = Math.min(...ys);
    assert.ok(bottom <= G.km2y(50), b.id + " reaches lithosphere depth");
  }
  const sub = d.blocks.find((b) => b.id === "right");
  assert.ok(Math.min(...sub.bands.at(-1).poly.map((p) => p[1])) <= G.km2y(G.LITHO_KM.oceanic) + 1e-9);
  // slab thickness: perpendicular distance from the top line to the underside is 80 km
  const p = G.slabPoint(500, d.slab.xt, d.slab.dir), poly = d.slab.poly, n = [-Math.sin(G.SLAB_DIP) * d.slab.dir, -Math.cos(G.SLAB_DIP)];
  assert.ok(inPoly(p.x + n[0] * 79 * G.M_PER_KM, p.y + n[1] * 79 * G.M_PER_KM, poly));
  assert.ok(!inPoly(p.x + n[0] * 82 * G.M_PER_KM, p.y + n[1] * 82 * G.M_PER_KM, poly));
});

test("override 5: solid asthenosphere and a solid-rock hotspot plume with melt only at its top", () => {
  const src = readFileSync(new URL("../public/plate-tectonics/vr/pv-scene.js", import.meta.url), "utf8");
  const op = Number(src.match(/COLORS\.asthenosphere, transparent: true, opacity: ([0-9.]+)/)[1]);
  assert.ok(op >= 0.85, "mantle reads as solid rock, not 35 percent smoke: " + op);
  assert.match(src, /ASTHENO_LABEL/);
  const d = G.diorama(S("oceanic", "oceanic", 3, 0, 20, true));
  assert.ok(d.plume && d.plume.solid && d.plume.r <= 0.015, "narrow solid column");
  const melts = d.melt.filter((m) => Math.abs(m.x - d.plume.x) < 1e-9);
  assert.ok(melts.length >= 1 && melts.every((m) => m.y >= d.plume.y1), "melt only at the top of the plume");
  assert.ok(d.melt.every((m) => m.r <= 0.01), "melt pockets are small");
  assert.equal(G.COLORS.slab, "#7b8088"); assert.doesNotMatch(src, /COLORS\.slab[^\n]*emissive/);
});

test("override 6: mantle ribbons are open paths at one constant slow speed, never tied to the plate drag", () => {
  for (const st of [S("oceanic", "continental", -5, 0, 40), S("oceanic", "oceanic", 4, 0, 20, true), S("continental", "continental", -5, 0, 40), S("continental", "continental", 3, 0, 10)]) {
    const d = G.diorama(st);
    assert.ok(d.ribbons.length >= 3 && d.ribbons.length <= 6);
    for (const p of d.ribbons) { const a = p[0], b = p.at(-1); assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.1, "open path, not a conveyor loop"); }
  }
  const geo = readFileSync(new URL("../public/plate-tectonics/vr/pv-geom.js", import.meta.url), "utf8"), scene = readFileSync(new URL("../public/plate-tectonics/vr/pv-scene.js", import.meta.url), "utf8");
  const ribbonSrc = geo.slice(geo.indexOf("export function ribbonPaths"), geo.indexOf("export const FOCI_CAP"));
  assert.doesNotMatch(ribbonSrc, /\bvx\b|\bvy\b/);
  const tick = scene.slice(scene.indexOf("function tickRibbons"), scene.indexOf("function setLevel"));
  assert.match(tick, /ribbonPhase \+= dt \* RIBBON_SPEED/); assert.doesNotMatch(tick, /\bvx\b|\bst\./);
  assert.ok(G.RIBBON_SPEED > 0 && G.RIBBON_SPEED <= 0.01);
  assert.equal(G.SLAB_PULL_TEXT, "Heavy sinking plates pull themselves down. This pull is the main force moving plates.");
});

// F1: rising, spreading flow only under ridges and rifts; collisions converge and sink; transforms and still plates have none.
test("Tesla F1: ribbon flow direction matches the boundary", () => {
  const rises = (p) => p[0][1] < p.at(-1)[1];
  for (const st of [S("oceanic", "oceanic", 3, 0, 12), S("continental", "continental", 2, 0, 10)]) {
    const d = G.diorama(st); assert.ok(["ridge", "rift"].includes(d.o.feature));
    for (const p of d.ribbons) { assert.ok(rises(p), "rises under the axis"); assert.ok(Math.abs(p.at(-1)[0]) > Math.abs(p[0][0]), "spreads away from the axis"); }
  }
  const m = G.diorama(S("continental", "continental", -5, 0, 40)); assert.equal(m.o.feature, "mountains");
  for (const p of m.ribbons) { assert.ok(!rises(p), "sinks under the collision"); assert.ok(Math.abs(p.at(-1)[0]) < Math.abs(p[0][0]), "converges"); }
  assert.deepEqual(G.diorama(S("oceanic", "oceanic", 0, 5, 12)).ribbons, [], "transform: no ribbons");
  assert.deepEqual(G.diorama(S("oceanic", "oceanic", 0, 0, 0)).ribbons, [], "still plates: no ribbons");
  for (const [l, r] of [["oceanic", "continental"], ["continental", "oceanic"], ["oceanic", "oceanic"]]) {
    const d = G.diorama(S(l, r, -6, 0, 40)), up = d.ribbons.filter(rises);
    assert.ok(up.length <= 1);
    for (const p of up) { const dx = p.at(-1)[0] - p[0][0]; assert.ok(Math.abs(dx) < 0.03, "upwelling rises and stops short, no leg across toward the slab"); assert.ok(d.slab.dir * (d.slab.xt - p.at(-1)[0]) > 0.2, "stays far from the slab"); }
  }
});

// F2: no chained conveyor loops and no counter-flowing pairs, in every boundary type.
test("Tesla F2: ribbons never chain into a loop and never counter-flow", () => {
  const states = [];
  for (const [l, r] of [["oceanic", "continental"], ["continental", "oceanic"], ["oceanic", "oceanic"], ["continental", "continental"]])
    for (const [vx, vy] of [[-8, 0], [-3, 0], [3, 0], [8, 0], [0, 5], [0, 0]]) for (const t of [5, 20, 60]) for (const h of [false, true]) states.push(S(l, r, vx, vy, t, h));
  for (const st of states) {
    const P = G.diorama(st).ribbons, key = JSON.stringify(st);
    // chained loop: one path's end meets another path's start (or its own start)
    for (const a of P) for (const b of P) { const e = a.at(-1), s0 = b[0]; assert.ok(Math.hypot(e[0] - s0[0], e[1] - s0[1]) > 0.08 || Math.abs(e[2] - s0[2]) > 0.05, "chained loop " + key); }
    // counter-flow: two horizontal-ish segments in the same slice whose x ranges overlap but run opposite ways
    const segs = P.flatMap((p, k) => p.slice(1).map((b, i) => ({ k, a: p[i], b }))).filter((q) => Math.abs(q.b[0] - q.a[0]) > Math.abs(q.b[1] - q.a[1]));
    for (const u of segs) for (const v of segs) {
      if (u.k === v.k || Math.abs(u.a[2] - v.a[2]) > 0.05) continue;
      const lo = Math.max(Math.min(u.a[0], u.b[0]), Math.min(v.a[0], v.b[0])), hi = Math.min(Math.max(u.a[0], u.b[0]), Math.max(v.a[0], v.b[0]));
      if (hi - lo > 0.01) assert.ok(Math.sign(u.b[0] - u.a[0]) === Math.sign(v.b[0] - v.a[0]), "counter-flow " + key);
    }
  }
});

test("Tesla F3, F4, F5: scale plaque, layer labels with a boundary line, ridge caption", () => {
  assert.equal(G.VR_SCALE_TEXT, "Depths are true scale: 1 m is 2,000 km. Heights above sea level are stretched 10 times (crust bands drawn thicker to read clearly).");
  assert.equal(G.LITHO_LABEL, "Lithosphere: crust plus rigid upper mantle");
  assert.equal(G.ASTHENO_LABEL, "Asthenosphere: hot solid rock that flows slowly");
  assert.equal(M.RIDGE_CAPTION, "Hot solid rock rises and partly melts here.");
  const scene = readFileSync(new URL("../public/plate-tectonics/vr/pv-scene.js", import.meta.url), "utf8");
  assert.match(scene, /plaque\(\[VR_SCALE_TEXT\]/); assert.match(scene, /LITHO_LABEL/); assert.match(scene, /ASTHENO_LABEL/); assert.match(scene, /lithoLine/);
  for (const st of [S("oceanic", "continental", -5, 0, 40), S("oceanic", "oceanic", 3, 0, 12), S("continental", "continental", -5, 0, 40)]) for (const b of G.diorama(st).blocks) {
    assert.equal(b.base.length > 2, true);
    const last = b.bands.at(-1); assert.equal(last.color, G.COLORS.lithMantle);
  }
  const hexL = (h) => [1, 3, 5].reduce((s, i) => s + parseInt(h.slice(i, i + 2), 16), 0);
  assert.ok(hexL(G.COLORS.lithMantle) - hexL(G.COLORS.asthenosphere) > 150, "lithospheric mantle and asthenosphere read apart");
});

test("override 7: exact wording, foci inside the cold sinking slab, legend titled Earthquake depth", () => {
  assert.equal(G.FLATTEN_TEXT, "Some sinking plates flatten out near 660 km deep. Others sink deeper.");
  assert.match(G.MEGATHRUST_TEXT, /about 10 to 50 km deep/);
  assert.equal(G.FOCI_TEXT, "Most earthquakes here happen inside the cold sinking plate.");
  assert.equal(G.LEGEND_TITLE, "Earthquake depth");
  for (const f of ["../public/plate-tectonics/vr/pv-scene.js", "../public/plate-tectonics/vr/pv-panel-layout.js"]) assert.match(readFileSync(new URL(f, import.meta.url), "utf8"), /LEGEND_TITLE/);
  for (const [l, r] of PAIRS.slice(0, 3)) {
    const st = S(l, r, -7, 0, 50), o = M.outcome(st), d = G.diorama(st), F = G.foci(o, 2);
    assert.ok(F.length > 100);
    for (const f of F) assert.ok(inPoly(f.x, f.y, d.slab.poly), "focus inside the slab outline at " + f.km.toFixed(1) + " km");
    const mt = F.filter((f) => f.kind === "megathrust");
    assert.ok(mt.length > 10 && mt.every((f) => f.km >= 10 && f.km <= 52));
  }
  const flat = G.diorama(S("oceanic", "continental", -10, 0, 60)); assert.ok(flat.slab.flat); assert.ok(flat.placards.some((p) => p.text === G.FLATTEN_TEXT));
});

test("section 9 (a): every outcome feature maps to its descriptor; volcano flag at 200 km; mountain cap", () => {
  assert.ok(G.diorama(S("oceanic", "oceanic", 3, 0, 10)).features.some((f) => f.kind === "ridge"));
  assert.ok(G.diorama(S("continental", "continental", 2, 0, 10)).features.some((f) => f.kind === "rift"));
  const ice = G.diorama(S("oceanic", "oceanic", 3, 0, 12, true)); assert.ok(ice.features.some((f) => f.kind === "island")); assert.ok(ice.anchors.island.y > 0);
  assert.ok(!G.diorama(S("oceanic", "continental", -5, 0, 3.9)).features.some((f) => f.kind === "volcano"));
  assert.ok(G.diorama(S("oceanic", "continental", -5, 0, 4)).features.some((f) => f.kind === "volcano"));
  const m = G.diorama(S("continental", "continental", -10, 0, 60)).features.find((f) => f.kind === "mountains");
  assert.ok(m.peakKm <= 8.8 && Math.abs(m.peak - m.peakKm * G.RELIEF) < 1e-12);
  assert.ok(G.diorama(S("oceanic", "oceanic", 0, 5, 10)).features.some((f) => f.kind === "fault"));
});

test("section 9 (b, c, d): slab depth rule, no focus below 700 km, deterministic and monotone foci, depth class shares", () => {
  for (const sk of [0, 50, 200, 800, 1320, 3000]) assert.equal(G.slabDepthKm(sk), Math.min(sk * Math.sin(G.SLAB_DIP), 660));
  for (const t of [1, 5, 10, 20, 40, 60]) {
    const o = M.outcome(S("oceanic", "continental", -10, 0, t)), a = G.foci(o, 5), b = G.foci(o, 5);
    assert.deepEqual(a, b); assert.ok(a.every((f) => f.km <= G.MAX_FOCUS_KM && f.km >= 0));
  }
  for (const st of [S("oceanic", "continental", -6, 0, 0), S("oceanic", "oceanic", 4, 0, 0), S("continental", "continental", -5, 0, 0), S("oceanic", "oceanic", 0, 6, 0)]) {
    let prev = new Set();
    for (let t = 0; t <= 60; t += 2.5) { const cur = new Set(G.foci(M.outcome({ ...st, t }), 9).map((f) => f.x.toFixed(6) + "," + f.y.toFixed(6) + "," + f.z.toFixed(6))); for (const k of prev) assert.ok(cur.has(k), "a shown focus stays shown"); prev = cur; }
  }
  const F = G.foci(M.outcome(S("oceanic", "continental", -10, 0, 60)), 1), n = (c) => F.filter((f) => f.cls === c).length;
  assert.ok(n("shallow") > n("intermediate") && n("intermediate") > n("deep") && n("deep") > 10, JSON.stringify([n("shallow"), n("intermediate"), n("deep")]));
  assert.ok(F.length <= G.FOCI_CAP); assert.ok(G.foci(M.outcome(S("oceanic", "continental", -10, 0, 60)), 1, 200).length <= 200);
});

test("section 9 (f): shallow foci per boundary stay in their depth bands", () => {
  const band = (st, lo, hi) => { const F = G.foci(M.outcome(st), 4); assert.ok(F.length > 0); for (const f of F) assert.ok(f.km >= lo && f.km <= hi, st.left + " " + f.km); };
  band(S("oceanic", "oceanic", 0, 5, 20), 2, 15); band(S("continental", "continental", 0, -5, 20), 2, 15);
  band(S("oceanic", "oceanic", 4, 0, 20), 0, 10); band(S("continental", "continental", -5, 0, 40), 0, 40);
  assert.equal(G.foci(M.outcome(S("oceanic", "oceanic", 0, 0, 30)), 1).length, 0);
});

test("section 9 (g): every polygon is closed, finite and not self-intersecting", () => {
  let n = 0;
  for (const [l, r] of PAIRS) for (const [vx, vy] of [[-10, 0], [-3, 0], [-0.5, 0], [2, 0], [8, 0], [0, 6], [1, -7]]) for (const t of [0, 0.5, 3, 15, 40, 60]) for (const h of [false, true]) {
    const d = G.diorama(S(l, r, vx, vy, t, h));
    for (const b of d.blocks) for (const band of b.bands) { assert.ok(G.polyOk(band.poly), band.id + " " + JSON.stringify([l, r, vx, vy, t])); n++; }
    if (d.slab && d.slab.lengthKm > 0) { assert.ok(G.polyOk(d.slab.poly)); n++; }
    for (const b of d.blocks) for (const band of b.bands) for (const p of band.poly) assert.ok(Math.abs(p[0]) <= G.BLOCK.half + 1e-9 && p[1] >= G.BLOCK.bottom);
  }
  assert.ok(n > 2000);
  const [r, g, b] = G.depthColor(0); assert.deepEqual([r, g, b], [0x3f, 0xbf, 0x5f]); assert.deepEqual(G.depthColor(700), [0xb0, 0x12, 0x3a]);
});
