import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as M from "../public/quantum/vr/q-vr-model.js";
import * as L from "../public/quantum/vr/q-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);

test("CODATA 2022 exact constants", () => {
  assert.equal(M.H, 6.62607015e-34);
  assert.equal(M.QE, 1.602176634e-19);
  assert.equal(M.ME, 9.1093837139e-31);
});

test("which-path normalization I_watched = 0.5 * I_0 * sinc^2 preserves flux", () => {
  const lamM = 550e-9;
  const d = 0.25e-3;
  const Lscr = 1;
  near(M.slitIntensity(0, lamM, d, Lscr, true, 1), 0.5, 1e-12);
  near(M.slitIntensity(0, lamM, d, Lscr, false, 1), 1, 1e-12);
  const open = M.integrateSlit(lamM, d, Lscr, 0.01, false);
  const watched = M.integrateSlit(lamM, d, Lscr, 0.01, true);
  near(watched / open, 1, 0.02, "integrated flux");
});

test("E = V0 barrier limit T = 0.108670 at V0 = 5.0 eV, Lb = 0.50 nm", () => {
  const tr = M.barrierTR(5.0, 5.0, 0.5);
  near(tr.T, 0.108670, 5e-7);
  near(tr.T + tr.R, 1, 1e-15);
});

test("Ramsauer-Townsend T = 1.000000 at E = 6.50412 eV and unitarity", () => {
  const tr = M.barrierTR(6.50412, 5.0, 0.5);
  near(tr.T, 1, 1e-6);
  assert.equal(tr.T.toFixed(6), "1.000000");
  near(tr.R, 0, 1e-6);
  near(tr.T + tr.R, 1, 1e-15);
  for (const E of [2, 4, 5, 6.50412, 8, 12]) {
    const u = M.barrierTR(E, 5.0, 0.5);
    near(u.T + u.R, 1, 1e-12, "E=" + E);
  }
});

test("three-bench VR scope", () => {
  assert.deepEqual(M.BENCHES, ["slit", "well", "barrier"]);
  assert.ok(M.wellEnergyEV(1, 1) > 0);
  near(M.wellEnergyEV(2, 1) / M.wellEnergyEV(1, 1), 4, 1e-12);
});

test("HUD layout: font >= 56, hits >= 112, zero overlap, equations collapsed", () => {
  const layout = L.layoutConsole({ equationsOpen: false, watched: false, playing: true });
  assert.equal(layout.equationsOpen, false);
  assert.ok(L.layoutMeetsFloors(layout));
  assert.equal(L.MIN_TEXT, 56);
  assert.equal(L.MIN_HIT, 112);
  assert.equal(M.defaultState().equationsOpen, false);
});

test("Quest 3S budget, snap turn, HTML Enter VR hook", () => {
  assert.equal(L.DRAW_CALL_BUDGET, 80);
  assert.equal(L.TRIANGLE_BUDGET, 50000);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  const html = pub("study-quantum.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /quantum\/vr\/q-vr\.js/);
  assert.match(html, /xrsim/);
  const vr = pub("quantum/vr/q-vr.js");
  assert.match(vr, /__POPBOARD_XRSIM__/);
  assert.match(vr, /createVRComfort/);
  assert.match(vr, /shared\/vr-kit/);
});

test("hygiene: zero em dashes in Track L quantum VR files and HTML hook", () => {
  const files = [
    ...readdirSync(join(root, "public", "quantum", "vr")).map((n) => "quantum/vr/" + n),
  ];
  for (const f of files) assert.doesNotMatch(pub(f), /\u2014/, f);
  const html = pub("study-quantum.html");
  const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
  assert.ok(btn, "Enter VR button");
  assert.doesNotMatch(btn[0], /\u2014/, "Enter VR button");
  const hook = html.slice(html.lastIndexOf("<script type=\"module\">"));
  assert.doesNotMatch(hook, /\u2014/, "Enter VR loader");
  const testSrc = readFileSync(fileURLToPath(import.meta.url), "utf8");
  assert.doesNotMatch(testSrc, /\u2014/);
});
