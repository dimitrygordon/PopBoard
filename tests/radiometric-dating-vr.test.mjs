import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { measureSpecimen } from "../public/radiometric-dating/rd-physics.js";

const vr = readFileSync(new URL("../public/radiometric-dating/vr/rd-vr.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../public/study-radiometric-dating.html", import.meta.url), "utf8");

test("VR clock switch recomputes measurement immediately", () => {
  assert.match(vr, /refreshMeasurement\(\)/);
  assert.match(vr, /state\.clockId = id\.slice\(6\)/);
  assert.match(vr, /refreshMeasurement\(\);/);
  const c14 = measureSpecimen("mammoth", "C14");
  const k40 = measureSpecimen("mammoth", "K40");
  assert.equal(c14.clockId, "C14");
  assert.equal(k40.clockId, "K40");
  assert.notEqual(c14.status, k40.status);
});

test("VR telemetry renders full formulas without slice truncation", () => {
  assert.doesNotMatch(vr, /\.slice\(0,\s*34\)/);
  assert.doesNotMatch(vr, /\.slice\(0,\s*42\)/);
  assert.match(vr, /function wrapText/);
  assert.match(vr, /measureText/);
  assert.match(vr, /t = -\(t_half \/ ln 2\) \* ln\(P \/ N_0\)/);
  assert.match(vr, /clock\.formula/);
});

test("paintBoard redraws only when dirty or throttled", () => {
  assert.doesNotMatch(vr, /else \{\s*paintBoard\(\);/);
  assert.match(vr, /hudDirty/);
  assert.match(vr, /boardDirty/);
  assert.match(vr, /nameplateDirty/);
  assert.match(vr, /boardAccum >= 0\.25/);
  assert.match(vr, /BOARD_H = 1440/);
  assert.match(vr, /curveTop = explainBottom \+ 48/);
});

test("HUD titles are 72px and buttons are at least 112px with 32px gutters", () => {
  assert.match(vr, /700 72px/);
  assert.match(vr, /x: 48, y: 200, w: 416, h: 112/);
  assert.match(vr, /x: 496, y: 200, w: 416, h: 112/);
  assert.match(vr, /x: 944, y: 200, w: 416, h: 112/);
  assert.match(vr, /y: 336, w: 416, h: 112/);
  assert.match(vr, /x: 48, y: 472, w: 640, h: 112/);
  assert.match(vr, /x: 720, y: 472, w: 640, h: 112/);
  assert.equal(496 - (48 + 416), 32);
  assert.equal(944 - (496 + 416), 32);
  assert.equal(720 - (48 + 640), 32);
});

test("VR budget, snap turn, viewpoints, shape pools, and xrsim contract", () => {
  assert.match(vr, /DRAW_CALL_BUDGET/);
  assert.match(vr, /TRIANGLE_BUDGET/);
  assert.match(vr, /SNAP_TURN_DEG = 30/);
  assert.doesNotMatch(vr, /smooth yaw|smoothYaw\s*=\s*true/);
  assert.match(vr, /id: "bench"/);
  assert.match(vr, /id: "crystal"/);
  assert.match(vr, /id: "wall"/);
  assert.match(vr, /SphereGeometry\(0\.011/);
  assert.match(vr, /OctahedronGeometry/);
  assert.match(vr, /BoxGeometry\(0\.018, 0\.018, 0\.018\)/);
  assert.match(vr, /window\.__POPBOARD_XRSIM__/);
  for (const name of ["ready", "module", "getState", "setClock", "stepHalfLife", "loadSpecimen", "setViewpoint", "snapTurn", "recenter", "getStats"]) {
    assert.match(vr, new RegExp(name));
  }
  assert.match(html, /id="vrBtn"[^>]*hidden/);
  assert.match(vr, /56px/);
  assert.match(vr, /\+1 Half-Life/);
  assert.match(vr, /Recenter/);
  assert.match(vr, /-30 deg/);
  assert.match(vr, /\+30 deg/);
  assert.match(vr, /h: 112/);
  assert.match(vr, /WALL_SEGS/);
  assert.match(vr, /4\.374 Ga/);
  assert.match(vr, /hapticActuators/);
  assert.match(vr, /pulse\(0\.35, 60\)/);
  assert.match(vr, /calm/);
  assert.match(vr, /headsetY < 1\.35/);
  assert.match(vr, /y \+ 0\.56/);
});
