import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRelativeVelocityVRState, getRelvConsoleButtons, RELV_CONSOLE_WIDTH } from "../public/relative-velocity/vr/relv-model.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

test("relative-velocity VR audit: self-drawn canvas fonts are at least 56 px", () => {
  const src = read("public/relative-velocity/vr/relv-vr.js");
  const fonts = [...src.matchAll(/ctx\.font = "[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(fonts.length >= 8, "expected canvas font assignments");
  for (const px of fonts) assert.ok(px >= 56, "canvas font " + px + " below 56");
  assert.match(src, /RELV_BOARD_HEIGHT/);
  assert.match(src, /vectorCanvas.height = 640/);
});

test("relative-velocity VR audit: button panels use one font size and equal column widths", () => {
  const src = read("public/relative-velocity/vr/relv-vr.js");
  const fonts = [...src.matchAll(/ctx\.font = "[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.equal(fonts.every((px) => px >= 56), true);
  assert.ok(fonts.length > 0);
  assert.match(src, /installEffectiveTextProbe/);
  assert.match(read("public/relative-velocity/vr/effective-text.js"), /1204\.7/);
  assert.doesNotMatch(src, /fitPanelFont/);
  assert.match(src, /mesh\.position\.y = eye\.y \+ 0\.22/);
  assert.match(src, /place\(boardPanel\.mesh, -18\)/);
  assert.match(src, /place\(consolePanel\.mesh, 18\)/);
  assert.match(src, /w: boardBtnW/);
  assert.equal((src.match(/w: boardBtnW/g) || []).length, 3);
  assert.match(src, /BOARD_PAD = 16/);
  assert.match(src, /boardBtnH = 136/);

  const state = createRelativeVelocityVRState({});
  for (const scene of ["river", "truck", "walkway", "kart"]) {
    state.scene = scene;
    const buttons = getRelvConsoleButtons(state);
    const grid = buttons.filter((b) => b.id !== "exit");
    const widths = new Set(grid.map((b) => b.w));
    const heights = new Set(buttons.map((b) => b.h));
    assert.equal(widths.size, 1, scene + " widths");
    assert.equal(heights.size, 1, scene + " heights");
    assert.ok([...widths][0] >= 112);
    assert.ok([...heights][0] >= 112);
    for (const b of buttons) {
      assert.ok(b.x + b.w <= RELV_CONSOLE_WIDTH - 16, b.id + " fits canvas");
    }
    assert.equal(grid.length % 2, 0, scene + " grid has no holes");
    assert.equal(buttons.some((b) => b.id === "exit" && b.label === "Exit VR"), true);
  }
});

test("relative-velocity VR audit: telemetry labels and values share one 56 px font", () => {
  const src = read("public/relative-velocity/vr/relv-vr.js");
  assert.match(src, /ctx\.fillText\(row\[0\], 36, y\)/);
  assert.match(src, /ctx\.fillText\(row\[1\], W - 48, y\)/);
  assert.match(src, /ctx\.font = "600 112px " \+ FONT_STACK/);
  assert.doesNotMatch(src, /row font|shrink/i);
});

test("relative-velocity VR audit: preview hides Enter VR and keeps Exit VR Preview", () => {
  const src = read("public/relative-velocity/vr/relv-vr.js");
  assert.match(src, /enterBtn.hidden = true/);
  assert.match(src, /Exit VR Preview/);
  assert.match(src, /new VRInput\(THREE, renderer, rig/);
  assert.match(src, /onSelectStart: \(_index, ray\)/);
  assert.match(src, /onThumbstick: \(index, axes\)/);
  assert.doesNotMatch(src, /ev\.controller/);
  assert.doesNotMatch(src, /ev\.handedness/);
});

test("relative-velocity VR audit: locked valve is labeled, not only dimmed", () => {
  const state = createRelativeVelocityVRState({});
  const valve = getRelvConsoleButtons(state).find((b) => b.id === "river:valve");
  assert.equal(valve.disabled, true);
  assert.equal(valve.label, "Locked");
});

test("relative-velocity VR audit: mobile metadata is at least 14 px", () => {
  const css = read("public/relative-velocity/rv.css");
  assert.doesNotMatch(css, /font-size: 12px/);
  assert.doesNotMatch(css, /font-size: 13px/);
  assert.match(css, /\.rv-valve-tag[\s\S]*font-size: 14px/);
  assert.match(css, /\.rv-eq sub, \.rv sub \{ font-size: 14px; \}/);
  assert.doesNotMatch(css, /text-overflow:\s*ellipsis/);
  assert.match(css, /\.rv-svg-small \{[^}]*68px/);
  assert.match(css, /\.rv-svg-text \{[^}]*68px/);
});
