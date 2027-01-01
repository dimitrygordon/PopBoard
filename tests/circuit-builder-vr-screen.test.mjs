// Runtime fillText screening for Circuit Builder VR panels.
import test from "node:test";
import assert from "node:assert/strict";
import {
  createCircuitVRState, getCircuitPanelButtons, circuitButtonLayout, panelPose, CBV_PANEL, CBV_SUBJECT_BOX
} from "../public/circuit-builder/vr/cbv-vr-model.js";
import { createVRPanel } from "../public/shared/vr-kit/index.js";
import { paintCircuitBoard } from "../public/circuit-builder/vr/cbv-vr.js";
import { recordingCanvas, parseFontPx } from "../public/circuit-builder/vr/cbv-vr-text.js";

function panelCorners(pose, w, h, eye) {
  const dx = eye.x - pose.x, dz = eye.z - pose.z, len = Math.hypot(dx, dz) || 1;
  const wx = dz / len, wz = -dx / len, hw = w / 2, hh = h / 2, corners = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) corners.push([pose.x + sx * hw * wx, pose.y + sy * hh, pose.z + sx * hw * wz]);
  return corners;
}

function intersects(pose, w, h, eye, box) {
  const dx = eye.x - pose.x, dz = eye.z - pose.z, len = Math.hypot(dx, dz) || 1;
  const nx = dx / len, nz = dz / len, wx = nz, wz = -nx;
  const corners = panelCorners(pose, w, h, eye);
  const axes = [[nx, 0, nz], [wx, 0, wz], [0, 1, 0], [1, 0, 0], [0, 0, 1]];
  const boxCorners = [];
  for (const x of [box.minX, box.maxX]) for (const y of [box.minY, box.maxY]) for (const z of [box.minZ, box.maxZ]) boxCorners.push([x, y, z]);
  for (const ax of axes) {
    const proj = (pts) => pts.map((pt) => pt[0] * ax[0] + pt[1] * ax[1] + pt[2] * ax[2]);
    const a = proj(corners), b = proj(boxCorners);
    if (Math.max(...a) < Math.min(...b) - 1e-4 || Math.max(...b) < Math.min(...a) - 1e-4) return false;
  }
  return true;
}

test("telemetry labels and values share a baseline within 2 px", () => {
  const state = createCircuitVRState("series");
  const rec = recordingCanvas(1024, 1200);
  paintCircuitBoard(rec.canvas, state);
  const labels = ["Voltmeter", "Power", "Flow", "Preset"];
  for (const labelText of labels) {
    const label = rec.draws.find((d) => d.text === labelText);
    assert.ok(label, labelText);
    const value = rec.draws.find((d) => d !== label && Math.abs(d.y - label.y) <= 2 && d.x > label.x);
    assert.ok(value, labelText + " value");
    assert.ok(Math.abs(label.y - value.y) <= 2, labelText);
  }
});

test("button labels use one font px in equal width cells", () => {
  const state = createCircuitVRState("series");
  const buttons = getCircuitPanelButtons(state);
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
    buttons
  });
  panel.render();
  const layout = circuitButtonLayout(buttons);
  const grid = layout.filter((b) => b.colSpan !== 2);
  const widths = new Set(grid.map((b) => b.width));
  assert.equal(widths.size, 1, "widths " + [...widths]);
  const fonts = new Set();
  for (const btn of layout) {
    const draw = rec.draws.find((d) => d.text === btn.label);
    assert.ok(draw, "missing " + btn.label);
    fonts.add(parseFontPx(draw.font));
  }
  assert.equal(fonts.size, 1, "fonts " + [...fonts]);
});

test("panel world bounds do not intersect the subject", () => {
  const eye = { x: 0, y: 1.48, z: CBV_PANEL.previewCameraZ };
  const panels = [
    { pose: panelPose(-34), w: CBV_PANEL.worldWidth, h: CBV_PANEL.worldWidth * CBV_PANEL.boardHeight / CBV_PANEL.width },
    { pose: panelPose(34), w: CBV_PANEL.worldWidth, h: CBV_PANEL.worldWidth * CBV_PANEL.height / CBV_PANEL.width }
  ];
  for (const panel of panels) assert.equal(intersects(panel.pose, panel.w, panel.h, eye, CBV_SUBJECT_BOX), false);
});

test("one full width Exit VR sits on the control panel bottom row", () => {
  const layout = circuitButtonLayout(getCircuitPanelButtons(createCircuitVRState("series")));
  const exits = layout.filter((b) => b.id === "exit-vr" || b.label === "Exit VR");
  assert.equal(exits.length, 1);
  assert.equal(exits[0].width, CBV_PANEL.width - 2 * CBV_PANEL.pad);
  const others = layout.filter((b) => b.id !== "exit-vr");
  assert.ok(others.every((b) => b.y + b.height <= exits[0].y));
  assert.ok(exits[0].y + exits[0].height <= CBV_PANEL.height - CBV_PANEL.pad);
});

test("panels are sized to their content", () => {
  const layout = circuitButtonLayout(getCircuitPanelButtons(createCircuitVRState("series")));
  const bottom = Math.max(...layout.map((b) => b.y + b.height));
  assert.ok(bottom >= CBV_PANEL.height * 0.5);
  assert.ok(CBV_PANEL.height - bottom <= CBV_PANEL.pad + 1, "console tail " + (CBV_PANEL.height - bottom));
  const state = createCircuitVRState("series");
  const rec = recordingCanvas(1024, 1024);
  paintCircuitBoard(rec.canvas, state);
  const textBottom = Math.max(...rec.draws.map((d) => d.y + 32));
  assert.ok(textBottom >= rec.canvas.height * 0.5, "board empty half " + textBottom + "/" + rec.canvas.height);
  assert.ok(rec.canvas.height - textBottom <= 120, "board tail " + (rec.canvas.height - textBottom));
});
