import test from "node:test";
import assert from "node:assert/strict";
import {
  R_EARTH,
  T_SIDEREAL_EARTH,
  OMEGA_EARTH,
  JASPER_LAT_DEG,
  JASPER_LON_DEG,
  TURNTABLE_LABEL,
  TURNTABLE_M1_NOTE,
  MODE_B_MODEL_BADGE,
  PLANET_PRESETS,
  LAUNCH_PRESETS,
  ROSSBY_PRESETS,
  coriolisParameter,
  eotvosAcceleration,
  evaluateFlatTurntable,
  simulateFlatTurntable,
  simulateSphereParcel,
  geodesicPlaneError,
  formatSpinRatio,
  geostrophicAndEkman,
  computeCirculationRegime,
  rossbyNumber,
  classifyRossby,
  analyzeRossbyScale,
} from "../public/coriolis-winds/cw-physics.js";

test("Benchmark 1-3: Coriolis parameter f(phi) at Equator, Jasper IN, and Southern Mirror", () => {
  assert.ok(Math.abs(coriolisParameter(0)) < 1e-12, "f(0) === 0");
  const fJasper = coriolisParameter(JASPER_LAT_DEG);
  assert.ok(Math.abs(fJasper - 9.059e-5) < 5e-7, "f(38.4N) ~ 9.059e-5 s^-1, got " + fJasper);
  const fSouth = coriolisParameter(-JASPER_LAT_DEG);
  assert.strictEqual(fSouth, -fJasper, "exact odd symmetry f(-phi) === -f(phi)");
  assert.ok(Math.abs(coriolisParameter(90) - 2 * OMEGA_EARTH) < 1e-12);
});

test("Mandatory Fix M1: Mode A1 is explicitly a FLAT frictionless turntable (unbalanced centrifugal off-center)", () => {
  assert.match(TURNTABLE_LABEL, /Flat Frictionless Turntable/i);
  assert.doesNotMatch(TURNTABLE_LABEL, /parabolic/i);
  assert.doesNotMatch(TURNTABLE_M1_NOTE, /parabolic/i);

  // Pole-origin launch (r0 = 0): pure straight line in inertial frame
  const pts = simulateFlatTurntable({ x0: 0, y0: 0, headingDeg: 0, speed: 0.25, omegaEff: 0.5, duration: 4, steps: 40 });
  for (const p of pts) {
    assert.ok(Math.abs(p.xI) < 1e-12, "straight radial inertial line");
  }
  const end = pts[pts.length - 1];
  assert.ok(end.xR > 0, "rightward deflection in NH rotating frame");

  // Off-center stationary release exhibits outward centrifugal acceleration (+Omega^2 * r)
  const dt = 0.001;
  const s1 = evaluateFlatTurntable({ x0: 1, y0: 0, vxR0: 0, vyR0: 0, omegaEff: 1.0, t: dt });
  const aRx = (2 * (s1.xR - 1)) / (dt * dt);
  assert.ok(Math.abs(aRx - 1.0) < 1e-3, "outward centrifugal accel +Omega^2 r ~ +1.0, got " + aRx);
});

test("Mandatory Fix M2 (Benchmark 4): Zero-spin parity split cleanly between Mode A1 and Mode A2 great circles", () => {
  // Part 1: Mode A1 flat turntable with Omega = 0 -> |delta_bearing| < 1e-6 deg and exact parity across all headings
  for (const headingDeg of [0, 37, 90, 145, 225, 315]) {
    const pts = simulateFlatTurntable({ x0: 0.2, y0: -0.1, headingDeg, speed: 0.3, omegaEff: 0, duration: 3, steps: 60 });
    for (const p of pts) {
      assert.ok(Math.abs(p.xI - p.xR) < 1e-9, "A1 zero-spin x parity");
      assert.ok(Math.abs(p.yI - p.yR) < 1e-9, "A1 zero-spin y parity");
      assert.ok(Math.abs(p.bearingDeltaDeg) < 1e-6, "A1 zero-spin bearing delta < 1e-6 deg");
    }
  }

  // Part 2: Mode A2 3D sphere with Omega = 0:
  // (a) Meridional (0/180 deg) and Equatorial (0 deg) launches have |delta_bearing| < 1e-6 deg
  for (const cfg of [
    { latDeg: 38.4, headingDeg: 0 },
    { latDeg: -38.4, headingDeg: 180 },
    { latDeg: 0, headingDeg: 90 },
    { latDeg: 0, headingDeg: 270 },
  ]) {
    const pts = simulateSphereParcel({ ...cfg, lonDeg: JASPER_LON_DEG, v0: 100, omega: 0, duration: 1800, dt: 30 });
    for (const p of pts) {
      assert.ok(Math.abs(p.inertialLonDeg - p.lonDeg) < 1e-9, "exact lambda_I === lambda parity");
      assert.ok(Math.abs(p.bearingDeltaDeg) < 1e-6, "meridional/equatorial zero-spin bearing delta < 1e-6");
      const gcErr = geodesicPlaneError(cfg.latDeg, JASPER_LON_DEG, cfg.headingDeg, p.latDeg, p.lonDeg);
      assert.ok(gcErr < 1e-9, "geodesic plane error < 1e-9, got " + gcErr);
    }
  }

  // (b) Oblique launch from Equator (45 deg) moves off-equator: geodesic plane error < 1e-9
  const eqOblique = simulateSphereParcel({ latDeg: 0, lonDeg: JASPER_LON_DEG, headingDeg: 45, v0: 100, omega: 0, duration: 1800, dt: 30 });
  for (const p of eqOblique) {
    assert.ok(Math.abs(p.inertialLonDeg - p.lonDeg) < 1e-9, "exact lambda_I === lambda parity");
    assert.ok(geodesicPlaneError(0, JASPER_LON_DEG, 45, p.latDeg, p.lonDeg) < 1e-9, "oblique geodesic plane error < 1e-9");
  }

  // (c) General non-meridional launch at 38.4N (due East): compass bearing shifts ~+1.28 deg
  // due to meridian convergence, while geodesic lateral deflection |r_hat . n_gc| < 1e-9!
  const eastZero = simulateSphereParcel({
    latDeg: 38.4,
    lonDeg: JASPER_LON_DEG,
    headingDeg: 90,
    v0: 100,
    omega: 0,
    duration: 1800,
    dt: 30,
  });
  const lastEast = eastZero[eastZero.length - 1];
  assert.ok(Math.abs(lastEast.inertialLonDeg - lastEast.lonDeg) < 1e-9, "exact lambda_I === lambda parity");
  assert.ok(lastEast.bearingDeltaDeg > 1.2 && lastEast.bearingDeltaDeg < 1.35, "great-circle bearing shift ~+1.28 deg, got " + lastEast.bearingDeltaDeg);
  for (const p of eastZero) {
    const gcErr = geodesicPlaneError(38.4, JASPER_LON_DEG, 90, p.latDeg, p.lonDeg);
    assert.ok(gcErr < 1e-9, "zero geodesic lateral deflection |r_hat . n_gc| < 1e-9, got " + gcErr);
  }
});

test("Benchmark 5 & Q2: Hemisphere deflection signs (including E-W deflection at non-zero latitude)", () => {
  // NH Northward -> deflects East (right), u > 0
  const nhNorth = simulateSphereParcel({ latDeg: 38.4, headingDeg: 0, v0: 100, duration: 1800, dt: 60 });
  assert.ok(nhNorth[nhNorth.length - 1].u > 15, "38.4N Northward deflects East (u > 0)");

  // SH Northward -> deflects West (left), u < 0
  const shNorth = simulateSphereParcel({ latDeg: -38.4, headingDeg: 0, v0: 100, duration: 1800, dt: 60 });
  assert.ok(shNorth[shNorth.length - 1].u < -14, "38.4S Northward deflects West (u < 0)");

  // Equator due East -> v === 0 (zero horizontal deflection)
  const eqEast = simulateSphereParcel({ latDeg: 0, headingDeg: 90, v0: 100, duration: 1800, dt: 60 });
  assert.ok(Math.abs(eqEast[eqEast.length - 1].v) < 1e-12, "Equator Eastward has v === 0");

  // NH due East -> deflects South (right), v < 0
  const nhEast = simulateSphereParcel({ latDeg: 38.4, headingDeg: 90, v0: 100, duration: 1800, dt: 60 });
  assert.ok(nhEast[nhEast.length - 1].v < -15, "38.4N Eastward deflects South (v < 0)");

  // Q2 Eotvos footnote sanity check at Equator u = 100 m/s: ~0.0146 m/s^2
  const az = eotvosAcceleration(0, 100);
  assert.ok(Math.abs(az - 0.014584) < 1e-4, "Eotvos a_z ~ 0.0146 m/s^2");
});

test("Benchmark 6: Kinetic energy conservation (< 0.01% speed drift over 6 hours free flight)", () => {
  const pts = simulateSphereParcel({ latDeg: 38.4, headingDeg: 35, v0: 100, duration: 21600, dt: 60 });
  let maxRelErr = 0;
  for (const p of pts) {
    const rel = Math.abs(p.speed - 100) / 100;
    if (rel > maxRelErr) maxRelErr = rel;
  }
  assert.ok(maxRelErr < 1e-4, "Speed conserved to < 0.01%, got " + (maxRelErr * 100).toFixed(8) + "%");
});

test("Advisory Note 2: North Pole -> Jasper preset launches due South (heading 180 deg)", () => {
  const np = LAUNCH_PRESETS.find((p) => p.id === "north_pole_jasper");
  assert.ok(np, "north_pole_jasper preset exists");
  assert.strictEqual(np.headingDeg, 180, "launches due South toward Jasper");
  assert.strictEqual(np.latDeg, 89.5);
  assert.strictEqual(np.lonDeg, JASPER_LON_DEG);
});

test("Geostrophic & Ekman balance at Jasper IN", () => {
  const g = geostrophicAndEkman({ latDeg: JASPER_LAT_DEG, pgfMag: 2.0e-3, dragK: 3.0e-5 });
  assert.ok(Math.abs(g.ekmanAngleDeg - 18.32) < 0.1, "Ekman angle ~ 18.3 deg, got " + g.ekmanAngleDeg);
  assert.strictEqual(g.cycloneSpin, "CCW");
});

test("Benchmark 7 & Mandatory Fix M3 & Q5: Rossby Number presets and classification alignment", () => {
  const sink = analyzeRossbyScale({ U: 0.5, L: 0.3, latDeg: 38.4 });
  assert.ok(sink.Ro > 1e4, "Sink Ro > 1e4");
  assert.strictEqual(sink.regime.code, "NEGLIGIBLE");

  // M3: Preset 3b Supercell Mesocyclone (Ro = 33.1) MUST classify as NEGLIGIBLE
  const meso = ROSSBY_PRESETS.find((p) => p.id === "mesocyclone");
  assert.ok(meso, "mesocyclone preset present");
  const mesoAnalysis = analyzeRossbyScale({ U: meso.U, L: meso.L, latDeg: 38.4 });
  assert.ok(Math.abs(mesoAnalysis.Ro - 33.12) < 0.2);
  assert.strictEqual(mesoAnalysis.regime.code, "NEGLIGIBLE");
  assert.match(meso.note, /Negligible/i);

  // M3 optional true TRANSITIONAL preset (L = 50 km, U = 15 m/s, Ro = 3.31)
  const front = ROSSBY_PRESETS.find((p) => p.id === "mesoscale_front");
  assert.ok(front, "true transitional mesoscale preset present");
  const frontAnalysis = analyzeRossbyScale({ U: front.U, L: front.L, latDeg: 38.4 });
  assert.ok(Math.abs(frontAnalysis.Ro - 3.31) < 0.05);
  assert.strictEqual(frontAnalysis.regime.code, "TRANSITIONAL");

  // Q5: Hurricane at 38.4N (Ro = 0.44) and 20N (Ro = 0.80)
  const hurrJasper = analyzeRossbyScale({ U: 20, L: 5e5, latDeg: 38.4 });
  assert.ok(hurrJasper.Ro < 1 && Math.abs(hurrJasper.Ro - 0.44) < 0.02);
  assert.strictEqual(hurrJasper.regime.code, "CORIOLIS_DOMINANT");
  const hurr20 = rossbyNumber({ U: 20, L: 5e5, latDeg: 20 });
  assert.ok(Math.abs(hurr20 - 0.80) < 0.02, "Hurricane at 20N Ro ~ 0.80, got " + hurr20);

  // Trade Winds / Jet Stream
  const trades = analyzeRossbyScale({ U: 15, L: 3e6, latDeg: 38.4 });
  assert.ok(trades.Ro < 0.1 && Math.abs(trades.Ro - 0.055) < 0.005);
  assert.strictEqual(trades.regime.code, "GEOSTROPHIC");

  // Equator edge case
  const eqRo = rossbyNumber({ U: 10, L: 1e5, latDeg: 0 });
  assert.strictEqual(eqRo, Infinity);
  assert.strictEqual(classifyRossby(eqRo).code, "EQUATOR_ZERO_F");
});

test("Benchmark 8 & Mandatory Fix M4 & Q3-Q4: Planetary circulation regimes, citations, and Hadley range", () => {
  const venus = computeCirculationRegime(PLANET_PRESETS.venus.omegaRatio);
  assert.strictEqual(venus.nCells, 1, "Venus N_cells === 1");
  assert.strictEqual(venus.retrograde, true);
  assert.match(PLANET_PRESETS.venus.disclaimer, /super-rotation/i);

  const earth = computeCirculationRegime(PLANET_PRESETS.earth.omegaRatio);
  assert.strictEqual(earth.nCells, 3, "Earth N_cells === 3");
  assert.ok(Math.abs(earth.hadleyEdgeDeg - 30) < 1e-9);

  const jupiter = computeCirculationRegime(PLANET_PRESETS.jupiter.omegaRatio);
  assert.ok(jupiter.nCells >= 6 && jupiter.nCells === 7, "Jupiter N_cells === 7");
  assert.match(PLANET_PRESETS.jupiter.disclaimer, /fractional \(angular\) Rhines scale/i);
  assert.match(PLANET_PRESETS.jupiter.disclaimer, /10.97 R_Earth/);

  // M4: Range check for 0.55 <= omegaMag < 1.50 -> 24.5 to 40.5 deg, Held (2000) citation (NOT Held & Hou 1980)
  const lowEdge = computeCirculationRegime(0.55);
  const highEdge = computeCirculationRegime(1.499);
  assert.ok(Math.abs(lowEdge.hadleyEdgeDeg - 40.45) < 0.1, "0.55x -> 40.45 deg, got " + lowEdge.hadleyEdgeDeg);
  assert.ok(Math.abs(highEdge.hadleyEdgeDeg - 24.5) < 0.1, "1.50x -> 24.5 deg, got " + highEdge.hadleyEdgeDeg);
  assert.match(MODE_B_MODEL_BADGE, /Held 2000/i);
  assert.match(MODE_B_MODEL_BADGE, /Walker & Schneider 2006/i);
  assert.doesNotMatch(MODE_B_MODEL_BADGE, /Held-Hou|Held & Hou|1980/i);
});

test("Pole-crossing reflection: zero-spin poleward launch crosses North and South Poles onto opposite meridian", () => {
  // North Pole transit from 89.5 N heading due North (0 deg)
  const np = simulateSphereParcel({
    latDeg: 89.5,
    lonDeg: -86.93,
    headingDeg: 0,
    v0: 100,
    omega: 0,
    duration: 3600,
    dt: 60,
  });
  const npEnd = np[np.length - 1];
  assert.ok(npEnd.latDeg < 88.5, "Must cross North Pole and descend below 88.5 N (got " + npEnd.latDeg + ")");
  assert.ok(Math.abs(npEnd.lonDeg - 93.07) < 0.1, "Must emerge on opposite meridian +93.07 E (got " + npEnd.lonDeg + ")");
  assert.ok(npEnd.v < -95, "Must travel southward after crossing North Pole (got v=" + npEnd.v + ")");
  const npErr = geodesicPlaneError(89.5, -86.93, 0, npEnd.latDeg, npEnd.lonDeg);
  assert.ok(npErr < 1e-9, "North Pole transit stays on exact great circle (err=" + npErr + ")");

  // South Pole transit from -89.5 S heading due South (180 deg)
  const sp = simulateSphereParcel({
    latDeg: -89.5,
    lonDeg: 20,
    headingDeg: 180,
    v0: 100,
    omega: 0,
    duration: 3600,
    dt: 60,
  });
  const spEnd = sp[sp.length - 1];
  assert.ok(spEnd.latDeg > -88.5, "Must cross South Pole and ascend above -88.5 S (got " + spEnd.latDeg + ")");
  assert.ok(Math.abs(spEnd.lonDeg - -160) < 0.1, "Must emerge on opposite meridian -160 deg (got " + spEnd.lonDeg + ")");
  assert.ok(spEnd.v > 95, "Must travel northward after crossing South Pole (got v=" + spEnd.v + ")");
});

test("Spin ratio formatting preserves 4 decimals for slow rotators like Venus", () => {
  assert.equal(formatSpinRatio(-0.0041), "-0.0041x");
  assert.equal(formatSpinRatio(1.0), "+1.00x");
  assert.equal(formatSpinRatio(2.41), "+2.41x");
  assert.equal(formatSpinRatio(0), "+0.00x");
});
