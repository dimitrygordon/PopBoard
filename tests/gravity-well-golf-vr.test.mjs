import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as phys from "../public/gravity-well-golf/gwg-physics.js";
import * as vr from "../public/gravity-well-golf/vr/gwg-vr-model.js";

test("GWG VR: verbatim CAVEAT and 2D embedding-diagram caveat match Tesla review", () => {
  assert.equal(vr.CAVEAT, phys.CAVEAT);
  assert.equal(
    vr.CAVEAT,
    "This stretchy sheet is a model, not the real thing. In the model, the ball rolls into the dents because Earth's gravity pulls it down. Real gravity has no 'down' to roll toward: mass curves space and time themselves, and objects follow those curves."
  );
  assert.equal(
    vr.EMBEDDING_CAVEAT,
    "The sheet bends a flat 2D space into a third dimension so we can see it. Real spacetime curves in four dimensions, and the ball's motion here is computed from Newton's 1/r^2 pull, not from general relativity."
  );
  assert.equal(vr.MODEL_LABEL, phys.MODEL_LABEL);
  assert.equal(vr.CUP_LABEL, phys.CUP_LABEL);
});

test("GWG VR: 0.022 m visual ball enlargement keeps collision physics unchanged", () => {
  assert.equal(vr.BALL_VISUAL_RADIUS_M, 0.022);
  assert.ok(vr.BALL_VISUAL_RADIUS_M > vr.BALL_PHYSICAL_RADIUS_M);
  assert.equal(vr.BALL_COLLISION_RADIUS_UNITS, phys.BALL_R);
  assert.equal(vr.BALL_COLLISION_RADIUS_UNITS, 0.25);
  assert.equal(vr.massRadius("moon"), phys.massRadius("moon"));
  assert.equal(vr.FIELD_WIDTH_M, 1.0);
  assert.equal(vr.FIELD_HEIGHT_M, 0.625);
  assert.equal(vr.MAX_WELL_DEPTH_M, 0.1375);
});

test("GWG VR: identical putts produce identical trajectories as gwg-physics.js", () => {
  const m = vr.createGwgVRState({ holeIndex: 1 }); // Hole 2: Around the moon
  const pullX = -1.2;
  const pullY = -0.35;
  const v = phys.puttVelocity(pullX, pullY);
  const direct = { x: m.state.ball.x, y: m.state.ball.y, vx: v.vx, vy: v.vy };
  const hole = m.getActiveHole();

  assert.equal(m.puttFromPull(pullX, pullY), true);
  assert.equal(m.state.strokes, 1);
  // Double putt during motion is blocked
  assert.equal(m.puttFromPull(pullX, pullY), false);

  const dt = phys.P.dt * 4;
  for (let i = 0; i < 4; i++) {
    phys.step(direct, hole, { masses: m.state.masses, friction: true, dt: phys.P.dt });
  }
  m.advancePhysics(dt);

  assert.ok(Math.abs(m.state.ball.x - direct.x) < 1e-9);
  assert.ok(Math.abs(m.state.ball.y - direct.y) < 1e-9);
});

test("GWG VR: placement obeys canPlace and viewpoints/height toggle cleanly", () => {
  const m = vr.createGwgVRState({ mode: "sandbox" });
  const bad = m.placeMass("planet", -6, 0); // on tee
  assert.equal(bad.ok, false);
  const good = m.placeMass("planet", 0, 1.5);
  assert.equal(good.ok, true);
  assert.equal(m.state.masses.length, 1);

  assert.equal(m.getDioramaCenterY(), 0.95);
  assert.equal(m.toggleHeight(), 1.25);
  assert.equal(m.cycleViewpoint().id, "low-side");
  assert.equal(vr.GWG_VIEWPOINTS[1].tableTiltDeg, 60);
});

test("GWG VR: zero em dashes and vendored Three.js only", () => {
  const files = [
    "public/gravity-well-golf/vr/gwg-vr-model.js",
    "public/gravity-well-golf/vr/gwg-vr.js",
    "public/study-gravity-well-golf.html",
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert.equal(src.includes("\u2014"), false, "Em dash found in " + rel);
    assert.equal(/https?:\/\/cdn|unpkg\.com|esm\.sh/.test(src), false, "External CDN in " + rel);
  }
});
