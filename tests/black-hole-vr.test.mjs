import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as phys from "../public/black-hole/bh-physics.js";
import * as vr from "../public/black-hole/vr/bh-vr-model.js";

test("BH VR: Schwarzschild constants r_s = 2M, r_ph = 1.5 r_s, b_crit = 2.60 r_s, r_ISCO = 3 r_s", () => {
  const rs = vr.horizonRadius(0);
  const rph = vr.photonOrbitRadius(0, 1);
  const isco = vr.iscoRadius(0, 1);
  const bCrit = vr.B_CRIT;

  assert.equal(rs, 2);
  assert.ok(Math.abs(rph - 1.5 * rs) < 1e-9);
  assert.ok(Math.abs(rph - 3) < 1e-9);
  assert.ok(Math.abs(isco - 3 * rs) < 1e-9);
  assert.ok(Math.abs(isco - 6) < 1e-9);
  assert.ok(Math.abs(bCrit - 3 * Math.sqrt(3)) < 1e-6);
  assert.ok(Math.abs(bCrit / rs - 2.598076) < 1e-4);
  assert.ok(Math.abs(vr.diskEfficiency(0) - (1 - Math.sqrt(8 / 9))) < 1e-4);
});

test("BH VR: Kerr outer horizon r+ = 1 + sqrt(1 - a*^2) and equatorial ergosphere 2M", () => {
  for (const a of [0, 0.5, 0.9, 0.998]) {
    const expected = 1 + Math.sqrt(1 - a * a);
    assert.ok(Math.abs(vr.horizonRadius(a) - expected) < 1e-9);
    assert.equal(vr.ergosphereEquator(), 2);
  }
  assert.ok(vr.iscoRadius(0.998, 1) < 2);
  assert.ok(vr.iscoRadius(0.998, -1) > 8);
});

test("BH VR: visual probe clamp at 40 M preserves true numeric distance", () => {
  assert.equal(vr.PROBE_VISUAL_MAX_M, 40);
  assert.equal(vr.clampProbeVisualM(12), 12);
  assert.equal(vr.isProbeVisuallyClamped(12), false);
  assert.equal(vr.clampProbeVisualM(150), 40);
  assert.equal(vr.isProbeVisuallyClamped(150), true);
  assert.ok(Math.abs(vr.geometricToMeters(40) - 0.88) < 1e-9);

  const m = vr.createBhVRState();
  m.setProbeDistance(120);
  const snap = m.getSnapshot();
  assert.equal(snap.r, 120);
  assert.equal(snap.probeVisualM, 40);
  assert.equal(snap.probeClamped, true);
});

test("BH VR: hovering clock wording and ergosphere boundary (r > 2M)", () => {
  assert.equal(
    vr.HOVER_CLOCK_LABEL,
    "Gravitational time dilation: a clock hovering at r runs slow by sqrt(1 - r_s / r) compared with a far-away clock."
  );
  // Outside 2M: hovering allowed, rate equals sqrt(1 - 2/r)
  const out = vr.hoverClockSummary(8, 0.9);
  assert.equal(out.canHover, true);
  assert.ok(Math.abs(out.rate - Math.sqrt(1 - 2 / 8)) < 1e-9);
  assert.equal(out.label, vr.HOVER_CLOCK_LABEL);

  // Inside 2M ergosphere (outside r+ for a=0.9 where r+ ~ 1.436): cannot hover stationary
  const ergo = vr.hoverClockSummary(1.8, 0.9);
  assert.equal(ergo.canHover, false);
  assert.equal(ergo.status, "Inside ergosphere");

  // Inside horizon
  const inside = vr.hoverClockSummary(1.2, 0.9);
  assert.equal(inside.canHover, false);
  assert.equal(inside.status, "Inside horizon");
});

test("BH VR: readouts match bh-physics.js and orbit badges are colorblind-safe", () => {
  const m = vr.createBhVRState();
  m.setMassPreset(0);
  m.setSpin(0);
  m.setProbeDistance(12);
  const snap = m.getSnapshot();
  const ref = phys.readouts({ massSun: 10, a: 0, r: 12 });
  assert.deepEqual(snap.readouts, ref);
  assert.equal(snap.orbitBadge.label, "Stable");

  m.setProbeDistance(5);
  assert.equal(m.getSnapshot().orbitBadge.label, "Unstable");

  m.setProbeDistance(1.5);
  assert.equal(m.getSnapshot().orbitBadge.label, "Inside horizon");
});

test("BH VR: zero em dashes and vendored Three.js only", () => {
  const files = [
    "public/black-hole/vr/bh-vr-model.js",
    "public/black-hole/vr/bh-vr.js",
    "public/study-black-hole.html",
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert.equal(src.includes("\u2014"), false, "Em dash found in " + rel);
    assert.equal(/https?:\/\/cdn|unpkg\.com|esm\.sh/.test(src), false, "External CDN in " + rel);
  }
});

test("Black Hole VR audit: Exit VR button, Reset control, Study Hub link, zero em dashes", () => {
  const vrSrc = fs.readFileSync(path.resolve("public/black-hole/vr/bh-vr.js"), "utf8");
  assert.match(vrSrc, /id: "exit_vr"/);
  const htmlSrc = fs.readFileSync(path.resolve("public/study-black-hole.html"), "utf8");
  assert.match(htmlSrc, /id="resetBtn"/);
  assert.ok(htmlSrc.includes('<a id="studyBackBtn" href="/study"'));
  assert.ok(!htmlSrc.includes("\u2014") && !htmlSrc.includes("\u2013"));
});
