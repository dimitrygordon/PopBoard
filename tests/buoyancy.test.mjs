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
  TARGET_DEPTH_MIN,
  TARGET_DEPTH_MAX,
  FLUIDS,
  MATERIALS,
  MISCONCEPTION_PRESETS,
  cubeGeometry,
  pressureIntegralCheck,
  analyzeBlock,
  analyzeSubmersible,
  createBodyState,
  stepBodyRK4,
  recommendedSubForFluid,
  mapVisualBottomY,
  pressureArrowNorm,
  springScaleCaption,
} from "../public/buoyancy/buoyancy-physics.js";

import {
  createBuoyancyVRHud,
  buildConsoleButtons,
  CONSOLE_WIDTH,
  CONSOLE_HEIGHT,
  TELEMETRY_WIDTH,
  TELEMETRY_HEIGHT,
  CONSOLE_TITLE_PX,
  TELEMETRY_TITLE_PX,
  VR_DISCLAIMER,
} from "../public/buoyancy/vr/buoyancy-vr-hud.js";

import { createBuoyancyVRInteraction } from "../public/buoyancy/vr/buoyancy-vr-interact.js";
import { createVRComfort, VRInput } from "../public/shared/vr-kit/index.js";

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

  approx(pine.FbEq, 4.834752, 1e-6, "Titan F_b");
  approx(pine.WDispEq, 4.834752, 1e-6, "Titan W_disp");
  approx(pine.WAppEq, 5.9488 - 4.834752, 1e-6, "Pine Titan W_app (~1.114 N)");
  assert.equal(pine.state, "SINKS");
  approx(ice.WAppEq, 7.336 * 1.352 - 4.834752, 1e-6, "Ice Titan W_app (~5.084 N)");
  assert.equal(ice.state, "SINKS");

  approx(pine.pressure.PTop / 1000, 147.908688, 1e-5, "Titan 2.0 m P_top kPa");
  approx(pine.pressure.PBot / 1000, 148.0295568, 1e-5, "Titan 2.0 m P_bot kPa");
  approx(pine.pressure.FNet, 4.834752, 1e-9, "Titan 2.0 m pressure force");

  const cryo = analyzeSubmersible({
    subId: "titan_sub",
    ballastFraction: 0.822147651,
    rhoFluid: ch4.rho,
    g: G_TITAN,
    P0: ch4.P0,
  });
  assert.equal(cryo.canAchieveNeutral, true);
  approx(cryo.fNeutral, 1.470 / 1.788, 1e-6, "Cryo-Sub f_neutral");
  approx(cryo.neutralVolumeL, 3.288591, 1e-4, "Cryo-Sub neutral volume L");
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
});

test("R2 Fix 1: Slack-line spring scale caption never prints false '= F_b' when F_b > F_g", () => {
  // Ice fully submerged in fresh water: F_g = 71.94 N, F_b = 78.45 N -> line is slack
  const capSlack = springScaleCaption({ Fg: 71.9416, Fb: 78.4532, WApp: 0, heldOnScale: true });
  assert.equal(capSlack.slack, true);
  assert.match(capSlack.subtitle, /line is slack/i);
  assert.equal(capSlack.subtitle.includes("= F_b"), false);

  // Aluminum fully submerged in fresh water: F_g = 211.82 N, F_b = 78.45 N, T = 133.37 N -> taut
  const capTaut = springScaleCaption({ Fg: 211.8236, Fb: 78.4532, WApp: 133.3704, heldOnScale: true });
  assert.equal(capTaut.slack, false);
  assert.match(capTaut.subtitle, /W_air - T = 78.45 N = F_b/);
});

test("R2 Fix 2 & 3: Titan CH4 auto-selects titan_sub, VR console has Hull toggle, target zone is 0.80-1.20 m", () => {
  assert.equal(recommendedSubForFluid("methane"), "titan_sub");
  assert.equal(recommendedSubForFluid("water"), "earth_sub");
  assert.equal(recommendedSubForFluid("brine"), "earth_sub");
  assert.equal(TARGET_DEPTH_MIN, 0.80);
  assert.equal(TARGET_DEPTH_MAX, 1.20);

  const subBtns = buildConsoleButtons({
    mode: "submersible",
    fluidId: "methane",
    gravityId: "titan",
    subId: "titan_sub",
    materialShort: "Pine",
    heldOnScale: false,
    showPressure: true,
    viewpoint: "front",
  });
  const hullBtn = subBtns.find((b) => b.id === "sub_hull");
  assert.ok(hullBtn, "VR Submersible console must include sub_hull toggle button");
  assert.equal(hullBtn.label, "Hull: Titan");
});

test("R2 Fix 4 & 5: VRInput ray interaction & createVRComfort API wiring match vr-kit exports", () => {
  assert.equal(typeof VRInput.prototype.update, "function");
  assert.equal(typeof VRInput.prototype.poll, "undefined");

  const rig = { position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0 } };
  const comfort = createVRComfort({
    rig,
    viewpoints: [
      { id: "front", label: "Front Bench", position: [0, 0, 0.25], yawDeg: 0 },
      { id: "sub", label: "Sub Cutaway", position: [-0.16, -0.05, -0.35], yawDeg: 0 },
    ],
    initialViewpointId: "front",
  });
  assert.equal(typeof comfort.setViewpoint, "function");
  assert.equal(typeof comfort.processThumbstick, "function");
  const vp = comfort.setViewpoint("sub", { blink: true });
  assert.equal(vp.id, "sub");
  const snap = comfort.processThumbstick(0.9, 1000);
  assert.equal(snap.turned, true);

  // Verify buoyancy-vr-interact accepts ray = { origin, dir } directly
  let clicked = null;
  let capturedRay = null;
  const fakeThree = {
    Raycaster: class {
      set(o, d) { capturedRay = { o, d }; }
      intersectObject() { return [{ uv: { x: 0.25, y: 0.75 } }]; }
    },
  };
  const fakePanel = {
    mesh: { visible: true },
    hitTestUV: () => ({ id: "mode_sub" }),
    setHover: () => {},
    render: () => {},
  };
  const inter = createBuoyancyVRInteraction({ THREE: fakeThree, consolePanel: fakePanel, onAction: (id) => { clicked = id; } });
  const ray = { origin: { x: 0, y: 1, z: 0 }, dir: { x: 0, y: 0, z: -1 } };
  assert.equal(inter.updateHover(ray), "mode_sub");
  assert.equal(inter.handleSelect(ray), "mode_sub");
  assert.equal(clicked, "mode_sub");
  assert.deepEqual(capturedRay.o, ray.origin);
});

test("R2 Fix 6 & 7: Exact piecewise visual waterline mapping (0.0% f_sub error) and active-g pressure norm", () => {
  // Desktop yDown = true: Pine at 55.0% submerged -> exactly 55.0% of visualH below surfaceY
  const H = 0.20;
  const pineBotDesk = mapVisualBottomY({ y: -0.55 * H, H, tankDepth: TANK_DEPTH, surfaceY: 158, floorY: 442, visualH: 46, yDown: true });
  approx((pineBotDesk - 158) / 46, 0.55, 1e-12, "Desktop Pine visual f_sub");

  // VR yDown = false: Ice at 91.7% submerged -> exactly 91.7% of visualH below fluidSurfaceY
  const iceBotVR = mapVisualBottomY({ y: -0.917 * H, H, tankDepth: TANK_DEPTH, surfaceY: 1.26, floorY: 0.72, visualH: 0.16, yDown: false });
  approx((1.26 - iceBotVR) / 0.16, 0.917, 1e-12, "VR Ice visual f_sub");

  // Fully submerged on floor -> hits exact floorY
  const floorVR = mapVisualBottomY({ y: -TANK_DEPTH, H, tankDepth: TANK_DEPTH, surfaceY: 1.26, floorY: 0.72, visualH: 0.16, yDown: false });
  approx(floorVR, 0.72, 1e-12, "VR floor mapping");

  // Pressure arrow norm strictly increases with depth on Titan & Earth (never saturates at 0.6 m vs 0.8 m)
  assert.ok(pressureArrowNorm(0.80, TANK_DEPTH) > pressureArrowNorm(0.60, TANK_DEPTH));
  assert.ok(pressureArrowNorm(1.80, TANK_DEPTH) > pressureArrowNorm(1.60, TANK_DEPTH));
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

  approx(runDrop({ mass: MATERIALS.pine.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_EARTH }).fSub, 0.55, 1e-3);
  approx(runDrop({ mass: MATERIALS.pine.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_TITAN }).fSub, 0.55, 1e-3);
  approx(runDrop({ mass: MATERIALS.ice.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_EARTH }).fSub, 0.917, 1e-3);
  approx(runDrop({ mass: MATERIALS.ice.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1240, g: G_EARTH }).fSub, 917 / 1240, 1e-3);
  const lead = runDrop({ mass: MATERIALS.lead.mass, volume: STANDARD_CUBE_VOLUME, rhoFluid: 1000, g: G_EARTH });
  assert.equal(lead.fSub, 1.0);
  assert.equal(lead.onFloor, true);
  assert.equal(lead.v, 0);
});

test("R2 Fix 13: VR HUD >= 72 px titles, 1024-wide telemetry, full spec disclaimer, dirty-flag redraw cache", () => {
  const sampleState = {
    mode: "submersible",
    fluidId: "methane",
    gravityId: "titan",
    subId: "titan_sub",
    materialShort: "Pine",
    heldOnScale: false,
    showPressure: true,
    viewpoint: "front",
    stateLabel: "NEUTRAL",
    fluidLabel: "Titan CH4",
    gravityLabel: "Titan g",
  };
  const evalData = { Fb: 6.04, Fg: 6.04, WApp: 0, VDispL: 10.0, fSub: 1.0, PTop: 147240, PBot: 147360, FPressureNet: 6.04 };
  const subInfo = { rhoSub: 447, fBallast: 0.822 };

  const hud = createBuoyancyVRHud({ THREE: null, vrState: sampleState, evalData, subInfo });
  const cLayout = hud.consolePanel.getLayout();
  const tLayout = hud.telemetryPanel.getLayout();

  assert.ok(CONSOLE_TITLE_PX >= 72 && cLayout.titleFontPx >= 72, "Console title >= 72 px");
  assert.ok(TELEMETRY_TITLE_PX >= 72 && tLayout.titleFontPx >= 72, "Telemetry title >= 72 px");
  assert.equal(cLayout.width, CONSOLE_WIDTH);
  assert.equal(cLayout.height, CONSOLE_HEIGHT);
  assert.equal(tLayout.width, TELEMETRY_WIDTH);
  assert.equal(tLayout.height, TELEMETRY_HEIGHT);
  assert.equal(VR_DISCLAIMER, "INCOMPRESSIBLE FLUID & TABLETOP TANK MODEL | PRESSURE ARROWS SCALED FOR VISIBILITY");

  for (const btn of cLayout.buttons) {
    assert.ok(btn.width >= 112 && btn.height >= 112, "Button " + btn.id + " >= 112x112");
    assert.ok(btn.x >= 0 && btn.x + btn.width <= cLayout.width, "Button " + btn.id + " X in bounds");
    assert.ok(btn.y >= 0 && btn.y + btn.height <= cLayout.height, "Button " + btn.id + " Y in bounds");
  }

  // Dirty-flag cache: unchanged state does NOT trigger redundant redraw
  const before = hud.getTelemetryRenderCount();
  const redrawnSame = hud.updateTelemetry(sampleState, evalData, subInfo, 500);
  assert.equal(redrawnSame, false);
  assert.equal(hud.getTelemetryRenderCount(), before);

  // Changed state DOES trigger redraw
  const redrawnDiff = hud.updateTelemetry(sampleState, { ...evalData, Fb: 7.12 }, subInfo, 700);
  assert.equal(redrawnDiff, true);
  assert.equal(hud.getTelemetryRenderCount(), before + 1);
});

test("R2 Fix 10 & Hygiene: F_N floor notation, zero em/en dashes, zero CDN URLs", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const deskSrc = fs.readFileSync(path.join(root, "public/buoyancy/buoyancy-desktop.js"), "utf8");
  assert.ok(deskSrc.includes('"F_N "'), "Desktop floor normal force must use F_N");

  const vrSceneSrc = fs.readFileSync(path.join(root, "public/buoyancy/vr/buoyancy-vr-scene.js"), "utf8");
  assert.ok(vrSceneSrc.includes('"F_N"'), "VR floor normal badge must use F_N");
  assert.ok(vrSceneSrc.includes("dashed: true"), "VR support/tension arrow must be dashed");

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
    assert.equal(content.includes("\u2013"), false, "En dash found in " + rel);
    if (rel.startsWith("public/")) {
      assert.equal(/https?:\/\/cdn|unpkg\.com|jsdelivr|cdnjs/i.test(content), false, "CDN URL found in " + rel);
    }
  }
});

test("Audit fixes: Recenter + Seat/Stand, plain telemetry, Guided prediction, non-spoiler challenges, CER + Completion Card, calm blink skip, GLBs & CC-1", () => {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
  const sampleState = {
    mode: "blocks",
    fluidId: "water",
    gravityId: "earth",
    subId: "earth_sub",
    materialShort: "Pine",
    heldOnScale: false,
    showPressure: true,
    viewpoint: "front",
    seated: true,
    guidedStep: 0,
    stepsDone: 0,
    prediction: "",
    stateLabel: "FLOATS",
    fluidLabel: "Fresh Water",
    gravityLabel: "Earth g",
  };
  const evalData = { Fb: 43.15, Fg: 43.15, WApp: 0, VDispL: 4.4, fSub: 0.55, PTop: 101325, PBot: 102400, FPressureNet: 43.15 };
  const hud = createBuoyancyVRHud({ THREE: null, vrState: sampleState, evalData, subInfo: null });
  const cLayout = hud.consolePanel.getLayout();
  assert.ok(cLayout.buttons.some((b) => b.id === "recenter"), "VR console must have Recenter button");
  assert.ok(cLayout.buttons.some((b) => b.id === "toggle_seat"), "VR console must have Seat/Stand button");

  const hudSrc = fs.readFileSync(path.join(root, "public/buoyancy/vr/buoyancy-vr-hud.js"), "utf8");
  assert.ok(hudSrc.includes("Buoyant force (up)"));
  assert.ok(hudSrc.includes("Weight (down)"));
  assert.ok(hudSrc.includes("Part underwater"));
  assert.ok(hudSrc.includes("Why does a steel ship float?"));
  assert.ok(hudSrc.includes("Show teacher"));

  const html = fs.readFileSync(path.join(root, "public/study-buoyancy.html"), "utf8");
  assert.ok(html.includes('href="/study"'), "Back link must point to /study");
  assert.ok(html.includes('rel="icon"'), "Favicon must be declared to prevent 404");
  assert.ok(html.includes("Will this pine block float?"));
  assert.ok(html.includes("Why does a steel ship float?"));
  assert.ok(!html.includes("floats 50%"), "Challenge 1 must not spoil result");
  assert.ok(!html.includes("stays locked at 91.7%"), "Challenge 4 must not spoil result");

  const entrySrc = fs.readFileSync(path.join(root, "public/buoyancy/vr/vr-entry.js"), "utf8");
  assert.ok(entrySrc.includes('params.get("calm") === "1"'));
  assert.ok(entrySrc.includes("st.ray.visible = true"));
  assert.ok(entrySrc.includes("onSqueezeStart"));
  assert.ok(entrySrc.includes("PMREMGenerator"));

  const sceneSrc = fs.readFileSync(path.join(root, "public/buoyancy/vr/buoyancy-vr-scene.js"), "utf8");
  assert.ok(sceneSrc.includes("hydrostatics_rig.glb"));
  assert.ok(sceneSrc.includes("research_submersible.glb"));
  assert.ok(sceneSrc.includes("MeshoptDecoder"));
  assert.ok(sceneSrc.includes("Press B/Y to show console"));
});
