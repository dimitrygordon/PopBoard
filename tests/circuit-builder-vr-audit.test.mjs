import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createCircuitVRState, getCircuitPanelButtons } from "../public/circuit-builder/vr/cbv-vr-model.js";

const read = (n) => readFileSync(new URL("../public/" + n, import.meta.url), "utf8");
const DASH = new RegExp("[\\u2013\\u2014]|&" + "mdash;|&" + "ndash;|&#" + "8212;|&#" + "8211;|&#x" + "2014;|&#x" + "2013;", "i");

test("owned circuit-builder files have zero banned dashes", () => {
  for (const f of [
    "study-circuit-builder.html",
    "circuit-builder/cb-model.js",
    "circuit-builder/cb-scene.js",
    "circuit-builder/cb-ui.js",
    "circuit-builder/circuit-builder-theme.css",
    "circuit-builder/vr/cbv-vr-model.js",
    "circuit-builder/vr/cbv-vr.js"
  ]) assert.doesNotMatch(read(f), DASH, f);
});

test("VR telemetry canvas text is at least 56 px", () => {
  const src = read("circuit-builder/vr/cbv-vr.js");
  const canvasFonts = [...src.matchAll(/ctx\.font = "[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  assert.ok(canvasFonts.length > 0);
  assert.ok(canvasFonts.every((n) => n >= 56), canvasFonts.join(","));
  assert.match(src, /Arrow speed scaled for clarity/);
  assert.doesNotMatch(src, /ctx\.font = "[^"]*(?:20|21|22|24)px/);
});

test("Standing is paired with Exit VR", () => {
  const buttons = getCircuitPanelButtons(createCircuitVRState("series"));
  assert.equal(buttons.at(-2).id, "recenter");
  assert.equal(buttons.at(-1).id, "exit-vr");
  assert.equal(buttons.at(-1).label, "Exit VR");
  assert.match(read("circuit-builder/vr/cbv-vr.js"), /columns: 2/);
});

test("preview hides the desktop Enter VR button", () => {
  const src = read("circuit-builder/vr/cbv-vr.js");
  assert.match(src, /enterBtn\.hidden = true/);
  assert.match(read("study-circuit-builder.html"), /id="resetBtn"/);
});
