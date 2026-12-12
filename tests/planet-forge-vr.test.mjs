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
  assert.ok(h.phys.altitudeOn && h.phys.h === 4e5);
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
  assert.match(enter, /^async function enterVR\(\) \{[\s\S]*?const session = await navigator\.xr\.requestSession\("immersive-vr"/, "requestSession is the first await");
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
  assert.match(html, /pf-ui\.js\?v=20261212a/);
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
