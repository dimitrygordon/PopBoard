import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as M from "../public/atom-builder/ab-model.js";
import * as D from "../public/atom-builder/ab-decay.js";
import * as L from "../public/atom-builder/vr/ab-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const decayData = JSON.parse(pub("atom-builder/ab-decay.json"));
const decay = D.createDecay(decayData);

test("reuses ab-model and ab-decay read-only; Carbon-12 is stable and neutral", () => {
  const d = M.describe({ p: 6, n: 6, e: 6 });
  assert.equal(d.nuclide, "Carbon-12");
  assert.equal(d.stable, true);
  assert.equal(d.q, 0);
  assert.match(pub("atom-builder/vr/ab-vr.js"), /from \"\.\.\/ab-model\.js\"/);
  assert.match(pub("atom-builder/vr/ab-vr.js"), /from \"\.\.\/ab-decay\.js\"/);
});

test("C-13 stable, C-14 beta-minus to N-14 with charge note", () => {
  assert.equal(M.isStable({ p: 6, n: 7 }), true);
  assert.equal(M.isStable({ p: 6, n: 8 }), false);
  const info = decay.decayOf(6, 8);
  assert.equal(info.mode.code, "B-");
  assert.deepEqual([info.daughter.p, info.daughter.n], [7, 7]);
  assert.match(D.chargeNote("B-", 0, 1), /\+1/);
});

test("Tesla Q3: isStable is source of truth; Ca-48 stable; unbound wording", () => {
  assert.equal(M.isStable({ p: 20, n: 28 }), true);
  assert.equal(decay.decayOf(20, 28), null);
  let unbound = null;
  for (let n = 0; n <= 30 && !unbound; n++) {
    const info = decay.decayOf(6, n);
    if (info && info.unbound) unbound = info;
  }
  assert.ok(unbound && unbound.unbound === true);
  assert.equal(L.UNBOUND_TEXT, "Unbound nucleus (instant nucleon breakup)");
  assert.match(pub("atom-builder/vr/ab-vr-panels.js"), /UNBOUND_TEXT/);
});

test("Tesla Q4: SHELLS cap disclaimer and shellCounts(19)", () => {
  assert.deepEqual(M.SHELLS, [2, 8, 8, 4]);
  assert.deepEqual(M.shellCounts(19), [2, 8, 8, 1]);
  assert.equal(D.chargeBadge(11, 10).ion, "Na\u207a");
  assert.equal(
    L.SHELL_CAP_DISCLAIMER,
    "4th cloud cap (4) is a Z <= 20 teaching simplification (real 4s holds 2, 3d holds 10)"
  );
});

test("nucleus radius stays inside 0.35 R and clear of the 1s band", () => {
  const R = 0.36;
  for (let n = 1; n <= 50; n++) {
    const S = M.nucleonSize(n, 0.028, R);
    const nucR = M.nucleusRadius(n, S);
    assert.ok(nucR <= 0.35 * R + 1e-9, "n=" + n);
    const [rIn] = M.electronBand(0, nucR, L.CLOUD_RADII.map((k) => k * R), S);
    assert.ok(rIn > nucR, "1s band clears nucleus n=" + n);
  }
});

test("panel layout: fonts, hit targets, gutters, no overlap, 30 deg snap only", () => {
  const con = L.consoleLayout();
  assert.deepEqual(L.layoutIssues(con), []);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  assert.equal(L.EQ_DRAWER_DEFAULT_OPEN, false);
  for (const b of con.buttons) {
    assert.ok(b.w >= 112 && b.h >= 112, b.id);
    assert.ok(b.fontPx >= 56, b.id);
  }
});

test("budget constants stay under Quest 3S ceilings", () => {
  assert.ok(L.DRAW_CALL_BUDGET <= 80);
  assert.ok(L.TRIANGLE_BUDGET <= 50000);
});

test("HTML exposes lazy Enter VR hook and xrsim boot", () => {
  const html = pub("study-atom-builder.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /atom-builder\/vr\/ab-vr\.js/);
  assert.match(html, /xrsim/);
  assert.match(html, /immersive-vr/);
});

test("hygiene: zero em dashes in Track E atom-builder VR files", () => {
  const dir = join(root, "public", "atom-builder", "vr");
  for (const name of readdirSync(dir)) {
    assert.doesNotMatch(readFileSync(join(dir, name), "utf8"), /\u2014/, name);
  }
  assert.doesNotMatch(pub("study-atom-builder.html"), /\u2014/);
  assert.doesNotMatch(readFileSync(join(root, "tests", "atom-builder-vr.test.mjs"), "utf8"), /\u2014/);
});
