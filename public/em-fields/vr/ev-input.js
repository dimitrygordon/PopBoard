// E&M Fields VR: pure input rules (knob twist, detents, bin removal, limits). No three.js, node-testable.
// The pinch, fist, poke and grab rules are the shared Quest chassis from moving-front-tank/mft-vr.js, not a fork.
import { STEPS } from "../emfields-physics.js";
import { MAX_CHARGES, MAX_WIRES } from "./ev-core.js";
/** Hands have no visible far ray: their target ray must never select, hover or block anything. Controllers keep the far ray. */
export const farRayOk = (src) => !(src && (src.hand || src.handInput));
export { Hysteresis, PokeTracker, wantsGrab, PINCH_ON, PINCH_OFF, FIST_ON, FIST_OFF, rayPlaneHit, wrapAngle } from "../../moving-front-tank/mft-vr.js";
export { inBin, clampToView, clampZ } from "./ev-geom.js";

export const KNOB_SWEEP = 270 * Math.PI / 180;      // a knob turns 270 degrees end to end
export const KNOB_DETENT = 10;                       // haptic tick every 10 of the 200 slider steps
export const GRAB_R = 0.06;                          // grip within 6 cm of a part to take hold of it
export const knobStepFromAngle = (a) => Math.max(0, Math.min(STEPS, Math.round(a / KNOB_SWEEP * STEPS)));
export const knobAngleFromStep = (s) => Math.max(0, Math.min(STEPS, s)) / STEPS * KNOB_SWEEP;
export const detentsCrossed = (a, b) => Math.abs(Math.floor(b / KNOB_DETENT + 1e-9) - Math.floor(a / KNOB_DETENT + 1e-9));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Twist a knob with the hand's roll. Deltas are unwrapped frame to frame, so crossing +-180 degrees of hand roll never
 *  flips the value, and the knob clamps at both ends (no wrap from 0 to 200). */
export class KnobTwist {
  constructor(step0, roll0) { this.angle = knobAngleFromStep(step0); this.last = roll0; this.step = Math.round(step0); }
  update(roll) {
    const d = wrap(roll - this.last); this.last = roll;
    this.angle = Math.max(0, Math.min(KNOB_SWEEP, this.angle + d));
    const prev = this.step; this.step = knobStepFromAngle(this.angle);
    return { step: this.step, ticks: detentsCrossed(prev, this.step), atStop: this.angle <= 0 || this.angle >= KNOB_SWEEP };
  }
}
export const canAddCharge = (list) => list.length < MAX_CHARGES;
export const canAddWire = (list) => list.length < MAX_WIRES;
/** A held part keeps the offset it had at grab time, so it never jumps to the hand. */
export const grabOffset = (obj, hand) => [obj[0] - hand[0], obj[1] - hand[1], obj[2] - hand[2]];
export const follow = (hand, off) => [hand[0] + off[0], hand[1] + off[1], hand[2] + off[2]];
/** Drags retrace at most 20 times a second. */
export const RETRACE_MS = 50;
export const shouldRetrace = (now, last) => now - last >= RETRACE_MS;
