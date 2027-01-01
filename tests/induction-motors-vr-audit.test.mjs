import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as F from "../public/induction-motors/vr/im-vr-faraday.js";
import * as L from "../public/induction-motors/vr/im-vr-panel-layout.js";
import { paintLayout } from "../public/induction-motors/vr/im-vr-panels.js";
import { effectivePx, recordingCanvas } from "../public/induction-motors/vr/im-vr-text.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const DASH = new RegExp("[\\u2013\\u2014]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");

test("owned induction files have zero banned dashes", () => {
  const files = [
    "study-induction-motors.html",
    "induction-motors/induction-physics.js",
    "induction-motors/induction-render.js",
    "induction-motors/induction-theme.css",
    "induction-motors/induction-ui.js",
    ...readdirSync(new URL("induction-motors/vr/", pub)).map((n) => "induction-motors/vr/" + n)
  ];
  for (const f of files) assert.doesNotMatch(read(f), DASH, f);
});

test("disclaimer meets 56 px and panels sit on the clearance arc", () => {
  assert.ok(L.DISCLAIMER_PX >= 56);
  const board = L.inductionBoardLayout(F.defaultInductionState());
  const note = board.items.find((it) => it.id === "disclaimer");
  assert.ok(note.fontPx >= 56);
  const left = L.panelPose(-34);
  const right = L.panelPose(34);
  assert.ok(Math.abs(Math.hypot(left.x, left.z) - 1.20) < 1e-9);
  assert.equal(left.y, right.y);
  assert.equal(left.y, L.PANEL_Y);
  assert.match(read("induction-motors/vr/im-vr-scene.js"), /BoxGeometry\(0\.76, 0\.05, 0\.36\)/);
  assert.match(read("induction-motors/vr/im-vr.js"), /panelPose\(34\)/);
  assert.match(read("induction-motors/vr/im-vr.js"), /panelPose\(-34\)/);
  assert.match(read("induction-motors/vr/im-vr.js"), /telemetryRows/);
  assert.match(read("induction-motors/vr/im-vr.js"), /new VRInput\(THREE, renderer, rig/);
});

test("button panels use one font size, equal columns, and fitting labels", () => {
  const state = F.defaultInductionState();
  for (const mode of ["faraday", "motor", "generator"]) {
    const con = L.inductionConsoleLayout({ ...state, mode });
    assert.ok(L.panelLabelPx(con) >= 56);
    assert.ok(L.equalColumnWidths(con), mode);
    assert.equal(L.unfitButtonLabels(con).length, 0, mode);
    const grid = con.items.filter((it) => it.kind === "button" && it.rect.w < L.CON_W - 2 * L.PAD - 1);
    assert.equal(new Set(grid.map((it) => Math.round(it.rect.w))).size, 1, mode);
  }
  assert.doesNotMatch(read("induction-motors/vr/im-vr-panels.js"), /fitLabel/);
  assert.match(read("induction-motors/vr/im-vr-panels.js"), /wrapLabelWords|wrapWithCanvas/);
});

test("telemetry labels and values share 56 px and fit", () => {
  assert.ok(L.READOUT_PX >= 56);
  const board = L.inductionBoardLayout(F.defaultInductionState());
  const readout = board.items.find((it) => it.id === "readout");
  const rows = [
    { label: "Position", value: "-8.0 cm" },
    { label: "Speed", value: "0.00 m/s" },
    { label: "EMF", value: "0.00 mV" }
  ];
  for (const row of rows) {
    const fit = L.telemetryRowFit(row.label, row.value, readout.rect.w, L.READOUT_PX);
    assert.equal(fit.labelPx, fit.valuePx);
    assert.ok(fit.fits);
  }
});

test("console layouts still fit", () => {
  const state = F.defaultInductionState();
  for (const mode of ["faraday", "motor", "generator"]) {
    const con = L.inductionConsoleLayout({ ...state, mode });
    assert.equal(L.undersizedHits(con).length, 0, mode);
    assert.equal(L.overlappingHits(con).length, 0, mode);
    const maxY = Math.max(...con.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(maxY <= L.CON_H, mode + " overflow " + maxY);
  }
});

test("runtime fillText stays at least 56 effective px on each panel", () => {
  const state = F.defaultInductionState();
  const con = recordingCanvas(L.CON_W, L.CON_H);
  paintLayout(con.canvas, L.inductionConsoleLayout(state));
  const board = recordingCanvas(L.BOARD_W, L.BOARD_H);
  paintLayout(board.canvas, L.inductionBoardLayout(state), {
    rows: [
      { label: "Position", value: "-8.0 cm" },
      { label: "Speed", value: "0.00 m/s" },
      { label: "EMF", value: "0.00 mV" }
    ],
    equations: ["emf = N dPhi / dt"],
    disclaimer: ["Point-dipole magnet model"]
  });
  for (const [name, rec] of [["console", con], ["board", board]]) {
    assert.ok(rec.draws.length > 0, name + " drew no text");
    const min = Math.min(...rec.draws.map((d) => effectivePx(d.drawnPx, L.PANEL_WORLD_W, rec.canvas.width)));
    assert.ok(min >= 56, name + " min effective px " + min);
    const sizes = new Set(rec.draws.map((d) => Math.round(d.drawnPx)));
    assert.equal(sizes.size, 1, name + " fonts " + [...sizes]);
  }
});

test("page exposes a Reset label and 14 px mobile toolbar type", () => {
  assert.match(read("study-induction-motors.html"), />Reset</);
  assert.match(read("induction-motors/induction-theme.css"), /font-size: 14px; min-width: 0/);
});
