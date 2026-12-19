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
} from "../public/coriolis-winds/vr/cw-vr-hud.js";
import {
  GLOBE_RADIUS,
  TURNTABLE_RADIUS,
  MAX_WIND_INSTANCES,
  MAX_CELL_SEGMENTS,
  TRAIL_SEGMENTS,
  localVec3ToLatLon,
} from "../public/coriolis-winds/vr/cw-vr-scene.js";
import { createVRComfort, SNAP_TURN_DEG } from "../public/shared/vr-kit/comfort.js";
import { evaluateFlatTurntable, formatSpinRatio } from "../public/coriolis-winds/cw-physics.js";
import { detectCalmMode } from "../public/coriolis-winds/vr/cw-vr.js";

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

test("VR HUD dimensions, typography floors (>= 72 px titles, >= 56 px body/verdict, >= 44 px captions), and scale 1.0", () => {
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
  assert.ok(fonts.every((px) => px >= 44), "All HUD canvas fonts must be >= 44 px (found " + JSON.stringify(fonts) + ")");
  assert.ok(fonts.filter((px) => px >= 72).length >= 2, "Both Console and Telemetry titles must be >= 72 px");
  assert.ok(fonts.filter((px) => px >= 56).length >= 4, "Telemetry readouts, LAT, and verdict must be >= 56 px");

  const vrSrc = fs.readFileSync(path.join(repoRoot, "public/coriolis-winds/vr/cw-vr.js"), "utf8");
  assert.ok(!/scale\.setScalar\(0\.8\)/.test(vrSrc), "VR panels must use scale 1.0, never 0.8 shrink");
  assert.ok(/consoleMesh\.scale\.setScalar\(1\.0\)/.test(vrSrc));
  assert.ok(/telemetryMesh\.scale\.setScalar\(1\.0\)/.test(vrSrc));
});

test("VR Console buttons: >= 112 px hit targets, >= 16 px gutters, zero overlap, Recenter + all 5 Rossby presets", () => {
  assert.equal(CONSOLE_BUTTONS.length, 12);
  assert.deepEqual([...VR_ROSSBY_PRESET_IDS], ["sink", "dust_devil", "tornado", "hurricane", "trade_winds"]);
  assert.ok(CONSOLE_BUTTONS.some((b) => b.id === "recenter"), "Dedicated Recenter button required");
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

test("VR turntable trail orientation synced to discAngleRad + Southern Hemisphere sign parity", () => {
  // Verify rotating (xR, -yR) by +discAngleRad around +Y matches inertial (xI, -yI) to machine epsilon
  for (const hemi of [1, -1]) {
    const omegaEff = 0.55 * 1.0 * hemi;
    const p = evaluateFlatTurntable({ x0: 0, y0: 0, headingDeg: 0, speed: 0.24, omegaEff, t: 2.5 });
    const c = Math.cos(p.discAngleRad);
    const s = Math.sin(p.discAngleRad);
    const zR = -p.yR;
    const xWorld = p.xR * c + zR * s;
    const zWorld = -p.xR * s + zR * c;
    assert.ok(Math.abs(xWorld - p.xI) < 1e-12, "World X coincidence for hemi=" + hemi);
    assert.ok(Math.abs(zWorld - -p.yI) < 1e-12, "World Z coincidence for hemi=" + hemi);
  }

  // NH curves right (xR > 0 for northward launch), SH curves left (xR < 0)
  const nh = evaluateFlatTurntable({ x0: 0, y0: 0, headingDeg: 0, speed: 0.24, omegaEff: 0.55, t: 2.0 });
  const sh = evaluateFlatTurntable({ x0: 0, y0: 0, headingDeg: 0, speed: 0.24, omegaEff: -0.55, t: 2.0 });
  assert.ok(nh.xR > 0.05, "NH turntable launch must deflect right (+xR)");
  assert.ok(sh.xR < -0.05, "SH turntable launch must deflect left (-xR)");

  // Confirm cw-vr-scene.js multiplies omegaEff by hemiSign and locks turntableSpinGroup.rotation.y = curDiscAngleRad
  const sceneSrc = fs.readFileSync(path.join(repoRoot, "public/coriolis-winds/vr/cw-vr-scene.js"), "utf8");
  assert.ok(sceneSrc.includes("const omegaEff = 0.55 * omegaRatio * hemiSign;"));
  assert.ok(sceneSrc.includes("turntableSpinGroup.rotation.y = curDiscAngleRad;"));
});

test("VR Comfort: 30 deg snap turn, Reset never toggles seated, Recenter + blink + haptics + ?calm=1 gate", () => {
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

  // ?calm=1 gate
  assert.equal(detectCalmMode("?calm=1"), true);
  assert.equal(detectCalmMode("?xrsim=1"), false);

  // Reset never toggles state.seated; auto XR height, 180 ms blink, haptics present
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
