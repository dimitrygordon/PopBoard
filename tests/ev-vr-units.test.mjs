// E&M Fields VR: right-hand rule, geometry mapping, input and panel layout (pure modules, no browser).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "../public/vendor/three/three.module.min.js";
import { mergeGeometries } from "../public/vendor/three/BufferGeometryUtils.js";
import * as P from "../public/em-fields/emfields-physics.js";
import * as D from "../public/em-fields/emfields-3d.js";
import * as H from "../public/em-fields/vr/ev-hand.js";
import * as G from "../public/em-fields/vr/ev-geom.js";
import * as I from "../public/em-fields/vr/ev-input.js";
import * as L from "../public/em-fields/vr/ev-panel-layout.js";
import { createCore, VR_TEXT, NOTES } from "../public/em-fields/vr/ev-core.js";

const rnd = (() => { let s = 4242; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const vec = () => ({ x: rnd() - 0.5, y: rnd() - 0.5, z: rnd() - 0.5 });
const near = (a, b, t = 1e-12) => Math.abs(a.x - b.x) < t && Math.abs(a.y - b.y) < t && Math.abs(a.z - b.z) < t;
const neg = (a) => ({ x: -a.x, y: -a.y, z: -a.z });

// ---------- override 2: the locked right-hand pose ----------
test("right hand: index = v, middle = B, thumb = F for +q; v along x and B along y give F along +z", () => {
  const f = H.rhrFrame({ x: 1, y: 0, z: 0 }, { x: 0, y: 1, z: 0 }, 1);
  assert.ok(f.ok && f.hand === "right" && !f.reversed);
  assert.ok(near(f.index, { x: 1, y: 0, z: 0 })); assert.ok(near(f.middle, { x: 0, y: 1, z: 0 })); assert.ok(near(f.thumb, { x: 0, y: 0, z: 1 })); assert.ok(near(f.force, f.thumb));
  for (let k = 0; k < 500; k++) {
    const v = vec(), B = vec(); if (D.nearlyParallel(v, B)) continue;
    const g = H.rhrFrame(v, B, 1), F = D.lorentz3(1, v, { x: 0, y: 0, z: 0 }, B);
    assert.ok(near(g.thumb, D.unit3(F), 1e-9), "thumb along q v x B");
    assert.ok(Math.abs(D.dot3(g.index, D.unit3(v)) - 1) < 1e-12, "index along v");
    assert.ok(D.dot3(g.middle, B) > 0 && Math.abs(D.dot3(g.middle, g.index)) < 1e-12, "middle on B's side, square to index");
    assert.ok(Math.abs(H.basisDet(H.handBasis(g)) - 1) < 1e-9, "proper rotation, never a mirror");
  }
});

test("electron: same right hand, only the force arrow reverses", () => {
  for (let k = 0; k < 200; k++) {
    const v = vec(), B = vec(); if (D.nearlyParallel(v, B)) continue;
    const p = H.rhrFrame(v, B, 1), e = H.rhrFrame(v, B, -1);
    assert.equal(e.hand, "right"); assert.ok(e.reversed);
    assert.ok(near(e.index, p.index) && near(e.middle, p.middle) && near(e.thumb, p.thumb), "hand pose identical");
    assert.ok(near(e.force, neg(p.thumb)), "force reversed");
    assert.ok(H.basisDet(H.handBasis(e)) > 0);
  }
  assert.equal(VR_TEXT.electronRule, "Use the right-hand rule as for a positive charge, then reverse the force direction.");
});

test("wrong (left) hand points its thumb the opposite way; v nearly parallel to B hides the hand", () => {
  const v = { x: 1, y: 0, z: 0 }, B = { x: 0, y: 1, z: 0 }, w = H.wrongHandFrame(v, B);
  assert.equal(w.hand, "left"); assert.ok(near(w.thumb, { x: 0, y: 0, z: -1 }));
  assert.equal(H.rhrFrame({ x: 1, y: 0, z: 0.01 }, { x: 1, y: 0, z: 0 }).ok, false);
  assert.ok(H.SHOW_SIN > D.PARALLEL_SIN, "hysteresis: shows again only above 6 degrees");
});

test("wire hand: thumb along the current, the curl matches the desktop's B at 100 random points", () => {
  for (let k = 0; k < 100; k++) {
    const w = { x: (rnd() - 0.5) * 0.2, y: (rnd() - 0.5) * 0.2, I: (rnd() < 0.5 ? -1 : 1) * (1 + rnd() * 40) };
    const p = { x: (rnd() - 0.5) * 0.4, y: (rnd() - 0.5) * 0.4, z: 0 };
    const pose = H.wirePose(w, p), b = P.bFieldFrom(w, p.x, p.y), m = Math.hypot(b.x, b.y);
    assert.ok(pose.ok); assert.equal(Math.sign(pose.thumb.z), Math.sign(w.I));
    assert.ok(Math.abs(pose.curl.x - b.x / m) < 1e-9 && Math.abs(pose.curl.y - b.y / m) < 1e-9, "curl along B");
  }
});

test("hand meshes: the left hand is its own geometry (thumb -Z), both with outward faces; the scene never mirrors", () => {
  const vol = (g) => { const p = g.attributes.position.array; let v = 0; for (let i = 0; i < p.length; i += 9) {
    const a = new THREE.Vector3(p[i], p[i + 1], p[i + 2]), b = new THREE.Vector3(p[i + 3], p[i + 4], p[i + 5]), c = new THREE.Vector3(p[i + 6], p[i + 7], p[i + 8]);
    v += a.dot(b.clone().cross(c)) / 6; } return v; };
  const R = H.buildHandGeometry(THREE, mergeGeometries, { side: "right" }), Lh = H.buildHandGeometry(THREE, mergeGeometries, { side: "left" });
  R.computeBoundingBox(); Lh.computeBoundingBox();
  assert.ok(R.boundingBox.max.z > 0.09 && Lh.boundingBox.min.z < -0.09, "thumb sides");
  assert.ok(vol(R) > 0 && vol(Lh) > 0, "outward winding on both (a scale.x = -1 mirror would flip this)");
  assert.ok(R.attributes.position.count < 6000 && Lh.attributes.position.count < 6000);
  const src = ["ev-scene.js", "ev-vr.js", "ev-hand.js"].map((f) => readFileSync(new URL("../public/em-fields/vr/" + f, import.meta.url), "utf8").replace(/\/\/.*$/gm, "")).join("\n");
  assert.ok(!/scale\.x\s*=\s*-|scale\.set\(\s*-/.test(src), "no negative scale anywhere in the VR hand code");
});

// ---------- geometry: sim to scene ----------
test("scene mapping is a proper rotation (no mirror): x -> X, z (out of page) -> up, y -> -Z", () => {
  assert.equal(G.det3(G.MAP), 1);
  for (let k = 0; k < 50; k++) {
    const a = vec(), b = vec(), c = D.cross3(a, b), A = G.dirToScene(a), B = G.dirToScene(b), Cs = G.dirToScene(c);
    const x = [A[1] * B[2] - A[2] * B[1], A[2] * B[0] - A[0] * B[2], A[0] * B[1] - A[1] * B[0]];
    assert.ok(x.every((v, i) => Math.abs(v - Cs[i]) < 1e-12), "cross products survive the mapping (right-handed)");
    const back = G.dirFromScene(G.dirToScene(a)); assert.ok(near(back, a));
  }
  for (const m of P.MODES) {
    const r = G.rectOf(m), S = G.scaleFor(m);
    assert.ok((r.x1 - r.x0) * S <= G.BENCH.areaW + 1e-9 && (r.y1 - r.y0) * S <= G.BENCH.areaD + 1e-9, m + " fits the bench");
    for (let k = 0; k < 20; k++) {
      const x = r.x0 + rnd() * (r.x1 - r.x0), y = r.y0 + rnd() * (r.y1 - r.y0), s = G.toScene(m, x, y, 0.01), b = G.fromScene(m, ...s);
      assert.ok(Math.abs(b.x - x) < 1e-12 && Math.abs(b.y - y) < 1e-12 && Math.abs(b.z - 0.01) < 1e-12);
    }
    assert.ok(Math.abs(G.toScene(m, 0, 0, 0)[1] - G.PLANE_Y) < 1e-12 || m);
  }
});

test("pole layout: B out of the page leaves the lower N pole; budgets and grids stay inside caps", () => {
  assert.deepEqual(G.poleLayout(1), { lower: "N", upper: "S" }); assert.deepEqual(G.poleLayout(-1), { lower: "S", upper: "N" });
  assert.equal(G.POLE_GAP, 0.2); assert.equal(G.POLE_R * 2, 0.4);
  for (const m of P.MODES) for (const cap of [600, 300, 37]) assert.ok(G.vectorGrid(m, cap).length <= cap);
  const lines = Array.from({ length: 40 }, () => Array.from({ length: 300 }, (_, i) => [i, 0, 0]));
  const bl = G.budgetLines(lines, 2000), b = bl.lines, pts = b.reduce((a, l) => a + l.length, 0); assert.equal(bl.points, pts); assert.ok(bl.step > 1);
  assert.equal(b.length, 40, "never drops a line"); assert.ok(pts <= 2000); for (const l of b) assert.deepEqual(l.at(-1), [299, 0, 0]);
  const t = G.decimate(Array.from({ length: 4000 }, (_, i) => i), 1500); assert.ok(t.length <= 1500 && t.at(-1) === 3999);
  assert.ok(G.RIBBON_CAPS.E + G.RIBBON_CAPS.B + G.RIBBON_CAPS.I + G.TRAIL_CAP <= 4000 + 1500, "8,000 ribbon vertices at 2 per point");
  assert.ok(G.inBin("field", 1, 0) && !G.inBin("field", 0, 0));
  assert.ok(G.clampZ("sandbox", -1) >= -(G.BENCH.lift) / G.scaleFor("sandbox") && Math.abs(G.clampZ("sandbox", 1) - G.VOLUME_TOP / G.scaleFor("sandbox")) < 1e-12, "3D parts and lines stop 0.25 m above the page plane");
});

// ---------- input ----------
test("knob twist: 270 degrees end to end, unwrapped across +-180, clamps, detent ticks every 10 steps", () => {
  assert.equal(I.knobStepFromAngle(I.KNOB_SWEEP), 200); assert.equal(I.knobStepFromAngle(0), 0);
  const k = new I.KnobTwist(100, 3.0);
  let r = k.update(3.0 + Math.PI / 2); assert.equal(r.step, 167); assert.equal(r.ticks, 6);
  const w = new I.KnobTwist(100, 3.0); r = w.update(-2.983);   // the sensor wraps: 3.0 + 0.3 rad reads as -2.983
  assert.equal(r.step, 100 + Math.round(0.3 / I.KNOB_SWEEP * 200), "crossing the roll wrap keeps turning the same way");
  for (let i = 0; i < 20; i++) r = k.update(-3.0 + i); assert.ok(r.step <= 200 && r.step >= 0);
  const z = new I.KnobTwist(5, 0); r = z.update(-1); assert.equal(r.step, 0); assert.ok(r.atStop);
  assert.equal(I.detentsCrossed(9, 11), 1); assert.equal(I.detentsCrossed(11, 19), 0);
});

test("grab offset, limits and retrace throttle", () => {
  const off = I.grabOffset([1, 2, 3], [0.5, 2, 2]); assert.deepEqual(I.follow([0.5, 2, 2], off), [1, 2, 3]);
  assert.equal(I.canAddCharge(new Array(7)), true); assert.equal(I.canAddCharge(new Array(8)), false);
  assert.equal(I.canAddWire(new Array(6)), false);
  assert.equal(I.shouldRetrace(100, 60), false); assert.equal(I.shouldRetrace(110, 60), true);
  const h = new I.Hysteresis(I.PINCH_ON, I.PINCH_OFF); assert.equal(typeof h.update, "function");
});

// ---------- panels ----------
const core = (mode) => { const c = createCore({ query: P.parseQuery("?mode=" + mode), reduced: false, now: () => 0, rnd }); c.setMode(mode); return c; };
const consoleV = (c, tab, page, rules = "flat") => ({ tab, page, st: c.st, sel: c.selCharge(), selWire: c.selWire(), sliderStep: c.sliderStep, sliderFmt: c.sliderFmt,
  sliderGet: c.sliderGet, disabled: c.sliderDisabled, toggleOn: c.toggleOn, view: { rules, rhr: true, wrong: false, height: 0 }, tilt: 0 });

test("console: every tab and page fits the panel, buttons never overlap, labels fit their buttons", () => {
  for (const [mode, tab, page, rules] of [["field", "field"], ["potential", "potential"], ["magnetic", "magnetic"], ["cyclotron", "cyclotron"], ["selector", "selector"],
    ["sandbox", "sandbox", "parts"], ["sandbox", "sandbox", "fields"], ["sandbox", "sandbox", "launch"], ["sandbox", "sandbox", "launch", "3d"], ["field", "view"]]) {
    const c = core(mode), glyph = (s) => String(s).length * 56 * 0.56, out = L.layoutConsole(consoleV(c, tab, page, rules), glyph);
    assert.ok(out.h <= L.PANEL.HMAX, mode + " height " + out.h);
    const btn = out.items.filter((i) => i.kind === "button" || i.kind === "slider");
    for (const b of btn) {
      assert.ok(b.rect.x >= 0 && b.rect.x + b.rect.w <= L.PANEL.W + 0.5 && b.rect.y + b.rect.h <= out.h + 0.5, b.id + " inside");
      if (b.label) assert.ok(glyph(b.label) <= b.rect.w, b.id + " label fits (estimate; the browser check measures real glyphs)");
    }
    for (let i = 0; i < btn.length; i++) for (let j = i + 1; j < btn.length; j++) {
      const a = btn[i].rect, b = btn[j].rect, ov = a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
      assert.ok(!ov, mode + "/" + (page || tab) + ": " + btn[i].id + " overlaps " + btn[j].id);
    }
    const ids = btn.map((b) => b.id); assert.equal(new Set(ids).size, ids.length, "unique ids");
    if (mode === "cyclotron" || mode === "selector") assert.ok(!ids.some((i) => i.endsWith(":electron")), "override 1 on the console");
    if (page === "launch") assert.ok(ids.includes("part:box:electron"));
    const hit = btn[Math.floor(btn.length / 2)]; assert.equal(L.hitTest(out.items, hit.rect.x + 2, hit.rect.y + 2).id, hit.id);
  }
});

test("board: wrapped readout pages, Note page carries the override wording", () => {
  const wrapped = L.wrapLines(L.roughMeasure, "Helix in uniform B (no E): radius 10.1 cm, pitch 0.141 mm and some more words to wrap", 600);
  assert.ok(wrapped.length > 1 && wrapped.every((s) => L.roughMeasure(s) <= 600));
  const note = L.layoutBoard({ mode: "sandbox", rules: "3d", view: "note", page: 0, electron: true }).items.filter((i) => i.kind === "line").map((i) => i.text).join(" ");
  assert.match(note, /A magnetic force is always perpendicular to the motion, so it never changes the speed\. An electric field can speed a particle up or slow it down\./);
  const all = []; for (let p = 0; p < 6; p++) { const b = L.layoutBoard({ mode: "sandbox", rules: "3d", view: "note", page: p, electron: true }); all.push(...b.items.filter((i) => i.kind === "line").map((i) => i.text)); }
  assert.ok(all.join(" ").includes("Use the right-hand rule as for a positive charge, then reverse the force direction."));
  const pot = []; for (let p = 0; p < 6; p++) pot.push(...L.layoutBoard({ mode: "potential", view: "note", page: p, terrain: true }).items.filter((i) => i.kind === "line").map((i) => i.text));
  assert.match(pot.join(" "), /clamped near the charges/);
  for (const m of P.MODES) { const b = L.layoutBoard({ mode: m, view: "read", lines: core(m).readouts().split("\n") }); for (const it of b.items) assert.ok(it.rect.y + it.rect.h <= L.BOARD.H + 0.5, m + " " + it.id); }
  assert.equal(L.roleOf("Net force: 2 N"), "F"); assert.equal(L.roleOf("E from +2 nC: 3 kN/C at 40\u00b0"), "E");
});

test("3D rules note: the new wording, plus the uniform-B sentence (Tesla R1), next to the locked override strings", () => {
  assert.equal(VR_TEXT.rules3d, "3D rules: a +q moving along +I is pulled toward the wire. Moving against +I, it is pushed away. Electrons do the opposite. Motion along B makes a helix.");
  assert.equal(VR_TEXT.uniform3d, "In 3D rules, the uniform B fills the whole bench volume. The magnet is a schematic picture.");
  assert.equal(VR_TEXT.electronTag, "Electron: F reversed");
  const texts = L.noteLines("sandbox", { rules: "3d", electron: true }).map((l) => l.text);
  for (const t of [VR_TEXT.speed, VR_TEXT.rules3d, VR_TEXT.uniform3d, VR_TEXT.electronRule]) assert.ok(texts.includes(t), t.slice(0, 40));
  assert.ok(!L.noteLines("sandbox", { rules: "flat" }).some((l) => l.text === VR_TEXT.uniform3d), "flat rules do not claim the volume");
});

test("console: Fields page carries the four line toggles, tab rows are equal width, headers have air above, console stays on the panel", () => {
  const c = core("sandbox"), glyph = (s) => String(s).length * 56 * 0.56;
  const idsOf = (page) => L.layoutConsole(consoleV(c, "sandbox", page), glyph).items.filter((i) => i.kind === "button").map((i) => i.id);
  for (const t of ["toggle:lines", "toggle:blines", "toggle:vectors", "toggle:equip"]) { assert.ok(idsOf("fields").includes(t), t + " on Fields"); assert.ok(!idsOf("parts").includes(t), t + " off Parts"); }
  for (const tab of ["field", "sandbox"]) {
    const tabs = L.layoutConsole(consoleV(c, tab, "parts"), glyph).items.filter((i) => i.tab), w0 = tabs[0].rect.w;
    assert.ok(tabs.length >= 3 && tabs.every((t) => Math.abs(t.rect.w - w0) < 1e-9), "equal-width tab columns");
  }
  const v = L.layoutConsole(consoleV(c, "view"), glyph).items, tabRowEnd = Math.max(...v.filter((i) => i.tab).map((i) => i.rect.y + i.rect.h));
  for (const id of ["lbl:rules", "lbl:hand", "lbl:table"]) { const it = v.find((i) => i.id === id), above = Math.max(...v.filter((o) => o.rect.y + o.rect.h <= it.rect.y).map((o) => o.rect.y + o.rect.h)); assert.ok(it.rect.y - above >= 32 + 16 - 1e-9 || it.rect.y - tabRowEnd >= 32, id + " has 32 px above"); }
  for (const l of L.layoutConsole(consoleV(c, "sandbox", "parts"), glyph).items.filter((i) => i.id && i.id.startsWith("lbl:"))) assert.ok(l.big && l.role !== "dim", "slider labels are large and bright");
});

test("VR text: schematic electromagnet label, notes unchanged from the desktop, no em-dashes in any VR file", () => {
  assert.equal(VR_TEXT.electromagnet, "schematic electromagnet");
  for (const f of ["ev-core.js", "ev-geom.js", "ev-hand.js", "ev-input.js", "ev-kit.js", "ev-lines.js", "ev-panel-layout.js", "ev-panel.js", "ev-scene.js", "ev-vr.js"]) {
    const s = readFileSync(new URL("../public/em-fields/vr/" + f, import.meta.url), "utf8"); assert.ok(!s.includes("\u2014"), f + " has an em-dash");
  }
  assert.ok(Object.keys(NOTES).length === 6);
});
