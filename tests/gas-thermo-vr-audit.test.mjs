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
  const widths = new Set(con.buttons.filter((b) => b.id !== "slider").map((b) => Math.round(b.w)));
  assert.equal(widths.size, 1);
  assert.ok(con.buttons.every((b) => b.fontPx >= 56 && b.h >= 112));
  assert.equal(con.buttons.length % 2, 0);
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
