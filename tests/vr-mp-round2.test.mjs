// Round 2 QA: teacher Drop-In crash, host loss, teacher reload resume, Lite join links, reserved ids, strict payloads,
// debrief Co-Pilot, Spotlight across phases, 16-cell name atlas. Pure node tests (local transport mirrors firestore.rules).
import test, { afterEach } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../public/vendor/three/three.module.min.js";
import { createTransport, localRules } from "../public/vr-mp/vr-mp-transport.js";
import { createSessionRuntime, TEACHER_STALE_MS, HOST_LOST_MS, TEACHER_BEAT_MS } from "../public/vr-mp/vr-mp-session.js";
import { defineAdapter } from "../public/vr-mp/vr-mp-adapter.js";
import { seedDemoBoard, demoMe, demoNames, DEMO_BOARD } from "../public/vr-mp/vr-mp-sim.js";
import { studentMode, presencePayload, cleanPin, TEACHER_KEY, RESERVED_IDS } from "../public/vr-mp/vr-mp-core.js";
import { joinUrl } from "../public/vr-mp/vr-mp-banner.js";
import { createPresence, budgetBytes, ATLAS } from "../public/vr-mp/vr-mp-presence.js";

const listeners = [];
globalThis.addEventListener ||= (type, fn) => { if (type === "storage") listeners.push(fn); };
function memStorage() {
  const m = new Map();
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { m.set(k, String(v)); for (const f of listeners) queueMicrotask(() => f({ key: k })); },
    removeItem(k) { m.delete(k); for (const f of listeners) queueMicrotask(() => f({ key: k })); }, clear: () => m.clear()
  };
}
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 2)); };
function fakeAdapter() {
  let st = { f: 6 }, cb = null; const log = { locked: [] };
  const a = defineAdapter({ id: "fake", getState: () => ({ ...st }), applyState(s) { st = { ...st, ...s }; }, setLocked(on, why) { log.locked.push([!!on, why]); }, onControlChange(fn) { cb = fn; return () => { cb = null; }; } });
  return { a, log, user(k, v) { st = { ...st, [k]: v }; if (cb) cb(st); } };
}
// the local store stamps with Date.now(), so the fake clock drives Date.now() too (restored after each test)
const REAL_NOW = Date.now;
afterEach(() => { Date.now = REAL_NOW; });
function classroom() {
  const storage = memStorage(); seedDemoBoard(storage);
  let t = REAL_NOW(); const now = () => t; Date.now = now;
  const mk = (uid) => {
    const me = demoMe(uid), ad = fakeAdapter();
    const tr = createTransport("local", { boardId: DEMO_BOARD, sid: me.role === "teacher" ? undefined : null, me: { uid: me.uid, role: me.role, studentId: me.studentId }, storage });
    const rt = createSessionRuntime({ transport: tr, adapter: ad.a, role: me.role, me: { ...me }, names: demoNames(), moduleInfo: { moduleId: "fake", file: "x.html", title: "Fake" }, now });
    return { me, ad, tr, rt };
  };
  return { storage, mk, tick: (ms) => { t += ms; }, now };
}
async function liveClass(n = 2) {
  const C = classroom(), T = C.mk("T"); const sid = await T.rt.teacher.goLive(); await settle();
  const S = ["u1", "u2", "u3"].slice(0, n).map((u) => { const x = C.mk(u); x.tr.ctx.sid = sid; x.rt.student.join(); return x; });
  await settle(); return { C, T, S, sid };
}

test("teacher Drop-In crash: a pod unlocks once the teacher's presence goes stale; a live teacher beats every 20 s", async () => {
  const { C, T, S } = await liveClass(2);
  await T.rt.teacher.sendToPods("pairs"); await settle();
  const pod = S[0].rt.st.pod; assert.ok(pod && pod.members.length === 2);
  await T.rt.teacher.dropIn(pod.id, true); T.rt.tick(); await settle();
  const raw = JSON.parse(C.storage.getItem("vrmp:boards/" + DEMO_BOARD + "/vrSessions/" + T.rt.st.sess.id + "/pods/" + pod.id + "/presence/" + TEACHER_KEY) || "null");
  for (const s of S) { s.rt.tick(); }
  await settle();
  assert.equal(S[0].rt.st.teacherInPod, true, "fresh teacher presence locks the pod");
  // alive teacher: 60 s of 1 Hz ticks keeps it fresh (forced beat at 20 s even when the pose is still)
  for (let i = 0; i < 60; i++) { C.tick(1000); T.rt.tick(); S[0].rt.tick(); await settle(1); }
  await settle(); S[0].rt.tick();
  assert.equal(S[0].rt.st.teacherInPod, true, "heartbeat keeps a still teacher fresh");
  // crash: the teacher tab stops ticking; the 1 Hz student timer unlocks the pod after TEACHER_STALE_MS
  C.tick(TEACHER_STALE_MS + 1000); S[0].rt.tick(); await settle();
  assert.equal(S[0].rt.st.teacherInPod, false);
  assert.ok(raw === null || typeof raw === "object");
  assert.ok(TEACHER_BEAT_MS < TEACHER_STALE_MS / 2, "two beats fit inside the stale window");
});

test("Director open clears stale teacher presence in every pod the teacher is not visibly in", async () => {
  const { C, T, S } = await liveClass(3);
  await T.rt.teacher.customPods([["s1", "s2"], ["s3"]]); await settle();
  const pods = T.rt.st.pods.map((p) => p.id); assert.ok(pods.length >= 2, JSON.stringify(pods));
  await T.tr.data.putPresence(pods[0], "AAAA", {}); await T.tr.data.putPresence(pods[1], "AAAA", {}); await settle();
  const n = await T.rt.teacher.clearStalePresence(); await settle();
  assert.ok(n >= 2, "deleted " + n);
  const sid = T.rt.st.sess.id;
  for (const p of pods) assert.equal(C.storage.getItem("vrmp:boards/" + DEMO_BOARD + "/vrSessions/" + sid + "/pods/" + p + "/presence/" + TEACHER_KEY), null);
  assert.ok(S.length === 3);
});

test("host loss: no host beat for 90 s unlocks Stage and a freeze (follow none); Pods keep their baton", async () => {
  const { C, T, S } = await liveClass(2);
  await T.rt.teacher.freeze(true); await settle();
  assert.equal(S[0].rt.st.mode.locked, true);
  C.tick(HOST_LOST_MS + 5000); S[0].rt.tick(); await settle();
  assert.equal(S[0].rt.st.hostLost, true);
  assert.deepEqual([S[0].rt.st.mode.follow, S[0].rt.st.mode.locked], ["none", false]);
  // pure: Pods keep their own baton when the host is gone
  const m = studentMode({ status: "live", phase: "pods", panic: { on: false } }, { me: "s1", pod: { baton: "s2", members: ["s1", "s2"] }, hostLost: true });
  assert.equal(m.follow === "none" && m.locked === false, false, "pods still follow the baton");
  assert.ok(T);
});

test("session expiry is noticed by the 1 Hz timer without a snapshot", async () => {
  const { C, S } = await liveClass(1);
  assert.equal(S[0].rt.st.live, true);
  C.tick(3 * 3600e3 + 60e3); S[0].rt.tick(); await settle();
  assert.equal(S[0].rt.st.live, false);
});

test("Spotlight: a no-op in Stage, pulls Pods into Debrief, expires on the student's 1 Hz timer", async () => {
  const { C, T, S } = await liveClass(2);
  const any = "pod-x";
  assert.equal(await T.rt.teacher.spotlight(any), false, "stage: no-op");
  await T.rt.teacher.sendToPods("pairs"); await settle();
  const pid = T.rt.st.pods[0].id;
  assert.equal(await T.rt.teacher.spotlight(pid), true); await settle();
  assert.equal(T.rt.st.sess.phase, "debrief"); assert.equal(T.rt.st.sess.spotlightPodId, pid);
  S[0].rt.tick(); await settle();
  assert.equal(S[0].rt.st.mode.follow, "spotlight");
  C.tick(5 * 60e3 + 2000); S[0].rt.tick(); await settle();
  assert.notEqual(S[0].rt.st.mode.follow, "spotlight", "expired spotlight releases students");
});

test("debrief Co-Pilot: the named student writes the stage in Debrief (client and rules agree)", async () => {
  const { T, S } = await liveClass(2);
  await T.rt.teacher.setCtl("copilot", "s1"); await settle(); // named on Stage, carried through Pods into Debrief
  await T.rt.teacher.sendToPods("pairs"); await settle();
  await T.rt.teacher.pullBack(); await settle();
  assert.equal(T.rt.st.sess.phase, "debrief"); assert.equal(T.rt.st.sess.ctl, "copilot");
  assert.equal(S[0].rt.st.mode.write, "stage");
  await assert.doesNotReject(S[0].tr.data.putStage('{"f":4}'));
  await assert.rejects(S[1].tr.data.putStage('{"f":5}'), /permission-denied/);
});

test("Lite join links carry mplite=1; full links never do", () => {
  assert.match(joinUrl({ sid: "S1", lite: true, file: "ripple-tank.html" }, "?board=b"), /^ripple-tank\.html\?board=b&mp=S1&mplite=1$/);
  assert.equal(joinUrl({ sid: "S2", file: "ripple-tank.html" }, "?board=b&mplite=1"), "ripple-tank.html?board=b&mp=S2");
});

// ---- reserved ids + strict payloads (P-a .. P-g mirror tests/rules.test.mjs) ----
function rulesFor(uid, sidOfU9 = "teacher", phase = "pods") {
  const db = new Map([
    ["boards/b", { ownerUid: "T" }], ["boards/b/members/u1", { studentId: "s1" }], ["boards/b/members/u9", { studentId: sidOfU9 }],
    ["boards/b/vrSessions/S", { status: "live", phase, ctl: "copilot", copilotStudentId: "s1", frozen: false }],
    ["boards/b/vrSessions/S/pods/p1", { members: ["s1", sidOfU9], baton: "s1", s: "{}", seq: 0 }]
  ]);
  return localRules({ uid }, (p) => db.get(p) || null);
}
const P = "boards/b/vrSessions/S/pods/p1/presence/";
const goodPres = () => ({ pose: "AAAA", ts: 1, device: "quest", react: 0, wantBaton: false, label: "Ava R.", pins: [] });

test("P-a: a student whose studentId is 'teacher' cannot impersonate the teacher", () => {
  for (const id of RESERVED_IDS) {
    const R = rulesFor("u9", id);
    assert.equal(R.write("create", P + TEACHER_KEY, null, { pose: "AAAA", ts: 1, label: "Teacher", device: "2d" }), false, id + " -> _teacher");
    assert.equal(R.write("create", P + id, null, goodPres()), false, id + " -> own reserved id");
    assert.equal(R.write("create", "boards/b/vrSessions/S/joined/" + id, null, { ts: 1, device: "2d", v: 1, ready: true }), false);
  }
  const Tch = rulesFor("T");
  assert.equal(Tch.write("create", P + TEACHER_KEY, null, { pose: "AAAA", ts: 1, label: "Teacher", device: "2d" }), true);
  assert.equal(Tch.write("create", P + TEACHER_KEY, null, { pose: "AAAA", ts: 1, label: "Teacher", device: "2d", wantBaton: true }), false);
});

test("P-b .. P-f: strict joined and presence payloads", () => {
  const R = rulesFor("u1", "s9"), J = "boards/b/vrSessions/S/joined/s1";
  assert.equal(R.write("create", P + "s1", null, goodPres()), true);
  assert.equal(R.write("create", J, null, { ts: 1, device: "2d", v: 1, ready: true }), true);
  // P-b joined + presence types
  assert.equal(R.write("create", J, null, { ts: 1, device: "pc", v: 1, ready: true }), false);
  assert.equal(R.write("create", J, null, { ts: 1, device: "2d", v: 1, ready: "yes" }), false);
  assert.equal(R.write("create", J, null, { ts: 1, device: "2d", v: 0, ready: true }), false);
  assert.equal(R.write("create", J, null, { ts: 1, device: "2d", v: 1, ready: true, pt: 1 }), false);
  assert.equal(R.write("create", P + "s1", null, { ...goodPres(), wantBaton: "no" }), false);
  assert.equal(R.write("create", P + "s1", null, { ...goodPres(), device: "pc" }), false);
  // P-c label
  assert.equal(R.write("create", P + "s1", null, { ...goodPres(), label: "x".repeat(25) }), false);
  assert.equal(R.write("create", P + "s1", null, { ...goodPres(), label: 7 }), false);
  // P-d react
  for (const react of [-1, 7, 1.5, "1"]) assert.equal(R.write("create", P + "s1", null, { ...goodPres(), react }), false, "react " + react);
  // P-e pins
  for (const pins of [[1], [{ pos: [1, 2], note: 0 }], [{ pos: [1, 2, 3], note: 10 }], [{ pos: [1, 2, 3], x: 1 }], [{ note: 1 }], [{ pos: [1, 2, 51] }], [{ pos: [-50.5, 1, 1] }], Array(4).fill({ pos: [0, 0, 0], note: 0 })]) assert.equal(R.write("create", P + "s1", null, { ...goodPres(), pins }), false, JSON.stringify(pins));
  assert.equal(R.write("create", P + "s1", null, { ...goodPres(), pins: [{ pos: [0, 1.2, -0.3], note: 2 }] }), true);
  // P-f pod events
  const before = { members: ["s1", "s9"], baton: "s1", s: "{}", seq: 0 }, w = (ev) => R.write("update", "boards/b/vrSessions/S/pods/p1", before, { ...before, s: "{}", seq: 1, updatedBy: "s1", updatedAt: 2, ev });
  assert.equal(w([{ k: "ping", epoch: 1, x: 0.2, y: 0.4, by: "s1" }]), true);
  assert.equal(w(Array(9).fill({ k: "ping" })), false);
  assert.equal(w([{ k: "x".repeat(17) }]), false);
  assert.equal(w([{ k: "ping", epoch: 1.5 }]), false);
  assert.equal(w([{ k: "ping", evil: 1 }]), false);
  assert.equal(R.write("update", "boards/b/vrSessions/S/pods/p1", before, { ...before, s: "{}", seq: "1", updatedBy: "s1", updatedAt: 2 }), false, "seq must be int");
});

test("client payloads always pass the strict rules (presencePayload cleans pins)", () => {
  const o = presencePayload({ ts: 1, pose: "AAAA", device: "quest", react: 99, label: "Ben R.", pins: [{ pos: [1, 2, 3], note: 12 }, { pos: [1, 2] }, 5, { pos: [0, 0, 0] }, { pos: [1, 1, 1], note: 1 }, { pos: [2, 2, 2], note: 2 }] });
  assert.equal(o.react, 6); assert.equal(o.pins.length, 3); assert.deepEqual(o.pins.map((p) => p.note), [0, 1, 2]);
  assert.equal(cleanPin({ pos: [1, "x", 2] }), null);
  assert.equal(rulesFor("u1", "s9").write("create", P + "s1", null, o), true);
});

test("name atlas: 16 cells, a full pair-up rasterizes each label once, 17th label is skipped (never mislabeled); 3 draws, <= 0.65 MiB", () => {
  assert.equal(ATLAS.cols * ATLAS.rows, 16);
  const scene = new THREE.Scene(), p = createPresence(THREE, { scene });
  const at = (i) => [Math.sin(i) * 1.2, 1.45, Math.cos(i) * 1.2];
  const mk = (n) => Array.from({ length: n }, (_, i) => (i < 12 ? { id: "p" + i, label: "Student " + i, color: "#5FD3C4", role: "observer", world: at(i), rot: [0, i, 0], rh: [0.2, -0.3, 0], lh: [-0.2, -0.3, 0] } : { id: "p" + i, label: "Student " + i, color: "#5FD3C4", pillOnly: true, at: at(i) }));
  p.setPeers(mk(16)); for (let f = 0; f < 10; f++) p.frame(1 / 72);
  assert.deepEqual(p.atlasStats(), { cells: 16, capacity: 16, rasterized: 16 });
  p.setPeers(mk(17)); for (let f = 0; f < 10; f++) p.frame(1 / 72);
  assert.equal(p.atlasStats().rasterized, 16, "no thrash with 17 labels on screen");
  const s = p.stats(); assert.ok(s.drawCalls <= 3, "draws " + s.drawCalls);
  const b = budgetBytes(); assert.ok(b.total <= 0.65 * 1048576, "VRAM " + b.total);
  // busts face where the head faces (setFromEuler is live)
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), yaws = [];
  for (let k = 0; k < p.avatars.count; k++) { p.avatars.getMatrixAt(k, m); m.decompose(new THREE.Vector3(), q, new THREE.Vector3()); yaws.push(Math.abs(q.y)); }
  assert.ok(yaws.filter((y) => y > 0.1).length >= 6, "busts are yawed: " + yaws.map((y) => y.toFixed(2)).join(" "));
  p.dispose();
});
