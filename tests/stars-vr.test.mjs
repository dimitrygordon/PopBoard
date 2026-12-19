import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as phys from "../public/stars/stars-physics.js";
import * as vr from "../public/stars/vr/stars-vr-model.js";

test("Stars VR: display size clamping 0.12 to 0.42 m on main sequence and up to 0.55 m for giants", () => {
  const sun = vr.displayRadiusMeters(1.0, "main-sequence");
  assert.equal(sun.radiusM, 0.30);
  assert.equal(sun.clamped, false);

  const tiny = vr.displayRadiusMeters(0.15, "main-sequence");
  assert.equal(tiny.radiusM, 0.12);
  assert.equal(tiny.clamped, true);
  assert.equal(tiny.label, "Size clamped for display");

  const huge = vr.displayRadiusMeters(15, "main-sequence");
  assert.equal(huge.radiusM, 0.42);
  assert.equal(huge.clamped, true);
  assert.equal(huge.label, "Size clamped for display");

  const giant = vr.displayRadiusMeters(100, "red-giant");
  assert.ok(giant.radiusM <= 0.55 && giant.radiusM > 0.30);
  assert.equal(giant.clamped, true);
  assert.equal(giant.label, "Giant sizes compressed");
});

test("Stars VR: Tesla-verified cutaway shell boundaries for red dwarf, Sun-like, and massive stars", () => {
  // M < 0.35: fully convective with distinct 0..0.25 R fusion core
  const red = vr.cutawayShells(0.2);
  assert.equal(red.kind, "fully-convective");
  assert.equal(red.shells.length, 2);
  assert.equal(red.shells[0].outer, 0.25);
  assert.equal(red.shells[1].outer, 1.0);

  // 0.35 <= M <= 1.3: Sun-like 0..0.25 core, 0.25..0.71 radiative, 0.71..1.00 convective
  const sun = vr.cutawayShells(1.0);
  assert.equal(sun.kind, "radiative-core");
  assert.equal(sun.shells.length, 3);
  assert.equal(sun.shells[0].outer, 0.25);
  assert.equal(sun.shells[1].outer, 0.71);
  assert.equal(sun.shells[2].outer, 1.0);

  // M > 1.3: massive convective fusion core 0..0.25..0.30 R, radiative envelope to 1.00 R
  const massive = vr.cutawayShells(10.0);
  assert.equal(massive.kind, "convective-core");
  assert.equal(massive.shells.length, 2);
  assert.ok(massive.shells[0].outer >= 0.25 && massive.shells[0].outer <= 0.30);
  assert.equal(massive.shells[1].outer, 1.0);
});

test("Stars VR: hydrostatic equilibrium, HR coordinates, and remnant thresholds match stars-physics.js", () => {
  const m = vr.createStarsVRState();
  m.setMass(1.0);
  const snap = m.getSnapshot();
  assert.deepEqual(snap.mainSequence, phys.mainSequence(1.0, phys.Z_SUN, phys.Y_SUN));
  assert.equal(snap.forces.gravity, snap.forces.pressure);

  // Squeeze the star: pressure beats gravity when compressed
  m.triggerSqueeze();
  const squeezed = m.getSnapshot();
  assert.ok(squeezed.xPerturb < 0);
  assert.ok(squeezed.forces.pressure > squeezed.forces.gravity);

  // HR plot: hotter stars are to the LEFT (smaller x) and more luminous stars are HIGHER (larger y)
  const hrSun = vr.hrPlotCoords(1, 5772);
  const hrHot = vr.hrPlotCoords(1000, 25000);
  const hrCool = vr.hrPlotCoords(0.01, 3200);
  assert.ok(hrHot.x < hrSun.x && hrSun.x < hrCool.x);
  assert.ok(hrHot.y > hrSun.y && hrSun.y > hrCool.y);

  // Remnant thresholds: 0.5, 8, 20, 40 M_sun
  assert.equal(vr.fate(0.3).remnant, "white-dwarf");
  assert.equal(vr.fate(1.0).remnant, "white-dwarf");
  assert.ok(vr.whiteDwarfMass(1.0) < vr.CHANDRASEKHAR);
  assert.equal(vr.fate(12).remnant, "neutron-star");
  assert.equal(vr.fate(25).remnant, "black-hole");
  assert.equal(vr.fate(45, 0.001).direct, true);
});

test("Stars VR: zero em dashes and vendored Three.js only", () => {
  const files = [
    "public/stars/vr/stars-vr-model.js",
    "public/stars/vr/stars-vr.js",
    "public/study-stars.html",
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert.equal(src.includes("\u2014"), false, "Em dash found in " + rel);
    assert.equal(/https?:\/\/cdn|unpkg\.com|esm\.sh/.test(src), false, "External CDN in " + rel);
  }
});
