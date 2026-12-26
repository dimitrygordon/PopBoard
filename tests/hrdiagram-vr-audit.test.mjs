import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(root, "..", rel), "utf8");
const DASH = new RegExp("[\\u2014\\u2013]|&m" + "dash;|&n" + "dash;|&" + "#8212;|&" + "#8211;", "i");

test("H-R VR canvas text stays at least 56 px", () => {
  const vr = read("public/hrdiagram/vr/hr-vr.js");
  assert.doesNotMatch(vr, /(?:^|[^\d])(22|24)px system-ui/);
  assert.match(vr, /700 56px Inter/);
  assert.match(vr, /600 56px Inter/);
  assert.match(vr, /sprite\.scale\.set\(0\.11, 0\.11, 1\)/);
});

test("H-R preview hides the desktop Enter VR button", () => {
  const vr = read("public/hrdiagram/vr/hr-vr.js");
  assert.match(vr, /enterBtn\.hidden = true/);
  assert.match(vr, /enterBtn\.hidden = false/);
});

test("owned H-R files have zero dash characters and entities", () => {
  for (const f of ["public/study-hrdiagram.html", "public/hrdiagram/vr/hr-vr.js", "public/hrdiagram/vr/hr-vr-model.js"]) {
    assert.doesNotMatch(read(f), DASH, f);
  }
});

test("H-R mobile CSS and canvas text stay at least 12 px", () => {
  const html = read("public/study-hrdiagram.html");
  const sizes = [...html.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...sizes) >= 12, "min css " + Math.min(...sizes));
  const canvas = [...html.matchAll(/ctx\.font = "(?:600 )?([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(canvas.length > 3);
  assert.ok(Math.min(...canvas) >= 12, "min canvas " + Math.min(...canvas));
});
