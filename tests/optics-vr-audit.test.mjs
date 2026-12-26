import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as B from "../public/optics/vr/op-vr-bench.js";
import * as L from "../public/optics/vr/op-vr-panel-layout.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const DASH = new RegExp("[\\u2013\\u2014]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");

test("owned optics files have zero banned dashes", () => {
  const files = [
    "study-optics.html",
    "optics/optics-physics.js",
    "optics/optics-render.js",
    "optics/optics-theme.css",
    "optics/optics-ui.js",
    ...readdirSync(new URL("optics/vr/", pub)).map((n) => "optics/vr/" + n)
  ];
  for (const f of files) assert.doesNotMatch(read(f), DASH, f);
});

test("mode buttons use two columns and full labels", () => {
  const con = L.opticsConsoleLayout(B.defaultOpticsState());
  const modes = con.items.filter((it) => String(it.id).startsWith("mode:"));
  assert.equal(modes.length, 6);
  assert.ok(modes.every((it) => it.rect.h >= 112 && it.rect.w >= 180));
  assert.ok(modes.some((it) => it.label === "Convex Lens"));
  assert.ok(modes.some((it) => it.label === "Curved Mirror"));
  assert.ok(modes.some((it) => it.label === "Refraction"));
  assert.ok(modes.some((it) => it.label === "Prism"));
  const xs = new Set(modes.map((it) => it.rect.x));
  assert.equal(xs.size, 2);
});

test("disclaimer is the short 56 px banner and layouts fit", () => {
  assert.ok(L.DISCLAIMER_PX >= 56);
  const state = B.defaultOpticsState();
  const board = L.opticsBoardLayout(state);
  const note = board.items.find((it) => it.id === "disclaimer");
  assert.equal(note.label, "Paraxial Thin-Element Model");
  assert.ok(note.fontPx >= 56);
  for (const mode of ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"]) {
    const con = L.opticsConsoleLayout({ ...state, mode, kind: mode === "mirrors" ? "concave" : "converging" });
    assert.equal(L.undersizedHits(con).length, 0, mode);
    assert.equal(L.overlappingHits(con).length, 0, mode);
    const maxY = Math.max(...con.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(maxY <= L.CON_H, mode + " overflow " + maxY);
  }
});

test("bench and right panel match the audit placement", () => {
  assert.deepEqual([...L.BENCH_POS], [0, 0.8, -1.05]);
  assert.equal(L.BENCH_LEN, 0.76);
  const right = L.panelPose(42);
  assert.ok(Math.abs(Math.hypot(right.x, right.z) - 1.28) < 1e-9);
  assert.match(read("optics/vr/op-vr-scene.js"), /BoxGeometry\(0\.76, 0\.04, 0\.28\)/);
  assert.match(read("optics/vr/op-vr.js"), /panelPose\(42\)/);
  assert.match(read("optics/vr/op-vr.js"), /new VRInput\(THREE, renderer, rig/);
});

test("slider painter keeps the label above the track", () => {
  const src = read("optics/vr/op-vr-panels.js");
  assert.match(src, /r\.y \+ 32/);
  assert.match(src, /r\.y \+ 72/);
});
