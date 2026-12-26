import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../public/exoplanets/vr/exo-vr-panel-layout.js";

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
  "study-exoplanets.html",
  "exoplanets-render.js",
  "exoplanets-ui.js",
  "exoplanets-theme.css",
  "exoplanets/vr/exo-vr.js",
  "exoplanets/vr/exo-vr-panels.js",
  "exoplanets/vr/exo-vr-panel-layout.js",
];

test("Exoplanet owned audit files have zero banned dashes", () => {
  const needles = dashNeedles();
  for (const f of OWNED) {
    const text = pub(f);
    for (const n of needles) assert.equal(text.includes(n), false, f);
  }
});

test("Exoplanet VRInput is parented to the moving rig", () => {
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /new VRInput\(THREE, renderer, rig,/);
  assert.doesNotMatch(vr, /new VRInput\(THREE, renderer, scene,/);
});

test("Exoplanet VR captions meet the 56 px floor and layouts do not overlap", () => {
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: true, playing: true, showHZ: true });
  const myst = L.layoutConsole({ mode: "mystery", equationsOpen: true, playing: false });
  assert.equal(sand.captionPx, 56);
  assert.equal(L.layoutBoard().captionPx, 56);
  assert.ok(L.layoutMeetsFloors(sand));
  assert.ok(L.layoutMeetsFloors(myst));
  const panels = pub("exoplanets/vr/exo-vr-panels.js");
  assert.doesNotMatch(panels, /"44px system-ui/);
  assert.match(panels, /56px system-ui/);
});

test("Exoplanet console keeps Equations, Earth-Sun, and View labels fully named", () => {
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: false });
  const labels = Object.fromEntries(sand.buttons.map((b) => [b.id, b]));
  assert.equal(labels["eq-toggle"].label, "Equations");
  assert.ok(labels["eq-toggle"].w >= 280);
  assert.equal(labels["preset-earth-sun"].label, "Earth-Sun");
  assert.ok(labels["view-1"].w >= 180);
  assert.ok(labels["view-2"].x - (labels["view-1"].x + labels["view-1"].w) >= 16);
  assert.ok(labels["preset-earth-sun"].x - (labels["preset-warm-neptune"].x + labels["preset-warm-neptune"].w) >= 16);
});

test("Exoplanet hides Enter VR during xrsim and exposes Reset", () => {
  const html = pub("study-exoplanets.html");
  assert.match(html, /btn\.hidden = sim/);
  assert.match(html, /id="resetBtn"/);
  assert.match(pub("exoplanets/vr/exo-vr.js"), /Exit VR Preview/);
  assert.match(pub("exoplanets/vr/exo-vr-panel-layout.js"), /"Reset"/);
});

test("Exoplanet board keeps header rows, plot caption, and footer on separate lines", () => {
  const panels = pub("exoplanets/vr/exo-vr-panels.js");
  assert.match(panels, /Stretched Y: flux vs phase", 28, 412/);
  assert.match(panels, /drawLc\(ctx, samples, 28, 444/);
  assert.match(panels, /Table sizes enlarged\.", 28, 848/);
  assert.match(panels, /Light curve and RV use SI physics/);
  assert.equal(L.BOARD_H, 960);
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: true, playing: true, showHZ: true });
  const next = sand.buttons.find((b) => b.id === "next-star");
  assert.ok(next.x + next.w <= sand.width - 32);
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /board\.mesh\.position\.set\(0\.78, y \+ 0\.28, -0\.50\)/);
  assert.match(vr, /clipSceneLines\(bits\)/);
  assert.match(vr, /INC_ARC_RADIUS = 0\.20/);
  assert.match(vr, /board\.mesh\.quaternion\.copy\(camera\.quaternion\)/);
});
