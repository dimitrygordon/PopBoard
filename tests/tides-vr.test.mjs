// Lunar Tides VR unit tests, including the Tesla h_0 = 0.36 m correction.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../public/tides/vr/tv-physics.js";
import * as L from "../public/tides/vr/tv-panel-layout.js";
import { SNAP_TURN_DEG, createVRComfort } from "../public/shared/vr-kit/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("Tesla fix: h_0 is 0.36 m, not 0.54 m, in h = h_0 * P_2", () => {
  assert.equal(P.H0_M, 0.36);
  assert.ok(Math.abs(P.H0_EXACT_M - 0.357) < 0.002, "exact h_0 " + P.H0_EXACT_M);
  assert.ok(Math.abs(P.LUNAR_RANGE_M - 0.54) < 1e-12);
  assert.equal(P.p2(1), 1);
  assert.equal(P.p2(-1), 1);
  assert.equal(P.p2(0), -0.5);
  assert.ok(Math.abs(P.lunarHighM() - 0.36) < 1e-12);
  assert.ok(Math.abs(P.lunarLowM() + 0.18) < 1e-12);
  assert.ok(Math.abs(P.lunarPeakToTroughM() - 0.54) < 1e-12);
  const src = read("public/tides/vr/tv-physics.js");
  assert.match(src, /export const H0_M = 0\.36/);
  assert.doesNotMatch(src, /h = 0\.54 \*/);
  assert.doesNotMatch(src, /H0_M = 0\.54/);
  const wrongHigh = 0.54 * P.p2(1);
  assert.notEqual(wrongHigh, 0.36);
});

test("tidal and gravity ratios, lunar day, and high-tide interval", () => {
  assert.ok(Math.abs(P.tidalRatioSunMoon() - 0.4596) < 0.005);
  assert.ok(Math.abs(P.gravityRatioSunMoon() - 178.7) < 1.0);
  assert.ok(Math.abs(P.LUNAR_DAY_HOURS - 24.8412) < 0.002);
  assert.ok(Math.abs(P.HIGH_TIDE_INTERVAL_HOURS - 12.4206) < 0.001);
});

test("equilibrium bulge symmetry: antipodal high equals sub-lunar high", () => {
  assert.equal(P.p2(Math.cos(0)), 1.0);
  assert.equal(P.p2(Math.cos(Math.PI)), 1.0);
  assert.equal(P.p2(Math.cos(Math.PI / 2)), -0.5);
});

test("spring vs neap range is 2.70x at the equator with Sun on", () => {
  const opts = { latDeg: 0, coast: "semi", useSun: true, moonDistF: 1 };
  const spring = P.rangeAtPhase(0, opts);
  const neap = P.rangeAtPhase(90, opts);
  const springFull = P.rangeAtPhase(180, opts);
  const neap3 = P.rangeAtPhase(270, opts);
  assert.ok(Math.abs(spring / neap - 2.70) < 0.05, "ratio " + spring / neap);
  assert.ok(Math.abs(springFull / neap3 - 2.70) < 0.05, "full/3rd " + springFull / neap3);
});

test("tidalScaling(0.8) is 1.953125", () => {
  assert.ok(Math.abs(P.tidalScaling(0.8) - 1.953125) < 1e-5);
});

test("panel layout, snap turn, and budgets", () => {
  for (const layout of [L.consoleLayout({ playing: false }), L.boardLayout({ showEquations: true })]) {
    for (const it of layout.items) {
      if (it.fontPx) assert.ok(it.fontPx >= 56, it.id);
      if (it.kind === "button" || it.kind === "slider" || it.kind === "chip") {
        assert.ok(it.rect.w >= 112, it.id + " w");
        assert.ok(it.rect.h >= 112, it.id + " h");
      }
    }
    assert.deepEqual(L.findOverlaps(layout), []);
  }
  assert.equal(SNAP_TURN_DEG, 30);
  const comfort = createVRComfort({ snapAngleDeg: 30 });
  assert.equal(comfort.allowSmoothYaw, false);
  assert.equal(Math.abs(comfort.snapTurn(-1).deltaDeg), 30);
  assert.equal(P.DRAW_CALL_BUDGET, 80);
  assert.equal(P.TRIANGLE_BUDGET, 50000);
});

test("study-tides.html adds Enter VR and exposes a state bridge", () => {
  const html = read("public/study-tides.html");
  assert.match(html, /id="vrBtn"/);
  assert.match(html, /import\("\.\/tides\/vr\/tv-vr\.js"\)/);
  assert.match(html, /window\.TidesSandbox/);
  assert.match(html, /window\.TidesSandbox\.state = state/);
});

test("hygiene: zero em dashes in Track C tides files", () => {
  for (const name of readdirSync(join(root, "public/tides/vr"))) {
    assert.doesNotMatch(read("public/tides/vr/" + name), /\u2014/, name);
  }
  assert.doesNotMatch(read("tests/tides-vr.test.mjs"), /\u2014/);
});
