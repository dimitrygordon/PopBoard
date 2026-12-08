// Moving-Front Tank: physics model checks (node --test moving-front-tank.test.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  rhoWater, densities, frontFroude, currentState, createRun, stepRun, sampleProfile, profileArea, areaIn,
  judgePrediction, TANK, G,
} from "../public/moving-front-tank/mft-model.js";

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b}`);

test("water density follows the reference values", () => {
  near(rhoWater(4), 999.97, 0.01, "4 C");
  near(rhoWater(10), 999.70, 0.01, "10 C");
  near(rhoWater(20), 998.21, 0.01, "20 C");
  near(rhoWater(25), 997.05, 0.01, "25 C");
  near(rhoWater(40), 992.22, 0.02, "40 C");
});

test("reduced gravity g' = g drho / rho", () => {
  const d = densities(15);
  near(d.drho, 2.655, 0.01, "drho at dT 15");
  near(d.gp, G * d.drho / d.rhoMean, 1e-12, "g'");
  near(d.gp, 0.0261, 0.0002, "g' value");
  assert.ok(densities(30).gp > densities(15).gp && densities(15).gp > densities(5).gp);
});

test("Huppert-Simpson front Froude number is continuous", () => {
  near(frontFroude(0.0749), 1.19, 1e-9, "shallow");
  near(frontFroude(0.0751), 1.19, 0.01, "join");
  near(frontFroude(0.5), 0.63, 0.005, "half depth");
});

test("constant-flux current: q = U h and U = Fr sqrt(g' h)", () => {
  for (const dT of [5, 10, 15, 20, 30]) for (const Q of [0.05, 0.15, 0.25]) {
    const gp = densities(dT).gp, q = Q / 1000 / TANK.W, c = currentState(q, gp);
    if (c.forced) continue;
    near(c.U * c.h, q, q * 1e-6, `continuity dT ${dT} Q ${Q}`);
    near(c.U, frontFroude(c.h / TANK.D) * Math.sqrt(gp * c.h), 1e-9, `front condition dT ${dT} Q ${Q}`);
    assert.ok(c.h <= TANK.D / 2 + 1e-9);
  }
  const c = currentState(0.25 / 1000 / TANK.W, densities(15).gp);
  near(c.h, 0.073, 0.001, "default h"); near(c.U, 0.0342, 0.0005, "default U");
});

test("front speed rises with the temperature difference and with inflow", () => {
  const q = 0.25 / 1000 / TANK.W;
  let prev = 0;
  for (const dT of [6, 10, 15, 20, 25, 30]) { const U = currentState(q, densities(dT).gp).U; assert.ok(U > prev, `dT ${dT}`); prev = U; }
  const gp = densities(15).gp;
  assert.ok(currentState(0.4e-3 / TANK.W, gp).U > currentState(0.1e-3 / TANK.W, gp).U);
});

test("a too-fast inflow for a small dT is flagged as pushed, with h at half depth", () => {
  const c = currentState(0.5 / 1000 / TANK.W, densities(4).gp);
  assert.equal(c.forced, true);
  near(c.h, TANK.D / 2, 1e-12, "h");
  near(c.U * c.h, 0.5 / 1000 / TANK.W, 1e-12, "continuity still holds");
});

function runTo(mode, until) {
  const s = createRun({ mode, dT: 15, Q: 0.25 }); s.open = true;
  while (!until(s) && s.t < 400) stepRun(s, 1 / 72);
  return s;
}

test("the front advances at U, spill passes Q, and the drawn area matches the inflow", () => {
  for (const mode of ["cold", "warm"]) {
    const s = runTo(mode, (s) => s.t >= 15);
    near(s.xf, s.cur.U * s.t, 0.002, `${mode} x_f = U t`);
    near(s.vOutWarm + s.vOutCold, s.vIn, 1e-9, `${mode} spill = inflow`);
    const n = 256, lo = new Float64Array(n), hi = new Float64Array(n), mx = new Float64Array(n);
    sampleProfile(s, n, lo, hi, mx);
    near(profileArea(lo, hi, n) / areaIn(s), 1, 0.06, `${mode} area`);
    if (mode === "cold") assert.ok(lo.every((v) => v < 0.02), "cold water sits on the floor");
    else assert.ok(hi.every((v, i) => v === TANK.D), "warm water sits at the top");
  }
});

test("spill water: warm in cold-front mode; cold then warm in warm-front mode", () => {
  const c = runTo("cold", (s) => s.arrived && s.t > s.tArrive + 5);
  assert.equal(c.vOutCold, 0); assert.ok(c.vOutWarm > 0);
  const w = runTo("warm", (s) => s.arrived && s.t > s.tArrive + 5);
  assert.ok(w.vOutCold > 0 && w.vOutWarm > 0);
  near(w.vOutCold, w.vIn - w.vOutWarm, 1e-9, "warm mode split");
});

test("cold head is steeper than the warm nose", () => {
  const n = 512, lo = new Float64Array(n), hi = new Float64Array(n), mx = new Float64Array(n);
  const slope = (mode) => {
    const s = runTo(mode, (s) => s.xf >= 0.6);
    sampleProfile(s, n, lo, hi, mx, 0);
    const th = Array.from({ length: n }, (_, i) => hi[i] - lo[i]);
    let m = 0; for (let i = 1; i < n; i++) if ((i + 0.5) / n * TANK.L < s.xf) m = Math.max(m, (th[i - 1] - th[i]) / (TANK.L / n));
    return m;
  };
  assert.ok(slope("cold") > 2 * slope("warm"));
});

test("closing the valve stops inflow and spill, but the front keeps spreading and slows", () => {
  const s = runTo("cold", (s) => s.t >= 8);
  const v = s.vIn, out = s.vOutWarm, x = s.xf, U0 = s.cur.U;
  s.open = false;
  for (let i = 0; i < 72 * 3; i++) stepRun(s, 1 / 72);
  assert.equal(s.vIn, v); assert.equal(s.vOutWarm, out);
  assert.ok(s.xf > x); assert.ok(s.cur.U < U0);
});

test("prediction judging by height", () => {
  assert.deepEqual(judgePrediction("cold", 0.03), { said: "low", went: "low", right: true });
  assert.equal(judgePrediction("cold", 0.25).right, false);
  assert.equal(judgePrediction("warm", 0.25).right, true);
  assert.equal(judgePrediction("warm", 0.14).said, "middle");
});

test("page and gallery entry", () => {
  const html = readFileSync(new URL("../public/study-moving-front-tank.html", import.meta.url), "utf8");
  assert.match(html, /mft-main\.js\?v=/);
  assert.doesNotMatch(html, /\u2014/);
  const study = readFileSync(new URL("../public/study.html", import.meta.url), "utf8");
  assert.match(study, /file: "study-moving-front-tank\.html"/);
  for (const f of ["mft-main.js", "mft-scene.js", "mft-panel.js", "mft-model.js", "README.md"]) {
    assert.doesNotMatch(readFileSync(new URL(`../public/moving-front-tank/${f}`, import.meta.url), "utf8"), /\u2014|Ryan/, f);
  }
});
