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
    assert.ok(maxY <= con.h, mode + " overflow " + maxY);
  }
});

test("bench and right panel match the audit placement", () => {
  assert.deepEqual([...L.BENCH_POS], [0, 0.42, -1.50]);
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
  assert.match(src, /r\.y \+ 18 \+ labelPx \/ 2/);
  assert.match(src, /r\.y \+ r\.h - 40/);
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

function ownerCell(layout, rect) {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  return layout.items.find((it) => {
    const r = it.rect;
    return cx >= r.x && cx <= r.x + r.w && cy >= r.y && cy <= r.y + r.h;
  }) || null;
}

test("console sliders are full width rows and the button grid has no holes", () => {
  const state = B.defaultOpticsState();
  for (const mode of ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"]) {
    const con = L.opticsConsoleLayout({ ...state, mode, kind: mode === "mirrors" ? "concave" : "converging" });
    const sliders = con.items.filter((it) => it.kind === "slider");
    assert.ok(sliders.length >= 1, mode);
    for (const slider of sliders) {
      assert.equal(slider.rect.w, L.CON_W - 2 * L.PAD, mode + " " + slider.id);
      assert.ok(slider.rect.h >= L.SLIDER_H, mode + " " + slider.id);
    }
    const buttons = con.items.filter((it) => it.kind === "button" && it.rect.w < L.CON_W - 2 * L.PAD - 1);
    const rows = new Map();
    for (const btn of buttons) {
      const key = Math.round(btn.rect.y);
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push(btn);
    }
    for (const [y, row] of rows) {
      assert.equal(row.length, 2, mode + " hole at y " + y);
      assert.equal(Math.round(row[0].rect.w), Math.round(row[1].rect.w), mode);
    }
    const maxY = Math.max(...con.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(maxY + L.PAD <= con.h, mode + " overflow " + maxY);
  }
});

test("telemetry board height follows its content", () => {
  const closed = L.opticsBoardLayout(B.defaultOpticsState());
  const open = L.opticsBoardLayout({ ...B.defaultOpticsState(), equationsOpen: true });
  const closedBottom = Math.max(...closed.items.map((it) => it.rect.y + it.rect.h));
  const openBottom = Math.max(...open.items.map((it) => it.rect.y + it.rect.h));
  assert.equal(closed.h, closedBottom + L.PAD);
  assert.equal(open.h, openBottom + L.PAD);
  assert.ok(closed.h < 1000, "closed board still tall " + closed.h);
  const disclaimer = closed.items.find((it) => it.id === "disclaimer");
  const eq = closed.items.find((it) => it.id === "eqToggle");
  assert.ok(disclaimer.rect.y <= eq.rect.y + eq.rect.h + L.GAP + 1);
});

test("runtime text and control rects do not overlap and fillText fits its cell", () => {
  const state = B.defaultOpticsState();
  const extrasFor = (mode) => ({
    rows: mode === "lenses" || mode === "mirrors"
      ? [
          { label: "Image distance", value: "26.2 cm" },
          { label: "Magnification", value: "-0.75" },
          { label: "Image type", value: "Real, inverted" }
        ]
      : [{ label: "Angle", value: "35.0 deg" }],
    equations: ["1/f = 1/d_o + 1/d_i", "m = -d_i / d_o"],
    disclaimer: ["Paraxial Thin-Element Model"]
  });
  for (const mode of ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"]) {
    for (const equationsOpen of [false, true]) {
      const st = { ...state, mode, kind: mode === "mirrors" ? "concave" : "converging", equationsOpen };
      const extras = extrasFor(mode);
      for (const layout of [L.opticsConsoleLayout(st), L.opticsBoardLayout(st)]) {
        const rec = recordingCanvas(layout.w, layout.h);
        paintLayout(rec.canvas, layout, extras);
        const controls = layout.items.filter((it) => it.kind === "button" || it.kind === "slider").map((it) => ({ id: it.id, ...it.rect }));
        for (let i = 0; i < controls.length; i++) {
          for (let j = i + 1; j < controls.length; j++) {
            assert.equal(overlaps(controls[i], controls[j]), false, mode + " " + controls[i].id + " overlaps " + controls[j].id);
          }
        }
        const texts = rec.draws.map(textRect);
        for (let i = 0; i < texts.length; i++) {
          for (let j = i + 1; j < texts.length; j++) {
            assert.equal(overlaps(texts[i], texts[j]), false, mode + " text overlap " + texts[i].text + " / " + texts[j].text);
          }
          const cell = ownerCell(layout, texts[i]);
          assert.ok(cell, mode + " text has no cell: " + texts[i].text);
          const pad = cell.kind === "button" || cell.kind === "slider" ? L.LABEL_PAD : 0;
          assert.ok(texts[i].w <= cell.rect.w - 2 * pad + 0.5, mode + " " + texts[i].text + " wider than " + cell.id);
          assert.ok(texts[i].x >= cell.rect.x - 1, mode + " " + texts[i].text + " left of " + cell.id);
          assert.ok(texts[i].x + texts[i].w <= cell.rect.x + cell.rect.w + 1, mode + " " + texts[i].text + " right of " + cell.id);
          assert.ok(texts[i].y >= cell.rect.y - 1, mode + " " + texts[i].text + " above " + cell.id);
          assert.ok(texts[i].y + texts[i].h <= cell.rect.y + cell.rect.h + 1, mode + " " + texts[i].text + " below " + cell.id);
          for (const control of controls) {
            if (control.id === cell.id) continue;
            assert.equal(overlaps(texts[i], control), false, mode + " " + texts[i].text + " overlaps " + control.id);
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
  const conLayout = L.opticsConsoleLayout(B.defaultOpticsState());
  const con = recordingCanvas(conLayout.w, conLayout.h);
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

function panelCorners(pose, worldW, worldH, eye) {
  const dx = eye.x - pose.x;
  const dz = eye.z - pose.z;
  const len = Math.hypot(dx, dz) || 1;
  const wx = dz / len;
  const wz = -dx / len;
  const hw = worldW / 2;
  const hh = worldH / 2;
  return [
    { x: pose.x - hw * wx, y: pose.y + hh, z: pose.z - hw * wz },
    { x: pose.x + hw * wx, y: pose.y + hh, z: pose.z + hw * wz },
    { x: pose.x + hw * wx, y: pose.y - hh, z: pose.z + hw * wz },
    { x: pose.x - hw * wx, y: pose.y - hh, z: pose.z - hw * wz }
  ];
}

function projectedInside(pose, worldW, worldH, cam, fov, width, height) {
  const tanV = Math.tan(fov * Math.PI / 360);
  const tanH = tanV * (width / height);
  return panelCorners(pose, worldW, worldH, cam).every((point) => {
    const depth = cam.z - point.z;
    const x = (((point.x - cam.x) / depth) / tanH + 1) / 2 * width;
    const y = (1 - ((point.y - cam.y) / depth) / tanV) / 2 * height;
    return depth > 0.05 && x >= 4 && x <= width - 4 && y >= 4 && y <= height - 4;
  });
}

test("in-world Exit VR button exists and calls the shared exit API", () => {
  const exit = L.opticsConsoleLayout(B.defaultOpticsState()).items.find((it) => it.id === "exit");
  assert.ok(exit);
  assert.equal(exit.label, "Exit VR");
  assert.match(read("optics/vr/op-vr.js"), /id === "exit"/);
  assert.match(read("optics/vr/op-vr.js"), /session\.exitVR\(\)/);
  const paint = read("optics/vr/op-vr-panels.js");
  assert.match(paint, /#2A1B18/);
  assert.match(paint, /#D55E00/);
  assert.match(paint, /#F4EFE6/);
  assert.match(paint, /it\.exit \? 3/);
});

test("buttons are at least 112 px tall at the standard panel scale", () => {
  const state = B.defaultOpticsState();
  for (const mode of ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"]) {
    const con = L.opticsConsoleLayout({ ...state, mode, kind: mode === "mirrors" ? "concave" : "converging" });
    for (const it of con.items) {
      if (it.kind !== "button" && it.kind !== "slider") continue;
      assert.ok(L.standardHitPx(it.rect.h, L.PANEL_WORLD_W, L.CON_W) >= 112 - 1e-6, mode + " " + it.id);
    }
  }
  const board = L.opticsBoardLayout(state);
  for (const it of board.items) {
    if (it.kind !== "button") continue;
    assert.ok(L.standardHitPx(it.rect.h, L.PANEL_WORLD_W, L.BOARD_W) >= 112 - 1e-6, it.id);
  }
});

test("both panels stay fully inside the 1280x800 and 1832x1920 preview frames", () => {
  const cam = { x: 0, y: L.EYE_Y, z: L.PREVIEW_CAMERA_Z };
  const board = L.opticsBoardLayout(B.defaultOpticsState());
  const panels = [
    { pose: L.panelPose(-34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_W * board.h / L.BOARD_W },
    { pose: L.panelPose(34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_W * L.opticsConsoleLayout(B.defaultOpticsState()).h / L.CON_W }
  ];
  for (const [width, height] of [[1280, 800], [1832, 1920]]) {
    for (const panel of panels) {
      assert.ok(projectedInside(panel.pose, panel.w, panel.h, cam, L.PREVIEW_FOV, width, height), width + "x" + height);
    }
  }
  assert.equal(L.PANEL_RADIUS, 1.20);
  assert.match(read("optics/vr/op-vr.js"), /PREVIEW_CAMERA_Z/);
});
