import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createCircuitVRState, getCircuitPanelButtons, unfitCircuitLabels, circuitButtonLayout,
  telemetryRowFit, wrapLabelWords, measureLabelWidth, panelPose, CBV_PANEL
} from "../public/circuit-builder/vr/cbv-vr-model.js";
import { createVRPanel } from "../public/shared/vr-kit/index.js";
import { effectivePx, recordingCanvas } from "../public/circuit-builder/vr/cbv-vr-text.js";

const read = (n) => readFileSync(new URL("../public/" + n, import.meta.url), "utf8");
const DASH = new RegExp("[\\u2013\\u2014]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");

test("owned circuit-builder files have zero banned dashes", () => {
  for (const f of [
    "study-circuit-builder.html",
    "circuit-builder/cb-model.js",
    "circuit-builder/cb-scene.js",
    "circuit-builder/cb-ui.js",
    "circuit-builder/circuit-builder-theme.css",
    "circuit-builder/vr/cbv-vr-model.js",
    "circuit-builder/vr/cbv-vr.js"
  ]) assert.doesNotMatch(read(f), DASH, f);
});

test("VR telemetry canvas text is at least 56 px", () => {
  const src = read("circuit-builder/vr/cbv-vr.js");
  assert.match(src, /CBV_PANEL\.minText/);
  assert.match(src, /CBV_PANEL\.titlePx/);
  assert.ok(CBV_PANEL.minText >= 56);
  assert.ok(CBV_PANEL.titlePx >= 56);
  assert.equal(CBV_PANEL.minText, CBV_PANEL.titlePx);
  assert.match(src, /Arrow speed scaled for clarity/);
  assert.doesNotMatch(src, /ctx\.font = "[^"]*(?:20|21|22|24)px/);
});

test("Standing is paired with Exit VR", () => {
  const buttons = getCircuitPanelButtons(createCircuitVRState("series"));
  assert.equal(buttons.at(-2).id, "recenter");
  assert.equal(buttons.at(-1).id, "exit-vr");
  assert.equal(buttons.at(-1).label, "Exit VR");
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /columns: 2/);
});

test("preview hides the desktop Enter VR button", () => {
  const src = read("circuit-builder/vr/cbv-vr.js");
  assert.match(src, /enterBtn\.hidden = true/);
  assert.match(read("study-circuit-builder.html"), /id="resetBtn"/);
});

test("every button label fits inside its button with padding and whole words", () => {
  const states = [
    createCircuitVRState("series"),
    { ...createCircuitVRState("series"), flowMode: "electron", showEquations: true, seated: true },
    { ...createCircuitVRState("shortTest"), solution: { ...createCircuitVRState("shortTest").solution, fuseTripped: true } }
  ];
  for (const state of states) {
    const buttons = getCircuitPanelButtons(state);
    const layout = circuitButtonLayout(buttons);
    const widths = new Set(layout.map((btn) => btn.width));
    assert.equal(widths.size, 1);
    assert.equal(unfitCircuitLabels(buttons).length, 0, JSON.stringify(unfitCircuitLabels(buttons)));
    for (const btn of layout) {
      const maxW = btn.width - 2 * CBV_PANEL.labelPad;
      const wrapped = wrapLabelWords(btn.label, maxW, CBV_PANEL.minText);
      assert.equal(wrapped.lines.join(" "), btn.label);
      assert.ok(measureLabelWidth(btn.label, 56) <= maxW, btn.label);
      assert.doesNotMatch(btn.label, /^!/);
    }
  }
});

test("telemetry labels and values share 56 px and fit with padding", () => {
  const rowW = 1024 - 72;
  const rows = [
    { label: "Voltmeter", value: "8.997 V" },
    { label: "Voltage drop", value: "2.812 V" },
    { label: "Source power", value: "0.253 W" },
    { label: "KCL residual", value: "8.2e-15 A" },
    { label: "Flow", value: "Conventional" }
  ];
  for (const row of rows) {
    const fit = telemetryRowFit(row.label, row.value, rowW, CBV_PANEL.minText);
    assert.equal(fit.labelPx, fit.valuePx);
    assert.ok(fit.px >= 56);
    assert.ok(fit.fits, JSON.stringify(fit));
  }
  const src = read("circuit-builder/vr/cbv-vr.js");
  assert.match(src, /telemetryRowFit/);
  assert.match(src, /panelPose/);
});

test("runtime fillText stays at least 56 effective px on the console panel", () => {
  const rec = recordingCanvas(CBV_PANEL.width, CBV_PANEL.height);
  const panel = createVRPanel({
    canvas: rec.canvas,
    title: "Circuit Controls",
    width: CBV_PANEL.width,
    height: CBV_PANEL.height,
    worldWidth: CBV_PANEL.worldWidth,
    fontPx: CBV_PANEL.minText,
    titleFontPx: CBV_PANEL.titlePx,
    columns: 2,
    buttons: getCircuitPanelButtons(createCircuitVRState("series")),
  });
  panel.render();
  assert.ok(rec.draws.length > 0);
  const canvasW = rec.canvas.width;
  const min = Math.min(...rec.draws.map((d) => effectivePx(d.drawnPx, CBV_PANEL.worldWidth, canvasW)));
  assert.ok(min >= 56, "console min effective px " + min);
  const sizes = new Set(rec.draws.map((d) => Math.round(d.drawnPx)));
  assert.equal(sizes.size, 1, "console fonts " + [...sizes]);
});

test("both panel centers share the same y on the 1.20 m arc", () => {
  const left = panelPose(-34);
  const right = panelPose(34);
  assert.equal(left.y, right.y);
  assert.ok(Math.abs(Math.hypot(left.x, left.z) - 1.20) < 1e-9);
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /panelPose\(CBV_PANEL\.azimuthDeg\)/);
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /panelPose\(-CBV_PANEL\.azimuthDeg\)/);
});
