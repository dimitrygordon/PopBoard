import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  bodyCountLabel,
  speedStateLabel,
  createOrbitsVRState,
  getOrbitsTelemetry,
} from "../public/orbits/vr/orbits-vr-core.js";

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
  "orbits/vr/orbits-vr-core.js",
  "orbits/vr/orbits-vr-panels.js",
  "orbits-ui.js",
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
  const panels = pub("orbits/vr/orbits-vr-panels.js");
  assert.match(vr, /radius = 1\.20/);
  assert.match(vr, /\(-34 \* Math\.PI\) \/ 180/);
  assert.match(vr, /\(34 \* Math\.PI\) \/ 180/);
  assert.match(vr, /panelY = eyeY - 0\.15/);
  assert.match(vr, /makeCanvasPanel\(THREE, 1280, 1040, 0\.78\)/);
  assert.match(vr, /makeCanvasPanel\(THREE, 1280, 1200, 0\.68\)/);
  assert.match(vr, /mesh\.rotation\.set\(0, Math\.atan2\(dx, dz\), 0\)/);
  assert.match(vr, /rig\.add\(consolePanel\.mesh, telemetryPanel\.mesh\)/);
  assert.match(panels, /MIN_TEXT = 56/);
  assert.match(panels, /MIN_HIT = 112/);
  assert.match(panels, /const fontPx = 72/);
  assert.doesNotMatch(panels, /fillText\([^)]+,\s*[^)]+,\s*[^)]+,\s*[^)]+\)/);
});

test("Orbits mobile metadata stays at or above 13 px", () => {
  const css = pub("orbits-theme.css");
  assert.match(css, /font: 700 13px var\(--orb-mono\)/);
  assert.match(css, /font: 500 14px\/1\.5 var\(--orb-mono\)/);
  assert.match(css, /\.readout \{ font-size: 13px; \}/);
  const solar = pub("orbits/solar/solar-theme.css");
  assert.match(solar, /\.ss-cap, \.ss-scale \{ font-size: 0\.8125rem; \}/);
});

test("Orbits body count uses body for one and bodies otherwise", () => {
  assert.equal(bodyCountLabel(1), "1 body");
  assert.equal(bodyCountLabel(0), "0 bodies");
  assert.equal(bodyCountLabel(3), "3 bodies");
  const ui = pub("orbits-ui.js");
  assert.match(ui, /n === 1 \? " body" : " bodies"/);
  const state = createOrbitsVRState("");
  const tel = getOrbitsTelemetry(state);
  const time = tel.readouts.find((row) => row.id === "time");
  assert.match(time.value, /3 bodies/);
  assert.doesNotMatch(time.value, /1 bodies/);
});

test("Orbits star speed is n/a and Escaping only above escape velocity", () => {
  const state = createOrbitsVRState("?mode=sun-earth");
  const star = state.sys.bodies.find((b) => b.kind === "star");
  const planet = state.sys.bodies.find((b) => b.kind !== "star");
  assert.equal(speedStateLabel(star, state.sys), "n/a");
  assert.match(speedStateLabel(planet, state.sys), /Bound/);
  assert.equal(getOrbitsTelemetry(state).title, "Telemetry");
  planet.vx = 40;
  planet.vy = 40;
  assert.match(speedStateLabel(planet, state.sys), /Escaping/);
  state.selectedBodyId = star.id;
  const tel = getOrbitsTelemetry(state);
  assert.equal(tel.readouts.find((row) => row.id === "vel").value, "n/a");
  assert.equal(tel.readouts.find((row) => row.id === "res").value.includes("Body sizes"), false);
  assert.equal(tel.disclaimer, "Body sizes enlarged for visibility.");
});
