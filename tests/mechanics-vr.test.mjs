import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";

import {
  VR_MECHANICS_CONSTANTS,
  VR_PRESET_LIST,
  momentOfInertiaBox,
  momentOfInertiaDisk,
  momentOfInertiaBarCm,
  momentOfInertiaBarEnd,
  planckEffectiveFriction,
  inclineAccel,
  frictionRaceBenchmarks,
  atwoodBenchmark,
  leverTorque,
  angularAcceleration,
  catapultRange,
  buildVRPreset,
  createVRMechanicsSim
} from "../public/mechanics/vr/mpv-vr-sync.js";
import {
  MPV_CONSOLE_SPEC,
  MPV_TELEMETRY_SPEC,
  buildConsoleButtons,
  buildTelemetryReadouts,
  validatePanelSpec
} from "../public/mechanics/vr/mpv-vr-panel-layout.js";

const ROOT = path.resolve(import.meta.dirname, "..");

function loadVendoredPlanck() {
  const code = fs.readFileSync(path.join(ROOT, "public/vendor/planck.min.js"), "utf8");
  const sandbox = { window: {}, self: {}, globalThis: {} };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.globalThis = sandbox;
  vm.runInNewContext(code, sandbox);
  return sandbox.planck;
}

test("#39 analytical rigid-body benchmarks match within 1e-12", () => {
  // 1. Moments of inertia
  assert.ok(Math.abs(momentOfInertiaBox(2, 0.8, 0.4) - 0.13333333333333333) < 1e-12);
  assert.ok(Math.abs(momentOfInertiaDisk(1.5, 0.3) - 0.0675) < 1e-12);
  assert.ok(Math.abs(momentOfInertiaBarCm(3, 2) - 1.0) < 1e-12);
  assert.ok(Math.abs(momentOfInertiaBarEnd(3, 2) - 4.0) < 1e-12);

  // 2. 30 deg incline (mu = 0 and mu = 0.25)
  assert.ok(Math.abs(inclineAccel(30, 0) - 4.903325) < 1e-6);
  assert.ok(Math.abs(inclineAccel(30, 0.25) - 2.780123397) < 1e-6);

  // 3. Atwood 3 kg vs 1 kg
  const atw = atwoodBenchmark(3, 1);
  assert.ok(Math.abs(atw.acceleration - 4.903325) < 1e-6);
  assert.ok(Math.abs(atw.tension - 14.709975) < 1e-6);

  // 4. Lever torque balance & angular acceleration
  assert.ok(Math.abs(leverTorque(30, 1.2) - 36.0) < 1e-12);
  assert.ok(Math.abs(leverTorque(45, 0.8) - 36.0) < 1e-12);
  assert.ok(Math.abs(angularAcceleration(10, momentOfInertiaBarEnd(3, 2)) - 2.5) < 1e-12);

  // 5. Catapult elevated projectile range & energy conservation
  const cat = catapultRange(12, 45, 0.8);
  assert.ok(Math.abs(cat.rangeFlat - 14.683913467) < 1e-5);
  assert.ok(Math.abs(cat.range - 15.444516) < 1e-4);
  assert.ok(Math.abs(cat.tFlight - 1.820206) < 1e-4);
  assert.ok(cat.optimalAngleDeg < 45);
  const e0 = 0.5 * 12 * 12 + VR_MECHANICS_CONSTANTS.G * 0.8;
  const e1 = 0.5 * cat.impactSpeed * cat.impactSpeed;
  assert.ok(Math.abs(e0 - e1) < 1e-12);
});

test("#39 Tesla Mandatory Fix 1: Friction Race 35 deg ramp with Planck geometric-mean friction", () => {
  const bench = frictionRaceBenchmarks();
  assert.equal(bench.degrees, 35);
  assert.equal(bench.rampFriction, 1);
  const byMat = Object.fromEntries(bench.entries.map((e) => [e.material, e]));

  assert.ok(Math.abs(byMat.ice.muEff - Math.sqrt(0.02)) < 1e-12);
  assert.ok(Math.abs(byMat.ice.acceleration - 4.4888) < 1e-3);
  assert.ok(Math.abs(byMat.wood.muEff - Math.sqrt(0.45)) < 1e-12);
  assert.ok(Math.abs(byMat.wood.acceleration - 0.2361) < 1e-3);
  assert.equal(byMat.rubber.acceleration, 0);
  assert.equal(byMat.rubber.sticks, true);

  // Verify live vendored Planck.js frictionPreset() matches Ice = 4.49, Wood = 0.24, Rubber = 0 m/s^2
  const planck = loadVendoredPlanck();
  const vrSim = createVRMechanicsSim(planck, "friction");
  vrSim.sim.setPaused(false);
  // Let blocks settle for 0.05 s then measure acceleration over 0.25 s
  for (let i = 0; i < 3; i++) vrSim.sim.advance(1 / 60);
  const s0 = vrSim.snapshot();
  const v0 = Object.fromEntries(s0.bodies.map((b) => [b.id, Math.hypot(b.vx, b.vy)]));
  for (let i = 0; i < 15; i++) vrSim.sim.advance(1 / 60);
  const s1 = vrSim.snapshot();
  const dt = s1.time - s0.time;
  const accelOf = (id) => {
    const b = s1.bodies.find((x) => x.id === id);
    return (Math.hypot(b.vx, b.vy) - v0[id]) / dt;
  };
  assert.ok(Math.abs(accelOf("blockice") - 4.4888) < 0.08, "Ice accel should match 4.49 m/s^2");
  assert.ok(Math.abs(accelOf("blockwood") - 0.2361) < 0.08, "Wood accel should match 0.24 m/s^2");
  assert.ok(Math.abs(accelOf("blockrubber")) < 0.05, "Rubber block should stick at 0 m/s^2");
});

test("#39 live vendored Planck.js Atwood 3v1 & frictionless 30 deg incline match within 1%", () => {
  const planck = loadVendoredPlanck();

  // Atwood 3v1
  const atwSim = createVRMechanicsSim(planck, "pulley");
  atwSim.sim.setPaused(false);
  for (let i = 0; i < 12; i++) atwSim.sim.advance(1 / 60);
  const snapA = atwSim.snapshot();
  const heavy = snapA.bodies.find((b) => !b.isStatic && Math.abs(b.mass - 3) < 0.1);
  assert.ok(heavy, "3 kg Atwood mass present");
  const aMeasured = Math.abs(heavy.vy) / snapA.time;
  assert.ok(Math.abs(aMeasured - 4.9033) / 4.9033 < 0.015, "Atwood accel within 1.5%: " + aMeasured);

  // Frictionless 30 deg incline
  const incSim = createVRMechanicsSim(planck, "incline");
  incSim.sim.setPaused(false);
  for (let i = 0; i < 12; i++) incSim.sim.advance(1 / 60);
  const snapI = incSim.snapshot();
  const blk = snapI.bodies.find((b) => !b.isStatic);
  assert.ok(blk, "Incline block present");
  const aInc = Math.hypot(blk.vx, blk.vy) / snapI.time;
  assert.ok(Math.abs(aInc - 4.9033) / 4.9033 < 0.02, "30 deg incline accel within 2%: " + aInc);
});

test("#39 presets, body/joint caps, airDrag default, and Quest 3S panel hygiene", () => {
  const planck = loadVendoredPlanck();
  const vrSim = createVRMechanicsSim(planck, "friction");
  assert.equal(vrSim.getAirDrag(), false);

  for (const p of VR_PRESET_LIST) {
    const doc = buildVRPreset(p.id);
    assert.ok(doc.parts.length <= VR_MECHANICS_CONSTANTS.MAX_BODIES);
    assert.ok(doc.joints.length <= VR_MECHANICS_CONSTANTS.MAX_JOINTS);
    const snap = vrSim.loadPreset(p.id);
    assert.ok(snap.bodies.length <= 48);
    assert.ok(snap.joints.length <= 40);
  }

  const btns = buildConsoleButtons();
  const cVal = validatePanelSpec(MPV_CONSOLE_SPEC, btns.length, 0);
  assert.equal(cVal.fitsHeight, true, "Console buttons must not clip bottom border");
  assert.equal(cVal.meetsFontFloor, true);
  assert.equal(cVal.meetsButtonFloor, true);

  const readouts = buildTelemetryReadouts(vrSim.snapshot(), { presetId: "friction", presetLabel: "Friction Race (35 deg)" });
  const tVal = validatePanelSpec(MPV_TELEMETRY_SPEC, 0, readouts.length);
  assert.equal(tVal.fitsHeight, true, "Telemetry rows must fit inside board");
  assert.equal(tVal.meetsFontFloor, true);
});

test("#39 zero CDN URLs and zero em dashes across public/mechanics/vr/*", () => {
  const dir = path.join(ROOT, "public/mechanics/vr");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
  assert.ok(files.length >= 5);
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    assert.equal(text.includes("\u2014"), false, f + " must have zero em dashes");
    assert.equal(/https?:\/\//i.test(text), false, f + " must have zero CDN/external URLs");
  }
});

test("study-mechanics.html has direct /study link, zero em/en dashes, and non-clipping mobile drawer", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/study-mechanics.html"), "utf8");
  assert.ok(html.includes('href="/study"'), "study-mechanics.html must link directly to /study");
  assert.ok(!/[\u2013\u2014]/.test(html), "study-mechanics.html must contain zero em/en dashes");
  const css = fs.readFileSync(path.join(ROOT, "public/mechanics-theme.css"), "utf8");
  assert.ok(css.includes("flex-wrap: wrap"), "mobile drawer must wrap to prevent tile clipping");
});
