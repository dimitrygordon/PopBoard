import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  G,
  RK4_DT,
  ELASTIC_MATERIALS,
  ELASTIC_CAPTION,
  SV_DISCLAIMER,
  staticEquilibrium,
  naturalFrequency,
  harmonicPeriod,
  seriesStiffness,
  parallelStiffness,
  criticalDamping,
  dampingRatio,
  dampedFrequency,
  dampingRegime,
  drivenAmplitude,
  fitKThroughOrigin,
  evaluateMaterialForce,
  springEnergy,
  stepSpringRK4,
  createSpringsVRState,
  getSpringsPanelButtons,
} from "../public/springs/vr/sv-vr-model.js";
import { createVRPanel, MIN_BUTTON_PX, MIN_FONT_PX } from "../public/shared/vr-kit/panel.js";

const approx = (a, b, tol = 1e-5) => assert.ok(Math.abs(a - b) <= tol, `Expected ${a} ~= ${b} (tol ${tol})`);

test("Springs VR: Exact analytical benchmarks match spec within 1e-5", () => {
  approx(staticEquilibrium(1.5, 100, G), 0.14709975, 1e-6);
  approx(naturalFrequency(100, 1.5), 8.1649658, 1e-5);
  approx(harmonicPeriod(1.5, 100), 0.7695299, 1e-5);
  approx(seriesStiffness(100, 300), 75.0, 1e-9);
  approx(parallelStiffness(100, 300), 400.0, 1e-9);
  approx(dampingRatio(0.4, 1.5, 100), 0.0163299, 1e-5);
  approx(dampedFrequency(100, 1.5, 0.4), 8.163877, 1e-4);
  approx(criticalDamping(1.5, 100), 24.494897, 1e-4);
  assert.equal(dampingRegime(0.0163), "UNDERDAMPED");
  assert.equal(dampingRegime(1.0), "CRITICALLY DAMPED");
  assert.equal(dampingRegime(1.4), "OVERDAMPED");
  assert.ok(drivenAmplitude(10, 1.0, 100, 1.5, 0.4) > 0);
});

test("Springs VR: RK4 dt = 1/240 s holds energy drift < 1e-6 over 10s (horizontal & vertical)", () => {
  assert.equal(RK4_DT, 1 / 240);

  // Horizontal SHM
  const h = createSpringsVRState();
  h.vertical = false;
  h.c = 0;
  h.k = 100;
  h.m = 1.5;
  h.x = 0.20;
  h.v = 0;
  const e0H = springEnergy(h).E;
  approx(e0H, 2.0, 1e-12);
  let maxDriftH = 0;
  for (let i = 0; i < 2400; i++) {
    stepSpringRK4(h, RK4_DT);
    const drift = Math.abs(springEnergy(h).E - e0H) / e0H;
    if (drift > maxDriftH) maxDriftH = drift;
  }
  assert.ok(maxDriftH < 1e-6, `Horizontal RK4 drift too large: ${maxDriftH}`);

  // Vertical SHM
  const v = createSpringsVRState();
  v.vertical = true;
  v.c = 0;
  v.k = 100;
  v.m = 1.5;
  v.x = staticEquilibrium(1.5, 100, G) + 0.20;
  v.v = 0;
  const e0V = springEnergy(v).E;
  approx(e0V, 2.0, 1e-12);
  let maxDriftV = 0;
  for (let i = 0; i < 2400; i++) {
    stepSpringRK4(v, RK4_DT);
    const drift = Math.abs(springEnergy(v).E - e0V) / e0V;
    if (drift > maxDriftV) maxDriftV = drift;
  }
  assert.ok(maxDriftV < 1e-6, `Vertical RK4 drift too large: ${maxDriftV}`);
});

test("Springs VR: fitKThroughOrigin and Materials A/B/C + ILLUSTRATIVE MATERIAL CURVE caption", () => {
  const fit = fitKThroughOrigin([
    { x: 0.10, F: -10 },
    { x: 0.20, F: -20 },
    { x: 0.30, F: -30 },
  ]);
  approx(fit, 100.0, 1e-9);

  assert.equal(ELASTIC_CAPTION, "ILLUSTRATIVE MATERIAL CURVE");
  assert.equal(ELASTIC_MATERIALS.A.Fp, 64);
  assert.equal(ELASTIC_MATERIALS.B.Fe, 49);
  assert.equal(ELASTIC_MATERIALS.C.k, 120);

  const r1 = evaluateMaterialForce("C", 10);
  assert.equal(r1.region, "PROPORTIONAL (HOOKE)");
  assert.equal(r1.caption, ELASTIC_CAPTION);

  const r2 = evaluateMaterialForce("C", 18);
  assert.equal(r2.region, "NONLINEAR ELASTIC");

  const r3 = evaluateMaterialForce("C", 40);
  assert.equal(r3.region, "PERMANENT DEFORMATION");
  assert.ok(r3.permanentOffset > 0);
});

test("Springs VR: Panel layout sizing, crisp labels, and zero em-dashes", () => {
  const s = createSpringsVRState();
  const btns = getSpringsPanelButtons(s);
  for (const b of btns) {
    assert.ok(b.label.length <= 20, `Button label too long: "${b.label}"`);
  }
  const panel = createVRPanel({ title: "Springs & SHM", width: 1024, height: 1180, columns: 3, buttons: btns });
  assert.ok(panel.getLayout().titleFontPx >= MIN_FONT_PX);
  for (const item of panel.getLayout().buttons) {
    assert.ok(item.width >= MIN_BUTTON_PX);
    assert.ok(item.height >= MIN_BUTTON_PX);
  }
  assert.ok(SV_DISCLAIMER.includes("IDEAL MASSLESS SPRING"));

  for (const f of ["public/springs/vr/sv-vr-model.js", "public/springs/vr/sv-vr.js", "public/study-springs.html"]) {
    const txt = fs.readFileSync(path.resolve(f), "utf8");
    assert.equal(txt.includes("\u2014"), false, `Em-dash found in ${f}`);
  }
});

test("Springs VR: Exit VR button present and no sub-56px VR canvas font", () => {
  const btns = getSpringsPanelButtons(createSpringsVRState());
  assert.ok(btns.some((b) => b.id === "exit" && b.label === "Exit VR"));
  const vrSrc = fs.readFileSync(path.resolve("public/springs/vr/sv-vr.js"), "utf8");
  const ctxFonts = [...vrSrc.matchAll(/ctx\.font\s*=\s*"[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(ctxFonts.length > 0);
  for (const px of ctxFonts) assert.ok(px >= 56, "VR canvas font below 56px: " + px);
});
