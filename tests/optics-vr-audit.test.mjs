import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as B from "../public/optics/vr/op-vr-bench.js";
import * as L from "../public/optics/vr/op-vr-panel-layout.js";
import { paintLayout } from "../public/optics/vr/op-vr-panels.js";
import { effectivePx, recordingCanvas } from "../public/optics/vr/op-vr-text.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const DASH = new RegExp("[\\u2013\\u2014]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");

test("owned optics files have zero banned dashes", () => {
  const files = [
    "study-optics.html",
    "optics/optics-physics.js",
    "optics/optics-render.js",
    "optics/optics-theme.css",
    "optics/optics-ui.js",
    ...readdirSync(new URL("optics/vr/", pub)).map((n) => "optics/vr/" + n)
  ];
  for (const f of files) assert.doesNotMatch(read(f), DASH, f);
});

test("mode buttons use two columns and full labels", () => {
  const con = L.opticsConsoleLayout(B.defaultOpticsState());
  const modes = con.items.filter((it) => String(it.id).startsWith("mode:"));
  assert.equal(modes.length, 6);
  assert.ok(modes.every((it) => it.rect.h >= 112 && it.rect.w >= 180));
  assert.ok(modes.some((it) => it.label === "Convex Lens"));
  assert.ok(modes.some((it) => it.label === "Curved Mirror"));
  assert.ok(modes.some((it) => it.label === "Refraction"));
  assert.ok(modes.some((it) => it.label === "Prism"));
  const xs = new Set(modes.map((it) => it.rect.x));
  assert.equal(xs.size, 2);
});

test("disclaimer is the short 56 px banner and layouts fit", () => {
  assert.ok(L.DISCLAIMER_PX >= 56);
  const state = B.defaultOpticsState();
  const board = L.opticsBoardLayout(state);
  const note = board.items.find((it) => it.id === "disclaimer");
  assert.equal(note.label, "Paraxial Thin-Element Model");
  assert.ok(note.fontPx >= 56);
  for (const mode of ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"]) {
    const con = L.opticsConsoleLayout({ ...state, mode, kind: mode === "mirrors" ? "concave" : "converging" });
    assert.equal(L.undersizedHits(con).length, 0, mode);
    assert.equal(L.overlappingHits(con).length, 0, mode);
    const maxY = Math.max(...con.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(maxY <= L.CON_H, mode + " overflow " + maxY);
  }
});

test("bench and right panel match the audit placement", () => {
  assert.deepEqual([...L.BENCH_POS], [0, 0.42, -1.10]);
  assert.equal(L.BENCH_LEN, 0.88);
  const right = L.panelPose(34);
  assert.ok(Math.abs(Math.hypot(right.x, right.z) - 1.20) < 1e-9);
  assert.equal(right.y, L.panelPose(-34).y);
  assert.match(read("optics/vr/op-vr-scene.js"), /BoxGeometry\(0\.88, 0\.04, 0\.30\)/);
  assert.match(read("optics/vr/op-vr.js"), /panelPose\(34\)/);
  assert.match(read("optics/vr/op-vr.js"), /telemetryRows/);
  assert.match(read("optics/vr/op-vr.js"), /new VRInput\(THREE, renderer, rig/);
});

test("slider painter keeps the label above the track", () => {
  const src = read("optics/vr/op-vr-panels.js");
  assert.match(src, /r\.y \+ 40/);
  assert.match(src, /r\.y \+ 80/);
  assert.match(src, /wrapLabelWords|wrapWithCanvas/);
  assert.doesNotMatch(src, /fitLabel/);
  assert.doesNotMatch(src, /out\.slice\(0, -1\)/);
});

test("button panels use one computed font size and equal column widths", () => {
  const state = B.defaultOpticsState();
  for (const mode of ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"]) {
    const con = L.opticsConsoleLayout({ ...state, mode, kind: mode === "mirrors" ? "concave" : "converging" });
    const board = L.opticsBoardLayout(state);
    const px = L.panelLabelPx(con);
    assert.ok(px >= 56);
    assert.equal(con.labelPx, L.MIN_TEXT);
    assert.ok(L.equalColumnWidths(con), mode + " unequal columns");
    assert.ok(L.equalColumnWidths(board), "board unequal columns");
    const grid = con.items.filter((it) => it.kind === "button" && it.rect.w < L.CON_W - 2 * L.PAD - 1);
    const widths = new Set(grid.map((it) => Math.round(it.rect.w)));
    assert.equal(widths.size, 1, mode + " widths " + [...widths]);
    const src = read("optics/vr/op-vr-panels.js");
    assert.match(src, /panelLabelPx\(layout\)/);
    assert.match(src, /700 " \+ labelPx \+ "px/);
  }
});

test("telemetry labels and values share one size of at least 56 px", () => {
  assert.ok(L.READOUT_PX >= 56);
  const board = L.opticsBoardLayout(B.defaultOpticsState());
  const readout = board.items.find((it) => it.id === "readout");
  assert.equal(readout.fontPx, L.READOUT_PX);
  const rows = [
    { label: "Image distance", value: "26.2 cm" },
    { label: "Magnification", value: "-0.75" },
    { label: "Image type", value: "Real, inverted" },
    { label: "Image type", value: "Virtual, inverted" }
  ];
  for (const row of rows) {
    const fit = L.telemetryRowFit(row.label, row.value, readout.rect.w, L.READOUT_PX);
    assert.equal(fit.labelPx, fit.valuePx);
    assert.ok(fit.labelPx >= 56);
    assert.ok(fit.fits, JSON.stringify(fit));
  }
  const src = read("optics/vr/op-vr-panels.js");
  assert.match(src, /fit\.labelPx|READOUT_PX/);
  assert.doesNotMatch(src, /fillText\([^)]+,\s*[^)]+,\s*[^)]+,\s*[^)]+\)/);
});

test("both panel centers share the same y", () => {
  const left = L.panelPose(-34);
  const right = L.panelPose(34);
  assert.equal(left.y, right.y);
  assert.equal(left.y, L.PANEL_Y);
  assert.match(read("optics/vr/op-vr.js"), /conPose\.y/);
  assert.match(read("optics/vr/op-vr.js"), /boardPose\.y/);
});

test("every panel line fits inside the panel with padding and whole words", () => {
  const state = B.defaultOpticsState();
  const extrasFor = (mode) => ({
    rows: mode === "lenses" || mode === "mirrors"
      ? [
          { label: "Image distance", value: "26.2 cm" },
          { label: "Magnification", value: "-0.75" },
          { label: "Image type", value: "Virtual, inverted" }
        ]
      : mode === "tir"
        ? [
            { label: "Critical angle", value: "41.2 deg" },
            { label: "Exit angle", value: "TIR" }
          ]
        : mode === "dispersion"
          ? [{ label: "Spread", value: "1.25 deg" }]
          : [{ label: "Angle", value: "35.0 deg" }],
    equations: ["1/f = 1/d_o + 1/d_i", "m = -d_i / d_o"],
    disclaimer: ["Paraxial Thin-Element Model"]
  });
  for (const mode of ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"]) {
    for (const equationsOpen of [false, true]) {
      const st = { ...state, mode, kind: mode === "mirrors" ? "concave" : "converging", equationsOpen };
      const extras = extrasFor(mode);
      for (const layout of [L.opticsConsoleLayout(st), L.opticsBoardLayout(st)]) {
        const lines = L.fittedPanelLines(layout, extras);
        assert.ok(lines.length > 0, mode);
        for (const line of lines) {
          assert.ok(line.px >= 56, line.id + " " + line.px);
          assert.ok(line.fits, JSON.stringify(line));
          assert.ok(line.width <= line.maxW, line.text);
          for (const word of line.text.split(/\s+/)) {
            assert.ok(word.length > 0);
            assert.doesNotMatch(word, /\u2026|\.\.\.$/);
          }
        }
      }
    }
  }
  const src = read("optics/vr/op-vr-panels.js");
  assert.match(src, /wrapWithCanvas/);
  assert.match(src, /telemetryRowFit/);
  assert.doesNotMatch(read("optics/vr/op-vr.js"), /createVRPanel/);
});

test("every button label fits inside its button with padding and whole words", () => {
  const state = B.defaultOpticsState();
  const modes = ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"];
  for (const mode of modes) {
    for (const equationsOpen of [false, true]) {
      const st = {
        ...state,
        mode,
        kind: mode === "mirrors" ? "concave" : "converging",
        equationsOpen
      };
      for (const layout of [L.opticsConsoleLayout(st), L.opticsBoardLayout(st)]) {
        const px = L.panelLabelPx(layout);
        assert.ok(px >= 56, mode + " label px " + px);
        const bad = L.unfitButtonLabels(layout, px);
        assert.equal(bad.length, 0, mode + " " + JSON.stringify(bad));
        for (const it of layout.items) {
          if (it.kind !== "button" && it.kind !== "slider") continue;
          const label = it.kind === "slider" ? String(it.label) + " 00.0" : String(it.label || "");
          const maxW = L.buttonTextWidth(it.rect);
          assert.ok(it.rect.w >= L.MIN_HIT && it.rect.h >= L.MIN_HIT, it.id);
          const wrapped = L.wrapLabelWords(label, maxW, px);
          assert.equal(wrapped.lines.join(" "), label.trim().replace(/\s+/g, " "), it.id);
          for (const line of wrapped.lines) {
            assert.ok(L.measureLabelWidth(line, px) <= maxW, it.id + " " + line);
            for (const word of line.split(/\s+/)) {
              assert.ok(label.split(/\s+/).includes(word), "partial word " + word);
            }
          }
        }
      }
    }
  }
});

test("runtime fillText stays at least 56 effective px on each panel", () => {
  const state = B.defaultOpticsState();
  const extras = {
    rows: [
      { label: "Image distance", value: "26.2 cm" },
      { label: "Magnification", value: "-0.75" },
      { label: "Image type", value: "Real, inverted" }
    ],
    equations: ["1/f = 1/d_o + 1/d_i", "m = -d_i / d_o"],
    disclaimer: ["Paraxial Thin-Element Model"]
  };
  const con = recordingCanvas(L.CON_W, L.CON_H);
  paintLayout(con.canvas, L.opticsConsoleLayout(state));
  const board = recordingCanvas(L.BOARD_W, L.BOARD_H);
  paintLayout(board.canvas, L.opticsBoardLayout(state), extras);
  for (const [name, rec] of [["console", con], ["board", board]]) {
    assert.ok(rec.draws.length > 0, name + " drew no text");
    const min = Math.min(...rec.draws.map((d) => effectivePx(d.drawnPx, L.PANEL_WORLD_W, rec.canvas.width)));
    assert.ok(min >= 56, name + " min effective px " + min);
    const sizes = new Set(rec.draws.map((d) => Math.round(d.drawnPx)));
    assert.equal(sizes.size, 1, name + " fonts " + [...sizes]);
  }
});
