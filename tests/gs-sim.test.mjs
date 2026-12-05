// Split-World Gravity Sandbox VR: sim acceptance tests (teaching spec v1, section 8, T1 to T10 and T14).
// Expectations are derived from gs-config.js, so a Tesla pass that changes a constant does not need test edits.
//   node --test tests/gs-sim.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { WORLDS, OBJECTS, RIG, RIBBON, SIM, ROOM } from "../public/gravity-sandbox/gs-config.js";
import * as G from "../public/gravity-sandbox/gs-sim.js";
import { parseState } from "../public/gravity-sandbox/gs-state.js";

const near = (got, want, tol, msg) => assert.ok(Math.abs(got - want) <= tol, `${msg || ""} got ${got} want ${want} tol ${tol}`);
const DOWN = ["earth", "moon", "mars", "jupiter"];
const fresh = (qs = "") => G.createSandbox(parseState(qs));
const run = (S, sec) => { for (let i = 0; i < Math.round(sec / SIM.dt); i++) G.step(S, SIM.dt); };
/** Hold an object at p, then release with v (the sim's own grab path). */
function throwFrom(S, id, p, v) { assert.ok(G.grab(S, id, "test")); G.moveHeld(S, id, p); assert.ok(G.release(S, id, v)); return G.objectById(S, id); }

test("T1: no drag, drop from 1.00 m: fall time is sqrt(2h/g) in every world with a downward pull", () => {
  for (const w of DOWN) near(G.fallTime("labball", w, 1, [0, 0, 0], { noDrag: true }).t, Math.sqrt(2 / WORLDS[w].g), 1e-5, w);
});

test("T2: Drop-vs-Launch, no drag: both balls land together and the range is v t", () => {
  for (const w of DOWN) {
    const a = G.fallTime("labball", w, RIG.height, [0, 0, 0], { noDrag: true }), b = G.fallTime("labball", w, RIG.height, [0, 0, -RIG.launchSpeed], { noDrag: true });
    near(a.t, b.t, 1e-12, w); near(-b.z, RIG.launchSpeed * b.t, 1e-9, w);
  }
  // with the world's real drag the dense lab balls still read as the same instant (flag L1: under a millisecond)
  for (const w of DOWN) { const a = G.fallTime("labball", w, RIG.height), b = G.fallTime("labball", w, RIG.height, [0, 0, -RIG.launchSpeed]); near(a.t, b.t, 1e-3, w); }
});

test("T2 in the room: firing a rig releases both balls in one frame and they reach the floor together", () => {
  for (const w of DOWN) {
    const S = fresh("right=" + w); const R = S.rigs.right; assert.ok(G.fireRig(S, "right")); assert.equal(G.fireRig(S, "right"), false, "a second press does nothing until reset");
    assert.deepEqual(R.a.v, [0, 0, 0]); near(Math.hypot(...R.b.v), RIG.launchSpeed, 1e-12);
    let ta = null, tb = null; for (let i = 0; i < 2 / SIM.dt && (ta == null || tb == null); i++) { G.step(S, SIM.dt); if (ta == null && R.a.touching) ta = S.t; if (tb == null && R.b.touching) tb = S.t; }
    near(ta, tb, 2 * SIM.dt + 1e-9, w); near(ta, Math.sqrt(2 * (RIG.height - OBJECTS.labball.r) / WORLDS[w].g), 3 * SIM.dt, w);
    assert.ok(G.resetRig(S, "right") && R.armed && G.fireRig(S, "right"));
  }
});

test("T3: ISS half, released at rest, stays put", () => {
  const S = fresh("left=iss"); const o = throwFrom(S, "left:wrench", [-1, 1.4, -1.5], [0, 0, 0]); run(S, 5);
  near(o.p[1], 1.4, 1e-12); near(o.p[0], -1, 1e-12); assert.ok(!o.touching);
});

test("T4: ISS cabin, a 1 m/s push: both slow, the feather much faster than the wrench", () => {
  const S = fresh("left=iss"); const w = throwFrom(S, "left:wrench", [-1.5, 1.2, -0.3], [-1, 0, 0]); const f = throwFrom(S, "left:feather", [-1, 1.2, -0.3], [-1, 0, 0]);
  run(S, 1); const sw = Math.hypot(...w.v), sf = Math.hypot(...f.v);
  assert.ok(sw < 1 && sf < 1); assert.ok(sw > 0.9, "wrench coasts"); assert.ok(sf < 0.1, "feather puffs and stops"); assert.ok(sf < sw / 5);
});

test("T5: hammer and feather from 1.00 m on the Moon land together", () => {
  near(G.fallTime("hammer", "moon", 1).t, G.fallTime("feather", "moon", 1).t, 1e-12);
});

test("T6: on Earth the hammer lands first by a clear margin and the feather is near terminal speed", () => {
  const h = G.fallTime("hammer", "earth", 1), f = G.fallTime("feather", "earth", 1); const vt = G.terminalSpeed("feather", "earth");
  assert.ok(f.t > 2 * h.t, `${f.t} vs ${h.t}`); near(Math.abs(f.v[1]), vt, 0.02 * vt); assert.ok(vt > 0.5 && vt < 1.0, "F1 target feel 0.5 to 1.0 m/s");
});

test("J1 placeholder is honest: Jupiter's 1-bar deck is thinner than Earth air, so the feather falls faster there (TODO-J1)", () => {
  assert.equal(WORLDS.jupiter.todo, "J1"); assert.ok(WORLDS.jupiter.rho < WORLDS.earth.rho);
  assert.ok(G.fallTime("feather", "jupiter", 1).t < G.fallTime("feather", "earth", 1).t);
});

test("T7: a rock thrown from Earth into the Moon: velocity continuous at the seam, acceleration steps to Moon g, ribbon kinks", () => {
  const S = fresh(); const o = throwFrom(S, "left:rock", [-0.6, 1.4, -1.0], [3, 2, -1]);
  let prev = null, crossAt = null;
  for (let i = 0; i < 1 / SIM.dt; i++) { const p0 = o.p[0], v0 = [...o.v]; G.step(S, SIM.dt); if (p0 < 0 && o.p[0] >= 0) { crossAt = { before: v0, after: [...o.v] }; break; } prev = v0; }
  assert.ok(crossAt, "crossed"); near(Math.hypot(...crossAt.after) - Math.hypot(...crossAt.before), 0, 0.06, "no jump beyond one step of Earth g");
  const a0 = G.accel("rock", "earth", o.v), a1 = G.accel("rock", "moon", o.v);
  near(a1[1], -WORLDS.moon.g, 1e-12); assert.ok(a0[1] < -WORLDS.earth.g * 0.99); near(a1[0], 0, 1e-12, "no drag on the Moon side");
  const vy0 = o.v[1]; G.step(S, 0.1); near(o.v[1], vy0 - WORLDS.moon.g * 0.1, 2e-3, "Moon g after the seam");
  assert.ok(o.ribbon.crossings === 1 && o.ribbon.pts.some((q) => q.seg === 1 && q.p[0] === 0), "a ribbon point sits on the seam with the shifted tint");
});

test("T8: a world switch under a free object updates g and rho at once", () => {
  const S = fresh("right=earth"); const f = throwFrom(S, "right:feather", [0.6, 2.2, -1.5], [0, 0, 0]); run(S, 1);
  const vEarth = f.v[1]; near(Math.abs(vEarth), G.terminalSpeed("feather", "earth"), 0.05);
  assert.ok(G.setWorld(S, "right", "moon")); run(S, 0.25); near(f.v[1], vEarth - WORLDS.moon.g * 0.25, 1e-6, "pure Moon g, no drag");
  const iss = fresh("left=earth"); const w = throwFrom(iss, "left:wrench", [-1, 1.8, -1.5], [0, 0, 0]); run(iss, 0.05); G.setWorld(iss, "left", "iss"); const vy = w.v[1]; run(iss, 0.5); assert.ok(Math.abs(w.v[1]) < Math.abs(vy), "falling stops pulling on the station side");
});

test("T9: every ribbon sample is gone one ribbon life after it was drawn, pause freezes the fade, Reset clears all", () => {
  assert.equal(RIBBON.life, 30);
  const S = fresh("right=iss"); const o = throwFrom(S, "right:wrench", [1, 1.2, -0.4], [0, 0, -0.3]);
  run(S, 1); const r = o.ribbon; const first = r.pts[0].t; assert.ok(r.pts.length >= 25 && r.pts.length <= 35, "about 30 Hz");
  assert.ok(G.livePoints(r, first + 29.99).length > 0); assert.equal(G.livePoints(r, first + 30).filter((q) => q.t === first).length, 0);
  near(G.ribbonAlpha(15), 0.5, 1e-12); assert.equal(G.ribbonAlpha(30), 0);
  G.setPaused(S, true); const t = S.t; G.step(S, 5); assert.equal(S.t, t); G.setPaused(S, false);
  const E = fresh(); throwFrom(E, "left:rock", [-0.6, 1.2, -1], [0, 1, -2]); run(E, 3); assert.equal(E.ribbons.length, 1); run(E, 30); assert.equal(E.ribbons.length, 0, "a landed throw clears itself");
  G.resetAll(S); assert.equal(S.ribbons.length, 0); assert.deepEqual(o.p, o.slot);
  assert.equal(G.createSandbox({}, { calm: true }).calm, true); assert.ok(RIBBON.lifeCalm < RIBBON.life);
});

test("T10: release keeps the measured hand velocity in the first sim step", () => {
  for (const kind of ["rock", "bowling", "hammer", "wrench"]) {
    const S = fresh(); const v = [1.2, 2.5, -4]; const o = throwFrom(S, "left:" + kind, [-0.5, 1.3, -1], v); G.step(S, SIM.dt);
    for (let k = 0; k < 3; k++) near(o.v[k], v[k] + (k === 1 ? -WORLDS.earth.g * SIM.dt : 0), 2e-3 * Math.max(1, Math.abs(v[k])), kind + " axis " + k);
  }
  const S = fresh(); const o = throwFrom(S, "left:rock", [-0.5, 1.3, -1], [1e4, 0, 0]); near(Math.hypot(...o.v), ROOM.maxThrow, 1e-9, "tracking glitch capped");
  const n = throwFrom(S, "right:rock", [0.5, 1.3, -1], [NaN, 0, 0]); assert.deepEqual(n.v, [0, 0, 0]);
});

test("T14: a fresh load is Earth on the left and the Moon on the right; locks hold", () => {
  const S = fresh(); assert.deepEqual(S.worlds, { left: "earth", right: "moon" });
  const L = fresh("left=iss&right=earth&lock=left"); assert.equal(G.setWorld(L, "left", "moon"), false); assert.equal(L.worlds.left, "iss"); assert.ok(G.setWorld(L, "right", "mars"));
  assert.equal(S.objects.filter((o) => o.kind !== "labball").length, 10, "two of each tray object"); assert.equal(S.objects.filter((o) => o.kind === "labball").length, 4);
});

test("objects settle on the table and floor, leave the volume and come back to their slot after a beat", () => {
  const S = fresh(); run(S, 1); for (const o of S.objects) if (o.kind !== "labball") near(o.p[1], o.slot[1], 1e-9, o.id);
  const o = throwFrom(S, "left:rock", [-0.5, 1.2, -1], [0, 4, -14]); for (let i = 0; i < 4 / SIM.dt && !(o.gone > 0); i++) G.step(S, SIM.dt); assert.ok(o.gone > 0, "out of the play volume");
  run(S, ROOM.respawnDelay + 0.05); assert.equal(o.gone, 0); assert.deepEqual(o.p, o.slot);
  const f = throwFrom(S, "right:bowling", [1.5, 0.5, -2], [0, 0, 0]); run(S, 3); assert.ok(f.resting); near(f.p[1], f.r, 1e-9); assert.ok(!f.ribbon, "ribbon closed at rest");
  const J = fresh("right=jupiter"); const j = throwFrom(J, "right:rock", [4.8, 1, -1], [4, 1, 0]); run(J, 3); assert.ok(j.gone > 0 || j.p[1] === j.slot[1], "no ground off the Jupiter deck");
});

test("ISS: tray props stay on their slot empties; a pocket contact radius must not lift them", () => {
  const S = fresh("left=iss&right=iss");
  // hammer / wrench / rock contact is a few centimetres; bowling is the ball radius
  assert.ok(G.setContactRadius(S, "hammer", 0.0202));
  assert.ok(G.setContactRadius(S, "wrench", 0.016));
  assert.ok(G.setContactRadius(S, "rock", 0.037));
  assert.ok(G.setContactRadius(S, "bowling", 0.108));
  assert.ok(G.setContactRadius(S, "feather", 0.012));
  run(S, 1);
  for (const o of S.objects) {
    if (o.kind === "labball") continue;
    for (let i = 0; i < 3; i++) near(o.p[i], o.slot[i], 1e-12, o.id + " axis " + i);
    assert.equal(o.resting, true, o.id + " still seated");
  }
});
