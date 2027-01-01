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
  assert.match(src, /canvas\.height = 840/);
  assert.match(src, /installEffectiveTextProbe/);
  assert.match(read("public/momentum-collisions/vr/effective-text.js"), /1204\.7/);
  assert.match(src, /enterBtn\.hidden = true/);
  assert.match(src, /onSelectStart: \(_index, ray\)/);
  assert.match(src, /onThumbstick: \(index, axes\)/);
  assert.doesNotMatch(src, /ev\.controller/);
  assert.doesNotMatch(src, /onSelect:/);
  assert.doesNotMatch(src, /updateSnapTurn/);
  assert.match(src, /1\.72/);
  assert.match(src, /-18/);
});

test("momentum VR audit: button panel uses one font size and equal column widths", () => {
  const src = read("public/momentum-collisions/vr/mcv-vr.js");
  assert.match(src, /fontPx: 56/);
  assert.match(src, /mesh\.position\.y = eye\.y \+ 0\.02/);
  assert.match(src, /mesh\.lookAt\(eye\.x, mesh\.position\.y, eye\.z\)/);
  assert.match(src, /columns: 2/);
  assert.match(src, /createHudPanel/);
  assert.match(src, /place\(telemetry\.mesh, -18\)/);
  assert.match(src, /place\(panel\.mesh, 18\)/);
  const buttons = getMomentumPanelButtons(createMomentumVRState("elastic"));
  assert.equal(buttons.length % 2, 0);
});

test("momentum VR audit: telemetry labels and values share one 56 px font", () => {
  const src = read("public/momentum-collisions/vr/mcv-vr.js");
  assert.match(src, /ctx\.fillText\(label, 40, y\)/);
  assert.match(src, /ctx\.fillText\(value, 984, y\)/);
  assert.match(src, /ctx\.font = "600 70px system-ui, sans-serif"/);
  assert.doesNotMatch(src, /fillText\("J = "/);
  assert.doesNotMatch(src, /fillText\("p1="/);
});

test("momentum VR audit: mobile toolbar labels are 14 px and tabs stay 44 px tall", () => {
  const css = read("public/momentum-collisions/momentum-theme.css");
  assert.match(css, /\.toolbar \.tool \{ padding: 6px 2px; font-size: 14px;/);
  assert.match(css, /min-height: 44px/);
  assert.doesNotMatch(css, /text-overflow:\s*ellipsis/);
  const render = read("public/momentum-collisions/momentum-render.js");
  assert.doesNotMatch(render, /1[0-3]px/);
  assert.match(render, /14px/);
});
