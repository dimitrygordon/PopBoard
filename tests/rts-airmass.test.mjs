import test from "node:test";
import assert from "node:assert/strict";
import { airmass, extinctionMag, EXTINCTION_K } from "../public/night-sky/ns-astro.js";

test("Kasten-Young (1989) reference altitudes match within 0.01", () => {
  const refs = [
    [90, 0.9997],
    [60, 1.1540],
    [45, 1.4126],
    [30, 1.9943],
    [20, 2.9031],
    [10, 5.5860],
    [0, 37.9196],
  ];
  for (const [alt, expected] of refs) {
    const actual = airmass(alt);
    assert.ok(actual !== null, `expected finite airmass at alt=${alt}`);
    assert.ok(Math.abs(actual - expected) < 0.01, `alt=${alt}: got ${actual}, expected ${expected}`);
  }
});

test("regression: negative altitudes in (-6.08, 0) return null instead of unphysical <1 values", () => {
  for (const alt of [-0.001, -0.5, -1, -3, -5, -5.95, -6.07]) {
    assert.strictEqual(airmass(alt), null, `expected null at alt=${alt}`);
  }
});

test("deep negative altitudes and non-finite inputs return null", () => {
  for (const alt of [-6.08, -10, -45, -90, NaN, Infinity, -Infinity, undefined]) {
    assert.strictEqual(airmass(alt), null, `expected null at alt=${String(alt)}`);
  }
});

test("airmass decreases monotonically from 0 deg to 90 deg", () => {
  let prev = Infinity;
  for (let alt = 0; alt <= 90; alt += 1) {
    const x = airmass(alt);
    assert.ok(x !== null && Number.isFinite(x), `finite at alt=${alt}`);
    assert.ok(x < prev, `monotonic decrease at alt=${alt}: ${x} < ${prev}`);
    prev = x;
  }
});

test("extinctionMag handles valid and below-horizon altitudes", () => {
  const e30 = extinctionMag(30);
  assert.ok(e30 !== null);
  assert.ok(Math.abs(e30 - EXTINCTION_K * (1.9943 - 1)) < 0.002, `extinctionMag(30)=${e30}`);
  assert.strictEqual(extinctionMag(-1), null);
  assert.strictEqual(extinctionMag(-5.95), null);
  assert.strictEqual(extinctionMag(NaN), null);
});
