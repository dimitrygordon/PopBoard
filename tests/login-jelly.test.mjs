// login-jelly.js: the Join pill bends around stationary obstacles instead of overlapping them.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const J = createRequire(import.meta.url)(join(ROOT, "public/login-jelly.js"));

// Teacher Login-like pill below (120x38), Join pill 160x44 sits 14px above it.
const below = { l: -60, t: 36, r: 60, b: 74, rad: 19, pad: 6, dir: -1 };
const above = { l: -199, t: -100, r: 199, b: -34, rad: 22, pad: 6, dir: 1 };
const inside = (p, o) => {
  const sy = J.surfaceY(o, p[0]);
  return sy !== null && (o.dir < 0 ? p[1] > sy + 1e-9 : p[1] < sy - 1e-9);
};

test("pillPoints samples a closed stadium outline", () => {
  const pts = J.pillPoints(160, 44, 56);
  assert.equal(pts.length, 56);
  for (const [x, y] of pts) { assert.ok(Math.abs(x) <= 80 + 1e-6 && Math.abs(y) <= 22 + 1e-6); }
  assert.ok(Math.abs(J.polyArea(pts) - J.pillArea(160, 44)) / J.pillArea(160, 44) < 0.02);
});

test("a free pill is left alone", () => {
  const pts = J.targetShape(160, 44, 0, 0, [below, above], 56);
  const base = J.pillPoints(160, 44, 56);
  pts.forEach((p, i) => { assert.ok(Math.hypot(p[0] - base[i][0], p[1] - base[i][1]) < 1e-9); });
});

test("pill pushed down into the pill below never overlaps it and its ends droop on either side", () => {
  const pts = J.targetShape(160, 44, 0, 20, [below], 56); // centre dropped 20px: bottom edge would sit at y=64
  for (const p of pts) assert.ok(!inside(p, below), "point inside obstacle " + p);
  const mid = pts.filter((p) => Math.abs(p[0]) < 40);
  assert.ok(Math.max(...mid.map((p) => p[1])) <= below.t - below.pad + 1e-6, "middle of the lower edge rests on top of the obstacle");
  const bottom = Math.max(...pts.map((p) => p[1]));
  assert.ok(bottom > below.t, "ends hang lower than the obstacle top");
  const ends = pts.filter((p) => Math.abs(p[0]) > 66 && p[1] > below.t);
  assert.ok(ends.length >= 2, "both sides droop past the obstacle flanks");
  assert.ok(ends.some((p) => p[0] < 0) && ends.some((p) => p[0] > 0));
});

test("pill pushed up into the input above is pushed back down", () => {
  const pts = J.targetShape(160, 44, 0, -30, [above], 56);
  for (const p of pts) assert.ok(!inside(p, above));
  assert.ok(Math.min(...pts.map((p) => p[1])) >= above.b + above.pad - 1e-6);
});

test("squeezed pill keeps roughly its area by bulging sideways", () => {
  const free = J.pillArea(160, 44);
  const squeezed = J.targetShape(160, 44, 0, 20, [below], 56);
  const naive = J.pillPoints(160, 44, 56).map((p) => [p[0], p[1] + 20]);
  J.pushAll(naive, [below]);
  assert.ok(J.polyArea(squeezed) > J.polyArea(naive), "wider than plain clipping");
  assert.ok(J.polyArea(squeezed) > free * 0.93, "area roughly conserved");
  assert.ok(Math.max(...squeezed.map((p) => p[0])) > 80, "bulges past the original width");
});

test("push is continuous in the pill's position (no flipping to the other side)", () => {
  let prev = null;
  for (let dy = 0; dy <= 36; dy += 1) {
    const pts = J.targetShape(160, 44, 0, dy, [below], 56);
    if (prev) pts.forEach((p, i) => assert.ok(Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]) < 12, `jump at dy=${dy}`));
    prev = pts;
  }
});

test("smooth + toPath give a closed path and never push points into obstacles", () => {
  const pts = J.targetShape(160, 44, 10, 18, [below], 56);
  const sm = J.smooth(pts, 2, 0.25); J.pushAll(sm, [below]);
  for (const p of sm) assert.ok(!inside(p, below));
  const d = J.toPath(sm);
  assert.match(d, /^M[-\d. ]+(C[-\d. ]+)+Z$/);
});

test("wiring: page loads the geometry before login-alive.js, cache strings match, reduced motion and touch skip jelly", () => {
  const html = readFileSync(join(ROOT, "public/index.html"), "utf8");
  const g = html.indexOf("login-jelly.js?v="), a = html.indexOf("login-alive.js?v=");
  assert.ok(g > 0 && a > g);
  const v = (s) => /\?v=(\w+)/.exec(html.slice(s))[1];
  assert.equal(v(g), v(a));
  assert.equal(/login-alive\.css\?v=(\w+)/.exec(html)[1], v(a));
  const js = readFileSync(join(ROOT, "public/login-alive.js"), "utf8");
  assert.match(js, /var jellyOK = !reduce && !!win\.__loginJelly[^;]*hover: hover\) and \(pointer: fine\)/);
});
