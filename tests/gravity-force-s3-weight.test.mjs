// Gravity Force Lab VR, S3 Weigh Yourself Anywhere: "my weight" (enter your own Earth weight and step onto the pads)
// and "Use robot" (every reading is the 50 kg robot's). Dimitry, t507.
//   node --test tests/gravity-force-s3-weight.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import * as S from "../public/gravity-force/gf-scenes.js";
import { parseState, serializeState } from "../public/gravity-force/gf-state.js";
import { GF, surfaceG, weighN, lbText } from "../public/gravity-force/gf-sim.js";
import { rigTeleport, rigGlide, rigOrigin, readPads, RIG } from "../public/gravity-force/gf-xr.js";

const lab = (qs = "") => S.createLab(parseState(qs));
const near = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps * Math.max(1, Math.abs(b));
const stepOn = (L, w, dx = 0, dz = 0) => { const c = S.padCenter(w); S.s3MoveTo(L, c.x + dx, c.z + dz); };

test("my weight is the default in S3, and nothing about it is in the URL", () => {
  const L = lab("scene=weigh");
  assert.equal(L.url.who, "me"); assert.equal(L.s3.wt, null); assert.equal(L.s3.on, null);
  const m = S.s3Model(L);
  assert.equal(m.who, "me"); assert.equal(m.readout.main, "0 N"); assert.equal(m.readout.sub, "Set your weight first"); assert.equal(m.balance.main, "not set");
  assert.equal(m.lines[0], S.S3_TEXT.enter); assert.deepEqual(m.log.rows, []);
  S.act(L, "wt:set:150"); stepOn(L, "moon");
  const q = serializeState(L.url); assert.ok(!/150|68/.test(q), q); assert.ok(!/who=/.test(q), "default who is not written");
  assert.equal(serializeState(parseState("scene=weigh&who=robot")), "scene=weigh&who=robot");
  assert.equal(parseState("who=ghost").who, "me", "unknown who falls back");
});

test("weight math on every world: mass_kg = lb x 0.45359237, N = m g_world, lb = Earth lb x g_world / g_earth", () => {
  for (const lb of [40, 100, 150, 237, 450]) {
    const L = lab("scene=weigh&help=1"); assert.ok(S.act(L, "wt:set:" + lb));
    for (const w of S.SCENE_WORLDS) {
      stepOn(L, w); const m = S.s3Model(L); const kg = lb * 0.45359237;
      const r = S.myWeigh(w, lb);
      assert.ok(near(r.kg, kg)); assert.ok(near(r.n, kg * surfaceG(w))); assert.ok(near(r.n, weighN(w, kg)));
      assert.ok(near(r.lbf, lb * surfaceG(w) / surfaceG("earth")));
      assert.equal(m.spring.main, r.main); assert.equal(m.spring.sub, lbText(r.lbf).text); assert.equal(m.readout.main, r.main);
      assert.equal(m.balance.main, `${Math.round(kg)} kg`, "the balance shows the same mass on every world");
      assert.ok(near(m.eq.m1, kg), "the equation panel uses the student's mass");
      if (w === "earth") assert.equal(m.spring.sub, `about ${lb} lb`, "on Earth the scale gives back the weight they typed");
    }
  }
  // hand values for a 150 lb student (68.04 kg): Earth 668 N, Moon 111 N (about 25 lb), Mars 254 N (about 57 lb), Jupiter 1,690 N (about 379 lb), neutron star about 8.8 x 10^13 N
  const L = lab("scene=weigh"); S.act(L, "wt:set:150");
  const want = { earth: ["668 N", "about 150 lb"], moon: ["111 N", "about 25 lb"], mars: ["254 N", "about 57 lb"], jupiter: ["1,690 N", "about 379 lb"] };
  for (const [w, [n, l]] of Object.entries(want)) { stepOn(L, w); assert.deepEqual([S.s3Model(L).spring.main, S.s3Model(L).spring.sub], [n, l], w); }
  stepOn(L, "ns"); assert.match(S.s3Model(L).spring.main, /^about 8\.8 x 10\^13 N$/); assert.match(S.s3Model(L).spring.sub, /trillion pounds$/);
});

test("weight entry: typed values are clamped whole numbers, steppers start from 120 lb, kg works too", () => {
  assert.equal(S.clampWeight("", "lb"), null); assert.equal(S.clampWeight("abc", "lb"), null); assert.equal(S.clampWeight(NaN), null);
  assert.equal(S.clampWeight("10", "lb"), 40); assert.equal(S.clampWeight("999", "lb"), 450); assert.equal(S.clampWeight(" 150.6 ", "lb"), 151);
  assert.equal(S.clampWeight(300, "kg"), 204); assert.equal(S.clampWeight(5, "kg"), 18);
  const L = lab("scene=weigh");
  assert.equal(S.act(L, "wt:set:abc"), false); assert.equal(L.s3.wt, null);
  assert.ok(S.act(L, "wt:+1")); assert.equal(L.s3.wt, 121, "first press starts from 120 lb");
  S.act(L, "wt:+10"); assert.equal(L.s3.wt, 131); S.act(L, "wt:-10"); S.act(L, "wt:-1"); assert.equal(L.s3.wt, 120);
  S.act(L, "wt:set:445"); S.act(L, "wt:+10"); assert.equal(L.s3.wt, 450);
  let c = S.controlsFor(L); assert.ok(c.find((b) => b.id === "wt:+10").disabled); assert.ok(!c.find((b) => b.id === "wt:-10").disabled);
  S.act(L, "wt:set:150"); assert.ok(S.act(L, "unit:kg")); assert.equal(L.s3.unit, "kg"); assert.equal(L.s3.wt, 68);
  assert.ok(near(S.myBody(L.s3).kg, 68)); assert.ok(near(S.myBody(L.s3).earthLb, 68 / 0.45359237));
  c = S.controlsFor(L); assert.equal(c.find((b) => b.id === "wt:+1").label, "+1 kg"); assert.ok(c.some((b) => b.id === "unit:lb"));
  assert.match(S.s3Model(L).lines[0], /^Your mass: 68 kg, so your Earth weight is about 150 lb\.$/);
  S.act(L, "unit:lb"); assert.equal(L.s3.wt, 150);
  assert.ok(S.act(L, "wt:clear")); assert.equal(L.s3.wt, null);
});

test("stepping on and off the pads by XZ position (headset or walker), with hysteresis, keeps the recorded readings", () => {
  const L = lab("scene=weigh"); S.act(L, "wt:set:130");
  assert.equal(S.padUnder(0, 0), null, "the start spot is off every pad");
  for (const w of S.SCENE_WORLDS) { const c = S.padCenter(w); assert.equal(S.padUnder(c.x, c.z), w); assert.equal(S.padUnder(c.x + 0.26, c.z), w); assert.equal(S.padUnder(c.x + 0.28, c.z), null); }
  assert.equal(S.padUnder(S.padCenter("moon").x + 0.31, S.S3_Z, "moon"), "moon", "leaning out over the edge does not step off");
  assert.equal(S.padUnder((S.padCenter("moon").x + S.padCenter("mars").x) / 2, S.S3_Z), null, "between pads stands on neither");
  assert.ok(S.s3MoveTo(L, S.padCenter("moon").x + 0.1, S.S3_Z - 0.1)); assert.equal(L.s3.on, "moon"); assert.equal(L.url.world, "moon");
  assert.equal(S.s3MoveTo(L, S.padCenter("moon").x + 0.2, S.S3_Z), false, "small sway is not a new step");
  let m = S.s3Model(L); assert.equal(m.on, "moon"); assert.equal(m.readout.label, "Spring scale, Moon"); assert.equal(S.padLoad(L, "moon").who, "me");
  for (const w of S.SCENE_WORLDS) if (w !== "moon") assert.equal(S.padLoad(L, w), null, `${w} is empty`);
  assert.ok(S.s3MoveTo(L, S.padCenter("moon").x, S.S3_Z + 0.6)); assert.equal(L.s3.on, null);
  m = S.s3Model(L); assert.equal(m.readout.main, "0 N", "the live scale settles back to 0"); assert.equal(m.needleDeg, S.needleAngleDeg(0));
  assert.deepEqual(m.log.rows.map((r) => r.world), ["moon"], "the reading stays recorded");
  stepOn(L, "jupiter"); stepOn(L, "earth"); S.s3MoveTo(L, 0, 0);
  m = S.s3Model(L); assert.deepEqual(m.log.rows.map((r) => r.world), ["earth", "moon", "jupiter"], "recorded in pad order");
  assert.equal(m.log.title, "Your readings"); assert.equal(m.log.rows[0].sub, "about 130 lb");
  S.act(L, "wt:set:200"); assert.equal(S.s3Model(L).log.rows[0].sub, "about 200 lb", "readings follow the weight they entered");
  // a step before any weight is entered records nothing, and the pad reads 0
  const N = lab("scene=weigh"); stepOn(N, "mars"); assert.equal(S.padLoad(N, "mars"), null); assert.equal(S.s3Model(N).readout.sub, "Set your weight first");
  S.act(N, "wt:set:120"); assert.deepEqual(S.s3Model(N).log.rows.map((r) => r.world), ["mars"], "entering a weight while standing records that pad");
  // desktop walking stays in the room
  const D = lab("scene=weigh"); for (let i = 0; i < 100; i++) S.s3Walk(D, 0, -0.1); assert.equal(D.s3.pos.z, S.S3_WALK.minZ);
});

test("Step on buttons and Step off teleport onto the pad (desktop, phone and headset all use them)", () => {
  const L = lab("scene=weigh"); S.act(L, "wt:set:140");
  const ids = S.controlsFor(L).map((c) => c.id);
  for (const id of ["wt:-10", "wt:-1", "wt:+1", "wt:+10", "unit:kg", "who:robot", "world:earth", "world:ns", "stepoff"]) assert.ok(ids.includes(id), id);
  assert.ok(S.controlsFor(L).find((c) => c.id === "stepoff").disabled);
  assert.ok(S.act(L, "world:mars")); assert.equal(L.s3.on, "mars"); assert.deepEqual(L.s3.teleport, { x: S.padCenter("mars").x, z: S.S3_Z });
  assert.equal(S.controlsFor(L).find((c) => c.id === "world:mars").on, true);
  assert.ok(S.act(L, "stepoff")); assert.equal(L.s3.on, null); assert.ok(near(L.s3.teleport.z, S.S3_Z + S.S3_PAD.offZ));
  assert.equal(S.act(L, "stepoff"), false);
  S.act(L, "world:ns"); S.act(L, "reset"); assert.equal(L.s3.on, null); assert.equal(L.s3.wt, 140, "reset keeps the typed weight"); assert.equal(L.s3.teleport.home, true);
  assert.deepEqual(S.s3Model(L).log.rows, [], "reset clears the recorded readings");
});

test("Use robot replaces every scale reading with the robot's, and Use my weight switches them all back", () => {
  const L = lab("scene=weigh&help=1"); S.act(L, "wt:set:160"); stepOn(L, "moon"); stepOn(L, "earth");
  const mine = JSON.stringify(S.s3Model(L).log.rows);
  assert.ok(S.act(L, "who:robot")); assert.equal(L.url.who, "robot");
  let m = S.s3Model(L);
  assert.equal(m.who, "robot"); assert.equal(m.figure, "robot"); assert.equal(m.weight, null);
  assert.equal(m.balance.main, "50 kg"); assert.equal(m.readout.second.main, "50 kg"); assert.equal(m.readout.main, "491 N"); assert.equal(m.readout.sub, "about 110 lb");
  assert.equal(m.log.title, "Robot's readings"); assert.deepEqual(m.log.rows.map((r) => r.world), ["earth"]);
  assert.match(m.lines[0], /The 50 kg robot/);
  for (const w of S.SCENE_WORLDS) { const p = S.padLoad(L, w); if (w === "earth") assert.equal(p.who, "robot"); else assert.equal(p, null, w); }
  assert.ok(!/160|73 kg|about 25 lb/.test(JSON.stringify(m)), "no student number anywhere in Use robot");
  S.act(L, "world:jupiter"); S.act(L, "world:ns"); m = S.s3Model(L);
  assert.deepEqual(m.log.rows.map((r) => [r.world, r.main]), [["earth", "491 N"], ["jupiter", "1,240 N"], ["ns", "about 6.5 x 10^13 N"]]);
  assert.equal(L.s3.teleport, null, "moving the robot never moves the student");
  const ids = S.controlsFor(L).map((c) => c.id); assert.ok(ids.includes("who:me")); assert.ok(!ids.some((id) => /^wt:|^stepoff$|^who:robot$/.test(id)));
  assert.equal(S.controlsFor(L).find((c) => c.id === "world:ns").label, "Neutron star");
  // walking around in Use robot does not put the student on a scale
  stepOn(L, "mars"); assert.equal(S.padLoad(L, "mars"), null); assert.equal(L.url.world, "ns", "and the robot stays put");
  assert.ok(S.act(L, "who:me")); m = S.s3Model(L);
  assert.equal(m.who, "me"); assert.equal(m.log.title, "Your readings"); assert.equal(JSON.stringify(m.log.rows), mine);
  assert.ok(!/50 kg robot/.test(JSON.stringify(m.lines)));
  assert.equal(m.balance.main, "73 kg");
  // switching back to the robot shows the robot's own readings again, never the student's
  S.act(L, "who:robot"); assert.deepEqual(S.s3Model(L).log.rows.map((r) => r.world), ["earth", "jupiter", "ns"]);
});

test("the other scenes are untouched: no weight controls, no who in their models", () => {
  for (const sc of ["pull", "mass", "iss", "well"]) {
    const L = lab("scene=" + sc); const ids = S.controlsFor(L).map((c) => c.id);
    assert.ok(!ids.some((id) => /^(wt|who|unit|stepoff)/.test(id)), sc);
    const before = JSON.stringify([L.url, L.s3]); S.act(L, "who:robot"); S.act(L, "wt:+10"); S.act(L, "stepoff");
    assert.equal(JSON.stringify([L.url, L.s3]), before, `${sc}: S3 controls do nothing here`);
  }
});

test("headset walking: teleport lands the head on the pad, the right stick glides gently, the rig is a reference-space offset", () => {
  const head = { x: 0.3, z: -0.2 }; const t = S.padCenter("ns");
  const r = rigTeleport({ x: 0, z: 0 }, head, t); assert.ok(near(head.x + (r.x - 0), t.x)); assert.ok(near(head.z + (r.z - 0), t.z));
  const r2 = rigTeleport({ x: 0.5, z: 0.1 }, { x: 1.0, z: 0 }, S.padCenter("moon")); assert.ok(near(1.0 + r2.x - 0.5, S.padCenter("moon").x));
  assert.deepEqual(rigOrigin({ x: 1, z: -2 }), { x: -1, y: 0, z: 2, w: 1 });
  const still = { x: 0, z: 0 }; assert.equal(rigGlide(still, 0.1, -0.15, 0, 1), still, "dead zone");
  const fwd = rigGlide(still, 0, -1, 0, 1); assert.ok(near(fwd.x, 0, 1e-12) || Math.abs(fwd.x) < 1e-12); assert.ok(near(fwd.z, -RIG.glide), "stick up walks toward the pads (-Z)");
  const right = rigGlide(still, 1, 0, 0, 1); assert.ok(near(right.x, RIG.glide)); assert.ok(Math.abs(right.z) < 1e-12);
  const turned = rigGlide(still, 0, -1, -Math.PI / 2, 1); assert.ok(near(turned.x, RIG.glide)); assert.ok(Math.abs(turned.z) < 1e-9, "forward follows the head");
  const far = rigGlide({ x: 3.99, z: 0 }, 1, 0, 0, 1); assert.ok(Math.hypot(far.x, far.z) <= RIG.maxR + 1e-9);
  const ev = readPads([{ handedness: "right", gamepad: { buttons: [], axes: [0, 0, 0.4, -0.8] } }], {}); assert.equal(ev.stickX, 0.4); assert.equal(ev.stickY, -0.8);
  // every pad is in reach of the gentle glide from the start spot within a few seconds
  for (const w of S.SCENE_WORLDS) { const c = S.padCenter(w); assert.ok(Math.hypot(c.x, c.z) / RIG.glide < 3.5, w); }
});

test("S3 numbers come from gf-sim only: the 50 kg robot keeps the Tesla-checked values", () => {
  assert.equal(GF.travelerKg, 50);
  const want = { earth: "491 N", moon: "81 N", mars: "186 N", jupiter: "1,240 N", ns: "about 6.5 x 10^13 N" };
  for (const [w, n] of Object.entries(want)) assert.equal(S.robotWeigh(w).main, n, w);
});
