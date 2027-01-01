import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  G,
  SOFTENING,
  MAX_BODIES,
  softenedGravityMagnitude,
  classify,
  mergeParticles,
} from "../public/space-sandbox/vr/space-sandbox-vr-core.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("softened gravity is zero at non-positive distance and matches the softened formula", () => {
  assert.equal(softenedGravityMagnitude(G, 1, 0), 0);
  assert.equal(softenedGravityMagnitude(G, 0, 4), 0);
  const dist = 3;
  const expected = (G * 2 * dist) / Math.pow(dist * dist + SOFTENING * SOFTENING, 1.5);
  assert.ok(Math.abs(softenedGravityMagnitude(G, 2, dist) - expected) < 1e-12);
  assert.ok(softenedGravityMagnitude(G, 2, dist) < (G * 2) / (dist * dist));
});

test("classify keeps a black hole, and merge conserves mass", () => {
  assert.equal(classify(1, 1), "planet");
  assert.equal(classify(1, 1, true), "blackhole");
  assert.equal(classify(50, 20), "star");
  const a = { mass: 2, x: 0, y: 0, vx: 1, vy: 0, radius: 1, color: { r: 10, g: 20, b: 30 } };
  const b = { mass: 3, x: 10, y: 0, vx: -1, vy: 0, radius: 1, color: { r: 40, g: 50, b: 60 } };
  const m = mergeParticles(a, b);
  assert.equal(m.mass, 5);
  assert.ok(Math.abs(m.x - 6) < 1e-12);
  assert.ok(Math.abs(m.vx - (-0.2)) < 1e-12);
  assert.equal(MAX_BODIES, 160);
});

test("source pins xrsim framing, icon link, and /study back link", () => {
  const vr = read("public/space-sandbox/vr/space-sandbox-vr.js");
  const html = read("public/study-sandbox.html");
  assert.match(vr, /function layoutXrsimPanels/);
  assert.match(vr, /if \(!xrsim\) return;/);
  assert.match(html, /<link rel="icon" type="image\/png" href="\/popboard-logo\.png">/);
  assert.match(html, /<a id="studyBackBtn" href="\/study"/);
  assert.doesNotMatch(html, /[\u2013\u2014]/);
  assert.doesNotMatch(vr, /[\u2013\u2014]/);
});
