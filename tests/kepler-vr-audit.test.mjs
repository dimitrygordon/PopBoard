import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");

const OWNED = [
  "study-kepler.html",
  "kepler-laws/vr/kepler-laws-vr-core.js",
  "kepler-laws/vr/kepler-laws-vr-entry.js",
  "kepler-laws/vr/kepler-laws-vr.js",
];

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

test("Kepler owned files have zero em dashes, en dashes, and dash entities", () => {
  const needles = dashNeedles();
  for (const f of OWNED) {
    const text = pub(f);
    for (const n of needles) assert.equal(text.includes(n), false, f + " contains a banned dash");
  }
  const self = readFileSync(fileURLToPath(import.meta.url), "utf8");
  for (const n of needles) assert.equal(self.includes(n), false, "test file contains a banned dash");
});

test("Kepler empty HUD placeholders use -- instead of dash glyphs", () => {
  const html = pub("study-kepler.html");
  assert.match(html, /id="statusType">--</);
  assert.match(html, /id="hudDistance">--</);
  assert.match(html, /hudDistanceEl\.textContent = "--"/);
  assert.match(html, /slope !== null \? slope\.toFixed\(3\) : "--"/);
});

test("Kepler VR Preview launcher hides while ?xrsim=1 is active", () => {
  const entry = pub("kepler-laws/vr/kepler-laws-vr-entry.js");
  assert.match(entry, /if \(xrsim\) \{[\s\S]*btn\.hidden = true/);
  assert.doesNotMatch(entry, /btn\.textContent = "VR Preview"/);
  const vr = pub("kepler-laws/vr/kepler-laws-vr.js");
  assert.match(vr, /Exit VR Preview/);
  assert.match(vr, /klVrExitBtn/);
});

test("Kepler VRInput still receives the moving rig", () => {
  const vr = pub("kepler-laws/vr/kepler-laws-vr.js");
  assert.match(vr, /new VRInput\(THREE, renderer, rig,/);
});

test("Kepler mobile chrome keeps 13 px metadata and 44 px touch floors", () => {
  const html = pub("study-kepler.html");
  assert.match(html, /\.hud-tile \.hud-label\{[^}]*font-size:13px/);
  assert.match(html, /\.hud-tile \.hud-unit\{font-size:13px/);
  assert.match(html, /#lawSwitcher \.law-btn\{[^}]*min-height:44px/);
  assert.match(html, /width:44px;height:44px/);
  const entry = pub("kepler-laws/vr/kepler-laws-vr-entry.js");
  assert.match(entry, /min-height:44px/);
});
