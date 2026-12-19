import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as P from "../public/periodic-table/pt-core.js";
import * as L from "../public/periodic-table/vr/pt-vr-panel-layout.js";
import { occupiedOrbitals, orbitalAt } from "../public/periodic-table/vr/pt-vr-orbitals.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const data = JSON.parse(pub("periodic-table/pt-elements.json"));
const els = data.elements;
const Z = (z) => els[z - 1];

test("loads 118 elements and reuses pt-core read-only", () => {
  assert.equal(els.length, 118);
  const core = pub("periodic-table/pt-core.js");
  assert.match(core, /export function orbitalCloud/);
  assert.match(pub("periodic-table/vr/pt-vr-orbitals.js"), /orbitalCloud/);
  assert.match(pub("periodic-table/vr/pt-vr.js"), /from \"\.\.\/pt-core\.js\"/);
});

test("Tesla phase rules: He liquid at 0 K, C sublimation, Fm unknown", () => {
  assert.equal(P.stateAt(Z(2), 0), "liquid");
  assert.equal(P.stateAt(Z(6), 4000), "solid");
  assert.equal(P.stateAt(Z(6), 4100), "gas");
  assert.equal(P.stateAt(Z(100), 293), "unknown");
});

test("missing EA is never zero; flush trend extrusion for null fields", () => {
  assert.equal(P.eaMissing(Z(10)), "no stable anion");
  assert.equal(L.trendExtrusion(null, [0, 1]), L.TREND_FLUSH_M);
  assert.ok(L.trendExtrusion(50, [0, 100]) > L.TREND_FLUSH_M);
});

test("orbitalCloud is deterministic with both phases; Cu default orbital is 4s", () => {
  const pts = P.orbitalCloud("p", 0, 1000, 13);
  assert.equal(pts.length, 1000);
  assert.ok(pts.some((p) => p[3] === 1) && pts.some((p) => p[3] === -1));
  const again = P.orbitalCloud("p", 0, 1000, 13);
  assert.deepEqual(again[0], pts[0]);
  assert.equal(P.defaultOrbital(Z(29).orbs).label, "4s");
  assert.equal(orbitalAt(Z(6), 0).label, occupiedOrbitals(Z(6))[0].label);
});

test("Tesla Q1 and Q2 disclaimers are baked into VR layout", () => {
  assert.equal(L.DISCLAIMER_QM, "Angular shape only (radial nodes omitted)");
  assert.match(L.DISCLAIMER_ZEFF, /Z_eff = Z - S/);
  assert.equal(L.EQ_DRAWER_DEFAULT_OPEN, false);
});

test("panel layout: fonts, hit targets, gutters, no overlap, 30 deg snap only", () => {
  const con = L.consoleLayout();
  const board = L.boardLayout();
  assert.deepEqual(L.layoutIssues(con), []);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  assert.ok(con.titleFontPx >= 72);
  assert.ok(con.bodyFontPx >= 56);
  for (const b of con.buttons) {
    assert.ok(b.w >= 112 && b.h >= 112, b.id);
    assert.ok(b.fontPx >= 56, b.id);
  }
  assert.ok(board.captionFontPx >= 44);
  const hit = L.hitTest(con, con.buttons[0].x + 10, con.buttons[0].y + 10);
  assert.equal(hit.id, con.buttons[0].id);
});

test("wall poses cover 118 tiles on the curved arc", () => {
  const poses = els.map((e) => L.tilePose(e, 1.05));
  assert.equal(poses.length, 118);
  assert.ok(poses.every((p) => Number.isFinite(p.x) && Number.isFinite(p.z)));
  assert.ok(L.originHeight(1.2) > 1.0 && L.originHeight(1.2) < 1.1);
});

test("budget constants stay under Quest 3S ceilings", () => {
  assert.ok(L.DRAW_CALL_BUDGET <= 80);
  assert.ok(L.TRIANGLE_BUDGET <= 50000);
});

test("HTML exposes lazy Enter VR hook and xrsim boot", () => {
  const html = pub("study-periodic-table-studio.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /Enter VR/);
  assert.match(html, /periodic-table\/vr\/pt-vr\.js/);
  assert.match(html, /xrsim/);
  assert.match(html, /immersive-vr/);
});

test("hygiene: zero em dashes in Track E periodic-table VR files", () => {
  const dir = join(root, "public", "periodic-table", "vr");
  for (const name of readdirSync(dir)) {
    const src = readFileSync(join(dir, name), "utf8");
    assert.doesNotMatch(src, /\u2014/, name);
  }
  assert.doesNotMatch(pub("study-periodic-table-studio.html"), /\u2014/);
  assert.doesNotMatch(readFileSync(join(root, "tests", "periodic-table-vr.test.mjs"), "utf8"), /\u2014/);
});
