import test from "node:test";
import assert from "node:assert/strict";
import {
  OBS_STATES,
  createObservatorySM,
  transitionSM,
  stepSM,
  shortestAngleDeltaDeg,
  clampAltitudeDeg,
} from "../public/remote-telescope/rts-observatory-sm.js";

test("shortestAngleDeltaDeg wraps cleanly across 350 -> 10 and 10 -> 350", () => {
  assert.strictEqual(shortestAngleDeltaDeg(350, 10), 20);
  assert.strictEqual(shortestAngleDeltaDeg(10, 350), -20);
  assert.strictEqual(shortestAngleDeltaDeg(0, 180), 180);
});

test("altitude clamps to Angelo verified clearance range [20, 85]", () => {
  assert.strictEqual(clampAltitudeDeg(5), 20);
  assert.strictEqual(clampAltitudeDeg(90), 85);
  assert.strictEqual(clampAltitudeDeg(55), 55);
});

test("full state machine cycle: CLOSED -> OPENING -> SLEWING -> TRACKING -> EXPOSING -> TRACKING -> CLOSING -> CLOSED", () => {
  let sm = createObservatorySM({ state: OBS_STATES.CLOSED, shutterOpen: 0, azDeg: 350, altDeg: 55 });
  sm = transitionSM(sm, { type: "SLEW_TO", azDeg: 10, altDeg: 65 });
  assert.strictEqual(sm.state, OBS_STATES.OPENING);

  for (let i = 0; i < 20; i++) sm = stepSM(sm, 0.1);
  assert.strictEqual(sm.shutterOpen, 1);
  assert.strictEqual(sm.state, OBS_STATES.TRACKING);
  assert.strictEqual(sm.azDeg, 10);
  assert.strictEqual(sm.altDeg, 65);

  sm = transitionSM(sm, { type: "START_EXPOSE", durationSec: 1.0 });
  assert.strictEqual(sm.state, OBS_STATES.EXPOSING);
  for (let i = 0; i < 12; i++) sm = stepSM(sm, 0.1);
  assert.strictEqual(sm.state, OBS_STATES.TRACKING);

  sm = transitionSM(sm, { type: "CLOSE_DOME" });
  assert.strictEqual(sm.state, OBS_STATES.CLOSING);
  for (let i = 0; i < 15; i++) sm = stepSM(sm, 0.1);
  assert.strictEqual(sm.state, OBS_STATES.CLOSED);
  assert.strictEqual(sm.shutterOpen, 0);
});

test("reducedMotion snaps OPENING, SLEWING, and WEATHER_LOCKED immediately", () => {
  let sm = createObservatorySM({ state: OBS_STATES.CLOSED, shutterOpen: 0, azDeg: 0, altDeg: 40 });
  sm = transitionSM(sm, { type: "SLEW_TO", azDeg: 220, altDeg: 72 });
  sm = stepSM(sm, 0.016, { reducedMotion: true });
  sm = stepSM(sm, 0.016, { reducedMotion: true });
  assert.strictEqual(sm.state, OBS_STATES.TRACKING);
  assert.strictEqual(sm.azDeg, 220);
  assert.strictEqual(sm.altDeg, 72);

  sm = transitionSM(sm, { type: "WEATHER_LOCK", reason: "High wind" });
  sm = stepSM(sm, 0.016, { reducedMotion: true });
  assert.strictEqual(sm.state, OBS_STATES.WEATHER_LOCKED);
  assert.strictEqual(sm.shutterOpen, 0);
});
