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
    assert.ok(maxY <= con.h, mode + " overflow " + maxY);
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
  const state = F.defaultInductionState();
  for (const mode of ["faraday", "motor", "generator"]) {
    const con = L.inductionConsoleLayout({ ...state, mode });
    const sliders = con.items.filter((it) => it.kind === "slider");
    assert.equal(sliders.length, 2, mode);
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
      assert.equal(Math.round(row[0].rect.h), Math.round(row[1].rect.h), mode);
    }
    const maxY = Math.max(...con.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(maxY + L.PAD <= con.h, mode + " overflow " + maxY);
  }
});

test("telemetry board height follows its content", () => {
  const closed = L.inductionBoardLayout(F.defaultInductionState());
  const open = L.inductionBoardLayout({ ...F.defaultInductionState(), equationsOpen: true });
  const closedBottom = Math.max(...closed.items.map((it) => it.rect.y + it.rect.h));
  assert.equal(closed.h, closedBottom + L.PAD);
  assert.ok(closed.h < 1000, "closed board still tall " + closed.h);
  assert.ok(open.h > closed.h);
  const disclaimer = closed.items.find((it) => it.id === "disclaimer");
  const eq = closed.items.find((it) => it.id === "eqToggle");
  assert.ok(disclaimer.rect.y <= eq.rect.y + eq.rect.h + L.GAP + 1);
});

test("runtime text and control rects do not overlap and fillText fits its cell", () => {
  const state = F.defaultInductionState();
  const extras = {
    rows: [
      { label: "Position", value: "-8.0 cm" },
      { label: "Speed", value: "0.00 m/s" },
      { label: "EMF", value: "0.00 mV" }
    ],
    equations: ["emf = -d(N Phi)/dt", "tau = N I A B sin(theta)"],
    disclaimer: ["Point-dipole magnet model"]
  };
  for (const mode of ["faraday", "motor", "generator"]) {
    for (const equationsOpen of [false, true]) {
      const st = { ...state, mode, equationsOpen };
      for (const layout of [L.inductionConsoleLayout(st), L.inductionBoardLayout(st)]) {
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
          assert.ok(texts[i].x >= cell.rect.x - 1, mode + " " + texts[i].text);
          assert.ok(texts[i].x + texts[i].w <= cell.rect.x + cell.rect.w + 1, mode + " " + texts[i].text);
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
  const exit = L.inductionConsoleLayout(F.defaultInductionState()).items.find((it) => it.id === "exit");
  assert.ok(exit);
  assert.equal(exit.label, "Exit VR");
  assert.match(read("induction-motors/vr/im-vr.js"), /id === "exit"/);
  assert.match(read("induction-motors/vr/im-vr.js"), /session\.exitVR\(\)/);
  const paint = read("induction-motors/vr/im-vr-panels.js");
  assert.match(paint, /#2A1B18/);
  assert.match(paint, /#D55E00/);
  assert.match(paint, /#F4EFE6/);
  assert.match(paint, /it\.exit \? 3/);
});

test("buttons are at least 112 px tall at the standard panel scale", () => {
  const state = F.defaultInductionState();
  for (const mode of ["faraday", "motor", "generator"]) {
    const con = L.inductionConsoleLayout({ ...state, mode });
    for (const it of con.items) {
      if (it.kind !== "button" && it.kind !== "slider") continue;
      assert.ok(L.standardHitPx(it.rect.h, L.PANEL_WORLD_W, L.CON_W) >= 112 - 1e-6, mode + " " + it.id);
    }
  }
  const board = L.inductionBoardLayout(state);
  for (const it of board.items) {
    if (it.kind !== "button") continue;
    assert.ok(L.standardHitPx(it.rect.h, L.PANEL_WORLD_W, L.BOARD_W) >= 112 - 1e-6, it.id);
  }
});

test("both panels stay fully inside the 1280x800 and 1832x1920 preview frames", () => {
  const cam = { x: 0, y: L.EYE_Y, z: L.PREVIEW_CAMERA_Z };
  const board = L.inductionBoardLayout(F.defaultInductionState());
  const panels = [
    { pose: L.panelPose(-34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_W * board.h / L.BOARD_W },
    { pose: L.panelPose(34), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_W * L.inductionConsoleLayout(F.defaultInductionState()).h / L.CON_W }
  ];
  for (const [width, height] of [[1280, 800], [1832, 1920]]) {
    for (const panel of panels) {
      assert.ok(projectedInside(panel.pose, panel.w, panel.h, cam, L.PREVIEW_FOV, width, height), width + "x" + height);
    }
  }
  assert.equal(L.PANEL_RADIUS, 1.20);
  assert.match(read("induction-motors/vr/im-vr.js"), /PREVIEW_CAMERA_Z/);
});

test("page exposes a Reset label and 14 px mobile toolbar type", () => {
  assert.match(read("study-induction-motors.html"), />Reset</);
  assert.match(read("induction-motors/induction-theme.css"), /font-size: 14px; min-width: 0/);
});
