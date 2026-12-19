import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as M from "../public/luminosity/vr/lum-vr-model.js";
import * as L from "../public/luminosity/vr/lum-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);
const rel = (a, b, tol, msg) => assert.ok(Math.abs(a - b) / Math.max(Math.abs(b), 1e-30) <= tol, (msg || "") + " " + a + " vs " + b);

test("desktop parity: fluxRel, absMagFromL, appMag, ratioFromDeltaM", () => {
  near(M.fluxRel(1, 10), 1, 1e-12);
  near(M.fluxRel(1, 20), 0.25, 1e-12);
  near(M.fluxRel(25.4, 2.64), 25.4 / Math.pow(2.64 / 10, 2), 1e-12);
  near(M.absMagFromL(1), 4.83, 1e-12);
  near(M.absMagFromL(25.4), 4.83 - 2.5 * Math.log10(25.4), 1e-12);
  near(M.appMag(4.83, 10), 4.83, 1e-12);
  near(M.ratioFromDeltaM(5), 0.01, 1e-12);
  near(1 / M.ratioFromDeltaM(5), 100, 1e-12);
  near(M.ratioFromDeltaM(1), Math.pow(10, -0.4), 1e-12);
  near(M.distanceModulus(10), 0, 1e-12);
});

test("starDerived preserves M = 4.83 - 2.5 log10(L) (Tesla Q1)", () => {
  const html = pub("study-luminosity.html");
  assert.match(html, /function starDerived\(s\)\{ var M=absMagFromL\(s\.L\)/);
  for (const star of M.REAL_STARS) {
    const d = M.starDerived({ L: star.L, d: star.d });
    near(d.M, 4.83 - 2.5 * Math.log10(star.L), 1e-12, star.name);
    near(d.m, d.M + 5 * Math.log10(star.d) - 5, 1e-12, star.name);
  }
  near(M.absMagFromL(0.0017), 11.747, 0.01, "Proxima bolometric M");
  near(M.absMagFromL(90000), -7.555, 0.01, "Betelgeuse bolometric M");
  assert.match(M.BOLOMETRIC_CAPTION, /cool M-dwarfs and supergiants are fainter in visible V-band/);
});

test("IAU 2015 T_sun = 5772 K in Module 28 (Tesla Q2)", () => {
  assert.equal(M.T_SUN, 5772);
  near(M.stefanBoltzmannL(1, 5772), 1, 1e-12);
  near(M.stefanBoltzmannL(2, 5772), 4, 1e-12);
  const Lwatts = M.luminosityWatts(1, 5772);
  rel(Lwatts, M.L_SUN, 0.01, "solar luminosity watts");
});

test("F_rel primary and F_SI scientific notation (Tesla Q3)", () => {
  const Fsi = M.fluxSI_Wm2(1, 10);
  rel(Fsi, 3.199e-10, 0.002, "Sun at 10 pc");
  assert.equal(M.formatFluxSI(Fsi), "3.20e-10 W/m^2");
  near(M.fluxRel(1, 10), 1, 1e-12);
  const html = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(html, /F_rel/);
  assert.match(html, /FsiLabel/);
});

test("inverse-square shell ratios 1/4 at 2d and 1/9 at 3d", () => {
  near(M.shellFluxRatio(1), 1, 1e-15);
  near(M.shellFluxRatio(2), 0.25, 1e-15);
  near(M.shellFluxRatio(3), 1 / 9, 1e-15);
  near(M.fluxRel(1, 2) / M.fluxRel(1, 1), 0.25, 1e-12);
  near(M.fluxRel(1, 3) / M.fluxRel(1, 1), 1 / 9, 1e-12);
});

test("dust A = +1.0 mag mimics 10^(1/5) = 1.58x distance overestimate", () => {
  near(M.dustDistanceFactor(1), Math.pow(10, 0.2), 1e-12);
  near(M.dustDistanceFactor(1), 1.5849, 0.001);
  const Mabs = M.absMagFromL(1);
  const mDust = M.appMag(Mabs, 10, 1);
  const dGuess = M.distFromModulus(mDust - Mabs);
  near(dGuess / 10, M.dustDistanceFactor(1), 1e-12);
});

test("Stefan-Boltzmann L = 4 pi R^2 sigma T^4 to < 1e-9 relative", () => {
  const R = 1.7, T = 6200;
  const a = M.luminosityWatts(R, T);
  const b = 4 * Math.PI * Math.pow(R * M.R_SUN, 2) * M.SIGMA_SB * Math.pow(T, 4);
  rel(a, b, 1e-9);
  rel(M.stefanBoltzmannL(R, T), R * R * Math.pow(T / M.T_SUN, 4), 1e-12);
});

test("REAL_STARS catalog matches desktop values", () => {
  const html = pub("study-luminosity.html");
  assert.match(html, /name:"Sirius", L:25.4, d:2.64, M:1.42/);
  assert.match(html, /name:"Deneb", L:200000, d:802, M:-8.5/);
  assert.equal(M.REAL_STARS.length, 7);
  assert.equal(M.REAL_STARS[0].L, 25.4);
  assert.equal(M.REAL_STARS[6].d, 802);
});

test("HUD layout: font >= 56, hits >= 112, zero overlap, equations collapsed", () => {
  const closed = L.layoutConsole({ equationsOpen: false, consolePage: "main" });
  const stars = L.layoutConsole({ equationsOpen: false, consolePage: "stars" });
  assert.equal(closed.equationsOpen, false);
  assert.ok(L.layoutMeetsFloors(closed));
  assert.ok(L.layoutMeetsFloors(stars));
  assert.ok(closed.fontPx >= 56);
  assert.equal(L.MIN_TEXT, 56);
  assert.equal(L.MIN_HIT, 112);
  assert.equal(M.defaultState().equationsOpen, false);
});

test("Quest 3S budget, snap turn, HTML Enter VR hook", () => {
  assert.equal(L.DRAW_CALL_BUDGET, 80);
  assert.equal(L.TRIANGLE_BUDGET, 50000);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  const html = pub("study-luminosity.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /luminosity\/vr\/lum-vr\.js/);
  assert.match(html, /xrsim/);
  const vr = pub("luminosity/vr/lum-vr.js");
  assert.match(vr, /__POPBOARD_XRSIM__/);
  assert.match(vr, /allowSmoothYaw/);
  assert.match(vr, /createVRComfort/);
  assert.match(vr, /shared\/vr-kit/);
});

test("hygiene: zero em dashes in Track J luminosity files", () => {
  const files = [
    "study-luminosity.html",
    ...readdirSync(join(root, "public", "luminosity", "vr")).map((n) => "luminosity/vr/" + n),
  ];
  for (const f of files) {
    if (f === "study-luminosity.html") {
      const html = pub(f);
      const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
      assert.ok(btn, "Enter VR button");
      assert.doesNotMatch(btn[0], /\u2014/, "Enter VR button");
      const hook = html.slice(html.lastIndexOf("<script type=\"module\">"));
      assert.doesNotMatch(hook, /\u2014/, "Enter VR loader");
    } else {
      assert.doesNotMatch(pub(f), /\u2014/, f);
    }
  }
  const testSrc = readFileSync(fileURLToPath(import.meta.url), "utf8");
  assert.doesNotMatch(testSrc, /\u2014/);
});
