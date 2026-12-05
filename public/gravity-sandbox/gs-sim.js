// Split-World Gravity Sandbox VR: the sim (spec sections 3 and 7). Pure functions and plain data, no DOM, no three.js.
// Views read positions and ribbon points only; nothing here formats a number for a student.
//
// Model: each half has uniform g straight down and still air of density rho. Held objects are kinematic.
// Free objects feel F = m g + F_drag, F_drag = -0.5 rho C_d A |v| v. When an object's center crosses x = 0 the
// destination world's g and rho apply from the next substep; velocity is continuous. Fixed step SIM.dt with a
// backward-Euler drag step, which stays stable for the stiff feather at any throw speed (flag S1).
import { WORLDS, OBJECTS, TRAY_KINDS, SIM, RIG, CONTACT, RIBBON, ROOM } from "./gs-config.js";

export const SIDES = Object.freeze(["left", "right"]);
export const sideOf = (x) => (x < 0 ? "left" : "right");
const mir = (side, x) => (side === "left" ? -x : x);

/** Table layout (geometry, not physics): default seats match Angelo's tray empties; prepareTray can override them. */
export const TABLE_Z = (ROOM.tableNearZ + ROOM.tableFarZ) / 2;
export const SLOT_FILE = Object.freeze({ bowling: "bowling_ball", rock: "rock", hammer: "hammer", feather: "feather", wrench: "iss_wrench" });
const D2R = Math.PI / 180;
// Pre-GLB fallback only. Live seats and yaws come from the tray slot empties via prepareTray / setTraySlots (do not treat these as v2.1 constants).
// [x, y, z, yawDeg] in world space with the tray at the origin (top at 0.911 m, far edge at z = -0.31).
const SLOT_DEF = Object.freeze({
  bowling: { left: [-0.17, 0.995, 0.14, 0], right: [0.17, 0.995, 0.14, 0] },  // identity; v2.2 holes are baked into the mesh
  hammer: { left: [-0.52, 0.9098, 0.13, -90], right: [0.52, 0.9098, 0.13, 90] },  // yaw flipped 180 so the 39 cm Apollo hammer clears the bowling ball
  wrench: { left: [-0.20, 0.9062, -0.14, 90], right: [0.20, 0.9062, -0.14, -90] },
  rock: { left: [-0.43, 0.9242, -0.14, 0], right: [0.43, 0.9242, -0.14, 0] },
  feather: { left: [-0.64, 0.8994, -0.29 / 2, 90], right: [0.64, 0.8994, -0.29 / 2, -90] },
});
export function traySlot(side, kind) { const d = SLOT_DEF[kind][side]; return [d[0], d[1], d[2]]; }
export function trayYaw(side, kind) { return SLOT_DEF[kind][side][3] * D2R; }
/** Default rig anchors: origin on the far-edge mount at y = 0.900. Balls rest 0.175 m past the edge and 0.10 m up (1.00 m release height). */
export function defaultRigAnchors(side) {
  const cx = mir(side, 1.03), z = ROOM.tableFarZ, y0 = ROOM.rigMountY;
  return { restA: [cx - 0.06, y0 + 0.10, z - 0.175], restB: [cx + 0.06, y0 + 0.10, z - 0.175], dir: [0, 0, -1], button: [cx - 0.075, y0 + 0.079, z + 0.12], cradle: [cx, y0, z] };
}

const v3 = (a) => [a[0], a[1], a[2]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);

/** Fresh sandbox. state: { left, right, lock } from gs-state. calm: reduced motion (shorter ribbon life). */
export function createSandbox(state = {}, opts = {}) {
  const S = {
    t: 0, acc: 0, paused: false, calm: !!opts.calm,
    worlds: { left: WORLDS[state.left] ? state.left : "earth", right: WORLDS[state.right] ? state.right : "moon" },
    lock: new Set(state.lock || []), objects: [], rigs: {}, ribbons: [], events: [], nextRibbon: 1,
  };
  for (const side of SIDES) for (const kind of TRAY_KINDS) addObject(S, kind, side + ":" + kind, traySlot(side, kind), trayYaw(side, kind));
  for (const side of SIDES) setRigAnchors(S, side, defaultRigAnchors(side));
  return S;
}
function addObject(S, kind, id, slot, yaw = 0) {
  const o = { id, kind, r: OBJECTS[kind].r, slot: v3(slot), slotYaw: yaw, p: v3(slot), v: [0, 0, 0], held: null, resting: true, gone: 0, ribbon: null, lastSample: -1, touching: true };
  S.objects.push(o); return o;
}
/** Apply seats and yaws from a prepared tray (GLB empties). Resting free objects move to the new seats. */
export function setTraySlots(S, slots) {
  if (!slots) return false;
  for (const side of SIDES) for (const kind of TRAY_KINDS) {
    const s = slots[side] && slots[side][kind]; if (!s) continue;
    const o = objectById(S, side + ":" + kind); if (!o) continue;
    o.slot = v3(s.p); o.slotYaw = s.yaw ?? 0;
    if (o.resting && !o.held && !o.gone) o.p = v3(s.p);
  }
  return true;
}

export const objectById = (S, id) => S.objects.find((o) => o.id === id) || null;
export const ribbonLife = (S) => (S.calm ? RIBBON.lifeCalm : RIBBON.life);
export const worldAt = (S, x) => WORLDS[S.worlds[sideOf(x)]];

/** Rig anchors for a side (from the placeholder or Angelo's rig GLB). Rebuilds that rig's two balls at rest. */
export function setRigAnchors(S, side, a) {
  const old = S.rigs[side]; const anchors = { restA: v3(a.restA), restB: v3(a.restB), dir: normalize(a.dir), button: v3(a.button || defaultRigAnchors(side).button), cradle: v3(a.cradle || defaultRigAnchors(side).cradle) };
  if (old) { old.anchors = anchors; old.a.slot = v3(anchors.restA); old.b.slot = v3(anchors.restB); resetRig(S, side); return old; }
  const A = addObject(S, "labball", side + ":ballA", anchors.restA), B = addObject(S, "labball", side + ":ballB", anchors.restB);
  A.held = B.held = "rig"; S.rigs[side] = { side, anchors, a: A, b: B, armed: true }; return S.rigs[side];
}
function normalize(d) { const l = len(d) || 1; return [d[0] / l, d[1] / l, d[2] / l]; }

/** World Switcher. Returns false when that half is locked by the teacher preset or the world is unknown. */
export function setWorld(S, side, world) {
  if (!SIDES.includes(side) || !WORLDS[world] || S.lock.has(side)) return false;
  if (S.worlds[side] === world) return true;
  S.worlds[side] = world; for (const o of S.objects) if (!o.held && sideOf(o.p[0]) === side) o.resting = false;   // T8
  S.events.push({ type: "world", side, world }); return true;
}
export function cycleWorld(S, side, step) { const order = Object.keys(WORLDS); const i = order.indexOf(S.worlds[side]); return setWorld(S, side, order[(i + step + order.length) % order.length]); }

/** Grab: the object follows the hand and ignores gravity until release. Its open ribbon stops growing. */
export function grab(S, id, hand) {
  const o = objectById(S, id); if (!o || o.gone > 0 || (o.held && o.held !== "rig") || o.held === "rig") return false;
  o.held = hand; o.resting = false; closeRibbon(o); return true;
}
export function moveHeld(S, id, p) { const o = objectById(S, id); if (!o || !o.held || o.held === "rig") return false; o.p = v3(p); return true; }
/** Release with the measured hand or controller velocity (T10). A gentle drop is just a small v. */
export function release(S, id, v = [0, 0, 0]) {
  const o = objectById(S, id); if (!o || !o.held || o.held === "rig") return false;
  let vel = v3(v); const s = len(vel); if (!(s <= ROOM.maxThrow)) vel = s > 0 && Number.isFinite(s) ? vel.map((c) => (c * ROOM.maxThrow) / s) : [0, 0, 0];
  o.held = null; o.v = vel; o.resting = false; o.touching = false; openRibbon(S, o); return true;
}

/** Drop-vs-Launch: Ball A drops and Ball B launches along the rig direction in the same sim frame. No-op until reset. */
export function fireRig(S, side) {
  const R = S.rigs[side]; if (!R || !R.armed) return false;
  R.armed = false;
  for (const [o, vel] of [[R.a, [0, 0, 0]], [R.b, R.anchors.dir.map((c) => c * RIG.launchSpeed)]]) { o.held = null; o.p = v3(o.slot); o.v = vel; o.resting = false; o.touching = false; openRibbon(S, o); }
  S.events.push({ type: "rig", side }); return true;
}
export function resetRig(S, side) {
  const R = S.rigs[side]; if (!R) return false;
  for (const o of [R.a, R.b]) { o.held = "rig"; o.p = v3(o.slot); o.v = [0, 0, 0]; o.gone = 0; o.resting = true; closeRibbon(o); }
  R.armed = true; return true;
}
/** Reset icon: every free object back to its tray slot, all ribbons cleared, both rigs re-armed. Worlds unchanged. */
export function resetAll(S) {
  for (const o of S.objects) { if (o.held && o.held !== "rig") continue; if (o.kind === "labball") continue; o.p = v3(o.slot); o.v = [0, 0, 0]; o.gone = 0; o.resting = true; o.touching = true; o.ribbon = null; }
  for (const side of SIDES) resetRig(S, side);
  S.ribbons = []; S.events.push({ type: "reset" }); return true;
}
/** Contact radius from a delivered collider. Slot heights already include the seated origin, so only r is updated. */
export function setContactRadius(S, kind, r) {
  if (!(r > 0.001 && r < 0.5)) return false;
  for (const o of S.objects) if (o.kind === kind) o.r = r;
  return true;
}
export function setPaused(S, on) { S.paused = !!on; return S.paused; }

// ---------------- ribbons (spec 3.6, T9) ----------------
function openRibbon(S, o) {
  closeRibbon(o);
  const r = { id: S.nextRibbon++, kind: o.kind, pts: [], open: true, crossings: 0 };
  o.ribbon = r; S.ribbons.push(r); pushPoint(S, o, false);
  while (S.ribbons.length > RIBBON.maxRibbons) S.ribbons.shift();
}
function closeRibbon(o) { if (o.ribbon) o.ribbon.open = false; o.ribbon = null; }
function pushPoint(S, o, crossing) {
  const r = o.ribbon; if (!r) return; if (crossing) r.crossings++;
  r.pts.push({ p: v3(o.p), t: S.t, seg: r.crossings }); o.lastSample = S.t;
  if (r.pts.length > RIBBON.maxPoints) { const life = ribbonLife(S); r.pts = r.pts.filter((q) => S.t - q.t < life); if (r.pts.length > RIBBON.maxPoints) r.pts.splice(0, r.pts.length - RIBBON.maxPoints); }
}
/** Points still visible at time now: each sample lives exactly one ribbon life after it was drawn. */
export function livePoints(r, now, life = RIBBON.life) { return r.pts.filter((q) => now - q.t < life); }
/** Fade 1 to 0 over the ribbon life (views use the same formula in a shader). */
export const ribbonAlpha = (age, life = RIBBON.life) => Math.max(0, Math.min(1, 1 - age / life));
function pruneRibbons(S) { const life = ribbonLife(S); S.ribbons = S.ribbons.filter((r) => r.open || (r.pts.length && S.t - r.pts[r.pts.length - 1].t < life)); }

// ---------------- integration ----------------
/** Acceleration (m/s^2) on an object of this kind at velocity v in a world. Exported for tests and Tesla. */
export function accel(kind, world, v) {
  const O = OBJECTS[kind], W = typeof world === "string" ? WORLDS[world] : world; const c = (0.5 * W.rho * O.cd * O.a) / O.m; const s = len(v);
  return [-c * s * v[0], -W.g - c * s * v[1], -c * s * v[2]];
}
/** Earth-style terminal speed sqrt(2 m g / (rho C_d A)); Infinity in vacuum. Check value only, never displayed. */
export function terminalSpeed(kind, world) { const O = OBJECTS[kind], W = WORLDS[world]; return W.rho > 0 && W.g > 0 ? Math.sqrt((2 * O.m * W.g) / (W.rho * O.cd * O.a)) : Infinity; }

/** One fixed step for a free object: gravity, then an implicit drag step, then a trapezoid position update
 * (exact for constant acceleration). c = 0.5 rho C_d A / m. Returns [p1, v1]. */
export function integrateStep(p0, v0, g, c, dt) {
  const vg = [v0[0], v0[1] - g * dt, v0[2]]; const s = len(vg); const x = c * dt;
  // backward Euler for drag along vg: s1 (1 + c dt s1) = |vg|, so terminal speed is exactly sqrt(g / c)
  const s1 = x > 0 && s > 0 ? (2 * s) / (1 + Math.sqrt(1 + 4 * x * s)) : s; const k = s > 0 ? s1 / s : 1;
  const v1 = [vg[0] * k, vg[1] * k, vg[2] * k];
  return [[p0[0] + 0.5 * (v0[0] + v1[0]) * dt, p0[1] + 0.5 * (v0[1] + v1[1]) * dt, p0[2] + 0.5 * (v0[2] + v1[2]) * dt], v1];
}
export const dragFactor = (kind, W) => (0.5 * W.rho * OBJECTS[kind].cd * OBJECTS[kind].a) / OBJECTS[kind].m;

function supportY(S, o, x, z, prevBottom) {
  const onTable = Math.abs(x) <= ROOM.tableW / 2 && z <= ROOM.tableNearZ && z >= ROOM.tableFarZ && prevBottom >= ROOM.tableTop - 0.03;
  if (onTable) return ROOM.tableTop;
  if (S.worlds[sideOf(x)] === "jupiter") { const onDeck = Math.hypot(x, z) <= ROOM.jupiterDeckR; return onDeck ? 0 : -Infinity; }
  return 0;
}
function substep(S, o, dt) {
  const W = worldAt(S, o.p[0]);
  const v0 = o.v, p0 = o.p; const [p1, v1] = integrateStep(p0, v0, W.g, dragFactor(o.kind, W), dt);
  o.v = v1; o.p = p1; o.touching = false;
  // surfaces: damped, so objects settle (spec 7.3)
  const r = o.r; const floor = supportY(S, o, p1[0], p1[2], p0[1] - r);
  if (p1[1] - r < floor) { p1[1] = floor + r; if (v1[1] < 0) { v1[1] = -v1[1] * CONTACT.restitution[o.kind]; if (v1[1] < 0.35) v1[1] = 0; } o.touching = true; }
  if (S.worlds[sideOf(p1[0])] === "iss") {
    if (p1[1] + r > ROOM.issCeiling) { p1[1] = ROOM.issCeiling - r; if (v1[1] > 0) v1[1] *= -CONTACT.restitution[o.kind]; o.touching = true; }
    const xl = ROOM.issEndX - r; if (Math.abs(p1[0]) > xl) { p1[0] = Math.sign(p1[0]) * xl; v1[0] *= -CONTACT.restitution[o.kind]; o.touching = true; }
    const zl = ROOM.issWallZ - r; if (Math.abs(p1[2]) > zl) { p1[2] = Math.sign(p1[2]) * zl; v1[2] *= -CONTACT.restitution[o.kind]; o.touching = true; }
  }
  if (o.touching) {
    const f = Math.exp(-CONTACT.friction * dt); v1[0] *= f; v1[2] *= f; if (W.g === 0) v1[1] *= f;
    if (len(v1) < CONTACT.restSpeed) { o.v = [0, 0, 0]; o.resting = true; }
  }
  const crossed = (p0[0] < 0) !== (p1[0] < 0);
  if (o.ribbon) {
    if (crossed) { const f = p0[0] / (p0[0] - p1[0]); const keep = o.p; o.p = [0, p0[1] + (p1[1] - p0[1]) * f, p0[2] + (p1[2] - p0[2]) * f]; pushPoint(S, o, true); o.p = keep; }
    else if (S.t - o.lastSample >= 1 / RIBBON.hz - 1e-9) pushPoint(S, o, false);
    if (o.resting) { pushPoint(S, o, false); closeRibbon(o); }
  }
  if (crossed) S.events.push({ type: "cross", id: o.id, t: S.t, to: sideOf(p1[0]) });
  // out of the play volume: fade out, return to the tray slot after a short beat (ribbon keeps its own clock)
  if (Math.hypot(p1[0], p1[2] - TABLE_Z) > ROOM.respawnRadius || p1[1] < ROOM.respawnBelow) { closeRibbon(o); o.gone = ROOM.respawnDelay; o.v = [0, 0, 0]; }
}
/** Advance by a frame of dt seconds (fixed substeps). Paused: nothing moves and ribbons stop fading. */
export function step(S, frameDt) {
  if (S.paused) return 0;
  S.acc += Math.min(SIM.maxFrame, Math.max(0, frameDt)); let n = 0;
  while (S.acc >= SIM.dt - 1e-12) {
    S.acc -= SIM.dt; S.t += SIM.dt; n++;
    for (const o of S.objects) {
      if (o.gone > 0) { o.gone -= SIM.dt; if (o.gone <= 0) { o.gone = 0; o.p = v3(o.slot); o.v = [0, 0, 0]; o.resting = true; o.touching = true; if (o.kind === "labball") { o.held = "rig"; const R = S.rigs[o.id.split(":")[0]]; if (R && R.a.held === "rig" && R.b.held === "rig") R.armed = true; } } continue; }
      if (o.held) continue;
      // Stay on the tray empty even in zero-g. Contact against tableTop would otherwise lift a
      // pocketed origin (hammer COM is ~2 cm of contact radius below the oak) off its seat.
      // Objects at rest elsewhere (an ISS wall, the floor) still take a substep so contact flags stay honest.
      if (o.resting && o.touching && o.kind !== "labball" && nearSlot(o)) { o.p = v3(o.slot); o.v = [0, 0, 0]; continue; }
      if (o.resting && worldAt(S, o.p[0]).g > 0 && o.touching) { snapToSlot(o); continue; }
      substep(S, o, SIM.dt);
    }
  }
  pruneRibbons(S); return n;
}
function nearSlot(o) { return Math.hypot(o.p[0] - o.slot[0], o.p[1] - o.slot[1], o.p[2] - o.slot[2]) < 0.05; }
function snapToSlot(o) {
  if (o.kind === "labball" || Math.abs(o.p[1] - o.slot[1]) > 0.04) return;
  const dx = o.slot[0] - o.p[0], dz = o.slot[2] - o.p[2]; const d = Math.hypot(dx, dz);
  if (d > 1e-4 && d < ROOM.snapRadius) { o.p[0] += dx * 0.02; o.p[2] += dz * 0.02; }
}

/** Test helper: run a fresh single-object fall in one world. Returns floor contact time, interpolated within a step. */
export function fallTime(kind, world, h, v0 = [0, 0, 0], opts = {}) {
  const W = { ...WORLDS[world], ...(opts.noDrag ? { rho: 0 } : {}) }; const c = dragFactor(kind, W);
  let p = [0, h, 0], v = v3(v0), t = 0; const dt = opts.dt || SIM.dt;
  for (let i = 0; i < 1e6; i++) {
    const [p1, v1] = integrateStep(p, v, W.g, c, dt);
    if (p1[1] <= 0) { const f = p[1] / (p[1] - p1[1]); return { t: t + f * dt, x: p[0] + (p1[0] - p[0]) * f, z: p[2] + (p1[2] - p[2]) * f, v: v1 }; }
    p = p1; v = v1; t += dt; if (W.g === 0 && t > 60) return { t: Infinity, x: p[0], z: p[2], v };
  }
  return { t: Infinity };
}
