// Phases of the Moon VR unit tests.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import * as P from "../public/moon/vr/mv-physics.js";
import * as L from "../public/moon/vr/mv-panel-layout.js";
import { SNAP_TURN_DEG, createVRComfort } from "../public/shared/vr-kit/index.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("illuminatedFraction matches (1 - cos theta) / 2 at the eight cardinal phases", () => {
  for (const theta of [0, 45, 90, 135, 180, 225, 270, 315]) {
    const expect = (1 - Math.cos((theta * Math.PI) / 180)) / 2;
    assert.ok(Math.abs(P.illuminatedFraction(theta) - expect) < 1e-6, "theta " + theta);
  }
  assert.ok(Math.abs(P.illuminatedFraction(0) - 0) < 1e-6);
  assert.ok(Math.abs(P.illuminatedFraction(90) - 0.5) < 1e-6);
  assert.ok(Math.abs(P.illuminatedFraction(180) - 1) < 1e-6);
});

test("eclipse detector returns umbra only near Full Moon with aligned nodes", () => {
  assert.equal(P.eclipseStatus(180, 0, 5.145), "umbra");
  assert.equal(P.eclipseStatus(180, 180, 5.145), "umbra");
  assert.equal(P.eclipseStatus(180, 90, 5.145), "clear");
  assert.equal(P.eclipseStatus(90, 0, 5.145), "clear");
  const zAligned = Math.abs(P.moonEclipticZKm(180, 0, 5.145));
  const zTilted = Math.abs(P.moonEclipticZKm(180, 90, 5.145));
  assert.ok(zAligned < P.R_U_KM + P.R_M_KM);
  assert.ok(zTilted > P.R_U_KM + P.R_M_KM);
});

test("tidal lock: near-side marker faces Earth and world yaw completes one turn per orbit", () => {
  for (let theta = 0; theta < 360; theta += 15) {
    assert.ok(P.nearSideTowardEarthDot(theta, 0, 5.145) >= 0.9999, "dot at " + theta);
  }
  const yaw0 = P.moonWorldYawRad(0);
  const yaw360 = P.moonWorldYawRad(0) + 2 * Math.PI;
  assert.ok(Math.abs((P.moonWorldYawRad(359.999) + P.degToRad(0.001)) - yaw360) < 1e-3);
  assert.equal(yaw0, 0);
});

test("panel layout: hit targets >= 112, fonts >= 56, no overlapping hits", () => {
  for (const layout of [L.consoleLayout({ playing: true }), L.boardLayout({ showEquations: true })]) {
    assert.equal(L.MIN_TEXT, 56);
    assert.equal(L.MIN_HIT, 112);
    for (const it of layout.items) {
      if (it.fontPx) assert.ok(it.fontPx >= 56, it.id + " font");
      if (it.kind === "button" || it.kind === "slider" || it.kind === "chip") {
        assert.ok(it.rect.w >= 112, it.id + " width");
        assert.ok(it.rect.h >= 112, it.id + " height");
      }
    }
    assert.deepEqual(L.findOverlaps(layout), []);
  }
});

test("comfort and budget constants: 30 deg snap turn, zero smooth yaw, Quest budgets", () => {
  assert.equal(P.SNAP_TURN_DEG, 30);
  assert.equal(SNAP_TURN_DEG, 30);
  const comfort = createVRComfort({ snapAngleDeg: 30 });
  assert.equal(comfort.allowSmoothYaw, false);
  assert.equal(comfort.snapAngleDeg, 30);
  const turned = comfort.snapTurn(1);
  assert.equal(Math.abs(turned.deltaDeg), 30);
  assert.equal(P.DRAW_CALL_BUDGET, 80);
  assert.equal(P.TRIANGLE_BUDGET, 50000);
});

test("study-moon.html adds Enter VR lazily and keeps desktop MoonSandbox", () => {
  const html = read("public/study-moon.html");
  assert.match(html, /id="vrBtn"/);
  assert.match(html, /import\("\.\/moon\/vr\/mv-vr\.js"\)/);
  assert.match(html, /window\.MoonSandbox/);
  assert.match(html, /xrsim/);
  assert.doesNotMatch(read("public/study.html"), /moon\/vr\/mv-vr/);
});

test("hygiene: zero em dashes in Track C moon files", () => {
  const files = [
    "public/moon/vr/mv-physics.js",
    "public/moon/vr/mv-panel-layout.js",
    "public/moon/vr/mv-vr.js",
    "tests/moon-vr.test.mjs"
  ];
  for (const f of files) assert.doesNotMatch(read(f), /\u2014/, f);
  for (const name of readdirSync(join(root, "public/moon/vr"))) {
    assert.doesNotMatch(read("public/moon/vr/" + name), /\u2014/, name);
  }
});

test("forbidden files stay untouched by moon VR sources", () => {
  const vr = read("public/moon/vr/mv-vr.js");
  assert.match(vr, /vendor\/three\/three\.module\.min\.js/);
  assert.match(vr, /shared\/vr-kit\/index\.js/);
  assert.doesNotMatch(vr, /cdn|r160/);
});
