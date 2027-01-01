// Runtime fillText screening for Gas Thermo VR panels.
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../public/gas-thermo/vr/gt-vr-panel-layout.js";
import { drawConsole, drawBoard } from "../public/gas-thermo/vr/gt-vr-panels.js";
import { recordingCanvas, parseFontPx } from "../public/gas-thermo/vr/gt-vr-text.js";

const rows = [
  { label: "Ideal pressure", value: "101.3 kPa" },
  { label: "Temperature", value: "300 K" },
  { label: "Volume", value: "2.00 L" }
];

function boardState() {
  return { rows, plot: "mb", bins: [1, 2, 3, 1], gasId: "n2", piston: "isothermal" };
}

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
  const layout = L.boardLayout();
  const rec = recordingCanvas(layout.width, layout.height);
  drawBoard(rec.canvas, boardState());
  for (const row of rows) {
    const label = rec.draws.find((d) => d.text === row.label);
    const value = rec.draws.find((d) => d.text === row.value);
    assert.ok(label && value, row.label);
    assert.ok(Math.abs(label.y - value.y) <= 2, row.label + " " + label.y + " " + value.y);
  }
});

test("button labels use one font px in equal width cells", () => {
  const layout = L.consoleLayout();
  const rec = recordingCanvas(layout.width, layout.height);
  drawConsole(rec.canvas, boardState(), null);
  const grid = layout.buttons.filter((b) => !b.exit);
  const widths = new Set(grid.map((b) => Math.round(b.w)));
  assert.equal(widths.size, 1, "widths " + [...widths]);
  const fonts = new Set();
  for (const btn of layout.buttons) {
    const draw = rec.draws.find((d) => d.text === btn.label);
    assert.ok(draw, "missing " + btn.label);
    fonts.add(parseFontPx(draw.font));
  }
  assert.equal(fonts.size, 1, "fonts " + [...fonts]);
});

test("panel world bounds do not intersect the subject", () => {
  const eye = { x: 0, y: 1.2, z: L.PREVIEW_CAMERA_Z };
  const panels = [
    { pose: L.panelPose(-34), w: L.BOARD_WORLD_W, h: L.BOARD_WORLD_H },
    { pose: L.panelPose(34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_H }
  ];
  for (const panel of panels) assert.equal(intersects(panel.pose, panel.w, panel.h, eye, L.SUBJECT_BOX), false);
});

test("one full width Exit VR sits on the control panel bottom row", () => {
  const layout = L.consoleLayout();
  const exits = layout.buttons.filter((b) => b.id === "exit" || b.label === "Exit VR");
  assert.equal(exits.length, 1);
  assert.equal(exits[0].w, L.CON_W - 2 * L.PAD);
  const others = layout.buttons.filter((b) => b.id !== "exit");
  assert.ok(others.every((b) => b.y + b.h <= exits[0].y));
  assert.equal(L.boardLayout().buttons.filter((b) => b.label === "Exit VR").length, 0);
});

test("panels are sized to their content", () => {
  const con = L.consoleLayout();
  const board = L.boardLayout();
  const conBottom = Math.max(...con.buttons.map((b) => b.y + b.h), con.title.y + con.title.h);
  const boardBottom = Math.max(...board.buttons.map((b) => b.y + b.h));
  assert.ok(conBottom >= con.height * 0.5);
  assert.ok(boardBottom >= board.height * 0.5);
  assert.ok(con.height - conBottom <= L.PAD + 1, "console tail " + (con.height - conBottom));
  assert.ok(board.height - boardBottom <= L.PAD + 1, "board tail " + (board.height - boardBottom));
});
