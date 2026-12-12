// Class Session renderer budget + passthrough: presence/HUD <= 3 draw calls and <= 0.65 MiB, no mipmaps, LinearFilter,
// >= 56 px VR canvas text, the Co-Pilot cycle on dock page 1, and the opaque alpha-1 backdrop whenever passthrough is OFF
// inside an immersive-ar session (three clears to alpha 0 in alpha-blend). Uses the lab's vendored three.js in node.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../public/vendor/three/three.module.min.js";
import { createPresence, budgetBytes, HUD, ATLAS, T } from "../public/vr-mp/vr-mp-presence.js";
import { createPassthrough } from "../public/vr-mp/vr-mp-passthrough.js";
import { hudLayout, hudHit, drawHud, DOCK_PAGES } from "../public/vr-mp/vr-mp-hud.js";

const MiB = 1048576;
function peers(n) { return Array.from({ length: n }, (_, i) => ({ id: "p" + i, label: "Student " + i, color: "#5FD3C4", role: i ? "observer" : "driver", world: [Math.sin(i) * 1.1, 1.45, Math.cos(i) * 1.1], rot: [0, i, 0], rh: [0.2, -0.3, 0], lh: [-0.2, -0.3, 0] })); }

test("presence budget: 3 draw calls max and <= 0.65 MiB with 8 peers, pair-up rings, tethers, pins and the HUD", () => {
  const scene = new THREE.Scene(), p = createPresence(THREE, { scene });
  p.setPeers(peers(8));
  p.setRings(Array.from({ length: 24 }, (_, i) => ({ x: i * 0.1, z: 0, color: "#F28E2B", radius: 0.35 })));
  p.setTethers([{ a: [0, 0.01, 0], b: [1, 0.01, 0], color: "#5FD3C4" }, { a: [0, 0.01, 0], b: [0, 0.01, 1], color: "#5FD3C4", capped: true, near: true }]);
  p.setPins([{ pos: [0, 1, -0.6] }, { pos: [0.1, 1, -0.6] }, { pos: [0.2, 1, -0.6] }]);
  p.setRays([{ a: [0, 1.4, 0], b: [0, 0.9, -0.6], color: "#5FD3C4", dashed: true }]);
  p.setBackdrop("#0d0f12"); p.showHud(true); p.frame(1 / 72);
  const s = p.stats();
  assert.equal(s.drawCalls, 3); assert.ok(s.drawCalls <= s.maxDrawCalls);
  assert.ok(s.vramMiB <= 0.65, "vram " + s.vramMiB); assert.ok(s.vramBytes / MiB <= 0.65);
  assert.ok(s.triangles <= 110, "bust ~100 tris: " + s.triangles);
  assert.equal(scene.getObjectByName("vr-mp").children.length, 3, "exactly three meshes");
  assert.ok(s.quads <= 128 && s.avatars <= 48);
  p.dispose();
});
test("presence textures: R8 atlas 1024x256 (16 cells) and 512x192 HUD, no mipmaps, LinearFilter; budget math", () => {
  const scene = new THREE.Scene(), p = createPresence(THREE, { scene });
  for (const t of [p.atlas, p.hudTex]) { assert.equal(t.generateMipmaps, false); assert.equal(t.minFilter, THREE.LinearFilter); assert.equal(t.magFilter, THREE.LinearFilter); }
  assert.equal(p.atlas.format, THREE.RedFormat); assert.deepEqual([ATLAS.w, ATLAS.h, HUD.w, HUD.h], [1024, 256, 512, 192]); assert.equal(ATLAS.cols * ATLAS.rows, 16);
  const b = budgetBytes(); assert.equal(b.atlas, 262144); assert.equal(b.hud, 393216); assert.ok(b.total / MiB <= 0.65 && b.total / MiB >= 0.6, "VRAM " + b.total);
  assert.ok(ATLAS.font >= 56, "name pills drawn at >= 56 px");
  p.dispose();
});
test("degrade ladder hides hands (1) and trims rings to my cluster (2) without adding draws", () => {
  const scene = new THREE.Scene(), p = createPresence(THREE, { scene });
  p.setPeers(peers(4)); p.setRings([{ x: 0, z: 0, color: "#fff", mine: true }, { x: 1, z: 0, color: "#fff" }]); p.frame(1 / 72);
  const full = p.stats(); p.degrade(1); p.frame(1 / 72); const d1 = p.stats(); p.degrade(2); p.frame(1 / 72); const d2 = p.stats();
  assert.equal(full.avatars, 12); assert.equal(d1.avatars, 4); assert.ok(d2.quads < d1.quads); assert.ok(d2.drawCalls <= 3);
  p.dispose();
});
test("empty layer costs nothing: no peers, no HUD, no backdrop -> 0 draw calls", () => {
  const scene = new THREE.Scene(), p = createPresence(THREE, { scene }); p.frame(1 / 72);
  assert.equal(p.stats().drawCalls, 0); p.dispose();
});

function fakeRenderer() { return { alpha: 1, setClearAlpha(a) { this.alpha = a; }, getClearAlpha() { return this.alpha; }, xr: { getSession: () => null } }; }
test("passthrough: alpha-blend toggles instantly (clear alpha + hidden backdrop), OFF restores alpha 1 and the background", () => {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0d0f12); const floor = new THREE.Object3D(), r = fakeRenderer();
  const pt = createPassthrough(r, scene, { environment: () => [floor], getBlendMode: () => "alpha-blend" });
  assert.equal(pt.supported, true);
  assert.equal(pt.setPassthrough(true).on, true); assert.equal(r.alpha, 0); assert.equal(scene.background, null); assert.equal(floor.visible, false);
  pt.setPassthrough(false); assert.equal(r.alpha, 1); assert.ok(scene.background.isColor); assert.equal(floor.visible, true);
});
test("passthrough fallback: an opaque immersive-vr session never turns on and keeps alpha 1", () => {
  const scene = new THREE.Scene(), r = fakeRenderer(), pt = createPassthrough(r, scene, { getBlendMode: () => "opaque" });
  assert.equal(pt.supported, false); assert.equal(pt.setPassthrough(true).on, false); assert.equal(r.alpha, 1);
  assert.equal(pt.policy({ forced: true }).reason, "Passthrough unavailable on this device");
});
test("2SOC 4: with passthrough OFF in immersive-ar the backdrop quad is an opaque alpha-1 far-plane fill drawn first", () => {
  const scene = new THREE.Scene(), p = createPresence(THREE, { scene });
  p.setBackdrop("#0d0f12"); p.frame(1 / 72);
  const g = p.quads.geometry, iA = g.getAttribute("iA").array, iC = g.getAttribute("iC").array;
  assert.equal(Math.round(iA[3]), T.BACKDROP, "first instance is the backdrop"); assert.equal(iC[3], 1, "alpha 1");
  assert.ok(p.quads.renderOrder < 0, "drawn before the lab's translucent glass and water");
  const fs = p.quads.material.fragmentShader, vs = p.quads.material.vertexShader;
  assert.match(fs, /if \(t == 5\) \{ gl_FragColor = vec4\(vC\.rgb, 1\.0\)/); assert.match(vs, /if \(t == 5\) \{ gl_Position = vec4\(position\.xy, 1\.0, 1\.0\)/);
  p.setBackdrop(null); p.frame(1 / 72); assert.equal(p.quads.geometry.instanceCount, 0); assert.equal(p.stats().drawCalls, 0, "passthrough ON: no backdrop, no draw");
  p.dispose();
});

function recCtx() { const fonts = []; const c = { fonts, set font(f) { fonts.push(f); this._f = f; }, get font() { return this._f; } };
  for (const k of ["clearRect", "beginPath", "moveTo", "arcTo", "closePath", "fill", "stroke", "arc", "fillText"]) c[k] = () => {};
  c.measureText = (s) => ({ width: String(s).length * 30 }); return c; }
const rtFor = (role, extra = {}) => ({ label: (id) => id, st: { role, live: true, ended: false, sess: { phase: "stage", ctl: "demo", panic: { on: false }, pairing: { on: false } }, mode: { locked: true, banner: "" }, passthrough: { on: false, locked: false }, joined: [{ id: "s1" }], me: { studentId: "s1" }, ...extra } });
test("VR canvas text is >= 56 px on every dock page and the student strip", () => {
  for (const [role, pages] of [["teacher", [0, 1, 2]], ["student", [0]]]) for (const page of pages) {
    const c = recCtx(); drawHud(c, rtFor(role), { page });
    const px = c.fonts.map((f) => +/(\d+)px/.exec(f)[1]); assert.ok(px.length && Math.min(...px) >= 56, role + " p" + page + ": " + px);
  }
});
test("dock page 1 carries the Co-Pilot cycle button; every page fits a 3 x 2 grid with MORE; hits map back", () => {
  const p0 = hudLayout("teacher", 0).map((i) => i.id);
  assert.deepEqual(p0, ["ctl", "pick", "snap", "freeze", "pods", "more"]);
  for (const page of [1, 2]) { const ids = hudLayout("teacher", page).map((i) => i.id); assert.equal(ids.length, 6); assert.ok(ids.includes("more")); }
  for (const page of [0, 1, 2]) for (const it of hudLayout("teacher", page)) { const r = it.rect; assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= HUD.w + 1e-9 && r.y + r.h <= HUD.h + 1e-9); if (!it.passive) assert.equal(hudHit("teacher", page, r.x + r.w / 2, r.y + r.h / 2).id, it.id); }
  assert.equal(DOCK_PAGES[0][1].label({ dockPick: "Ava" }), "AVA"); assert.equal(DOCK_PAGES[0][1].label({}), "PICK");
  assert.deepEqual(hudLayout("student").filter((i) => !i.passive).map((i) => i.id), ["room", "align", "help"]);
});
