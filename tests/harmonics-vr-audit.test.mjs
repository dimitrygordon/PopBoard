import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as L from "../public/harmonics/vr/hm-vr-panel-layout.js";
import * as M from "../public/harmonics/vr/hm-vr-model.js";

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
  assert.match(wave, /STRING_SPAN = 0\.66/);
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
    assert.ok(maxY <= L.CON_H, mode + " overflow " + maxY);
  }
});

test("button panels use one font size, equal columns, and fitting labels", () => {
  const state = M.defaultHarmonicsState();
  for (const mode of ["string", "air", "timbre"]) {
    const con = L.harmonicsConsoleLayout({ ...state, mode, harmonics: M.PRESETS.string.slice() });
    assert.ok(L.panelLabelPx(con) >= 56, mode);
    assert.ok(L.equalColumnWidths(con), mode);
    assert.equal(L.unfitButtonLabels(con).length, 0, mode + " " + JSON.stringify(L.unfitButtonLabels(con)));
    const hits = con.items.filter((it) => it.kind === "button" || it.kind === "slider");
    assert.equal(hits.length % 2, 0, mode);
    const rows = new Map();
    for (const it of hits) {
      const key = Math.round(it.rect.y);
      rows.set(key, (rows.get(key) || 0) + 1);
    }
    for (const count of rows.values()) assert.equal(count, 2, mode);
  }
  const src = read("harmonics/vr/hm-vr-panels.js");
  assert.match(src, /panelLabelPx\(layout\)/);
  assert.match(src, /wrapWithCanvas/);
  assert.doesNotMatch(src, /fillText\([^)]+,\s*[^)]+,\s*[^)]+,\s*[^)]+\)/);
});

test("telemetry labels and values share 56 px and fit with padding", () => {
  assert.equal(L.READOUT_PX, 56);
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
    assert.equal(fit.labelPx, 56);
    assert.ok(fit.fits, JSON.stringify(fit));
    const gap = readout.rect.w - L.measureLabelWidth(row.label, 56) - L.measureLabelWidth(row.value, 56);
    assert.ok(gap >= 24, row.label + " gap " + gap);
  }
  assert.ok(board.items.some((it) => it.id === "equations"));
  assert.equal(L.BOARD_H, L.CON_H);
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
