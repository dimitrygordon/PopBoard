// Stellar Life (Dec 2026, Dimitry): no text floats over the model in the journey (the scale, the true size, the orbit note and
// the remnant notes are on the panel), and three LOCKED scale regimes with no auto-zoom inside one: Cloud / Nebula, Star (one
// fixed ratio, 1 Sun = 10 cm across in the headset) and Compact. A star big enough to reach the viewer is pushed back along the
// 16 degree downward viewing ray so its near surface stays about 2 m ahead: the student stands in front of a red giant or
// supergiant and still looks slightly down at it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as THREE from "../public/vendor/three/three.module.min.js";

// canvas stub (the same idea as the panel harness in stellar-life-v2.test.mjs)
if (!globalThis.document) {
  const mk = () => { const st = { font: "600 30px Inter" }; return new Proxy(st, { get(t, p) { if (p === "measureText") return (s) => ({ width: String(s).length * 0.56 * (+(/(\d+(?:\.\d+)?)px/.exec(t.font) || [0, 30])[1]) }); if (p in t) return t[p]; return () => ({ addColorStop() {}, data: new Uint8ClampedArray(4) }); }, set(t, p, v) { t[p] = v; return true; } }); };
  globalThis.document = { createElement: () => { const c = { width: 0, height: 0 }; const g = mk(); c.getContext = () => g; return c; } };
}
const { prepareTracks } = await import("../public/stellar-life/sl-data.js");
const { createFlow } = await import("../public/stellar-life/sl-flow.js");
const { uiModel } = await import("../public/stellar-life/sl-ui.js");
const { Scenes } = await import("../public/stellar-life/sl-scenes.js");
const W = await import("../public/stellar-life/sl-world.js");
const { XRPanel, XRP, XRL, overlaps } = await import("../public/stellar-life/sl-xrpanel.js");
const { LifeWorld, SCALE, REGIME_OF, regimeOf, lockedFrame, clearancePush, clearanceOffset, CLEARANCE, XR_UNIT_M, STAR_M_PER_SUN, compactHero, lookFor, orbitNote, radiusText, lenText } = W;

const pub = new URL("../public/", import.meta.url);
const read = (p) => readFileSync(new URL(p, pub), "utf8");
const S = JSON.parse(read("stellar-life/data/stages.json"));
const T = prepareTracks(JSON.parse(read("stellar-life/data/tracks.json")));
const RUN = ["0.2", "1", "3", "15", "40"];
function started(mass) { const f = createFlow(S, T, { predict: true }); f.pickMass(mass); f.answerHub("white dwarf"); [[3.74, 0.3], [3.56, 2.6], [4.45, -2.2]].forEach(([logT, logL]) => f.addPin({ logT, logL })); f.start(); return f; }
const answerAll = (f) => { let p, g = 0; while ((p = f.pending()) && g++ < 8) f.commit(p.i, p.a.kind === "massMeter" ? (p.a.min + p.a.max) / 2 : p.a.choices[0]); };
const uni = { uBoilT: { value: 0 }, uBoil: { value: 0 }, uFlowT: { value: 0 }, uBreathT: { value: 0 }, uCamLocal: { value: new THREE.Vector3() }, uCosElev: { value: 1 } };
const scenes = new Scenes(THREE, uni);
// the headset: the stage 2.3 m ahead and 16 deg below the eye, 0.9 m per frame unit (sl-main XR_STAGE, world.scale)
const EYE = { h: 2.3 / XR_UNIT_M, y: 2.3 * Math.tan(16 * Math.PI / 180) / XR_UNIT_M };
const camXR = new THREE.Vector3(0, EYE.y, EYE.h);
const sceneOf = (v) => (v.sceneKind === "wd" ? "wd" : v.stage.scene);

/** Drive a locked LifeWorld through every stage of a mass, as the page does, calling fn after each frame. */
function journey(mass, fn, { xr = true, steps = [0, 0.15, 0.3, 0.5, 0.7, 0.85, 1], settle = 45 } = {}) {
  const life = new LifeWorld(THREE, uni, scenes); life.locked = true; const f = started(mass); let time = 0;
  const cam = xr ? camXR : new THREE.Vector3(0.3, 0.37, 1.26);
  const frame = (dt) => { time += dt; const v = f.view(); life.update({ v, st: f.st, dt, time, camLocal: cam, camQuatLocal: new THREE.Quaternion(), ppu: 320, worldScale: xr ? XR_UNIT_M : 1, xr, eyeRef: xr ? EYE : null, frameK: 1 }); return v; };
  for (let i = 0; i < f.st.stages.length; i++) {
    f.enter(i); answerAll(f); const id = f.stage().id;
    for (const t of steps) { f.setT(t); for (let k = 0; k < settle; k++) frame(1 / 30); const v = frame(1 / 30); fn({ life, f, v, id, t, scene: sceneOf(v) }); }
  }
  return life;
}

test("regimes: every stage of every mass maps to cloud, star or compact; the star regime is one fixed ratio (1 Sun = 10 cm across)", () => {
  assert.equal(STAR_M_PER_SUN, 0.05); assert.equal(SCALE.star.rf, 18);
  assert.ok(Math.abs(lockedFrame("star") - Math.log10(18)) < 1e-12 && lockedFrame("star", 1e9, 0.3) === lockedFrame("star"), "the star regime ignores the hero and the view");
  for (const s of ["cloud", "collapse", "disk", "nebula", "supernova"]) assert.equal(regimeOf(s), "cloud", s);
  for (const s of ["ignite", "star", "cutaway", "twopaths"]) assert.equal(regimeOf(s), "star", s);
  for (const s of ["wd", "ns", "bh"]) assert.equal(regimeOf(s), "compact", s);
  const scenesUsed = new Set([...S.formation, ...Object.values(S.tracks).flat()].map((s) => s.scene)); for (const s of scenesUsed) assert.ok(REGIME_OF[s], "a regime for scene " + s);
  // sizes in the headset at the locked Star scale
  const across = (R) => 2 * R * STAR_M_PER_SUN;
  assert.ok(Math.abs(across(1) - 0.10) < 1e-9, "the Sun is 10 cm across");
  assert.ok(across(974) > 90 && across(974) < 100, "the 15 Sun red supergiant (974 Suns at its largest) is about 97 m across");
  assert.ok(across(352) > 30 && across(352) < 40, "the Sun's largest giant (352 Suns) is about 35 m across");
});

test("no auto-zoom inside a regime: the frame holds still through every star stage, and through each cloud and compact stage", () => {
  for (const m of RUN) {
    const byStage = new Map();
    journey(m, ({ life, id, t, scene }) => { if (t < 0.3) return; const k = regimeOf(scene) === "star" ? "star" : `${id}:${regimeOf(scene)}`; const r = byStage.get(k) || { min: Infinity, max: -Infinity, regime: regimeOf(scene) }; r.min = Math.min(r.min, life.cam.L); r.max = Math.max(r.max, life.cam.L); byStage.set(k, r); }, { settle: 150 });
    for (const [k, r] of byStage) {
      assert.ok(r.max - r.min < 1e-6, `${m} ${k} (${r.regime}): the frame moved by ${(r.max - r.min).toExponential(2)} decades inside one regime`);
      if (k === "star") assert.ok(Math.abs(r.max - Math.log10(18)) < 1e-6, `${m}: the star stages share the one Star scale`);
    }
  }
});

test("surface clearance: a swelling star is pushed back along the 16 degree downward ray, so the student stands in front of it and still looks slightly down", () => {
  const C = CLEARANCE.xrM / XR_UNIT_M, D = Math.hypot(EYE.h, EYE.y), pitch = Math.atan2(EYE.y, EYE.h);
  assert.equal(CLEARANCE.xrM, 2.0); assert.ok(Math.abs(pitch * 180 / Math.PI - 16) < 1e-9, "the stage ray is 16 degrees down");
  let maxR = 0, faced = 0;
  for (const m of RUN) journey(m, ({ life, id, t, scene }) => {
    const r = life.star.visible ? life.star.scale.x : 0, off = life.root.position, s = life.push;
    if (scene === "disk" || scene === "wd" || scene === "ns" || scene === "bh") {
      assert.ok(s < 1e-9 && off.length() < 1e-9, `${m} ${id}: the protostar disk and compact remnants stay at the normal stage`);
      return;
    }
    if (!life.star.visible) { assert.ok(s < 1e-6, `${m} ${id}: no star, no push`); return; }
    const want = clearanceOffset(s, EYE); assert.ok(off.distanceTo(want) < 1e-9, "the push is applied along the eye-to-stage ray");
    if (s > 1e-6) {
      const ang = Math.atan2(-off.y, -off.z); assert.ok(Math.abs(ang - pitch) < 1e-6, `${m} ${id}: push angle ${(ang * 180 / Math.PI).toFixed(2)} deg, not straight down or flat`);
      assert.ok(off.z < 0 && off.y < 0 && Math.abs(off.x) < 1e-12, `${m} ${id}: away along -Z and slightly down`);
    }
    const ctr = new THREE.Vector3(off.x, off.y, off.z), gap = camXR.distanceTo(ctr) - r;
    assert.ok(gap >= C * 0.97, `${m} ${id} t=${t}: the surface is ${(gap * XR_UNIT_M).toFixed(2)} m from the eye (radius ${(r * XR_UNIT_M).toFixed(1)} m)`);
    // the centre stays on the 16 degree ray, so the viewer still looks slightly down at the glowing front
    const toCtr = ctr.clone().sub(camXR), lookDown = Math.atan2(-toCtr.y, Math.hypot(toCtr.x, toCtr.z));
    assert.ok(Math.abs(lookDown - pitch) < 1e-6, `${m} ${id}: look-down ${(lookDown * 180 / Math.PI).toFixed(2)} deg`);
    if (life.regime === "star") {
      maxR = Math.max(maxR, r);
      if (r * XR_UNIT_M > 10) { faced++; const gm = gap * XR_UNIT_M; assert.ok(gm >= 1.8 && gm <= 2.5, `${m} ${id}: a giant's near face is ${gm.toFixed(2)} m ahead (want 1.8 to 2.5)`); }
    }
    if (r < 0.3) assert.ok(s < 0.02, `${m} ${id}: a star that fits stays put (push ${s})`);
  });
  assert.ok(maxR * XR_UNIT_M > 40 && faced > 3, `the supergiants really are huge (largest radius ${(maxR * XR_UNIT_M).toFixed(0)} m)`);
  // the rule itself: zero while the star fits, smooth where it starts (no kink), never closer than the hard rule allows
  let prev = clearancePush(0.01 / 1.01, EYE, C), prevD = 0;
  for (let r = 0.01; r < 70; r *= 1.01) {
    const s = clearancePush(r, EYE, C), gap = D + s - r;
    assert.ok(gap >= C * 0.97, `r ${r}: gap ${gap}`);
    const dd = (s - prev) / (r * 0.01 / 1.01); assert.ok(s >= prev - 1e-12 && Math.abs(dd - prevD) < 0.35, `r ${r.toFixed(3)}: smooth push`);
    prev = s; prevD = dd;
  }
  assert.equal(clearancePush(0, EYE, C), 0); assert.ok(clearancePush(1 / 18, EYE, C) < 0.005, "the Sun moves by millimetres at most");
});

test("compact regime: the white dwarf, the pulsar and the black hole are magnified once to about 0.4 to 0.8 m and held there", () => {
  const seen = {};
  for (const m of ["1", "15", "40"]) journey(m, ({ life, scene, v, t }) => {
    if (regimeOf(scene) !== "compact" || t < 0.5) return; seen[scene] = true; const u = (r) => r / life.Rf * XR_UNIT_M;
    if (scene === "wd") { const d = 2 * u(lookFor(v, m, {}).star.R); assert.ok(d > 0.3 && d < 0.8, `white dwarf ${d.toFixed(2)} m across`); }
    if (scene === "ns") { assert.ok(Math.abs(u(W.SIZES.ns * 7) - 0.46 * XR_UNIT_M) < 1e-6, "the pulsar's 7 R frame"); }
    if (scene === "bh") { const d = 2 * 2.6 * u(W.SIZES.bhPerSun * W.SIZES.bhMass); assert.ok(d > 0.35 && d < 0.8, `black hole shadow ${d.toFixed(2)} m across`); }
    assert.match(life.info.head, /^Compact scale: magnified [\d,]+ times compared with Star scale/);
  });
  assert.deepEqual(Object.keys(seen).sort(), ["bh", "ns", "wd"]);
  assert.ok(Math.abs(compactHero({ star: { R: 0.012 } }, "wd") - 0.0204) < 1e-12);
});

test("no floating text over the model: every 3D label in the locked journey stays hidden, and the words are on the panel", () => {
  let orbitSeen = 0, wdSeen = 0, sizes = 0;
  for (const m of RUN) for (const xr of [true, false]) journey(m, ({ life, id, t, scene }) => {
    life.root.traverse((o) => { if (o.isSprite && o.userData.label) assert.equal(o.visible, false, `${m} ${id} t=${t}: a floating label "${o.userData.text}"`); });
    const I = life.info; assert.ok(I && I.head && I.regime === regimeOf(scene), `${m} ${id}: the panel names the regime`);
    if (I.size) sizes++; if (I.notes.some((n) => /orbit/.test(n))) orbitSeen++; if (I.notes.some((n) => n.startsWith("White dwarf: enlarged"))) wdSeen++;
    if (regimeOf(scene) === "star") assert.match(I.head, xr ? /^Star scale: 1 Sun = 10 cm across, locked$/ : /^Star scale: locked/);
    if (regimeOf(scene) === "cloud") assert.match(I.head, /^Cloud \/ Nebula scale: locked for this stage/);
  }, { xr, steps: [0.5, 1], settle: 30 });
  assert.ok(sizes > 100 && orbitSeen > 0 && wdSeen > 0, `sizes ${sizes}, orbit notes ${orbitSeen}, white dwarf notes ${wdSeen}`);
  assert.equal(orbitNote(974, ["Earth"], ["Jupiter"]), "Earth's orbit (1 AU) would be deep inside; Jupiter's orbit rings it.");
  assert.equal(orbitNote(150, ["Mercury", "Venus"], ["Earth"]), "Inside the star: Mercury's and Venus's orbits; Earth's orbit rings it.");
  assert.equal(radiusText(974), "about 970 Suns (4.5 AU)"); assert.equal(radiusText(1), "about 1 Sun"); assert.equal(lenText(2 * W.SIZES.ns), "24 km");
  // the page: no floating scale bar in the journey; the panel and the desktop card both draw the scale card
  const main = read("stellar-life/sl-main.js"), ui = read("stellar-life/sl-ui.js"), xp = read("stellar-life/sl-xrpanel.js");
  assert.match(main, /life\.locked = true;/); assert.match(main, /sbar\.visible = !!bar && sc !== life/); assert.match(main, /sceneInfo: sc === life \? life\.info : null/); assert.match(main, /scaleHTML\(M\.scale\)/);
  assert.match(ui, /M\.scale = \{ \.\.\.x\.sceneInfo/); assert.match(xp, /limit = this\.scaleCard\(M\.scale, limit\) - 14;/);
});

test("headset panel: the scale card fits above the controls for every stage of every mass, never clipped, never overlapping", () => {
  let n = 0;
  for (const m of RUN) {
    const panel = new XRPanel(THREE); panel.mesh.visible = true;
    journey(m, ({ life, f, id, t }) => {
      for (const help of [0, 1]) { f.st.help = help; const M = uiModel(f, { view: f.view(), sceneInfo: life.info }); panel.draw(M, { view: "normal", pins: f.st.pins, ghosts: [], help }, 0, true); n++;
        assert.ok(M.scale && M.scale.head === life.info.head, "the model carries the scale card");
        const B = panel.boxes, label = `${m} ${id} t=${t} help ${help}`;
        for (const b of B) { assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= XRP.W + 0.5 && b.y + b.h <= XRP.H + 0.5, `${label}: ${b.kind} inside`); if (b.kind === "text") assert.ok(b.y + b.h <= XRL.ctlTop + 1, `${label}: text above the control band`); }
        for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) assert.ok(!overlaps(B[i], B[j]), `${label}: ${B[i].kind} overlaps ${B[j].kind}`);
        const bottomText = B.filter((b) => b.kind === "text").sort((a, b) => b.y - a.y)[0]; assert.ok(bottomText && bottomText.y + bottomText.h > XRL.ctlTop - 140, `${label}: the scale card is docked right above the controls`);
      }
      f.st.help = 0;
    }, { steps: [0.6], settle: 20 });
  }
  assert.ok(n > 60, "checked " + n);
});
