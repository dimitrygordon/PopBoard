import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as L from "../public/gas-thermo/vr/gt-vr-panel-layout.js";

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
  assert.equal(L.boardLayout().captionFontPx, 56);
  assert.match(pub("gas-thermo/vr/gt-vr-panels.js"), /600 56px/);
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
    const fit = L.telemetryRowFit(row.label, row.value, rowW, 56);
    assert.equal(fit.labelPx, fit.valuePx);
    assert.equal(fit.labelPx, 56);
    assert.ok(fit.fits, JSON.stringify(fit));
    const labelW = L.measureLabelWidth(row.label, 56);
    const valueW = L.measureLabelWidth(row.value, 56);
    assert.ok(rowW - labelW - valueW >= 24, row.label);
  }
});

test("mobile toolbar type is 14 px", () => {
  assert.match(pub("gas-thermo/gas-theme.css"), /font-size: 14px; min-width: 0/);
});
