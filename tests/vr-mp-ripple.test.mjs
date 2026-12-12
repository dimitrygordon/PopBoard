// Ripple Tank reference adapter: syncs control inputs only, slow motion stays per-device (Tesla comfort rule),
// incoming values clamp to the lab's ranges, a new run epoch restarts from still water, no echo writes, and two
// devices fed the same inputs compute the same physics (multiplayer parity).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRippleAdapter, rippleState, mergeRemote, MP_KEYS, PRIVATE_KEYS } from "../public/ripple-tank/vr/rv-mp.js";
import { applyRemote, encodeAdapterState, decodeAndApply } from "../public/vr-mp/vr-mp-adapter.js";
import { createSim } from "../public/ripple-tank/rt-sim.js";
import { sanitizeConfig, analyze, TANK_CM, F_MAX, SLIT_A } from "../public/ripple-tank/rt-model.js";

function bridge(st = {}) {
  const sim = createSim({ st: sanitizeConfig(st) }); let cleared = 0, changed = 0; const locks = [];
  const orig = sim.clearWater.bind(sim); sim.clearWater = () => { cleared++; orig(); };
  return { sim, H: () => TANK_CM * 0.7, configChanged: () => changed++, refresh() {}, setLockedUI: (on, r) => locks.push([on, r]), inVR: () => false,
    anchor: () => null, environment: () => [], sceneStats: () => ({}), get cleared() { return cleared; }, get changed() { return changed; }, locks };
}

test("adapter contract: keys are the share schema minus slow, plus epoch; state is flat", () => {
  assert.deepEqual(PRIVATE_KEYS, ["slow"]); assert.ok(!MP_KEYS.includes("slow")); assert.ok(MP_KEYS.includes("epoch") && MP_KEYS.includes("s0x"));
  const a = createRippleAdapter(bridge()); assert.equal(a.id, "ripple-tank");
  const s = a.getState(); assert.equal("slow" in s, false); assert.ok(Object.values(s).every((v) => typeof v !== "object"));
});
test("slow guard: never sent, never applied, even from an older client that still sends it", () => {
  const b = bridge({ slow: true }), a = createRippleAdapter(b);
  assert.equal(JSON.parse(encodeAdapterState(a)).slow, undefined);
  applyRemote(a, { f: 7, slow: false, epoch: 0 }, { source: "stage" });
  assert.equal(b.sim.st.slow, true); assert.equal(b.sim.st.f, 7);
  const b2 = bridge({ slow: false }), a2 = createRippleAdapter(b2);
  decodeAndApply(a2, JSON.stringify({ f: 4, slow: true }), { source: "pod" }); assert.equal(b2.sim.st.slow, false);
  assert.equal(rippleState({ ...b.sim.st, slow: true }).slow, undefined);
});
test("incoming values clamp to the lab's ranges; blocks stay local; missing dippers clear sources", () => {
  const local = sanitizeConfig({ blocks: [{ x: 20, y: 10 }] });
  const n = mergeRemote(local, { f: 99, a: -3, barrier: "two", s0x: 10, s0y: 12 });
  assert.equal(n.f, F_MAX); assert.equal(n.a, SLIT_A.min); assert.equal(n.blocks.length, 1); assert.equal(n.sources.length, 1);
  assert.equal(mergeRemote(local, { f: 5 }).sources.length, 0);
});
test("epoch: a new run or a snapshot restarts everyone from still water; same epoch keeps the water", () => {
  const b = bridge(), a = createRippleAdapter(b);
  applyRemote(a, { f: 5, epoch: 0 }, { source: "stage" }); assert.equal(b.cleared, 0);
  applyRemote(a, { f: 5, epoch: 1 }, { source: "stage" }); assert.equal(b.cleared, 1); assert.equal(a.getState().epoch, 1);
  applyRemote(a, { f: 5, epoch: 1 }, { source: "fork" }); assert.equal(b.cleared, 2);
});
test("echo guard: applying remote state never fires onControlChange; a local edit does", async () => {
  const b = bridge(), a = createRippleAdapter(b); let fired = 0;
  const ticks = []; const off = a.onControlChange(() => fired++);
  await new Promise((r) => setTimeout(r, 300)); assert.equal(fired, 0);
  applyRemote(a, { f: 9, epoch: 0 }, { source: "stage" }); await new Promise((r) => setTimeout(r, 300)); assert.equal(fired, 0, "no echo");
  b.sim.st = { ...b.sim.st, f: 4 }; await new Promise((r) => setTimeout(r, 300)); assert.equal(fired, 1);
  off(); void ticks;
});
test("one module instance: rv-mp imports the adapter by the exact URL the session runtime uses", () => {
  const src = readFileSync(new URL("../public/ripple-tank/vr/rv-mp.js", import.meta.url), "utf8");
  assert.match(src, /from "\.\.\/\.\.\/vr-mp\/vr-mp-adapter\.js";/);
  assert.match(readFileSync(new URL("../public/vr-mp/vr-mp-session.js", import.meta.url), "utf8"), /from "\.\/vr-mp-adapter\.js";/);
});
test("parity: two devices fed the same inputs compute the same pattern and readouts", () => {
  const A = bridge(), B = bridge({ slow: true }), a = createRippleAdapter(A), b = createRippleAdapter(B);
  A.sim.st = sanitizeConfig({ ...A.sim.st, f: 8, barrier: "two", a: 2, d: 9, nodal: true, sources: [{ x: 4, y: 14 }] });
  decodeAndApply(b, encodeAdapterState(a), { source: "stage" });
  const strip = (s) => { const { slow, ...rest } = s; void slow; return rest; };
  assert.deepEqual(strip(B.sim.st), strip(A.sim.st)); assert.deepEqual(analyze(B.sim.st), analyze(A.sim.st));
  B.sim.st = { ...B.sim.st, slow: false }; // same comfort setting on both devices: the water itself must match bit for bit
  for (const x of [A, B]) { x.sim.rebuild(); x.sim.configChanged(); for (let i = 0; i < 30; i++) x.sim.advance(1 / 60, null); }
  assert.ok(A.sim.g.u.some((v) => v !== 0), "waves are running");
  assert.deepEqual(Array.from(B.sim.g.u), Array.from(A.sim.g.u));
});
