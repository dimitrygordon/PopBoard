// Plate Tectonics VR: pure input rules (grab math, detents, the time lever, the fossil piece). No three.js, node-testable.
// The pinch, fist, poke and grab rules are the shared Quest chassis from moving-front-tank/mft-vr.js, not a fork.
import { MAX_RATE, MAX_TIME, FIT_TOLERANCE } from "../pt-model.js";
import { dragToRate, DRAG_PER, rubberBand, snapRate } from "./pv-core.js";
export { Hysteresis, PokeTracker, wantsGrab, PINCH_ON, PINCH_OFF, FIST_ON, FIST_OFF, rayPlaneHit, fingerCurl } from "../../moving-front-tank/mft-vr.js";

/** Only controllers and the preview mouse use the far ray. A hand has none (its ray is hidden), so it never selects or hovers at range. */
export const farRayOk = (src) => !(src && src.handInput);
export const PLATE_W = 1.2;                 // diorama width, meters
export const PER_M = PLATE_W * DRAG_PER;    // 0.042 m of hand travel per cm/yr, the desktop mapping scaled to the diorama
export const GRAB_R = 0.12;                 // how close a grip must be to the right plate or its handle bar
export const LEVER = { len: 0.5, detentMyr: 10 };
export const PUZZLE = { size: 0.8, units: 100 };

/** Hand travel from the grab point (meters, x apart, z toward the viewer) to plate rates. Same rule as the desktop drag. */
export const handToRate = (vx0, vy0, dx, dz) => dragToRate(vx0, vy0, dx, dz, PER_M);
/** How far the right plate visibly follows the hand: 1:1 inside 0.36 m, rubber band beyond. */
export const plateFollow = (dx, dz) => ({ x: rubberBand(dx, -0.36, 0.36, 0.04), z: rubberBand(dz, -0.2, 0.2, 0.03) });
/** Haptic ticks: how many 0.5 cm/yr steps the rate crossed. */
export const rateTicks = (a, b) => Math.abs(Math.floor(b * 2 + 1e-9) - Math.floor(a * 2 + 1e-9));
/** Time lever: position along the lever (0..1) to time, step 0.1 Myr, clamped; snaps onto 10 Myr detents within 0.6 Myr. */
export function leverToTime(u) {
  let t = Math.round(Math.max(0, Math.min(1, u)) * MAX_TIME * 10) / 10;
  const d = Math.round(t / LEVER.detentMyr) * LEVER.detentMyr;
  if (Math.abs(t - d) <= 0.6) t = d;
  return t;
}
export const timeToLever = (t) => Math.max(0, Math.min(MAX_TIME, t)) / MAX_TIME;
export const detentsCrossed = (t0, t1) => Math.abs(Math.floor(t1 / LEVER.detentMyr + 1e-9) - Math.floor(t0 / LEVER.detentMyr + 1e-9));
/** Fossil table: meters of hand travel to puzzle units (100 units across 0.8 m). */
export const metersToUnits = (m) => m / PUZZLE.size * PUZZLE.units;
export const unitsToMeters = (u) => u / PUZZLE.units * PUZZLE.size;
export const fits = (x, y) => Math.hypot(x, y) <= FIT_TOLERANCE;
export { snapRate, MAX_RATE };

/** A held object keeps the offset it had at grab time, so it never jumps to the hand. */
export function grabOffset(objPos, handPos) { return [objPos[0] - handPos[0], objPos[1] - handPos[1], objPos[2] - handPos[2]]; }
export const follow = (handPos, off) => [handPos[0] + off[0], handPos[1] + off[1], handPos[2] + off[2]];

/** Two hands on the frame tilt the specimen; one hand turns it about y. View only, never model state. Clamped to 0..90 deg tilt. */
export function inspectAngles(yaw0, tilt0, dYaw, dTilt) { return { yaw: yaw0 + dYaw, tilt: Math.max(0, Math.min(Math.PI / 2, tilt0 + dTilt)) }; }
export const SPRING_BACK_MS = 5000;
