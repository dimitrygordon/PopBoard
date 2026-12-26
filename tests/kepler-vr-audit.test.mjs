import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { layoutConsoleButtons, fitPanelFont, MIN_HIT, MIN_TEXT } from "../public/kepler-laws/vr/kepler-laws-vr-panels.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");

const OWNED = [
  "study-kepler.html",
  "kepler-laws/vr/kepler-laws-vr-core.js",
  "kepler-laws/vr/kepler-laws-vr-entry.js",
  "kepler-laws/vr/kepler-laws-vr.js",
  "kepler-laws/vr/kepler-laws-vr-panels.js",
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

test("Kepler desktop HUD uses a solid cluster, pill controls, and framed camera", () => {
  const html = pub("study-kepler.html");
  assert.match(html, /id="keplerHudCluster"/);
  assert.match(html, /background:rgba\(19,27,38,0\.94\)/);
  assert.match(html, /padding:12px/);
  assert.match(html, /\.bar button\{[^}]*color:#F4EFE6/);
  assert.match(html, /\.bar button:hover\{color:#56B4E9/);
  assert.match(html, /#statusBanner \.status-reason\{[^}]*rgba\(244,239,230,0\.80\)/);
  assert.match(html, /function frameCameraToHud/);
  assert.match(html, /#lawSwitcher \.law-btn \.law-sub\{display:block/);
});

test("Kepler VR telemetry and sandbox grid meet the visual review floors", () => {
  const core = pub("kepler-laws/vr/kepler-laws-vr-core.js");
  const vr = pub("kepler-laws/vr/kepler-laws-vr.js");
  const panels = pub("kepler-laws/vr/kepler-laws-vr-panels.js");
  assert.match(core, /Selected: Planet /);
  assert.match(core, /value: state\.starMassSolar\.toFixed\(1\) \+ " M_sun"/);
  assert.doesNotMatch(core, /M_sun \| /);
  assert.match(vr, /label: "Reset", danger: true/);
  assert.match(vr, /radius = 1\.20/);
  assert.match(vr, /\(-34 \* Math\.PI\) \/ 180/);
  assert.match(vr, /\(34 \* Math\.PI\) \/ 180/);
  assert.match(vr, /xrsim \? 84 : 60/);
  assert.match(vr, /makeCanvasPanel\(THREE, 1280, 1040, 0\.78\)/);
  assert.match(vr, /makeCanvasPanel\(THREE, 1280, 1040, 0\.78\)/);
  assert.match(vr, /panelY = eyeY - 0\.15/);
  assert.match(vr, /Math\.atan2\(dx, dz\)/);
  assert.match(vr, /mesh\.rotation\.set\(0, Math\.atan2\(dx, dz\), 0\)/);
  assert.match(vr, /rig\.add\(consolePanel\.mesh, telemetryPanel\.mesh\)/);
  assert.match(panels, /MIN_HIT = 112/);
  assert.match(panels, /VALUE_CAP = 0\.48/);
  assert.match(panels, /LABEL_GAP = 24/);
  assert.match(panels, /PAL\.danger/);
  assert.doesNotMatch(panels, /fillText\([^)]+,\s*[^)]+,\s*[^)]+,\s*[^)]+\)/);
});

test("Kepler sandbox buttons share one width, one height, and one font size", () => {
  const labels = ["Law 1 Orbits", "Law 2 Areas", "Law 3 Periods", "Pause", "Sim 0.5yr/s", "Scale 1x", "Properties", "Law Tools", "Reset", "Got It"];
  const laid = layoutConsoleButtons(labels.map((label, i) => ({ id: "b" + i, label })), 1280, 1040);
  const widths = new Set(laid.map((b) => b.w));
  const heights = new Set(laid.map((b) => b.h));
  assert.equal(widths.size, 1);
  assert.equal(heights.size, 1);
  assert.ok(laid[0].h >= MIN_HIT);
  const ctx = {
    font: "",
    measureText(text) { return { width: String(text).length * 28 }; },
  };
  const fontPx = fitPanelFont(ctx, labels, laid[0].w - 36, 64);
  assert.ok(fontPx >= MIN_TEXT);
  assert.equal(new Set([fontPx]).size, 1);
});
