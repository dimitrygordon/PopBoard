import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import * as fl from "../public/friction-lab/vr/fl-vr-core.js";
import * as es from "../public/em-spectrum/vr/es-vr-core.js";
import * as wv from "../public/waves/vr/wv-vr-core.js";
import * as emPhys from "../public/em-spectrum/emspec-physics.js";
import * as wvPhys from "../public/waves/waves-physics.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// ===================== #31 Friction Lab =====================

test("#31 Friction Lab: covers all 64 (8x8) object/surface pairs via two separate pickers", () => {
  assert.equal(fl.OBJECT_MATERIALS.length, 8);
  assert.equal(fl.SURFACE_MATERIALS.length, 8);
  assert.equal(Object.keys(fl.FRICTION_TABLE).length, 64);

  for (const obj of fl.OBJECT_MATERIALS) {
    for (const surf of fl.SURFACE_MATERIALS) {
      const pair = fl.getFriction(obj, surf);
      assert.ok(pair.mus > 0 && pair.muk > 0 && pair.mus >= pair.muk, obj + "|" + surf);
    }
  }
});

test("#31 Friction Lab: Tesla benchmarks (wood/wood flat & 20 deg incline, self-adjusting static friction)", () => {
  const s = fl.createFrictionVRState();
  const physFlat = fl.currentPhys(s);
  assert.ok(Math.abs(physFlat.normalForce - 98.1) < 1e-9);
  assert.ok(Math.abs(physFlat.mus * physFlat.normalForce - 49.05) < 1e-9);
  assert.ok(Math.abs(physFlat.muk * physFlat.normalForce - 29.43) < 1e-9);

  // Self-adjusting static friction matches applied pull up to mu_s * N
  for (const pull of [0, 15, 30, 49.0]) {
    const res = fl.resolveFriction({
      regime: "static",
      velocity: 0,
      appliedForce: pull,
      biasForce: 0,
      normalForce: physFlat.normalForce,
      mus: physFlat.mus,
      muk: physFlat.muk,
      mass: physFlat.mass,
    });
    assert.equal(res.regime, "static");
    assert.ok(Math.abs(res.frictionForce - -pull) < 1e-12);
    assert.equal(res.netForce, 0);
  }

  // Pushing past mu_s * N breaks away to kinetic friction
  const slipped = fl.resolveFriction({
    regime: "static",
    velocity: 0,
    appliedForce: 55,
    biasForce: 0,
    normalForce: physFlat.normalForce,
    mus: physFlat.mus,
    muk: physFlat.muk,
    mass: physFlat.mass,
  });
  assert.equal(slipped.regime, "sliding");
  assert.ok(Math.abs(slipped.frictionForce - -29.43) < 1e-9);

  // 20 deg incline holds static (mg sin 20 = 33.55 N < 46.09 N)
  s.scenario = "incline";
  s.angleDeg = 20;
  s.appliedForce = 0;
  const physInc = fl.currentPhys(s);
  assert.ok(Math.abs(physInc.normalForce - 92.1838) < 1e-2);
  const incRes = fl.resolveFriction({
    regime: "static",
    velocity: 0,
    appliedForce: 0,
    biasForce: physInc.biasForce,
    normalForce: physInc.normalForce,
    mus: physInc.mus,
    muk: physInc.muk,
    mass: physInc.mass,
  });
  assert.equal(incRes.regime, "static");
});

test("#31 Friction Lab: angled-pull normal force N = max(0, mg - |F|sin(theta)) and N=0 lift-off caption", () => {
  const s = fl.createFrictionVRState();
  s.scenario = "flat";
  s.mass = 10;
  s.pullAngleDeg = 30;
  s.appliedForce = 100;
  const physHalf = fl.currentPhys(s);
  // N = 98.1 - 100 * sin(30 deg) = 48.1 N
  assert.ok(Math.abs(physHalf.normalForce - 48.1) < 1e-9);
  assert.equal(physHalf.liftedOff, false);

  // Exceed mg with upward component -> N clamps at 0 and lift-off caption appears
  s.pullAngleDeg = 60;
  s.appliedForce = 200; // 200 * sin(60) = 173.2 N > 98.1 N
  const tel = fl.getFrictionTelemetry(s);
  assert.equal(tel.phys.normalForce, 0);
  assert.equal(tel.liftedOff, true);
  assert.ok(tel.readouts.includes(fl.LIFT_OFF_CAPTION));
});

test("#31 Friction Lab: |v| < 0.005 m/s static recapture, +/- 0.45 m bench clamp, colorblind badges, muted boot", () => {
  const s = fl.createFrictionVRState();
  assert.equal(s.muted, true);

  // Recapture static when |v| < 0.005 m/s and |drive| <= mu_s * N
  const recap = fl.resolveFriction({
    regime: "sliding",
    velocity: 0.004,
    appliedForce: 10,
    biasForce: 0,
    normalForce: 98.1,
    mus: 0.5,
    muk: 0.3,
    mass: 10,
  });
  assert.equal(recap.regime, "static");
  assert.equal(recap.acceleration, 0);

  // Fixed bench clamp at +/- 0.45 m
  s.appliedForce = 200;
  for (let i = 0; i < 40; i++) fl.stepFrictionVR(s, 0.05);
  assert.equal(s.position, fl.BENCH_HALF_LENGTH_M);
  assert.equal(s.benchClamped, true);
  assert.equal(s.paused, true);

  // Colorblind-safe motion badges carry icon + word
  assert.equal(fl.getMotionBadge(1.0, 2.0).text, ">> Speeding up");
  assert.equal(fl.getMotionBadge(1.0, -2.0).text, "|| Slowing down");
  assert.equal(fl.getMotionBadge(0.0, 1.0).text, "o Starting");
  assert.equal(fl.getMotionBadge(0.0, 0.0).text, "= Steady");
});

// ===================== #32 Electromagnetic Spectrum Explorer =====================

test("#32 EM Spectrum: read-only emspec-physics parity and SI 2019 benchmarks", () => {
  assert.equal(es.C, emPhys.C);
  assert.equal(es.H, emPhys.H);
  assert.equal(es.EV, emPhys.EV);
  assert.equal(es.KB, emPhys.KB);

  // 550 nm -> 5.451e14 Hz, 2.254 eV
  const f550 = emPhys.frequencyFromWavelength(550e-9);
  assert.ok(Math.abs(f550 - 5.45077e14) < 1e11);
  assert.ok(Math.abs(emPhys.photonEnergyEV(f550) - 2.254) < 0.01);

  // 21 cm -> 1.428 GHz
  assert.ok(Math.abs(emPhys.frequencyFromWavelength(0.21) - 1.4276e9) < 1e6);
});

test("#32 EM Spectrum: perpendicular in-phase E & B waves, captions, nearestScale, atmosphere stops", () => {
  // E along +y, B along +z -> perpendicular (E.B = 0), in phase (ey === bz), E x B along +x
  for (const x of [0, 0.07, 0.14, 0.21]) {
    const w = es.sampleEMWave(x, 0.35);
    const dot = w.ex * w.bx + w.ey * w.by + w.ez * w.bz;
    assert.equal(dot, 0);
    assert.equal(w.ey, w.bz);
    assert.deepEqual(w.propDir, [1, 0, 0]);
  }

  const s = es.createEMSpectrumVRState({ search: "?mode=wave&band=visible" });
  const telWave = es.getEMSpectrumTelemetry(s);
  assert.ok(telWave.readouts.some((l) => l.includes("in SI units B = E / c")));
  assert.ok(telWave.readouts.some((l) => l.includes("not to scale")));
  assert.equal(es.VISUAL_WAVE_HZ, 0.5);
  assert.equal(telWave.band.id, "visible");
  assert.ok(telWave.readouts.some((l) => l.includes("Visible (380 - 700 nm)")));

  // nearestScale comparator across bands
  assert.equal(es.nearestScale(0.21).id, "human");
  assert.equal(es.nearestScale(1e-10).id, "atom");

  // Atmosphere stop altitudes including gamma air showers (25 km) and clear-dry-air caption
  const sAtm = es.createEMSpectrumVRState({ search: "?mode=atmosphere&band=gamma" });
  const telAtm = es.getEMSpectrumTelemetry(sAtm);
  assert.equal(telAtm.atmosphere.stopKm, 25);
  assert.equal(telAtm.atmosphere.isGammaShower, true);
  assert.equal(telAtm.showTransmission, true);
  assert.ok(telAtm.readouts.includes(es.TRANSMISSION_CAPTION));

  // Sandbox omits transmission for desktop parity
  const sBox = es.createEMSpectrumVRState({ search: "?mode=sandbox" });
  const telBox = es.getEMSpectrumTelemetry(sBox);
  assert.equal(telBox.showTransmission, false);
  assert.ok(!telBox.readouts.includes(es.TRANSMISSION_CAPTION));

  // All 6 band names explicitly printed (never color-only)
  for (const id of es.BAND_IDS) {
    assert.ok(es.BAND_LABELS[id] && es.BAND_LABELS[id].length > 3);
  }
});

// ===================== #33 Waves & Interference =====================

test("#33 Waves & Interference: read-only parity across all 9 desktop lesson modes on 3 benches", () => {
  assert.equal(wv.MODES.length, 9);
  const expectedBenches = {
    basics: "A",
    reflect: "A",
    superpose: "A",
    standing: "A",
    sandbox: "A",
    ripple: "B",
    slit: "C",
    beats: "C",
    doppler: "C",
  };
  for (const mode of wv.MODES) {
    assert.equal(wv.benchForMode(mode), expectedBenches[mode]);
    const st = wv.createWavesVRState({ search: "?mode=" + mode });
    assert.equal(st.mode, mode);
    const tel = wv.getWavesTelemetry(st);
    assert.equal(tel.bench, expectedBenches[mode]);
    assert.deepEqual(tel.readoutValues, wvPhys.readouts(mode, st.sim));
  }

  // Colorblind-safe cyan solid vs gold dashed waves + marker shapes
  assert.equal(wv.WAVE_STYLES.wave1.css, "#56B4E9");
  assert.equal(wv.WAVE_STYLES.wave1.style, "solid");
  assert.equal(wv.WAVE_STYLES.wave2.css, "#E6B84C");
  assert.equal(wv.WAVE_STYLES.wave2.style, "dashed");
  assert.equal(wv.PROBE_MARKERS.constructive.shape, "filled-ring");
  assert.equal(wv.PROBE_MARKERS.destructive.shape, "crossed-ring");
  assert.equal(wv.PROBE_MARKERS["in between"].shape, "half-ring");
});

test("#33 Waves & Interference: CRITICAL Q16 guardrail (longitudinal beads NEVER cross neighboring columns)", () => {
  assert.ok(wv.MAX_VISUAL_SWING_M <= 0.45 * wv.COLUMN_SPACING_M + 1e-12);

  // Sweep across max amplitude (5 cm) and even over-driven amplitude (20 cm) across a full period
  for (const amp of [0.5, 2, 5, 20]) {
    for (let step = 0; step < 16; step++) {
      const t = step * 0.0625;
      const res = wv.computeLongitudinalBeadPositions(t, { amp, freq: 2, speed: 1 });
      assert.equal(res.positions.length, wv.LONGITUDINAL_COLS);
      assert.ok(res.maxObservedSwing <= 0.45 * res.columnSpacing + 1e-12);
      assert.equal(res.caption, "Displacement scaled for clarity");

      // Strict monotonicity guarantees zero crossing between any two adjacent columns
      for (let i = 0; i < res.positions.length - 1; i++) {
        assert.ok(
          res.positions[i] < res.positions[i + 1],
          "Column crossing detected at i=" + i + " amp=" + amp + " t=" + t
        );
      }
    }
  }

  // Longitudinal telemetry shows the required clarity caption
  const st = wv.createWavesVRState({ search: "?mode=basics" });
  st.sim.kind = "longitudinal";
  const tel = wv.getWavesTelemetry(st);
  assert.ok(tel.readouts.some((l) => l.includes("Displacement scaled for clarity")));
});

// ===================== Hygiene =====================

test("Track K hygiene: zero em dashes and zero CDN Three.js URLs in all Track K VR files", () => {
  const files = [
    "public/friction-lab/vr/fl-vr-core.js",
    "public/friction-lab/vr/fl-vr.js",
    "public/friction-lab/vr/fl-vr-entry.js",
    "public/em-spectrum/vr/es-vr-core.js",
    "public/em-spectrum/vr/es-vr.js",
    "public/em-spectrum/vr/es-vr-entry.js",
    "public/waves/vr/wv-vr-core.js",
    "public/waves/vr/wv-vr.js",
    "public/waves/vr/wv-vr-entry.js",
    "tests/vr-track-k.test.mjs",
  ];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!content.includes("\u2014"), "Em dash found in " + rel);
    assert.ok(!/cdn\.jsdelivr|unpkg\.com|cdnjs\.cloudflare/i.test(content), "CDN URL found in " + rel);
  }
});
