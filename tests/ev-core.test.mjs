// ev-core.js: the desktop logic lifted out of emfields-ui.js. The oracle below is the ORIGINAL desktop code from
// origin/main (git show), run with stub buttons; every op sequence must leave both in the same state with the same
// readouts. Plus the VR-only rules: limits, particle restriction (override 1), share round trip, carry, 3D parity.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as P from "../public/em-fields/emfields-physics.js";
import * as C from "../public/em-fields/vr/ev-core.js";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const seeded = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;

function oldSource() {
  try { return execFileSync("git", ["show", "origin/main:public/em-fields/emfields-ui.js"], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); }
  catch (e) { return null; }
}
const OLD = oldSource();
const OLD_HAS_LOGIC = !!OLD && OLD.includes("function stepBox(dtReal)") && !OLD.includes("createCore");
const between = (src, a, b, incl = false) => { const i = src.indexOf(a), j = src.indexOf(b, i + 1); if (i < 0 || j < 0) throw new Error("oracle slice " + a); return src.slice(i, incl ? src.indexOf("\n", j) : j); };

function makeOracle(search, rnd) {
  const reg = new Map();
  const el = (ds = {}) => ({ dataset: { ...ds }, listeners: {}, children: [], hidden: false, value: "0",
    addEventListener(t, f) { this.listeners[t] = f; }, setAttribute() {}, appendChild(c) { this.children.push(c); } });
  const $$ = (sel) => {
    // one stub element per selector, created on first use (the page queries some selectors again at run time)
    const one = (key, ds) => { if (!reg.has(key)) reg.set(key, el(ds)); return reg.get(key); };
    if (sel === "[data-particles]") return ["cyc", "sel", "box"].map((w) => one("particles:" + w, { particles: w }));
    if (sel === ".toolbar .tool") return [one("toolbar")];
    const m = /^\[data-([a-z]+)\]$/.exec(sel); if (!m) return [];
    return [one(m[1])];
  };
  const src = [
    between(OLD, "const st = {", "let dirty = true;", true),
    between(OLD, "// ---------- particles buttons", "// ---------- scene helpers"),
    between(OLD, "const sceneCharges", "// ---------- pointer"),
    between(OLD, "const qLabel", "// ---------- sync"),
    between(OLD, "function setMode(m)", '$$(".toolbar .tool")) b.addEventListener', true)
  ].join("\n");
  const names = Object.keys(P).filter((k) => /^[A-Za-z_]\w*$/.test(k));
  const MathR = Object.create(Math); MathR.random = rnd;
  const fn = new Function("P", "$$", "document", "performance", "Math", "q", "reducedMotion", "sync",
    "const {" + names.join(",") + "} = P;\n" + src + "\nreturn { st, get boxSel() { return boxSel; }, get boxSelWire() { return boxSelWire; }, stepBox, readouts: () => ({ field: readField, potential: readPotential, magnetic: readMagnetic, cyclotron: readCyc, selector: readSel, sandbox: readBox })[st.mode](), NOTES };");
  const o = fn(P, $$, { createElement: () => el() }, { now: () => 0 }, MathR, P.parseQuery(search), false, () => {});
  const click = (key, ds = {}) => { const e = reg.get(key); Object.assign(e.dataset, ds); e.listeners.click(); };
  o.op = {
    preset: (id) => click("preset", { preset: id }), wpreset: (id) => click("wpreset", { wpreset: id }),
    add: (s) => click("add", { add: String(s) }), flip: () => click("flip"), remove: () => click("remove"),
    addwire: (s) => click("addwire", { addwire: String(s) }), flipwire: () => click("flipwire"), removewire: () => click("removewire"),
    toggle: (k) => click("toggle", { toggle: k }), bdir: (d) => click("bdir", { bdir: String(d) }), edir: (d) => click("edir", { edir: String(d) }),
    boxbdir: (d) => click("boxbdir", { boxbdir: String(d) }), vdir: (d) => click("vdir", { vdir: String(d) }), tool: (t) => click("tool", { tool: t }),
    run: () => click("run"), reset: () => click("reset"), clear: () => click("clear"), match: () => click("match"),
    slider: (k, s) => { const e = reg.get("slider"); e.dataset.slider = k; e.value = String(s); e.listeners.input(); },
    mode: (m) => click("toolbar", { show: m }),
    particle: (which, id) => reg.get("particles:" + which).children.find((b) => b.dataset.part === id).listeners.click()
  };
  return o;
}
const coreOps = (c) => ({
  preset: (id) => c.applyPreset(id), wpreset: (id) => c.applyWirePreset(id), add: (s) => c.addCharge(s), flip: () => c.flipCharge(), remove: () => c.removeCharge(),
  addwire: (s) => c.addWire(s), flipwire: () => c.flipWire(), removewire: () => c.removeWire(), toggle: (k) => c.toggle(k), bdir: (d) => c.setCycDir(d),
  edir: (d) => c.setEdir(d), boxbdir: (d) => c.setBoxBdir(d), vdir: (d) => c.setVdir(d), tool: (t) => c.setTool(t), run: () => c.run(), reset: () => c.reset(),
  clear: () => c.clearAll(), match: () => c.matchSel(), slider: (k, s) => c.setSliderStep(k, s), mode: (m) => c.setMode(m), particle: (w, id) => c.setParticle(w, id)
});

const SLIDER_KEYS = ["charge", "testCharge", "current", "cycB", "cycV", "selE", "selB", "selV", "boxE", "boxB", "boxV", "slowmo"];
const TOGGLES = ["lines", "vectors", "parts", "blines", "compass", "equip", "boxEOn", "boxBOn"];
function randomOp(r) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  const k = pick(["preset", "wpreset", "add", "add", "flip", "remove", "addwire", "flipwire", "removewire", "toggle", "bdir", "edir", "boxbdir", "vdir", "tool", "run", "run", "reset", "clear", "match", "slider", "slider", "mode", "mode", "particle", "frames", "frames"]);
  switch (k) {
    case "preset": return [k, pick(Object.keys(P.PRESETS))];
    case "wpreset": return [k, pick(Object.keys(P.WIRE_PRESETS))];
    case "add": case "addwire": return [k, pick([1, -1])];
    case "toggle": return [k, pick(TOGGLES)];
    case "bdir": case "boxbdir": return [k, pick([1, -1])];
    case "edir": return [k, pick([0, 90, 180, 270])];
    case "vdir": return [k, pick([0, 45, 90, 135, 180, 225, 270, 315])];
    case "tool": return [k, pick(["move", "plus", "minus", "out", "in", "launch", "erase"])];
    case "slider": return [k, pick(SLIDER_KEYS), Math.floor(r() * 201)];
    case "mode": return [k, pick(P.MODES)];
    case "particle": { const w = pick(["cyc", "sel", "box"]); return [k, w, pick(w === "box" ? ["proton", "alpha", "electron"] : ["proton", "alpha"])]; }
    case "frames": return [k, 1 + Math.floor(r() * 30)];
    default: return [k];
  }
}
const snap = (st, sel) => JSON.stringify({ st, sel });
const selOf = (st, o) => ({ s: st.charges.indexOf(st.sel), w: st.wires.indexOf(st.selWire), bs: st.box.charges.indexOf(o.boxSel), bw: st.box.wires.indexOf(o.boxSelWire) });

test("oracle available: origin/main still holds the pre-refactor desktop logic", { skip: !OLD_HAS_LOGIC && "origin/main already refactored (oracle lives in git history)" }, () => {
  assert.ok(OLD_HAS_LOGIC);
});

test("trace equivalence: 60 random sessions of 80 ops, state and readouts identical to the original desktop code", { skip: !OLD_HAS_LOGIC && "no oracle" }, () => {
  const searches = ["", "?mode=sandbox", "?mode=cyclotron&particle=alpha", "?mode=selector&particle=electron", "?mode=magnetic&preset=opposite", "?mode=field&preset=three&particle=electron"];
  for (let s = 0; s < 60; s++) {
    const search = searches[s % searches.length];
    const o = makeOracle(search, seeded(1000 + s)), c = C.createCore({ query: P.parseQuery(search), reduced: false, now: () => 0, rnd: seeded(1000 + s) });
    const co = coreOps(c), r = seeded(77 + s), log = [];
    assert.equal(snap(c.st, selOf(c.st, c)), snap(o.st, selOf(o.st, o)), "initial state, " + search);
    for (let i = 0; i < 80; i++) {
      const [k, ...a] = randomOp(r); log.push([k, ...a].join(":"));
      if (k === "frames") {
        for (let f = 0; f < a[0]; f++) {
          if (o.st.mode === "cyclotron" && o.st.cyc.running) o.st.cyc.t += (1 / 60) * C.CYC_SLOWMO;
          if (o.st.mode === "sandbox" && o.st.box.running) o.stepBox(1 / 60);
          c.tick(1 / 60);
        }
      } else { o.op[k](...a); co[k](...a); }
      const A = snap(o.st, selOf(o.st, o)), B = snap(c.st, selOf(c.st, c));
      if (A !== B) assert.fail("state diverged at op " + i + " of session " + s + " (" + search + "): " + log.slice(-6).join(" > "));
      assert.equal(c.readouts(), o.readouts(), "readouts after " + log.slice(-3).join(" > "));
    }
  }
});

test("NOTES and readout functions are the desktop's own text", { skip: !OLD_HAS_LOGIC && "no oracle" }, () => {
  const o = makeOracle("", seeded(1));
  for (const m of P.MODES) assert.equal(C.NOTES[m], o.NOTES[m], m);
});

const core = (search = "", reduced = false) => C.createCore({ query: P.parseQuery(search), reduced, now: () => 0, rnd: seeded(5) });

test("limits: at most 8 charges and 6 wires, in both scenes", () => {
  for (const m of ["field", "sandbox"]) {
    const c = core("?mode=" + m); for (let i = 0; i < 20; i++) { c.addCharge(1); c.addWire(-1); }
    assert.equal(c.sceneCharges().length, C.MAX_CHARGES); assert.equal(c.sceneWires().length, C.MAX_WIRES);
  }
  const c = core("?mode=sandbox"); c.setMode("sandbox"); for (let i = 0; i < 20; i++) c.placeAt("plus", 0, 0);
  assert.equal(c.st.box.charges.length, 8);
});

test("override 1: Circles and Selector offer proton and alpha only; electron only in Sandbox", () => {
  assert.deepEqual(C.PARTICLES_FOR.cyc, ["proton", "alpha"]); assert.deepEqual(C.PARTICLES_FOR.sel, ["proton", "alpha"]);
  assert.ok(C.PARTICLES_FOR.box.includes("electron"));
  const c = core("?mode=cyclotron&particle=electron");
  assert.equal(c.st.cyc.part, "proton"); assert.equal(c.st.selr.part, "proton"); assert.equal(c.st.box.part, "electron");
  assert.equal(c.setParticle("cyc", "electron"), false); assert.equal(c.setParticle("sel", "electron"), false); assert.equal(c.st.cyc.part, "proton");
  assert.equal(c.setParticle("box", "electron"), true);
  assert.equal(C.applyShare(c, { v: 1, cyc: { part: "electron" }, selr: { part: "electron" } }), true);
  assert.equal(c.st.cyc.part, "proton"); assert.equal(c.st.selr.part, "proton");
});

test("sliders: step round trip and the desktop strings", () => {
  const c = core("?mode=sandbox"); c.setMode("sandbox");
  for (const k of SLIDER_KEYS) for (const s of [0, 37, 100, 163, 200]) {
    c.setMode(k === "current" ? "magnetic" : k.startsWith("box") || k === "slowmo" ? "sandbox" : "field");
    if (c.sliderDisabled(k)) continue;
    c.setSliderStep(k, s); assert.equal(c.sliderStep(k), s, k + " " + s);
    assert.equal(typeof c.sliderFmt[k](c.sliderGet[k]()), "string");
  }
  assert.match(c.sliderFmt.slowmo(1e-6), /^1 s on screen = /);
});

test("share hash: round trip, clamped, unknown and electron-in-Circles ignored", () => {
  const a = core("?mode=sandbox"); a.setMode("sandbox"); a.addCharge(-1); a.setEdir(90); a.setSliderStep("boxB", 150); a.toggle("vectors");
  const h = a.shareHash(); assert.ok(h.startsWith("#ev="));
  const s = C.decodeShare(h); const b = core(""); assert.equal(b.applyShare(s), true);
  assert.equal(JSON.stringify(b.shareState()), JSON.stringify(a.shareState()));
  assert.equal(C.decodeShare("#ev=%7Bbroken"), null); assert.equal(C.decodeShare("#other"), null); assert.equal(C.decodeShare("#ev=" + encodeURIComponent('{"v":2}')), null);
  const d = core(""); d.applyShare({ v: 1, charges: Array.from({ length: 30 }, (_, i) => ({ x: 9, y: -9, q: i % 2 ? 1 : -1 })), test: { q: 1e9 }, mode: "nope" });
  assert.equal(d.st.charges.length, 8); assert.ok(d.st.charges.every((q) => Math.abs(q.x) <= P.VIEW && Math.abs(q.y) <= P.VIEW));
  assert.ok(d.st.test.q <= P.SLIDERS.testCharge.max); assert.equal(d.st.mode, "field");
});

test("VR carry: a frame that hits maxSteps keeps the rest of its time for the next frame; flat VR equals the desktop", () => {
  const a = core("?mode=sandbox"), b = core("?mode=sandbox"); a.setMode("sandbox"); b.setMode("sandbox");
  a.run(); b.run();
  for (let i = 0; i < 40; i++) { a.stepBox(1 / 60); b.stepBox(1 / 60, { carry: true, maxSteps: 1500 }); assert.equal(b.carry, 0); }
  assert.deepEqual(b.st.box.p, a.st.box.p, "flat VR with enough steps is the desktop integrator");
  const c = core("?mode=sandbox"); c.setMode("sandbox"); c.run();
  const r1 = c.stepBox(5, { carry: true, maxSteps: 3 });   // 5 s on screen = 1 microsecond, about 25 substeps assert.ok(c.carry > 0 && r1.steps === 3, "carry " + c.carry + " steps " + r1.steps);
  const owed = c.carry; c.stepBox(0, { carry: true, maxSteps: 100000 }); assert.ok(c.carry === 0 && owed > 0);
});

test("3D rules at zero tilt with no wires trace the flat path (z stays 0)", () => {
  const a = core("?mode=sandbox"), b = core("?mode=sandbox");
  for (const c of [a, b]) { c.setMode("sandbox"); c.st.box.wires = []; c.boxSelWire = null; c.setEdir(90); c.resetBox(); }
  b.setRules("3d"); assert.equal(b.rules3d, true); a.run(); b.run();
  for (let i = 0; i < 120 && !a.st.box.status; i++) { a.stepBox(1 / 60); b.stepBox(1 / 60); }
  const p = a.st.box.p, q = b.st.box.p;
  assert.ok(Math.abs(p.x - q.x) < 1e-12 * Math.max(1, Math.abs(p.x)) + 1e-15 && Math.abs(p.y - q.y) < 1e-15 + 1e-12 * Math.abs(p.y), "x, y match");
  assert.ok(q.z === 0 && q.vz === 0); assert.equal(b.st.box.status, a.st.box.status);
});

test("3D rules: switching mid-run resets safely; tilt gives v_z and a helix readout with pitch", () => {
  const c = core("?mode=sandbox"); c.setMode("sandbox"); c.run(); c.tick(1 / 60);
  c.setRules("3d"); assert.equal(c.st.box.running, false); assert.equal(c.st.box.trail.length, 1); assert.equal(c.st.box.p.vz, 0);
  c.setTilt(30); assert.ok(Math.abs(c.st.box.p.vz - c.st.box.v * 0.5) < 1e-6 * c.st.box.v);
  c.setTilt(500); assert.equal(c.vtilt, 60);
  const txt = c.readouts(); assert.match(txt, /pitch/);
  c.setRules("flat"); assert.equal(c.st.box.p.vz, undefined);
});

test("VR text keeps the exact wording (override 5)", () => {
  assert.equal(C.VR_TEXT.speed, "A magnetic force is always perpendicular to the motion, so it never changes the speed. An electric field can speed a particle up or slow it down.");
  assert.equal(C.VR_TEXT.electronRule, "Use the right-hand rule as for a positive charge, then reverse the force direction.");
  assert.match(C.VR_TEXT.electromagnet, /^schematic electromagnet$/); assert.match(C.VR_TEXT.landscape, /clamped near the charges/);
  for (const t of Object.values(C.VR_TEXT).flat()) assert.ok(!String(t).includes("\u2014"), "no em-dash: " + t);
});
