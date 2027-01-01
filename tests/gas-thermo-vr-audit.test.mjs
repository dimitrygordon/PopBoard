import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as L from "../public/gas-thermo/vr/gt-vr-panel-layout.js";
import { drawConsole, drawBoard } from "../public/gas-thermo/vr/gt-vr-panels.js";
import { effectivePx, recordingCanvas } from "../public/gas-thermo/vr/gt-vr-text.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const DASH = new RegExp("[\\u2013\\u2014]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");

test("owned gas-thermo files have zero banned dashes", () => {
  const files = [
    "study-gas-thermo.html",
    "gas-thermo/gas-physics.js",
    "gas-thermo/gas-render.js",
    "gas-thermo/gas-theme.css",
    "gas-thermo/gas-ui.js",
    ...readdirSync(join(root, "public", "gas-thermo", "vr")).map((n) => "gas-thermo/vr/" + n)
  ];
  for (const f of files) assert.doesNotMatch(pub(f), DASH, f);
});

test("VR captions meet the 56 px floor", () => {
  assert.ok(L.CAPTION_FONT_PX >= 56);
  assert.ok(L.boardLayout().captionFontPx >= 56);
  assert.match(pub("gas-thermo/vr/gt-vr-panels.js"), /700 " \+ MIN_FONT_PX/);
  assert.doesNotMatch(pub("gas-thermo/vr/gt-vr-panels.js"), /44px/);
});

test("panels face the eye on the 1.20 m arc and the chamber is the hero", () => {
  const scene = pub("gas-thermo/vr/gt-vr-scene.js");
  assert.match(scene, /panelPose\(34\)/);
  assert.match(scene, /panelPose\(-34\)/);
  assert.match(scene, /CHAMBER_SCALE/);
  assert.match(scene, /lookAt/);
  assert.match(scene, /rotation\.x = 0/);
  assert.match(scene, /rotation\.z = 0/);
  assert.ok(L.CHAMBER_SCALE >= 1.1);
  assert.equal(L.CONSOLE_TITLE, "Gas Lab");
  assert.equal(L.HISTOGRAM_LABEL, "Speed histogram");
});

test("VRInput parent is left unchanged for the shared kit fix", () => {
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /new VRInput\(THREE, renderer, S\.scene/);
});

test("Gas Thermo VRInput on S.scene attaches once to the comfort rig and follows snap turns", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const { VRInput, createVRComfort } = await import("../public/shared/vr-kit/index.js");
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /new VRInput\(THREE, renderer, S\.scene/);
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /S\.scene\.add\(rig\)/);

  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  const camera = new THREE.PerspectiveCamera();
  rig.add(camera);
  scene.add(rig);
  const comfort = createVRComfort({
    rig,
    viewpoints: [{ id: "bench", label: "Lab bench front", position: [0, 0, 0], yawDeg: 0 }],
  });

  const controllers = [new THREE.Group(), new THREE.Group()];
  const grips = [new THREE.Group(), new THREE.Group()];
  const hands = [new THREE.Group(), new THREE.Group()];
  const renderer = {
    xr: {
      getController: (i) => controllers[i],
      getControllerGrip: (i) => grips[i],
      getHand: (i) => hands[i],
    },
  };

  const input = new VRInput(THREE, renderer, scene, {});
  assert.equal(input.resolveAttachParent(), rig);
  assert.equal(input.getAttachParent(), rig);
  assert.equal(controllers[0].parent, rig);
  assert.equal(controllers[1].parent, rig);
  assert.equal(scene.children.includes(controllers[0]), false);
  assert.equal(rig.children.filter((child) => child === controllers[0]).length, 1);

  const turned = comfort.snapTurn(1);
  rig.rotation.y = ((turned && turned.yawDeg) || 30) * Math.PI / 180;
  input.update(0.016);
  scene.updateMatrixWorld(true);
  const cam = new THREE.Vector3().setFromMatrixPosition(camera.matrixWorld);
  const ctrl = new THREE.Vector3().setFromMatrixPosition(controllers[0].matrixWorld);
  assert.ok(ctrl.distanceTo(cam) < 1e-6, "controller follows the snap turned rig");
  assert.equal(controllers[0].parent, rig);
  assert.equal(rig.children.filter((child) => child === controllers[0]).length, 1);
  input.dispose();
  assert.equal(controllers[0].parent, null);
});

test("button panels use equal column widths and 56 px labels", () => {
  const con = L.consoleLayout();
  const board = L.boardLayout();
  const widths = new Set(con.buttons.filter((b) => b.id !== "slider" && b.id !== "exit").map((b) => Math.round(b.w)));
  assert.equal(widths.size, 1);
  assert.ok(con.buttons.every((b) => b.fontPx >= 56 && b.h >= 112));
  assert.equal(con.buttons.filter((b) => b.id !== "exit").length % 2, 0);
  assert.deepEqual(L.layoutIssues(con), []);
  assert.equal(board.buttons[0].w, board.buttons[1].w);
  assert.equal(board.buttons[0].label, "Speed histogram");
  assert.ok(L.panelLabelPx(con) >= 56);
  assert.equal(L.unfitButtonLabels(con).length, 0);
  assert.equal(L.unfitButtonLabels(board).length, 0);
  const src = pub("gas-thermo/vr/gt-vr-panels.js");
  assert.doesNotMatch(src, /fillText\([^)]+,\s*[^)]+,\s*[^)]+,\s*[^)]+\)/);
  assert.match(src, /Speed m\/s/);
  assert.match(src, /Count/);
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /label: "Ideal pressure"/);
  assert.doesNotMatch(src, /Gases and Thermodynamics/);
  assert.doesNotMatch(src, /Maxwell/);
});

test("telemetry labels and values share 56 px with a 24 px gap", () => {
  const board = L.boardLayout();
  const rowW = board.width - 56;
  const rows = [
    { label: "Ideal pressure", value: "99.8 kPa" },
    { label: "Wall pressure", value: "71.8 kPa" },
    { label: "Helium speed", value: "1367 m/s" }
  ];
  for (const row of rows) {
    const fit = L.telemetryRowFit(row.label, row.value, rowW, L.MIN_FONT_PX);
    assert.equal(fit.labelPx, fit.valuePx);
    assert.equal(fit.labelPx, L.MIN_FONT_PX);
    assert.ok(fit.fits, JSON.stringify(fit));
    const labelW = L.measureLabelWidth(row.label, L.MIN_FONT_PX);
    const valueW = L.measureLabelWidth(row.value, L.MIN_FONT_PX);
    assert.ok(rowW - labelW - valueW >= 24, row.label);
  }
});

test("mobile toolbar type is 14 px", () => {
  assert.match(pub("gas-thermo/gas-theme.css"), /font-size: 14px; min-width: 0/);
});

test("runtime fillText stays at least 56 effective px on each panel", () => {
  const worldW = L.PANEL_WORLD_W;
  const con = recordingCanvas(L.CON_W, L.CON_H);
  drawConsole(con.canvas, { gasId: "n2", piston: "isothermal", source: "none", eqOpen: false, highN: false }, null);
  const board = recordingCanvas(L.BOARD_W, L.BOARD_H);
  drawBoard(board.canvas, {
    plot: "mb",
    bins: [1, 2, 3, 2, 1],
    quasi: false,
    diatomic: true,
    rows: [
      { label: "Ideal pressure", value: "99.8 kPa" },
      { label: "Wall pressure", value: "77.5 kPa" },
      { label: "Volume", value: "2.00 L" },
      { label: "Temperature", value: "300 K" },
      { label: "Amount", value: "0.080 mol" },
      { label: "RMS speed", value: "517 m/s" },
      { label: "Mean KE", value: "6.21e-21 J" },
      { label: "Helium speed", value: "1367 m/s" },
    ],
  });
  for (const [name, rec, canvasW] of [["console", con, L.CON_W], ["board", board, L.BOARD_W]]) {
    assert.ok(rec.draws.length > 0, name + " drew no text");
    const min = Math.min(...rec.draws.map((d) => effectivePx(d.drawnPx, worldW, canvasW)));
    assert.ok(min >= 56, name + " min effective px " + min);
    const sizes = new Set(rec.draws.map((d) => Math.round(d.drawnPx)));
    assert.equal(sizes.size, 1, name + " fonts " + [...sizes]);
  }
});

function panelCorners(pose, worldW, worldH, eye) {
  const dx = eye.x - pose.x;
  const dz = eye.z - pose.z;
  const len = Math.hypot(dx, dz) || 1;
  const wx = dz / len;
  const wz = -dx / len;
  const hw = worldW / 2;
  const hh = worldH / 2;
  return [
    { x: pose.x - hw * wx, y: pose.y + hh, z: pose.z - hw * wz },
    { x: pose.x + hw * wx, y: pose.y + hh, z: pose.z + hw * wz },
    { x: pose.x + hw * wx, y: pose.y - hh, z: pose.z + hw * wz },
    { x: pose.x - hw * wx, y: pose.y - hh, z: pose.z - hw * wz }
  ];
}

function projectedInside(pose, worldW, worldH, cam, fov, width, height) {
  const tanV = Math.tan(fov * Math.PI / 360);
  const tanH = tanV * (width / height);
  return panelCorners(pose, worldW, worldH, cam).every((point) => {
    const rel = { x: point.x - cam.x, y: point.y - cam.y, z: point.z - cam.z };
    const depth = -rel.z;
    const x = ((rel.x / depth) / tanH + 1) / 2 * width;
    const y = (1 - (rel.y / depth) / tanV) / 2 * height;
    return depth > 0.05 && x >= 4 && x <= width - 4 && y >= 4 && y <= height - 4;
  });
}

test("in-world Exit VR button exists and calls the shared exit API", () => {
  const exit = L.consoleLayout().buttons.find((b) => b.id === "exit");
  assert.ok(exit);
  assert.equal(exit.label, "Exit VR");
  assert.equal(exit.exit, true);
  assert.ok(exit.h >= 112);
  const src = pub("gas-thermo/vr/gt-vr.js");
  assert.match(src, /id === "exit"/);
  assert.match(src, /session\.exitVR\(\)/);
  const paint = pub("gas-thermo/vr/gt-vr-panels.js");
  assert.match(paint, /#2A1B18/);
  assert.match(paint, /#D55E00/);
  assert.match(paint, /#F4EFE6/);
  assert.match(paint, /b\.exit \? 3/);
});

test("buttons are at least 112 px tall at the standard panel scale", () => {
  const con = L.consoleLayout();
  const board = L.boardLayout();
  for (const b of con.buttons) {
    assert.ok(L.standardHitPx(b.h, L.PANEL_WORLD_W, L.CON_W) >= 112 - 1e-6, b.id);
  }
  for (const b of board.buttons) {
    assert.ok(L.standardHitPx(b.h, L.BOARD_WORLD_W, L.BOARD_W) >= 112 - 1e-6, b.id);
  }
});

test("both panels stay fully inside the 1280x800 and 1832x1920 preview frames", () => {
  const cam = { x: 0, y: 1.2, z: L.PREVIEW_CAMERA_Z };
  const panels = [
    { pose: L.panelPose(-34), w: L.BOARD_WORLD_W, h: L.BOARD_WORLD_H },
    { pose: L.panelPose(34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_H }
  ];
  for (const [width, height] of [[1280, 800], [1832, 1920]]) {
    for (const panel of panels) {
      assert.ok(projectedInside(panel.pose, panel.w, panel.h, cam, L.PREVIEW_FOV, width, height), width + "x" + height);
    }
  }
  assert.equal(L.PANEL_RADIUS, 1.70);
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /1\.60/);
});
