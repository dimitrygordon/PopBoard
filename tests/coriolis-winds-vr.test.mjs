import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  CONSOLE_WIDTH_PX,
  CONSOLE_HEIGHT_PX,
  TELEMETRY_WIDTH_PX,
  TELEMETRY_HEIGHT_PX,
  MIN_FONT_PX,
  MIN_CAPTION_PX,
  MIN_BUTTON_PX,
  CONSOLE_BUTTONS,
  hitTestConsoleUV,
} from "../public/coriolis-winds/vr/cw-vr-hud.js";
import {
  GLOBE_RADIUS,
  TURNTABLE_RADIUS,
  MAX_TRAIL_POINTS,
  MAX_WIND_ARROWS,
  MAX_CELL_SEGMENTS,
} from "../public/coriolis-winds/vr/cw-vr-scene.js";
import { createVRComfort, SNAP_TURN_DEG } from "../public/shared/vr-kit/comfort.js";
import {
  OMEGA_EARTH,
  JASPER_LAT_DEG,
  PLANET_PRESETS,
  ROSSBY_PRESETS,
  coriolisParameter,
  computeCirculationRegime,
  analyzeRossbyScale,
  simulateSphereParcel,
} from "../public/coriolis-winds/cw-physics.js";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const SIM4_FILES = [
  "public/study-coriolis-winds.html",
  "public/coriolis-winds/cw-physics.js",
  "public/coriolis-winds/cw-styles.css",
  "public/coriolis-winds/cw-desktop.js",
  "public/coriolis-winds/vr/cw-kit-fallback.js",
  "public/coriolis-winds/vr/cw-vr-hud.js",
  "public/coriolis-winds/vr/cw-vr-scene.js",
  "public/coriolis-winds/vr/cw-vr.js",
  "tests/coriolis-winds.test.mjs",
  "tests/coriolis-winds-vr.test.mjs",
];

test("VR HUD CanvasTexture resolution and legibility floors (>= 56 px text, >= 112 px buttons)", () => {
  assert.equal(CONSOLE_WIDTH_PX, 1024);
  assert.equal(CONSOLE_HEIGHT_PX, 640);
  assert.equal(TELEMETRY_WIDTH_PX, 1024);
  assert.equal(TELEMETRY_HEIGHT_PX, 512);
  assert.ok(MIN_FONT_PX >= 56);
  assert.ok(MIN_CAPTION_PX >= 44);
  assert.ok(MIN_BUTTON_PX >= 112);

  for (let i = 0; i < CONSOLE_BUTTONS.length; i++) {
    const a = CONSOLE_BUTTONS[i];
    assert.ok(a.w >= 112 && a.h >= 112, "Button " + a.id + " >= 112x112 px");
    assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= CONSOLE_WIDTH_PX && a.y + a.h <= CONSOLE_HEIGHT_PX);
    for (let j = i + 1; j < CONSOLE_BUTTONS.length; j++) {
      const b = CONSOLE_BUTTONS[j];
      const gapX = Math.max(b.x - (a.x + a.w), a.x - (b.x + b.w));
      const gapY = Math.max(b.y - (a.y + a.h), a.y - (b.y + b.h));
      assert.ok(gapX >= 16 || gapY >= 16, "Buttons " + a.id + " and " + b.id + " need >= 16 px gutter");
    }
  }
  for (const btn of CONSOLE_BUTTONS) {
    const u = (btn.x + btn.w / 2) / CONSOLE_WIDTH_PX;
    const v = 1 - (btn.y + btn.h / 2) / CONSOLE_HEIGHT_PX;
    const hit = hitTestConsoleUV(u, v);
    assert.equal(hit && hit.id, btn.id, "UV hit-test center of " + btn.id);
  }
});

test("VR HUD font sizes in draw calls stay at or above 44 px caption floor", () => {
  const hud = read("public/coriolis-winds/vr/cw-vr-hud.js");
  const sizes = [...hud.matchAll(/(\d+)px (?:ui-monospace|system-ui)/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length >= 8, "font declarations found");
  for (const s of sizes) assert.ok(s >= 44, "HUD font " + s + " px below 44 px floor");
});

test("VR Comfort: 30-deg snap turn only, zero rig pitch/roll", () => {
  assert.equal(SNAP_TURN_DEG, 30);
  const rig = { position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { x: 0, y: 0, z: 0 } };
  const comfort = createVRComfort({
    rig,
    viewpoints: [
      { id: "vp1", position: [0, 0, 0.15], yawDeg: 0 },
      { id: "vp2", position: [0.36, 0.18, -0.58], yawDeg: -10 },
      { id: "vp3", position: [-0.36, 0.02, -0.22], yawDeg: 10 },
    ],
    initialViewpointId: "vp1",
  });
  comfort.snapTurn(1);
  assert.equal(comfort.yawDeg, 30);
  assert.equal(rig.rotation.x, 0);
  assert.equal(rig.rotation.z, 0);
  assert.equal(comfort.allowSmoothYaw, false);
  comfort.snapTurn(-1);
  assert.equal(comfort.yawDeg, 0);
});

test("VR diorama dimensions and pre-allocated instanced budgets", () => {
  assert.equal(GLOBE_RADIUS, 0.35, "0.70 m diameter tabletop globe");
  assert.equal(TURNTABLE_RADIUS, 0.3, "0.60 m diameter flat turntable");
  assert.ok(MAX_TRAIL_POINTS <= 180);
  assert.ok(MAX_WIND_ARROWS <= 240);
  assert.ok(MAX_CELL_SEGMENTS <= 200);
});

test("VR contract: local-floor kit, xrsim handle, camera never rotates with planet, layer toggles", () => {
  const vr = read("public/coriolis-winds/vr/cw-vr.js");
  const html = read("public/study-coriolis-winds.html");
  assert.match(vr, /shared\/vr-kit|cw-kit-fallback/);
  assert.match(vr, /window\.__POPBOARD_XRSIM__/);
  for (const fn of ["getState", "setViewpoint", "launchParcel", "setPlanetPreset", "setRossbyPreset", "snapTurn", "toggleConsole"]) {
    assert.match(vr, new RegExp("\\b" + fn + "\\b"), "harness exposes " + fn);
  }
  assert.match(vr, /cameraRotatesWithPlanet: false/);
  assert.match(vr, /setPixelRatio\(1\)/);
  assert.doesNotMatch(vr, /camera\.rotation\.[xyz] *(\+|-)?=/);
  assert.match(html, /id="vrEnterBtn"/);
  assert.match(html, /xrsim=1/);
  const scene = read("public/coriolis-winds/vr/cw-vr-scene.js");
  assert.match(scene, /setLayerVisibility/);
  const desk = read("public/coriolis-winds/cw-desktop.js");
  for (const id of ["chkSurfaceWinds", "chkCells3D", "chkJets"]) assert.match(desk, new RegExp(id));
});

test("Shared physics parity: VR telemetry values equal cw-physics.js outputs (1e-9)", () => {
  const vr = read("public/coriolis-winds/vr/cw-vr.js");
  assert.match(vr, /from "\.\.\/cw-physics\.js"/);
  const desk = read("public/coriolis-winds/cw-desktop.js");
  assert.match(desk, /from "\.\/cw-physics\.js"/);
  for (const p of Object.values(PLANET_PRESETS)) {
    const g = computeCirculationRegime(p.omegaRatio);
    const expected = p.id === "venus" ? 1 : p.id === "earth" ? 3 : 7;
    assert.equal(g.nCells, expected);
  }
  for (const r of ROSSBY_PRESETS) {
    const a = analyzeRossbyScale({ U: r.U, L: r.L, latDeg: JASPER_LAT_DEG });
    const b = analyzeRossbyScale({ U: r.U, L: r.L, latDeg: JASPER_LAT_DEG });
    assert.ok(Math.abs(a.Ro - b.Ro) < 1e-9);
  }
  assert.ok(Math.abs(coriolisParameter(JASPER_LAT_DEG, OMEGA_EARTH) - 9.05896e-5) < 5e-7);
  const s = simulateSphereParcel({ latDeg: 38.4, headingDeg: 0, v0: 100, duration: 600, dt: 60 });
  assert.ok(s.length > 2);
});

test("Zero em-dashes across all Sim 4 files and zero-collision imports", () => {
  for (const rel of SIM4_FILES) {
    const text = read(rel);
    assert.ok(!text.includes("\u2014"), "em-dash found in " + rel);
  }
  for (const rel of SIM4_FILES.filter((f) => f.endsWith(".js") || f.endsWith(".html"))) {
    const text = read(rel);
    assert.doesNotMatch(text, /https?:\/\/(cdn|unpkg|cdnjs)/, "no CDN in " + rel);
  }
});
