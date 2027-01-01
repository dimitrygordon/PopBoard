// Runtime fillText screening for Induction and Motors VR panels.
import test from "node:test";
import assert from "node:assert/strict";
import * as F from "../public/induction-motors/vr/im-vr-faraday.js";
import * as L from "../public/induction-motors/vr/im-vr-panel-layout.js";
import { paintLayout } from "../public/induction-motors/vr/im-vr-panels.js";
import { recordingCanvas, parseFontPx } from "../public/induction-motors/vr/im-vr-text.js";

const rows = [
  { label: "Position", value: "-8.0 cm" },
  { label: "Speed", value: "0.00 m/s" },
  { label: "EMF", value: "1.20 mV" }
];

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
  const state = F.defaultInductionState();
  const layout = L.inductionBoardLayout(state);
  const rec = recordingCanvas(layout.w, layout.h);
  paintLayout(rec.canvas, layout, { rows, disclaimer: ["Point-dipole magnet model"] });
  for (const row of rows) {
    const label = rec.draws.find((d) => d.text === row.label);
    const value = rec.draws.find((d) => d.text === row.value);
    assert.ok(label && value, row.label);
    assert.ok(Math.abs(label.y - value.y) <= 2, row.label + " " + label.y + " " + value.y);
  }
});

test("button labels use one font px in equal width cells", () => {
  const state = F.defaultInductionState();
  for (const mode of ["faraday", "motor", "generator"]) {
    const layout = L.inductionConsoleLayout({ ...state, mode });
    const rec = recordingCanvas(layout.w, layout.h);
    paintLayout(rec.canvas, layout);
    const buttons = layout.items.filter((it) => it.kind === "button");
    const grid = buttons.filter((it) => it.rect.w < layout.w - 2 * L.PAD - 1);
    const widths = new Set(grid.map((it) => Math.round(it.rect.w)));
    assert.equal(widths.size, 1, mode + " widths " + [...widths]);
    const fonts = new Set();
    for (const btn of buttons) {
      const draw = rec.draws.find((d) => d.text === btn.label);
      assert.ok(draw, mode + " missing " + btn.label);
      fonts.add(parseFontPx(draw.font));
    }
    assert.equal(fonts.size, 1, mode + " fonts " + [...fonts]);
  }
});

test("panel world bounds do not intersect the subject", () => {
  const state = F.defaultInductionState();
  const con = L.inductionConsoleLayout(state);
  const board = L.inductionBoardLayout(state);
  const eye = { x: 0, y: L.EYE_Y, z: L.PREVIEW_CAMERA_Z };
  const panels = [
    { pose: L.panelPose(-34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_W * board.h / board.w },
    { pose: L.panelPose(34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_W * con.h / con.w }
  ];
  for (const panel of panels) assert.equal(intersects(panel.pose, panel.w, panel.h, eye, L.SUBJECT_BOX), false);
});

test("one full width Exit VR sits on the control panel bottom row", () => {
  const layout = L.inductionConsoleLayout(F.defaultInductionState());
  const exits = layout.items.filter((it) => it.id === "exit" || it.label === "Exit VR");
  assert.equal(exits.length, 1);
  assert.equal(exits[0].rect.w, L.CON_W - 2 * L.PAD);
  const others = layout.items.filter((it) => (it.kind === "button" || it.kind === "slider") && it.id !== "exit");
  assert.ok(others.every((it) => it.rect.y + it.rect.h <= exits[0].rect.y));
  assert.equal(L.inductionBoardLayout(F.defaultInductionState()).items.filter((it) => it.label === "Exit VR").length, 0);
});

test("panels are sized to their content", () => {
  const state = F.defaultInductionState();
  for (const layout of [L.inductionConsoleLayout(state), L.inductionBoardLayout(state)]) {
    const bottom = Math.max(...layout.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(bottom >= layout.h * 0.5, "empty half panel " + bottom + "/" + layout.h);
    assert.ok(layout.h - bottom <= L.PAD + 1, "unused tail " + (layout.h - bottom));
  }
});
