import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createVRPanel } from "../public/shared/vr-kit/panel.js";
import { createMachinesVRState, getMachinesPanelButtons } from "../public/machines/vr/mv-vr-model.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

const OWNED = [
  "public/study-machines.html",
  "public/machines-labs.js",
  "public/machines-physics.js",
  "public/machines-theme.css",
  "public/machines-ui.js",
  "public/machines/vr/mv-vr-model.js",
  "public/machines/vr/mv-vr.js",
];

test("machines VR audit: owned files have zero em/en dashes and dash entities", () => {
  const dashRe = new RegExp("[\\u2014\\u2013]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");
  for (const rel of OWNED) assert.equal(dashRe.test(read(rel)), false, rel);
});

test("machines VR audit: telemetry footer is at least 56 px and preview hides Enter VR", () => {
  const src = read("public/machines/vr/mv-vr.js");
  const fonts = [...src.matchAll(/ctx\.font = "[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  for (const px of fonts) assert.ok(px >= 56, "font " + px);
  assert.match(src, /enterBtn\.hidden = true/);
  assert.match(src, /onSelectStart: \(_index, ray\)/);
  assert.match(src, /onThumbstick: \(index, axes\)/);
  assert.doesNotMatch(src, /ev\.controller/);
  assert.doesNotMatch(src, /onSelect:/);
  assert.doesNotMatch(src, /updateSnapTurn/);
  assert.match(src, /1\.88/);
});

test("machines VR audit: button panel uses one font size and equal column widths", () => {
  const src = read("public/machines/vr/mv-vr.js");
  assert.match(src, /fontPx: 56/);
  assert.doesNotMatch(src, /fontPx:\s*(?:[0-4]?\d|5[0-5])\b/);
  assert.match(src, /columns: 3/);
  assert.match(src, /createHudPanel/);
  assert.match(src, /mesh\.lookAt\(eye\.x, mesh\.position\.y, eye\.z\)/);
  const buttons = getMachinesPanelButtons(createMachinesVRState());
  assert.equal(buttons.length % 3, 0);
  assert.match(src, /mesh\.position\.y = eye\.y \+ 0\.18/);
  assert.match(src, /place\(telemetry\.mesh, -20\)/);
  assert.match(src, /place\(panel\.mesh, 20\)/);
  assert.match(src, /installEffectiveTextProbe/);
  assert.match(read("public/machines/vr/effective-text.js"), /1204\.7/);
});

test("machines VR audit: telemetry labels and values share one 56 px font", () => {
  const src = read("public/machines/vr/mv-vr.js");
  assert.match(src, /\["IMA", res\.ima\.toFixed\(2\)/);
  assert.match(src, /ctx\.fillText\(row\[0\], 40, y\)/);
  assert.match(src, /ctx\.fillText\(row\[1\], 984, y\)/);
  const fonts = [...src.matchAll(/ctx\.font = "[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  for (const px of fonts) assert.ok(px >= 56, "font " + px);
});

test("machines VR audit: mobile tabs wrap and sliders are 44 px tall", () => {
  const css = read("public/machines-theme.css");
  assert.match(css, /\.tabs \{ flex-wrap: wrap;/);
  assert.match(css, /input\[type="range"\] \{[\s\S]*height: 44px;/);
  assert.doesNotMatch(read("public/machines-ui.js"), /1[0-3]px/);
  assert.doesNotMatch(read("public/machines-labs.js"), /1[0-3]px/);
  assert.doesNotMatch(read("public/machines-ui.js"), /compact \? 10/);
});
