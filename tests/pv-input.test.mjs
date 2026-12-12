// pv-input and the VR console: grab math equals the desktop drag, detents, lever, fossil snap; console layout, hit testing,
// wrap; and the Quest conventions in pv-vr.js (rig before setSession, fresh rays, cleanup, lazy loading, vendored three).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as M from "../public/plate-tectonics/pt-model.js";
import * as I from "../public/plate-tectonics/vr/pv-input.js";
import * as C from "../public/plate-tectonics/vr/pv-core.js";
import * as P from "../public/plate-tectonics/vr/pv-panel-layout.js";
import { LEGEND_TITLE } from "../public/plate-tectonics/vr/pv-geom.js";

const pub = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();

test("grab to rate equals the desktop drag mapping (3.5 percent of the width per cm/yr), with the rubber band", () => {
  assert.ok(Math.abs(I.PER_M - 0.042) < 1e-12);
  for (let i = 0; i < 500; i++) {
    const vx0 = rnd() * 20 - 10, vy0 = rnd() * 20 - 10, dx = rnd() * 1.2 - 0.6, dz = rnd() * 0.8 - 0.4, w = 1.2;
    const want = { vx: C.rubberBand(vx0 + dx / (w * 0.035), -10, 10, 1), vy: C.rubberBand(vy0 + dz / (w * 0.035), -10, 10, 1) };
    assert.deepEqual(I.handToRate(vx0, vy0, dx, dz), want);
  }
  const far = I.handToRate(0, 0, 5, 0); assert.ok(far.vx > 10 && far.vx < 11, "rubber band past 10 cm/yr");
  assert.ok(Math.abs(I.handToRate(0, 0, 0.21, 0).vx - 5) < 1e-9); assert.ok(Math.abs(I.handToRate(0, 0, 0, 0.21).vy - 5) < 1e-9, "toward the viewer is +vy, as dragging down the desktop map strip");
});
test("snap to 0.5 cm/yr and the autoplay rule on release", () => {
  for (const [v, s] of [[2.24, 2], [2.26, 2.5], [-3.74, -3.5], [10.6, 10], [-12, -10]]) assert.equal(I.snapRate(v), s);
  const core = C.createCore({});
  core.st.vx = -4.8; assert.equal(core.releasePlate(), true); assert.equal(core.st.vx, -5); assert.equal(core.playing, true);
  core.playing = false; core.st.vx = 0.2; core.st.vy = 0; assert.equal(core.releasePlate(), false); assert.equal(core.playing, false);
  core.st.vx = 3; core.st.t = 60; assert.equal(core.releasePlate(), true); assert.equal(core.st.t, 0, "a finished run restarts");
  assert.equal(I.rateTicks(0, 1.1), 2); assert.equal(I.rateTicks(-0.2, 0.2), 1);
});
test("time lever: step 0.1, clamped, snaps onto 10 Myr detents", () => {
  assert.equal(I.leverToTime(-1), 0); assert.equal(I.leverToTime(2), 60); assert.equal(I.leverToTime(0.5), 30);
  assert.equal(I.leverToTime(0.3333), 20); assert.equal(I.leverToTime(0.2583), 15.5);
  for (let i = 0; i < 200; i++) { const t = I.leverToTime(rnd()); assert.ok(Math.abs(t * 10 - Math.round(t * 10)) < 1e-9 && t >= 0 && t <= 60); }
  assert.equal(I.detentsCrossed(9.9, 10.1), 1); assert.equal(I.detentsCrossed(12, 18), 0);
});
test("fossil table: 0.8 m is 100 units; snap within 4 units writes the shared solved key", () => {
  assert.equal(I.metersToUnits(0.8), 100); assert.equal(I.unitsToMeters(50), 0.4);
  const mem = new Map(), store = { get: (k) => mem.get(k) ?? null, set: (k, v) => mem.set(k, v) };
  const core = C.createCore({ store });
  core.movePiece(30, 12, I.metersToUnits(-0.2), 0); assert.equal(core.releasePiece(), false);
  core.movePiece(30, 12, -27.5, -10.5); assert.ok(I.fits(core.piece.x, core.piece.y)); assert.equal(core.releasePiece(), true);
  assert.equal(mem.get("popboard.fun.plate-tectonics.pangaea"), "1");
  core.pullApart(); assert.equal(core.piece.solved, false); assert.deepEqual([core.piece.x, core.piece.y], [30, 12]);
});

const VIEWS = () => {
  const out = [];
  for (const tab of ["guided", "sandbox", "fossils", "view"]) for (const playing of [false, true]) for (const t of [0, 12.3, 60]) for (const about of [false, true])
    out.push({ tab, mode: tab === "view" ? "guided" : tab, sceneId: "himalaya", st: { left: "oceanic", right: "continental", vx: -5, vy: 0, t, hotspot: true }, playing, guess: "ridge", piece: { solved: t > 30 }, view: { ruler: true, foci: false, lock: true, about, sound: false }, aboutText: M.MANTLE_INFO });
  return out;
};
test("console layout: inside the canvas, 112 px or taller targets, no overlapping hit areas, short labels", () => {
  for (const v of VIEWS()) {
    const { items, h } = P.layoutConsole(v);
    assert.ok(h <= P.PANEL.H, v.tab + " height " + h);
    const hits = items.filter((it) => it.kind === "button" || it.kind === "slider");
    for (const it of items) { const r = it.rect; assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= P.PANEL.W + 1e-9 && r.y + r.h <= h + 1e-9, it.id); }
    for (const it of hits) { assert.ok(it.rect.h >= 88, it.id); if (it.id !== "exit" && it.id !== "tab:view") assert.ok(it.rect.h >= 112, it.id + " " + it.rect.h); }
    for (let a = 0; a < hits.length; a++) for (let b = a + 1; b < hits.length; b++) {
      const A = hits[a].rect, B = hits[b].rect; assert.ok(A.x + A.w <= B.x || B.x + B.w <= A.x || A.y + A.h <= B.y || B.y + B.h <= A.y, hits[a].id + " overlaps " + hits[b].id);
    }
    for (const it of hits) { const c = P.hitTest(items, it.rect.x + it.rect.w / 2, it.rect.y + it.rect.h / 2); assert.equal(c.id, it.id); }
    for (const it of items.filter((x) => x.kind === "button")) assert.ok(it.label.length <= 11, "short label: " + it.label);
  }
  const g = P.layoutConsole(VIEWS()[0]); assert.ok(g.items.some((it) => it.id === "exit") && g.items.some((it) => it.id === "time") && g.items.some((it) => it.id === "hint"));
});
test("wrapLines never exceeds the width and keeps every word", () => {
  const measure = (s) => s.length * 31;
  for (const text of [C.VR_HINTS.himalaya, M.MANTLE_INFO, "Supercalifragilisticexpialidocious and more", ""]) {
    const lines = P.wrapLines(measure, text, 600);
    for (const l of lines) assert.ok(measure(l) <= 600, l);
    assert.equal(lines.join("").replace(/\s/g, ""), text.replace(/\s/g, ""));
  }
});
test("readout board: one status line, depth legend titled Earthquake depth, fault gauge only on transforms", () => {
  const st = { left: "oceanic", right: "oceanic", vx: 0, vy: 5, t: 12, hotspot: false }, o = M.outcome(st);
  const items = P.layoutBoard({ o, st, fault: { stress: 0.4, quakes: 11 } });
  assert.equal(items.find((i) => i.id === "status").text, C.statusText(st, o, { stress: 0.4, quakes: 11 }).replace(" cm/yr", "\u00a0cm/yr"), "non-breaking space keeps 5.0 cm/yr together");
  assert.equal(items.find((i) => i.kind === "legend").title, LEGEND_TITLE);
  assert.ok(items.some((i) => i.kind === "gauge"));
  const st2 = { ...st, vx: -5, vy: 0 }; assert.ok(!P.layoutBoard({ o: M.outcome(st2), st: st2, fault: { stress: 0, quakes: 0 } }).some((i) => i.kind === "gauge"));
});

test("Quest conventions in pv-vr.js: rig before setSession, fresh rays, foveation, end cleanup, hash on exit", () => {
  const vr = pub("plate-tectonics/vr/pv-vr.js");
  const enter = vr.slice(vr.indexOf("async function enterVR"), vr.indexOf("// ---------- ?xrsim=1"));
  assert.ok(enter.indexOf("rig()") > 0 && enter.indexOf("rig()") < enter.indexOf("await renderer.xr.setSession"), "controller rig before setSession");
  assert.ok(enter.indexOf("setFoveation(1)") < enter.indexOf("await renderer.xr.setSession"));
  assert.match(enter, /addEventListener\("end", ended, \{ once: true \}\)/);
  const fresh = vr.slice(vr.indexOf("function freshRay"), vr.indexOf("function hitConsoleRay"));
  assert.match(fresh, /s\.c\.updateMatrixWorld\(true\)/); assert.match(fresh, /consoleMesh\.updateMatrixWorld\(true\)/);
  assert.match(vr, /onSelectStart: \(i\) => \{ farSelect\(input\.ctrl\[i\], i, freshRay\(i\)\); \}/);
  const end = vr.slice(vr.indexOf("function ended()"), vr.indexOf("// ---------- immersive VR"));
  assert.match(end, /setAnimationLoop\(null\)/); assert.match(end, /release\(i\)/); assert.match(end, /shareHash\(\)/); assert.match(end, /api\.setActive\(false\)/);
  assert.match(vr, /import \* as THREE from "\.\.\/\.\.\/vendor\/three\/three\.module\.min\.js"/);
  for (const f of ["pv-vr.js", "pv-scene.js", "pv-geom.js", "pv-core.js", "pv-input.js", "pv-panel.js", "pv-panel-layout.js"]) {
    const s = pub("plate-tectonics/vr/" + f);
    assert.doesNotMatch(s, /https?:\/\/(cdn|unpkg|esm\.sh|jsdelivr)/, f); assert.ok(!s.includes("\u2014") && !s.includes("\u2013"), f); assert.ok(!/jasper/i.test(s), f);
  }
  const three = pub("vendor/three/three.module.min.js"); assert.match(three, /REVISION\s*=\s*"170"|"170"/);
  // the console repaints on change (hover is immediate) and rebuilds are throttled to 10 Hz
  assert.match(vr, /REBUILD_MS = 100/); assert.match(vr, /function setHover\(id\) \{ if \(ui\.hover !== id\) \{ ui\.hover = id; consoleDirty = true; lastPaint = 0; \} \}/);
  assert.match(vr, /SLOW_FRAMES = 60/); assert.match(vr, /fociCap = on \? 200 : FOCI_CAP/);
  const scene = pub("plate-tectonics/vr/pv-scene.js"); assert.match(scene, /function clear\(g\)/); assert.match(scene, /dispose\(\)/);
});
test("page wiring: gated #vrBtn, VR code loads only on demand, study card flagged", () => {
  const html = pub("study-plate-tectonics.html"), ui = pub("plate-tectonics/pt-ui.js");
  assert.match(html, /<button id="vrBtn" type="button" hidden[^>]*>Enter VR<\/button>/);
  assert.doesNotMatch(html, /pv-vr|three\.module/);
  assert.match(ui, /import\("\.\/vr\/pv-vr\.js\?v=[0-9a-z]+"\)/);
  assert.doesNotMatch(ui, /^import[^\n]*(three|pv-vr)/m);
  assert.match(ui, /isSessionSupported\("immersive-vr"\)/); assert.match(ui, /\$\("vrBtn"\)\.hidden = !\(ok \|\| xrSim\)/);
  const click = ui.slice(ui.indexOf('$("vrBtn").addEventListener'), ui.indexOf("(async () => {", ui.indexOf('$("vrBtn").addEventListener')));
  assert.ok(click.indexOf("requestSession") < click.indexOf("vr = await loadVR()"), "requestSession is the first await in the click");
  assert.match(ui, /The headset did not open\. The screen version still works\./);
  assert.match(pub("study.html").split('id: "plate-tectonics"')[1].split("icon:")[0], /vr: true/);
});

// ---------- Turing P1-1: a failed XR start recovers cleanly ----------
test("P1-1: failed XR start ends the session, stops the loop, resets the caches, and a second tap while opening is ignored", () => {
  const ui = pub("plate-tectonics/pt-ui.js"), vr = pub("plate-tectonics/vr/pv-vr.js");
  const click = ui.slice(ui.indexOf('$("vrBtn").addEventListener'), ui.indexOf("(async () => {", ui.indexOf('$("vrBtn").addEventListener')));
  assert.match(click, /vr = await loadVR\(\); await vr\.enterVR\(session(, xrMode)?\)/, "enterVR is awaited, so its rejection reaches the catch");
  assert.match(click, /if \(opening\) return;/); assert.match(click, /finally \{ opening = false; \}/);
  assert.match(click, /if \(!vr\) \{ try \{ await session\.end\(\)/, "a failed load closes the session; enterVR closes its own");
  assert.match(click, /toast\(VR_FAIL\)/);
  assert.match(ui, /\.catch\(\(err\) => \{ vrLoad = null; throw err; \}\)/, "a rejected load is never cached");
  assert.match(ui, /\.catch\(\(err\) => \{ vrImport = null; throw err; \}\)/);
  assert.match(ui, /if \(ok\) importVR\(\)/, "prefetch the module once the headset is known to be supported");
  const enter = vr.slice(vr.indexOf("async function enterVR"), vr.indexOf("// ---------- ?xrsim=1"));
  const catchPart = enter.slice(enter.indexOf("catch (err)"));
  for (const need of [/removeEventListener\("end", ended\)/, /setAnimationLoop\(null\)/, /api\.setActive\(false\)/, /session\.end\(\)/, /throw err/]) assert.match(catchPart, need);
});

// ---------- Turing P1-2: hands never use the far ray ----------
test("P1-2: a hand has no far ray, so it never selects, hovers or gates the pinch at range", () => {
  assert.equal(I.farRayOk({ handInput: true }), false);
  assert.equal(I.farRayOk({ handInput: false }), true);
  assert.equal(I.farRayOk(undefined), true, "the preview mouse has no source and keeps its ray");
  const vr = pub("plate-tectonics/vr/pv-vr.js");
  assert.match(vr, /function farSelect\(src, i, r\) \{ if \(!IN\.farRayOk\(src\)\) return false;/);
  assert.match(vr, /function farHover\(src, r\) \{ if \(!IN\.farRayOk\(src\)\) return null;/);
  const frame = vr.slice(vr.indexOf("function xrInputFrame"), vr.indexOf("function setHover"));
  assert.match(frame, /pinch, fist/, "the pinch is not gated by an invisible ray over the console");
  assert.doesNotMatch(frame, /pinch && !hitConsoleRay/);
  assert.match(frame, /farHover\(s, r\)/); assert.doesNotMatch(frame, /hitConsoleRay\(r\)/, "no raw far-ray console test in the headset frame");
  assert.match(frame, /pokers\[i\]\.update/, "console presses by hand stay on the fingertip poke");
});

// ---------- Turing P1-3: texture memory ----------
test("P1-3: every CanvasTexture is made by canvasTexture (no mipmaps, linear), canvases are RES-scaled, VRAM is reported", () => {
  const scene = pub("plate-tectonics/vr/pv-scene.js"), vr = pub("plate-tectonics/vr/pv-vr.js"), panel = pub("plate-tectonics/vr/pv-panel.js");
  for (const [name, src] of [["pv-scene", scene], ["pv-vr", vr]]) {
    const n = (src.match(/new THREE\.CanvasTexture/g) || []).length;
    assert.equal(n, name === "pv-scene" ? 1 : 0, name + ": CanvasTexture only inside canvasTexture()");
  }
  assert.match(scene, /generateMipmaps = false/); assert.match(scene, /minFilter = THREE\.LinearFilter/);
  assert.equal(P.RES, 0.75);
  assert.equal(Math.round(P.PANEL.W * P.RES) + "x" + Math.round(P.PANEL.H * P.RES), "768x1080");
  assert.equal(Math.round(P.BOARD.W * P.RES) + "x" + Math.round(P.BOARD.H * P.RES), "768x570");
  assert.match(panel, /g\.setTransform\(RES, 0, 0, RES, 0, 0\)/);
  const bytes = (w, h) => w * h * 4;
  assert.ok((bytes(768, 1080) + bytes(768, 570)) / 1048576 < 5, "console plus board stay under 5 MiB");
  assert.match(vr, /realVramMiB: gpu\.total \/ 1048576/); assert.match(vr, /4 \/ 3/, "a texture that keeps mipmaps counts its tail");
  assert.match(scene, /const medalAtlas/, "medals share one atlas");
});

// ---------- Turing P1-4: draw calls ----------
test("P1-4: static features are merged per material and instanced, not one mesh each", () => {
  const scene = pub("plate-tectonics/vr/pv-scene.js"), build = scene.slice(scene.indexOf("function build("), scene.indexOf("function setFoci"));
  assert.match(scene, /function mergeParts\(parts\)/);
  assert.match(build, /mergeParts\(bandParts\[k\]\)/); assert.match(build, /mergeParts\(rockParts\)/); assert.match(build, /mergeParts\(glowParts\)/);
  assert.match(build, /meltMesh\.count/); assert.match(scene, /new THREE\.InstancedMesh\(ribbonGeo, ribbonMat, CHEV \* RIBBON_MAX\)/);
  assert.doesNotMatch(build, /for \(const band of b\.bands\) \{ const m = new THREE\.Mesh/, "no mesh per band");
  assert.doesNotMatch(build, /new THREE\.Mesh\(own\(new THREE\.IcosahedronGeometry/, "no mesh per melt pocket");
});
