import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createVRPanel } from "../public/shared/vr-kit/panel.js";
import { createProjectileVRState, getProjectileTelemetry } from "../public/projectile/vr/projectile-vr-core.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

const OWNED = [
  "public/study-projectile.html",
  "public/projectile/projectile-fun.js",
  "public/projectile/projectile-physics.js",
  "public/projectile/projectile-render.js",
  "public/projectile/projectile-theme.css",
  "public/projectile/projectile-ui.js",
  "public/projectile/vr/projectile-vr-core.js",
  "public/projectile/vr/projectile-vr-entry.js",
  "public/projectile/vr/projectile-vr.js",
];

test("projectile VR audit: owned files have zero em/en dashes and dash entities", () => {
  const dashRe = new RegExp("[\\u2014\\u2013]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");
  for (const rel of OWNED) {
    assert.equal(dashRe.test(read(rel)), false, rel);
  }
});

test("projectile VR audit: xrsim hides the launch button and preview has Exit VR Preview", () => {
  const entry = read("public/projectile/vr/projectile-vr-entry.js");
  const vr = read("public/projectile/vr/projectile-vr.js");
  assert.match(entry, /hideLaunchButton\(\)/);
  assert.match(entry, /if \(xrsim\) \{[\s\S]*hideLaunchButton\(\)/);
  assert.match(vr, /Exit VR Preview/);
  assert.match(vr, /pmVrExitBtn/);
  assert.match(vr, /new VRInput\(THREE, renderer, rig/);
});

test("projectile VR audit: Challenges chip and mobile toolbar meet 44 px / 14 px floors", () => {
  const css = read("public/projectile/projectile-theme.css");
  assert.match(css, /#funChip\.fun-chip \{ min-height: 44px;/);
  assert.match(css, /\.toolbar \.tool \{ padding: 6px 2px; font-size: 14px;/);
  assert.match(css, /input\[type="range"\] \{ min-height: 44px; \}/);
  assert.match(css, /\.formula sub, \.readout sub, \.caption sub \{ font-size: 13px; \}/);
  const entry = read("public/projectile/vr/projectile-vr-entry.js");
  assert.match(entry, /font:600 14px/);
  assert.match(entry, /min-height:44px/);
});

test("projectile VR audit: button panel uses one font size and equal column widths", () => {
  const src = read("public/projectile/vr/projectile-vr.js");
  assert.match(src, /fontPx: 56/);
  assert.match(src, /mesh\.position\.y = eye\.y - 0\.15/);
  assert.match(src, /mesh\.lookAt\(eye\.x, mesh\.position\.y, eye\.z\)/);
  assert.match(src, /titleFontPx: 56/);
  assert.match(src, /place\(telemetryPanel\.mesh, -25\)/);
  assert.match(src, /place\(consolePanel\.mesh, 34\)/);
  const state = createProjectileVRState();
  const panel = createVRPanel({
    title: "Projectile Motion",
    width: 1024,
    height: 912,
    fontPx: 56,
    titleFontPx: 56,
    buttonHeight: 112,
    columns: 2,
    buttons: [
      { id: "fire", label: "Fire Shot" },
      { id: "mode_next", label: "Components" },
      { id: "angle_down", label: "Angle -5" },
      { id: "angle_up", label: "Angle +5" },
      { id: "site_cycle", label: "Site: " + state.site },
      { id: "height_cycle", label: "h: " + state.h + " m" },
      { id: "world_next", label: "World: " + state.worldId },
      { id: "ball_next", label: "Cannonball" },
      { id: "toggle_drag", label: "Drag OFF" },
      { id: "self_check", label: "Getting There" },
    ],
  });
  const layout = panel.getLayout();
  assert.equal(layout.fontPx, 56);
  const widths = new Set(layout.buttons.map((b) => b.width));
  const heights = new Set(layout.buttons.map((b) => b.height));
  assert.equal(widths.size, 1);
  assert.equal(heights.size, 1);
  assert.ok([...heights][0] >= 112);
  assert.match(src, /label: state\.mode\.charAt\(0\)\.toUpperCase\(\)/);
  assert.match(src, /label: state\.ballId\.charAt\(0\)\.toUpperCase\(\)/);
});

test("projectile VR audit: telemetry labels and values share one 56 px font", () => {
  const src = read("public/projectile/vr/projectile-vr.js");
  const panel = createVRPanel({
    title: "Projectile Telemetry",
    width: 1600,
    height: 760,
    fontPx: 56,
    titleFontPx: 56,
    columns: 1,
    readouts: getProjectileTelemetry(createProjectileVRState()).readouts,
  });
  const layout = panel.getLayout();
  assert.equal(layout.fontPx, 56);
  assert.ok(layout.readouts.length >= 4);
  for (const row of layout.readouts) {
    assert.ok(row.label.length > 0);
    assert.ok(String(row.value).length > 0);
  }
  assert.match(src, /fontPx: 56/);
  assert.doesNotMatch(src, /fontPx:\s*(?:[0-4]?\d|5[0-5])\b/);
});

test("projectile VR audit: canvas labels stay at or above 13 px", () => {
  const src = read("public/projectile/projectile-render.js");
  assert.match(src, /size = 14/);
  assert.doesNotMatch(src, /T\.ink, 12\)/);
});
