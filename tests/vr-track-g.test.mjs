import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  G,
  SOFTENING,
  MAX_BODIES,
  HAS_CRAZY_ROTATION,
  AUTO_CENTER_MOVES_CAMERA,
  softenedGravityMagnitude,
  computeAccelerations,
  stepPhysics,
  mergeParticles,
  classify as sbClassify,
  createSpaceSandboxState,
  spawnBody,
  spawnAsteroidCluster,
  resolveCollisions,
} from "../public/space-sandbox/vr/space-sandbox-vr-core.js";

import {
  STAR_COLLISION_RADIUS_AU,
  KEPLER_WORDING,
  PLANET_SERIES,
  muOf,
  orbitalElementsFromState,
  createKeplerVRState,
  stepKeplerVR,
  startSweep,
  stopSweep,
  recordSelectedPlanetLaw3,
  computeLaw3Fit,
  getPlanetStatus,
} from "../public/kepler-laws/vr/kepler-laws-vr-core.js";

import {
  PRESETS,
  PRESET_STYLES,
  presetSpeed,
  classify as ncfClassify,
  outcomeLabel,
  createNCFVRState,
  fireShot,
  setMountainHeight,
  parseDeepLinks,
} from "../public/newtons-cannonball-fire/vr/ncf-vr-core.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const TRACK_G_FILES = [
  "public/space-sandbox/vr/space-sandbox-vr-core.js",
  "public/space-sandbox/vr/space-sandbox-vr.js",
  "public/space-sandbox/vr/space-sandbox-vr-entry.js",
  "public/kepler-laws/vr/kepler-laws-vr-core.js",
  "public/kepler-laws/vr/kepler-laws-vr.js",
  "public/kepler-laws/vr/kepler-laws-vr-entry.js",
  "public/newtons-cannonball-fire/vr/ncf-vr-core.js",
  "public/newtons-cannonball-fire/vr/ncf-vr.js",
  "public/newtons-cannonball-fire/vr/ncf-vr-entry.js",
  "tests/vr-track-g.test.mjs",
];

// ---- #19 Space Sandbox ----
test("#19 Space Sandbox: exact softened gravity formula a = G m d / (d^2 + s^2)^(3/2)", () => {
  const m = 50;
  const d = 10;
  const expected = (G * m * d) / Math.pow(d * d + SOFTENING * SOFTENING, 1.5);
  assert.ok(Math.abs(softenedGravityMagnitude(G, m, d, SOFTENING) - expected) < 1e-12);

  // Vector check on 2-body pair separated along (6, 8), d = 10
  const bodies = [
    { x: 0, y: 0, vx: 0, vy: 0, mass: 1 },
    { x: 6, y: 8, vx: 0, vy: 0, mass: m },
  ];
  const acc = computeAccelerations(bodies, G, SOFTENING);
  const mag = Math.hypot(acc.ax[0], acc.ay[0]);
  assert.ok(Math.abs(mag - expected) < 1e-12);
  assert.ok(Math.abs(acc.ax[0] - (expected * 6) / 10) < 1e-12);
  assert.ok(Math.abs(acc.ay[0] - (expected * 8) / 10) < 1e-12);
});

test("#19 Space Sandbox: 160-body cap, momentum-conserving sticky black hole merge, no Crazy Rotation / Auto-Center camera move", () => {
  assert.equal(MAX_BODIES, 160);
  assert.equal(HAS_CRAZY_ROTATION, false);
  assert.equal(AUTO_CENTER_MOVES_CAMERA, false);

  const st = createSpaceSandboxState();
  for (let i = 0; i < 6; i++) spawnAsteroidCluster(st, 0, 0, () => 0.5);
  assert.ok(st.particles.length <= MAX_BODIES);
  assert.equal(st.particles.length, MAX_BODIES);

  // Sticky black hole + momentum conservation
  const a = { x: 0, y: 0, vx: 2, vy: -1, mass: 100, radius: 2, color: { r: 10, g: 10, b: 10 }, wasBlackHole: false };
  assert.equal(sbClassify(a.mass, a.radius), "blackhole"); // 100 / 8 = 12.5 > 6
  const b = { x: 0.5, y: 0, vx: -4, vy: 3, mass: 10, radius: 5, color: { r: 100, g: 100, b: 100 }, wasBlackHole: false };
  const merged = mergeParticles({ ...a, wasBlackHole: true }, b);
  assert.equal(merged.wasBlackHole, true);
  assert.ok(Math.abs(merged.mass * merged.vx - (a.mass * a.vx + b.mass * b.vx)) < 1e-9);
  assert.ok(Math.abs(merged.mass * merged.vy - (a.mass * a.vy + b.mass * b.vy)) < 1e-9);

  // Step physics sanity
  const st2 = createSpaceSandboxState();
  const prevX = st2.particles[1].x;
  stepPhysics(st2.particles, 0.05);
  assert.notEqual(st2.particles[1].x, prevX);
  assert.equal(typeof resolveCollisions(st2), "number");
});

// ---- #20 Kepler's Laws Sandbox ----
test("#20 Kepler's Laws: exact Tesla-approved wording, 0.06 AU star radius, shape+label series", () => {
  assert.equal(STAR_COLLISION_RADIUS_AU, 0.06);
  assert.equal(KEPLER_WORDING.crashDetail, "This planet's path passed inside the star's surface.");
  assert.equal(KEPLER_WORDING.law2ComparisonNote, "a second sweep of the same length starts right after you press Stop");
  assert.equal(KEPLER_WORDING.boundStatus, "Bound Orbit");

  const st = createKeplerVRState();
  const p2 = st.planets.find((p) => p.id === 2);
  const boundStatus = getPlanetStatus(p2, st.starMassSolar);
  assert.equal(boundStatus.status, "Bound Orbit");
  assert.ok(!boundStatus.status.includes("Stable Orbit"));

  const crashedStatus = getPlanetStatus({ ...p2, crashed: true }, st.starMassSolar);
  assert.equal(crashedStatus.detail, "This planet's path passed inside the star's surface.");
  assert.ok(!crashedStatus.detail.toLowerCase().includes("decay"));

  // Shape + label backups
  assert.ok(PLANET_SERIES.length >= 6);
  const shapes = new Set(PLANET_SERIES.map((s) => s.shape));
  assert.equal(shapes.size, PLANET_SERIES.length);
});

test("#20 Kepler's Laws: 500-state RK4 parity, Law 2 equal-area sweep, Law 3 slope = 1/M_star", () => {
  const st = createKeplerVRState();
  const mu = muOf(st.starMassSolar);
  const p2 = st.planets.find((p) => p.id === 2);
  const el0 = orbitalElementsFromState(p2.x, p2.y, p2.vx, p2.vy, mu);
  assert.ok(Math.abs(el0.a - 2.2) < 1e-6);
  assert.ok(Math.abs(el0.e - 0.55) < 1e-6);
  assert.ok(Math.abs(el0.period - Math.sqrt(2.2 ** 3)) < 1e-6);

  // 500 RK4 frames energy conservation
  for (let i = 0; i < 500; i++) stepKeplerVR(st, 0.02);
  const el1 = orbitalElementsFromState(p2.x, p2.y, p2.vx, p2.vy, mu);
  const relEnergyDrift = Math.abs(el1.energy - el0.energy) / Math.abs(el0.energy);
  assert.ok(relEnergyDrift < 1e-5, "RK4 relative energy drift too large: " + relEnergyDrift);

  // Law 2 equal-area sweep
  startSweep(st);
  for (let i = 0; i < 30; i++) stepKeplerVR(st, 0.02);
  assert.equal(stopSweep(st), true);
  for (let i = 0; i < 40; i++) stepKeplerVR(st, 0.02);
  assert.equal(st.sweep.phase, "done");
  const areaDiffPct = (Math.abs(st.sweep.area1 - st.sweep.area2) / st.sweep.area1) * 100;
  assert.ok(areaDiffPct < 0.5, "Law 2 sweep areas differed by " + areaDiffPct + "%");

  // Law 3 fit slope == 1.000 at M_star = 1.0
  st.selectedId = 1;
  recordSelectedPlanetLaw3(st);
  st.selectedId = 2;
  recordSelectedPlanetLaw3(st);
  const fit = computeLaw3Fit(st.law3Rows, st.starMassSolar);
  assert.ok(Math.abs(fit.measuredSlope - 1.0) < 0.005);
});

// ---- #21 Newton's Cannonball Fire ----
test("#21 Newton's Cannonball Fire: direct ncf-physics.js import, live classify() Green preset transition at 400km/1000km, badges+dashes", () => {
  const ncfCoreSrc = fs.readFileSync(path.join(ROOT, "public/newtons-cannonball-fire/vr/ncf-vr-core.js"), "utf8");
  assert.ok(ncfCoreSrc.includes('from "../ncf-physics.js"'), "must import ncf-physics.js directly");

  const greenPreset = PRESETS.find((p) => p.id === "green");
  assert.ok(greenPreset);

  // At 150 km: Green falls
  const v150 = presetSpeed(greenPreset, 150000);
  const c150 = ncfClassify(v150, 150000);
  assert.equal(c150.kind, "falls");

  // At 400 km: Green becomes bound ellipse (launch at high point)
  const v400 = presetSpeed(greenPreset, 400000);
  const c400 = ncfClassify(v400, 400000);
  assert.equal(c400.kind, "ellipseApo");
  assert.equal(outcomeLabel(c400.kind), "Elliptical orbit (launch at its high point)");

  // At 1000 km: Green is also bound ellipse
  const v1000 = presetSpeed(greenPreset, 1000000);
  const c1000 = ncfClassify(v1000, 1000000);
  assert.equal(c1000.kind, "ellipseApo");

  // Never hardcode "Falls" on the Green preset button
  assert.ok(!PRESET_STYLES.green.buttonLabel.toLowerCase().includes("falls"));

  // Numbered shape badges + dash patterns for all 5 presets
  const ids = ["blue", "green", "red", "yellow", "escape"];
  const shapes = new Set();
  for (const id of ids) {
    const st = PRESET_STYLES[id];
    assert.ok(st.buttonLabel.startsWith(String(st.num) + " "));
    assert.ok(st.badge.length > 0);
    assert.ok(st.dash.length > 0);
    shapes.add(st.shape);
  }
  assert.equal(shapes.size, 5);

  // Deep links + height change clears trails
  const dl = parseDeepLinks("?h=400000&v=7660");
  assert.equal(dl.h, 400000);
  assert.equal(dl.v, 7660);

  const st = createNCFVRState({ search: "?h=150000" });
  fireShot(st, "red");
  assert.equal(st.shots.length, 1);
  setMountainHeight(st, 400000);
  assert.equal(st.shots.length, 0);
});

// ---- Hygiene across all Track G files ----
test("Track G hygiene: zero em dashes, zero CDN Three.js, no forbidden Kepler strings", () => {
  for (const rel of TRACK_G_FILES) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!text.includes("\u2014"), "Em dash found in " + rel);
    if (rel.startsWith("public/")) {
      assert.ok(!text.includes("cdn.jsdelivr.net"), "CDN URL found in " + rel);
      assert.ok(!text.includes("unpkg.com"), "CDN URL found in " + rel);
    }
  }
  for (const rel of TRACK_G_FILES.filter((f) => f.includes("kepler-laws"))) {
    const text = fs.readFileSync(path.join(ROOT, rel), "utf8");
    assert.ok(!text.includes("Stable Orbit"), "Forbidden 'Stable Orbit' found in " + rel);
    assert.ok(!text.toLowerCase().includes("orbital decay"), "Forbidden 'orbital decay' found in " + rel);
  }
});
