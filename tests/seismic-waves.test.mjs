import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  EARTH_RADIUS_KM,
  CMB_RADIUS_KM,
  ICB_RADIUS_KM,
  KOLA_DEPTH_KM,
  KOLA_RADIUS_PERCENT,
  KM_PER_DEG,
  PREM_SEGMENTS_P,
  PREM_SEGMENTS_S,
  velocityAtRadius,
  velocityAtDepth,
} from "../public/seismic-waves/sw-prem.js";

import {
  analyticalTurningRadius,
  turningIntegrandAtZero,
  traceSingleRay,
  computeSeismicModel,
  arrivalsAtDistance,
} from "../public/seismic-waves/sw-rays.js";

import {
  buildSPLagCurve,
  spLagToDeltaDeg,
  solveEpicenter,
  surfaceDistanceKm,
  scoreMysteryGuess,
  generateMysteryQuake,
} from "../public/seismic-waves/sw-triangulation.js";

import { SW_STRINGS, formatSShadowString } from "../public/seismic-waves/sw-strings.js";

test("M1: Land-station PREM crust (0-15 km upper crust, no water layer v_S = 0 at surface)", () => {
  assert.equal(velocityAtDepth("P", 0, "below"), 5.80);
  assert.equal(velocityAtDepth("S", 0, "below"), 3.20);
  assert.equal(velocityAtDepth("P", 10, "above"), 5.80);
  assert.equal(velocityAtDepth("S", 10, "above"), 3.20);
  assert.equal(PREM_SEGMENTS_S[0].rTop, EARTH_RADIUS_KM);
  assert.equal(PREM_SEGMENTS_S[0].vTop, 3.20);
  assert.ok(PREM_SEGMENTS_S[0].vTop > 0, "Surface S velocity must be nonzero for land stations");

  // Worked PREM boundary checks from spec 3.10
  assert.equal(velocityAtRadius("P", CMB_RADIUS_KM, "above"), 13.72);
  assert.equal(velocityAtRadius("S", CMB_RADIUS_KM, "above"), 7.26);
  assert.equal(velocityAtRadius("P", CMB_RADIUS_KM, "below"), 8.06);
  assert.equal(velocityAtRadius("S", CMB_RADIUS_KM, "below"), 0.00);
  assert.equal(velocityAtRadius("P", ICB_RADIUS_KM, "below"), 11.03);
  assert.equal(velocityAtRadius("S", ICB_RADIUS_KM, "below"), 3.50);
});

test("Kola borehole ratio and arc degree constants", () => {
  assert.equal(KOLA_DEPTH_KM, 12.262);
  assert.ok(Math.abs(KOLA_RADIUS_PERCENT - 0.1925) < 0.001);
  assert.equal(KOLA_RADIUS_PERCENT.toFixed(2), "0.19");
  assert.ok(Math.abs(KM_PER_DEG - 111.19) < 0.01);
});

test("M2: Exact land-station PREM shadow benchmarks across h = 0, 10, 150, 600 km (+/- 0.5 deg)", () => {
  const targets = [
    { h: 0, p: 97.83, s: 103.11, pkp: 144.73 },
    { h: 10, p: 97.81, s: 103.09, pkp: 144.71 },
    { h: 150, p: 97.38, s: 102.63, pkp: 144.38 },
    { h: 600, p: 95.59, s: 100.79, pkp: 142.99 },
  ];
  for (const t of targets) {
    const m = computeSeismicModel(t.h);
    const e = m.shadowEdges;
    assert.ok(
      Math.abs(e.pShadowStartDeg - t.p) <= 0.5,
      `h=${t.h}: P shadow ${e.pShadowStartDeg.toFixed(2)} vs ${t.p}`
    );
    assert.ok(
      Math.abs(e.sShadowStartDeg - t.s) <= 0.5,
      `h=${t.h}: S shadow ${e.sShadowStartDeg.toFixed(2)} vs ${t.s}`
    );
    assert.ok(
      Math.abs(e.pkpCausticDeg - t.pkp) <= 0.5,
      `h=${t.h}: PKP caustic ${e.pkpCausticDeg.toFixed(2)} vs ${t.pkp}`
    );
  }
  // P_diff reconciliation note present in shared strings
  assert.match(SW_STRINGS.pDiffNote, /P_diff/);
  assert.match(SW_STRINGS.pDiffNote, /103 to 142/);
  // Dynamic S-shadow string reflects 600 km depth (101 deg)
  assert.match(formatSShadowString(100.79), /101 degrees/);
});

test("M3: PKIKP arrives inside the P-wave shadow zone (116-180 deg, Inge Lehmann 1936)", () => {
  const m = computeSeismicModel(10);
  assert.ok(m.shadowEdges.pkikpMinDeg >= 115 && m.shadowEdges.pkikpMinDeg <= 120);
  assert.equal(m.shadowEdges.pkikpMaxDeg, 180.0);

  // Station at 128 deg is inside P shadow zone: no direct P, no PKP, PKIKP only when enabled
  const guidedArr = arrivalsAtDistance(10, 128, { includePkikp: false });
  assert.equal(guidedArr.tP, null);
  assert.equal(guidedArr.tS, null);
  assert.equal(guidedArr.tPKP, null);
  assert.equal(guidedArr.tPKIKP, null);
  assert.equal(guidedArr.inPShadow, true);
  assert.equal(guidedArr.inSShadow, true);

  const exploreArr = arrivalsAtDistance(10, 128, { includePkikp: true });
  assert.ok(exploreArr.tPKIKP !== null && exploreArr.tPKIKP > 1100 && exploreArr.tPKIKP < 1200);
  assert.match(SW_STRINGS.pkikpLehmann, /Inge Lehmann/);
  assert.match(SW_STRINGS.pkikpLehmann, /1936/);
});

test("M4: Analytical linear turning point, exact nonzero u=0 limit, antipodal p=0 ray, and monotonic S-P envelope", () => {
  // Analytical turning radius on a lower-mantle segment
  const seg = PREM_SEGMENTS_P.find((s) => s.rTop === 4500 && s.rBot === 4400);
  assert.ok(seg);
  const pMid = 0.5 * (seg.etaTop + seg.etaBot);
  const rTurn = analyticalTurningRadius(seg, pMid);
  assert.ok(rTurn > seg.rBot && rTurn < seg.rTop);
  const vTurn = seg.a + seg.b * rTurn;
  assert.ok(Math.abs(rTurn / vTurn - pMid) < 1e-9, "r_t / v(r_t) must equal p");

  // Exact nonzero u = 0 integrand limit
  const lim = turningIntegrandAtZero(seg, rTurn, seg.rTop, pMid);
  assert.ok(lim.dDeltaDu > 0 && Number.isFinite(lim.dDeltaDu), "u=0 delta limit must be finite & nonzero");
  assert.ok(lim.dTimeDu > 0 && Number.isFinite(lim.dTimeDu), "u=0 time limit must be finite & nonzero");

  // Exact antipodal p = 0 ray (180 deg, ~1210.5 s at h = 0, zero NaN)
  const antip = traceSingleRay("PKIKP", 0, 0, true);
  assert.ok(antip);
  assert.equal(antip.deltaDeg, 180.0);
  assert.ok(Math.abs(antip.timeSec - 1210.5) < 0.5);
  assert.ok(antip.polyline.every((pt) => Number.isFinite(pt.r) && Number.isFinite(pt.theta) && Number.isFinite(pt.t)));

  // First-arrival S-P curve is strictly non-decreasing across all depths
  for (const h of [10, 150, 600]) {
    const curve = buildSPLagCurve(h);
    assert.ok(curve.length > 350);
    for (let i = 1; i < curve.length; i++) {
      assert.ok(curve[i].spLagSec >= curve[i - 1].spLagSec, `Non-monotonic S-P at h=${h} deg=${curve[i].deltaDeg}`);
    }
  }
});

test("Triangulation recovers known epicenters within < 1 km across 25 seeded cases & rubric scoring", () => {
  for (let seed = 2001; seed <= 2025; seed++) {
    const mq = generateMysteryQuake(seed);
    const solved = solveEpicenter(
      mq.stations.map((s) => ({
        lat: s.lat,
        lon: s.lon,
        deltaDeg: spLagToDeltaDeg(s.spLagSec, mq.depthKm),
      }))
    );
    const errKm = surfaceDistanceKm(mq.epicenter, solved);
    assert.ok(errKm < 1.0, `Seed ${seed} triangulation error ${errKm} km >= 1 km`);
  }
  assert.equal(scoreMysteryGuess({ lat: 0, lon: 0 }, { lat: 0.5, lon: 0 }).rubric, "Got It");
  assert.equal(scoreMysteryGuess({ lat: 0, lon: 0 }, { lat: 3.5, lon: 0 }).rubric, "Getting There");
  assert.equal(scoreMysteryGuess({ lat: 0, lon: 0 }, { lat: 8.0, lon: 0 }).rubric, "Got Stuck");
});

test("Hygiene: zero em dashes, zero en dashes, zero external CDN URLs across all Sim 1 files", () => {
  const roots = [
    "public/study-seismic-waves.html",
    "public/seismic-waves",
    "docs/seismic-waves-science.md",
    "tests/seismic-waves.test.mjs",
    "tests/seismic-waves-vr.test.mjs",
  ];
  const files = [];
  const walk = (p) => {
    if (!fs.existsSync(p)) return;
    const st = fs.statSync(p);
    if (st.isDirectory()) {
      for (const name of fs.readdirSync(p)) walk(path.join(p, name));
    } else {
      files.push(p);
    }
  };
  roots.forEach(walk);
  assert.ok(files.length >= 10);

  for (const f of files) {
    const txt = fs.readFileSync(f, "utf8");
    assert.equal(/[\u2013\u2014]/.test(txt), false, `Found em/en dash in ${f}`);
    assert.equal(/https?:\/\/(cdn|unpkg|jsdelivr|cdnjs)/i.test(txt), false, `Found CDN URL in ${f}`);
  }
});
