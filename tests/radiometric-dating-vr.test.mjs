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
  assert.match(vr, /y: 344, w: 416, h: 112/);
  assert.match(vr, /x: 48, y: 488, w: 640, h: 112/);
  assert.match(vr, /x: 720, y: 488, w: 640, h: 112/);
  assert.match(vr, /y: 632, w: 416, h: 112/);
  assert.match(vr, /y: 776, w: 416, h: 112/);
  assert.match(vr, /y: 920, w: 416, h: 112/);
  assert.equal(496 - (48 + 416), 32);
  assert.equal(944 - (496 + 416), 32);
  assert.equal(720 - (48 + 640), 32);
  assert.equal(344 - (200 + 112), 32);
  assert.equal(488 - (344 + 112), 32);
  assert.equal(632 - (488 + 112), 32);
  assert.equal(776 - (632 + 112), 32);
  assert.equal(920 - (776 + 112), 32);
  assert.doesNotMatch(vr, /y: 336, w: 416, h: 112/);
  assert.doesNotMatch(vr, /y: 472, w: 640, h: 112/);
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
  assert.match(vr, /camY < 1\.35/);
  assert.match(vr, /y \+ 0\.56/);
});

test("auto seated/standing height waits for the first tracked pose with y > 0.3", () => {
  assert.match(vr, /sessionHeightChecked = false/);
  assert.match(vr, /function maybeApplySessionHeight/);
  assert.match(vr, /renderer\.xr\.isPresenting/);
  assert.match(vr, /camY > 0\.3/);
  assert.match(vr, /camY < 1\.35/);
  assert.match(vr, /VR_BENCH\.seatedM/);
  assert.match(vr, /VR_BENCH\.standingM/);
  const start = vr.slice(vr.indexOf("onSessionStart:"), vr.indexOf("onSessionEnd:"));
  assert.doesNotMatch(start, /getCamera/);
  assert.doesNotMatch(start, /position\.y/);
  assert.match(vr, /maybeApplySessionHeight\(\)/);
});

test("VR telemetry keeps t = 0, samples without shift, and records half-life steps", () => {
  assert.match(vr, /trace: \[\{ t: 0, p: 1 \}\]/);
  assert.match(vr, /state\.trace = \[\{ t: 0, p: 1 \}\]/);
  assert.match(vr, /TRACE_SAMPLE = 0\.15/);
  assert.doesNotMatch(vr, /state\.trace\.shift\(\)/);
  assert.match(vr, /function resetTrace/);
  assert.match(vr, /function recordTrace/);
  const clockBlock = vr.slice(vr.indexOf('if (id.startsWith("clock-"))'), vr.indexOf('else if (id === "play")'));
  assert.match(clockBlock, /resetTrace\(\)/);
  const resetBlock = vr.slice(vr.indexOf('else if (id === "reset")'), vr.indexOf('else if (id === "height")'));
  assert.match(resetBlock, /resetTrace\(\)/);
  const wrapStart = vr.indexOf("if (state.halfLives > 6)");
  const wrapBlock = vr.slice(wrapStart, wrapStart + 280);
  assert.match(wrapBlock, /resetTrace\(\)/);
  assert.match(vr, /recordTrace\(false\)/);
  const halfBtn = vr.slice(vr.indexOf('else if (id === "half")'), vr.indexOf('else if (id === "recenter")'));
  assert.match(halfBtn, /recordTrace\(true\)/);
  const stepFn = vr.slice(vr.indexOf("stepHalfLife:"), vr.indexOf("loadSpecimen,"));
  assert.match(stepFn, /recordTrace\(true\)/);
});

test("VR specimen labels are narrow children that billboard, and the HUD clears Mammoth Bone", () => {
  assert.match(vr, /SPECIMEN_LABEL_W = 0\.15/);
  assert.match(vr, /SPECIMEN_SPACING = 0\.24/);
  assert.match(vr, /mesh\.add\(label\)/);
  assert.match(vr, /label\.lookAt\(labelCamPos\)/);
  assert.match(vr, /getWorldPosition\(labelCamPos\)/);
  assert.match(vr, /SPECIMEN_ROW_X0 = -0\.46/);
  assert.match(vr, /hud\.mesh\.position\.set\(-1\.04/);
  assert.doesNotMatch(vr, /hud\.mesh\.position\.set\(-0\.92/);
  assert.doesNotMatch(vr, /hud\.mesh\.position\.set\(-0\.98/);
  assert.doesNotMatch(vr, /PlaneGeometry\(0\.22, 0\.055\)/);
});

test("Audit fixes: reveal gating, Deep Time Wall question first, CC-2 rig, CC-1 hand ray, sync requestSession, GLBs, Completion Card", () => {
  assert.ok(vr.includes("revealed: false"));
  assert.ok(vr.includes("Pick up a specimen and drop it in the Measure Bay"));
  assert.ok(vr.includes("Question: How old is the T. rex sandstone?"));
  assert.ok(vr.includes("new VRInput(THREE, renderer, rig,"));
  assert.ok(!vr.includes("new VRInput(THREE, renderer, scene,"));
  assert.ok(vr.includes("st.ray.visible = true"));
  assert.ok(vr.includes("geochron_lab_bench.glb"));
  assert.ok(vr.includes("specimens_collection.glb"));
  assert.ok(vr.includes("MeshoptDecoder"));
  assert.ok(vr.includes("PMREMGenerator"));
  assert.ok(vr.includes("est-young"));
  assert.ok(vr.includes("Show teacher"));
  assert.ok(vr.includes("Press B/Y to show panels"));

  const dropStart = vr.indexOf("function dropSpecimen()");
  const dropEnd = vr.indexOf("function loadSpecimen", dropStart);
  const dropBody = vr.slice(dropStart, dropEnd);
  assert.ok(!dropBody.includes("state.dated["), "dropSpecimen must NOT auto-date before Measure Bay");

  const ui = readFileSync(new URL("../public/radiometric-dating/rd-ui.js", import.meta.url), "utf8");
  assert.ok(ui.includes("navigator.xr.requestSession(\"immersive-vr\""));
  assert.ok(ui.includes("Show teacher"));
});
