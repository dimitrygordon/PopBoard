import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

test("momentum VR audit: telemetry canvas fonts are at least 56 px", () => {
  const src = read("public/momentum-collisions/vr/mcv-vr.js");
  const fonts = [...src.matchAll(/ctx\.font = "[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(fonts.length >= 6);
  for (const px of fonts) assert.ok(px >= 56, "font " + px);
  assert.match(src, /canvas\.height = 960/);
  assert.match(src, /enterBtn\.hidden = true/);
  assert.match(src, /1\.20/);
  assert.match(src, /-34/);
});

test("momentum VR audit: mobile toolbar labels are 14 px and tabs stay 44 px tall", () => {
  const css = read("public/momentum-collisions/momentum-theme.css");
  assert.match(css, /\.toolbar \.tool \{ padding: 6px 2px; font-size: 14px;/);
  assert.match(css, /min-height: 44px/);
});
