// Class Session transport + runtime: per-pod isolation (local store mirrors firestore.rules), Lite zero-paste fallback,
// the director state machine end to end (teacher + 3 students), 2SOC invariants, adapter contract. Pure node tests.
import test from "node:test";
import assert from "node:assert/strict";
import { createTransport, goLiveWithFallback, localRules } from "../public/vr-mp/vr-mp-transport.js";
import { createSessionRuntime } from "../public/vr-mp/vr-mp-session.js";
import { defineAdapter, applyRemote, mpXrMode, requestMpSession } from "../public/vr-mp/vr-mp-adapter.js";
import { seedDemoBoard, demoMe, demoNames, DEMO_BOARD } from "../public/vr-mp/vr-mp-sim.js";

// one shared "origin": a Storage stand-in plus the cross-tab storage event, like several browser tabs
const listeners = [];
globalThis.addEventListener = (type, fn) => { if (type === "storage") listeners.push(fn); };
function memStorage() {
  const m = new Map();
  return {
    get length() { return m.size; }, key: (i) => [...m.keys()][i] ?? null, getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) { m.set(k, String(v)); for (const f of listeners) queueMicrotask(() => f({ key: k })); },
    removeItem(k) { m.delete(k); for (const f of listeners) queueMicrotask(() => f({ key: k })); }, clear: () => m.clear()
  };
}
const settle = async (n = 6) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 2)); };

function fakeAdapter(init = { f: 6, barrier: "none", slow: false }) {
  let st = { ...init }, cb = null; const log = { applied: [], locked: [] };
  const a = defineAdapter({
    id: "fake", getState: () => ({ ...st }), privateKeys: ["slow"],
    applyState(s, meta) { st = { ...st, ...s, slow: st.slow }; log.applied.push(meta.source); if (cb && !globalThis.__strict) { /* must not echo */ } },
    setLocked(on, reason) { log.locked.push([!!on, reason]); },
    onControlChange(fn) { cb = fn; return () => { cb = null; }; },
    summaryKeys: [{ k: "f", label: "f", unit: "Hz" }]
  });
  return { a, log, get st() { return st; }, user(k, v) { st = { ...st, [k]: v }; if (cb) cb(st); } };
}
function classroom() {
  const storage = memStorage(); seedDemoBoard(storage);
  let t = 1_000_000; const now = () => t;
  const mk = (uid, role) => {
    const me = demoMe(uid), ad = fakeAdapter();
    const tr = createTransport("local", { boardId: DEMO_BOARD, sid: role === "teacher" ? undefined : null, me: { uid: me.uid, role: me.role, studentId: me.studentId }, storage });
    const rt = createSessionRuntime({ transport: tr, adapter: ad.a, role: me.role, me: { ...me }, names: demoNames(), moduleInfo: { moduleId: "fake", file: "x.html", title: "Fake" }, passthroughSupported: () => true, now });
    return { me, ad, tr, rt };
  };
  return { storage, mk, tick: (ms) => { t += ms; }, now };
}

test("local transport mirrors the rules: students only see their own pod and presence", async () => {
  const storage = memStorage(); seedDemoBoard(storage);
  const raw = createTransport("local", { boardId: DEMO_BOARD, sid: "S", me: { uid: "T", role: "teacher" }, storage }).store.raw;
  raw.write("boards/" + DEMO_BOARD + "/vrSessions/S", { status: "live", phase: "pods", batonMode: "driver", frozen: false, hostUid: "T" });
  raw.write("boards/" + DEMO_BOARD + "/vrSessions/S/pods/pod-1", { members: ["s1", "s2"], baton: "s1", s: "{}" });
  raw.write("boards/" + DEMO_BOARD + "/vrSessions/S/pods/pod-2", { members: ["s3"], baton: "s3", s: "{}" });
  const s1 = createTransport("local", { boardId: DEMO_BOARD, sid: "S", me: { uid: "u1", role: "student", studentId: "s1" }, storage });
  const s3 = createTransport("local", { boardId: DEMO_BOARD, sid: "S", me: { uid: "u3", role: "student", studentId: "s3" }, storage });
  await assert.doesNotReject(s1.store.get("boards/" + DEMO_BOARD + "/vrSessions/S/pods/pod-1"));
  await assert.rejects(s1.store.get("boards/" + DEMO_BOARD + "/vrSessions/S/pods/pod-2"), /permission-denied/);
  await assert.rejects(s3.data.putPod("pod-1", "{}"), /permission-denied/);
  await assert.doesNotReject(s1.data.putPod("pod-1", '{"f":3}'));
  await assert.rejects(s1.data.putPresence("pod-2", "AAAA", {}), /permission-denied/);
  await assert.doesNotReject(s1.data.putPresence("pod-1", "AAAA", { pins: [1, 2, 3, 4].map((n) => ({ pos: [n, 1, 0], note: n })) }));
  const pres = await createTransport("local", { boardId: DEMO_BOARD, sid: "S", me: { uid: "T", role: "teacher" }, storage }).store.get("boards/" + DEMO_BOARD + "/vrSessions/S/pods/pod-1/presence/s1");
  assert.equal(pres.pins.length, 3); assert.equal("posXZ" in pres, false);
});
test("local rules: posXZ must be absent or a 2-number list; Co-Pilot stage writes allow exactly 4 fields", () => {
  const db = new Map([["boards/b", { ownerUid: "T" }], ["boards/b/members/u1", { studentId: "s1" }], ["boards/b/vrSessions/S", { status: "live", phase: "stage", ctl: "copilot", copilotStudentId: "s1", frozen: false }]]);
  const R = localRules({ uid: "u1" }, (p) => db.get(p) || null);
  const J = "boards/b/vrSessions/S/joined/s1";
  assert.equal(R.write("create", J, null, { ts: 1, device: "2d", v: 1, ready: true }), true);
  assert.equal(R.write("create", J, null, { ts: 1, posXZ: null }), false);
  assert.equal(R.write("create", J, null, { ts: 1, posXZ: [1, 2, 3] }), false);
  const L = "boards/b/vrSessions/S/stage/live", before = { s: "{}", seq: 0, updatedBy: "teacher", updatedAt: 1, src: "teacher", epoch: 0 };
  assert.equal(R.write("update", L, before, { ...before, s: '{"f":2}', seq: 1, updatedBy: "s1", updatedAt: 2 }), true);
  assert.equal(R.write("update", L, before, { ...before, s: '{"f":2}', seq: 1, updatedBy: "s1", updatedAt: 2, src: "copilot" }), false);
  assert.equal(R.write("update", L, before, { ...before, s: '{"f":2}', seq: 1, updatedBy: "s1", updatedAt: 2, epoch: 4 }), false);
});
test("Lite fallback: a permission-denied Go Live switches to the board-doc transport", async () => {
  const storage = memStorage(); seedDemoBoard(storage);
  const me = { uid: "T", role: "teacher" }, ctx = () => ({ boardId: DEMO_BOARD, me, storage });
  const denied = () => { const t = createTransport("local", ctx()); t.control.createSession = async () => { throw Object.assign(new Error("permission-denied: rules not pasted"), { code: "permission-denied" }); }; return t; };
  const { transport, lite } = await goLiveWithFallback(denied, () => createTransport("board-lite", ctx()), { moduleId: "fake", file: "x.html", title: "Fake", status: "live", phase: "stage", ctl: "demo" }, { stateJson: '{"f":5}' });
  assert.equal(lite, true); assert.equal(transport.kind, "board-lite");
  const board = JSON.parse(storage.getItem("vrmp:boards/" + DEMO_BOARD));
  assert.equal(board.vrLive.lite, true); assert.equal(board.vrLive.stage, '{"f":5}'); assert.equal(board.liveVr.sid, transport.ctx.sid);
  assert.equal(JSON.stringify(board.liveVr).includes("Ava"), false, "no names on the board doc");
  const st = createTransport("board-lite", { boardId: DEMO_BOARD, sid: transport.ctx.sid, me: { uid: "u1", role: "student", studentId: "s1" }, storage });
  assert.deepEqual(await st.data.putStage("{}"), { unsupported: true }, "students never write stage in Lite");
  await assert.rejects(goLiveWithFallback(() => { const t = createTransport("local", ctx()); t.control.createSession = async () => { throw new Error("network down"); }; return t; }, () => null, {}, {}), /network/);
});

test("director state machine end to end: Teacher + 3 students through the full class flow", async () => {
  const C = classroom(), T = C.mk("T", "teacher");
  const sid = await T.rt.teacher.goLive(); await settle();
  assert.equal(T.rt.st.sess.phase, "stage"); assert.equal(T.rt.st.sess.ctl, "demo");
  const S = ["u1", "u2", "u3"].map((u) => { const x = C.mk(u, "student"); x.tr.ctx.sid = sid; x.rt.student.join(); return x; });
  await settle();
  assert.equal(T.rt.st.joined.length, 3);
  for (const s of S) { assert.equal(s.rt.st.live, true); assert.equal(s.rt.st.mode.locked, true); assert.equal(s.ad.log.locked.at(-1)[1], "Teacher is demoing"); }
  // Demo Lock: teacher moves, students follow; a locked student's change goes nowhere
  T.ad.user("f", 5); T.rt.flushWrites(); await settle();
  for (const s of S) assert.equal(s.ad.st.f, 5);
  S[0].ad.user("f", 9); S[0].rt.flushWrites(); await settle();
  assert.equal(JSON.parse(JSON.parse(C.storage.getItem("vrmp:boards/" + DEMO_BOARD + "/vrSessions/" + sid + "/stage/live")).s).f, 5, "a locked student writes nothing");
  // Push Snapshot
  T.ad.user("f", 3); T.rt.flushWrites(); await T.rt.teacher.pushSnapshot(); await settle();
  for (const s of S) { assert.equal(s.ad.st.f, 3); assert.ok(s.ad.log.applied.includes("fork")); }
  // Class Passthrough: forced on reaches every student and locks their toggle; off releases it
  await T.rt.teacher.passthrough(true); await settle();
  for (const s of S) { assert.equal(s.rt.st.passthrough.on, true); assert.equal(s.rt.st.passthrough.locked, true); assert.equal(s.rt.student.togglePassthrough(false), false); }
  await T.rt.teacher.passthrough(false); await settle();
  for (const s of S) { assert.equal(s.rt.st.passthrough.on, false); assert.equal(s.rt.st.passthrough.locked, false); }
  // Co-Pilot: only the named student writes stage
  await T.rt.teacher.setCtl("copilot", "s1"); await settle();
  assert.equal(S[0].rt.st.mode.write, "stage"); assert.equal(S[1].rt.st.mode.locked, true);
  S[0].ad.user("barrier", "two"); S[0].rt.flushWrites(); await settle();
  assert.equal(S[1].ad.st.barrier, "two");
  await assert.rejects(S[1].tr.data.putStage('{"barrier":"one"}'), /permission-denied/);
  await T.rt.teacher.setCtl("demo"); await settle();
  // Proximity Pairing: auto passthrough, live preview, Lock Proximity Groups
  await T.rt.teacher.startPairing({ radiusM: 1.8, maxSize: 2 }); await settle();
  assert.equal(T.rt.st.sess.passthroughForced, true);
  S[0].rt.student.setSimPosition(0, 0); S[1].rt.student.setSimPosition(110, 40); S[2].rt.student.setSimPosition(700, 500); await settle();
  T.rt.tick(); await settle();
  assert.deepEqual(T.rt.st.preview.clusters.map((c) => c.members.map((m) => m.id).sort()), [["s1", "s2"], ["s3"]]);
  assert.ok(S[0].rt.st.preview && S[0].rt.st.preview.clusters.length === 2, "students read the preview doc");
  const { plan } = await T.rt.teacher.lockProximity(); await settle();
  assert.equal(T.rt.st.sess.phase, "pods"); assert.equal(T.rt.st.sess.pairing.on, false); assert.equal(T.rt.st.sess.passthroughForced, false);
  assert.ok(plan.pods.every((p) => p.formedBy === "proximity"));
  assert.equal(S[0].rt.st.pod.id, S[1].rt.st.pod.id); assert.notEqual(S[2].rt.st.pod.id, S[0].rt.st.pod.id);
  assert.equal(C.storage.getItem("vrmp:boards/" + DEMO_BOARD + "/vrSessions/" + sid + "/pairing/preview"), null, "preview deleted at Lock");
  // Driver / Observer baton
  const pod = S[0].rt.st.pod, driver = S.find((s) => s.me.studentId === pod.baton), obs = S.find((s) => s !== driver && pod.members.includes(s.me.studentId));
  assert.equal(driver.rt.st.mode.write, "pod"); assert.equal(obs.rt.st.mode.locked, true);
  await assert.rejects(obs.tr.data.putPod(pod.id, '{"f":2}'), /permission-denied/);
  driver.ad.user("f", 7); driver.rt.flushWrites(); await settle(); assert.equal(obs.ad.st.f, 7);
  await obs.rt.student.requestBaton(true); await settle(); driver.rt.tick(); await settle();
  await driver.rt.student.passBaton(obs.me.studentId); await settle();
  assert.equal(obs.rt.st.mode.write, "pod"); assert.equal(driver.rt.st.mode.locked, true);
  // Drop In never moves the baton (2SOC 3)
  await T.rt.teacher.dropIn(pod.id, true); await settle();
  assert.equal(T.rt.st.pods.find((p) => p.id === pod.id).baton, obs.me.studentId);
  C.tick(1); obs.rt.tick(); await settle();
  assert.equal(obs.rt.st.teacherInPod, true); assert.equal(obs.ad.log.locked.at(-1)[1], "Teacher is driving");
  await T.rt.teacher.dropIn(null); await settle();
  // Pull Back + Spotlight + Adopt
  await T.rt.teacher.pullBack(); await settle();
  await T.rt.teacher.spotlight(pod.id); await settle();
  assert.equal(S[2].rt.st.mode.follow, "spotlight"); assert.equal(S[2].ad.st.f, 7, "the spotlighted pod's lab on every screen");
  await T.rt.teacher.adopt(pod.id); await settle();
  // End Session
  await T.rt.teacher.end(); await settle();
  for (const s of S) { assert.equal(s.rt.st.live, false); assert.equal(s.rt.st.ended, true); assert.equal(s.ad.log.locked.at(-1)[0], false); }
  const left = Array.from({ length: C.storage.length }, (_, i) => C.storage.key(i)).filter((k) => k.includes("/vrSessions/" + sid + "/"));
  assert.deepEqual(left, [], "teardown removed assign, joined, pairing, pods, presence and stage");
  assert.equal(JSON.parse(C.storage.getItem("vrmp:boards/" + DEMO_BOARD)).liveVr, undefined);
  for (const x of [T, ...S]) { assert.equal(x.rt.st.errors.length, 0, x.me.uid + " errors " + x.rt.st.errors); x.rt.close(); }
});
test("2SOC 2: a Co-Pilot putStage sends only s, seq, updatedBy, updatedAt; teacher writes add schema and src", async () => {
  const sent = [];
  const fake = { kind: "spy", get: async () => null, set: async () => {}, update: async (p, d) => sent.push([p, Object.keys(d).sort()]), del: async () => {}, list: async () => [], onDoc: () => () => {}, onCol: () => () => {}, batch: async () => {} };
  const { createTransportOn } = await import("../public/vr-mp/vr-mp-transport.js");
  const st = createTransportOn(fake, { boardId: "b", sid: "S", me: { uid: "u1", role: "student", studentId: "s1" } }, {});
  const te = createTransportOn(fake, { boardId: "b", sid: "S", me: { uid: "T", role: "teacher" } }, {});
  await st.data.putStage("{}"); await te.data.putStage("{}", { epoch: 2 });
  await st.data.putPod("pod-1", "{}"); await st.data.putEvent("pod-1", { k: "reset" }, []); await st.control.passBaton("pod-1", "s2");
  assert.deepEqual(sent[0][1], ["s", "seq", "updatedAt", "updatedBy"]);
  assert.deepEqual(sent[1][1], ["epoch", "s", "schema", "seq", "src", "updatedAt", "updatedBy"]);
  for (const [, keys] of sent.slice(2)) { assert.ok(keys.includes("updatedBy") && keys.includes("updatedAt"), keys.join()); }
  assert.deepEqual(sent[4][1], ["baton", "batonAt", "updatedAt", "updatedBy"]);
});
test("2SOC 5: End Session and Pair-up off delete pairing/preview explicitly", async () => {
  const ops = [];
  const fake = { kind: "spy", get: async () => ({ joinCode: "" }), set: async () => {}, update: async () => {}, del: async () => {}, list: async () => [], onDoc: () => () => {}, onCol: () => () => {}, batch: async (o) => ops.push(...o) };
  const { createTransportOn } = await import("../public/vr-mp/vr-mp-transport.js");
  const t = createTransportOn(fake, { boardId: "b", sid: "S", me: { uid: "T", role: "teacher" } }, {});
  await t.control.stopPairing({ pairing: { on: false } });
  assert.ok(ops.some((o) => o.op === "delete" && o.path === "boards/b/vrSessions/S/pairing/preview"));
  ops.length = 0; await t.control.endSession({});
  assert.ok(ops.some((o) => o.op === "delete" && o.path === "boards/b/vrSessions/S/pairing/preview"));
});
test("adapter contract: validator, echo guard, XR mode negotiation with one immersive-vr retry", async () => {
  assert.throws(() => defineAdapter({ id: "x", getState: () => ({}) }), /applyState required/);
  assert.throws(() => defineAdapter({ id: "x", getState: () => ({ g: [[1]] }), applyState() {}, setLocked() {}, onControlChange: () => () => {} }), /nested/);
  const f = fakeAdapter(); let fired = 0; f.a.onControlChange(() => fired++);
  applyRemote(f.a, { f: 2 }, { source: "stage" }); assert.equal(fired, 0); assert.equal(f.st.f, 2);
  assert.equal(await mpXrMode({ sessionActive: false, xr: { isSessionSupported: async () => true } }), "immersive-vr");
  assert.equal(await mpXrMode({ sessionActive: true, xr: { isSessionSupported: async (m) => m === "immersive-ar" } }), "immersive-ar");
  const asked = []; const xr = { isSessionSupported: async () => true, requestSession: async (m, o) => { asked.push([m, o]); if (m === "immersive-ar") throw new Error("no"); return { m }; } };
  const r = await requestMpSession(xr, { sessionActive: true });
  assert.equal(r.mode, "immersive-vr"); assert.deepEqual(asked.map((a) => a[0]), ["immersive-ar", "immersive-vr"]);
  assert.ok(!JSON.stringify(asked).includes("camera-access"), "never asks for camera pixels");
});
