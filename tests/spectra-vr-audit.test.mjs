import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as L from "../public/spectra/vr/sp-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const DASH = new RegExp("[\\u2014\\u2013]|&m" + "dash;|&n" + "dash;|&" + "#8212;|&" + "#8211;|&" + "#x2014;|&" + "#x2013;", "i");

test("CC-2: Spectra VRInput parent is the comfort rig", () => {
  const vr = pub("spectra/vr/sp-vr.js");
  assert.match(vr, /const rig = new THREE\.Group\(\)/);
  assert.match(vr, /new VRInput\(THREE, renderer, rig,/);
  assert.doesNotMatch(vr, /new VRInput\(THREE, renderer, scene,/);
});

test("CC-3: Spectra VR canvas text stays at least 56 px", () => {
  const panels = pub("spectra/vr/sp-vr-panels.js");
  assert.doesNotMatch(panels, /(?:^|[^\d])(22|28|44)px/);
  assert.match(panels, /56px/);
  assert.equal(L.layoutConsole().captionPx, 56);
  assert.ok(L.layoutMeetsFloors(L.layoutConsole({ consolePage: "main" })));
  assert.ok(L.layoutMeetsFloors(L.layoutConsole({ consolePage: "elem" })));
});

test("owned spectra files have zero dash characters and entities", () => {
  const files = [
    "study-spectra.html",
    ...readdirSync(join(root, "public", "spectra", "vr")).map((n) => "spectra/vr/" + n),
  ];
  for (const f of files) assert.doesNotMatch(pub(f), DASH, f);
});

test("spectra mobile CSS and canvas text stay at least 12 px", () => {
  const html = pub("study-spectra.html");
  const sizes = [...html.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...sizes) >= 12, "min css " + Math.min(...sizes));
  const canvas = [...html.matchAll(/ctx\.font="(?:600 )?([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...canvas) >= 12, "min canvas " + Math.min(...canvas));
  assert.match(html, /min-height:44px/);
});
