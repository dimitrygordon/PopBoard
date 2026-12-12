// Batch 1 Class Session adapters (Plate Tectonics, E&M Fields, Seasons & Eclipses, Night Sky, Gravity Force, Gravity Sandbox,
// Gravity Well, Planet Forge): contract, sync and never-sync keys, one shared adapter module instance, Demo Lock, the
// passthrough wiring and zero solo leakage. Behaviour runs in node; the browser wiring is pinned by source checks.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createLabAdapter, hasClassContext, labXrMode, requestLabSession, pick, stripPrivate, runClock, rendererAlpha } from "../public/vr-mp/vr-mp-lab.js";
import { applyRemote, encodeAdapterState, decodeAndApply } from "../public/vr-mp/vr-mp-adapter.js";
import * as PV from "../public/plate-tectonics/vr/pv-mp.js";
import * as EV from "../public/em-fields/vr/ev-mp.js";
import * as SV from "../public/seasons/vr/sv-mp.js";
import * as NS from "../public/night-sky/ns-mp.js";
import * as GF from "../public/gravity-force/gf-mp.js";
import * as GS from "../public/gravity-sandbox/gs-mp.js";
import * as GW from "../public/gravity-well/gw-mp.js";
import * as PF from "../public/planet-forge/pf-mp.js";
import { defaultState as gfDefault } from "../public/gravity-force/gf-state.js";
import { createState as pfCreate } from "../public/planet-forge/pf-model.js?v=20261211c";

const PUB = new URL("../public/", import.meta.url).pathname;
const src = (f) => readFileSync(join(PUB, f), "utf8");
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'])\/\/.*$/gm, "$1");

// id -> [adapter module, adapter file, files that wire it (main / VR / UI)]
const LABS = {
  "plate-tectonics": [PV, "plate-tectonics/vr/pv-mp.js", ["plate-tectonics/pt-ui.js", "plate-tectonics/vr/pv-vr.js"]],
  "em-fields": [EV, "em-fields/vr/ev-mp.js", ["em-fields/emfields-ui.js", "em-fields/vr/ev-vr.js"]],
  "seasons-eclipses": [SV, "seasons/vr/sv-mp.js", ["seasons-ui.js", "seasons/vr/sv-vr.js"]],
  "night-sky": [NS, "night-sky/ns-mp.js", ["night-sky/ns-main.js", "night-sky/ns-page-ui.js"]],
  "gravity-force": [GF, "gravity-force/gf-mp.js", ["gravity-force/gf-main.js"]],
  "gravity-sandbox": [GS, "gravity-sandbox/gs-mp.js", ["gravity-sandbox/gs-main.js"]],
  "gravity-well": [GW, "gravity-well/gw-mp.js", ["gravity-well/gw-main.js"]],
  "planet-forge": [PF, "planet-forge/pf-mp.js", ["planet-forge/pf-ui.js", "planet-forge/pf-vr.js"]]
};

test("all 8 adapters export disjoint sync and never-sync key lists and a peer ring", () => {
  for (const [id, [M, file]] of Object.entries(LABS)) {
    assert.ok(Array.isArray(M.MP_KEYS) && M.MP_KEYS.length > 0, id + " MP_KEYS");
    assert.ok(Array.isArray(M.PRIVATE_KEYS) && M.PRIVATE_KEYS.length > 0, id + " PRIVATE_KEYS");
    for (const k of M.MP_KEYS) assert.ok(!M.PRIVATE_KEYS.includes(k), id + ": " + k + " is both synced and private");
    assert.ok(M.PEER_RING && M.PEER_RING.r >= 1.0 && M.PEER_RING.r <= 2.6, id + " peer ring radius keeps classmates beyond the bench");
    assert.match(src(file), /createLabAdapter\(\{[\s\S]*?id: "/, id + " uses the shared adapter factory");
    assert.match(src(file), new RegExp('id: "' + id + '"'), id + " registers under its module id");
  }
});

test("never-sync keys from the spec: who (gravity-force), student (planet-forge), comfort and view", () => {
  assert.ok(GF.PRIVATE_KEYS.includes("who") && !GF.MP_KEYS.includes("who"));
  assert.ok(PF.PRIVATE_KEYS.includes("student") && PF.PRIVATE_KEYS.includes("reached") && !PF.MP_KEYS.includes("student"));
  assert.ok(NS.PRIVATE_KEYS.includes("look") && NS.PRIVATE_KEYS.includes("vignette") && !NS.MP_KEYS.includes("look"));
  assert.ok(SV.PRIVATE_KEYS.includes("slow") && EV.PRIVATE_KEYS.includes("slowmo"));
  assert.ok(PV.PRIVATE_KEYS.includes("piece") && PV.PRIVATE_KEYS.includes("guess"), "fossil puzzle work stays on the device");
  assert.deepEqual(GS.MP_KEYS.slice(0, 2), ["left", "right"]); assert.ok(GW.MP_KEYS.includes("sun") && GW.MP_KEYS.includes("wedges"));
  for (const M of [PV, EV, SV, NS, GF, GS, GW, PF]) for (const k of ["camera", "look", "view", "slow", "slowmo", "vignette", "calm"]) assert.ok(!M.MP_KEYS.includes(k), k + " never syncs");
});

function forceBridge(over = {}) {
  const lab = { url: { ...gfDefault(), ...over }, view: "x", visited: {} }; let refreshes = 0; const locks = [], toasts = [];
  return { lab, refresh: () => refreshes++, lock: (on, r) => locks.push([on, r]), toast: (m) => toasts.push(m), anchor: () => null, env: () => [], sceneStats: () => ({}), locks, toasts, get refreshes() { return refreshes; } };
}
test("gravity-force: who=me never leaves the device and is never applied, even from a hostile payload", () => {
  const b = forceBridge({ who: "me" }), a = GF.createForceAdapter(b);
  assert.equal("who" in a.getState(), false); assert.equal(JSON.parse(encodeAdapterState(a)).who, undefined);
  applyRemote(a, { scene: "weigh", world: "mars", who: "robot", dist: 999 }, { source: "stage" });
  assert.equal(b.lab.url.who, "me"); assert.equal(b.lab.url.scene, "weigh"); assert.equal(b.lab.url.world, "mars");
  assert.ok(b.lab.url.dist <= 1e6 && Number.isFinite(b.lab.url.dist), "dist clamps");
  applyRemote(a, { scene: "nope", a: "bogus" }, { source: "peer" }); assert.equal(b.lab.url.scene, "weigh"); assert.equal(b.lab.url.a, gfDefault().a);
});

function forgeBridge() {
  let S = { ...pfCreate(), student: "Ava K.", reached: ["g1"], hand: 9.8 }; const locks = [];
  return { state: () => S, apply: (n) => { S = n; }, lock: (on, r) => locks.push([on, r]), toast() {}, anchor: () => null, environment: () => [], sceneStats: () => ({}), locks, get S() { return S; } };
}
test("planet-forge: the student's World Card name, goals and hand work never sync", () => {
  const b = forgeBridge(), a = PF.createForgeAdapter(b);
  const s = a.getState(); for (const k of ["student", "reached", "hand"]) assert.equal(k in s, false, k);
  const wire = JSON.parse(encodeAdapterState(a)); assert.equal(wire.student, undefined);
  decodeAndApply(a, JSON.stringify({ ...s, phys: { ...s.phys, M: s.phys.M * 2 }, student: "Mallory", reached: [], hand: 1 }), { source: "stage" });
  assert.equal(b.S.student, "Ava K."); assert.deepEqual(b.S.reached, ["g1"]); assert.notEqual(b.S.hand, 1, "a sent hand answer is never applied (setPhys may clear my own)");
  assert.ok(Math.abs(b.S.phys.M / s.phys.M - 2) < 1e-9, "physics input applied");
  applyRemote(a, { units: "parsecs", mode: "evil", phys: { M: -5 } }, { source: "peer" });
  assert.ok(["si", "earth"].includes(b.S.units) && ["free", "target"].includes(b.S.mode) && b.S.phys.M > 0, "clamped");
});

function fakeLab(init) {
  let st = { ...init }; const writes = [], locks = [];
  const a = createLabAdapter({ id: "probe-lab-" + Math.random().toString(36).slice(2), keys: ["x", "y", "mine"], privateKeys: ["mine"],
    read: () => st, write: (s) => { writes.push(s); st = { ...st, ...s }; }, lock: (on, r) => locks.push([on, r]) });
  return { a, set: (p) => { st = { ...st, ...p }; }, get st() { return st; }, writes, locks };
}
test("shared factory: private keys stripped both ways, unknown keys never read", () => {
  const L = fakeLab({ x: 1, y: 2, mine: "secret", derived: [1, 2] });
  assert.deepEqual(L.a.getState(), { x: 1, y: 2 }); assert.equal(L.a.keys.includes("mine"), false);
  L.a.applyState({ x: 5, mine: "stolen" }); assert.equal(L.st.mine, "secret"); assert.equal(L.st.x, 5);
  assert.deepEqual(pick({ a: 1, b: undefined, c: 3 }, ["a", "b", "c"], ["c"]), { a: 1 }); assert.deepEqual(stripPrivate({ a: 1, p: 2 }, ["p"]), { a: 1 });
});
test("echo guard: applying remote state never fires onControlChange; a local edit does", async () => {
  const L = fakeLab({ x: 1, y: 2, mine: 0 }), seen = []; const off = L.a.onControlChange((s) => seen.push(s));
  await new Promise((r) => setTimeout(r, 300)); seen.length = 0;
  applyRemote(L.a, { x: 9, y: 2 }, { source: "stage" }); await new Promise((r) => setTimeout(r, 600));
  assert.equal(seen.length, 0, "remote apply is silent");
  L.set({ y: 7 }); await new Promise((r) => setTimeout(r, 600)); off();
  assert.equal(seen.length, 1); assert.deepEqual(seen[0], { x: 9, y: 7 });
});
test("Demo Lock: setLocked reaches the lab, and a locked device snaps back to the shared state", async () => {
  const L = fakeLab({ x: 1, y: 2, mine: 0 }), seen = []; const off = L.a.onControlChange((s) => seen.push(s));
  await new Promise((r) => setTimeout(r, 300)); seen.length = 0;
  L.a.setLocked(true, "Teacher is demoing"); assert.deepEqual(L.locks.at(-1), [true, "Teacher is demoing"]); assert.equal(L.a.locked, true);
  L.set({ x: 42 }); await new Promise((r) => setTimeout(r, 700));
  assert.equal(L.st.x, 1, "reverted"); assert.equal(seen.length, 0, "a locked edit is never published");
  L.a.setLocked(false); L.set({ x: 3 }); await new Promise((r) => setTimeout(r, 600)); off();
  assert.deepEqual(L.locks.at(-1), [false, ""]); assert.equal(seen.at(-1).x, 3);
});
test("run clock: epoch bumps once per Run press; followers restart on a new epoch only", () => {
  const lead = runClock(), follow = runClock();
  let s = lead.read(true, 1.23); assert.equal(s.epoch, 1); assert.equal(lead.read(true, 5).epoch, 1);
  let r = follow.apply(s, false); assert.equal(r.restart, true); r = follow.apply(s, true); assert.equal(r.restart, false);
  lead.read(false, 5); s = lead.read(true, 0); assert.equal(s.epoch, 2); assert.equal(follow.apply(s, true).restart, true);
});

test("zero solo leakage: class context only from class URL params", () => {
  assert.equal(hasClassContext(""), false); assert.equal(hasClassContext("?xrsim=1&scene=pull"), false);
  for (const k of ["board=b1", "teacher=1", "mp=s1", "mplocal=1", "mplite=1"]) assert.equal(hasClassContext("?" + k), true, k);
  assert.equal(rendererAlpha(), false, "no location in node: solo");
});
test("immersive-ar only inside a LIVE Class Session on a capable device; one immersive-vr retry", async () => {
  assert.equal(labXrMode(null), "immersive-vr");
  assert.equal(labXrMode({ arOk: true, rt: { st: { live: false } } }), "immersive-vr", "not-yet-live board student");
  assert.equal(labXrMode({ arOk: false, rt: { st: { live: true } } }), "immersive-vr");
  assert.equal(labXrMode({ arOk: true, rt: { st: { live: true } } }), "immersive-ar");
  const asked = []; const xr = { requestSession: async (m) => { asked.push(m); if (m === "immersive-ar") throw new Error("no"); return { m }; } };
  const warn = console.warn; console.warn = () => {};
  try { const r = await requestLabSession(xr, { arOk: true, rt: { st: { live: true } } }, {}); assert.deepEqual(asked, ["immersive-ar", "immersive-vr"]); assert.equal(r.mode, "immersive-vr"); }
  finally { console.warn = warn; }
});

test("wiring: one adapter module instance (vr-mp-lab.js imported with no query string), lazy and class-gated", () => {
  for (const [id, [, file, wires]] of Object.entries(LABS)) {
    for (const f of [file, ...wires]) {
      const t = src(f);
      assert.doesNotMatch(t, /vr-mp-lab\.js\?/, f + " imports vr-mp-lab.js with a query string (splits the echo guard)");
      assert.doesNotMatch(t, /vr-mp-adapter\.js\?/, f + " imports vr-mp-adapter.js with a query string");
    }
    const all = wires.map(src).join("\n"), code = strip(all);
    assert.match(code, /import\(\s*["'][^"']*-mp\.js(\?v=\w+)?["']\s*\)/, id + " loads its adapter lazily (dynamic import)");
    assert.doesNotMatch(code, /^import [^;]*-mp\.js/m, id + " never imports its adapter statically (solo pages stay clean)");
    assert.match(code, /board|mplocal|hasClassContext|MP_CTX|mpCtx/, id + " gates on a class context");
  }
});
test("passthrough: alpha only in a class context, immersive-ar gated on live, an XR layer with environment + isAr", () => {
  for (const [id, [, , wires]] of Object.entries(LABS)) {
    const code = strip(wires.map(src).join("\n"));
    if (/WebGLRenderer\(/.test(code)) assert.match(code, /alpha: (MP_CTX|mpCtx)/, id + " WebGL alpha only with a class context");
    for (const m of code.matchAll(/requestSession\("immersive-ar"/g)) {
      const before = code.slice(Math.max(0, m.index - 400), m.index);
      assert.ok(/st\.live/.test(before) || id === "night-sky", id + ": immersive-ar request not gated on a live session");
    }
    if (id === "night-sky") assert.match(code, /const wantAr = !!\(mp && mp\.arOk && mp\.rt && mp\.rt\.st\.live && arSupported\);/, "night-sky: class policy replaces See my room only in a class context");
  }
  const mpSrc = ["vr-mp/vr-mp-lab.js", "vr-mp/vr-mp-xr.js"].map(src).join("\n");
  assert.match(mpSrc, /environment/); assert.match(mpSrc, /isAr/); assert.match(src("vr-mp/vr-mp-xr.js"), /opaque far-plane backdrop/);
  for (const f of ["gravity-force/gf-main.js", "gravity-sandbox/gs-main.js", "gravity-well/gw-main.js", "night-sky/ns-main.js", "plate-tectonics/vr/pv-vr.js", "em-fields/vr/ev-vr.js", "seasons/vr/sv-vr.js", "planet-forge/pf-vr.js"])
    assert.match(src(f), /attachLabXr\(THREE, \{[^}]*isAr:/, f + " passes isAr to the XR layer");
});
test("solo night-sky keeps See my room: the original AR path is untouched outside a class context", () => {
  const t = src("night-sky/ns-main.js");
  assert.match(t, /async function enterAR\(\) \{ return startSession\("immersive-ar"\); \}/);
});
test("no em dashes in any Batch 1 file", () => {
  const files = [...Object.values(LABS).flatMap(([, f, w]) => [f, ...w]), "vr-mp/vr-mp-lab.js", "vr-mp/vr-mp-xr.js"];
  for (const f of files) assert.ok(!src(f).includes("\u2014"), f);
});

// ---------- 2TUR code review fixes ----------
test("night-sky: a live Class Session falls back from immersive-ar to immersive-vr when AR is refused (spec 8.2.1)", () => {
  const t = src("night-sky/ns-main.js");
  const fn = t.slice(t.indexOf("async function startXR(mp)"), t.indexOf("async function setSeeRoom"));
  assert.match(fn, /if \(wantAr\) \{[\s\S]*try \{ return await startSession\("immersive-ar"\); \}/);
  assert.match(fn, /catch \(err\) \{ console\.warn\("Night Sky: immersive-ar refused, using immersive-vr", err\); if \(xrSupported\) return startSession\("immersive-vr"\); throw err; \}/);
  assert.match(fn, /return startSession\(preferredXrMode\(seeRoom, xrSupported, arSupported\)\);/, "solo path untouched");
  assert.match(t, /async function enterAR\(\) \{ return startSession\("immersive-ar"\); \}/, "solo See my room untouched");
});

import { targetResult, worldCard } from "../public/planet-forge/pf-model.js?v=20261211c";
import { summarize } from "../public/vr-mp/vr-mp-adapter.js";
import { MIN_MS, MAX_MS, MAX_SPEED } from "../public/night-sky/ns-state.js";
test("planet-forge: hostile challenge and style payloads never crash applyForge, targetResult or worldCard", () => {
  const S = { ...pfCreate(), mode: "target" };
  const hostile = [
    { challenge: { goals: "oops", constraints: 5, target: "x" }, style: { look: "<script>", star: 99, atm: {}, distance: NaN } },
    { challenge: { goals: [{}, 1], constraints: [null, "nope", "rocky", "rocky"], target: -3, band: Infinity, check: "yes" }, style: { rings: "evil", moons: "many", name: {}, surface: "red", glow: 7 } },
    { challenge: null, style: null }, { challenge: [1], style: "x" }, {},
    { challenge: { target: 1e300, band: 4, goals: null, constraints: [], check: false }, style: { distance: 9, star: "constructor", look: "__proto__" } }
  ];
  for (const h of hostile) {
    let out; assert.doesNotThrow(() => { out = PF.applyForge(S, h); }, JSON.stringify(h));
    const ch = out.challenge;
    assert.ok(Number.isFinite(ch.target) && ch.target > 0 && ch.target <= 1e6, "target finite, positive, bounded");
    assert.ok(Number.isFinite(ch.band) && ch.band >= 0 && ch.band <= 1, "band 0..1");
    assert.ok(Array.isArray(ch.constraints) && ch.constraints.every((x) => typeof x === "string") && ch.constraints.length <= 8);
    assert.ok(ch.goals === null || (Array.isArray(ch.goals) && ch.goals.every((g) => typeof g === "string")));
    assert.equal(typeof ch.check, "boolean");
    assert.ok(["rocky", "gaseous", "icy", "oceanic", "volcanic", "mixed"].includes(out.style.look), "look allowlist");
    assert.ok(["O", "B", "A", "F", "G", "K", "M"].includes(out.style.star), "star allowlist");
    assert.ok(["None", "Thin", "Earth-like", "Thick"].includes(out.style.atm), "atm allowlist");
    assert.ok(Number.isFinite(out.style.distance) && out.style.distance >= 0 && out.style.distance <= 1);
    assert.doesNotThrow(() => targetResult(out)); assert.doesNotThrow(() => worldCard(out));
  }
  const bad = PF.applyForge(S, hostile[0]);
  assert.deepEqual(bad.challenge, S.challenge, "invalid challenge fields keep the current values");
  assert.deepEqual(bad.style, S.style, "invalid style fields keep the current values");
  const good = PF.applyForge(S, { challenge: { target: 9.8, band: 0.05, constraints: ["rocky"], goals: ["white-dwarf", "neutron-star"], check: false }, style: { look: "icy", star: "M", atm: "Thin", distance: 0.2, rings: "none", moons: 9, name: "Kepler" } });
  assert.deepEqual(good.challenge, { ...S.challenge, target: 9.8, band: 0.05, constraints: ["rocky"], goals: ["white-dwarf", "neutron-star"], check: false }, "valid challenge applied");
  assert.equal(good.style.look, "icy"); assert.equal(good.style.star, "M"); assert.equal(good.style.atm, "Thin"); assert.equal(good.style.distance, 0.2);
  assert.equal(good.style.rings, "none"); assert.equal(good.style.moons, 5); assert.equal(good.style.name, "Kepler");
});

test("night-sky: summary reports clock speed, and clock t0 / w0 are bounded", () => {
  const st = { loc: null, clock: { t0: Date.UTC(2026, 0, 1), w0: Date.UTC(2026, 0, 1), speed: 600 } };
  const chips = summarize({ summaryKeys: NS.SUMMARY }, NS.nightSkyState({ ...st, timeSpec: { kind: "now" }, grid: [] }));
  assert.equal(chips.find((c) => c.label === "speed").text, "600 x");
  const cur = { lat: 0, lon: 0, clock: { t0: Date.UTC(2026, 5, 1), w0: Date.UTC(2026, 5, 1), speed: 1 }, artalpha: 1, trails: 0, mag: 5 };
  const p = NS.sanitizeNightSky({ clock: { t0: 1e300, w0: -1e300, speed: 1e9 } }, cur).clock;
  assert.equal(p.t0, MAX_MS); assert.equal(p.w0, Date.UTC(1970, 0, 1)); assert.equal(p.speed, MAX_SPEED);
  const q = NS.sanitizeNightSky({ clock: { t0: -1e300, w0: 1e300, speed: -1e9 } }, cur).clock;
  assert.equal(q.t0, MIN_MS); assert.equal(q.w0, Date.UTC(2100, 11, 31, 23, 59, 59)); assert.equal(q.speed, -MAX_SPEED);
  assert.deepEqual(NS.sanitizeNightSky({ clock: { t0: st.clock.t0, w0: st.clock.w0, speed: 600 } }, cur).clock, { t0: st.clock.t0, w0: st.clock.w0, speed: 600 }, "normal clock passes through");
});

test("seasons: the VR preload of sv-vr.js uses the same cache string as the import", () => {
  const ui = src("seasons-ui.js");
  const imp = ui.match(/import\("\.\/seasons\/vr\/sv-vr\.js\?v=(\w+)"\)/)[1];
  assert.ok(ui.includes('"seasons/vr/sv-vr.js?v=' + imp + '"'), "preload matches import " + imp);
  assert.ok(!/\["sv-vr", /.test(ui), "sv-vr no longer preloaded with the e string");
});
