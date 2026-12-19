// Planetary Climate VR unit tests, including Tesla Mercury and AR6 label fixes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as Phys from "../public/climate/climate-physics.js";
import * as P from "../public/climate/vr/cv-physics.js";
import { MERCURY, mercuryEqTempK } from "../public/climate/vr/cv-planets.js";
import * as L from "../public/climate/vr/cv-panel-layout.js";
import { SNAP_TURN_DEG, createVRComfort } from "../public/shared/vr-kit/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("reuses climate-physics.js without modifying it; Earth 255.1 K and 288.0 K", () => {
  const src = read("public/climate/climate-physics.js");
  assert.match(src, /export const PLANETS/);
  assert.doesNotMatch(src, /mercury/);
  assert.ok(Math.abs(Phys.eqTemp(1361, 0.294) - 255.1) < 0.2);
  const earthTe = Phys.eqTemp(Phys.PLANETS.earth.S, Phys.PLANETS.earth.albedo);
  const eps = Phys.epsFor(earthTe, 288);
  assert.ok(Math.abs(Phys.oneLayer(earthTe, eps).Ts - 288.0) < 0.1);
});

test("Tesla fix: Mercury A = 0.088 pairs with T_eq = 437.2 K, never 439.6 K", () => {
  assert.equal(MERCURY.albedo, 0.088);
  assert.equal(MERCURY.Teq, 437.2);
  assert.equal(MERCURY.S, 9083);
  const Te = mercuryEqTempK();
  assert.ok(Math.abs(Te - 437.2) < 0.1, "computed " + Te);
  assert.ok(Math.abs(Te - 439.6) > 2.0, "must not be the A = 0.068 temperature");
  const venusTe = Phys.eqTemp(Phys.PLANETS.venus.S, Phys.PLANETS.venus.albedo);
  const earthTe = Phys.eqTemp(Phys.PLANETS.earth.S, Phys.PLANETS.earth.albedo);
  assert.ok(venusTe < earthTe);
  assert.ok(earthTe < Te);
  assert.ok(Phys.PLANETS.venus.Tobs > MERCURY.Teq);
  assert.ok(MERCURY.Teq > Phys.PLANETS.earth.Tobs);
  assert.ok(Phys.PLANETS.earth.Tobs > Phys.PLANETS.mars.Tobs);
  const planetsSrc = read("public/climate/vr/cv-planets.js");
  assert.match(planetsSrc, /albedo: 0\.088/);
  assert.match(planetsSrc, /Teq: 437\.2/);
  assert.doesNotMatch(planetsSrc, /Teq: 439\.6/);
  assert.doesNotMatch(planetsSrc, /T_eq = 439\.6/);
});

test("Tesla fix: AR6 net feedback is labeled -1.16 (AR6 total)", () => {
  assert.equal(Phys.AR6_NET, -1.16);
  assert.equal(P.AR6_NET_LABEL, "-1.16 (AR6 total)");
  const board = L.boardLayout({ showEquations: true });
  const row = board.items.find((it) => it.id === "eqL");
  assert.ok(row);
  assert.match(row.label, /-1\.16 \(AR6 total\)/);
});

test("ice-albedo feedback converges and amplifies a 10 percent solar drop", () => {
  const base = P.iterateIceAlbedo({
    S: Phys.PLANETS.earth.S,
    albedo: 0.294,
    eps: P.EARTH_EPS,
    iceFeedback: true
  });
  assert.equal(base.ok, true);
  assert.ok(Number.isFinite(base.Ts));
  assert.ok(base.steps <= 20);

  const fixed0 = P.climateSnapshot({
    dAU: 1, albedo: 0.294, eps: P.EARTH_EPS, atmosphere: true, iceFeedback: false
  });
  const fixed1 = P.climateSnapshot({
    dAU: 1, albedo: 0.294, eps: P.EARTH_EPS, atmosphere: true, iceFeedback: false,
    S: Phys.PLANETS.earth.S * 0.9
  });
  const coolFixed = P.iterateIceAlbedo({
    S: Phys.PLANETS.earth.S * 0.9,
    albedo: 0.294,
    eps: P.EARTH_EPS,
    iceFeedback: false
  });
  const coolFb = P.iterateIceAlbedo({
    S: Phys.PLANETS.earth.S * 0.9,
    albedo: 0.294,
    eps: P.EARTH_EPS,
    iceFeedback: true
  });
  const warmFb = P.iterateIceAlbedo({
    S: Phys.PLANETS.earth.S,
    albedo: 0.294,
    eps: P.EARTH_EPS,
    iceFeedback: true
  });
  const dFixed = Math.abs(coolFixed.Ts - Phys.oneLayer(Phys.eqTemp(Phys.PLANETS.earth.S, 0.294), P.EARTH_EPS).Ts);
  const dFb = Math.abs(coolFb.Ts - warmFb.Ts);
  assert.ok(dFb > dFixed, "feedback drop " + dFb + " vs fixed " + dFixed);
  void fixed0;
  void fixed1;
});

test("waterState thresholds", () => {
  assert.equal(Phys.waterState(255), "ice");
  assert.equal(Phys.waterState(288), "liquid");
  assert.equal(Phys.waterState(737), "steam");
  assert.equal(P.waterState(255), "ice");
});

test("panel layout, snap turn, and budgets", () => {
  for (const layout of [L.consoleLayout({}), L.boardLayout({ showEquations: true })]) {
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
  assert.equal(P.DRAW_CALL_BUDGET, 80);
  assert.equal(P.TRIANGLE_BUDGET, 50000);
});

test("study-climate.html adds a lazy Enter VR button", () => {
  const html = read("public/study-climate.html");
  assert.match(html, /id="vrBtn"/);
  assert.match(html, /import\("\.\/climate\/vr\/cv-vr\.js"\)/);
  assert.match(html, /climate\/climate-ui\.js/);
});

test("hygiene: zero em dashes in Track C climate VR files", () => {
  for (const name of readdirSync(join(root, "public/climate/vr"))) {
    assert.doesNotMatch(read("public/climate/vr/" + name), /\u2014/, name);
  }
  assert.doesNotMatch(read("tests/climate-vr.test.mjs"), /\u2014/);
});
