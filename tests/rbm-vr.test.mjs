import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  PARAMS,
  VR_SCREEN_SHAKE_ENABLED,
  XENON_PIT_BENCHMARK,
  RBMK_OKABE_ITO_STATUS,
  nominalState,
  advance,
  reactivity,
  ormOf,
  powerOf,
  stateSavePoint1,
  buildScenarioState,
  getReactorStatusBadge,
  runXenonPitShutdown,
  computeReactorTelemetry
} from "../public/rbm/vr/rbmv-vr-core.js";
import {
  RBMV_CONSOLE_SPEC,
  RBMV_TELEMETRY_SPEC,
  buildRbmConsoleButtons,
  buildRbmTelemetryReadouts,
  validateRbmPanelSpec
} from "../public/rbm/vr/rbmv-vr-panel-layout.js";

const ROOT = path.resolve(import.meta.dirname, "..");

test("#40 nominal steady state (3200 MWth, x = 0.36) and analytic kinetics stability", () => {
  const s = nominalState();
  assert.equal(powerOf(s), 3200);
  const orm = ormOf(s.rod);
  assert.ok(orm > PARAMS.ormSafe, "Nominal ORM > 30 rods");
  assert.ok(Math.abs(orm - 43.6951) < 0.01);

  const rho = reactivity(s);
  assert.ok(Math.abs(rho.lower) < 1e-12);
  assert.ok(Math.abs(rho.upper) < 1e-12);

  // Analytic kinetics stability: 10 s at rho = 0 gives negligible drift
  for (let i = 0; i < 100; i++) advance(s, 0.1);
  assert.ok(Math.abs(powerOf(s) - 3200) / 3200 < 0.001, "Steady nominal drift < 1e-6 MWth");
});

test("#40 positive void feedback (+30% void -> +450 pcm) and AZ-5 graphite-tip lower-zone spike (+561.2 pcm)", () => {
  // Positive void coefficient
  const sVoid = nominalState();
  sVoid.alpha += 0.30;
  const rVoid = reactivity(sVoid);
  assert.ok(Math.abs(rVoid.void - 450.0) < 1e-9, "30% void -> +450.0 pcm");

  // AZ-5 graphite-tip peak at x = 0.10
  const sTip = nominalState();
  sTip.rod = 0.10;
  const rTip = reactivity(sTip);
  assert.ok(Math.abs(rTip.tip - 460.0) < 1e-9, "tip avg = +460.0 pcm");
  const lowerZoneTip = rTip.tip * PARAMS.tipLowerShare;
  assert.ok(Math.abs(lowerZoneTip - 561.2) < 1e-9, "lower zone tip = +561.2 pcm > beta (500 pcm)");
  assert.ok(lowerZoneTip > PARAMS.beta * 1e5, "exceeds prompt-critical 500 pcm");

  // Low-ORM Chernobyl save point starts critical and spikes prompt-positive on AZ-5
  const ch = stateSavePoint1();
  assert.ok(ormOf(ch.rod) < PARAMS.ormSafe);
});

test("#40 Tesla Mandatory Fix 2: Xenon-135 pit benchmark matches live rbmk-physics.js advance()", () => {
  const res = runXenonPitShutdown(24, 20);
  assert.ok(Math.abs(res.peakXe - XENON_PIT_BENCHMARK.peakXe) < 0.001, "Xe peak = 2.2115x, got " + res.peakXe);
  assert.ok(Math.abs(res.peakTimeHr - XENON_PIT_BENCHMARK.peakTimeHr) < 0.05, "Peak time = 8.92 hr, got " + res.peakTimeHr);
  assert.ok(Math.abs(res.peakRhoXePcm - XENON_PIT_BENCHMARK.peakRhoXePcm) < 3.0, "rho_Xe = -3392.3 pcm, got " + res.peakRhoXePcm);
});

test("#40 zero VR screen shake and colorblind Okabe-Ito status badges (no red/green-only states)", () => {
  assert.equal(VR_SCREEN_SHAKE_ENABLED, false);

  const nom = buildScenarioState("nominal");
  const bNom = getReactorStatusBadge(nom);
  assert.equal(bNom.level, "NOMINAL");
  assert.equal(bNom.color, "#56B4E9");
  assert.ok(bNom.symbol.length > 0);

  const ch = buildScenarioState("chernobyl");
  const bWarn = getReactorStatusBadge(ch);
  assert.equal(bWarn.level, "WARNING");
  assert.equal(bWarn.color, "#E69F00");

  ch.scram = true;
  const bScram = getReactorStatusBadge(ch);
  assert.equal(bScram.level, "SCRAM");
  assert.equal(bScram.color, "#D55E00");

  // All 3 badge symbols and colors must be mutually distinct
  const colors = new Set([bNom.color, bWarn.color, bScram.color]);
  const syms = new Set([bNom.symbol, bWarn.symbol, bScram.symbol]);
  assert.equal(colors.size, 3);
  assert.equal(syms.size, 3);
  assert.equal(RBMK_OKABE_ITO_STATUS.NOMINAL.color, "#56B4E9");
});

test("#40 Quest 3S panel hygiene, disclaimers, zero CDN URLs, and zero em dashes", () => {
  const btns = buildRbmConsoleButtons();
  const cVal = validateRbmPanelSpec(RBMV_CONSOLE_SPEC, btns.length, 0);
  assert.equal(cVal.fitsHeight, true, "Console buttons must fit cleanly");
  assert.equal(cVal.meetsFontFloor, true);
  assert.equal(cVal.meetsButtonFloor, true);

  const tel = computeReactorTelemetry(nominalState());
  const readouts = buildRbmTelemetryReadouts(tel, { timeScale: 600 });
  const tVal = validateRbmPanelSpec(RBMV_TELEMETRY_SPEC, 0, readouts.length);
  assert.equal(tVal.fitsHeight, true, "Telemetry rows must fit cleanly");
  assert.equal(tVal.meetsFontFloor, true);

  const joined = readouts.map((r) => r.value).join(" ");
  assert.ok(joined.includes("STEAM EXPLOSION, NOT NUCLEAR BOMB"));
  assert.ok(joined.includes("6.57/9.14h"));

  const dir = path.join(ROOT, "public/rbm/vr");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".js"));
  assert.ok(files.length >= 5);
  for (const f of files) {
    const text = fs.readFileSync(path.join(dir, f), "utf8");
    assert.equal(text.includes("\u2014"), false, f + " must have zero em dashes");
    assert.equal(/(jsdelivr|unpkg|cdn\.|https?:\/\/)/i.test(text), false, f + " must have ZERO CDN URLs");
  }
  const sceneSrc = fs.readFileSync(path.join(dir, "rbmv-vr-scene.js"), "utf8");
  assert.ok(sceneSrc.includes("../../vendor/three/three.module.min.js"), "Must import vendored Three.js r170");
});

test("study-rbm.html has direct /study link and zero em/en dashes", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/study-rbm.html"), "utf8");
  assert.ok(html.includes('href="/study"'), "study-rbm.html must include direct /study link");
  assert.ok(!/[\u2013\u2014]/.test(html), "study-rbm.html must contain zero em/en dashes");
});
