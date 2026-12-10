// Headset interaction helpers: no three.js here, so every rule can be tested in node.
// Covers the twist valve (angle from a hand or controller, flow from the angle, haptic ticks), pinch and fist
// detection for hand tracking, poke crossings for the table console, the console button grid, and the prompt steps.

export const VALVE_STOP = Math.PI / 2;     // handle swings 90 degrees, from pointing right (closed) to pointing down (open)
export const VALVE_DEAD = 0.2;             // below this fraction of the swing the valve stays shut (0.2 x 0.25 L/s = the 0.05 L/s minimum)
export const VALVE_QMAX = 0.25;            // L/s at the stop
export const TICK_DEG = 15;                // one haptic tick per 15 degrees of twist
export const PINCH_ON = 0.022, PINCH_OFF = 0.038;   // thumb tip to index tip, metres, with hysteresis
export const FIST_ON = 0.085, FIST_OFF = 0.115;     // mean fingertip distance to the wrist (metres)
export const GRAB_R = 0.09;                // how close the grip must be to the handle's knob to take hold

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Valve handle angle (radians, 0 = closed, -pi/2 = open) to the fraction of the swing, 0..1. */
export const fracFromAngle = (ang) => clamp(-ang / VALVE_STOP, 0, 1);
export const angleFromFrac = (f) => -clamp(f, 0, 1) * VALVE_STOP;
/** Fraction of the swing to the flow the valve passes: shut inside the dead zone, then linear up to 0.25 L/s. */
export function valveToFlow(frac) {
  const f = clamp(frac, 0, 1);
  if (f < VALVE_DEAD) return { open: false, Q: 0 };
  return { open: true, Q: +(f * VALVE_QMAX).toFixed(3) };
}
/** Number of 15 degree ticks the handle passed between two angles (the stops count as a tick). */
export function ticksCrossed(a0, a1) {
  const t = (a) => Math.floor(Math.abs(a) * 180 / Math.PI / TICK_DEG + 1e-9);
  return Math.abs(t(a1) - t(a0));
}
export const atStop = (ang) => ang <= -VALVE_STOP + 1e-6 || ang >= -1e-6;

/** Angle of a point around the valve pivot in the handle's plane (x right, y up): 0 = pointing right, -pi/2 = down. */
export function angleAround(px, py, pivotX, pivotY) { return Math.atan2(py - pivotY, px - pivotX); }

/** Twist tracking. Take hold at the knob, then the handle follows the hand's angle around the pivot. The hand's angle is
 *  unwrapped so a full circle never flips the handle, and the handle stops at closed and at open. */
export class ValveTwist {
  constructor() { this.active = false; this.angle = 0; this.prevHand = 0; this.handAcc = 0; this.handleAtGrab = 0; this.handAtGrab = 0; }
  grab(handAngle, valveAngle) {
    this.active = true; this.angle = valveAngle; this.prevHand = handAngle; this.handAcc = 0; this.handleAtGrab = valveAngle;
  }
  move(handAngle) {
    if (!this.active) return this.angle;
    this.handAcc += wrapAngle(handAngle - this.prevHand); this.prevHand = handAngle;
    // the handle follows the hand, but the hand's travel past a stop is forgotten so it unwinds at once
    const raw = this.handleAtGrab + this.handAcc;
    const clamped = clamp(raw, -VALVE_STOP, 0);
    this.handAcc += clamped - raw;
    this.angle = clamped; return this.angle;
  }
  release() { this.active = false; return this.angle; }
}

/** Pinch with hysteresis. update(thumbToIndexDistance) returns { on, started, ended }. */
export class Hysteresis {
  constructor(on, off) { this.onT = on; this.offT = off; this.on = false; }
  update(dist) {
    const was = this.on;
    if (!this.on && dist < this.onT) this.on = true; else if (this.on && dist > this.offT) this.on = false;
    return { on: this.on, started: this.on && !was, ended: !this.on && was };
  }
}
export const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
/** Mean distance from the four fingertips to the wrist, the closed-fist test. */
export function fingerCurl(wrist, tips) { return tips.reduce((s, t) => s + dist3(wrist, t), 0) / tips.length; }

/** A grab is a pinch, a fist, or a controller's grip (squeeze) button. */
export function wantsGrab({ squeeze, pinch, fist }) { return !!(squeeze || pinch || fist); }

/** Poke: a fingertip or controller tip pushes through the console face from the front (z > 0 to z <= PUSH). */
export const POKE_ARM = 0.02, POKE_PUSH = 0.006, POKE_COOLDOWN_MS = 350;
export function pokeCrossed(prevZ, z) { return prevZ != null && prevZ > POKE_ARM && z <= POKE_PUSH && z > -0.06; }
/** Per-finger poke state: the tip arms when it is more than 2 cm in front of the face, then presses when it pushes
 *  through to 6 mm. It must back off again before it can press a second time, so a slow poke works and a hover never does. */
export class PokeTracker {
  constructor() { this.armed = false; }
  update(z) {
    if (z > POKE_ARM) this.armed = true;
    if (z <= -0.06) this.armed = false;
    if (this.armed && z <= POKE_PUSH && z > -0.06) { this.armed = false; return true; }
    return false;
  }
  reset() { this.armed = false; }
}
export const pokeNear = (z) => z < 0.05 && z > -0.06;

// ---- table console ----
export const CON_W = 1024, CON_H = 380;
export const CONSOLE_BUTTONS = [
  { id: "cold", label: "Cold-front model", col: 0, row: 0 },
  { id: "warm", label: "Warm-front model", col: 1, row: 0 },
  { id: "replay", label: "Replay", col: 2, row: 0 },
  { id: "exag", label: "Vertical exaggeration", col: 0, row: 1, span: 2 },
  { id: "reset", label: "Reset", col: 2, row: 1 },
];
/** Pixel rectangle of a console button. */
export function consoleRect(b) {
  const pad = 22, gap = 18, w = (CON_W - 2 * pad - 2 * gap) / 3, top = 74, h = (CON_H - top - pad - gap) / 2;
  return { x: pad + b.col * (w + gap), y: top + b.row * (h + gap), w: w * (b.span || 1) + gap * ((b.span || 1) - 1), h };
}
export function consoleHit(px, py) {
  for (const b of CONSOLE_BUTTONS) { const r = consoleRect(b); if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return b.id; }
  return null;
}

// ---- step prompt (the floating arrow and label) ----
/** Which step the student is on. valveFrac is the physical handle position. */
export function promptStep({ stage, run }) {
  if (stage === "predict") return { id: "predict", text: "Make your prediction", target: "tank" };
  if (stage === "ready") return { id: "valve", text: "Twist the valve to open", target: "valve" };
  if (stage === "running") return run.open ? { id: "watch", text: "Watch the front", target: "front" } : { id: "valve", text: "Twist the valve to open", target: "valve" };
  return null;
}

// ---- on-screen valve (desktop and phone): the same handle, turned with a mouse or finger ----
// All of these are pure so the mapping and the sync rules can be tested in node.
/** Handle fraction (0..1) the valve should show for the current flow state. This is the one source of truth when nobody is
 *  holding the handle: it is derived from run.open and the inflow rate Q, so the panel button, the slider, a replay and the
 *  handle can never disagree. Shut = 0. Open = Q / 0.25 L/s, kept inside the live part of the swing (0.2 .. 1). */
export function flowToFrac(Q, open) {
  if (!open) return 0;
  return clamp(Q / VALVE_QMAX, VALVE_DEAD, 1);
}
/** A drag moved the handle to this fraction. Returns the valve state it asks for: open or shut, and the inflow rate.
 *  The rate follows the handle (rounded to 0.01 L/s like the slider). A slider set above 0.25 L/s is kept while the handle
 *  sits at its stop, because the stop cannot show more than 0.25. Inside the dead zone the rate is left as it was. */
export function dragToValve(frac, Q) {
  const f = valveToFlow(frac);
  if (!f.open) return { open: false, Q };
  if (clamp(frac, 0, 1) >= 1 && Q > VALVE_QMAX) return { open: true, Q };
  return { open: true, Q: +f.Q.toFixed(2) };
}
/** The valve cannot be turned before a prediction is placed, or when the reservoir is empty. */
export const valveLocked = (stage, empty) => stage === "predict" || !!empty;

/** Where a ray meets a plane (arrays of 3 numbers). null when the ray is parallel to it or the plane is behind the ray. */
export function rayPlaneHit(origin, dir, point, normal) {
  const dn = dir[0] * normal[0] + dir[1] * normal[1] + dir[2] * normal[2];
  if (Math.abs(dn) < 1e-6) return null;
  const t = ((point[0] - origin[0]) * normal[0] + (point[1] - origin[1]) * normal[1] + (point[2] - origin[2]) * normal[2]) / dn;
  if (t < 0) return null;
  return [origin[0] + dir[0] * t, origin[1] + dir[1] * t, origin[2] + dir[2] * t];
}
/** Distance in pixels from a point to the segment a-b (the handle's arm on screen). */
export function distToSegment2D(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  const t = l2 > 0 ? clamp(((px - ax) * dx + (py - ay) * dy) / l2, 0, 1) : 0;
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}
/** Screen hit test for the handle: near the arm, or a little further out around the knob. A finger gets a bigger zone. */
export function handleHit(px, py, pivot, knob, touch) {
  const r = touch ? 30 : 16;
  return distToSegment2D(px, py, pivot[0], pivot[1], knob[0], knob[1]) <= r || Math.hypot(px - knob[0], py - knob[1]) <= r + 8;
}
