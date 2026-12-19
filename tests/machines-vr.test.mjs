import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  G,
  MV_VIEWPOINTS,
  MV_DISCLAIMER,
  SELF_LOCKING_BADGE,
  createMachinesVRState,
  applyLeverPreset,
  analyzePulleyCascade,
  isSelfLocking,
  evaluateMachinesVR,
  getMachinesPanelButtons,
} from "../public/machines/vr/mv-vr-model.js";
import { createVRPanel, MIN_BUTTON_PX, MIN_FONT_PX } from "../public/shared/vr-kit/panel.js";

const approx = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `Expected ${a} ~= ${b} (tol ${tol})`);

test("Simple Machines VR: Lever Class 1/2/3 presets match spec benchmarks", () => {
  const s = createMachinesVRState();
  applyLeverPreset(s, "seesaw");
  s.frictionOn = false;
  let r = evaluateMachinesVR(s);
  approx(r.ima, 2.0);
  approx(r.fOut, 98.0665, 1e-4);
  approx(r.fIdeal, 49.03325, 1e-4);
  approx(Math.abs(r.wIn - r.wOut), 0, 1e-9);

  s.frictionOn = true;
  r = evaluateMachinesVR(s);
  approx(r.ama, 1.9, 1e-4);
  approx(r.eta, 95.0, 1e-4);
  approx(r.fIn, 51.613947, 1e-4);

  applyLeverPreset(s, "wheelbarrow");
  s.frictionOn = false;
  r = evaluateMachinesVR(s);
  approx(r.ima, 3.0);
  approx(r.fOut, 196.133, 1e-4);
  approx(r.fIn, 65.377667, 1e-4);

  applyLeverPreset(s, "tweezers");
  r = evaluateMachinesVR(s);
  approx(r.ima, 0.5);
  approx(r.fIn, 2 * r.fOut, 1e-6);
});

test("Simple Machines VR: Pulley massless f=0.05 cascade matches spec benchmark", () => {
  const r = analyzePulleyCascade(4, 40, 0.5, 0.05, true, G);
  approx(r.ima, 4.0);
  approx(r.fOut, 392.266, 1e-4);
  approx(r.fIdeal, 98.0665, 1e-4);
  approx(r.fIn, 110.623654, 1e-3);
  approx(r.ama, 3.54595, 1e-4);
  approx(r.eta, 88.64876, 1e-3);
});

test("Simple Machines VR: Inclined Plane, Wheel & Axle, Wedge, Screw, and Compound Build", () => {
  const s = createMachinesVRState();
  s.mode = "plane";
  s.planeLength = 4.0;
  s.planeHeight = 1.0;
  s.loadMass = 20;
  s.planeMu = 0.15;
  s.frictionOn = true;
  let r = evaluateMachinesVR(s);
  approx(r.ima, 4.0);
  approx(r.fOut, 196.133, 1e-4);
  approx(r.fIdeal, 49.03325, 1e-4);
  approx(r.fIn, 77.518994, 1e-3);
  approx(r.ama, 2.53013, 1e-4);
  approx(r.eta, 63.2532, 1e-3);
  approx(r.ama / r.ima, r.wOut / r.wIn, 1e-12);

  s.mode = "wheel-axle";
  s.wheelRadius = 0.30;
  s.axleRadius = 0.06;
  s.frictionOn = false;
  r = evaluateMachinesVR(s);
  approx(r.ima, 5.0);
  approx(Math.abs(r.wIn - r.wOut), 0, 1e-9);

  s.mode = "wedge";
  s.wedgeLength = 0.20;
  s.wedgeThickness = 0.04;
  s.frictionOn = false;
  r = evaluateMachinesVR(s);
  approx(r.ima, 5.0);
  approx(Math.abs(r.wIn - r.wOut), 0, 1e-9);

  s.mode = "screw";
  s.screwRadius = 0.15;
  s.screwPitch = 0.005;
  s.frictionOn = false;
  r = evaluateMachinesVR(s);
  approx(r.ima, (2 * Math.PI * 0.15) / 0.005, 1e-4);
  approx(Math.abs(r.wIn - r.wOut), 0, 1e-9);

  s.mode = "build";
  s.frictionOn = true;
  r = evaluateMachinesVR(s);
  approx(r.ima, 12.0);
  approx(r.eta, 84.2163, 1e-2);
  approx(r.ama, 10.10596, 1e-3);
});

test("Simple Machines VR: SELF-LOCKING (eta <= 50%) badge triggers when mu_k >= tan(theta)", () => {
  const s = createMachinesVRState();
  s.mode = "plane";
  s.planeLength = 4.0;
  s.planeHeight = 1.0; // sin theta = 0.25, tan theta = 0.258199
  s.frictionOn = true;
  s.planeMu = 0.30; // >= tan(theta)
  const r = evaluateMachinesVR(s);
  assert.equal(r.selfLocking, true);
  assert.equal(r.selfLockingBadge, SELF_LOCKING_BADGE);
  assert.ok(r.eta <= 50.0001);

  assert.equal(isSelfLocking(0.15, Math.asin(0.25)), false);
  assert.equal(isSelfLocking(0.30, Math.asin(0.25)), true);
});

test("Simple Machines VR: Panel layout sizing, crisp labels, and zero em-dashes", () => {
  const s = createMachinesVRState();
  const btns = getMachinesPanelButtons(s);
  assert.ok(btns.length >= 12);
  for (const b of btns) {
    assert.ok(b.label.length <= 11, `Button label too long: "${b.label}"`);
  }
  const panel = createVRPanel({ title: "Simple Machines", width: 1024, height: 1024, columns: 3, buttons: btns });
  assert.ok(panel.getLayout().titleFontPx >= MIN_FONT_PX);
  for (const item of panel.getLayout().buttons) {
    assert.ok(item.width >= MIN_BUTTON_PX);
    assert.ok(item.height >= MIN_BUTTON_PX);
  }
  assert.ok(MV_VIEWPOINTS.length === 2);
  assert.ok(MV_DISCLAIMER.includes("MASSLESS ROPES"));

  for (const f of ["public/machines/vr/mv-vr-model.js", "public/machines/vr/mv-vr.js"]) {
    const txt = fs.readFileSync(path.resolve(f), "utf8");
    assert.equal(txt.includes("\u2014"), false, `Em-dash found in ${f}`);
  }
});
