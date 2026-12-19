import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  PRESETS,
  WALL_IMPULSE_NOTE,
  GLANCING_CAVEAT,
  MCV_DISCLAIMER,
  createMomentumVRState,
  applyMomentumPreset,
  toggleWallStops,
  stepMomentum1D,
  evaluateMomentumVR,
  getMomentumPanelButtons,
  barrierPulse,
  glancing,
} from "../public/momentum-collisions/vr/mcv-vr-model.js";
import { createVRPanel, MIN_BUTTON_PX, MIN_FONT_PX } from "../public/shared/vr-kit/panel.js";

const approx = (a, b, tol = 1e-4) => assert.ok(Math.abs(a - b) <= tol, `Expected ${a} ~= ${b} (tol ${tol})`);

test("Momentum VR: All 6 desktop presets match exact conservation & impulse benchmarks", () => {
  const cases = [
    ["elastic", -2 / 3, 4 / 3, 2 / 3, 0, -8 / 3],
    ["inelastic", 0, 1, 2 / 3, -1, -2],
    ["sticky", 2 / 3, 2 / 3, 2 / 3, -4 / 3, -4 / 3],
    ["equal", 0, 2, 1, 0, -2],
    ["headon", -1.5, 1.5, 0, 0, -3],
    ["heavy", 15 / 17, 32 / 17, 16 / 17, 0, -8 / 17],
  ];
  for (const [id, v1p, v2p, vcm, dK, J1] of cases) {
    const s = createMomentumVRState(id);
    const ev = evaluateMomentumVR(s);
    approx(ev.summary.after.v1, v1p, 1e-12);
    approx(ev.summary.after.v2, v2p, 1e-12);
    approx(ev.vCm, vcm, 1e-12);
    approx(ev.summary.keTotAfter - ev.summary.keTotBefore, dK, 1e-12);
    approx(s.m1 * (ev.summary.after.v1 - s.v1), J1, 1e-12);
    approx(s.m1 * (ev.summary.after.v1 - s.v1), -s.m2 * (ev.summary.after.v2 - s.v2), 1e-12);
    approx(ev.summary.pTotBefore, ev.summary.pTotAfter, 1e-12);
  }
  assert.equal(Object.keys(PRESETS).length, 6);
});

test("Momentum VR: Impulse barrier half-sine pulse and 2D glancing 90-deg orthogonality + caveat", () => {
  const p10 = barrierPulse(1, 2, 0.5, 0.01);
  const p40 = barrierPulse(1, 2, 0.5, 0.04);
  approx(p10.J, 3.0, 1e-9);
  approx(p40.J, 3.0, 1e-9);
  approx(p10.Fpk / p40.Fpk, 4.0, 1e-9);

  const g = glancing(1, 1, 2, 0.5, 1.0);
  approx(Math.abs(g.angle1 - g.angle2), 90.0, 1e-6);
  approx(g.p.x, g.p0, 1e-12);
  approx(g.p.y, 0, 1e-12);

  assert.ok(GLANCING_CAVEAT.includes("real billiard balls deviate slightly from 90 deg due to rolling friction and spin"));
});

test("Momentum VR: e_wall = 1.0 default + Sticky Stops (e_wall = 0) toggle with external wall impulse note", () => {
  const s = createMomentumVRState("equal");
  assert.equal(s.eWall, 1.0);

  // Step until Cart 2 hits right wall with e_wall = 1.0
  for (let i = 0; i < 120; i++) stepMomentum1D(s, 0.01);
  assert.ok(s.wallHits > 0);
  assert.ok(Math.abs(s.wallImpulseTotal) > 0);

  // Toggle to Sticky / Absorbing Stops (e_wall = 0)
  applyMomentumPreset(s, "equal");
  toggleWallStops(s);
  assert.equal(s.eWall, 0.0);
  for (let i = 0; i < 400; i++) stepMomentum1D(s, 0.01);
  assert.equal(s.v2, 0);
  assert.ok(s.wallHits > 0);
  assert.ok(WALL_IMPULSE_NOTE.includes("EXTERNAL WALL IMPULSE"));
});

test("Momentum VR: Panel layout sizing, crisp labels, and zero em-dashes", () => {
  const s = createMomentumVRState("elastic");
  const btns = getMomentumPanelButtons(s);
  for (const b of btns) {
    assert.ok(b.label.length <= 11, `Button label too long: "${b.label}"`);
  }
  const panel = createVRPanel({ title: "Momentum Lab", width: 1024, height: 1024, columns: 3, buttons: btns });
  assert.ok(panel.getLayout().titleFontPx >= MIN_FONT_PX);
  for (const item of panel.getLayout().buttons) {
    assert.ok(item.width >= MIN_BUTTON_PX);
    assert.ok(item.height >= MIN_BUTTON_PX);
  }
  assert.ok(MCV_DISCLAIMER.includes("RIGID-BODY IMPULSE MODEL"));

  for (const f of ["public/momentum-collisions/vr/mcv-vr-model.js", "public/momentum-collisions/vr/mcv-vr.js"]) {
    const txt = fs.readFileSync(path.resolve(f), "utf8");
    assert.equal(txt.includes("\u2014"), false, `Em-dash found in ${f}`);
  }
});
