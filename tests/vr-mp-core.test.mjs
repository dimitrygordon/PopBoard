// Class Session core (public/vr-mp/vr-mp-core.js): state machine, grouping, proximity clustering, calibration, labels,
// pose packing, write coalescing, payload caps, passthrough policy and the 2SOC invariants. Pure node tests.
import test from "node:test";
import assert from "node:assert/strict";
import * as M from "../public/vr-mp/vr-mp-core.js";

const live = (over = {}) => ({ ...M.newSession({ moduleId: "ripple-tank", hostUid: "T", now: 1000 }), ...over });

test("state machine: legal transitions and their patches", () => {
  const s = live();
  assert.equal(s.phase, "stage"); assert.equal(s.ctl, "demo"); assert.equal(s.passthroughForced, false); assert.equal(s.autoPassthroughOnPairing, true);
  const p = M.transition(s, "sendToPods", { now: 5 }); assert.deepEqual([p.phase, p.podsEpoch, p.frozen], ["pods", 1, false]);
  assert.equal(M.transition({ ...s, phase: "pods" }, "pullBack").phase, "debrief");
  assert.equal(M.transition({ ...s, phase: "debrief" }, "resumePods").phase, "pods");
  assert.equal(M.transition({ ...s, phase: "pods" }, "backToStage").phase, "stage");
  assert.deepEqual(M.transition(s, "setCtl", { ctl: "copilot", studentId: "sA" }), { ctl: "copilot", copilotStudentId: "sA" });
  assert.deepEqual(M.transition(s, "setCtl", { ctl: "demo" }), { ctl: "demo", copilotStudentId: "" });
  const pz = M.transition(s, "panic", { on: true, now: 9 }); assert.equal(pz.frozen, true); assert.equal(pz.panic.on, true);
  const sp = M.transition({ ...s, phase: "debrief" }, "spotlight", { podId: "pod-2", now: 0 }); assert.equal(sp.spotlightUntil, 300000);
  const e = M.transition(s, "end"); assert.equal(e.status, "ended"); assert.equal(e.pairing.on, false);
});
test("state machine: illegal transitions throw", () => {
  const s = live();
  assert.throws(() => M.transition(s, "pullBack"), /not allowed in stage/);
  assert.throws(() => M.transition({ ...s, phase: "pods" }, "setCtl", { ctl: "demo" }), /not allowed/);
  assert.throws(() => M.transition(s, "setCtl", { ctl: "copilot" }), /needs a student/);
  assert.throws(() => M.transition(s, "setCtl", { ctl: "chaos" }), /bad ctl/);
  assert.throws(() => M.transition({ ...s, status: "ended" }, "sendToPods"), /not live/);
});
test("pair-up forces Class Passthrough on and Lock restores the teacher's previous choice", () => {
  const s = live({ passthroughForced: false });
  const on = M.transition(s, "pairingOn", { radiusM: 9, maxSize: 2, now: 50 });
  assert.equal(on.pairing.on, true); assert.equal(on.pairing.radiusM, 3); assert.equal(on.pairing.maxSize, 2);
  assert.equal(on.passthroughForced, true); assert.equal(on.passthroughBeforePairing, false);
  const lock = M.transition({ ...s, ...on }, "lockProximity", { now: 60 });
  assert.equal(lock.phase, "pods"); assert.equal(lock.pairing.on, false); assert.equal(lock.pairing.lockedAt, 60); assert.equal(lock.passthroughForced, false);
  const off = M.transition({ ...s, ...M.transition({ ...s, passthroughForced: true }, "pairingOn") }, "pairingOff");
  assert.equal(off.passthroughForced, true);
  const noAuto = M.transition(live({ autoPassthroughOnPairing: false }), "pairingOn"); assert.equal("passthroughForced" in noAuto, false);
});

const ids = (n) => Array.from({ length: n }, (_, i) => "s" + String(i + 1).padStart(2, "0"));
const flat = (g) => g.flat().sort();
test("grouping: individual, pairs (odd -> trio), groups of N balanced, seeded and complete", () => {
  assert.deepEqual(M.groupIndividual(["a", "b"]), [["a"], ["b"]]);
  const p = M.groupPairs(ids(7), 3); assert.deepEqual(p.map((g) => g.length).sort(), [2, 2, 3]); assert.deepEqual(flat(p), ids(7));
  assert.deepEqual(M.groupPairs(ids(7), 3), p, "seeded");
  assert.deepEqual(M.groupPairs(["x"]), [["x"]]);
  for (const [n, N] of [[10, 3], [7, 3], [5, 4], [2, 6], [13, 4]]) {
    const g = M.groupOfN(ids(n), N, 1), sz = g.map((x) => x.length);
    assert.deepEqual(flat(g), ids(n)); assert.ok(Math.max(...sz) - Math.min(...sz) <= 1, n + "/" + N); assert.ok(n === 1 || Math.min(...sz) >= 2);
  }
});
test("grouping: seat neighbors pair nearest seats; seatless students still land somewhere", () => {
  const seats = [{ x: 0, y: 0, studentId: "a" }, { x: 1, y: 0, studentId: "b" }, { x: 9, y: 9, studentId: "c" }, { x: 10, y: 9, studentId: "d" }, { x: 5, y: 5, studentId: "e" }];
  const g = M.groupSeatNeighbors(["a", "b", "c", "d", "e", "f"], seats, 2, 1);
  assert.deepEqual(flat(g), ["a", "b", "c", "d", "e", "f"]);
  assert.ok(g.some((x) => x.includes("a") && x.includes("b"))); assert.ok(g.some((x) => x.includes("c") && x.includes("d")));
});
test("clusterByProximity: obvious pairs, chain with and without the cap, ties, lone students, exact radius", () => {
  const P = (id, x, z) => ({ id, x, z });
  const two = M.clusterByProximity([P("A", 0, 0), P("B", 110, 40), P("C", 700, 500), P("D", 760, 470)], { radiusCm: 180 });
  assert.deepEqual(two.map((c) => c.memberIds), [["A", "B"], ["C", "D"]]);
  const chain = [P("a", 0, 0), P("b", 150, 0), P("c", 300, 0), P("d", 450, 0)];
  assert.equal(M.clusterByProximity(chain, { radiusCm: 180 }).length, 1);
  const capped = M.clusterByProximity(chain, { radiusCm: 180, maxSize: 2 });
  assert.ok(capped.every((c) => c.size <= 2)); assert.deepEqual(capped.flatMap((c) => c.memberIds).sort(), ["a", "b", "c", "d"]);
  assert.ok(capped.some((c) => c.capped));
  const cap2 = M.clusterByProximity([P("S1", 0, 0), P("S2", 110, 40), P("S6", 80, 10)], { radiusCm: 180, maxSize: 2 });
  assert.ok(cap2.every((c) => c.size <= 2)); assert.ok(cap2.some((c) => c.alone));
  const tie = M.clusterByProximity([P("m", 0, 0), P("l", -100, 0), P("r", 100, 0)], { radiusCm: 120, maxSize: 2 });
  assert.deepEqual(tie, M.clusterByProximity([P("r", 100, 0), P("l", -100, 0), P("m", 0, 0)], { radiusCm: 120, maxSize: 2 }), "order independent");
  const lone = M.clusterByProximity([P("x", 0, 0), P("y", 1000, 0)], { radiusCm: 180 }); assert.ok(lone.every((c) => c.alone));
  assert.equal(M.clusterByProximity([P("x", 0, 0), P("y", 180, 0)], { radiusCm: 180 }).length, 1, "exactly at the radius joins");
});
test("clusterByProximity: 30 random points, every id exactly once, idempotent, cap respected", () => {
  const r = M.rng(42), pts = Array.from({ length: 30 }, (_, i) => ({ id: "p" + i, x: Math.round(r() * 800 - 400), z: Math.round(r() * 1000) }));
  for (const maxSize of [null, 2, 3, 4]) {
    const c = M.clusterByProximity(pts, { radiusCm: 180, maxSize });
    assert.deepEqual(c.flatMap((x) => x.memberIds).sort(), pts.map((p) => p.id).sort());
    if (maxSize) assert.ok(c.every((x) => x.size <= maxSize));
    assert.deepEqual(M.clusterByProximity(pts, { radiusCm: 180, maxSize }), c);
  }
});
test("proximity plan: clusters + unplaced -> pods formedBy proximity, alone students solo", () => {
  const plan = M.proximityPlan([{ memberIds: ["A", "B"] }, { memberIds: ["C"] }], ["E"], { state: '{"f":5}', epoch: 2 });
  assert.equal(plan.pods.length, 3); assert.ok(plan.pods.every((p) => p.formedBy === "proximity" && p.studentPassthroughAllowed === true && p.s === '{"f":5}'));
  assert.equal(plan.assigns.A.role, "driver"); assert.equal(plan.assigns.B.role, "observer"); assert.equal(plan.assigns.E.role, "solo");
  assert.equal(plan.pods[0].baton, "A");
});
test("calibration: translate, rotate 90 and 180 degrees, round trip, anchor offset", () => {
  const close = (a, b) => assert.ok(Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6, JSON.stringify([a, b]));
  const c0 = M.calibrate({ x: 1, z: 2 }, 0, { x: 300, z: 400 });
  close(M.toClassroom(c0, { x: 1, z: 2 }), { x: 300, z: 400 });
  close(M.toClassroom(c0, { x: 2, z: 2 }), { x: 400, z: 400 });
  for (const yaw of [Math.PI / 2, Math.PI, -0.7]) {
    const c = M.calibrate({ x: -0.5, z: 0.25 }, yaw, { x: 10, z: 150 }), p = { x: 1.3, z: -2.1 };
    close(M.fromClassroom(c, M.toClassroom(c, p)), p);
  }
  const c90 = M.calibrate({ x: 0, z: 0 }, Math.PI / 2); // facing -X in the headset frame = the board
  close(M.toClassroom(c90, { x: -1, z: 0 }), { x: 0, z: -100 });
});
test("labels: First, First + Initial (single token too), Alias; Stage and Spotlight always use the alias", () => {
  assert.equal(M.displayLabel("ava kim", "first"), "Ava");
  assert.equal(M.displayLabel("ava kim", "initial"), "Ava K.");
  assert.equal(M.displayLabel("zed", "initial"), "Zed");
  assert.match(M.displayLabel("ava kim", "alias", "sA"), /^[A-Z][a-z]+ [A-Z][a-z]+$/);
  assert.equal(M.labelFor("stage", "ava kim", "first", "sA"), M.aliasFor("sA"));
  assert.equal(M.labelFor("pod", "ava kim", "first", "sA"), "Ava");
});
test("pose: 24 bytes -> 32 base64 chars, round trip within 1 mm / 1.5 degrees; deadband", () => {
  const p = { head: [0.123, 1.6, -0.75], rot: [0.5, -0.2, 0.05], rh: [0.2, -0.3, -0.25], lh: [-0.2, -0.31, -0.2], flags: 5, react: 2 };
  const s = M.packPose(p); assert.equal(s.length, 32);
  const u = M.unpackPose(s);
  p.head.forEach((v, i) => assert.ok(Math.abs(u.head[i] - v) <= 0.001));
  p.rot.forEach((v, i) => assert.ok(Math.abs(u.rot[i] - v) <= 0.03));
  assert.equal(u.flags, 5); assert.equal(u.react, 2);
  assert.equal(M.poseMoved(u, { ...u, head: [u.head[0] + 0.02, u.head[1], u.head[2]] }), false);
  assert.equal(M.poseMoved(u, { ...u, head: [u.head[0] + 0.04, u.head[1], u.head[2]] }), true);
  assert.equal(M.poseMoved(u, { ...u, rot: [u.rot[0] + 0.1, u.rot[1], u.rot[2]] }), true);
});
test("coalescer: leading + trailing, at most one write per second, immediate on flush", () => {
  let t = 0; const sent = [], timers = [];
  const c = M.createCoalescer((v) => sent.push(v), { minMs: 1000, now: () => t, timer: (fn, ms) => { timers.push({ fn, at: t + ms }); return timers.length; }, clear: () => {} });
  c.push(1); assert.deepEqual(sent, [1]);
  t = 100; c.push(2); t = 200; c.push(3); assert.deepEqual(sent, [1]);
  t = 1000; timers.shift().fn(); assert.deepEqual(sent, [1, 3]);
  t = 1100; c.push(4); c.flush(); assert.deepEqual(sent, [1, 3, 4]);
});
test("payload safety: private keys dropped, nested arrays rejected, 6000-char cap", () => {
  assert.equal(M.encodeState({ f: 5, who: "me" }, ["who"]), '{"f":5}');
  assert.throws(() => M.encodeState({ g: [[1]] }), /nested/);
  assert.throws(() => M.encodeState({ s: "x".repeat(6001) }), /6000/);
  assert.equal(M.decodeState("[1]"), null); assert.deepEqual(M.decodeState('{"a":1}'), { a: 1 });
  assert.equal(M.eventsAppend(Array.from({ length: 8 }, (_, i) => i), 8).length, 8);
});
test("passthrough policy truth table: unsupported, forced wins, pod disallow, free choice", () => {
  assert.deepEqual(M.passthroughPolicy({ supported: false, forced: true }), { on: false, locked: true, reason: "Passthrough unavailable on this device" });
  assert.equal(M.passthroughPolicy({ supported: true, forced: true, podAllowed: false, choice: false }).on, true);
  assert.equal(M.passthroughPolicy({ supported: true, forced: true }).reason, "Teacher turned on Class Passthrough");
  assert.deepEqual(M.passthroughPolicy({ supported: true, podAllowed: false, choice: true }), { on: false, locked: true, reason: "Your teacher has passthrough set for the class" });
  assert.deepEqual(M.passthroughPolicy({ supported: true, choice: true }), { on: true, locked: false, reason: "" });
});
test("2SOC 1: posXZ is never null (omitted or two clamped ints); pins is always a list of <= 3", () => {
  assert.equal("posXZ" in M.joinedPayload({ ts: 1, posXZ: null }), false);
  assert.equal("posXZ" in M.joinedPayload({ ts: 1, posXZ: undefined }), false);
  assert.equal("posXZ" in M.presencePayload({ ts: 1, posXZ: [NaN, 3] }), false);
  assert.deepEqual(M.joinedPayload({ ts: 1, posXZ: [9999.6, -12.4] }).posXZ, [5000, -12]);
  assert.deepEqual(M.presencePayload({ ts: 1, pins: null }).pins, []);
  assert.equal(M.presencePayload({ ts: 1, pins: [1, 2, 3, 4, 5].map((n) => ({ pos: [n, 0, 0], note: n })) }).pins.length, 3);
  assert.deepEqual(M.presencePayload({ ts: 1, pins: [1, 2, 3] }).pins, [], "malformed pins are dropped, never sent");
});
test("2SOC 3: Drop In shows Teacher is driving without any baton change", () => {
  const pod = { members: ["sA", "sB"], baton: "sA" };
  assert.equal(M.drivingLabel(pod, true), "Teacher is driving");
  assert.equal(pod.baton, "sA");
  const sess = live({ phase: "pods" });
  assert.deepEqual(M.studentMode(sess, { me: "sA", pod, teacherPresent: true }).locked, true);
  assert.equal(M.studentMode(sess, { me: "sA", pod, teacherPresent: false }).write, "pod");
});
test("student mode: Demo Lock, Co-Pilot, Open Lab, Pair-up, Freeze, Observer, Free-for-All, solo, lobby", () => {
  const s = live();
  assert.equal(M.studentMode(s, { me: "sA" }).locked, true);
  assert.equal(M.studentMode({ ...s, ctl: "copilot", copilotStudentId: "sA" }, { me: "sA" }).write, "stage");
  assert.equal(M.studentMode({ ...s, ctl: "copilot", copilotStudentId: "sA" }, { me: "sB" }).locked, true);
  assert.equal(M.studentMode({ ...s, ctl: "open" }, { me: "sB" }).follow, "chip");
  assert.match(M.studentMode({ ...s, pairing: { on: true } }, { me: "sB" }).banner, /partner/);
  assert.equal(M.studentMode({ ...s, panic: { on: true } }, { me: "sB" }).banner, "Eyes up. Teacher is talking.");
  const pods = { ...s, phase: "pods" }, pod = { members: ["sA", "sB"], baton: "sA" };
  assert.equal(M.studentMode(pods, { me: "sB", pod }).locked, true);
  assert.equal(M.studentMode({ ...pods, batonMode: "free" }, { me: "sB", pod }).write, "pod");
  assert.equal(M.studentMode(pods, { me: "sC", pod: { members: ["sC"], baton: "sC" } }).write, "pod");
  assert.match(M.studentMode(pods, { me: "sZ" }).banner, /Waiting/);
});
test("regroup helpers: move, kick to solo (seeded from the pod), auto-slot, baton rules", () => {
  const pods = [{ id: "pod-1", members: ["a", "b"], baton: "a", s: "S1", labels: {} }, { id: "pod-2", members: ["c"], baton: "c", labels: {} }];
  const mv = M.movePlan(pods, "a", "pod-2"); assert.deepEqual(mv.pods["pod-1"], { members: ["b"], baton: "b" }); assert.deepEqual(mv.pods["pod-2"].members, ["c", "a"]);
  const so = M.soloPlan(pods, "b", "Bob"); assert.equal(so.pod.id, "solo-b"); assert.equal(so.pod.s, "S1"); assert.deepEqual(so.fromPatch.members, ["a"]);
  assert.equal(M.autoSlot(pods), "pod-2");
  assert.equal(M.canPassBaton(pods[0], "a", "b"), true); assert.equal(M.canPassBaton(pods[0], "b", "a"), false); assert.equal(M.canPassBaton(pods[0], "a", "c"), false);
  assert.equal(M.nextBaton(pods[0]), "b");
});
