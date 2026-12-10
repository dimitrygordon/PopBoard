import test from "node:test";
import assert from "node:assert/strict";
import * as V from "../public/moving-front-tank/mft-vr.js";

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);

test("valve angle to flow: shut in the dead zone, linear to 0.25 L/s at the stop", () => {
  assert.deepEqual(V.valveToFlow(0), { open: false, Q: 0 });
  assert.equal(V.valveToFlow(0.19).open, false);
  near(V.valveToFlow(0.2).Q, 0.05, 1e-9);
  near(V.valveToFlow(0.6).Q, 0.15, 1e-9);
  near(V.valveToFlow(1).Q, 0.25, 1e-9);
  near(V.valveToFlow(3).Q, 0.25, 1e-9);
  near(V.fracFromAngle(-Math.PI / 4), 0.5); near(V.angleFromFrac(1), -Math.PI / 2);
});

test("twisting follows the hand around the pivot, stops at both ends and never flips on wrap", () => {
  // the handle points right (angle 0); a hand sweeps clockwise (the angle goes negative)
  const t = new V.ValveTwist(); t.grab(0, 0);
  near(t.move(-0.4), -0.4); near(t.move(-1.0), -1.0);
  near(t.move(-2.0), -V.VALVE_STOP);                       // stops at open
  near(t.move(-2.6), -V.VALVE_STOP);                       // the hand overshoots, the handle stays at the stop
  near(t.move(-2.0), -V.VALVE_STOP + 0.6);                 // coming back unwinds at once (the overshoot is forgotten)
  const s = new V.ValveTwist(); s.grab(3.0, -0.5);          // the hand angle wraps from +pi to -pi: no jump
  near(s.move(-3.0 + 0.0), -0.5 + V.wrapAngle(-3.0 - 3.0), 1e-9);
  const u = new V.ValveTwist(); u.grab(1.0, -V.VALVE_STOP);
  near(u.move(1.5), -V.VALVE_STOP + 0.5);                   // counter-clockwise turns it back toward closed
  near(u.move(3.5), 0);                                     // stops at closed
});

test("angle around the pivot: 0 right, -pi/2 down", () => {
  near(V.angleAround(0.1, 0, 0, 0), 0); near(V.angleAround(0, -0.1, 0, 0), -Math.PI / 2);
});

test("haptic ticks every 15 degrees", () => {
  assert.equal(V.ticksCrossed(0, -0.2), 0);
  assert.equal(V.ticksCrossed(0, -0.3), 1);
  assert.equal(V.ticksCrossed(0, -Math.PI / 2), 6);
  assert.equal(V.ticksCrossed(-Math.PI / 2, -1.4), 1);
  assert.ok(V.atStop(0) && V.atStop(-Math.PI / 2) && !V.atStop(-0.5));
});

test("pinch has hysteresis, so a pinch at the edge does not flicker", () => {
  const h = new V.Hysteresis(V.PINCH_ON, V.PINCH_OFF);
  assert.equal(h.update(0.05).on, false);
  assert.equal(h.update(0.02).started, true);
  assert.equal(h.update(0.03).on, true);                   // between the two thresholds stays on
  assert.equal(h.update(0.04).ended, true);
  assert.equal(h.update(0.03).on, false);                  // and stays off
});

test("fist and grab rules", () => {
  const wrist = [0, 0, 0];
  assert.ok(V.fingerCurl(wrist, [[0.05, 0, 0], [0.06, 0, 0], [0.06, 0, 0], [0.05, 0, 0]]) < V.FIST_ON);
  assert.ok(V.fingerCurl(wrist, [[0.17, 0, 0], [0.19, 0, 0], [0.18, 0, 0], [0.15, 0, 0]]) > V.FIST_OFF);
  assert.equal(V.wantsGrab({ squeeze: true }), true); assert.equal(V.wantsGrab({ pinch: true }), true);
  assert.equal(V.wantsGrab({ fist: true }), true); assert.equal(V.wantsGrab({}), false);
});

test("poke: pushing through the console face from the front presses, hovering or pulling back does not", () => {
  assert.equal(V.pokeCrossed(0.03, 0.004), true);
  assert.equal(V.pokeCrossed(0.01, 0.004), false);         // never armed
  assert.equal(V.pokeCrossed(null, 0.004), false);
  assert.equal(V.pokeCrossed(0.03, 0.02), false);          // still in front
  assert.equal(V.pokeCrossed(0.03, -0.2), false);          // came from behind the console
});

test("poke tracker: a slow poke presses once, a hover never does, it must back off to press again", () => {
  const t = new V.PokeTracker();
  for (const z of [0.05, 0.03, 0.019, 0.012, 0.008]) assert.equal(t.update(z), false);   // approaching from the front arms it at 5 cm
  assert.equal(t.update(0.005), true);                      // pushed through
  assert.equal(t.update(0.004), false); assert.equal(t.update(-0.01), false);   // holding it there does not repeat
  assert.equal(t.update(0.03), false); assert.equal(t.update(0.002), true);     // backed off and pressed again
  const h = new V.PokeTracker(); for (const z of [0.012, 0.01, 0.008, 0.005, 0.003]) assert.equal(h.update(z), false);  // approached from the side, never in front
  const b = new V.PokeTracker(); assert.equal(b.update(0.03), false); assert.equal(b.update(-0.3), false); assert.equal(b.update(0.003), false);  // from behind
});

test("console buttons: five (no Atmosphere view), none of the sliders, hit testing by pixel", () => {
  assert.deepEqual(V.CONSOLE_BUTTONS.map((b) => b.id), ["cold", "warm", "replay", "exag", "reset"]);
  assert.equal(V.CONSOLE_BUTTONS[0].label, "Cold-front model"); assert.equal(V.CONSOLE_BUTTONS[1].label, "Warm-front model");
  for (const b of V.CONSOLE_BUTTONS) { const r = V.consoleRect(b); assert.equal(V.consoleHit(r.x + r.w / 2, r.y + r.h / 2), b.id); assert.ok(r.x + r.w <= V.CON_W && r.y + r.h <= V.CON_H); }
  assert.equal(V.consoleHit(2, 2), null);
});

test("prompt steps: prediction, valve, watch", () => {
  assert.deepEqual(V.promptStep({ stage: "predict", run: { open: false } }), { id: "predict", text: "Make your prediction", target: "tank" });
  assert.equal(V.promptStep({ stage: "ready", run: { open: false } }).text, "Twist the valve to open");
  assert.equal(V.promptStep({ stage: "running", run: { open: true } }).text, "Watch the front");
  assert.equal(V.promptStep({ stage: "running", run: { open: false } }).target, "valve");
  assert.equal(V.promptStep({ stage: "done", run: { open: true } }), null);
});

// ---- on-screen valve handle (desktop and phone) ----
test("handle position from the flow state: shut is 0, open is Q over 0.25 inside the live part of the swing", () => {
  assert.equal(V.flowToFrac(0.25, false), 0);
  near(V.flowToFrac(0.25, true), 1); near(V.flowToFrac(0.125, true), 0.5); near(V.flowToFrac(0.05, true), 0.2);
  near(V.flowToFrac(0.5, true), 1);                 // the slider goes to 0.5 L/s, the handle stops at 0.25
  near(V.flowToFrac(0.01, true), V.VALVE_DEAD);     // never drawn inside the dead zone while open
  near(V.angleFromFrac(V.flowToFrac(0.2, true)) * 180 / Math.PI, -72);
});

test("dragging the handle sets the valve and the rate with the headset mapping", () => {
  assert.deepEqual(V.dragToValve(0, 0.25), { open: false, Q: 0.25 });
  assert.deepEqual(V.dragToValve(0.19, 0.25), { open: false, Q: 0.25 });     // dead zone: shut, rate untouched
  assert.deepEqual(V.dragToValve(0.2, 0.25), { open: true, Q: 0.05 });
  assert.deepEqual(V.dragToValve(0.5, 0.25), { open: true, Q: 0.13 });       // 0.125 rounded to the slider's 0.01
  assert.deepEqual(V.dragToValve(1, 0.25), { open: true, Q: 0.25 });
  assert.deepEqual(V.dragToValve(1, 0.4), { open: true, Q: 0.4 });           // a slider setting above the stop is kept at the stop
  assert.deepEqual(V.dragToValve(0.9, 0.4), { open: true, Q: 0.23 });        // but moving the handle takes over
  // the angle path end to end: 18 degrees is the edge of the dead zone, 90 the stop
  const deg = (d) => V.fracFromAngle(-d * Math.PI / 180);
  assert.equal(V.dragToValve(deg(17), 0.25).open, false);
  assert.equal(V.dragToValve(deg(18.01), 0.25).open, true);
  near(V.dragToValve(deg(90), 0.1).Q, 0.25);
});

test("handle and flow state agree both ways (round trip)", () => {
  for (let q = 0.05; q <= 0.2501; q += 0.01) {
    const Q = +q.toFixed(2), back = V.dragToValve(V.flowToFrac(Q, true), 0.25);
    assert.equal(back.open, true); near(back.Q, Q, 1e-9);
  }
  assert.equal(V.dragToValve(V.flowToFrac(0.25, false), 0.25).open, false);
});

test("the valve is locked until a prediction is placed, and when the reservoir is empty", () => {
  assert.equal(V.valveLocked("predict", false), true);
  assert.equal(V.valveLocked("ready", false), false);
  assert.equal(V.valveLocked("running", false), false);
  assert.equal(V.valveLocked("running", true), true);
});

test("ray and plane: the pointer's place on the handle's plane", () => {
  const hit = V.rayPlaneHit([0, 0, 5], [0.1, -0.2, -1], [0, 0, 0], [0, 0, 1]);
  near(hit[0], 0.5); near(hit[1], -1); near(hit[2], 0);
  assert.equal(V.rayPlaneHit([0, 0, 5], [1, 0, 0], [0, 0, 0], [0, 0, 1]), null);     // parallel
  assert.equal(V.rayPlaneHit([0, 0, 5], [0, 0, 1], [0, 0, 0], [0, 0, 1]), null);     // plane behind the ray
});

test("screen hit zone: near the arm or the knob, bigger for a finger", () => {
  const piv = [100, 100], knob = [150, 100];
  assert.equal(V.handleHit(125, 110, piv, knob, false), true);     // beside the arm
  assert.equal(V.handleHit(125, 130, piv, knob, false), false);
  assert.equal(V.handleHit(125, 130, piv, knob, true), true);      // a finger's zone is wider
  assert.equal(V.handleHit(172, 100, piv, knob, false), true);     // past the knob
  assert.equal(V.handleHit(300, 300, piv, knob, true), false);
  near(V.distToSegment2D(0, 0, 0, 0, 0, 0), 0);
});
