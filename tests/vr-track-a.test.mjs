import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  ORBIT_LAB_DIORAMA,
  ORBIT_LAB_DISCLAIMERS,
  ORBIT_LAB_VIEWPOINTS,
  computeReferenceTable,
  createOrbitLabVRState,
} from "../public/orbit-lab/vr/ol-vr-state.js";

import {
  KEPLER_DIORAMA,
  KEPLER_DISCLAIMERS,
  KEPLER_VIEWPOINTS,
  solveKeplerEquation,
  orbitalPositionAtMeanAnomaly,
  computeEqualAreaWedges,
  computeCircularMotionVectors,
  computeReleasedTrajectory,
  computeGalileanThirdLaw,
  createKeplerVRState,
} from "../public/kepler-circles/vr/kc-vr-math.js";

import {
  REAL,
  RANGE_REAL,
  ECLIPSE_DIORAMA,
  ECLIPSE_VIEWPOINTS,
  JASPER_2024_TOTALITY_PRESET,
  computeGeometry,
  classifySolarEclipse,
  classifyLunarEclipse,
  searchEclipseMoment,
  applyJasper2024Preset,
  createEclipsesVRState,
} from "../public/eclipses/vr/ec-geom.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function readJSON(relPath) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, relPath), "utf8"));
}

/* ======================== 1. ORBIT LAB VR ======================== */

test("Orbit Lab VR: reference table matches Tesla-verified constants and disclaimers", () => {
  const orbits = readJSON("public/orbit-lab/assets/orbits.json");
  const table = computeReferenceTable(orbits);
  const byId = Object.fromEntries(table.map((r) => [r.id, r]));

  assert.ok(Math.abs(byId.Surface.gNkg - 9.778) < 0.01);
  assert.ok(Math.abs(byId.ISS.gNkg - 8.66) < 0.02, "ISS g should be ~8.66 N/kg (~89% of surface)");
  assert.ok(Math.abs(byId.ISS.vCircMs - 7662) < 5);
  assert.ok(Math.abs(byId.GEO.periodHours - 23.93) < 0.05);
  assert.ok(byId.GPS.note.includes("typical GPS altitude"), "GPS must note typical altitude, not a unit constant");
  assert.ok(ORBIT_LAB_DISCLAIMERS.moon.includes("384,400 km"), "Moon ruler must include compressed-distance disclaimer");
});

test("Orbit Lab VR: preset lock rules (L1 S8 cap, L5 S8 circular orbit & escape badge)", () => {
  const orbits = readJSON("public/orbit-lab/assets/orbits.json");
  const lessons = readJSON("public/orbit-lab/assets/lesson-presets.json");

  const l1 = createOrbitLabVRState(orbits, lessons, "l1-s8");
  assert.equal(l1.config.lockOrbitAndEscape, true);
  assert.equal(l1.config.maxSpeedMs, 600);
  l1.setSpeed(9000);
  assert.equal(l1.state.launchSpeedMs, 600, "L1 S8 must cap launch speed at 600 m/s");
  assert.equal(l1.toggleReadouts(), false, "L1 S8 locks readouts");

  const l5 = createOrbitLabVRState(orbits, lessons, "l5-s8");
  assert.equal(l5.config.hideCircularSpeedLabel, true);
  const circShot = l5.fire(l5.config.vc);
  assert.equal(circShot.kind, "circular", "Shot 5 at exact v_c must close into a circular orbit");

  const ellShot = l5.fire(l5.config.vc + 400);
  assert.equal(ellShot.kind, "orbit", "Slightly above v_c must close into an elliptical orbit");

  const escShot = l5.fire(l5.config.vesc + 200);
  assert.equal(escShot.kind, "escape");
  assert.equal(l5.state.resultBadge.label, "This shot does not come back.");

  assert.equal(ORBIT_LAB_DIORAMA.snapTurnDeg, 30);
  assert.equal(ORBIT_LAB_DIORAMA.smoothFlyThrough, false);
  assert.equal(ORBIT_LAB_DIORAMA.maxBubbleRadiusM, 1.4);
  assert.equal(ORBIT_LAB_VIEWPOINTS.length, 4);
});

/* ======================== 2. KEPLER AND CIRCLES VR ======================== */

test("Kepler VR: Kepler equation solver M = E - e sin(E) converges to < 1e-10", () => {
  const eccentricities = [0.0, 0.2, 0.5, 0.7, 0.967];
  const meanAnomalies = [0, 0.25, 1.0, Math.PI / 2, Math.PI, 4.5, 6.0];
  for (const e of eccentricities) {
    for (const M of meanAnomalies) {
      const E = solveKeplerEquation(M, e);
      const residual = Math.abs(E - e * Math.sin(E) - M);
      assert.ok(residual < 1e-10, "Residual too large for e=" + e + ", M=" + M + ": " + residual);
    }
  }
});

test("Kepler VR: 2nd Law equal-area wedges around occupied focus match across perihelion and aphelion", () => {
  const eccentricities = [0.0, 0.2, 0.5, 0.7];
  const a = 2.0;
  for (const e of eccentricities) {
    const wedges = computeEqualAreaWedges(a, e, 12, 40);
    assert.equal(wedges.length, 12);
    const periWedge = wedges[0];
    const aphWedge = wedges[6];

    // Both perihelion and aphelion wedges must match analytic area (pi*a*b/12) tightly.
    for (const w of wedges) {
      assert.deepEqual(w.focus, { x: 0, y: 0, z: 0 }, "Wedge apex must be the occupied focus (0,0)");
      assert.ok(
        w.relativeError < 0.005,
        "Wedge " + w.index + " area error too large for e=" + e + ": " + w.relativeError
      );
    }

    const ratio = periWedge.numericArea / aphWedge.numericArea;
    assert.ok(
      Math.abs(ratio - 1.0) < 0.005,
      "Perihelion vs aphelion wedge area ratio must be ~1.0 for e=" + e + ", got " + ratio
    );

    // Also verify orbital position at M=0 is perihelion a(1-e) and M=pi is aphelion -a(1+e).
    const pPeri = orbitalPositionAtMeanAnomaly(a, e, 0);
    const pAph = orbitalPositionAtMeanAnomaly(a, e, Math.PI);
    assert.ok(Math.abs(pPeri.x - a * (1 - e)) < 1e-9);
    assert.ok(Math.abs(pAph.x + a * (1 + e)) < 1e-9);
  }
});

test("Kepler VR: ZERO outward force arrows and exact straight-line tangent release", () => {
  const vecs = computeCircularMotionVectors(0.30, Math.PI / 4, 0.5);
  assert.equal(vecs.hasOutwardForce, false);
  assert.equal(vecs.outwardForce, null);
  assert.equal(vecs.arrows.length, 2);
  for (const arrow of vecs.arrows) {
    assert.equal(arrow.isOutward, false, "No arrow may ever point outward");
  }
  const dot = vecs.tangentDir.x * vecs.inwardDir.x + vecs.tangentDir.y * vecs.inwardDir.y;
  assert.ok(Math.abs(dot) < 1e-12, "Velocity must be perpendicular to inward force");

  const p0 = computeReleasedTrajectory(0.30, 0, 1.0, 0);
  const p1 = computeReleasedTrajectory(0.30, 0, 1.0, 0.5);
  // At angle 0, position is (0.30, 0), tangent is (0, +1), so after 0.5 s at speed 1 -> (0.30, 0.50).
  assert.ok(Math.abs(p0.x - 0.30) < 1e-12 && Math.abs(p0.y) < 1e-12);
  assert.ok(Math.abs(p1.x - 0.30) < 1e-12 && Math.abs(p1.y - 0.50) < 1e-12);
  assert.equal(p1.hasOutwardForce, false);
});

test("Kepler VR: Galilean moons 3rd Law table and ellipse geometry", () => {
  const kepler = readJSON("public/kepler-circles/assets/kepler.json");
  const lessons = readJSON("public/kepler-circles/assets/lesson-presets.json");
  const moons = computeGalileanThirdLaw(kepler);
  assert.equal(moons.length, 4);
  for (const m of moons) {
    assert.ok(m.t2OverA3 > 0.0150 && m.t2OverA3 < 0.0154, m.name + " T^2/a^3 out of range: " + m.t2OverA3);
  }

  const ctrl = createKeplerVRState(kepler, lessons, "l3-s6");
  assert.equal(ctrl.state.mode, "ellipses");
  ctrl.selectBody("Halley");
  const halley = ctrl.getActiveEllipse();
  assert.ok(Math.abs(halley.emptyFocus.x - (-2 * halley.a * halley.e)) < 1e-9);
  assert.ok(Math.abs(halley.center.x - (-halley.a * halley.e)) < 1e-9);
  assert.equal(KEPLER_DISCLAIMERS.halleyClipped, "comet orbit continues beyond view");
  assert.equal(KEPLER_DIORAMA.snapTurnDeg, 30);
  assert.equal(KEPLER_VIEWPOINTS.length, 3);
});

/* ======================== 3. ECLIPSES VR ======================== */

test("Eclipses VR: zero CDN r160 imports remain and vendored Three r170 path exists", () => {
  const html = fs.readFileSync(path.join(ROOT, "public/study-eclipses.html"), "utf8");
  assert.equal(html.includes("three@0.160.0"), false, "CDN r160 URL must be removed from study-eclipses.html");
  assert.equal(html.includes("cdn.jsdelivr.net/npm/three"), false, "No external CDN Three.js URLs allowed");
  assert.equal(html.includes("./vendor/three/three.module.min.js"), true, "Must import vendored Three.js r170");
  assert.equal(fs.existsSync(path.join(ROOT, "public/vendor/three/three.module.min.js")), true);
});

test("Eclipses VR: Jasper, IN April 8, 2024 totality preset verified against Tesla numbers", () => {
  const res = applyJasper2024Preset();
  assert.equal(res.preset.id, "jasper-2024-totality");
  assert.equal(res.preset.dateISO, "2024-04-08");
  assert.equal(res.preset.location.latDeg, 38.39);
  assert.equal(res.preset.location.lonDeg, -86.93);
  assert.equal(res.params.earthMoonDistance, 363300);
  assert.equal(res.solar.type, "total", "Jasper 2024 preset must classify as total solar eclipse");
  assert.ok(Math.abs(res.solar.umbraRadiusAtEarthKm - 46.7) < 1.5, "Umbra at Earth center should be ~46.7 km");
  assert.ok(Math.abs(res.solar.umbraRadiusAtSurfaceKm - 76.3) < 1.5, "Umbra at sub-solar surface should be ~76.3 km");
  assert.ok(JASPER_2024_TOTALITY_PRESET.note.includes("crossed southern Indiana, including the Jasper area"));
});

test("Eclipses VR: all 7 Jump to Eclipse Type presets succeed and tilt 0 yields frequent eclipses", () => {
  const solarTypes = ["total", "annular", "hybrid", "partial"];
  const lunarTypes = ["total", "partial", "penumbral"];

  for (const t of solarTypes) {
    const found = searchEclipseMoment(REAL, RANGE_REAL, "solar", t);
    assert.ok(found, "Expected solar eclipse match for type " + t);
    const geom = computeGeometry({ ...REAL, earthMoonDistance: found.earthMoonDistance }, found.day);
    assert.equal(classifySolarEclipse(geom).type, t);
  }
  for (const t of lunarTypes) {
    const found = searchEclipseMoment(REAL, RANGE_REAL, "lunar", t);
    assert.ok(found, "Expected lunar eclipse match for type " + t);
    const geom = computeGeometry({ ...REAL, earthMoonDistance: found.earthMoonDistance }, found.day);
    assert.equal(classifyLunarEclipse(geom).type, t);
  }

  // Count eclipse days over 1 year with real tilt (5.145 deg) vs 0 deg tilt.
  let countTilted = 0;
  let countFlat = 0;
  for (let d = 0; d < 365; d += 0.5) {
    const gT = computeGeometry(REAL, d);
    if (classifySolarEclipse(gT).type !== "none" || classifyLunarEclipse(gT).type !== "none") countTilted++;
    const gF = computeGeometry({ ...REAL, inclinationDeg: 0 }, d);
    if (classifySolarEclipse(gF).type !== "none" || classifyLunarEclipse(gF).type !== "none") countFlat++;
  }
  assert.ok(countFlat > countTilted * 2, "Zero tilt must produce far more eclipses than 5.145 deg tilt");

  assert.equal(ECLIPSE_DIORAMA.smoothFlyThrough, false, "VR must disable smooth camera fly-throughs");
  assert.equal(ECLIPSE_DIORAMA.fadeBlinkMs, 150);
  assert.equal(ECLIPSE_DIORAMA.snapTurnDeg, 30);
  assert.equal(ECLIPSE_VIEWPOINTS.length, 3);

  const ctrl = createEclipsesVRState();
  const jasper = ctrl.applyJasper2024();
  assert.equal(jasper.solar.type, "total");
  assert.equal(ctrl.state.activePresetId, "jasper-2024-totality");
});

/* ======================== 4. HYGIENE ======================== */

test("Track A hygiene: zero Unicode em dashes in all new Track A files", () => {
  const newFiles = [
    "public/orbit-lab/vr/ol-vr-state.js",
    "public/orbit-lab/vr/ol-vr.js",
    "public/kepler-circles/vr/kc-vr-math.js",
    "public/kepler-circles/vr/kc-vr.js",
    "public/eclipses/vr/ec-geom.js",
    "public/eclipses/vr/ec-vr.js",
    "tests/vr-track-a.test.mjs",
  ];
  for (const rel of newFiles) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.equal(content.includes("\u2014"), false, "Em dash found in " + rel);
  }
});
