import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import {
  PLAYGROUND_PRESET_IDS,
  ESCAPE_SPEED_LABEL,
  SOLAR_SCALE_DISCLAIMER,
  createOrbitsVRState,
  loadPlaygroundPreset,
  enterSolarMode,
  dropBodyInPlayground,
  deleteSelectedBody,
  stepOrbitsVR,
  getOrbitsTelemetry,
  verifySunEarthEnergyDrift,
} from "../public/orbits/vr/orbits-vr-core.js";

import {
  HOHMANN_DV1_EQ,
  HOHMANN_DV2_EQ,
  JUPITER_RING_CAPTION,
  LANDER_TERMINAL_CAPTION,
  BODIES,
  createRocketVRState,
  setRocketMode,
  getHohmannApsisLabels,
  approxLanderTerminalSpeed,
  getRocketTelemetry,
  tiltLanderByDeg,
  stepRocketVR,
  hohmannPlan,
  deltaV,
  veFromIsp,
  ENGINES,
} from "../public/rocket-mission/vr/rocket-vr-core.js";

import {
  BASE_DIORAMA_SCALE,
  TALL_DIORAMA_SCALE,
  MAX_STORED_PATHS,
  WORLDS,
  computeDioramaScale,
  formatScaleLabel,
  optimalAngleDeg,
  createProjectileVRState,
  fireShot,
  setHeightM,
  setAngleDeg,
  setLaunchSite,
  getProjectileTelemetry,
  ideal,
} from "../public/projectile/vr/projectile-vr-core.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

// =========================================================================
// #10 Orbital Mechanics & Gravity Playground (/study-orbits)
// =========================================================================

test("#10 Orbits: Sun + Earth leapfrog relative energy drift stays < 1e-4 over 10 periods (Tesla Q1)", () => {
  const result = verifySunEarthEnergyDrift(10, 60);
  assert.equal(result.preset, "sun-earth");
  assert.equal(result.bodyCount, 2);
  assert.equal(result.passed, true, "Expected maxRelDrift < 1e-4, got " + result.maxRelDrift);
  assert.ok(result.maxRelDrift < 1e-4, "maxRelDrift=" + result.maxRelDrift);
});

test("#10 Orbits: all 8 playground presets load cleanly and trojans enables Lagrange points", () => {
  assert.equal(PLAYGROUND_PRESET_IDS.length, 8);
  const state = createOrbitsVRState("");
  for (const id of PLAYGROUND_PRESET_IDS) {
    loadPlaygroundPreset(state, id);
    assert.equal(state.presetId, id);
    assert.ok(state.sys.bodies.length >= 1);
    if (id === "trojans") {
      assert.equal(state.showLagrange, true);
    }
  }
});

test("#10 Orbits: Solar System mode deep link, Not to scale disclaimer, and whole-system escape label", () => {
  const solarState = createOrbitsVRState("?mode=solar-system");
  assert.equal(solarState.solarMode, true);
  const solarTel = getOrbitsTelemetry(solarState);
  assert.equal(solarTel.disclaimer, SOLAR_SCALE_DISCLAIMER);
  assert.ok(solarTel.disclaimer.includes("Not to scale"));

  const pgState = createOrbitsVRState("?mode=sun-earth");
  pgState.showEscape = true;
  const pgTel = getOrbitsTelemetry(pgState);
  const escRow = pgTel.readouts.find((r) => r.id === "esc");
  assert.ok(escRow, "Escape velocity readout present when showEscape=true");
  assert.equal(escRow.label, ESCAPE_SPEED_LABEL);
  assert.equal(escRow.label, "escape speed from the whole system");

  const startCount = pgState.sys.bodies.length;
  dropBodyInPlayground(pgState, 1.4, 0, 0, 0.8);
  assert.equal(pgState.sys.bodies.length, startCount + 1);
  stepOrbitsVR(pgState, 0.02);
  deleteSelectedBody(pgState);
  assert.equal(pgState.sys.bodies.length, startCount);

  enterSolarMode(pgState, "sandbox");
  assert.equal(pgState.solarMode, true);
});

// =========================================================================
// #11 Rocket Science & Space Mission + Mars Lander (/study-rocket-mission)
// =========================================================================

test("#11 Rocket: Tsiolkovsky delta-v and Hohmann transfer benchmarks match NASA/Tesla reference values", () => {
  const veF1 = veFromIsp(ENGINES.f1.ispVac);
  const dv = deltaV(veF1, 8, 1);
  assert.ok(Math.abs(dv - veF1 * Math.log(8)) < 1e-6);

  const mars = hohmannPlan("mars", 300);
  assert.ok(Math.abs(mars.dvDepart - 3592) < 15, "Mars dvDepart=" + mars.dvDepart);
  assert.ok(Math.abs(mars.days - 258.9) < 0.5, "Mars days=" + mars.days);

  const venus = hohmannPlan("venus", 300);
  assert.ok(Math.abs(venus.dvDepart - 3484) < 15, "Venus dvDepart=" + venus.dvDepart);
  assert.ok(Math.abs(venus.days - 146.0) < 0.5, "Venus days=" + venus.days);

  const jupiter = hohmannPlan("jupiter", 300);
  assert.ok(Math.abs(jupiter.days - 997.5) < 1.0, "Jupiter days=" + jupiter.days);
});

test("#11 Rocket MANDATORY TESLA FIX 1: general Hohmann notation and inward Venus apsis labels", () => {
  assert.equal(HOHMANN_DV1_EQ, "dv1 = |v_t(r1) - v1|");
  assert.equal(HOHMANN_DV2_EQ, "dv2 = |v2 - v_t(r2)|");

  // Inward Venus transfer: depart aphelion (retrograde), arrive perihelion (retrograde)
  const venus = getHohmannApsisLabels("venus");
  assert.equal(venus.direction, "inward");
  assert.equal(venus.departureLabel, "aphelion (retrograde)");
  assert.equal(venus.arrivalLabel, "perihelion (retrograde)");

  // Outward Mars and Jupiter transfers: depart perihelion (prograde), arrive aphelion (prograde)
  const mars = getHohmannApsisLabels("mars");
  assert.equal(mars.direction, "outward");
  assert.equal(mars.departureLabel, "perihelion (prograde)");
  assert.equal(mars.arrivalLabel, "aphelion (prograde)");

  const jupiter = getHohmannApsisLabels("jupiter");
  assert.equal(jupiter.direction, "outward");
  assert.equal(jupiter.departureLabel, "perihelion (prograde)");
  assert.equal(jupiter.arrivalLabel, "aphelion (prograde)");
  assert.equal(jupiter.ringCaption, JUPITER_RING_CAPTION);

  // Verify telemetry HUD captions for Venus
  const state = createRocketVRState("?mode=hohmann");
  state.hohmannTarget = "venus";
  const tel = getRocketTelemetry(state);
  assert.ok(tel.caption.includes("dv1 = |v_t(r1) - v1|"));
  assert.ok(tel.caption.includes("dv2 = |v2 - v_t(r2)|"));
  const depRow = tel.readouts.find((r) => r.id === "dep");
  const arrRow = tel.readouts.find((r) => r.id === "arr");
  assert.ok(depRow.value.includes("aphelion (retrograde)"), "depRow=" + depRow.value);
  assert.ok(arrRow.value.includes("perihelion (retrograde)"), "arrRow=" + arrRow.value);
});

test("#11 Rocket: Mars Lander keeps g = 3.71 m/s^2 parity and approximate terminal speed caption", () => {
  assert.equal(BODIES.mars.g, 3.71);
  const state = createRocketVRState("?mode=mars-lander");
  assert.equal(state.mode, "mars-lander");
  const tel = getRocketTelemetry(state);
  assert.equal(tel.gravity, 3.71);
  assert.ok(tel.title.includes("3.71"));
  assert.ok(tel.caption.includes(LANDER_TERMINAL_CAPTION));

  const vtMars = approxLanderTerminalSpeed(state.lander);
  assert.ok(Math.abs(vtMars - 157.3) < 1.0, "Mars terminal speed=" + vtMars);

  tiltLanderByDeg(state, 10);
  assert.equal(state.lander.tilt, 10);
  stepRocketVR(state, 0.02);

  setRocketMode(state, "thrust");
  assert.equal(state.mode, "thrust");
});

// =========================================================================
// #12 Projectile Motion (/study-projectile)
// =========================================================================

test("#12 Projectile MANDATORY TESLA FIX 2: uniform isotropic scaling (scaleX === scaleY) for all heights including h > 40 m", () => {
  const heights = [0, 10, 20, 40, 41, 60, 80, 100];
  for (const h of heights) {
    const info = computeDioramaScale({ h, maxHeight: h + 15, range: 60 });
    assert.equal(info.scaleX, info.scaleY, "Must be strictly isotropic at h=" + h);
    assert.equal(info.isotropic, true);
    assert.ok(info.scaleLabel.startsWith("1 m = ") && info.scaleLabel.endsWith(" cm"), "scaleLabel=" + info.scaleLabel);
  }

  // Standard <= 40 m fits at 0.016 m/m (1 m = 1.6 cm)
  const low = computeDioramaScale({ h: 20, maxHeight: 30, range: 40 });
  assert.equal(low.scale, BASE_DIORAMA_SCALE);
  assert.equal(low.scaleLabel, "1 m = 1.6 cm");

  // Above 40 m steps uniformly down to <= 0.008 m/m (1 m = 0.8 cm)
  const high = computeDioramaScale({ h: 100, maxHeight: 100, range: 90 });
  assert.ok(high.scale <= TALL_DIORAMA_SCALE);
  assert.equal(high.scaleX, high.scaleY);
  assert.equal(formatScaleLabel(0.008), "1 m = 0.8 cm");

  // Telemetry board displays the active diorama scale
  const state = createProjectileVRState("?mode=launch");
  setHeightM(state, 80);
  const tel = getProjectileTelemetry(state);
  assert.equal(tel.scaleInfo.scaleX, tel.scaleInfo.scaleY);
  assert.ok(tel.scaleInfo.scale <= TALL_DIORAMA_SCALE);
  const scaleRow = tel.readouts.find((r) => r.id === "scale");
  assert.ok(scaleRow && scaleRow.value.includes("1 m = "), "scaleRow=" + (scaleRow && scaleRow.value));
});

test("#12 Projectile: Moon 1.6 / Mars 3.7 parity, zero horizontal wind, optimal angle, and path cap", () => {
  assert.equal(WORLDS.moon.g, 1.6);
  assert.equal(WORLDS.mars.g, 3.7);

  // Analytical optimal angle matches Tesla Q11 verification
  assert.ok(Math.abs(optimalAngleDeg(20, 0, 9.80665) - 45.0) < 0.01);
  assert.ok(Math.abs(optimalAngleDeg(20, 20, 9.80665) - 35.40) < 0.05);
  assert.ok(Math.abs(optimalAngleDeg(20, 100, 9.80665) - 22.37) < 0.05);

  // Zero horizontal wind control (Tesla Q9)
  const state = createProjectileVRState("?mode=drag");
  assert.equal("wind" in state, false, "No wind property on state");
  const tel = getProjectileTelemetry(state);
  assert.equal(tel.hasWindControl, false);

  // Parity with flat ideal()
  setLaunchSite(state, "ground");
  setAngleDeg(state, 45);
  state.dragOn = false;
  fireShot(state, { recordTry: false });
  const expected = ideal({ v: state.speed, angle: 45, h: 0, g: WORLDS.earth.g });
  assert.ok(Math.abs(state.activePath.range - expected.range) < 0.1);

  // Stored paths capped at 10
  state.keepOldPaths = true;
  for (let i = 0; i < 15; i++) fireShot(state, { recordTry: false });
  assert.equal(state.storedPaths.length, MAX_STORED_PATHS);
});

// =========================================================================
// Hygiene: Zero em dashes, zero CDN Three.js URLs, valid local imports
// =========================================================================

test("Hygiene: zero em dashes, zero CDN Three.js URLs, and valid vr-kit/vendor imports across all Track D files", () => {
  const trackDFiles = [
    "public/orbits/vr/orbits-vr-core.js",
    "public/orbits/vr/orbits-vr.js",
    "public/orbits/vr/orbits-vr-entry.js",
    "public/rocket-mission/vr/rocket-vr-core.js",
    "public/rocket-mission/vr/rocket-vr.js",
    "public/rocket-mission/vr/rocket-vr-entry.js",
    "public/projectile/vr/projectile-vr-core.js",
    "public/projectile/vr/projectile-vr.js",
    "public/projectile/vr/projectile-vr-entry.js",
    "tests/vr-track-d.test.mjs",
  ];

  const cdnRe = new RegExp("https?://(cdn\\.jsdelivr|unpkg\\.com|cdnjs\\.cloudflare|esm\\.sh|cdn\\.skypack)", "i");
  for (const rel of trackDFiles) {
    const abs = join(ROOT, rel);
    assert.equal(existsSync(abs), true, "Missing file: " + rel);
    const src = readFileSync(abs, "utf8");
    assert.equal(src.includes("\u2014"), false, "Em dash found in " + rel);
    assert.equal(cdnRe.test(src), false, "CDN URL found in " + rel);
  }

  // Verify vendored Three.js r170 and vr-kit exist at resolved paths
  assert.equal(existsSync(join(ROOT, "public/vendor/three/three.module.min.js")), true);
  assert.equal(existsSync(join(ROOT, "public/shared/vr-kit/index.js")), true);
});
