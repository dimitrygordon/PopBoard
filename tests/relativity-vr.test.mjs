import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as M from "../public/relativity/vr/rel-vr-model.js";
import * as L from "../public/relativity/vr/rel-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);

test("exact c, gamma, dilation, contraction, addition, Minkowski slope, interval", () => {
  assert.equal(M.C, 299792458);
  near(M.gamma(0), 1, 1e-15);
  near(M.gamma(0.8), 1 / Math.sqrt(1 - 0.64), 1e-15);
  near(M.gamma(0.8), 1 / 0.6, 1e-12);
  near(M.dilatedTime(1, 0.8), M.gamma(0.8), 1e-15);
  const len = M.lengthContract(10, 0.8);
  near(len.L_parallel, 10 / M.gamma(0.8), 1e-12);
  near(len.L_perp, 10, 1e-15);
  const c = M.C;
  near(M.velocityAddition(0.5 * c, 0.5 * c) / c, 0.8, 1e-12);
  near(M.minkowskiSlope(0.8), 0.8, 1e-15);
  near(M.interval(3, 5 / c, c), 25 - 9, 1e-9);
});

test("Twin Paradox beta = 0.8 maps 10.00 yr to 6.00 yr", () => {
  const twin = M.twinParadox(0.8, 10);
  near(twin.gamma, 5 / 3, 1e-12);
  near(twin.travelerYears, 6, 1e-12);
  assert.equal(twin.travelerYears.toFixed(2), "6.00");
});

test("teacher note: Lorentz coordinate length, not Terrell-Penrose", () => {
  assert.match(M.TEACHER_NOTE, /Lorentz L = L_0 \/ gamma/);
  assert.match(M.TEACHER_NOTE, /simultaneously in the lab frame/);
  assert.match(M.TEACHER_NOTE, /Terrell-Penrose/);
  const panels = pub("relativity/vr/rel-vr-panels.js");
  assert.match(panels, /TEACHER_NOTE/);
});

test("VR scope is stationary tabletop and never starts Lightspeed Ride", () => {
  const vr = pub("relativity/vr/rel-vr.js");
  const scene = pub("relativity/vr/rel-vr-scene.js");
  assert.match(vr, /lightspeedRide: false/);
  assert.doesNotMatch(vr, /ls-ui|lightspeed\/ls-scene|startLightspeed/);
  assert.match(scene, /No Lightspeed Ride/);
  assert.deepEqual(M.BENCHES, ["clock", "length", "simultaneity", "minkowski"]);
});

test("HUD layout: font >= 56, hits >= 112, zero overlap, equations collapsed", () => {
  const layout = L.layoutConsole({ equationsOpen: false });
  assert.equal(layout.equationsOpen, false);
  assert.ok(L.layoutMeetsFloors(layout));
  assert.ok(layout.fontPx >= 56);
  assert.equal(L.MIN_TEXT, 56);
  assert.equal(L.MIN_HIT, 112);
  assert.equal(M.defaultState().equationsOpen, false);
});

test("Quest 3S budget, snap turn, HTML Enter VR hook", () => {
  assert.equal(L.DRAW_CALL_BUDGET, 80);
  assert.equal(L.TRIANGLE_BUDGET, 50000);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  const html = pub("study-relativity.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /relativity\/vr\/rel-vr\.js/);
  assert.match(html, /xrsim/);
  const vr = pub("relativity/vr/rel-vr.js");
  assert.match(vr, /__POPBOARD_XRSIM__/);
  assert.match(vr, /allowSmoothYaw/);
  assert.match(vr, /createVRComfort/);
  assert.match(vr, /shared\/vr-kit/);
  assert.match(vr, /local-floor/);
});

test("hygiene: zero em dashes in Track L relativity VR files and HTML hook", () => {
  const files = [
    ...readdirSync(join(root, "public", "relativity", "vr")).map((n) => "relativity/vr/" + n),
  ];
  for (const f of files) assert.doesNotMatch(pub(f), /\u2014/, f);
  const html = pub("study-relativity.html");
  const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
  assert.ok(btn, "Enter VR button");
  assert.doesNotMatch(btn[0], /\u2014/, "Enter VR button");
  const hook = html.slice(html.lastIndexOf("<script type=\"module\">"));
  assert.doesNotMatch(hook, /\u2014/, "Enter VR loader");
  const testSrc = readFileSync(fileURLToPath(import.meta.url), "utf8");
  assert.doesNotMatch(testSrc, /\u2014/);
});

test("VRInput attaches to locomotion rig (CC-2) and console includes Exit VR", () => {
  const vr = pub("relativity/vr/rel-vr.js");
  assert.match(vr, /new VRInput\(THREE, renderer, rig,/);
  const layout = L.layoutConsole({ equationsOpen: false });
  assert.ok(layout.buttons.some((b) => b.id === "exit-vr"), "exit-vr button present");
  assert.ok(L.layoutMeetsFloors(layout));
});
