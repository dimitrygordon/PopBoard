// Runtime fillText screening for Harmonics VR panels.
import test from "node:test";
import assert from "node:assert/strict";
import * as L from "../public/harmonics/vr/hm-vr-panel-layout.js";
import * as M from "../public/harmonics/vr/hm-vr-model.js";
import { paintLayout } from "../public/harmonics/vr/hm-vr-panels.js";
import { recordingCanvas, parseFontPx } from "../public/harmonics/vr/hm-vr-text.js";

const rows = [
  { label: "Wave speed", value: "100.0 m/s" },
  { label: "Frequency", value: "50.0 Hz" },
  { label: "Wavelength", value: "2.00 m" }
];

function paintBoard() {
  const state = M.defaultHarmonicsState();
  const layout = L.harmonicsBoardLayout(state);
  const rec = recordingCanvas(layout.w, layout.h);
  paintLayout(rec.canvas, layout, { rows, disclaimer: ["Slow-motion visual: motion slowed to 0.9 Hz"] });
  return { state, layout, rec };
}

function paintConsole(mode = "string") {
  const state = { ...M.defaultHarmonicsState(), mode };
  const layout = L.harmonicsConsoleLayout(state);
  const rec = recordingCanvas(layout.w, layout.h);
  paintLayout(rec.canvas, layout);
  return { state, layout, rec };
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
  const { rec } = paintBoard();
  for (const row of rows) {
    const value = rec.draws.find((d) => d.text === row.value);
    const label = rec.draws.find((d) => row.label === d.text || row.label.startsWith(d.text + " "));
    assert.ok(label && value, row.label);
    assert.ok(Math.abs(label.y - value.y) <= 2, row.label + " " + label.y + " " + value.y);
  }
});

test("button labels use one font px in equal width cells", () => {
  for (const mode of ["string", "air", "timbre"]) {
    const { layout, rec } = paintConsole(mode);
    const buttons = layout.items.filter((it) => it.kind === "button" || it.kind === "slider");
    const grid = buttons.filter((it) => !it.exit);
    const widths = new Set(grid.map((it) => Math.round(it.rect.w)));
    assert.equal(widths.size, 1, mode + " widths " + [...widths]);
    const fonts = new Set();
    for (const btn of buttons) {
      const draw = rec.draws.find((d) => d.text === btn.label || d.text.startsWith(btn.label));
      assert.ok(draw, mode + " missing " + btn.label);
      fonts.add(parseFontPx(draw.font));
    }
    assert.equal(fonts.size, 1, mode + " fonts " + [...fonts]);
  }
});

test("panel world bounds do not intersect the subject", () => {
  const state = M.defaultHarmonicsState();
  const con = L.harmonicsConsoleLayout(state);
  const board = L.harmonicsBoardLayout(state);
  const eye = { x: 0, y: 1.22, z: L.PREVIEW_CAMERA_Z };
  const panels = [
    { pose: L.panelPose(-34), w: L.BOARD_WORLD_W, h: L.BOARD_WORLD_W * board.h / board.w },
    { pose: L.panelPose(34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_W * con.h / con.w }
  ];
  for (const panel of panels) {
    assert.equal(intersects(panel.pose, panel.w, panel.h, eye, L.SUBJECT_BOX), false);
  }
});

test("one full width Exit VR sits on the control panel bottom row", () => {
  const { layout } = paintConsole("string");
  const exits = layout.items.filter((it) => it.id === "exit" || it.label === "Exit VR");
  assert.equal(exits.length, 1);
  const exit = exits[0];
  assert.equal(exit.rect.w, L.CON_W - 2 * L.PAD);
  const others = layout.items.filter((it) => (it.kind === "button" || it.kind === "slider") && it.id !== "exit");
  assert.ok(others.every((it) => it.rect.y + it.rect.h <= exit.rect.y));
  const board = L.harmonicsBoardLayout(M.defaultHarmonicsState());
  assert.equal(board.items.filter((it) => it.label === "Exit VR").length, 0);
});

test("panels are sized to their content", () => {
  const state = M.defaultHarmonicsState();
  for (const layout of [L.harmonicsConsoleLayout(state), L.harmonicsBoardLayout(state)]) {
    const bottom = Math.max(...layout.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(bottom >= layout.h * 0.5, "empty half panel " + bottom + "/" + layout.h);
    assert.ok(layout.h - bottom <= L.PAD + 1, "unused tail " + (layout.h - bottom));
  }
});
