import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createVRPanel } from "../public/shared/vr-kit/panel.js";
import { createMomentumVRState, getMomentumPanelButtons } from "../public/momentum-collisions/vr/mcv-vr-model.js";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(ROOT, rel), "utf8");

test("momentum VR audit: telemetry canvas fonts are at least 56 px", () => {
  const src = read("public/momentum-collisions/vr/mcv-vr.js");
  const fonts = [...src.matchAll(/ctx\.font = "[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(fonts.length >= 3);
  for (const px of fonts) assert.ok(px >= 56, "font " + px);
  assert.match(src, /canvas\.height = 960/);
  assert.match(src, /enterBtn\.hidden = true/);
  assert.match(src, /1\.20/);
  assert.match(src, /-34/);
});

test("momentum VR audit: button panel uses one font size and equal column widths", () => {
  const src = read("public/momentum-collisions/vr/mcv-vr.js");
  assert.match(src, /fontPx: 56/);
  assert.match(src, /mesh\.position\.y = eye\.y - 0\.15/);
  assert.match(src, /place\(telemetry\.mesh, -34\)/);
  assert.match(src, /place\(panel\.mesh, 34\)/);
  const panel = createVRPanel({
    title: "Momentum Lab",
    width: 1024,
    height: 1024,
    columns: 3,
    fontPx: 56,
    buttons: getMomentumPanelButtons(createMomentumVRState("elastic")),
  });
  const layout = panel.getLayout();
  assert.equal(layout.fontPx, 56);
  const widths = new Set(layout.buttons.map((b) => b.width));
  const heights = new Set(layout.buttons.map((b) => b.height));
  assert.equal(widths.size, 1);
  assert.equal(heights.size, 1);
  assert.ok([...heights][0] >= 112);
});

test("momentum VR audit: telemetry labels and values share one 56 px font", () => {
  const src = read("public/momentum-collisions/vr/mcv-vr.js");
  assert.match(src, /ctx\.fillText\(label, 40, y\)/);
  assert.match(src, /ctx\.fillText\(value, 984, y\)/);
  assert.match(src, /ctx\.font = "600 56px system-ui, sans-serif"/);
  assert.doesNotMatch(src, /fillText\("J = "/);
  assert.doesNotMatch(src, /fillText\("p1="/);
});

test("momentum VR audit: mobile toolbar labels are 14 px and tabs stay 44 px tall", () => {
  const css = read("public/momentum-collisions/momentum-theme.css");
  assert.match(css, /\.toolbar \.tool \{ padding: 6px 2px; font-size: 14px;/);
  assert.match(css, /min-height: 44px/);
});
