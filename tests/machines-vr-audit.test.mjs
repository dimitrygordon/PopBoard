import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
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
  assert.match(src, /1\.20/);
});

test("machines VR audit: mobile tabs wrap and sliders are 44 px tall", () => {
  const css = read("public/machines-theme.css");
  assert.match(css, /\.tabs \{ flex-wrap: wrap;/);
  assert.match(css, /input\[type="range"\] \{[\s\S]*height: 44px;/);
});
