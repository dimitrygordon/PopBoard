import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRelativeVelocityVRState, getRelvConsoleButtons } from "../public/relative-velocity/vr/relv-model.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

test("relative-velocity VR audit: self-drawn canvas fonts are at least 56 px", () => {
  const src = read("public/relative-velocity/vr/relv-vr.js");
  const fonts = [...src.matchAll(/ctx\.font = "[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(fonts.length >= 8, "expected canvas font assignments");
  for (const px of fonts) assert.ok(px >= 56, "canvas font " + px + " below 56");
  assert.match(src, /boardPanel = createVRPanel\(\{[\s\S]*height: 768/);
  assert.match(src, /vectorCanvas.height = 512/);
});

test("relative-velocity VR audit: preview hides Enter VR and keeps Exit VR Preview", () => {
  const src = read("public/relative-velocity/vr/relv-vr.js");
  assert.match(src, /enterBtn.hidden = true/);
  assert.match(src, /Exit VR Preview/);
  assert.match(src, /new VRInput\(THREE, renderer, rig/);
});

test("relative-velocity VR audit: locked valve is labeled, not only dimmed", () => {
  const state = createRelativeVelocityVRState({});
  const valve = getRelvConsoleButtons(state).find((b) => b.id === "river:valve");
  assert.equal(valve.disabled, true);
  assert.equal(valve.label, "Valve: Locked");
});

test("relative-velocity VR audit: mobile metadata is at least 13 px", () => {
  const css = read("public/relative-velocity/rv.css");
  assert.doesNotMatch(css, /font-size: 12px/);
  assert.match(css, /\.rv-valve-tag[\s\S]*font-size: 13px/);
});
