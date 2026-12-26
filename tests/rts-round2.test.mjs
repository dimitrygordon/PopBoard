
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createStore, mission1NextStep, mission1CompletionLines } from "../public/remote-telescope/rts-state.js";
import { SITE_BY_ID } from "../public/remote-telescope/rts-sites.js";
import { TARGET_BY_ID } from "../public/remote-telescope/rts-catalog.js";
import { computeTargetGeometry } from "../public/remote-telescope/rts-astro.js";
import { centuriesSinceJ2000, precessRaDec, angleBetweenDeg } from "../public/night-sky/ns-astro.js";
import { sunPosition } from "../public/night-sky/ns-ephem.js";
import { synthesizeFitsFrame, parseFits } from "../public/remote-telescope/rts-fits.js";
import { renderFitsToCanvas } from "../public/remote-telescope/rts-viewer.js";
import { VRInput } from "../public/shared/vr-kit/input.js";
import * as THREE from "../public/vendor/three/three.module.min.js";

function orderedStore() {
  const store = createStore({ mode: "sim", siteId: "MK", targetId: "M42" });
  store.dispatch({ type: "SET_WEATHER_OVERRIDE", mode: "clear" });
  return store;
}

test("B/Y secondary button path calls onSecondaryButton and recenters", async () => {
  const src = await readFile(new URL("../public/remote-telescope/rts-vr-hud.js", import.meta.url), "utf8");
  assert.match(src, /onSecondaryButton\s*\(/);
  assert.doesNotMatch(src, /onSecondary\s*\(/);
  assert.match(src, /B\/Y: Recenter/);

  const listeners = [];
  const obj = () => ({
    matrixWorld: new THREE.Matrix4(),
    add() {},
    addEventListener(type, fn) { listeners.push([type, fn]); },
    removeEventListener() {},
  });
  const renderer = { xr: { getController: obj, getControllerGrip: obj, getHand: obj } };
  const scene = { add() {} };
  let recenters = 0;
  const input = new VRInput(THREE, renderer, scene, {
    onSecondaryButton() { recenters += 1; },
  });
  const connected = listeners.find(([type]) => type === "connected");
  assert.ok(connected, "controller connected listener");
  connected[1]({ data: { handedness: "right", gamepad: { axes: [0, 0, 0, 0], buttons: [{}, {}, {}, {}, {}, { pressed: true }] } } });
  input.update(0.016);
  assert.equal(recenters, 1, "B/Y press should recenter once");
  input.update(0.016);
  assert.equal(recenters, 1, "held B/Y should not repeat");
});

test("out-of-order mission presses are refused and show their message", () => {
  const store = orderedStore();
  store.dispatch({ type: "TRIGGER_SLEW" });
  assert.equal(store.getState().domeOpen, false);
  assert.equal(store.getState().mission1.domeOpened, false);
  assert.equal(store.getState().mission1.slewed, false);
  assert.equal(store.getState().actionNotice, "Open the dome first");

  store.dispatch({ type: "SUBMIT_OBSERVATION" });
  assert.equal(store.getState().queue.length, 0);
  assert.equal(store.getState().mission1.exposed, false);
  assert.equal(store.getState().actionNotice, "Open the dome first");

  store.dispatch({ type: "SET_DOME_OPEN", open: true });
  store.dispatch({ type: "SUBMIT_OBSERVATION" });
  assert.equal(store.getState().queue.length, 0);
  assert.equal(store.getState().actionNotice, "Slew to M\u00a042 first");

  store.dispatch({ type: "SET_WEATHER_OVERRIDE", mode: "storm" });
  store.dispatch({ type: "SUBMIT_OBSERVATION" });
  assert.equal(store.getState().actionNotice, "Dome closed by weather");
});

test("next-step readout follows the first unfinished step in order", () => {
  assert.equal(mission1NextStep({ domeOpened: false, slewed: false, exposed: true, stretched: false }).label, "1. Open Dome");
  assert.equal(mission1NextStep({ domeOpened: true, slewed: false, exposed: true, stretched: false }).button, "slew-target");
  assert.equal(mission1NextStep({ domeOpened: true, slewed: true, exposed: true, stretched: false }).label, "4. Stretch Frame");
});

test("raw frame mean luminance is near black and stretch reveals the nebula", () => {
  const synth = synthesizeFitsFrame({
    site: SITE_BY_ID.MK,
    target: TARGET_BY_ID.M42,
    filterId: "Ha",
    exptimeSec: 120,
    stackCount: 4,
    binning: "2x2",
    airmassX: 1.1,
    altDeg: 60,
    azDeg: 180,
    width: 96,
    height: 96,
  });
  const parsed = parseFits(synth.buffer);
  function paint(opts) {
    const ctx = {
      img: null,
      createImageData(w, h) { return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h }; },
      putImageData(img) { this.img = img; },
    };
    const canvas = { width: 0, height: 0, getContext() { return ctx; } };
    renderFitsToCanvas(canvas, parsed, opts);
    const data = ctx.img.data;
    let sum = 0;
    for (let i = 0; i < data.length; i += 4) sum += (data[i] + data[i + 1] + data[i + 2]) / 3;
    return sum / (data.length / 4) / 255;
  }
  const raw = paint({ stretch: "linear", blackPct: 0, whitePct: 1, invert: false, colormap: "gray" });
  const stretched = paint({ stretch: "asinh", blackPct: 0.04, whitePct: 0.992, invert: false, colormap: "gray" });
  assert.ok(raw < 0.06, "raw mean luminance should be near black, got " + raw);
  assert.ok(stretched > raw * 3, "stretched frame should be much brighter than raw, got " + stretched + " vs " + raw);
});

test("completion card contents include a time and the four checked steps", () => {
  const store = orderedStore();
  store.dispatch({ type: "SET_DOME_OPEN", open: true });
  store.dispatch({ type: "TRIGGER_SLEW" });
  store.dispatch({ type: "SUBMIT_OBSERVATION" });
  const req = store.getState().queue[0];
  store.dispatch({ type: "COMPLETE_OBSERVATION", id: req.id, openViewer: false });
  store.dispatch({ type: "AUTO_STRETCH" });
  const m1 = store.getState().mission1;
  assert.equal(m1.complete, true);
  assert.ok(m1.completedAtMs > 0);
  const rec = mission1CompletionLines(m1);
  assert.match(rec.timeLabel, /^Done \d/);
  assert.deepEqual(rec.steps.map((s) => s.replace(/^\u2713\s*/, "")), ["Dome", "Slew", "Expose", "Stretch"]);
  assert.ok(rec.steps.every((s) => s.startsWith("\u2713")));
});

test("precession matches Meeus Example 21.b after removing the example proper motion", () => {
  // Meeus, Astronomical Algorithms, 2nd ed., Example 21.b, p. 135.
  // theta Persei, J2000: 2h 44m 11.986s, +49 deg 13' 42.48".
  // Result for 2028 November 13.19 TD, including proper motion
  // +0.03425 s/yr in RA and -0.0895 arcsec/yr in Dec:
  // 2h 46m 11.331s, +49 deg 20' 54.54".
  // The engine precesses coordinates only, so the test adds the book's proper motion
  // before comparing with that published result.
  const jd = 2462088.69;
  const unixMs = (jd - 2440587.5) * 86400000;
  const years = (jd - 2451545.0) / 365.25;
  const ra0 = (2 + 44 / 60 + 11.986 / 3600) * 15 + (0.03425 * years * 15) / 3600;
  const dec0 = 49 + 13 / 60 + 42.48 / 3600 + (-0.0895 * years) / 3600;
  const got = precessRaDec(ra0, dec0, centuriesSinceJ2000(unixMs));
  const expRa = (2 + 46 / 60 + 11.331 / 3600) * 15;
  const expDec = 49 + 20 / 60 + 54.54 / 3600;
  assert.ok(Math.abs(got.raDeg - expRa) < 0.001, "RA " + got.raDeg + " vs Meeus " + expRa);
  assert.ok(Math.abs(got.decDeg - expDec) < 0.001, "Dec " + got.decDeg + " vs Meeus " + expDec);
});

test("HST Sun avoidance angle is 50 degrees, including the fallback", () => {
  const unixMs = Date.UTC(2026, 5, 15, 12, 0, 0);
  const hst = SITE_BY_ID.HST;
  assert.equal(hst.sunAvoidDeg, 50);
  const sun = sunPosition(unixMs);
  const base = TARGET_BY_ID.M42;
  function sepOf(target, site) {
    return computeTargetGeometry(site, target, unixMs).sunSepDeg;
  }
  function targetNear(sepWanted) {
    let best = null;
    for (let d = 0; d < 360; d += 0.25) {
      const target = { ...base, raDeg: (sun.raDeg + d) % 360, decDeg: sun.decDeg };
      const sep = sepOf(target, hst);
      if (!best || Math.abs(sep - sepWanted) < Math.abs(best.sep - sepWanted)) best = { target, sep };
    }
    return best;
  }
  const inside = targetNear(45);
  const outside = targetNear(55);
  assert.ok(inside.sep < 50 && inside.sep > 40, "inside sep " + inside.sep);
  assert.ok(outside.sep > 50 && outside.sep < 60, "outside sep " + outside.sep);
  const gIn = computeTargetGeometry(hst, inside.target, unixMs);
  const gOut = computeTargetGeometry(hst, outside.target, unixMs);
  assert.equal(gIn.blockReason, "Sun avoidance (< 50 deg)");
  assert.equal(gOut.observable, true);
  const fallback = { ...hst, sunAvoidDeg: undefined };
  assert.equal(computeTargetGeometry(fallback, inside.target, unixMs).blockReason, "Sun avoidance (< 50 deg)");
  assert.equal(computeTargetGeometry(fallback, outside.target, unixMs).observable, true);
});
