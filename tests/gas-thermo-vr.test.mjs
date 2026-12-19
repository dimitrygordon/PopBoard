import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as P from "../public/gas-thermo/gas-physics.js";
import * as G from "../public/gas-thermo/vr/gt-vr-particles.js";
import * as L from "../public/gas-thermo/vr/gt-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const { GASES, L: LITRE } = P;
const close = (a, b, tol) => Math.abs(a - b) <= tol;

test("imports gas-physics read-only; 0.08 mol, 300 K, 2.0 L is 99773.55 Pa", () => {
  const Pr = P.pressure(0.08, 300, 2 * LITRE);
  assert.ok(close(Pr, 99773.55, 1), String(Pr));
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /from \"\.\.\/gas-physics\.js\"/);
});

test("He v_rms uses IUPAC 4.002602 g/mol and rounds to 1367 m/s, not 1368", () => {
  const v = P.vRms(GASES.he, 300);
  assert.ok(close(v, 1367.3, 0.2), String(v));
  assert.equal(Math.round(v), 1367);
  assert.notEqual(Math.round(v), 1368);
  assert.equal(L.HE_VRMS_LABEL, "1367 m/s");
  const ratio = P.vRms(GASES.he, 300) / P.vRms(GASES.ar, 300);
  assert.ok(close(ratio, 3.159, 0.01), String(ratio));
  for (const id of P.GAS_IDS) assert.ok(close(P.meanKE(300), 6.213e-21, 1e-24));
});

test("adiabatic 2x He compression: T2 476.22 K, P2 316.76 kPa, Q = 0, dU = -W", () => {
  const r = P.adiabaticTo(GASES.he, 0.08, 300, 2 * LITRE, 1 * LITRE);
  assert.ok(close(r.T2, 476.22, 0.1), String(r.T2));
  assert.ok(close(r.P2 / 1000, 316.76, 0.2), String(r.P2 / 1000));
  assert.equal(r.Q, 0);
  assert.ok(close(r.dU, -r.W, 1e-6));
});

test("Tesla P_wall scale is 30826.67 for every volume and A_total matches the prism", () => {
  for (const litres of [0.5, 1, 2, 4.5]) {
    const V = litres * LITRE;
    assert.ok(close(G.pWallScale(V), 30826.67, 0.02), litres + " " + G.pWallScale(V));
    const H = 0.12 * litres;
    assert.ok(close(G.chamberHeightM(V), H, 1e-12));
    assert.ok(close(G.wallArea(V), 2 * 0.34 * 0.34 + 4 * 0.34 * H, 1e-12));
  }
  const src = pub("gas-thermo/vr/gt-vr-particles.js");
  assert.match(src, /VR_SIM_SPEED/);
  assert.match(src, /pWallScale/);
});

test("P_wall rolling window stays within 25% of nRT/V over 2 s at N = 80", () => {
  const V = 2 * LITRE;
  const ideal = P.pressure(0.08, 300, V);
  const r = G.simulatePwall({ gas: GASES.n2, nMol: 0.08, T: 300, Vreal: V, nDots: 80, seconds: 2.2, seed: 11 });
  assert.ok(G.allInside(r.parts, r.box));
  assert.ok(Math.abs(r.ke1 - r.ke0) / r.ke0 < 1e-9);
  assert.ok(Math.abs(r.mean - ideal) / ideal < 0.25, "mean " + r.mean + " vs " + ideal);
});

test("mean P_wall converges onto nRT/V (99773.55 Pa) with Tesla scaling", () => {
  const V = 2 * LITRE;
  const ideal = P.pressure(0.08, 300, V);
  const seeds = [1, 3, 7, 11, 19, 23, 29, 31];
  const means = seeds.map((seed) => G.simulatePwall({
    gas: GASES.n2, nMol: 0.08, T: 300, Vreal: V, nDots: 160, seconds: 8, seed,
  }).mean);
  const avg = means.reduce((a, b) => a + b, 0) / means.length;
  assert.ok(close(avg, 99773.55, 4000), "ensemble " + avg + " vs " + ideal);
  assert.ok(Math.abs(avg - ideal) / ideal < 0.05, "relative " + avg);
});

test("Tesla Q5 Q6 Q7 captions and wall-only bounce parity", () => {
  assert.equal(L.QUASI_STATIC_CAPTION, "Quasi-static equilibrium");
  assert.equal(
    L.DIATOMIC_CAPTION,
    "Diatomic (f = 5): 3 translational + 2 rotational DOF; <KE_trans> = (3/2) k_B T"
  );
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /adiabaticTo/);
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /rescale/);
  assert.doesNotMatch(pub("gas-thermo/vr/gt-vr-particles.js"), /hard-sphere|inter-particle|doppler/i);
  assert.equal(G.isDiatomic(GASES.n2), true);
  assert.equal(G.isDiatomic(GASES.he), false);
});

test("3D stepper keeps particles inside the chamber after a volume clamp", () => {
  const V = 2 * LITRE;
  const parts = G.spawnParticles(GASES.he, 300, 40, V, 5);
  const box = G.makeChamberBox(V, G.PHYSICS_RADIUS);
  for (let i = 0; i < 120; i++) G.stepParticles3D(parts, box, 1 / 72, P.moleculeMass(GASES.he));
  assert.equal(G.allInside(parts, box), true);
  const box2 = G.makeChamberBox(1 * LITRE, G.PHYSICS_RADIUS);
  G.clampInside(parts, box2);
  assert.equal(G.allInside(parts, box2), true);
});

test("panel layout: fonts, hit targets, gutters, no overlap, 30 deg snap only", () => {
  const con = L.consoleLayout();
  const board = L.boardLayout();
  assert.deepEqual(L.layoutIssues(con), []);
  assert.deepEqual(L.layoutIssues(board), []);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  assert.equal(L.EQ_DRAWER_DEFAULT_OPEN, false);
  for (const b of [...con.buttons, ...board.buttons]) {
    assert.ok(b.w >= 112 && b.h >= 112, b.id);
    assert.ok(b.fontPx >= 56, b.id);
  }
});

test("budget constants stay under Quest 3S ceilings", () => {
  assert.ok(L.DRAW_CALL_BUDGET <= 80);
  assert.ok(L.TRIANGLE_BUDGET <= 50000);
});

test("HTML exposes lazy Enter VR hook and xrsim boot", () => {
  const html = pub("study-gas-thermo.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /gas-thermo\/vr\/gt-vr\.js/);
  assert.match(html, /xrsim/);
  assert.match(html, /immersive-vr/);
});

test("hygiene: zero em dashes in Track E gas-thermo VR files", () => {
  const dir = join(root, "public", "gas-thermo", "vr");
  for (const name of readdirSync(dir)) {
    assert.doesNotMatch(readFileSync(join(dir, name), "utf8"), /\u2014/, name);
  }
  assert.doesNotMatch(pub("study-gas-thermo.html"), /\u2014/);
  assert.doesNotMatch(readFileSync(join(root, "tests", "gas-thermo-vr.test.mjs"), "utf8"), /\u2014/);
});
