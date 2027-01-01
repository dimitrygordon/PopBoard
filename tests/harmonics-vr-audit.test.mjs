import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as L from "../public/harmonics/vr/hm-vr-panel-layout.js";
import * as M from "../public/harmonics/vr/hm-vr-model.js";
import { paintLayout } from "../public/harmonics/vr/hm-vr-panels.js";
import { effectivePx, recordingCanvas } from "../public/harmonics/vr/hm-vr-text.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const DASH = new RegExp("[\\u2013\\u2014]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");

test("owned harmonics files have zero banned dashes", () => {
  const files = [
    "study-harmonics.html",
    ...readdirSync(new URL("harmonics/vr/", pub)).map((n) => "harmonics/vr/" + n)
  ];
  for (const f of files) assert.doesNotMatch(read(f), DASH, f);
});

test("VRInput is parented to the comfort rig", () => {
  const src = read("harmonics/vr/hm-vr.js");
  assert.match(src, /new VRInput\(THREE, renderer, rig/);
});

test("disclaimer and titles meet the 56 px Quest floor", () => {
  assert.ok(L.DISCLAIMER_PX >= 56);
  assert.ok(L.TITLE_PX >= 68);
  const board = L.harmonicsBoardLayout(M.defaultHarmonicsState());
  const note = board.items.find((it) => it.id === "disclaimer");
  assert.ok(note.fontPx >= 56);
  assert.match(note.label, /0\.9 Hz/);
});

test("panels sit on the 1.20 m arc at plus and minus 34 deg", () => {
  const left = L.panelPose(-34);
  const right = L.panelPose(34);
  assert.ok(Math.abs(Math.hypot(left.x, left.z) - 1.20) < 1e-9);
  assert.ok(Math.abs(Math.hypot(right.x, right.z) - 1.20) < 1e-9);
  assert.equal(left.y, right.y);
  assert.equal(L.BENCH_SIZE[0], 0.74);
  const scene = read("harmonics/vr/hm-vr-scene.js");
  assert.match(scene, /BoxGeometry\(0\.74, 0\.05, 0\.22\)/);
  assert.match(scene, /hm-string|wave\.mesh/);
  const wave = read("harmonics/vr/hm-vr-wave.js");
  assert.match(wave, /STRING_SPAN = 0\.56/);
  assert.match(wave, /MeshBasicMaterial/);
  const vr = read("harmonics/vr/hm-vr.js");
  assert.match(vr, /panelPose\(34\)/);
  assert.match(vr, /panelPose\(-34\)/);
  assert.match(vr, /telemetryRows/);
  assert.match(vr, /faceEyeYaw/);
  assert.match(vr, /rotation\.x = 0/);
  assert.match(vr, /PANEL_WORLD_H/);
});

test("console layouts still fit and keep 112 px hits", () => {
  const state = M.defaultHarmonicsState();
  for (const mode of ["string", "air", "timbre"]) {
    const con = L.harmonicsConsoleLayout({ ...state, mode, harmonics: M.PRESETS.string.slice() });
    assert.equal(L.undersizedHits(con).length, 0, mode);
    assert.equal(L.overlappingHits(con).length, 0, mode);
    const maxY = Math.max(...con.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(maxY <= con.h, mode + " overflow " + maxY);
  }
});

test("button panels use one font size, equal columns, and fitting labels", () => {
  const state = M.defaultHarmonicsState();
  for (const mode of ["string", "air", "timbre"]) {
    const con = L.harmonicsConsoleLayout({ ...state, mode, harmonics: M.PRESETS.string.slice() });
    assert.ok(L.panelLabelPx(con) >= 56, mode);
    assert.ok(L.equalColumnWidths(con), mode);
    assert.equal(L.unfitButtonLabels(con).length, 0, mode + " " + JSON.stringify(L.unfitButtonLabels(con)));
    const hits = con.items.filter((it) => (it.kind === "button" || it.kind === "slider") && !it.exit);
    assert.equal(hits.length % 2, 0, mode);
    const rows = new Map();
    for (const it of hits) {
      const key = Math.round(it.rect.y);
      rows.set(key, (rows.get(key) || 0) + 1);
    }
    for (const count of rows.values()) assert.equal(count, 2, mode);
    const exit = con.items.find((it) => it.id === "exit");
    assert.equal(exit.rect.w, L.CON_W - 2 * L.PAD);
  }
  const src = read("harmonics/vr/hm-vr-panels.js");
  assert.match(src, /panelLabelPx\(layout\)/);
  assert.match(src, /wrapWithCanvas/);
  assert.doesNotMatch(src, /fillText\([^)]+,\s*[^)]+,\s*[^)]+,\s*[^)]+\)/);
});

test("telemetry labels and values share 56 px and fit with padding", () => {
  assert.ok(L.READOUT_PX >= 56);
  const board = L.harmonicsBoardLayout(M.defaultHarmonicsState());
  const readout = board.items.find((it) => it.id === "readout");
  const rows = [
    { label: "Wave speed", value: "100.0 m/s" },
    { label: "Frequency", value: "50.0 Hz" },
    { label: "Wavelength", value: "2.00 m" }
  ];
  for (const row of rows) {
    const fit = L.telemetryRowFit(row.label, row.value, readout.rect.w, L.READOUT_PX);
    assert.equal(fit.labelPx, fit.valuePx);
    assert.equal(fit.labelPx, L.READOUT_PX);
    assert.ok(fit.fits, JSON.stringify(fit));
    const gap = readout.rect.w - L.measureLabelWidth(row.label, L.READOUT_PX) - L.measureLabelWidth(row.value, L.READOUT_PX);
    assert.ok(gap >= 24, row.label + " gap " + gap);
  }
  const openBoard = L.harmonicsBoardLayout({ ...M.defaultHarmonicsState(), equationsOpen: true });
  assert.ok(openBoard.items.some((it) => it.id === "equations"));
  const maxY = Math.max(...board.items.map((it) => it.rect.y + it.rect.h));
  assert.ok(maxY <= board.h, "board overflow " + maxY);
  assert.ok(board.h < L.harmonicsConsoleLayout(M.defaultHarmonicsState()).h);
});

test("runtime fillText stays at least 56 effective px on each panel", () => {
  const state = M.defaultHarmonicsState();
  const conLayout = L.harmonicsConsoleLayout(state);
  const boardLayout = L.harmonicsBoardLayout(state);
  const con = recordingCanvas(conLayout.w, conLayout.h);
  paintLayout(con.canvas, conLayout);
  const board = recordingCanvas(boardLayout.w, boardLayout.h);
  paintLayout(board.canvas, boardLayout, {
    rows: [
      { label: "Wave speed", value: "100.0 m/s" },
      { label: "Frequency", value: "50.0 Hz" },
      { label: "Wavelength", value: "2.00 m" }
    ],
    equations: ["v = sqrt(T/mu)", "f_n = n v / 2L"],
    disclaimer: ["Slow-motion visual: motion slowed to 0.9 Hz"]
  });
  for (const [name, rec, worldW, canvasW] of [
    ["console", con, L.PANEL_WORLD_W, L.CON_W],
    ["board", board, L.BOARD_WORLD_W, L.BOARD_W]
  ]) {
    assert.ok(rec.draws.length > 0, name + " drew no text");
    const min = Math.min(...rec.draws.map((d) => effectivePx(d.drawnPx, worldW, canvasW)));
    assert.ok(min >= 56, name + " min effective px " + min);
    const sizes = new Set(rec.draws.map((d) => Math.round(d.drawnPx)));
    assert.equal(sizes.size, 1, name + " fonts " + [...sizes]);
  }
});

test("mobile CSS raises labels and touch targets", () => {
  const html = read("study-harmonics.html");
  assert.match(html, /#resetBtn\{border-color:#D55E00\}/);
  assert.match(html, /rgba\(19,27,38,\.94\)/);
  assert.match(html, /\.tile \.l\{[^}]*font-size:14px/);
  assert.match(html, /\.chip\{[^}]*min-height:44px/);
  assert.match(html, /\.chip\{[^}]*font-size:14px/);
  assert.doesNotMatch(html, /font-size:9px/);
  assert.doesNotMatch(html, /font="10px/);
  assert.match(html, /#D55E00/);
  assert.match(html, /#56B4E9/);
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

function projectPoint(point, cam, fov, width, height) {
  const rel = { x: point.x - cam.x, y: point.y - cam.y, z: point.z - cam.z };
  const depth = -rel.z;
  const tanV = Math.tan(fov * Math.PI / 360);
  const tanH = tanV * (width / height);
  return {
    x: ((rel.x / depth) / tanH + 1) / 2 * width,
    y: (1 - (rel.y / depth) / tanV) / 2 * height,
    depth
  };
}

function projectedPanel(pose, worldW, worldH, cam, fov, width, height) {
  const pts = panelCorners(pose, worldW, worldH, cam).map((p) => projectPoint(p, cam, fov, width, height));
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    area += a.x * b.y - b.x * a.y;
  }
  return {
    pts,
    areaPct: Math.abs(area) / 2 / (width * height) * 100,
    inside: pts.every((p) => p.depth > 0.05 && p.x >= 4 && p.x <= width - 4 && p.y >= 4 && p.y <= height - 4)
  };
}

test("in-world Exit VR button exists and calls the shared exit API", () => {
  const layout = L.harmonicsConsoleLayout(M.defaultHarmonicsState());
  const exit = layout.items.find((it) => it.id === "exit");
  assert.ok(exit, "missing Exit VR");
  assert.equal(exit.label, "Exit VR");
  assert.equal(exit.exit, true);
  assert.ok(exit.rect.h >= 112);
  const src = read("harmonics/vr/hm-vr.js");
  assert.match(src, /id === "exit"/);
  assert.match(src, /session\.exitVR\(\)/);
  const paint = read("harmonics/vr/hm-vr-panels.js");
  assert.match(paint, /#2A1B18/);
  assert.match(paint, /#D55E00/);
  assert.match(paint, /#F4EFE6/);
  assert.match(paint, /lineWidth = it\.exit \? 3/);
});

test("buttons are at least 112 px tall at the standard panel scale", () => {
  const state = M.defaultHarmonicsState();
  for (const mode of ["string", "air", "timbre"]) {
    const con = L.harmonicsConsoleLayout({ ...state, mode });
    for (const it of con.items) {
      if (it.kind !== "button" && it.kind !== "slider") continue;
      const px = L.standardHitPx(it.rect.h, L.PANEL_WORLD_W, L.CON_W);
      assert.ok(px >= 112 - 1e-6, mode + " " + it.id + " " + px);
    }
  }
  const board = L.harmonicsBoardLayout(state);
  for (const it of board.items) {
    if (it.kind !== "button") continue;
    const px = L.standardHitPx(it.rect.h, L.BOARD_WORLD_W, L.BOARD_W);
    assert.ok(px >= 112 - 1e-6, it.id + " " + px);
  }
});

test("both panels stay fully inside the 1280x800 and 1832x1920 preview frames", () => {
  const cam = { x: 0, y: 1.22, z: L.PREVIEW_CAMERA_Z };
  const state = M.defaultHarmonicsState();
  const conLayout = L.harmonicsConsoleLayout(state);
  const boardLayout = L.harmonicsBoardLayout(state);
  const panels = [
    { pose: L.panelPose(-L.PANEL_AZIMUTH_DEG), w: L.BOARD_WORLD_W, h: L.BOARD_WORLD_W * boardLayout.h / boardLayout.w },
    { pose: L.panelPose(L.PANEL_AZIMUTH_DEG), w: L.PANEL_WORLD_W, h: L.PANEL_WORLD_W * conLayout.h / conLayout.w }
  ];
  for (const [width, height] of [[1280, 800], [1832, 1920]]) {
    for (const panel of panels) {
      const proj = projectedPanel(panel.pose, panel.w, panel.h, cam, L.PREVIEW_FOV, width, height);
      assert.ok(proj.inside, width + "x" + height + " panel out of frame " + JSON.stringify(proj.pts));
      assert.ok(proj.areaPct > 1, "panel area " + proj.areaPct);
    }
  }
  assert.equal(L.PANEL_RADIUS, 1.20);
  assert.match(read("harmonics/vr/hm-vr.js"), /PREVIEW_CAMERA_Z/);
});
