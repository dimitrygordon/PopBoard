// Phase 2B Batch 2 Class Session adapters: Moving-Front Tank, Beyond 3D (both books), Spaceships and Stellar Life Cycle.
// Each syncs control INPUTS only: the contract holds, state round-trips through the wire, never-sync keys stay home,
// Demo Lock reaches the lab, a remote apply never echoes, classmates sit clear of each lab's boards, and a headset opens
// immersive-ar only inside a live session (a solo page loads no Class Session code at all).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyRemote, encodeAdapterState, decodeAndApply } from "../public/vr-mp/vr-mp-adapter.js";
import { xrModeFor, requestXrSession } from "../public/vr-mp/vr-mp-lab2.js";
import { createPresence } from "../public/vr-mp/vr-mp-presence.js";
import * as THREE from "../public/vendor/three/three.module.min.js";
import { seatAngle, seatRadius, ringCentre, SEATS } from "../public/vr-mp/vr-mp-xr.js";
import * as MFT from "../public/moving-front-tank/mft-mp.js";
import * as FD from "../public/fourth-dimension/vr/vr4d-mp.js";
import * as SSM from "../public/spaceships/ss-mp.js";
import * as SLM from "../public/stellar-life/sl-mp.js";
import { createFlow } from "../public/stellar-life/sl-flow.js";
import { prepareTracks } from "../public/stellar-life/sl-data.js";

const pub = new URL("../public/", import.meta.url);
const read = (p) => readFileSync(new URL(p, pub), "utf8");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const flat = (s) => Object.values(s).every((v) => v === null || typeof v !== "object");

// ---------- bridges: the smallest lab stand-ins each adapter talks to ----------
function mftBridge(init = {}) {
  const { epoch = 0, open = false, ...rest } = init;
  const st = { mode: "cold", dT: 7, Q: 0.25, mix: 1, speed: 1, exag: 1, pred: { x: 1 }, judged: true, valveUsed: true, labels: "x", stage: "predict", ...rest };
  const runObj = { open }; let ep = epoch;
  const locks = [], applied = [];
  return { st, locks, applied, run: () => runObj, epoch: () => ep,
    applyInputs(n, o) { applied.push(o); const { open: op, epoch: e, ...inp } = n; Object.assign(st, inp); runObj.open = op; ep = e; },
    setLockedUI: (on, r) => locks.push([on, r]), applyPassthrough() {}, anchor: () => null, environment: () => [], sceneStats: () => ({}) };
}
function storyBridge(ids = ["card:cover", "s1", "s2", "s3"]) {
  const b = { page: ids[0], helpN: 1, locks: [], ids: () => ids, pageId: () => b.page, help: () => b.helpN,
    setHelp(n) { b.helpN = n; }, goTo(id) { b.page = id; }, setLockedUI: (on, r) => b.locks.push([on, r]),
    anchor: () => null, environment: () => [], sceneStats: () => ({}) };
  return b;
}
function flatBridge(ids = ["point", "line", "square"]) {
  const b = { page: ids[0], locks: [], ids: () => ids, pageId: () => b.page, goTo(id) { b.page = id; }, setLockedUI: (on, r) => b.locks.push([on, r]) };
  return b;
}
function ssBridge(init = {}) {
  const b = { s: { craft: "centrifugal-ship", ts: 1, yaw: 0, ...init }, locks: [], applied: 0,
    state: () => ({ ...b.s }), craftIds: () => ["centrifugal-ship", "chandra", "cassini-huygens"],
    apply(n) { b.applied++; b.s = { ...n }; }, setLockedUI: (on, r) => b.locks.push([on, r]), anchor: () => null, environment: () => [], sceneStats: () => ({}) };
  return b;
}
const SL_S = JSON.parse(read("stellar-life/data/stages.json"));
const SL_T = prepareTracks(JSON.parse(read("stellar-life/data/tracks.json")));
function slBridge() {
  const flow = createFlow(SL_S, SL_T, { help: 0 });
  const anch = { si: 0, t: 0, ep: 0, at: 0 }; const locks = [];
  const b = {
    flow, anch, locks,
    state: () => { const st = flow.st, on = st.screen === "stage"; return { screen: on ? "stage" : "hub", mass: on ? st.mass : "", skip: on && !!st.skipped, si: anch.si, t: anch.t, playing: !!st.playing, speed: st.speed || 1, ep: anch.ep, at: anch.at }; },
    masses: () => Object.keys(SL_T), run: () => ({ screen: flow.st.screen, mass: flow.st.mass }),
    toHub: () => flow.toHub(), startRun(m, skip) { flow.pickMass(m); flow.start({ skip }); },
    jump(si, t, playing, speed, secs) { flow.setSpeed(speed); if (si != null) { flow.jump(si, t); flow.st.playing = playing; if (playing && secs > 0 && flow.st.phase === "play") flow.tick(secs); } else if (flow.st.phase === "play") flow.st.playing = playing; },
    adopt(s) { Object.assign(anch, { si: s.si, t: s.t, ep: s.ep, at: s.at }); },
    mark() { anch.si = flow.st.si; anch.t = Math.round(flow.st.t * 1e4) / 1e4; anch.ep++; anch.at = Date.now(); },
    setLockedUI: (on, r) => locks.push([on, r]), anchor: () => null, environment: () => [], sceneStats: () => ({})
  };
  return b;
}

// ---------- contract ----------
test("contract: every adapter is flat, under the wire cap, and keys exclude every never-sync key", () => {
  const all = [
    [MFT.createMftAdapter(mftBridge()), "moving-front-tank", MFT],
    [FD.createStoryAdapter(storyBridge()), "fourth-dimension", FD],
    [FD.createFlatAdapter(flatBridge()), "fourth-dimension", FD],
    [SSM.createSsAdapter(ssBridge()), "spaceships", SSM],
    [SLM.createSlAdapter(slBridge()), "stellar-life", SLM],
  ];
  for (const [a, id, M] of all) {
    assert.equal(a.id, id);
    for (const k of ["getState", "applyState", "setLocked", "onControlChange"]) assert.equal(typeof a[k], "function", id + " " + k);
    const s = a.getState(); assert.ok(flat(s), id + " flat state");
    for (const k of M.PRIVATE_KEYS) { assert.ok(!M.MP_KEYS.includes(k), id + " key " + k); assert.equal(JSON.parse(encodeAdapterState(a))[k], undefined, id + " wire " + k); }
    assert.ok(encodeAdapterState(a).length < 6000);
  }
  assert.deepEqual(SSM.MP_KEYS, ["craft", "ts", "yaw"]);
  assert.deepEqual(FD.MP_KEYS, ["book", "p", "help"]);
  for (const k of ["mode", "dT", "Q", "mix", "speed", "exag"]) assert.ok(MFT.MP_KEYS.includes(k));
  for (const k of ["pred", "judged", "valveUsed", "labels"]) assert.ok(MFT.PRIVATE_KEYS.includes(k));
  for (const k of ["mass", "si", "t", "playing", "speed"]) assert.ok(SLM.MP_KEYS.includes(k));
  for (const k of ["answers", "pins", "massGuess"]) assert.ok(SLM.PRIVATE_KEYS.includes(k));
  assert.equal(FD.MODULE_VR.moduleId, FD.MODULE_FLAT.moduleId, "both books are one module");
});

// ---------- round trip ----------
test("round trip: a teacher's inputs arrive whole on a student, and sim outputs never ride along", () => {
  const T = mftBridge({ mode: "warm", dT: 12, Q: 0.4, speed: 4, exag: 3, epoch: 2 }), S = mftBridge({ pred: { x: 9 }, judged: false });
  const a = MFT.createMftAdapter(T), b = MFT.createMftAdapter(S);
  decodeAndApply(b, encodeAdapterState(a), { source: "stage" });
  for (const k of ["mode", "dT", "Q", "speed", "exag"]) assert.equal(S.st[k], T.st[k], "mft " + k);
  assert.equal(S.epoch(), 2);
  assert.deepEqual(S.st.pred, { x: 9 }); assert.equal(S.st.judged, false, "the student's own prediction and grade stay");

  const st = storyBridge(), ss = storyBridge(); st.page = "s3"; st.helpN = 2;
  decodeAndApply(FD.createStoryAdapter(ss), encodeAdapterState(FD.createStoryAdapter(st)), { source: "stage" });
  assert.equal(ss.page, "s3"); assert.equal(ss.helpN, 2);

  const ft = flatBridge(), fs = flatBridge(); ft.page = "square";
  decodeAndApply(FD.createFlatAdapter(fs), encodeAdapterState(FD.createFlatAdapter(ft)), { source: "stage" });
  assert.equal(fs.page, "square");

  const sT = ssBridge({ craft: "chandra", ts: 30, yaw: 1.234 }), sS = ssBridge();
  decodeAndApply(SSM.createSsAdapter(sS), encodeAdapterState(SSM.createSsAdapter(sT)), { source: "stage" });
  assert.deepEqual(sS.s, { craft: "chandra", ts: 30, yaw: 1.23 });

  const lT = slBridge(), lS = slBridge();
  lT.flow.pickMass("1"); lT.flow.start(); lT.flow.jump(5, 0.25); lT.mark();
  decodeAndApply(SLM.createSlAdapter(lS), encodeAdapterState(SLM.createSlAdapter(lT)), { source: "stage" });
  assert.equal(lS.flow.st.screen, "stage"); assert.equal(lS.flow.st.mass, "1"); assert.equal(lS.flow.st.si, 5);
  assert.ok(Math.abs(lS.flow.st.t - 0.25) < 0.02, "lands on the teacher's anchor (plus the few ms of catch-up)");
  assert.deepEqual(SLM.createSlAdapter(lS).getState(), SLM.createSlAdapter(lT).getState(), "the adopted anchor equals the teacher's");
});

// ---------- clamps and foreign values ----------
test("incoming values clamp to each lab's ranges; unknown crafts, pages and masses are ignored", () => {
  const S = mftBridge(); applyRemote(MFT.createMftAdapter(S), { mode: "cold", dT: 999, Q: -4, speed: 3, exag: 9, epoch: 0 }, { source: "stage" });
  assert.ok(S.st.dT <= 30 && S.st.Q > 0 && MFT.SPEEDS.includes(S.st.speed) && MFT.EXAGS.includes(S.st.exag));
  const b = ssBridge(); applyRemote(SSM.createSsAdapter(b), { craft: "death-star", ts: 7, yaw: 99 }, { source: "stage" });
  assert.equal(b.s.craft, "centrifugal-ship"); assert.equal(b.s.ts, 1); assert.ok(Math.abs(b.s.yaw) <= Math.PI);
  assert.equal(Math.abs(SSM.wrapYaw(Math.PI * 3)), 3.14); assert.equal(SSM.wrapYaw(0.5 + Math.PI * 2), 0.5); assert.equal(SSM.wrapYaw("x"), 0);
  const st = storyBridge(); applyRemote(FD.createStoryAdapter(st), { book: "flat", p: "square", help: 2 }, { source: "stage" });
  assert.equal(st.page, "card:cover", "a flat-book page means nothing in the storybook"); assert.equal(st.helpN, 1);
  applyRemote(FD.createStoryAdapter(st), { book: "vr", p: "<script>", help: 7 }, { source: "stage" });
  assert.equal(st.page, "card:cover"); assert.equal(st.helpN, 2, "help clamps to 0..2");
  const l = slBridge(); applyRemote(SLM.createSlAdapter(l), { screen: "stage", mass: "999", si: 3 }, { source: "stage" });
  assert.equal(l.flow.st.screen, "hub");
});

// ---------- setLocked ----------
test("setLocked reaches every lab's input gate with its reason", () => {
  const m = mftBridge(), st = storyBridge(), f = flatBridge(), s = ssBridge(), l = slBridge();
  MFT.createMftAdapter(m).setLocked(true, "Teacher is demoing"); FD.createStoryAdapter(st).setLocked(true, "Frozen");
  FD.createFlatAdapter(f).setLocked(false); SSM.createSsAdapter(s).setLocked(true, "Observer"); SLM.createSlAdapter(l).setLocked(true);
  assert.deepEqual(m.locks, [[true, "Teacher is demoing"]]); assert.deepEqual(st.locks, [[true, "Frozen"]]);
  assert.deepEqual(f.locks, [[false, ""]]); assert.deepEqual(s.locks, [[true, "Observer"]]); assert.deepEqual(l.locks, [[true, ""]]);
});

// ---------- echo guard ----------
test("echo guard: a remote apply never fires onControlChange; a local change does (all four labs)", async () => {
  const cases = [
    [mftBridge(), (b) => MFT.createMftAdapter(b), { mode: "warm", dT: 9, Q: 0.3, speed: 2, exag: 3, epoch: 0 }, (b) => { b.st.dT = 11; }],
    [storyBridge(), (b) => FD.createStoryAdapter(b), { book: "vr", p: "s2", help: 0 }, (b) => { b.page = "s3"; }],
    [ssBridge(), (b) => SSM.createSsAdapter(b), { craft: "chandra", ts: 10, yaw: 0.5 }, (b) => { b.s = { ...b.s, ts: 60 }; }],
    [slBridge(), (b) => SLM.createSlAdapter(b), { screen: "stage", mass: "3", skip: false, si: 2, t: 0.5, playing: false, speed: 2, ep: 4, at: 0 }, (b) => { b.flow.setSpeed(4); }],
  ];
  for (const [b, mk, remote, local] of cases) {
    const a = mk(b); let fired = 0; const off = a.onControlChange(() => fired++);
    await wait(300); assert.equal(fired, 0, a.id + " idle");
    applyRemote(a, remote, { source: "stage" }); await wait(300); assert.equal(fired, 0, a.id + " no echo");
    local(b); await wait(300); assert.equal(fired, 1, a.id + " local edit");
    off();
  }
});

// ---------- epochs ----------
test("epochs: MFT restarts a run on a new epoch or a fork, keeps it otherwise", () => {
  const S = mftBridge(), a = MFT.createMftAdapter(S);
  applyRemote(a, { ...a.getState(), dT: 9 }, { source: "stage" }); assert.equal(S.applied.at(-1).newRun, false);
  applyRemote(a, { ...a.getState(), epoch: 1 }, { source: "stage" }); assert.equal(S.applied.at(-1).newRun, true);
  applyRemote(a, { ...a.getState() }, { source: "fork" }); assert.equal(S.applied.at(-1).newRun, true);
  applyRemote(a, { ...a.getState(), open: true }, { source: "stage" }); assert.equal(S.run().open, true, "the teacher's valve opens here too");
});
test("stellar timeline: same epoch keeps the student's own clock; a new epoch re-anchors; the catch-up is capped", () => {
  const l = slBridge(), a = SLM.createSlAdapter(l);
  applyRemote(a, { screen: "stage", mass: "1", skip: false, si: 2, t: 0.1, playing: true, speed: 1, ep: 1, at: 0 }, { source: "stage" });
  assert.equal(l.flow.st.si, 2);
  l.flow.tick(1); const tNow = l.flow.st.t;
  applyRemote(a, { screen: "stage", mass: "1", skip: false, si: 2, t: 0.1, playing: true, speed: 2, ep: 1, at: 0 }, { source: "stage" });
  assert.equal(l.flow.st.t, tNow, "same epoch: only playing and speed apply"); assert.equal(l.flow.st.speed, 2);
  applyRemote(a, { screen: "stage", mass: "1", skip: false, si: 4, t: 0.5, playing: false, speed: 1, ep: 2, at: 0 }, { source: "stage" });
  assert.equal(l.flow.st.si, 4); assert.equal(l.flow.st.playing, false);
  assert.equal(SLM.catchUp({ playing: true, at: 1000 }, 1000 + 1e9), SLM.CATCH_UP_MAX_S);
  assert.equal(SLM.catchUp({ playing: false, at: 1000 }, 5000), 0);
  applyRemote(a, { screen: "hub" }, { source: "stage" }); assert.equal(l.flow.st.screen, "hub");
});
test("stellar flow boundary: jump(si, t) and a forced start keep the student's own answers", () => {
  const flow = createFlow(SL_S, SL_T, { help: 0, predict: true });
  flow.pickMass("15"); flow.st.answers["H-End"] = "neutron star";
  assert.equal(flow.start(), false, "the hub prediction still gates a solo start");
  assert.equal(flow.start({ skip: true }), true); assert.equal(flow.st.skipped, true);
  assert.equal(flow.st.answers["H-End"], "neutron star");
  assert.equal(flow.jump(1, 0.5), true); assert.equal(flow.st.si, 1);
  flow.toHub(); assert.equal(flow.jump(2, 0.1), false, "no jump off the stage screen");
});

// ---------- PEER_RING ----------
const deg = (r) => r * 180 / Math.PI;
const ring = (pr, n = 6) => Array.from({ length: n }, (_, k) => deg(seatAngle(k, pr)));
/** Seat k as the viewer at the origin (looking down -z) sees it: yaw in degrees (positive right) and distance in metres, for a
 * ring anchored at anchor (the lab's anchor(): the seat itself for seated labs, the tank centre for the Moving-Front Tank). */
function seen(pr, k, anchor = { x: 0, z: 0, yaw: 0 }) {
  const c = ringCentre(anchor, pr), a = seatAngle(k, pr) - anchor.yaw, r = seatRadius(k, pr);
  const x = c.x + Math.sin(a) * r, z = c.z - Math.cos(a) * r;
  return { yaw: deg(Math.atan2(x, -z)), dist: Math.hypot(x, z) };
}
test("PEER_RING core: ahead moves the ring centre along the anchor's ahead, seats overrides the alternating order", () => {
  assert.deepEqual(ringCentre({ x: 1, z: 2, yaw: 0 }, { ahead: 1.5 }), { x: 1, z: 0.5 });
  const c = ringCentre({ x: 0, z: 0, yaw: Math.PI / 2 }, { ahead: 2 }); assert.ok(Math.abs(c.x + 2) < 1e-9 && Math.abs(c.z) < 1e-9, "yaw turns the ahead");
  assert.deepEqual(ringCentre({ x: 3, z: 4, yaw: 1 }, null), { x: 3, z: 4 }, "no ahead: the anchor itself (Ripple Tank)");
  assert.equal(seatAngle(0, { seats: [0.3, 0.6] }), 0.3); assert.equal(seatAngle(3, { seats: [0.3, 0.6] }), 0.6);
  assert.equal(seatRadius(2, { r: 1, seats: [0.3, 0.6] }), 1.35, "the next ring starts after the lab's own seat list");
  assert.equal(seatAngle(1, { angScale: 2 }), SEATS[1] * 2, "without seats: the alternating SEATS order, as before");
});
test("PEER_RING: seated labs put the first two classmates inside the view, either side of the content", () => {
  for (const [name, pr] of [["fourth-dimension", FD.PEER_RING], ["spaceships", SSM.PEER_RING]]) {
    const [s0, s1] = [seen(pr, 0), seen(pr, 1)];
    assert.ok(s0.yaw <= -25 && s0.yaw >= -40 && s1.yaw >= 25 && s1.yaw <= 40, name + ": first two at " + s0.yaw.toFixed(1) + " and " + s1.yaw.toFixed(1) + " deg");
    for (let k = 0; k < 6; k++) { const s = seen(pr, k); assert.ok(Math.abs(s.yaw) >= 15 && s.dist >= 1.3, name + " seat " + k + " at " + s.yaw.toFixed(1) + " deg, " + s.dist.toFixed(2) + " m"); }
  }
  // Stellar Life: the panel spans about -20 to -75 deg on the left and the star sits dead ahead, so the first two stand on the open right
  for (const k of [0, 1]) { const s = seen(SLM.PEER_RING, k); assert.ok(s.yaw >= 15 && s.yaw <= 45, "stellar seat " + k + " at " + s.yaw.toFixed(1) + " deg"); }
  for (let k = 0; k < 8; k++) { const s = seen(SLM.PEER_RING, k); assert.ok(!(s.yaw > -78 && s.yaw < -18) && Math.abs(s.yaw) >= 12 && s.dist >= 1.5, "stellar seat " + k + " at " + s.yaw.toFixed(1) + " deg sits over the panel or the star"); }
  for (const pr of [FD.PEER_RING, SSM.PEER_RING, SLM.PEER_RING, MFT.PEER_RING]) assert.ok(seatRadius(0, pr) >= 1.2 && seatRadius(8, pr) > seatRadius(0, pr));
});
test("PEER_RING: Moving-Front Tank classmates gather at the open right end, never behind the caption board or on the tank axis", () => {
  const tank = { x: 0.4, z: -0.63, yaw: 0 }; // anchor(): the tank centre, seen from the front of the table
  for (const k of [0, 1]) { const s = seen(MFT.PEER_RING, k, tank); assert.ok(s.yaw >= 60 && s.yaw <= 88, "seat " + k + " at " + s.yaw.toFixed(1) + " deg"); }
  for (let k = 0; k < 8; k++) { const s = seen(MFT.PEER_RING, k, tank); assert.ok(!(s.yaw > 5 && s.yaw < 58), "seat " + k + " at " + s.yaw.toFixed(1) + " deg stands behind the caption board"); }
  assert.ok(ring(MFT.PEER_RING, 8).every((a) => Math.abs(a) >= 20), "MFT: no classmate stands on the tank's long axis behind the board");
  assert.equal(MFT.createMftAdapter(mftBridge()).peerRing, MFT.PEER_RING);
});

// ---------- XR mode negotiation ----------
test("XR mode: immersive-ar only inside a live session; a refused AR retries immersive-vr once", async () => {
  assert.equal(xrModeFor(true, true), "immersive-ar");
  assert.equal(xrModeFor(true, false), "immersive-vr", "a board student with no live session");
  assert.equal(xrModeFor(false, true), "immersive-vr");
  const calls = []; const ok = { requestSession: async (m) => { calls.push(m); return { m }; } };
  assert.deepEqual(await requestXrSession(ok, "immersive-vr", {}), { session: { m: "immersive-vr" }, mode: "immersive-vr" });
  const no = { requestSession: async (m) => { calls.push(m); if (m === "immersive-ar") throw new Error("no"); return { m }; } };
  const warn = console.warn; console.warn = () => {};
  try { assert.equal((await requestXrSession(no, "immersive-ar", {})).mode, "immersive-vr"); } finally { console.warn = warn; }
  assert.deepEqual(calls, ["immersive-vr", "immersive-ar", "immersive-vr"]);
});

// ---------- solo pages: zero Class Session code ----------
test("solo pages load no Class Session code; each lab keeps its solo immersive-vr request and alpha clear", () => {
  const labs = {
    "moving-front-tank/mft-main.js": /import\("\.\/mft-mp\.js\?v=/,
    "fourth-dimension/vr/vr4d-main.js": /import\("\.\/vr4d-mp\.js\?v=/,
    "fourth-dimension/fd-ui.js": /import\("\.\/vr\/vr4d-mp\.js\?v=/,
    "spaceships/ss-viewer.js": /import\("\.\/ss-mp\.js\?v=/,
    "stellar-life/sl-main.js": /import\("\.\/sl-mp\.js\?v=/,
  };
  for (const [f, dyn] of Object.entries(labs)) {
    const src = read(f);
    assert.match(src, dyn, f + " imports its adapter on demand");
    assert.match(src, /\["board", "teacher", "mp", "mplocal"\]\.some\(\(k\) => (params|q)\.has\(k\)\)/, f + " class-context gate");
    assert.doesNotMatch(src, /^import[^\n]*(vr-mp|-mp\.js)/m, f + " has no static Class Session import");
  }
  for (const f of ["moving-front-tank/mft-main.js", "fourth-dimension/vr/vr4d-main.js", "stellar-life/sl-main.js", "spaceships/ss-vr.js"]) {
    const src = read(f);
    assert.match(src, /requestSession\("immersive-vr"/, f + " solo request");
    assert.match(src, /alpha: true/, f + " alpha canvas");
    assert.match(src, /mpLab \? await mpLab\.requestSession|mp \? await mp\.requestSession/, f + " MP request only with a lab handle");
  }
  for (const f of ["moving-front-tank/mft-mp.js", "fourth-dimension/vr/vr4d-mp.js", "spaceships/ss-mp.js", "stellar-life/sl-mp.js"])
    assert.match(read(f), /from "(\.\.\/)+vr-mp\/vr-mp-adapter\.js";/, f + " one adapter module instance");
});

// ---------- Spaceships VR: no select path bypasses Demo Lock ----------
test("spaceships VR: every select action, reset (a select on empty space) included, goes through press() and its Demo Lock gate", async () => {
  const vr = read("spaceships/ss-vr.js");
  const sel = vr.slice(vr.indexOf("onSelectStart(i) {"), vr.indexOf("onSelectEnd() {}"));
  assert.ok(sel.length > 50, "onSelectStart found");
  assert.doesNotMatch(sel, /resetTransform\(/, "no direct resetTransform() from a select");
  assert.match(sel, /if \(decision\.action\) \{ press\(decision\.action, i\);/);
  const { resolveSelect } = await import("../public/spaceships/ss-vr-model.js");
  assert.equal(resolveSelect({ button: "reset", panel: true }).action, "reset");
  assert.equal(resolveSelect({ button: null, panel: false }).action, null);
  const pressStart = vr.indexOf("function press(id, ctrlIndex) {");
  const pressEnd = vr.indexOf("function readStick()", pressStart);
  assert.ok(pressStart >= 0 && pressEnd > pressStart, "press() found");
  const runPress = new Function("mpLocked", "id", [
    "const calls = []; let pressedOnce = false, dirty = false, pressedId = null, pressedUntil = 0;",
    "const resetTransform = () => calls.push('reset');",
    "const setTimeScale = () => calls.push('speed');",
    "const go = (delta) => calls.push(delta);",
    "const drawPanel = () => {};",
    vr.slice(pressStart, pressEnd),
    "press(id); return calls;"
  ].join("\n"));
  for (const id of ["reset", "next", "prev", "speed-10"]) {
    assert.deepEqual(runPress(true, id), [], id + " blocked while locked");
    assert.equal(runPress(false, id).length, 1, id + " allowed while unlocked");
  }
  const calls = [...vr.matchAll(/resetTransform\(\)/g)].length;
  assert.equal(calls, 2, "resetTransform is defined once and called once, from press()");
});

// ---------- presence draw order: default untouched, Batch 2 opts in ----------
test("presence quads: default (Ripple Tank, Batch 1) keeps renderOrder -1000 and no depth write; nameplateTop opts into the Batch 2 order", () => {
  const mk = (o) => { const p = createPresence(THREE, { scene: new THREE.Scene(), ...o }); return p; };
  for (const o of [{}, { nameplateTop: false }]) {
    const p = mk(o);
    p.frame(1 / 72); assert.equal(p.quads.renderOrder, -1000); assert.equal(p.quads.material.depthWrite, false);
    p.setBackdrop("#0d0f12"); p.frame(1 / 72); assert.equal(p.quads.renderOrder, -1000, "backdrop: still the default order"); assert.equal(p.quads.material.depthWrite, false, "backdrop: still no depth write");
    p.setBackdrop(null); p.frame(1 / 72); assert.equal(p.quads.renderOrder, -1000); assert.equal(p.quads.material.depthWrite, false);
    p.dispose();
  }
  const p = mk({ nameplateTop: true });
  p.frame(1 / 72); assert.equal(p.quads.renderOrder, 1000, "no backdrop: pills last, over translucent walls"); assert.equal(p.quads.material.depthWrite, false);
  p.setBackdrop("#0d0f12"); p.frame(1 / 72); assert.equal(p.quads.renderOrder, -1000); assert.equal(p.quads.material.depthWrite, true);
  p.dispose();
  assert.match(read("vr-mp/vr-mp-lab2.js"), /nameplateTop: true/, "Batch 2 glue opts in");
});

// ---------- Demo Lock state-revert guard ----------
test("Demo Lock revert guard: a locked student's slipped-through change snaps back to the shared state and never reaches onControlChange", async () => {
  const cases = [
    [mftBridge({ dT: 14 }), (b) => MFT.createMftAdapter(b), (b) => { b.st.dT = 22; }, (b) => b.st.dT, 14, (b) => { b.st.dT = 18; }],
    [storyBridge(), (b) => FD.createStoryAdapter(b), (b) => { b.page = "s3"; }, (b) => b.page, "s2", (b) => { b.page = "s1"; }, { book: "vr", p: "s2", help: 1 }],
    [flatBridge(), (b) => FD.createFlatAdapter(b), (b) => { b.page = "square"; }, (b) => b.page, "line", (b) => { b.page = "point"; }, { book: "flat", p: "line", help: 1 }],
    [ssBridge({ ts: 30 }), (b) => SSM.createSsAdapter(b), (b) => { b.s = { ...b.s, ts: 60 }; }, (b) => b.s.ts, 30, (b) => { b.s = { ...b.s, ts: 10 }; }],
    [slBridge(), (b) => SLM.createSlAdapter(b), (b) => { b.flow.setSpeed(4); }, (b) => b.flow.st.speed, 2, (b) => { b.flow.setSpeed(0.5); }, { screen: "stage", mass: "1", skip: false, si: 0, t: 0, playing: true, speed: 2, ep: 1, at: 0 }],
  ];
  for (const [b, mk, slip, val, want, teacherNext, remote] of cases) {
    const a = mk(b); let fired = 0; const off = a.onControlChange(() => fired++);
    if (remote) applyRemote(a, remote, { source: "stage" });
    if (a.id === "stellar-life" && !remote) { applyRemote(a, { screen: "stage", mass: "1", skip: false, si: 0, t: 0, playing: true, speed: 2, ep: 1, at: 0 }, { source: "stage" }); }
    a.setLocked(true, "Teacher is demoing"); assert.equal(a.locked, true);
    await wait(300); assert.equal(fired, 0, a.id + " idle while locked");
    slip(b); assert.notEqual(val(b), want, a.id + " the slip moved the lab");
    await wait(350); assert.equal(val(b), want, a.id + " reverted to the shared state"); assert.equal(fired, 0, a.id + " nothing emitted");
    await wait(300); assert.equal(fired, 0, a.id + " stays quiet");
    // a teacher change still lands while locked and becomes the new authority
    off();
  }
});

test("Demo Lock revert guard: a remote apply while locked becomes the authority; unlocking lets local changes through again", async () => {
  const b = ssBridge({ ts: 30 }), a = SSM.createSsAdapter(b); let fired = 0; const off = a.onControlChange(() => fired++);
  a.setLocked(true, "Teacher is demoing");
  applyRemote(a, { craft: "centrifugal-ship", ts: 60, yaw: 0 }, { source: "stage" }); await wait(300);
  assert.equal(b.s.ts, 60); assert.equal(fired, 0);
  b.s = { ...b.s, ts: 1 }; await wait(350); assert.equal(b.s.ts, 60, "reverted to the latest teacher state, not the one at lock time"); assert.equal(fired, 0);
  a.setLocked(false, ""); assert.equal(a.locked, false);
  b.s = { ...b.s, ts: 10 }; await wait(350); assert.equal(b.s.ts, 10, "unlocked: the local change stays"); assert.equal(fired, 1, "unlocked: the local change is reported");
  off();
});

test("cache busters: Batch 2 loads vr-mp-lab2.js and vr-mp-boot.js at 20261212d, and the old helper name is gone", () => {
  for (const f of ["spaceships/ss-mp.js", "stellar-life/sl-mp.js", "moving-front-tank/mft-mp.js", "fourth-dimension/vr/vr4d-mp.js"]) {
    const s = read(f); assert.doesNotMatch(s, /vr-mp-lab\.js/, f); assert.match(s, /vr-mp-lab2\.js\?v=20261212d/, f);
  }
  assert.match(read("vr-mp/vr-mp-lab2.js"), /vr-mp-boot\.js\?v=20261212d/); assert.match(read("vr-mp/vr-mp-lab2.js"), /MP_VER = "20261212d"/);
  assert.match(read("vr-mp/vr-mp-boot.js"), /VER = "20261212d"/);
});

test("house style: no em dashes in any Batch 2 file", () => {
  for (const f of ["vr-mp/vr-mp-lab2.js", "vr-mp/vr-mp-xr.js", "vr-mp/vr-mp-director.css", "moving-front-tank/mft-mp.js", "moving-front-tank/mft-main.js", "fourth-dimension/vr/vr4d-mp.js", "fourth-dimension/vr/vr4d-main.js", "fourth-dimension/vr/vr4d-world.js", "fourth-dimension/fd-ui.js", "spaceships/ss-mp.js", "spaceships/ss-vr.js", "spaceships/ss-viewer.js", "stellar-life/sl-mp.js", "stellar-life/sl-main.js", "stellar-life/sl-flow.js"])
    assert.equal(read(f).includes("\u2014"), false, f);
});
