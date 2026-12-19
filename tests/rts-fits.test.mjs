import test from "node:test";
import assert from "node:assert/strict";
import { SITES } from "../public/remote-telescope/rts-sites.js";
import { CATALOG } from "../public/remote-telescope/rts-catalog.js";
import { writeFits, parseFits, synthesizeFitsFrame } from "../public/remote-telescope/rts-fits.js";

test("16-bit FITS write/read round-trip preserves 2880-byte alignment, metadata, and ADU values", () => {
  const pixels = new Float32Array([0, 1000, 32768, 65535]);
  const buf = writeFits({
    width: 2,
    height: 2,
    pixels,
    bitpix: 16,
    meta: { object: "M 42", telescop: "Gemini North 8.1m", filter: "Ha", exptime: 120, airmass: 1.18, site: "MK", ra: 83.82, dec: -5.39 },
  });
  assert.strictEqual(buf.byteLength % 2880, 0, "FITS file must be a multiple of 2880 bytes");
  const parsed = parseFits(buf);
  assert.strictEqual(parsed.width, 2);
  assert.strictEqual(parsed.height, 2);
  assert.strictEqual(parsed.bitpix, 16);
  assert.strictEqual(parsed.header.OBJECT, "M 42");
  assert.strictEqual(parsed.header.FILTER, "Ha");
  assert.strictEqual(parsed.header.EXPTIME, 120);
  assert.deepStrictEqual([...parsed.pixels], [0, 1000, 32768, 65535]);
});

test("32-bit float FITS write/read round-trip preserves floating point values", () => {
  const pixels = new Float32Array([1.25, -3.5, 420.75, 0.0]);
  const buf = writeFits({ width: 2, height: 2, pixels, bitpix: -32, meta: { object: "TEST32" } });
  assert.strictEqual(buf.byteLength % 2880, 0);
  const parsed = parseFits(buf);
  assert.strictEqual(parsed.bitpix, -32);
  assert.deepStrictEqual([...parsed.pixels], [1.25, -3.5, 420.75, 0.0]);
});

test("synthesizeFitsFrame generates valid 16-bit FITS and stacking reduces background noise", () => {
  const mk = SITES.find((s) => s.id === "MK");
  const m1 = CATALOG.find((t) => t.id === "M1");
  const f1 = synthesizeFitsFrame({ site: mk, target: m1, filterId: "r", exptimeSec: 120, stackCount: 1, airmassX: 1.2, size: 64 });
  const f4 = synthesizeFitsFrame({ site: mk, target: m1, filterId: "r", exptimeSec: 120, stackCount: 4, airmassX: 1.2, size: 64 });
  assert.strictEqual(f1.buffer.byteLength % 2880, 0);
  assert.strictEqual(f1.parsed.header.SITE, "MK");

  // Estimate corner sky std dev (first 16x16 patch)
  const cornerStd = (arr) => {
    const vals = [];
    for (let y = 0; y < 12; y++) for (let x = 0; x < 12; x++) vals.push(arr[y * 64 + x]);
    const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
    return Math.sqrt(vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length);
  };
  const s1 = cornerStd(f1.parsed.pixels);
  const s4 = cornerStd(f4.parsed.pixels);
  assert.ok(s4 < s1 * 0.72, `expected stack=4 noise (${s4.toFixed(1)}) < 0.72 * stack=1 (${s1.toFixed(1)})`);
});
