import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as P from "../public/optics/optics-physics.js";
import * as B from "../public/optics/vr/op-vr-bench.js";
import * as L from "../public/optics/vr/op-vr-panel-layout.js";
import { createVRComfort } from "../public/shared/vr-kit/index.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test("thin-lens and mirror parity with optics-physics.js", () => {
  for (const kind of ["converging", "diverging", "concave", "convex"]) {
    for (const fAbs of [8, 15, 25]) {
      for (const dObj of [10, 20, 35, 60]) {
        const f = B.signedF(kind, fAbs);
        const im = B.imageReadout(f, dObj);
        const shown = P.shown(kind === "concave" || kind === "convex" ? "mirrors" : "lenses", { kind, f: fAbs, dObj });
        if (!im.far) {
          assert.ok(close(im.di, P.imageDistance(f, dObj)));
          assert.ok(close(im.m, P.magnification(dObj, im.di)));
          if (shown.di != null) assert.ok(close(shown.di, im.di));
        }
      }
    }
  }
  const far = B.imageReadout(15, 15.05);
  assert.equal(far.far, true);
  assert.ok(Math.abs(P.imageDistance(15, 10) + 30) < 1e-9);
  assert.ok(close(P.magnification(10, -30), 3));
});

test("Q1 vertical 2x scale keeps exact magnification", () => {
  assert.equal(B.VERTICAL_SCALE, 2);
  assert.ok(B.DISCLAIMERS[1].includes("scaled 2x"));
  const m = P.magnification(35, P.imageDistance(15, 35));
  assert.ok(close(m, -P.imageDistance(15, 35) / 35));
  assert.ok(close(B.objectHeightM(), 0.096));
});

test("Q2 half-lens blocker cuts flux to 50% without clipping height", () => {
  const open = B.imageHeightCm(15, 30, false);
  const half = B.imageHeightCm(15, 30, true);
  assert.equal(open.flux, 1);
  assert.equal(half.flux, 0.5);
  assert.equal(half.clipped, false);
  assert.ok(close(open.height, half.height));
  const fan = B.applyHalfLensBlock(B.rayFan(15, 30), true);
  assert.equal(fan.filter((r) => r.blocked).length, 3);
  assert.equal(fan.filter((r) => !r.blocked).length, 4);
});

test("Q2 linear screen defocus blur r = (D/2) |X - di| / di", () => {
  const di = 26.25;
  const D = B.LENS_APERTURE_CM;
  assert.ok(close(B.screenBlurRadius(35, di, di), 0));
  assert.ok(close(B.screenBlurRadius(35, di, di + 5), (D / 2) * 5 / di));
  assert.ok(B.screenBlurRadius(10, -30, 20) > 0);
});

test("Snell, TIR critical angles, and diamond prism trap", () => {
  assert.ok(close(P.criticalAngle(1.333, P.N_AIR), 48.6, 0.05));
  assert.ok(close(P.criticalAngle(1.52, P.N_AIR), 41.2, 0.05));
  assert.equal(P.snell(1.52, P.N_AIR, 50), null);
  const path = P.prismPath(P.indexOf("diamond", 0), P.PRISM_APEX, 50);
  assert.equal(path.tir, true);
});

test("HUD layout: 56 px text, 112 px hits, zero overlap, equations collapsed", () => {
  const state = B.defaultOpticsState();
  assert.equal(state.equationsOpen, false);
  for (const mode of ["lenses", "mirrors", "refraction", "tir", "dispersion", "reflection"]) {
    const st = { ...state, mode, kind: mode === "mirrors" ? "concave" : "converging" };
    const con = L.opticsConsoleLayout(st);
    const board = L.opticsBoardLayout(st);
    assert.equal(L.undersizedHits(con).length, 0, mode + " console hits");
    assert.equal(L.overlappingHits(con).length, 0, mode + " console overlap " + JSON.stringify(L.overlappingHits(con)));
    assert.equal(L.undersizedHits(board).length, 0);
    assert.equal(L.overlappingHits(board).length, 0);
    assert.ok(con.items.every((it) => it.kind !== "title" || it.fontPx >= 56));
  }
  assert.ok(L.MIN_TEXT >= 56);
  assert.ok(L.MIN_HIT >= 112);
});

test("snap turn only, 30 deg, budgets, xrsim hook and Enter VR button", () => {
  const comfort = createVRComfort({ viewpoints: [{ id: "bench", position: [0, 0, 0], yawDeg: 0 }] });
  assert.equal(comfort.allowSmoothYaw, false);
  assert.equal(comfort.snapAngleDeg, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.ok(L.DRAW_CALL_BUDGET <= 80);
  assert.ok(L.TRIANGLE_BUDGET <= 50000);
  const html = read("study-optics.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /Enter VR/);
  assert.match(html, /optics\/vr\/op-vr\.js/);
  assert.match(html, /xrsim/);
  const vr = read("optics/vr/op-vr.js");
  assert.match(vr, /__POPBOARD_XRSIM__/);
  assert.match(vr, /moduleId: "optics"/);
  assert.match(vr, /shared\/vr-kit/);
});

test("hygiene: zero em dashes in Track H optics VR files", () => {
  const files = [...readdirSync(new URL("optics/vr/", pub)).map((n) => "optics/vr/" + n)];
  for (const f of files) assert.doesNotMatch(read(f), /\u2014/, f);
  const html = read("study-optics.html");
  const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
  const loader = html.slice(html.lastIndexOf("<style>"));
  assert.ok(btn, "Enter VR button present");
  assert.doesNotMatch(btn[0] + loader, /\u2014/, "new Enter VR markup");
  assert.doesNotMatch(readFileSync(new URL("./optics-vr.test.mjs", import.meta.url), "utf8"), /\u2014/);
});
