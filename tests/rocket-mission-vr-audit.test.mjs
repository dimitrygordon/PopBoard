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

test("Rocket owned audit files have zero banned dashes", () => {
  const needles = dashNeedles();
  for (const f of [
    "study-rocket-mission.html",
    "rocket-mission/rocket-theme.css",
    "rocket-mission/lander/lander-theme.css",
    "rocket-mission/vr/rocket-vr-entry.js",
    "rocket-mission/vr/rocket-vr.js",
    "rocket-mission/vr/rocket-vr-panels.js",
  ]) {
    const text = pub(f);
    for (const n of needles) assert.equal(text.includes(n), false, f);
  }
});

test("Rocket VR Preview launcher hides while xrsim is active", () => {
  const entry = pub("rocket-mission/vr/rocket-vr-entry.js");
  assert.match(entry, /if \(xrsim\) \{[\s\S]*btn\.hidden = true/);
  assert.doesNotMatch(entry, /btn\.textContent = "VR Preview"/);
  assert.match(pub("rocket-mission/vr/rocket-vr.js"), /Exit VR Preview/);
});

test("Rocket launch pad and telemetry panel keep clearance from the nosecone", () => {
  const vr = pub("rocket-mission/vr/rocket-vr.js");
  assert.match(vr, /dioramaRoot\.position\.set\(0, eyeY - 0\.50, -1\.15\)/);
  assert.match(vr, /leftAz = \(-38 \* Math\.PI\) \/ 180/);
  assert.match(vr, /radius = 1\.45/);
  assert.match(vr, /createRocketTelemetryPanel/);
  assert.match(vr, /telemetryPanel\.mesh\.quaternion\.copy\(camera\.quaternion\)/);
  const panels = pub("rocket-mission/vr/rocket-vr-panels.js");
  assert.match(panels, /TELEMETRY_FONT = 72/);
  assert.match(panels, /MIN_TEXT = 56/);
  assert.match(panels, /VALUE_CAP = 0\.48/);
  assert.doesNotMatch(vr, /telemetryPanel\.mesh\.position\.set\(0, 1\.54, -1\.82\)/);
});

test("Rocket VRInput still receives the moving rig", () => {
  assert.match(pub("rocket-mission/vr/rocket-vr.js"), /new VRInput\(THREE, renderer, rig,/);
});

test("Rocket 2D Reset label remains available", () => {
  assert.match(pub("rocket-mission/rocket-ui.js"), /\["reset", "Reset"\]/);
});
