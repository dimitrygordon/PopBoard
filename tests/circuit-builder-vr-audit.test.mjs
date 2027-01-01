import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  createCircuitVRState, getCircuitPanelButtons, unfitCircuitLabels, circuitButtonLayout,
  telemetryRowFit, wrapLabelWords, measureLabelWidth, panelPose, CBV_PANEL, standardHitPx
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

test("Standing is paired with Reset and Exit VR is the full width bottom row", () => {
  const buttons = getCircuitPanelButtons(createCircuitVRState("series"));
  assert.equal(buttons.at(-3).id, "recenter");
  assert.equal(buttons.at(-2).id, "reset-circuit");
  assert.equal(buttons.at(-1).id, "exit-vr");
  assert.equal(buttons.at(-1).colSpan, 2);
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
    const widths = new Set(layout.filter((btn) => btn.colSpan !== 2).map((btn) => btn.width));
    assert.equal(widths.size, 1);
    assert.equal(layout.at(-1).width, CBV_PANEL.width - 2 * CBV_PANEL.pad);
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
    padding: CBV_PANEL.pad,
    gap: CBV_PANEL.gap,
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

function textRect(draw) {
  const w = Number(draw.width) || 0;
  const h = Number(draw.drawnPx) || 0;
  let x = Number(draw.x) || 0;
  let y = Number(draw.y) || 0;
  if (draw.textAlign === "center") x -= w / 2;
  else if (draw.textAlign === "right" || draw.textAlign === "end") x -= w;
  if (draw.textBaseline === "middle") y -= h / 2;
  else if (draw.textBaseline !== "top" && draw.textBaseline !== "hanging") y -= h;
  return { x, y, w, h, text: draw.text };
}

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

test("every circuit button rect stays fully inside the canvas with padding", () => {
  const states = [
    createCircuitVRState("series"),
    { ...createCircuitVRState("series"), flowMode: "electron", showEquations: true, seated: true },
    { ...createCircuitVRState("shortTest"), solution: { ...createCircuitVRState("shortTest").solution, fuseTripped: true } }
  ];
  for (const state of states) {
    const rec = recordingCanvas(CBV_PANEL.width, CBV_PANEL.height);
    const panel = createVRPanel({
      canvas: rec.canvas,
      title: "Circuit Controls",
      width: CBV_PANEL.width,
      height: CBV_PANEL.height,
      padding: CBV_PANEL.pad,
      gap: CBV_PANEL.gap,
      worldWidth: CBV_PANEL.worldWidth,
      fontPx: CBV_PANEL.minText,
      titleFontPx: CBV_PANEL.titlePx,
      columns: 2,
      buttons: getCircuitPanelButtons(state),
    });
    const layout = panel.getLayout();
    assert.ok(layout.buttons.length >= 14);
    for (const btn of layout.buttons) {
      assert.ok(btn.x >= CBV_PANEL.pad, btn.id + " left " + btn.x);
      assert.ok(btn.y >= CBV_PANEL.pad, btn.id + " top " + btn.y);
      assert.ok(btn.x + btn.width <= CBV_PANEL.width - CBV_PANEL.pad, btn.id + " right " + (btn.x + btn.width));
      assert.ok(btn.y + btn.height <= CBV_PANEL.height - CBV_PANEL.pad, btn.id + " bottom " + (btn.y + btn.height));
      assert.ok(btn.x >= 0 && btn.y >= 0 && btn.x + btn.width <= CBV_PANEL.width && btn.y + btn.height <= CBV_PANEL.height, btn.id);
    }
    const model = circuitButtonLayout(getCircuitPanelButtons(state));
    for (const btn of model) {
      assert.ok(btn.y + btn.height <= CBV_PANEL.height - CBV_PANEL.pad, btn.id + " model bottom");
    }
  }
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /padding: CBV_PANEL\.pad/);
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /gap: CBV_PANEL\.gap/);
});

test("runtime text and control rects do not overlap and fillText fits its cell", () => {
  const state = createCircuitVRState("series");
  const rec = recordingCanvas(CBV_PANEL.width, CBV_PANEL.height);
  const panel = createVRPanel({
    canvas: rec.canvas,
    title: "Circuit Controls",
    width: CBV_PANEL.width,
    height: CBV_PANEL.height,
    padding: CBV_PANEL.pad,
    gap: CBV_PANEL.gap,
    worldWidth: CBV_PANEL.worldWidth,
    fontPx: CBV_PANEL.minText,
    titleFontPx: CBV_PANEL.titlePx,
    columns: 2,
    buttons: getCircuitPanelButtons(state),
  });
  panel.render();
  const layout = panel.getLayout();
  const controls = layout.buttons.map((btn) => ({ id: btn.id, x: btn.x, y: btn.y, w: btn.width, h: btn.height }));
  for (let i = 0; i < controls.length; i++) {
    for (let j = i + 1; j < controls.length; j++) {
      assert.equal(overlaps(controls[i], controls[j]), false, controls[i].id + " overlaps " + controls[j].id);
    }
  }
  const texts = rec.draws.map(textRect);
  assert.ok(texts.length > 0);
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      assert.equal(overlaps(texts[i], texts[j]), false, "text overlap " + texts[i].text + " / " + texts[j].text);
    }
    const title = layout.titleRect;
    const button = controls.find((btn) => {
      const cx = texts[i].x + texts[i].w / 2;
      const cy = texts[i].y + texts[i].h / 2;
      return cx >= btn.x && cx <= btn.x + btn.w && cy >= btn.y && cy <= btn.y + btn.h;
    });
    const cell = button || (title && texts[i].text === "Circuit Controls" ? { id: "title", x: title.x, y: title.y, w: title.width, h: title.height } : null);
    assert.ok(cell, "text has no cell: " + texts[i].text);
    const pad = button ? CBV_PANEL.labelPad : 0;
    assert.ok(texts[i].w <= cell.w - 2 * pad + 0.5, texts[i].text + " wider than " + cell.id);
    assert.ok(texts[i].x >= cell.x - 1, texts[i].text);
    assert.ok(texts[i].x + texts[i].w <= cell.x + cell.w + 1, texts[i].text);
    assert.ok(texts[i].y >= cell.y - 1, texts[i].text + " above " + cell.id);
    assert.ok(texts[i].y + texts[i].h <= cell.y + cell.h + 1, texts[i].text + " below " + cell.id);
  }
});

function projectCircuitPanel(pose, world, cam, look, fov, width, height, worldH = world) {
  const fwd = (() => {
    const v = [look[0] - cam[0], look[1] - cam[1], look[2] - cam[2]];
    const n = Math.hypot(...v) || 1;
    return v.map((x) => x / n);
  })();
  const rightRaw = [fwd[1] * 0 - fwd[2] * 1, fwd[2] * 0 - fwd[0] * 0, fwd[0] * 1 - fwd[1] * 0];
  const rn = Math.hypot(...rightRaw) || 1;
  const right = rightRaw.map((x) => x / rn);
  const up = [
    right[1] * fwd[2] - right[2] * fwd[1],
    right[2] * fwd[0] - right[0] * fwd[2],
    right[0] * fwd[1] - right[1] * fwd[0]
  ];
  const dx = cam[0] - pose.x;
  const dz = cam[2] - pose.z;
  const len = Math.hypot(dx, dz) || 1;
  const wx = dz / len;
  const wz = -dx / len;
  const hw = world / 2;
  const hh = worldH / 2;
  const corners = [
    [pose.x - hw * wx, pose.y + hh, pose.z - hw * wz],
    [pose.x + hw * wx, pose.y + hh, pose.z + hw * wz],
    [pose.x + hw * wx, pose.y - hh, pose.z + hw * wz],
    [pose.x - hw * wx, pose.y - hh, pose.z - hw * wz]
  ];
  const tanV = Math.tan(fov * Math.PI / 360);
  const tanH = tanV * (width / height);
  return corners.every((point) => {
    const rel = [point[0] - cam[0], point[1] - cam[1], point[2] - cam[2]];
    const depth = rel[0] * fwd[0] + rel[1] * fwd[1] + rel[2] * fwd[2];
    const x = rel[0] * right[0] + rel[1] * right[1] + rel[2] * right[2];
    const y = rel[0] * up[0] + rel[1] * up[1] + rel[2] * up[2];
    const px = ((x / depth) / tanH + 1) / 2 * width;
    const py = (1 - (y / depth) / tanV) / 2 * height;
    return depth > 0.05 && px >= 4 && px <= width - 4 && py >= 4 && py <= height - 4;
  });
}

test("in-world Exit VR button exists and calls the shared exit API", () => {
  const buttons = getCircuitPanelButtons(createCircuitVRState("series"));
  const exit = buttons.find((b) => b.id === "exit-vr");
  assert.ok(exit);
  assert.equal(exit.label, "Exit VR");
  const src = read("circuit-builder/vr/cbv-vr.js");
  assert.match(src, /id === "exit-vr"/);
  assert.match(src, /sessionCtrl\.exitVR\(\)/);
  assert.match(src, /paintExitButton/);
  assert.match(src, /#2A1B18/);
  assert.match(src, /#D55E00/);
  assert.match(src, /#F4EFE6/);
  assert.match(src, /lineWidth = 3/);
});

test("buttons are at least 112 px tall at the standard panel scale", () => {
  const layout = circuitButtonLayout(getCircuitPanelButtons(createCircuitVRState("series")));
  for (const btn of layout) {
    assert.ok(standardHitPx(btn.height) >= 112 - 1e-6, btn.id + " " + standardHitPx(btn.height));
  }
  assert.equal(CBV_PANEL.worldWidth, 0.80);
});

test("both panels stay fully inside the 1280x800 and 1832x1920 preview frames", () => {
  const cam = [0, 1.48, CBV_PANEL.previewCameraZ];
  const look = [0, 1.05, -1.50];
  const panels = [
    { pose: panelPose(-CBV_PANEL.azimuthDeg), h: CBV_PANEL.worldWidth * CBV_PANEL.boardHeight / CBV_PANEL.width },
    { pose: panelPose(CBV_PANEL.azimuthDeg), h: CBV_PANEL.worldWidth * CBV_PANEL.height / CBV_PANEL.width }
  ];
  for (const [width, height] of [[1280, 800], [1832, 1920]]) {
    for (const panel of panels) {
      assert.ok(projectCircuitPanel(panel.pose, CBV_PANEL.worldWidth, cam, look, CBV_PANEL.previewFov, width, height, panel.h), width + "x" + height);
    }
  }
  assert.equal(CBV_PANEL.radius, 1.20);
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /previewCameraZ/);
});

test("both panel centers share the same y on the 1.20 m arc", () => {
  const left = panelPose(-34);
  const right = panelPose(34);
  assert.equal(left.y, right.y);
  assert.ok(Math.abs(Math.hypot(left.x, left.z) - 1.20) < 1e-9);
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /panelPose\(CBV_PANEL\.azimuthDeg\)/);
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /panelPose\(-CBV_PANEL\.azimuthDeg\)/);
});
