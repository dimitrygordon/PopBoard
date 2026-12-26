import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as L from "../public/gas-thermo/vr/gt-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const DASH = new RegExp("[\\u2013\\u2014]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");

test("owned gas-thermo files have zero banned dashes", () => {
  const files = [
    "study-gas-thermo.html",
    "gas-thermo/gas-physics.js",
    "gas-thermo/gas-render.js",
    "gas-thermo/gas-theme.css",
    "gas-thermo/gas-ui.js",
    ...readdirSync(join(root, "public", "gas-thermo", "vr")).map((n) => "gas-thermo/vr/" + n)
  ];
  for (const f of files) assert.doesNotMatch(pub(f), DASH, f);
});

test("VR captions meet the 56 px floor", () => {
  assert.ok(L.CAPTION_FONT_PX >= 56);
  assert.equal(L.boardLayout().captionFontPx, 56);
  assert.match(pub("gas-thermo/vr/gt-vr-panels.js"), /600 56px/);
  assert.doesNotMatch(pub("gas-thermo/vr/gt-vr-panels.js"), /44px/);
});

test("panels move outward and the chamber is scaled back", () => {
  const scene = pub("gas-thermo/vr/gt-vr-scene.js");
  assert.match(scene, /radius = 1\.18/);
  assert.match(scene, /32 \* Math\.PI \/ 180/);
  assert.match(scene, /scale\.setScalar\(0\.54\)/);
  assert.match(scene, /lookAt/);
});

test("VRInput parent is left unchanged for the shared kit fix", () => {
  assert.match(pub("gas-thermo/vr/gt-vr.js"), /new VRInput\(THREE, renderer, S\.scene/);
});

test("mobile toolbar type is 14 px", () => {
  assert.match(pub("gas-thermo/gas-theme.css"), /font-size: 14px; min-width: 0/);
});
