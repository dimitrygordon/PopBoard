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

const OWNED = [
  "study-orbits.html",
  "orbits-theme.css",
  "orbits/solar/solar-theme.css",
  "orbits/vr/orbits-vr-entry.js",
  "orbits/vr/orbits-vr.js",
];

test("Orbits owned audit files have zero banned dashes", () => {
  const needles = dashNeedles();
  for (const f of OWNED) {
    const text = pub(f);
    for (const n of needles) assert.equal(text.includes(n), false, f);
  }
});

test("Orbits VR Preview launcher hides while xrsim is active", () => {
  const entry = pub("orbits/vr/orbits-vr-entry.js");
  assert.match(entry, /if \(xrsim\) \{[\s\S]*btn\.hidden = true/);
  assert.doesNotMatch(entry, /btn\.textContent = "VR Preview"/);
  assert.match(pub("orbits/vr/orbits-vr.js"), /Exit VR Preview/);
});

test("Orbits desktop Reset control has a visible Reset label", () => {
  const html = pub("study-orbits.html");
  assert.match(html, /id="resetBtn"/);
  assert.match(html, /class="reset-label">Reset</);
});

test("Orbits VRInput still receives the moving rig", () => {
  assert.match(pub("orbits/vr/orbits-vr.js"), /new VRInput\(THREE, renderer, rig,/);
});

test("Orbits telemetry panel is closer and uses 56 px kit text", () => {
  const vr = pub("orbits/vr/orbits-vr.js");
  assert.match(vr, /worldWidth: 1\.56/);
  assert.match(vr, /telemetryPanel\.mesh\.position\.set\(0, 1\.50, -1\.52\)/);
  assert.match(vr, /fontPx: 56/);
});

test("Orbits mobile metadata stays at or above 13 px", () => {
  const css = pub("orbits-theme.css");
  assert.match(css, /font: 700 13px var\(--orb-mono\)/);
  assert.match(css, /font: 500 13px\/1\.5 var\(--orb-mono\)/);
  const solar = pub("orbits/solar/solar-theme.css");
  assert.match(solar, /\.ss-cap, \.ss-scale \{ font-size: 0\.8125rem; \}/);
});
