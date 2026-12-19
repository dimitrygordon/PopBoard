import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  G_EARTH,
  G_TITAN,
  TANK_DEPTH,
  DEFAULT_DT,
  STANDARD_CUBE_VOLUME,
  FLUIDS,
  MATERIALS,
  MISCONCEPTION_PRESETS,
  SUBMERSIBLES,
  cubeGeometry,
  hydrostaticPressure,
  pressureIntegralCheck,
  analyzeBlock,
  analyzeSubmersible,
  createBodyState,
  stepBodyRK4,
} from "../public/buoyancy/buoyancy-physics.js";

import {
  createBuoyancyVRHud,
  CONSOLE_WIDTH,
  CONSOLE_HEIGHT,
  TELEMETRY_WIDTH,
  TELEMETRY_HEIGHT,
  VR_DISCLAIMER,
} from "../public/buoyancy/vr/buoyancy-vr-hud.js";

function approx(actual, expected, tol = 1e-6, label = "") {
  assert.ok(
    Math.abs(actual - expected) <= tol,
    label + ": expected " + expected + " +/- " + tol + ", got " + actual
  );
}

test("Mandatory Fix M1: Titan liquid methane at 94 K is 447 kg/m^3 with exact Tesla benchmarks", () => {
  const ch4 = FLUIDS.methane;
  assert.equal(ch4.rho, 447);
  assert.equal(ch4.P0, 146700);
  assert.match(ch4.tooltip, /450 to 650 kg\/m\^3/);
  assert.match(FLUIDS.brine.tooltip, /-441\.6 m/);

  // 8.0 L reference cube in Titan methane
  const pine = analyzeBlock({
    mass: MATERIALS.pine.mass,
    volume: STANDARD_CUBE_VOLUME,
    rhoFluid: ch4.rho,
    g: G_TITAN,
    P0: ch4.P0,
    hTop: 2.0,
  });
  const ice = analyzeBlock({
    mass: MATERIALS.ice.mass,
    volume: STANDARD_CUBE_VOLUME,
    rhoFluid: ch4.rho,
    g: G_TITAN,
    P0: ch4.P0,
    hTop: 2.0,
  });

  // Exact F_b = 447 * 0.0080 * 1.352 = 4.834752 N
  approx(pine.FbEq, 4.834752, 1e-6, "Titan F_b");
  approx(pine.WDispEq, 4.834752, 1e-6, "Titan W_disp");
  approx(pine.WAppEq, 5.9488 - 4.834752, 1e-6, "Pine Titan W_app (~1.114 N)");
  approx(pine.WAppEq, 1.114, 1e-3, "Pine Titan W_app rounded");
  assert.equal(pine.state, "SINKS");

  approx(ice.WAppEq, 7.336 * 1.352 - 4.834752, 1e-6, "Ice Titan W_app (~5.084 N)");
  approx(ice.WAppEq, 5.084, 1e-3, "Ice Titan W_app rounded");
  assert.equal(ice.state, "SINKS");

  // 2.0 m depth pressure benchmark
  approx(pine.pressure.PTop / 1000, 147.908688, 1e-5, "Titan 2.0 m P_top kPa");
  approx(pine.pressure.PBot / 1000, 148.0295568, 1e-5, "Titan 2.0 m P_bot kPa");
  approx(pine.pressure.FNet, 4.834752, 1e-9, "Titan 2.0 m pressure force");

  // Titan Cryo-Sub neutral ballast: 82.215% (3.289 L)
  const cryo = analyzeSubmersible({
    subId: "titan_sub",
    ballastFraction: 0.822147651,
    rhoFluid: ch4.rho,
    g: G_TITAN,
    P0: ch4.P0,
  });
  assert.equal(cryo.canAchieveNeutral, true);
  approx(cryo.fNeutral, 1.470 / 1.788, 1e-6, "Cryo-Sub f_neutral");
  approx(cryo.fNeutral * 100, 82.214765, 1e-4, "Cryo-Sub f_neutral %");
  approx(cryo.neutralVolumeL, 3.288591, 1e-4, "Cryo-Sub neutral volume L");
  approx(cryo.rhoSub, 447.0, 1e-3, "Cryo-Sub neutral density");
});

test("Table A: Preset blocks across Fresh Water and Dead Sea Brine match exact values within 1e-6", () => {
  const cases = [
    ["pine", "water", 0.55, 0.0044, 43.14926, 43.14926, 0, "FLOATS"],
    ["ice", "water", 0.917, 0.007336, 71.9415844, 71.9415844, 0, "FLOATS"],
    ["aluminum", "water", 1.0, 0.008, 211.82364, 78.4532, 133.37044, "SINKS"],
    ["steel", "water", 1.0, 0.008, 615.85762, 78.4532, 537.40442, "SINKS"],
    ["lead", "water", 1.0, 0.008, 889.659288, 78.4532, 811.206088, "SINKS"],
    ["pine", "brine", 550 / 1240, (550 / 1240) * 0.008, 43.14926, 43.14926, 0, "FLOATS"],
    ["ice", "brine", 917 / 1240, (917 / 1240) * 0.008, 71.9415844, 71.9415844, 0, "FLOATS"],
    ["aluminum", "brine", 1.0, 0.008, 211.82364, 97.281968, 114.541672, "SINKS"],
  ];

  for (const [matId, fluidId, fSub, vDisp, fg, fb, wApp, state] of cases) {
    const mat = MATERIALS[matId];
    const fluid = FLUIDS[fluidId];
    const res = analyzeBlock({ mass: mat.mass, volume: mat.volume, rhoFluid: fluid.rho, g: G_EARTH, P0: fluid.P0 });
    approx(res.fSubEq, fSub, 1e-6, matId + "/" + fluidId + " f_sub");
    approx(res.VDispEq, vDisp, 1e-6, matId + "/" + fluidId + " V_disp");
    approx(res.Fg, fg, 1e-5, matId + "/" + fluidId + " F_g");
    approx(res.FbEq, fb, 1e-5, matId + "/" + fluidId + " F_b");
    approx(res.WDispEq, fb, 1e-5, matId + "/" + fluidId + " W_disp");
    approx(res.WAppEq, wApp, 1e-5, matId + "/" + fluidId + " W_app");
    assert.equal(res.state, state);
  }
});

test("Table B: Pressure-integral proof |(P_bot - P_top)*A - rho*V*g| < 1e-11 at 0.5, 2.0, 10.0 m", () => {
  const { H, A } = cubeGeometry(STANDARD_CUBE_VOLUME);
  for (const fluid of Object.values(FLUIDS)) {
    const g = fluid.id === "methane" ? G_TITAN : G_EARTH;
    for (const hTop of [0.5, 2.0, 10.0]) {
      const check = pressureIntegralCheck({ hTop, H, A, rhoFluid: fluid.rho, g, P0: fluid.P0 });
      assert.ok(check.diff < 1e-11, fluid.id + " at " + hTop + " m diff=" + check.diff);
    }
  }
  // Fresh water h = 2.0 m exact kPa check
  const fw = pressureIntegralCheck({ hTop: 2.0, H, A, rhoFluid: 1000, g: G_EARTH, P0: 101325 });
  approx(fw.PTop / 1000, 120.9383, 1e-4, "Water 2.0 m P_top");
  approx(fw.PBot / 1000, 122.89963, 1e-4, "Water 2.0 m P_bot");
  approx(fw.FNet, 78.4532, 1e-4, "Water 2.0 m F_net");
});

test("Earth Submersible neutral buoyancy & Titan Cryo-Sub range limit", () => {
  const subW = analyzeSubmersible({ subId: "earth_sub", ballastFraction: 0.5, rhoFluid: 1000, g: G_EARTH, P0: 101325 });
  approx(subW.fNeutral, 0.50, 1e-6, "Earth Sub Water f_neutral");
  approx(subW.neutralVolumeL, 2.0, 1e-6, "Earth Sub Water neutral L");
  assert.equal(subW.buoyancyState, "NEUTRAL");

  const subB = analyzeSubmersible({ subId: "earth_sub", ballastFraction: 0.8871, rhoFluid: 1240, g: G_EARTH, P0: 101325 });
  approx(subB.fNeutral, (1240 * 0.01 - 8) / (1240 * 0.004), 1e-6, "Earth Sub Brine f_neutral");
  approx(subB.neutralVolumeL, 3.548387, 1e-5, "Earth Sub Brine neutral L");

  // Cryo-Sub cannot submerge in fresh water (rho >= 500)
  const cryoW = analyzeSubmersible({ subId: "titan_sub", ballastFraction: 1.0, rhoFluid: 1000, g: G_EARTH, P0: 101325 });
  assert.equal(cryoW.canAchieveNeutral, false);
});

test("Gravity independence & Misconception presets", () => {
  const iceEarth = analyzeBlock({ mass: MATERIALS.ice.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_EARTH });
  const iceTitan = analyzeBlock({ mass: MATERIALS.ice.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_TITAN });
  approx(iceEarth.fSubEq, iceTitan.fSubEq, 1e-12, "g-independence of f_sub");
  approx(iceTitan.Fg / iceEarth.Fg, G_TITAN / G_EARTH, 1e-9, "force ratio equals g ratio");

  const smFloat = analyzeBlock({ mass: MISCONCEPTION_PRESETS.same_mass_float.mass, volume: MISCONCEPTION_PRESETS.same_mass_float.volume, rhoFluid: 1000, g: G_EARTH });
  const smSink = analyzeBlock({ mass: MISCONCEPTION_PRESETS.same_mass_sink.mass, volume: MISCONCEPTION_PRESETS.same_mass_sink.volume, rhoFluid: 1000, g: G_EARTH });
  assert.equal(smFloat.state, "FLOATS");
  approx(smFloat.fSubEq, 0.5, 1e-9);
  assert.equal(smSink.state, "SINKS");
});

test("RK4 drop-and-settle (dt = 1/120 s, 12 s) converges within 1e-3 with zero NaN", () => {
  function runDrop({ mass, volume, rhoFluid, g, P0 = 101325, seconds = 12 }) {
    const state = createBodyState({ y: 0.0, v: 0.0, mass, volume });
    let last = null;
    const steps = Math.round(seconds / DEFAULT_DT);
    for (let i = 0; i < steps; i++) {
      last = stepBodyRK4(state, { rhoFluid, g, P0, dt: DEFAULT_DT, tankDepth: TANK_DEPTH });
      assert.ok(Number.isFinite(state.y) && Number.isFinite(state.v), "No NaN/Inf in RK4");
    }
    return last;
  }

  const pineEarth = runDrop({ mass: MATERIALS.pine.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_EARTH });
  approx(pineEarth.fSub, 0.55, 1e-3, "RK4 Pine Earth");

  const pineTitan = runDrop({ mass: MATERIALS.pine.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_TITAN });
  approx(pineTitan.fSub, 0.55, 1e-3, "RK4 Pine Titan g");

  const iceWater = runDrop({ mass: MATERIALS.ice.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_EARTH });
  approx(iceWater.fSub, 0.917, 1e-3, "RK4 Ice Water");

  const iceBrine = runDrop({ mass: MATERIALS.ice.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1240, g: G_EARTH });
  approx(iceBrine.fSub, 917 / 1240, 1e-3, "RK4 Ice Brine");

  // Lightest custom block (100 kg/m^3)
  const light = runDrop({ mass: 0.8, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_EARTH });
  approx(light.fSub, 0.10, 2e-3, "RK4 light block 100 kg/m^3");

  // Sinker hits floor cleanly
  const lead = runDrop({ mass: MATERIALS.lead.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_EARTH });
  assert.equal(lead.fSub, 1.0);
  assert.equal(lead.onFloor, true);
  assert.equal(lead.v, 0);
});

test("VR HUD panel contract: >= 56 px text, >= 112 px buttons, zero out-of-bounds clipping", () => {
  const sampleState = {
    mode: "blocks",
    fluidId: "water",
    gravityId: "earth",
    materialShort: "Pine",
    heldOnScale: false,
    showPressure: true,
    viewpoint: "front",
    stateLabel: "FLOATS",
    fluidLabel: "Water (1000)",
    gravityLabel: "Earth g",
  };
  const evalData = {
    Fb: 43.15,
    Fg: 43.15,
    WApp: 0,
    VDispL: 4.4,
    fSub: 0.55,
    PTop: 101325,
    PBot: 102400,
    FPressureNet: 43.15,
  };
  const hud = createBuoyancyVRHud({ THREE: null, vrState: sampleState, evalData, subInfo: null });
  const cLayout = hud.consolePanel.getLayout();
  const tLayout = hud.telemetryPanel.getLayout();

  assert.ok(cLayout.fontPx >= 56, "Console font >= 56");
  assert.ok(tLayout.fontPx >= 56, "Telemetry font >= 56");
  assert.equal(cLayout.width, CONSOLE_WIDTH);
  assert.equal(cLayout.height, CONSOLE_HEIGHT);
  assert.equal(tLayout.width, TELEMETRY_WIDTH);
  assert.equal(tLayout.height, TELEMETRY_HEIGHT);

  for (const btn of cLayout.buttons) {
    assert.ok(btn.width >= 112 && btn.height >= 112, "Button " + btn.id + " >= 112x112");
    assert.ok(btn.x >= 0 && btn.x + btn.width <= cLayout.width, "Button " + btn.id + " X in bounds");
    assert.ok(btn.y >= 0 && btn.y + btn.height <= cLayout.height, "Button " + btn.id + " Y in bounds (bottom=" + (btn.y + btn.height) + ")");
  }

  for (const row of tLayout.readouts) {
    assert.ok(row.y + row.height <= tLayout.height, "Telemetry row " + row.id + " Y in bounds");
  }
  assert.ok(tLayout.readouts.some((r) => r.label === VR_DISCLAIMER), "Permanent disclaimer present");
});

test("Hygiene: zero em dashes and zero external CDN links in all Sim 3 files", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const files = [
    "public/study-buoyancy.html",
    "public/buoyancy/buoyancy.css",
    "public/buoyancy/buoyancy-physics.js",
    "public/buoyancy/buoyancy-desktop.js",
    "public/buoyancy/vr/vr-entry.js",
    "public/buoyancy/vr/buoyancy-vr-scene.js",
    "public/buoyancy/vr/buoyancy-vr-hud.js",
    "public/buoyancy/vr/buoyancy-vr-interact.js",
    "tests/buoyancy.test.mjs",
  ];
  for (const rel of files) {
    const content = fs.readFileSync(path.join(root, rel), "utf8");
    assert.equal(content.includes("\u2014"), false, "Em dash found in " + rel);
    if (rel.startsWith("public/")) { assert.equal(/https?:\/\/cdn|unpkg\.com|jsdelivr|cdnjs/i.test(content), false, "CDN URL found in " + rel); }
  }
});
