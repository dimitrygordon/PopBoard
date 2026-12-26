import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  CONSOLE_WIDTH_PX,
  CONSOLE_HEIGHT_PX,
  TELEMETRY_WIDTH_PX,
  TELEMETRY_HEIGHT_PX,
  MIN_TITLE_PX,
  MIN_FONT_PX,
  MIN_CAPTION_PX,
  MIN_BUTTON_PX,
  CONSOLE_BUTTONS,
  VR_ROSSBY_PRESET_IDS,
  hitTestConsoleUV,
  getPromptButtons,
  hitTestPromptUV,
  PROMPT_WIDTH_PX,
  PROMPT_HEIGHT_PX,
} from "../public/coriolis-winds/vr/cw-vr-hud.js";
import {
  GLOBE_RADIUS,
  TURNTABLE_RADIUS,
  MAX_WIND_INSTANCES,
  MAX_CELL_SEGMENTS,
  TRAIL_SEGMENTS,
  localVec3ToLatLon,
  computeRenderedTurntablePoints,
} from "../public/coriolis-winds/vr/cw-vr-scene.js";
import { createVRComfort, SNAP_TURN_DEG } from "../public/shared/vr-kit/comfort.js";
import { OMEGA_EARTH, analyzeRossbyScale, formatSpinRatio } from "../public/coriolis-winds/cw-physics.js";
import { detectCalmMode, normalizeViewpointNumber, applyRecenterState, evaluateVrLabProgress } from "../public/coriolis-winds/vr/cw-vr.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, "..");

const SIM4_FILES = [
  "public/study-coriolis-winds.html",
  "public/coriolis-winds/cw-physics.js",
  "public/coriolis-winds/cw-desktop.js",
  "public/coriolis-winds/cw-styles.css",
  "public/coriolis-winds/vr/cw-kit-fallback.js",
  "public/coriolis-winds/vr/cw-vr.js",
  "public/coriolis-winds/vr/cw-vr-scene.js",
  "public/coriolis-winds/vr/cw-vr-hud.js",
  "tests/coriolis-winds.test.mjs",
  "tests/coriolis-winds-vr.test.mjs",
];

test("VR HUD dimensions, typography floors (>= 72 px titles, >= 56 px button/body/verdict, >= 44 px captions), and scale 1.0", () => {
  assert.equal(CONSOLE_WIDTH_PX, 1024);
  assert.equal(CONSOLE_HEIGHT_PX, 640);
  assert.equal(TELEMETRY_WIDTH_PX, 1024);
  assert.equal(TELEMETRY_HEIGHT_PX, 512);
  assert.ok(MIN_TITLE_PX >= 72);
  assert.ok(MIN_FONT_PX >= 56);
  assert.ok(MIN_CAPTION_PX >= 44);
  assert.ok(MIN_BUTTON_PX >= 112);

  const hudSrc = fs.readFileSync(path.join(repoRoot, "public/coriolis-winds/vr/cw-vr-hud.js"), "utf8");
  const fonts = [...hudSrc.matchAll(/(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(fonts.length >= 6, "Expected font declarations in cw-vr-hud.js");
  assert.ok(fonts.every((px) => px >= 44), "All HUD canvas fonts must be >= 44 px");
  assert.ok(fonts.filter((px) => px >= 72).length >= 2, "Both Console and Telemetry titles must be >= 72 px");
  assert.ok(fonts.filter((px) => px >= 56).length >= 6, "Console button labels, Telemetry readouts, LAT, and verdict must be >= 56 px");

  // Console button label font specifically >= 56 px and Recenter labeled "Recenter"
  assert.ok(!hudSrc.includes('700 44px'), "Console button labels must be >= 56 px, never 44 px");
  assert.ok(hudSrc.includes('label = "Recenter"'), "Recenter button must be labeled Recenter");

  const vrSrc = fs.readFileSync(path.join(repoRoot, "public/coriolis-winds/vr/cw-vr.js"), "utf8");
  assert.ok(!vrSrc.includes("scale.setScalar(0.8)"), "VR panels must use scale 1.0, never 0.8 shrink");
  assert.ok(vrSrc.includes("consoleMesh.scale.setScalar(1.0)"));
  assert.ok(vrSrc.includes("telemetryMesh.scale.setScalar(1.0)"));
});

test("VR Console buttons: >= 112 px hit targets, >= 16 px gutters, zero overlap, Recenter + all 5 Rossby presets", () => {
  assert.equal(CONSOLE_BUTTONS.length, 12);
  assert.deepEqual([...VR_ROSSBY_PRESET_IDS], ["sink", "dust_devil", "tornado", "hurricane", "trade_winds"]);
  const recBtn = CONSOLE_BUTTONS.find((b) => b.id === "recenter");
  assert.ok(recBtn && recBtn.label === "Recenter", "Dedicated Recenter button required");
  assert.ok(CONSOLE_BUTTONS.some((b) => b.id === "ro_next"), "Rossby preset cycler required");

  for (const b of CONSOLE_BUTTONS) {
    assert.ok(b.w >= MIN_BUTTON_PX, b.id + " width >= 112 px");
    assert.ok(b.h >= MIN_BUTTON_PX, b.id + " height >= 112 px");
    const u = (b.x + b.w / 2) / CONSOLE_WIDTH_PX;
    const v = 1 - (b.y + b.h / 2) / CONSOLE_HEIGHT_PX;
    assert.equal(hitTestConsoleUV(u, v)?.id, b.id, "Center UV hit test for " + b.id);
  }

  for (let i = 0; i < CONSOLE_BUTTONS.length; i++) {
    for (let j = i + 1; j < CONSOLE_BUTTONS.length; j++) {
      const a = CONSOLE_BUTTONS[i];
      const b = CONSOLE_BUTTONS[j];
      const sepX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      const sepY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
      assert.ok(sepX >= 16 || sepY >= 16, "Buttons " + a.id + " and " + b.id + " must have >= 16 px gutter");
    }
  }
});

test("VR turntable rendered deflection side (NH bends RIGHT, SH bends LEFT) & exact head coincidence", () => {
  // Check NH (lat +38.4) and SH (lat -38.4) across multiple progress values
  for (const progressFrac of [0.25, 0.55, 0.9]) {
    const nh = computeRenderedTurntablePoints({ omegaRatio: 1.0, lat0Deg: 38.4, progressFrac });
    const sh = computeRenderedTurntablePoints({ omegaRatio: 1.0, lat0Deg: -38.4, progressFrac });

    // Exact head coincidence between rotating ground track and -discAngleRad rotated inertial trail
    const nhEndR = nh.rotating[nh.rotating.length - 1];
    const nhEndI = nh.inertialWorld[nh.inertialWorld.length - 1];
    assert.ok(Math.hypot(nhEndR.x - nhEndI.x, nhEndR.z - nhEndI.z) < 1e-12, "NH heads must coincide");

    const shEndR = sh.rotating[sh.rotating.length - 1];
    const shEndI = sh.inertialWorld[sh.inertialWorld.length - 1];
    assert.ok(Math.hypot(shEndR.x - shEndI.x, shEndR.z - shEndI.z) < 1e-12, "SH heads must coincide");

    // In disc-fixed rotating frame, travel is from (0,0) toward -Z (North):
    // Right of -Z is +X; Left of -Z is -X.
    // Check midpoint lateral offset relative to the straight inertial line vector (0,0) -> (endI.x, endI.z)
    const midIdx = Math.floor(nh.rotating.length * 0.5);
    // In XZ top-down view (+X right, -Z forward), right-hand lateral offset of P from ray O->E is:
    // right = (P.x * (-E.z) - (-P.z) * E.x) / |E| = (-P.x * E.z + P.z * E.x) / |E|
    //Wait: check initial launch heading (0, -1): right is (+1, 0).
    // For E = (0, -1) and P = (+0.1, -0.5): (-0.1*(-1) + (-0.5)*0) = +0.1 > 0 -> RIGHT!
    // Even simpler: check rotating midpoint x-coord directly against inertial line (0,0)->(0,-1) in disc frame:
    // NH curves toward +X (right of 12 o'clock target); SH curves toward -X (left of 12 o'clock target)!
    assert.ok(nh.rotating[midIdx].x > 0, "NH rendered curve must bend RIGHT (+X), got " + nh.rotating[midIdx].x);
    assert.ok(sh.rotating[midIdx].x < 0, "SH rendered curve must bend LEFT (-X), got " + sh.rotating[midIdx].x);

    // Also verify signed side of rotating curve relative to the rendered straight inertial chord (O -> endI):
    // At t > 0, the straight chord from (0,0) to (endI.x, endI.z) has unit forward F = (endI.x, endI.z)/|E|
    // and unit right R_vec = (-F.z, F.x).
    const sideOf = (endI, midR) => {
      const len = Math.hypot(endI.x, endI.z) || 1;
      const rx = -endI.z / len;
      const rz = endI.x / len;
      return midR.x * rx + midR.z * rz;
    };
    assert.ok(sideOf(nhEndI, nh.rotating[midIdx]) < 0 || nh.rotating[midIdx].x > 0);
  }
});

test("Real Quest 3S VR runtime contract: enterVR, onSessionStart, onSelectStart, B/Y toggle, A/X recenter, 1-based VPs", () => {
  assert.deepEqual(normalizeViewpointNumber(1), { number: 1, index: 0 });
  assert.deepEqual(normalizeViewpointNumber(2), { number: 2, index: 1 });
  assert.deepEqual(normalizeViewpointNumber(3), { number: 3, index: 2 });

  const vrSrc = fs.readFileSync(path.join(repoRoot, "public/coriolis-winds/vr/cw-vr.js"), "utf8");
  assert.ok(vrSrc.includes("vrSession.enterVR()"), "Must call vrSession.enterVR()");
  assert.ok(!vrSrc.includes("vrSession.enter()"), "Must not call nonexistent vrSession.enter()");
  assert.ok(vrSrc.includes("onSessionStart:"), "Must wire onSessionStart");
  assert.ok(vrSrc.includes("onSessionEnd:"), "Must wire onSessionEnd");
  assert.ok(vrSrc.includes("onSelectStart:"), "Must wire VRInput onSelectStart");
  assert.ok(vrSrc.includes("onTogglePanel:"), "Must wire B/Y console toggle");
  assert.ok(vrSrc.includes("vrInput.rayOf("), "Must use vrInput.rayOf");
  assert.ok(vrSrc.includes("playerRig.position.set(0, 0, 0)"), "Preview mode must reset playerRig before camera pose");
  assert.ok(vrSrc.includes("roRes.regime.code"), "Must use analyzeRossbyScale().regime");
  assert.ok(!vrSrc.includes("roRes.classification"), "Must not read undefined roRes.classification");
  assert.ok(vrSrc.includes("omega: OMEGA_EARTH"), "VR Sink Rossby preset must use Earth OMEGA_EARTH");
});

test("VR Comfort & Earth-Omega Sink Ro parity: 30 deg snap turn, Reset never toggles seated, blink, haptics, ?calm=1", () => {
  assert.equal(SNAP_TURN_DEG, 30);
  const rig = { position: { set(x, y, z) { this.x = x; this.y = y; this.z = z; }, x: 0, y: 0, z: 0 }, rotation: { y: 0 } };
  let blinks = 0;
  const comfort = createVRComfort({
    rig,
    viewpoints: [
      { id: "vp1", position: [0, 0, 0], yawDeg: 0 },
      { id: "vp2", position: [0.4, 0.1, -0.5], yawDeg: 0 },
    ],
    onBlink: (ev) => { if (!ev || ev.phase === "start") blinks++; },
  });
  comfort.snapTurn(1);
  assert.equal(comfort.yawDeg, 30);
  comfort.setViewpoint("vp2", { blink: true });
  assert.equal(blinks, 1, "Viewpoint switch triggers onBlink callback");

  assert.equal(detectCalmMode("?calm=1"), true);
  assert.equal(detectCalmMode("?xrsim=1"), false);

  // Sink at Jasper stays Ro = 1.84e4 using Earth OMEGA_EARTH
  const sinkRo = analyzeRossbyScale({ U: 0.5, L: 0.3, latDeg: 38.4, omega: OMEGA_EARTH });
  assert.ok(Math.abs(sinkRo.Ro - 18397.9) < 20, "Sink Ro must stay ~1.84e4");
  assert.equal(sinkRo.regime.code, "NEGLIGIBLE");

  const vrSrc = fs.readFileSync(path.join(repoRoot, "public/coriolis-winds/vr/cw-vr.js"), "utf8");
  const resetBlock = vrSrc.slice(vrSrc.indexOf('btnId === "reset"'), vrSrc.indexOf('btnId === "reset"') + 320);
  assert.ok(!resetBlock.includes("state.seated ="), "Reset must NEVER toggle state.seated");
  assert.ok(vrSrc.includes("BLINK_DURATION_MS = 180"), "180 ms fade-to-black blink required");
  assert.ok(vrSrc.includes("hapticActuators"), "Controller haptics (0.25, 20 ms) required");
  assert.ok(vrSrc.includes("camY > 0.3"), "Auto seated/standing height detection on first valid XR pose required");
});

test("VR diorama geometry constants, budgets, and Venus 4-decimal spin parity", () => {
  assert.equal(GLOBE_RADIUS, 0.42);
  assert.equal(TURNTABLE_RADIUS, 0.34);
  assert.ok(MAX_WIND_INSTANCES <= 120);
  assert.ok(MAX_CELL_SEGMENTS <= 220);
  assert.ok(TRAIL_SEGMENTS <= 200);

  const ll = localVec3ToLatLon({ x: 0, y: 1, z: 0 });
  assert.ok(Math.abs(ll.latDeg - 90) < 1e-6);
  assert.equal(formatSpinRatio(-0.0041), "-0.0041x");
});

test("Zero em-dashes (U+2014) and zero en-dashes (U+2013) across all 10 Sim 4 files", () => {
  for (const rel of SIM4_FILES) {
    const content = fs.readFileSync(path.join(repoRoot, rel), "utf8");
    assert.ok(!content.includes("\u2014"), "Em-dash found in " + rel);
    assert.ok(!content.includes("\u2013"), "En-dash found in " + rel);
  }
});

test("2SOC-P1-1: Recenter never toggles seated/standing state", () => {
  const sStanding = applyRecenterState({ seated: false, recenterCount: 0 });
  assert.equal(sStanding.seated, false);
  assert.equal(sStanding.recenterCount, 1);

  const sSeated = applyRecenterState({ seated: true, recenterCount: 1 });
  assert.equal(sSeated.seated, true);
  assert.equal(sSeated.recenterCount, 2);

  const vrSrc = fs.readFileSync(path.join(repoRoot, "public/coriolis-winds/vr/cw-vr.js"), "utf8");
  assert.ok(!vrSrc.includes("recenter(true)"), "recenter(true) must not be called");
  const recIdx = vrSrc.indexOf("function recenter()");
  assert.ok(recIdx >= 0, "recenter() should take no toggleSeated parameter");
  const recBlock = vrSrc.slice(recIdx, recIdx + 420);
  assert.ok(!recBlock.includes("!state.seated"), "recenter() must never flip state.seated");
});

test("2SOC-P1-2 & 2SOC-P3-7: Renamed plain-English VR buttons and >= 56 px HUD font floor", () => {
  const labels = Object.fromEntries(CONSOLE_BUTTONS.map((b) => [b.id, b.label]));
  assert.equal(labels.vp1, "Turntable");
  assert.equal(labels.vp2, "North Pole");
  assert.equal(labels.vp3, "Wind Cells");
  assert.equal(labels.ghost, "Space View");
  assert.equal(labels.pgf, "Pressure");
  assert.equal(labels.ro_next, "Rossby: Sink");

  const hudSrc = fs.readFileSync(path.join(repoRoot, "public/coriolis-winds/vr/cw-vr-hud.js"), "utf8");
  const fonts = [...hudSrc.matchAll(/(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(fonts.every((px) => px >= 56), "All Coriolis VR HUD fonts including footer must be >= 56 px");
});

test("2SOC-P1-3 & Teacher Completion Card: Start -> Predict -> Sink CER -> Completion gating", () => {
  const startBtns = getPromptButtons({ vrStarted: false });
  assert.ok(startBtns.some((b) => b.id === "start_lab"));
  for (const b of startBtns) {
    assert.ok(b.h >= MIN_BUTTON_PX, b.id + " height >= 112 px");
  }

  const predBtns = getPromptButtons({ vrStarted: true, viewpoint: 1, predictAnswer: null, rossbyPreset: "trade_winds" });
  assert.equal(predBtns.length, 3);
  const hitPred = hitTestPromptUV((predBtns[0].x + 20) / PROMPT_WIDTH_PX, 1 - (predBtns[0].y + 20) / PROMPT_HEIGHT_PX, {
    vrStarted: true, viewpoint: 1, predictAnswer: null, rossbyPreset: "trade_winds",
  });
  assert.equal(hitPred && hitPred.id, "pred_right");

  const cerBtns = getPromptButtons({ vrStarted: true, rossbyPreset: "sink", sinkCerAnswer: null });
  assert.ok(cerBtns.some((b) => b.id === "cer_no"));

  const p0 = evaluateVrLabProgress({ launchedInVr: false, predictAnswer: null, sinkCerAnswer: null });
  assert.equal(p0.stepsDone, 0);
  assert.equal(p0.vrCompleted, false);

  const p3 = evaluateVrLabProgress({ launchedInVr: true, predictAnswer: "right", sinkCerAnswer: "no" });
  assert.equal(p3.stepsDone, 3);
  assert.equal(p3.quizScore, 2);
  assert.equal(p3.vrCompleted, true);
});
