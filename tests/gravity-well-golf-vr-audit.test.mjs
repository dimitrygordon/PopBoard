import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");

function dashNeedles() {
  const amp = "&";
  return [
    String.fromCharCode(0x2014),
    String.fromCharCode(0x2013),
    amp + "mdash;",
    amp + "ndash;",
    amp + "#8212;",
    amp + "#8211;",
    amp + "#x2014;",
    amp + "#x2013;",
  ];
}

test("Gravity Well Golf owned audit files have zero banned dashes", () => {
  const needles = dashNeedles();
  for (const f of [
    "study-gravity-well-golf.html",
    "gravity-well-golf/gravity-well-golf-theme.css",
    "gravity-well-golf/gwg-ui.js",
    "gravity-well-golf/vr/gwg-vr.js",
    "gravity-well-golf/vr/gwg-vr-panels.js",
  ]) {
    const text = pub(f);
    for (const n of needles) assert.equal(text.includes(n), false, f);
  }
});

test("Gravity Well Golf hides Enter VR while preview is active", () => {
  const vr = pub("gravity-well-golf/vr/gwg-vr.js");
  assert.match(vr, /if \(enterBtn\) enterBtn\.hidden = true/);
  assert.match(vr, /Exit VR Preview/);
});

test("Gravity Well Golf preview chrome uses 14 px type and 44 px exit height", () => {
  const vr = pub("gravity-well-golf/vr/gwg-vr.js");
  assert.match(vr, /font: "600 14px\/1\.3 system-ui, sans-serif"/);
  assert.match(vr, /font: "700 14px\/1\.2 system-ui, sans-serif"/);
  assert.match(vr, /minHeight: "44px"/);
});

test("Gravity Well Golf caveat prompt is plain language and Reset is labeled", () => {
  assert.match(pub("gravity-well-golf/vr/gwg-vr.js"), /Read the note, tap Got It/);
  assert.match(pub("gravity-well-golf/gwg-ui.js"), /Reset ball/);
  assert.match(pub("gravity-well-golf/vr/gwg-vr.js"), /label: "Restart"/);
});

test("Gravity Well Golf VRInput still receives the moving rig", () => {
  assert.match(pub("gravity-well-golf/vr/gwg-vr.js"), /new VRInput\(THREE, renderer, rig,/);
});

test("Gravity Well Golf info panel faces the eye and fits its content", () => {
  const vr = pub("gravity-well-golf/vr/gwg-vr.js");
  const panels = pub("gravity-well-golf/vr/gwg-vr-panels.js");
  assert.match(vr, /width: 1600/);
  assert.match(vr, /height: 800/);
  assert.match(vr, /infoPanel\.mesh\.quaternion\.copy\(camera\.quaternion\)/);
  assert.match(panels, /MIN_TEXT = 56/);
  assert.match(panels, /VALUE_CAP = 0\.48/);
  assert.match(panels, /wrapValueLines/);
});
