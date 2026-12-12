// Planet Forge 3D voxel VR (Phase 1): 2D parity, voxel budgets, the VR console, and the Quest wiring.
// Run: node --test tests/planet-forge.test.mjs tests/planet-forge-vr.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { mockCanvas, hashPixels, viewOf, renderCases, TRANSITION_CASES, syntheticArt, RENDER_PLAN } from "./fixtures/planet-forge-render-cases.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUB = join(ROOT, "public"), PF = join(PUB, "planet-forge");
const src = (f) => readFileSync(join(PF, f), "utf8");
const GOLD = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/planet-forge-render-hashes.json"), "utf8"));

const C = await import("../public/planet-forge/pf-config.js");
const P = await import("../public/planet-forge/pf-physics.js");
const Mo = await import("../public/planet-forge/pf-model.js");
const E = await import("../public/planet-forge/pf-env.js");
const Rd = await import("../public/planet-forge/pf-render.js");
const Sm = await import("../public/planet-forge/pf-sample.js?v=20261212a"); // the instance pf-render.js uses
const V = await import("../public/planet-forge/pf-voxel.js");
const Pn = await import("../public/planet-forge/pf-vrpanel.js");
const M = { C, P, Mo, E };
const CASES = renderCases(M);
const ME = C.CONST.M_EARTH, RE = C.CONST.R_EARTH;

// ---------- 2D parity: the sampler split changed no pixel ----------
test("2D renderer is pixel-identical to the pre-VR renderer (golden hashes)", () => {
  const art = syntheticArt(), got = {};
  for (const [Pd, frames] of RENDER_PLAN) for (const [id, S] of CASES) for (const f of frames) {
    const cv = mockCanvas(); Rd.createRenderer(cv, art, Pd).draw(viewOf(M, S), f); got[id + "@" + Pd + "#" + f] = hashPixels(cv.last);
  }
  for (const [kind, id] of TRANSITION_CASES) {
    const S = CASES.find((c) => c[0] === id)[1];
    for (const age of [1, 4, 9]) { const cv = mockCanvas(); Rd.createRenderer(cv, art, 2).draw(viewOf(M, S, { transition: { kind, age } }), 20 + age); got["tr:" + kind + "@" + age] = hashPixels(cv.last); }
  }
  assert.equal(Object.keys(got).length, Object.keys(GOLD).length);
  const bad = Object.keys(GOLD).filter((k) => got[k] !== GOLD[k]);
  assert.deepEqual(bad, [], "2D frames changed: " + bad.join(", "));
});

test("shared sampler: one source for dithering, palettes and Section 13 tints", () => {
  assert.equal(Rd.dither, Sm.dither);
  assert.equal(Rd.hex, Sm.hex);
  assert.equal(Sm.LEVELS.length, 5, "5-level stepping");
  for (const f of ["pf-render.js", "pf-voxel.js"]) assert.match(src(f), /from "\.\/pf-sample\.js\?v=20261212a"/, f + " uses the shared sampler");
  assert.doesNotMatch(src("pf-voxel.js"), /from "\.\/pf-env\.js/, "voxels get the thermal tint through pf-sample.js, not a second copy");
  // Bayer 4x4 thresholds: a level-k dither lights k of every 16 cells
  for (const k of [0, 4, 8, 12, 16]) { let n = 0; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) if (Sm.dither(x, y, k / 16)) n++; assert.equal(n, k); }
});

// ---------- voxels ----------
test("hollow shells are one voxel thick and watertight", () => {
  for (const R of [3, 8, 20, 38]) {
    const sh = V.hollowShell(R), set = new Set();
    for (let i = 0; i < sh.length; i += 3) set.add(sh[i] + "," + sh[i + 1] + "," + sh[i + 2]);
    assert.equal(set.size, sh.length / 3, "no duplicates at R=" + R);
    const inside = (x, y, z) => x * x + y * y + z * z <= R * R;
    for (let i = 0; i < sh.length; i += 3) {
      const [x, y, z] = [sh[i], sh[i + 1], sh[i + 2]];
      assert.ok(inside(x, y, z));
      assert.ok([[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].some(([a, b, c]) => !inside(x + a, y + b, z + c)), "surface voxel");
    }
    // watertight: every axis line through the ball meets the shell where it enters
    for (let y = -R + 1; y < R; y += 3) for (let z = -R + 1; z < R; z += 3) {
      let x = -R - 1; while (x <= R && !inside(x, y, z)) x++;
      if (x <= R) assert.ok(set.has(x + "," + y + "," + z));
    }
    assert.ok(V.shellCount(R) < 4 * Math.PI * R * R * 1.6, "hollow, not solid");
  }
});

test("every case stays well under the 50k instance budget, and each object has voxels", () => {
  let worst = 0;
  for (const [id, S] of CASES) for (const f of [0, 7]) {
    const view = viewOf(M, S), b = V.buildVoxels(view, f, {});
    const host = V.buildHostStar(view.style.star, f), sky = V.buildSky(f), total = b.total + host.n + sky.n;
    worst = Math.max(worst, total);
    assert.ok(total < V.VOX.budget * 0.8, id + " uses " + total + " voxels");
    assert.ok(b.layers.some((l) => l.n > 0), id + " is empty");
    for (const l of b.layers) { assert.equal(l.pos.length, l.n * 3); assert.equal(l.col.length, l.n * 3); assert.equal(l.scl.length, l.n); }
  }
  assert.ok(worst > 1000);
});

test("transitions and exotic objects build in 3D", () => {
  for (const [kind, id] of TRANSITION_CASES) {
    const S = CASES.find((c) => c[0] === id)[1];
    for (const age of [1, 5, 11]) { const b = V.buildVoxels(viewOf(M, S, { transition: { kind, age } }), 20 + age, {}); assert.ok(b.total > 0 && b.total < V.VOX.budget, kind + "@" + age); }
  }
  const kinds = new Set(CASES.map(([, S]) => V.buildVoxels(viewOf(M, S), 3, {}).kind));
  for (const k of ["rocky", "gas-giant", "star", "white-dwarf", "neutron-star", "black-hole", "fluff", "small-body", "unstable", "too-compressed", "brown-dwarf"]) assert.ok(kinds.has(k), "covers " + k);
});

test("layers follow the scene: rings, moons, halo, altitude overlay, tails", () => {
  const ids = (S, f = 2) => new Set(V.buildVoxels(viewOf(M, S), f, {}).layers.filter((l) => l.n).map((l) => l.id));
  const base = Mo.createState();
  const earth = Mo.setPhys(base, { M: ME, R: RE });
  let s = ids(Mo.setStyle(earth, { rings: "saturn", moons: 3 }));
  for (const k of ["shell", "halo", "rings", "moons", "tracks"]) assert.ok(s.has(k), k);
  s = ids(Mo.setStyle(earth, { rings: "none", moons: 0 }));
  assert.ok(!s.has("rings") && !s.has("moons"));
  s = ids(Mo.setStyle(earth, { atm: "None" }));
  assert.ok(!s.has("halo"), "no halo without air");
  const alt = V.buildVoxels(viewOf(M, Mo.setPhys(earth, { h: 4e5, altitudeOn: true })), 0, {}).layers.find((l) => l.overlay);
  assert.ok(alt && alt.n > 0, "altitude overlay (R and h) draws over the scene");
  const hot = CASES.find((c) => c[0] === "hot-jupiter");
  if (hot) assert.ok(V.buildVoxels(viewOf(M, hot[1]), 4, {}).layers.some((l) => l.id === "fx" && l.n > 0), "hot gas outflow");
});

test("halo keeps only voxels outside the body's disc, so it never hides the planet", () => {
  const S = Mo.setStyle(Mo.setPhys(Mo.createState(), { M: ME, R: RE }), { rings: "none", moons: 0 });
  const eye = [0, 0, 1], b = V.buildVoxels(viewOf(M, S), 0, { eye }), halo = b.layers.find((l) => l.id === "halo");
  for (let i = 0; i < halo.n; i++) { const z = halo.pos[i * 3 + 2], d = Math.hypot(halo.pos[i * 3], halo.pos[i * 3 + 1], z); assert.ok(Math.abs(z / d) < 0.5); }
});

test("voxel palette: every color is a palette color or a stepped mix, no smooth gradients", () => {
  const S = Mo.setPhys(Mo.createState(), { M: ME, R: RE }), b = V.buildVoxels(viewOf(M, S), 0, {});
  const shell = b.layers.find((l) => l.id === "shell"), cols = new Set();
  for (let i = 0; i < shell.n; i++) cols.add(shell.col[i * 3] + "," + shell.col[i * 3 + 1] + "," + shell.col[i * 3 + 2]);
  assert.ok(cols.size <= 24, "shell uses " + cols.size + " colors");
});

// ---------- the VR console ----------
const panelViews = (S) => {
  const ui = Pn.createUI(), out = [];
  for (const t of Pn.TABS) {
    if (t.id === "style") for (const p of Pn.STYLE_PAGES) out.push(["style/" + p.id, Pn.layout(S, { ...ui, tab: "style", stylePage: p.id })]);
    else out.push([t.id, Pn.layout(S, { ...ui, tab: t.id })]);
  }
  for (const sub of ["worlds", "targets", "constraints"]) out.push([sub, Pn.layout(S, { ...ui, sub })]);
  out.push(["keypad", Pn.layout(S, { ...ui, sub: "keypad", kp: { field: "M", buf: "" } })]);
  out.push(["keyboard", Pn.layout(S, { ...ui, sub: "keyboard", kb: { field: "name", buf: "" } })]);
  return out;
};

test("console: Quest sizes (text >= 56 px, targets >= 112 px on a 1024 px canvas), inside the canvas", () => {
  assert.equal(Pn.PANEL.W, 1024);
  assert.ok(Pn.PANEL.FONT >= 56 && Pn.PANEL.HIT >= 112 && Pn.PANEL.REPAINT_MS >= 300);
  for (const S of [Mo.createState(), Mo.setPhys(Mo.createState(), { M: 2.8e30, R: 1e4 })]) for (const [name, items] of panelViews(S)) {
    for (const it of items) {
      assert.ok(it.x >= 0 && it.y >= 0 && it.x + it.w <= Pn.PANEL.W && it.y + it.h <= Pn.PANEL.H, name + ": " + it.id + " inside");
      if (it.kind === "btn" || it.kind === "handle") assert.ok(it.w >= 112 && it.h >= 112, name + ": " + it.id + " is " + it.w + "x" + it.h);
      if (it.kind === "btn" || it.kind === "text") assert.ok((it.font || Pn.PANEL.FONT) >= 56, name + ": " + it.id + " font");
    }
    const btns = items.filter((i) => i.kind === "btn");
    for (let a = 0; a < btns.length; a++) for (let b = a + 1; b < btns.length; b++) {
      const p = btns[a], q = btns[b], overlap = p.x < q.x + q.w && q.x < p.x + p.w && p.y < q.y + q.h && q.y < p.y + p.h;
      assert.ok(!overlap, name + ": " + p.id + " overlaps " + q.id);
    }
    assert.ok(items.some((i) => i.id === "exit"), name + " has EXIT VR");
    assert.ok(items.some((i) => i.kind === "handle"), name + " has a move handle");
  }
});

test("console: five tabs, and the Card tab says to exit VR to export", () => {
  assert.deepEqual(Pn.TABS.map((t) => t.id), ["physics", "telemetry", "challenge", "style", "card"]);
  const card = Pn.layout(Mo.createState(), { ...Pn.createUI(), tab: "card" });
  const ex = card.find((i) => i.act && i.act.t === "export");
  assert.ok(ex && /EXIT VR/i.test(ex.label));
  assert.equal(Pn.act(Mo.createState(), Pn.createUI("card"), ex).exit, "export");
});

test("keypad: scientific notation feeds parseNumber, and APPLY uses the desktop setters", () => {
  const type = (keys) => keys.reduce((b, k) => Pn.keypadPress(b, k), "");
  assert.equal(Mo.parseNumber(type(["5", ".", "9", "7", "e", "2", "4"])), 5.97e24);
  assert.equal(Mo.parseNumber(type(["6", ".", "6", "7", "x10^", "sign", "1", "1"])), 6.67e-11);
  assert.equal(type(["1", "2", "back"]), "1");
  assert.equal(type(["1", "2", "clear"]), "");
  const S0 = Mo.createState();
  // M and R in Earth units (the default), h in m, teacher target, hand calc
  let S = Pn.commitField(S0, "M", "2");
  assert.ok(S && Math.abs(S.phys.M - 2 * ME) < 1e15);
  S = Pn.commitField(S0, "R", "6.371e6");
  assert.ok(S);
  const h = Pn.commitField(S0, "h", "4e5");
  assert.equal(h.phys.h, 4e5); assert.equal(h.phys.altitudeOn, S0.phys.altitudeOn, "h KEYS acts like the desktop h box: it does not switch altitude on");
  assert.equal(Pn.commitField(S0, "M", "abc"), null, "bad input is refused, not guessed");
  const t = Pn.commitField(S0, "target", "15");
  assert.equal(t.challenge.target, 15);
  const hand = Pn.commitField(S0, "hand", "9.8");
  assert.deepEqual(hand.hand, Mo.submitHand(S0, 9.8).hand);
  // the panel goes through the same model the page uses
  assert.deepEqual(Pn.commitField(S0, "M", "3").phys, Mo.setPhys(S0, { M: Pn.commitField(S0, "M", "3").phys.M }).phys);
});

test("reference worlds (14) and targets page through the console", () => {
  assert.equal(C.REFERENCE_WORLDS.length, 14);
  const seen = new Set(); let ui = { ...Pn.createUI(), sub: "worlds" }, S = Mo.createState();
  for (let pg = 0; pg < 6; pg++) {
    const items = Pn.layout(S, ui);
    items.filter((i) => i.id.startsWith("world:")).forEach((i) => seen.add(i.id));
    const next = items.find((i) => i.act && i.act.t === "page" && i.act.d > 0 && !i.disabled);
    if (!next) break;
    ui = Pn.act(S, ui, next).ui;
  }
  assert.equal(seen.size, 14);
  const pick = Pn.layout(S, { ...Pn.createUI(), sub: "worlds" }).find((i) => i.id === "world:jupiter" || i.id.startsWith("world:"));
  const r = Pn.act(S, { ...Pn.createUI(), sub: "worlds" }, pick);
  const w = C.REFERENCE_WORLDS.find((x) => "world:" + x.id === pick.id);
  assert.equal(r.S.phys.M, w.M); assert.equal(r.S.phys.R, w.R);
  const tg = new Set(); ui = { ...Pn.createUI("challenge"), sub: "targets" };
  for (let pg = 0; pg < 6; pg++) { const items = Pn.layout(S, ui); items.filter((i) => i.id.startsWith("tg:")).forEach((i) => tg.add(i.id)); const next = items.find((i) => i.act && i.act.t === "page" && i.act.d > 0 && !i.disabled); if (!next) break; ui = Pn.act(S, ui, next).ui; }
  assert.equal(tg.size, C.CHALLENGE.targets.length + 1, "every target plus the teacher value");
});

test("style tab: Section 13 locks show their reason on hover; AUTO, 8 swatches and hue steps", () => {
  const hot = CASES.find((c) => c[0] === "locked-hot" || c[0] === "stripped");
  const S = hot ? hot[1] : Mo.createState();
  const items = Pn.layout(S, { ...Pn.createUI("style"), stylePage: "air" });
  const off = items.filter((i) => i.disabled);
  for (const it of off) { assert.ok(it.why, it.id + " has a reason"); const hv = Pn.layout(S, { ...Pn.createUI("style"), stylePage: "air", hover: it.id }).find((i) => i.id === "info"); assert.ok(hv.lines.join(" ").length > 0); }
  const col = Pn.layout(Mo.createState(), { ...Pn.createUI("style"), stylePage: "color" });
  assert.equal(col.filter((i) => i.swatch).length, 8);
  assert.ok(col.some((i) => i.act && i.act.t === "color" && i.act.c === "auto"), "AUTO");
  assert.ok(col.some((i) => i.act && i.act.t === "hue"));
  assert.match(Pn.hueStep("#FF5D8F", 30), /^#[0-9A-F]{6}$/);
});

test("name chips and the on-screen keyboard set the world name through setStyle", () => {
  assert.ok(Pn.NAME_CHIPS.length >= 4);
  let b = ""; for (const k of "NOVA") b = Pn.keyboardPress(b, k, 24);
  assert.equal(b, "NOVA");
  const S0 = Mo.createState();
  let r = Pn.act(S0, Pn.createUI("card"), { act: { t: "keyboard", field: "name" } });
  r = Pn.act(S0, { ...r.ui, kb: { ...r.ui.kb, buf: "KEPLER-X" } }, { act: { t: "kbkey", key: "done" } });
  assert.equal(r.S.style.name, Mo.setStyle(S0, { name: "KEPLER-X" }).style.name);
  r = Pn.act(S0, { ...Pn.createUI("card"), sub: "keyboard", kb: { field: "student", buf: "ADA" } }, { act: { t: "kbkey", key: "done" } });
  assert.equal(r.S.student, Mo.setStudent(S0, "ADA").student);
});

// ---------- Quest wiring (pf-vr.js runs only in a browser) ----------
test("Quest conventions in pf-vr.js and the gated Enter VR button", () => {
  const vr = src("pf-vr.js"), ui = src("pf-ui.js"), html = readFileSync(join(PUB, "study-planet-forge.html"), "utf8");
  const enter = vr.slice(vr.indexOf("async function enterVR"), vr.indexOf("// ---------- ?xrsim=1"));
  assert.match(enter.slice(enter.indexOf("await ")), /^await navigator\.xr\.requestSession\("immersive-(ar|vr)"/, "requestSession is the first await");
  assert.match(enter, /requestSession\("immersive-vr"/, "solo path stays immersive-vr");
  assert.ok(enter.indexOf("rig()") < enter.indexOf("setSession"), "controller rig before setSession");
  assert.ok(enter.indexOf("setFoveation(1)") > 0 && enter.indexOf("setFoveation(1)") < enter.indexOf("setSession"));
  assert.match(vr, /setAnimationLoop\(frameLoop\)/);
  assert.match(vr, /function freshRay\(i\) \{[^}]*updateMatrixWorld\(true\)[^}]*updateWorldMatrix\(true, false\)/);
  assert.match(vr, /new THREE\.InstancedMesh\(geo/);
  assert.match(vr, /MeshBasicMaterial/);
  assert.doesNotMatch(vr, /MeshStandardMaterial|MeshLambertMaterial|MeshPhongMaterial/, "unlit only");
  assert.match(ui, /isSessionSupported\("immersive-vr"\)/);
  assert.match(ui, /vrBtn\.hidden = !\(xrOk \|\| xrSim\)/);
  assert.match(html, /<button id="vrBtn"[^>]* hidden/);
  assert.match(html, /pf-ui\.js\?v=20261212f/);
  assert.match(html, /planet-forge\.css\?v=20261212a/);
  // one copy of the shared modules: every import of an unchanged module uses the same version string
  const all = ["pf-ui.js", "pf-vr.js", "pf-voxel.js", "pf-vrpanel.js", "pf-render.js", "pf-sample.js"].map(src).join("\n");
  const versions = {};
  for (const m of all.matchAll(/from "\.\/(pf-[a-z]+\.js)\?v=(\w+)"/g)) (versions[m[1]] ||= new Set()).add(m[2]);
  for (const [f, set] of Object.entries(versions)) assert.equal(set.size, 1, f + " is imported with " + [...set].join(", "));
});

test("VR drives the same state: no physics in the VR files", () => {
  for (const f of ["pf-vr.js", "pf-vrpanel.js", "pf-voxel.js"]) {
    const s = src(f);
    assert.doesNotMatch(s, /6\.674|G_CONST|CONST\.G\b/, f + " computes no gravity of its own");
  }
  assert.match(src("pf-vr.js"), /api\.apply\(/);
  assert.match(src("pf-ui.js"), /!vrOn\) \{ frame\+\+; draw\(\)/, "2D scene pauses while VR is up");
});

// ============ Round 2 ============
const vrSrc = src("pf-vr.js"), voxSrc = src("pf-voxel.js"), uiSrc = src("pf-ui.js");
const bodyOf = (id, S, f = 3, extra = {}) => V.buildVoxels(viewOf(M, S), f, { eye: [0, 0, 1], ...extra }).layers.find((l) => l.id === id);
const maxR = (l) => { let m = 0; for (let i = 0; i < l.n; i++) m = Math.max(m, Math.hypot(l.pos[i * 3], l.pos[i * 3 + 1], l.pos[i * 3 + 2]) + l.scl[i] / 2); return m; };
const stateOf = (id) => CASES.find((c) => c[0] === id)[1];
const lum = (c) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
const colAt = (l, i) => [l.col[i * 3], l.col[i * 3 + 1], l.col[i * 3 + 2]];
const fakeMeasure = (perChar) => (t) => t.length * perChar;

test("R2 #1 neutron star is smaller than the Earth-sized white dwarf, in 3D and in 2D", () => {
  const ns = bodyOf("body", stateOf("neutron")), wd = bodyOf("body", stateOf("sirius-b"));
  assert.ok(maxR(ns) >= 3 && maxR(ns) <= 4.2, "neutron star radius " + maxR(ns));
  assert.ok(maxR(ns) < maxR(wd), "neutron star " + maxR(ns) + " < white dwarf " + maxR(wd));
  const rd = src("pf-render.js");
  assert.match(rd, /"white-dwarf": 5 \* ks, "neutron-star": 6 \* ks/);
});

test("R2 #2 stars and remnants get no host star and a fixed light; planets keep theirs", () => {
  for (const id of ["neutron", "sirius-b", "sun"]) assert.equal(E.environment(stateOf(id).phys, stateOf(id).style).kind, "NONPLANET", id);
  assert.match(vrSrc, /const nonplanet = !!view\.env && view\.env\.kind === "NONPLANET"/);
  assert.match(vrSrc, /if \(nonplanet\) pools\.host\.keep\(NONE\)/);
  assert.match(vrSrc, /const k = nonplanet \? 1 :/, "light direction fixed for non-planets");
  assert.match(vrSrc, /else pools\.host\.upload\(buildHostStar/);
});

test("R2 #3 white dwarf: no halo, a bright ice-white core, only four minimal spikes", () => {
  const b = V.buildVoxels(viewOf(M, stateOf("sirius-b")), 3, { eye: [0, 0, 1] });
  assert.deepEqual(b.layers.map((l) => l.id).sort(), ["body", "spikes"], "no halo layer");
  const body = b.layers.find((l) => l.id === "body"), sp = b.layers.find((l) => l.id === "spikes");
  assert.ok(maxR(body) > 5.5, "core enlarged");
  let white = 0; for (let i = 0; i < body.n; i++) if (lum(colAt(body, i)) > 235) white++;
  assert.ok(white / body.n > 0.5, "blazing core");
  for (let i = 0; i < sp.n; i++) assert.ok(lum(colAt(sp, i)) > 170, "spikes never fade to a dark muddy grey");
  const dirs = new Set(); for (let i = 0; i < sp.n; i++) { const x = sp.pos[i * 3], y = sp.pos[i * 3 + 1], d = Math.hypot(x, y, sp.pos[i * 3 + 2]); if (d > 9.5) dirs.add(Math.round(x / d) + "," + Math.round(y / d)); } // past the tight core shimmer
  for (let i = 0; i < sp.n; i++) { const x = sp.pos[i * 3], y = sp.pos[i * 3 + 1], d = Math.hypot(x, y, sp.pos[i * 3 + 2]); const onAxis = Math.abs(x) < 1.6 || Math.abs(y) < 1.6; if (!onAxis) assert.ok(d <= 8.3, "core shimmer stays within 2 voxels of the core: " + d); }
  assert.ok(sp.n < 400, "minimal spikes");
  assert.ok(dirs.size <= 4, "four points: " + [...dirs]);
});

test("R2 #4 host star corona is warm (Leo's gold and peach ramp), with four crisp spikes", async () => {
  const h = V.buildHostStar("G", 2, [0, 0, 1]);
  let warm = 0; for (let i = 0; i < h.n; i++) { const [r, g, b] = colAt(h, i); if (r >= g && g >= b) warm++; assert.ok(r >= 60, "no void-darkened grey: " + [r, g, b]); }
  assert.equal(warm, h.n, "every host voxel is warm");
  const disc = (await import("../public/planet-forge/pf-palette.js")).PALETTE.star_radius_feel_px.G; let far = 0;
  for (let i = 0; i < h.n; i++) if (Math.hypot(h.pos[i * 3], h.pos[i * 3 + 1], h.pos[i * 3 + 2]) > disc * 2.6) far++;
  assert.ok(far > 8, "diffraction spikes reach out past the corona: " + far);
  assert.doesNotMatch(src("pf-voxel.js").slice(src("pf-voxel.js").indexOf("function hostStarInner"), src("pf-voxel.js").indexOf("function* chunk3")), /mix\(VOID/, "corona never mixes toward the void");
});

test("R2 #5 atmosphere halo is sparse and sits on the lit limb", () => {
  const earth = Mo.setStyle(Mo.setPhys(Mo.createState(), { M: ME, R: RE }), { rings: "none", moons: 0 });
  const L = [-0.72, 0.5, 0.48], n = Math.hypot(...L), halo = V.buildVoxels(viewOf(M, earth), 0, { eye: [0, 0, 1], L }).layers.find((l) => l.id === "halo");
  const shell = V.buildVoxels(viewOf(M, earth), 0, { eye: [0, 0, 1], L }).layers.find((l) => l.id === "shell");
  assert.ok(halo.n < shell.n * 0.3, "halo " + halo.n + " vs shell " + shell.n);
  let lit = 0, dark = 0; for (let i = 0; i < halo.n; i++) { const d = (halo.pos[i * 3] * L[0] + halo.pos[i * 3 + 1] * L[1] + halo.pos[i * 3 + 2] * L[2]) / n; d > 0 ? lit++ : dark++; }
  assert.ok(lit > dark * 2, "lit " + lit + " dark " + dark);
});

test("R2 #6 console sits well right of the planet, outside the widest ring, moon track and black hole disk", () => {
  const m = /const PANEL_POS = new THREE\.Vector3\(([\d.-]+), ([\d.-]+), ([\d.-]+)\)/.exec(vrSrc), pl = /const PLANET_POS = new THREE\.Vector3\(([\d.-]+), ([\d.-]+), ([\d.-]+)\)/.exec(vrSrc);
  const [px, , pz] = m.slice(1).map(Number), [cx, , cz] = pl.slice(1).map(Number);
  const left = px - 0.28, ang = (x, z) => Math.atan2(x, -z) * 180 / Math.PI; // PANEL_W / 2; angles seen from the viewer at the origin
  const widest = Math.max(...CASES.map(([, S]) => { const v = viewOf(M, S), b = V.buildVoxels(v, 0, {}); return b.layers.filter((l) => l.n && !l.overlay).reduce((a, l) => Math.max(a, maxR(l)), 0); }).filter((r) => r < 140));
  assert.ok(ang(left, pz) > ang(cx + widest * V.VOX.size, cz) + 5, "panel edge " + ang(left, pz).toFixed(1) + " deg vs widest object edge " + ang(cx + widest * V.VOX.size, cz).toFixed(1) + " deg");
  assert.ok(pz > cz, "console is nearer the viewer than the planet");
});

test("R2 #7 wrap measures real text width; g sits on its own line; no truncation on the card; sci notation never splits", () => {
  Pn.setMeasure(fakeMeasure(20));
  try {
    for (const l of Pn.wrap("Check each step: units in kg and m, r squared, and G = 6.67 x 10^-11. Then try again with care.", 992)) assert.ok(l.length * 20 <= 992 - 16, l);
    const joined = Pn.wrap("g = 1.29 x 10^12 m/s2 on a very dense little object indeed yes", 400);
    assert.ok(joined.some((l) => l.includes("1.29 x 10^12")), "the number stays whole: " + joined.join("|"));
    const bh = Mo.shrinkToBlackHole(Mo.setPhys(Mo.createState(), { M: 2e30 })), ns = stateOf("neutron");
    for (const S of [Mo.createState(), ns, bh]) {
      const info = Pn.layout(S, Pn.createUI()).find((i) => i.id === "info");
      assert.match(info.lines[0], /^CLASS \[/);
      assert.ok(info.lines.length >= 2 && /^(g = |No surface g)/.test(info.lines[1]), "g on its own second line: " + info.lines.join(" | "));
    }
    const card = Pn.layout(Mo.setStyle(Mo.createState(), { name: "A Very Long World Name" }), { ...Pn.createUI("card") });
    const sum = card.find((i) => i.id === "cardSum").lines.join(" ");
    assert.ok(!sum.includes("\u2026"), "no ellipsis"); assert.match(sum, /ROCKY PLANET|MOST LIKE/);
    assert.ok(!/\.slice\(0, 34\)/.test(src("pf-vrpanel.js").replace(/kpDisp[^\n]*/g, "")), "no 34-char truncation left");
    const sunCard = Pn.layout(stateOf("sun"), Pn.createUI("card")).find((i) => i.id === "cardSum").lines.join(" ");
    assert.ok(sunCard.toUpperCase().includes("STAR"), sunCard);
  } finally { Pn.setMeasure(null); }
});

test("R2 #8 black hole: a three-deep warm photon ring, a denser hotter inner disk, still no jets", () => {
  const b = V.buildVoxels(viewOf(M, stateOf("shrunk")), 3, { eye: [0, 0, 1] });
  const pr = b.layers.find((l) => l.id === "photon"), dk = b.layers.find((l) => l.id === "disk");
  const radii = new Set(); for (let i = 0; i < pr.n; i++) radii.add(Math.round(Math.hypot(pr.pos[i * 3], pr.pos[i * 3 + 1])));
  assert.ok(radii.size >= 3, "radial depth " + [...radii]);
  const cols = new Set(); for (let i = 0; i < pr.n; i++) cols.add(colAt(pr, i).join(","));
  assert.ok(cols.size >= 3, "white to amber falloff");
  for (let i = 0; i < pr.n; i++) { const [r, g, bl] = colAt(pr, i); assert.ok(r >= g && g >= bl, "warm"); }
  assert.ok(dk.n > 1600, "disk density " + dk.n);
  assert.ok(!b.layers.some((l) => /jet/i.test(l.id)), "no polar jets");
});

test("R2 #9 the far sky has a faint purple stippled nebula", () => {
  const sky = V.buildSky(3);
  let neb = 0, bright = 0;
  for (let i = 0; i < sky.n; i++) { const [r, g, b] = colAt(sky, i), big = sky.scl[i] >= 0.4; if (big) { neb++; assert.ok(b >= g && lum([r, g, b]) < 110, "low contrast"); if (r > g) bright++; } }
  assert.ok(neb > 300, "nebula voxels " + neb);
  assert.ok(bright / neb > 0.3, "purple tinted");
  assert.ok(sky.n <= V.VOX.caps.sky);
});

test("R2 #10 preview URL aliases and settled captures", () => {
  assert.equal(Pn.normTab("data"), "telemetry"); assert.equal(Pn.normTab("target"), "challenge"); assert.equal(Pn.normTab("Style"), "style");
  assert.equal(Pn.normTab("nonsense"), "physics"); assert.equal(Pn.createUI("data").tab, "telemetry");
  assert.doesNotThrow(() => Pn.layout(Mo.createState(), { ...Pn.createUI(), tab: "bogus" }));
  for (const k of ["pulsar", "whitedwarf", "blackhole"]) assert.match(vrSrc, new RegExp(k + ":"));
  assert.match(vrSrc, /if \(frozen != null && view\.transition\) view = \{ \.\.\.view, transition: null \}/);
});

// ---------- 2TUR P1 and P2 ----------
test("P1: the hand-calc hint keeps its G constant (4 lines), and a failing build lists every broken rule", () => {
  let S = Mo.submitHand({ ...Mo.createState(), mode: "target", challenge: { ...Mo.createState().challenge, check: true } }, 123);
  const items = Pn.layout(S, Pn.createUI("challenge")), res = items.find((i) => i.id === "handRes");
  assert.ok(res.lines.length <= 4 && res.lines.join(" ").includes("6.67 x 10^-11"), res.lines.join(" | "));
  const sun = { ...stateOf("sun"), mode: "target", challenge: { ...Mo.createState().challenge, constraints: ["no-star", "denser-than-water", "rocky"], goals: null, check: false } };
  const line = Pn.statusLine(sun);
  for (const t of ["star or remnant", "rocky"]) assert.ok(line.includes(t), t + " in: " + line);
  const sub = Pn.layout(sun, { ...Pn.createUI("challenge"), sub: "status" }).find((i) => i.id === "stAll");
  assert.ok(sub.lines.join(" ").includes("not a rocky world"), "the full list is one tap away");
});

test("P1: moons +/- on a non-planet explain why (not a generic line), and the AIR page says so too", () => {
  const items = Pn.layout(stateOf("neutron"), { ...Pn.createUI("style"), stylePage: "air" });
  for (const id of ["moons:-1", "moons:+1"]) { const it = items.find((i) => i.id === id); assert.ok(it.disabled && it.why && !/most|left to remove/i.test(it.why), id + ": " + it.why); }
  assert.ok(items.find((i) => i.id === "airWhy").lines.join(" ").length > 10);
});

test("P1: a new world never finishes the old body's colors; sync builds are sliced", () => {
  assert.match(vrSrc, /if \(sync\) job = null;/);
  assert.match(vrSrc, /if \(!hasJob\) job = null;/);
  assert.doesNotMatch(vrSrc, /runJob\(Infinity\)/, "no unbounded job in one frame");
  assert.match(vrSrc, /runJob\(SLICE_SYNC_MS\)/);
});

test("P1: builds can recycle their buffers (no per-step allocation) and stay correct", () => {
  const S = stateOf("earth"), a = V.buildVoxels(viewOf(M, S), 1, { reuse: true }), sa = a.layers.find((l) => l.id === "rings") || a.layers[0];
  const bufA = sa.pos.buffer, copyA = Array.from(sa.col.slice(0, 30));
  const b = V.buildVoxels(viewOf(M, S), 1, { reuse: true }), sb = b.layers.find((l) => l.id === sa.id);
  assert.equal(sb.pos.buffer, bufA, "same typed buffer");
  assert.deepEqual(Array.from(sb.col.slice(0, 30)), copyA, "same colors");
  const c = V.buildVoxels(viewOf(M, S), 1, {}), d = V.buildVoxels(viewOf(M, S), 1, {});
  assert.notEqual(c.layers.find((l) => l.id === "halo").pos.buffer, d.layers.find((l) => l.id === "halo").pos.buffer, "default builds stay independent");
  assert.deepEqual(Array.from(c.layers.find((l) => l.id === sa.id).col), Array.from(sb.col.slice(0, sb.n * 3)), "reuse changes no voxel");
});

test("P2: keypad blocks a dot in the exponent, says 'must be positive', and shows the tail of long input", () => {
  const type = (keys) => keys.reduce((b, k) => Pn.keypadPress(b, k), "");
  assert.equal(type(["5", "e", "."]), "5e"); assert.equal(type(["5", "x10^", "."]), "5x10^");
  const S = Mo.createState(), ui = { ...Pn.createUI(), sub: "keypad", kp: { field: "M", buf: "-5" } };
  const r = Pn.act(S, ui, Pn.layout(S, ui).find((i) => i.id === "kp:apply"));
  assert.match(r.ui.msg, /positive/i); assert.equal(r.S, S);
  Pn.setMeasure(fakeMeasure(30));
  try {
    const long = { ...Pn.createUI(), sub: "keypad", kp: { field: "M", buf: "123456789012345678901234x10^-12" } };
    const disp = Pn.layout(S, long).find((i) => i.id === "kpDisp").lines[0];
    assert.ok(disp.startsWith("\u2026") && disp.endsWith("^-12_"), "tail shown: " + disp);
  } finally { Pn.setMeasure(null); }
});

test("P2: keyboard keeps mixed case; x10 and + disable at the slider ends", () => {
  const S0 = Mo.setStyle(Mo.createState(), { name: "Kepler Nine" });
  let r = Pn.act(S0, Pn.createUI("card"), { act: { t: "keyboard", field: "name" } });
  assert.equal(r.ui.kb.buf, "Kepler Nine");
  const kb = Pn.layout(S0, r.ui);
  assert.ok(kb.some((i) => i.id === "kb:A" && i.label === "A"));
  r = Pn.act(S0, r.ui, kb.find((i) => i.id === "kb:shift"));
  assert.ok(Pn.layout(S0, r.ui).some((i) => i.id === "kb:A" && i.label === "a"));
  r = Pn.act(S0, r.ui, Pn.layout(S0, r.ui).find((i) => i.id === "kb:S"));
  r = Pn.act(S0, r.ui, Pn.layout(S0, r.ui).find((i) => i.id === "kb:done"));
  assert.equal(r.S.style.name, Mo.setStyle(S0, { name: "Kepler Nines" }).style.name);
  const max = Mo.setPhys(Mo.createState(), { M: C.RANGES.M.max });
  const phys = Pn.layout(max, Pn.createUI());
  assert.ok(phys.find((i) => i.id === "M:+10").disabled && phys.find((i) => i.id === "M:+1").disabled);
  assert.ok(!phys.find((i) => i.id === "M:-10").disabled);
});

test("P2: Quest safety in pf-vr.js and pf-ui.js", () => {
  assert.doesNotMatch(vrSrc, /depthTest: false, depthWrite: false \}\)\); \/\/ the console/, "console is depth tested");
  assert.match(vrSrc, /function setHover\(id\)[^\n]*lastPaint = 0/, "hover bypasses the repaint throttle");
  assert.match(vrSrc, /rotateOnWorldAxis\(new THREE\.Vector3\(1, 0, 0\)\.applyQuaternion\(camera\.quaternion\)/, "pitch about the viewer's right axis");
  assert.match(vrSrc, /try \{[\s\S]*?await renderer\.xr\.setSession\(session\);[\s\S]*?\} catch \(err\) \{[\s\S]*?session\.end\(\)/, "a failed setSession ends the session");
  assert.match(vrSrc, /setup\(\); rig\(\); resetPanel\(\);/, "panel aim reset on entry");
  assert.match(vrSrc, /overG = new THREE\.Group\(\)/); assert.match(vrSrc, /lay\.overlay \? pools\.over : pools\.body/, "R and h labels do not turn with the planet");
  assert.match(uiSrc, /if \(vrCtl\) goVR\(vrCtl\)/, "click calls requestSession without an await when preloaded");
});

// ---------- 2LEO addendum: a calmer console ----------
test("console is calm: one class line and one g line, big telemetry numbers, short takeaway, air between rows", () => {
  const S = Mo.createState(), items = Pn.layout(S, Pn.createUI());
  assert.ok(!items.some((i) => i.id === "cls"), "no BUILT line repeating the class");
  assert.ok(Pn.PANEL.PITCH - Pn.PANEL.HIT >= 16, "row gap");
  const pages = Pn.telemetryPages(S);
  assert.equal(pages.length, 3);
  const hero = pages[0];
  assert.ok(hero[0][2] >= 72 && /^g = /.test(hero[0][0]), "g is the big number");
  assert.ok(hero.length <= 5, "five lines at most");
  assert.ok(hero[hero.length - 1][0].split(/\s+/).length <= 7, "takeaway is 7 words or fewer: " + hero[hero.length - 1][0]);
  for (const [, S2] of CASES) for (const pg of Pn.telemetryPages(S2)) for (const [t] of pg) assert.ok(t.length <= 64, "short lines: " + t);
});

test("R3 P1: 2D neutron star radius is back to main's 6, 3D stays 3.5", () => {
  assert.match(src("pf-render.js"), /"neutron-star": 6 \* ks/);
  assert.match(src("pf-voxel.js"), /"neutron-star": 3\.5/);
});

test("R3 P2: a long designer name keeps its closing bracket on the Card tab", () => {
  const S = { ...Mo.createState(), student: "Dimitry Gordon the Third of the Very Long Designer Name" };
  const it = Pn.layout(S, { ...Pn.createUI("card") }).find((x) => x.id === "designer");
  const line = it.lines[0];
  assert.match(line, /\u2026 \]$/, line);
  assert.ok(line.startsWith("DESIGNER [ DIMITRY"), line);
  const short = Pn.layout({ ...Mo.createState(), student: "Di" }, { ...Pn.createUI("card") }).find((x) => x.id === "designer").lines[0];
  assert.equal(short, "DESIGNER [ DI ]");
});

test("R3: nebula is brighter than before but still moody, and the sky stays under its cap", () => {
  const sky = V.buildSky(3); let neb = 0, sum = 0;
  for (let i = 0; i < sky.n; i++) if (sky.scl[i] >= 0.4) { neb++; sum += 0.2126 * sky.col[i * 3] + 0.7152 * sky.col[i * 3 + 1] + 0.0722 * sky.col[i * 3 + 2]; }
  assert.ok(neb > 2000, "nebula voxels " + neb);
  assert.ok(sum / neb > 40 && sum / neb < 90, "mean nebula lum " + (sum / neb).toFixed(1));
  assert.ok(sky.n <= V.VOX.caps.sky);
});
