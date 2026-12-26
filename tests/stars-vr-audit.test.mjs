import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(root, "..", rel), "utf8");

test("Stars VR canvas text stays at least 56 px", () => {
  const vr = read("public/stars/vr/stars-vr.js");
  assert.doesNotMatch(vr, /(?:^|[^\d])(22|28)px system-ui/);
  assert.match(vr, /700 56px Inter/);
  assert.match(vr, /600 56px Inter/);
});

test("Stars page exposes a Reset control and wraps the mobile title", () => {
  const html = read("public/study-stars.html");
  const css = read("public/stars/stars-theme.css");
  const ui = read("public/stars/stars-ui.js");
  assert.match(html, /id="resetBtn"/);
  assert.match(ui, /resetBtn/);
  assert.match(css, /white-space:\s*normal/);
  assert.match(css, /\.caption \{[^}]*overflow-wrap:\s*anywhere/);
});

test("Stars owned files have zero em dashes", () => {
  for (const f of [
    "public/study-stars.html",
    "public/stars/stars-theme.css",
    "public/stars/stars-ui.js",
    "public/stars/stars-render.js",
    "public/stars/vr/stars-vr.js",
  ]) {
    assert.equal(read(f).includes("\u2014"), false, f);
    assert.equal(read(f).includes("\u2013"), false, f);
  }
});
