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
import { applyEpicenterDelta, defaultStationsForMode, angularDistanceDeg } from "../public/seismic-waves/sw-triangulation.js";

import {
  SW_STRINGS,
  GUIDED_STEPS,
  EXIT_TICKET_ITEMS,
  formatSShadowString,
} from "../public/seismic-waves/sw-strings.js";

test("M1: Land-station PREM crust (0-15 km upper crust, no water layer v_S = 0 at surface)", () => {
  assert.equal(velocityAtDepth("P", 0, "below"), 5.80);
  assert.equal(velocityAtDepth("S", 0, "below"), 3.20);
  assert.equal(velocityAtDepth("P", 10, "above"), 5.80);
  assert.equal(velocityAtDepth("S", 10, "above"), 3.20);
  assert.equal(PREM_SEGMENTS_S[0].rTop, EARTH_RADIUS_KM);
  assert.equal(PREM_SEGMENTS_S[0].vTop, 3.20);
  assert.ok(PREM_SEGMENTS_S[0].vTop > 0);

  assert.equal(velocityAtRadius("P", CMB_RADIUS_KM, "above"), 13.72);
  assert.equal(velocityAtRadius("S", CMB_RADIUS_KM, "above"), 7.26);
  assert.equal(velocityAtRadius("P", CMB_RADIUS_KM, "below"), 8.06);
  assert.equal(velocityAtRadius("S", CMB_RADIUS_KM, "below"), 0.00);
  assert.equal(velocityAtRadius("P", ICB_RADIUS_KM, "below"), 11.03);
  assert.equal(velocityAtRadius("S", ICB_RADIUS_KM, "below"), 3.50);
});

test("Kola borehole ratio (12.262 km / 0.19%) and arc degree constants", () => {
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
    assert.ok(Math.abs(e.pShadowStartDeg - t.p) <= 0.5, `h=${t.h} P ${e.pShadowStartDeg}`);
    assert.ok(Math.abs(e.sShadowStartDeg - t.s) <= 0.5, `h=${t.h} S ${e.sShadowStartDeg}`);
    assert.ok(Math.abs(e.pkpCausticDeg - t.pkp) <= 0.5, `h=${t.h} PKP ${e.pkpCausticDeg}`);
  }
  assert.match(SW_STRINGS.pDiffNote, /P_diff/);
  assert.match(SW_STRINGS.sksNote, /SKS/);
  assert.match(SW_STRINGS.regionalRule, /8 times/);
  assert.match(formatSShadowString(100.79), /101 degrees/);
});

test("M3: PKIKP arrives inside the P-wave shadow zone (116-180 deg, Inge Lehmann 1936)", () => {
  const m = computeSeismicModel(10);
  assert.ok(m.shadowEdges.pkikpMinDeg >= 115 && m.shadowEdges.pkikpMinDeg <= 120);
  assert.equal(m.shadowEdges.pkikpMaxDeg, 180.0);

  const guidedArr = arrivalsAtDistance(10, 128, { includePkikp: false });
  assert.equal(guidedArr.tP, null);
  assert.equal(guidedArr.tS, null);
  assert.equal(guidedArr.tPKP, null);
  assert.equal(guidedArr.tPKIKP, null);
  assert.equal(guidedArr.inPShadow, true);

  const exploreArr = arrivalsAtDistance(10, 128, { includePkikp: true });
  assert.ok(exploreArr.tPKIKP !== null && exploreArr.tPKIKP > 1100 && exploreArr.tPKIKP < 1200);
  assert.match(SW_STRINGS.pkikpLehmann, /Inge Lehmann/);
  assert.match(SW_STRINGS.pkikpLehmann, /1936/);
});

test("M4: Analytical turning point, exact u=0 limit, antipodal p=0 ray, and < 5 km S-P round-trip across d = 1..95 deg for all 4 depths", () => {
  const seg = PREM_SEGMENTS_P.find((s) => s.rTop === 4500 && s.rBot === 4400);
  assert.ok(seg);
  const pMid = 0.5 * (seg.etaTop + seg.etaBot);
  const rTurn = analyticalTurningRadius(seg, pMid);
  assert.ok(rTurn > seg.rBot && rTurn < seg.rTop);
  assert.ok(Math.abs(rTurn / (seg.a + seg.b * rTurn) - pMid) < 1e-9);

  const lim = turningIntegrandAtZero(seg, rTurn, seg.rTop, pMid);
  assert.ok(lim.dDeltaDu > 0 && Number.isFinite(lim.dDeltaDu));
  assert.ok(lim.dTimeDu > 0 && Number.isFinite(lim.dTimeDu));

  const antip = traceSingleRay("PKIKP", 0, 0, true);
  assert.ok(antip);
  assert.equal(antip.deltaDeg, 180.0);
  assert.ok(Math.abs(antip.timeSec - 1210.5) < 0.5);
  assert.ok(antip.polyline.every((pt) => Number.isFinite(pt.r) && Number.isFinite(pt.theta) && Number.isFinite(pt.t)));

  // Tesla Fix 1: < 5.0 km S-P inversion error across d = 1..95 deg (0.5 deg step) for h = 0, 10, 150, 600 km
  for (const h of [0, 10, 150, 600]) {
    let prevLag = -1;
    for (let d = 1; d <= 95; d += 0.5) {
      const arr = arrivalsAtDistance(h, d);
      assert.ok(arr.spLagSec !== null, `Missing S-P at h=${h}, d=${d}`);
      if (prevLag >= 0) {
        assert.ok(arr.spLagSec >= prevLag - 1e-9, `Raw non-monotonic S-P at h=${h}, d=${d}`);
      }
      prevLag = arr.spLagSec;
      const inv = spLagToDeltaDeg(arr.spLagSec, h);
      const errKm = Math.abs(inv - d) * KM_PER_DEG;
      assert.ok(errKm < 5.0, `S-P round-trip error ${errKm.toFixed(2)} km >= 5 km at h=${h}, d=${d}`);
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

test("Pedagogy guardrails: unspoiled Guided Steps 1-2, no Auto-Solve, visual Exit Ticket with rubric & What's confusing?", () => {
  // (a) Step 1 and Step 2 prompts must NOT spoil the liquid outer core or shadow zone angles!
  const step1Prompt = (GUIDED_STEPS[0].title + " " + GUIDED_STEPS[0].prompt).toLowerCase();
  const step2Prompt = (GUIDED_STEPS[1].title + " " + GUIDED_STEPS[1].prompt).toLowerCase();
  assert.equal(/liquid/.test(step1Prompt), false, "Step 1 prompt must not spoil liquid outer core");
  assert.equal(/12\.262/.test(step1Prompt), false, "Step 1 prompt must not spoil Kola depth before drilling");
  assert.equal(/liquid/.test(step2Prompt), false, "Step 2 prompt must not spoil liquid outer core");
  assert.equal(/shadow/.test(step2Prompt), false, "Step 2 prompt must not spoil shadow zone before observation");

  // (b) Zero Auto-Solve button anywhere in Desktop or VR code
  const desktopCode = fs.readFileSync("public/seismic-waves/sw-desktop.js", "utf8");
  const vrHudCode = fs.readFileSync("public/seismic-waves/vr/swv-hud.js", "utf8");
  const vrLayoutCode = fs.readFileSync("public/seismic-waves/vr/swv-layout.js", "utf8");
  assert.equal(/auto-?solve/i.test(desktopCode), false, "Desktop must not have Auto-Solve");
  assert.equal(/auto-?solve/i.test(vrHudCode + vrLayoutCode), false, "VR must not have Auto-Solve");

  // (c) Exit Ticket with visual items, "What's confusing?", and Got It / Getting There / Got Stuck
  assert.ok(EXIT_TICKET_ITEMS.length >= 3);
  assert.match(desktopCode, /What\'s confusing\?/);
  assert.match(desktopCode, /Got It/);
  assert.match(desktopCode, /Getting There/);
  assert.match(desktopCode, /Got Stuck/);
  assert.match(vrHudCode, /What's confusing?/);
  assert.match(vrHudCode, /Got It/);

  // (d) Standards & notes verified in docs and UI
  const sciDoc = fs.readFileSync("docs/seismic-waves-science.md", "utf8");
  assert.match(sciDoc, /ES 6\.1/);
  assert.match(sciDoc, /ES 6\.7/);
  assert.match(sciDoc, /HS-ESS2-3/);
  assert.match(desktopCode, /SW_STRINGS\.sksNote/);
  assert.match(desktopCode, /SW_STRINGS\.regionalRule/);
});

test("Hygiene: zero em dashes, zero en dashes, zero external CDN URLs, corners & OG tags present", () => {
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
    if (/\.(glb|png|jpg|jpeg|webp|woff2?)$/i.test(f)) continue;
    const txt = fs.readFileSync(f, "utf8");
    assert.equal(/[\u2013\u2014]/.test(txt), false, `Found em/en dash in ${f}`);
    assert.equal(/https?:\/\/(cdn|unpkg|jsdelivr|cdnjs)/i.test(txt), false, `Found CDN URL in ${f}`);
  }

  const html = fs.readFileSync("public/study-seismic-waves.html", "utf8");
  assert.match(html, /corners\.css/);
  assert.match(html, /corners\.js/);
  assert.match(html, /<!-- og:start -->/);
});

test("Independent dense ray-traced reference on 0.25 deg grid (h = 0, 10, 150, 600 km including 13.25 deg)", () => {
  const buildRef = (phase, depthKm) => {
    const rSrc = EARTH_RADIUS_KM - depthKm;
    const pMaxDown = rSrc / velocityAtRadius(phase, rSrc, "below");
    const pMaxUp = Math.min(pMaxDown, rSrc / velocityAtRadius(phase, rSrc, "above"));
    const pCmb = CMB_RADIUS_KM / velocityAtRadius(phase, CMB_RADIUS_KM, "above");
    const gridN = 95 * 4 + 1;
    const best = new Float64Array(gridN).fill(Infinity);
    const sweep = (mode, pList) => {
      let prev = null;
      for (const p of pList) {
        const r = traceSingleRay(mode, depthKm, p, false);
        if (!r) { prev = null; continue; }
        if (prev && Math.abs(r.deltaDeg - prev.deltaDeg) < 15 && Math.abs(r.rTurn - prev.rTurn) < 180) {
          const dMin = Math.min(prev.deltaDeg, r.deltaDeg);
          const dMax = Math.max(prev.deltaDeg, r.deltaDeg);
          const i0 = Math.max(0, Math.ceil(dMin / 0.25 - 1e-9));
          const i1 = Math.min(gridN - 1, Math.floor(dMax / 0.25 + 1e-9));
          const span = r.deltaDeg - prev.deltaDeg;
          if (Math.abs(span) > 1e-12) {
            for (let k = i0; k <= i1; k++) {
              const frac = (k * 0.25 - prev.deltaDeg) / span;
              if (frac >= -1e-6 && frac <= 1 + 1e-6) {
                const t = prev.timeSec + Math.max(0, Math.min(1, frac)) * (r.timeSec - prev.timeSec);
                if (t < best[k]) best[k] = t;
              }
            }
          }
        }
        prev = r;
      }
    };
    if (depthKm > 0) {
      const upPs = [];
      for (let i = 0; i <= 20000; i++) {
        const f = i / 20000;
        upPs.push(pMaxUp * (1 - (1 - f) * (1 - f)) * (1 - 1e-11));
      }
      sweep(phase + "_up", upPs);
    }
    const dnPs = [];
    for (let i = 0; i <= 20000; i++) {
      dnPs.push(pCmb + 1e-4 + ((pMaxDown * 0.999999 - (pCmb + 1e-4)) * i) / 20000);
    }
    sweep(phase, dnPs);
    return best;
  };

  for (const h of [0, 10, 150, 600]) {
    const refP = buildRef("P", h);
    const refS = buildRef("S", h);
    let prevLag = -1;
    for (let k = 4; k <= 95 * 4; k++) {
      const d = k * 0.25;
      const arr = arrivalsAtDistance(h, d);
      assert.ok(Math.abs(arr.tP - refP[k]) < 0.1, "P error >= 0.1s at h=" + h + " d=" + d);
      assert.ok(Math.abs(arr.tS - refS[k]) < 0.1, "S error >= 0.1s at h=" + h + " d=" + d);
      assert.ok(arr.spLagSec > prevLag, "Non-monotonic S-P lag at h=" + h + " d=" + d);
      prevLag = arr.spLagSec;
      const invD = spLagToDeltaDeg(refS[k] - refP[k], h);
      const errKm = Math.abs(invD - d) * KM_PER_DEG;
      assert.ok(errKm < 5.0, "Physical S-P inversion error " + errKm.toFixed(2) + " km >= 5 km at h=" + h + " d=" + d);
    }
  }
});

test("Behavioral: Explore epicenter drag updates lat/lon cleanly, Explore PKIKP defaults ON, Exit Ticket selector matches", () => {
  const start = { lat: 38.4, lon: -87.6 };
  const moved = applyEpicenterDelta(start, 12.5, -6.2);
  assert.equal(typeof moved.lat, "number");
  assert.equal(typeof moved.lon, "number");
  assert.ok(Math.abs(moved.lat - 32.2) < 1e-9);
  assert.ok(Math.abs(moved.lon - -75.1) < 1e-9);
  const stations = defaultStationsForMode("explore", moved);
  for (const st of stations) {
    const d = angularDistanceDeg(moved, st);
    assert.ok(Number.isFinite(d) && d > 0 && d <= 180, "Station distance must be finite after epicenter drag");
  }

  const desktopSrc = fs.readFileSync(new URL("../public/seismic-waves/sw-desktop.js", import.meta.url), "utf8");
  assert.match(desktopSrc, /mode === "explore"\) \{\s*state\.showPkikp = true;/);
  assert.match(desktopSrc, /querySelectorAll\("\[data-exit-q\]"\)/);
  assert.match(desktopSrc, /btn\.dataset\.exitQ/);
  assert.match(desktopSrc, /btn\.dataset\.exitA/);
});
