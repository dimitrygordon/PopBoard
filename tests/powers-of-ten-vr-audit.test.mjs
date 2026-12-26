import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("owned Powers of Ten VR canvas fonts are at least 56 px", () => {
  const src = read("public/powers-of-ten/vr/p10v-vr.js");
  const fonts = [...src.matchAll(/font(?:\s*=|:)\s*"[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  const small = fonts.filter((n) => n < 56 && n !== 14);
  assert.deepEqual(small, []);
  assert.ok(fonts.length >= 10);
  assert.match(src, /700 56px/);
  assert.match(src, /captionCanvas\.height = 256/);
  assert.match(src, /height: 1344/);
  assert.match(src, /height: 896/);
});

test("board self-check buttons share one equal grid and keep Getting There whole", async () => {
  const { getP10BoardButtons } = await import("../public/powers-of-ten/vr/p10v-model.js");
  const buttons = getP10BoardButtons();
  assert.equal(buttons.length, 4);
  assert.equal(new Set(buttons.map((b) => b.w)).size, 1);
  assert.equal(new Set(buttons.map((b) => b.h)).size, 1);
  const getting = buttons.find((b) => b.label === "Getting There");
  assert.ok(getting.w >= 400);
  const src = read("public/powers-of-ten/vr/p10v-vr.js");
  assert.match(src, /eyeY - 0\.15/);
  assert.match(src, /railMarker\.position\.z = -0\.54/);
  assert.match(src, /captionMesh\.position\.set\(0, 0\.04, -0\.62\)/);
  assert.doesNotMatch(src, /platformTop \+ 0\.06 \+ half/);
});

test("Reset is labeled on the page and on the VR board", () => {
  assert.match(read("public/study-powers-of-ten.html"), /id="p10ResetBtn"/);
  assert.match(read("public/powers-of-ten/p10-ui.js"), /p10ResetBtn/);
  assert.match(read("public/powers-of-ten/vr/p10v-vr.js"), /reset:power/);
});

test("mobile type and help targets meet the audit floors", () => {
  const css = read("public/powers-of-ten/powers-of-ten-theme.css");
  assert.match(css, /\.readout \.scale-note \{ font-size: 14px/);
  assert.match(css, /\.stamps-line \{ font-size: 14px/);
  assert.match(css, /\.fun-help/);
});

test("dash hygiene: no em dash, en dash, or dash entities in owned Powers of Ten files", () => {
  const files = [
    "public/study-powers-of-ten.html",
    "public/powers-of-ten/p10-logic.js",
    "public/powers-of-ten/p10-render.js",
    "public/powers-of-ten/p10-ui.js",
    "public/powers-of-ten/powers-of-ten-theme.css",
    "public/powers-of-ten/vr/p10v-model.js",
    "public/powers-of-ten/vr/p10v-vr.js",
  ];
  const dashChars = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];
  const dashEnts = ["&" + "mdash;", "&" + "ndash;", "&#" + "8212;", "&#" + "8211;", "&#x" + "2014;", "&#x" + "2013;"];
  const hit = (src) => dashChars.some((c) => src.includes(c)) || dashEnts.some((e) => src.toLowerCase().includes(e));
  for (const f of files) assert.equal(hit(read(f)), false, f);
});
