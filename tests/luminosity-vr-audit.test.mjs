import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as M from "../public/luminosity/vr/lum-vr-model.js";
import * as L from "../public/luminosity/vr/lum-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const DASH = new RegExp("[\\u2014\\u2013]|&m" + "dash;|&n" + "dash;|&" + "#8212;|&" + "#8211;|&" + "#x2014;|&" + "#x2013;", "i");

test("CC-2 call site stays unchanged; kit PR owns rig attach", () => {
  const vr = pub("luminosity/vr/lum-vr.js");
  assert.match(vr, /const rig = new THREE\.Group\(\)/);
  assert.match(vr, /new VRInput\(THREE, renderer, scene,/);
});

test("desktop and VR keep classroom M_V = 4.83 and explain bolometric 4.74", () => {
  assert.equal(M.M_SUN, 4.83);
  assert.equal(M.M_BOL_SUN, 4.74);
  assert.match(M.BOLOMETRIC_CAPTION, /4\.83/);
  assert.match(M.BOLOMETRIC_CAPTION, /4\.74/);
  assert.match(M.BOLOMETRIC_CAPTION, /visible V-band/);
  const html = pub("study-luminosity.html");
  assert.match(html, /M_V = 4\.83/);
  assert.match(html, /M_bol,Sun = 4\.74/);
  assert.match(html, /visible-light magnitude/);
  const panels = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(panels, /M_V = 4\.83/);
  assert.doesNotMatch(panels, /44px/);
});

test("VR captions and layout floors stay at 56 px with padded buttons", () => {
  const closed = L.layoutConsole({ equationsOpen: false, consolePage: "main" });
  const stars = L.layoutConsole({ equationsOpen: true, consolePage: "stars" });
  assert.equal(closed.captionPx, 56);
  assert.equal(L.layoutBoard().captionPx, 56);
  assert.ok(L.layoutMeetsFloors(closed));
  assert.ok(L.layoutMeetsFloors(stars));
  for (const b of closed.buttons) {
    assert.ok(b.label.length * 28 + 24 <= b.w + 40, b.id + " " + b.label);
  }
});

test("2LEO grid, telemetry rows, reset outline, and arc placement", () => {
  const closed = L.layoutConsole({ consolePage: "main" });
  const widths = new Set(closed.buttons.map((b) => b.w));
  const heights = new Set(closed.buttons.map((b) => b.h));
  assert.equal(widths.size, 1);
  assert.equal(heights.size, 1);
  assert.ok([...heights][0] >= 112);
  assert.ok(closed.buttons.some((b) => b.id === "reset"));
  const board = L.layoutBoard();
  assert.ok(board.valueMaxFrac <= 0.48);
  assert.ok(board.labelValueGap >= 24);
  const panels = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(panels, /#D55E00/);
  assert.match(panels, /valueMaxFrac/);
  assert.doesNotMatch(panels, /\[<>\]/);
  const vr = pub("luminosity/vr/lum-vr.js");
  assert.match(vr, /ARC_R = 1\.20/);
  assert.match(vr, /34 \* Math\.PI \/ 180/);
  assert.match(vr, /yOff: -0\.15/);
  const scene = pub("luminosity/vr/lum-vr-scene.js");
  assert.doesNotMatch(scene, /plinth/);
  const html = pub("study-luminosity.html");
  assert.match(html, /rgba\(19,27,38,\.94\)/);
  assert.match(html, /#D55E00/);
  assert.match(html, /border-radius:999px/);
});

test("owned luminosity files have zero em dashes, en dashes, and dash entities", () => {
  const files = [
    "study-luminosity.html",
    ...readdirSync(join(root, "public", "luminosity", "vr")).map((n) => "luminosity/vr/" + n),
  ];
  for (const f of files) assert.doesNotMatch(pub(f), DASH, f);
  assert.doesNotMatch(readFileSync(fileURLToPath(import.meta.url), "utf8"), /[\u2014\u2013]/);
});

test("mobile CSS and canvas text stay at least 12 px", () => {
  const html = pub("study-luminosity.html");
  const sizes = [...html.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 8);
  assert.ok(Math.min(...sizes) >= 12, "min css font " + Math.min(...sizes));
  const canvas = [...html.matchAll(/ctx\.font="(?:700 )?([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(canvas.length > 4);
  assert.ok(Math.min(...canvas) >= 12, "min canvas font " + Math.min(...canvas));
  assert.match(html, /Brightness falls as 1\/d/);
  assert.match(html, /min-height:44px/);
});
