// Seasons & Eclipses VR (Brass & Indigo Observatory Orrery): pure tests for the shared core, scene geometry,
// Tesla's science overrides, grab inverse maps and the console and board layout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as P from "../public/seasons-physics.js";
import * as C from "../public/seasons/vr/sv-core.js";
import * as G from "../public/seasons/vr/sv-geom.js";
import * as L from "../public/seasons/vr/sv-panel-layout.js";

const pub = (f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);
let seed = 11; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const base = (o = {}) => ({ ...C.initialState(""), ...o });

// ---------- recorded copy of the pre-refactor seasons-ui.js closures (the trace the core must reproduce) ----------
const OLD_RATE = { seasons: ["date", 8], sunlight: ["date", 8], daylight: ["date", 8], eclipses: ["hour", 3], nodes: ["date", 4], precession: ["year", 1200], sky: ["hour", 1.5], sandbox: ["hour", 24] };
function oldTick(st, dt) {
  const [k, rate] = OLD_RATE[st.mode], s = P.SLIDERS[k];
  let v = st[k] + rate * dt;
  if (k === "hour") { while (v >= 24) { v -= 24; st.date = (Math.floor(st.date) + 1) % 365; } }
  if (v > s.max) v = k === "hour" ? v : s.min;
  if (k === "date") v = v % 365;
  st[k] = v;
}
function oldJump(st, t) { t = P.clamp(t, 0, 364.99); const q = Math.round(t * 96) / 96; st.date = Math.floor(q); st.hour = P.clamp(Math.round((q - st.date) * 96) / 4, 0, 23.75); }
function oldNext(st, target) { const t = st.date + st.hour / 24; let x = P.nearestSyzygy(t, target); if (x <= t + 0.01) x = P.nearestSyzygy(x + P.SYNODIC_DAYS, target); return x; }
const OLD_CHIPS = {
  seasons: ["Mar 20", "Jun 21", "Sep 22", "Dec 21", "Tilt 0\u00b0", "Tilt 23.4\u00b0", "Tilt 90\u00b0"], sunlight: null, daylight: null,
  eclipses: ["Feb 17 annular solar", "Mar 3 total lunar", "Aug 12 total solar", "Aug 28 partial lunar", "Next new Moon", "Next full Moon"],
  nodes: ["Real tilt 5.15\u00b0", "No tilt", "Next new Moon", "Next full Moon"], precession: ["Thuban, 2800 BC", "Today", "Vega, AD 14000"],
  sandbox: ["1 hour/s", "1 day/s", "10 days/s", "Now: Oct 28"], sky: ["Equator", "42\u00b0N", "Arctic 70\u00b0N", "34\u00b0S", "Jun 21", "Dec 21"]
};
OLD_CHIPS.sunlight = OLD_CHIPS.daylight = OLD_CHIPS.seasons;

test("core: desktop chips are unchanged (labels, order); VR-only chips are flagged", () => {
  for (const m of P.MODES) {
    const list = C.chips(m, base({ mode: m }));
    assert.deepEqual(list.filter((c) => !c.vr).map((c) => c.label), OLD_CHIPS[m], m);
  }
});
test("core: scripted play, jumps and chips give the same state as the old closures", () => {
  for (const m of P.MODES) {
    const a = base({ mode: m }), b = base({ mode: m });
    for (let i = 0; i < 400; i++) { const dt = [0, 0.016, 0.033, 0.1][i % 4]; oldTick(a, dt); C.advance(b, dt); }
    assert.deepEqual(b, a, m + " play trace");
  }
  const a = base({ mode: "eclipses" }), b = base({ mode: "eclipses" }), ctl = C.createController(b);
  ctl.setMode("eclipses"); oldJump(a, P.nearestSyzygy(P.ECLIPSES_2026[2].t, 0));
  assert.deepEqual(b, a, "first visit to Eclipses jumps to Aug 12");
  for (const target of [0, 180, 0, 180]) { oldJump(a, oldNext(a, target)); ctl.applyChip({ act: { next: target } }); assert.deepEqual(b, a, "next syzygy " + target); }
  for (const e of P.ECLIPSES_2026) { oldJump(a, P.nearestSyzygy(e.t, e.kind === "solar" ? 0 : 180)); ctl.applyChip(C.chips("eclipses", b).find((c) => c.label === e.label)); assert.deepEqual(b, a, e.id); }
  const c2 = C.createController(base({ mode: "seasons" }), { userSetDate: true }); assert.equal(c2.setMode("eclipses"), false, "deep-linked date is kept");
});
test("core: date wraps at Dec 31 and hour carries into the next day", () => {
  const s = base({ mode: "seasons", date: 364.9 }); C.advance(s, 0.1); assert.ok(s.date < 1, "date wrapped " + s.date);
  const h = base({ mode: "eclipses", date: 364, hour: 23.9 }); C.advance(h, 0.1); assert.equal(h.date, 0); assert.ok(h.hour < 1);
  for (const k of Object.keys(P.SLIDERS)) { const sl = P.SLIDERS[k]; assert.equal(C.snapSlider(k, sl.max + 99), sl.max); assert.equal(C.snapSlider(k, sl.min - 99), sl.min); }
});

// ---------- scene geometry ----------
test("geometry: Sun altitude from scene vectors equals snapshot altitude (200 random states)", () => {
  for (let i = 0; i < 200; i++) {
    const st = base({ tilt: rnd() * 90, date: Math.floor(rnd() * 365), hour: Math.round(rnd() * 95) / 4, lat: Math.round(rnd() * 180 - 90) });
    const snap = P.snapshot(st), o = G.orrery(st, snap);
    const zen = G.unit(G.sub(o.observer, o.earth)), toSun = G.unit(G.sub([0, 0, 0], o.earth));
    near(Math.asin(G.dot(zen, toSun)) * 180 / Math.PI, snap.sunSky.alt, 0.05, "alt");
  }
});
test("geometry: axis angle to the ecliptic normal is the tilt; azimuth is poleAt(year, tilt).lon", () => {
  for (const [tilt, year] of [[23.4, 2000], [0.5, 2000], [60, -2800], [90, 14000], [10, 7000]]) {
    const st = base({ tilt, year }), o = G.orrery(st, P.snapshot(st));
    near(G.angleDeg(o.pole, G.UP), tilt, 1e-6, "tilt");
    const e = G.sceneToEcl(o.pole); near(P.norm360(Math.atan2(e[1], e[0]) * 180 / Math.PI), P.poleAt(year, tilt).lon, 1e-6, "azimuth");
  }
});
test("geometry: Moon ring tilt is the drawn tilt (3x only in Moon tilt mode) and nodes sit at node and node + 180", () => {
  for (const mode of ["eclipses", "nodes", "sandbox"]) {
    const st = base({ mode, incl: 5.15 }), snap = P.snapshot(st), o = G.orrery(st, snap);
    near(G.angleDeg(o.ringNormal, G.UP), 5.15 * (mode === "nodes" ? 3 : 1), 1e-6, mode);
    o.nodes.forEach((n, i) => { const e = G.sceneToEcl(G.sub(n, o.earth)); near(P.norm360(Math.atan2(e[1], e[0]) * 180 / Math.PI), P.norm360(snap.moon.node + 180 * i), 1e-6, "node"); near(G.dot(G.sub(n, o.earth), o.ringNormal), 0, 1e-9, "node on ring"); });
  }
  assert.equal(G.tiltExaggeration("nodes", false), 1);
});
test("Tesla 3: parallel sunlight along Sun to Earth gives a true 90 degree terminator", () => {
  for (let i = 0; i < 50; i++) {
    const st = base({ date: Math.floor(rnd() * 365), hour: rnd() * 23.75 }), o = G.orrery(st, P.snapshot(st));
    near(G.angleDeg(o.lightDir, G.unit(o.earth)), 0, 1e-4, "light along Sun to Earth");
    near(G.angleDeg(o.sunDir, o.lightDir), 180, 1e-4);
    // a globe normal square to the light is exactly on the terminator (no point-light shift)
    const n = G.unit(G.cross(o.sunDir, [0.3, 1, 0.2]));
    near(G.angleDeg(n, o.sunDir), 90, 1e-6, "terminator");
  }
  assert.match(pub("seasons/vr/sv-scene.js"), /new THREE\.DirectionalLight\(/);
  assert.doesNotMatch(pub("seasons/vr/sv-scene.js"), /new THREE\.PointLight\(/);
});
function atEclipse(id) { const e = P.ECLIPSES_2026.find((x) => x.id === id); const st = base({ mode: "eclipses" }); C.jumpTo(st, P.nearestSyzygy(e.t, e.kind === "solar" ? 0 : 180)); const snap = P.snapshot(st); return { st, snap, o: G.orrery(st, snap) }; }
test("Tesla 1: solar cones use true kilometer widths; only the axial length is squeezed", () => {
  const t = atEclipse("aug12"), c = G.solarCones(t.snap, t.o);
  assert.equal(c.type, "total"); assert.equal(c.antumbra, false); assert.ok(c.tip > c.L, "umbra tip beyond Earth's center plane");
  near(c.umbraAtEarth, Math.abs(t.snap.ecl.solar.umbraRadiusAtEarthKm) * G.KM, 1e-12); near(c.penumbraAtEarth, t.snap.ecl.solar.penumbraRadiusAtEarthKm * G.KM, 1e-12);
  near(c.umbraKm, 105, 6, "Aug 12 umbra width km"); near(c.penumbraKm, 6900, 250, "Aug 12 penumbra width km");
  near(c.r0, G.S.MOON_R, 1e-12); near(G.S.MOON_R / G.S.EARTH_R, P.REAL.moonRadius / P.REAL.earthRadius, 1e-9, "Moon to Earth size ratio true");
  // width relative to the globe is the true km ratio (a cone straight from the scene Moon would be about 12x too wide)
  near(c.umbraAtEarth / G.S.EARTH_R, Math.abs(t.snap.ecl.solar.umbraRadiusAtEarthKm) / P.REAL.earthRadius, 1e-12);
  near(c.tipFromEarthR, (c.km.rMoon / c.km.tanU - t.snap.ecl.g.earthMoonDistance) / P.REAL.earthRadius, 1e-9, "tip from km apex");
  const f = atEclipse("feb17"), a = G.solarCones(f.snap, f.o);
  assert.equal(a.type, "annular"); assert.equal(a.antumbra, true); assert.ok(a.tip < a.L, "umbra tip short of Earth");
  near(a.umbraKm, 148, 4, "Feb 17 antumbra width km"); near(a.umbraAtEarth, a.umbraKm / 2 * G.KM, 1e-12);
  near((a.tip - a.L) / G.S.EARTH_R, a.tipFromEarthR, 1e-9, "tip offset in true Earth radii");
});
test("Tesla 2: lunar cones use true kilometer widths at Earth and at the Moon", () => {
  for (const id of ["mar3", "aug28"]) {
    const t = atEclipse(id), c = G.lunarCones(t.snap, t.o);
    near(c.r0, G.S.EARTH_R, 1e-12); near(c.umbraAtMoon, t.snap.ecl.lunar.umbraRadiusAtMoonKm * G.KM, 1e-12); near(c.penumbraAtMoon, t.snap.ecl.lunar.penumbraRadiusAtMoonKm * G.KM, 1e-12);
    near(c.km.tanU, (P.REAL.sunRadius - P.REAL.earthRadius) / t.snap.ecl.g.earthSunDistance, 1e-12, "km cone, not the 1.2 scene ratio");
    assert.equal(c.type, P.ECLIPSES_2026.find((e) => e.id === id).expect);
  }
});
test("Tesla 4: enlarged marker labels say umbra for total and antumbra for annular", () => {
  const t = atEclipse("aug12"), a = atEclipse("feb17");
  assert.equal(G.umbraLabel(G.solarCones(t.snap, t.o)), "Umbra about 105 km wide (drawn enlarged).");
  assert.match(G.umbraLabel(G.solarCones(a.snap, a.o)), /^The umbra ends before Earth\. The antumbra, where the ring eclipse is seen, is about 14[789] km wide \(drawn enlarged\)\.$/);
  assert.equal(G.umbraLabel({ type: "partial" }), "");
  assert.ok(G.shadowSpot(G.solarCones(t.snap, t.o), t.o), "Aug 12 shadow axis meets the globe");
});
test("Tesla 5: wording and exact Indiana latitude chips", () => {
  assert.equal(G.tiltLabel(23.4), "Axial tilt about 23.4 degrees");
  assert.equal(G.moonTiltLabel(5.15, 1), "Moon orbit tilt about 5.1 degrees");
  assert.equal(G.moonTiltLabel(5.15, 3), "Moon orbit tilt about 5.1 degrees, drawn 3 times larger");
  assert.equal(G.POLE_LABEL, "The north celestial pole stands at an altitude equal to your latitude. Polaris is within about 1 degree of it today.");
  for (const m of ["seasons", "sunlight", "daylight", "sky"]) {
    const s = base({ mode: m }), ctl = C.createController(s), list = C.chips(m, s);
    for (const [label, lat] of [["Indianapolis 39.8\u00b0N", 39.8], ["Jasper 38.4\u00b0N", 38.4]]) {
      const ch = list.find((c) => c.label === label); assert.ok(ch && ch.vr, m + " " + label);
      ctl.applyChip(ch); assert.equal(s.lat, lat, "exact, not snapped to the 1 degree step");
    }
  }
  const s = base({ lat: 39.8 }), snap = P.snapshot(s);
  near(P.noonAltitude(39.8, snap.dec), 73.6, 0.15, "Indianapolis noon Sun on Jun 21");
});
test("geometry: beam footprint ratio equals spreadFactor; Sun down hides it", () => {
  for (let i = 0; i < 100; i++) {
    const st = base({ tilt: rnd() * 40, date: Math.floor(rnd() * 365), hour: 6 + rnd() * 12, lat: Math.round(rnd() * 140 - 70) });
    const snap = P.snapshot(st), o = G.orrery(st, snap), f = G.footprint(o);
    if (o.sunAlt <= 0) { assert.equal(f.down, true); continue; }
    if (o.sunAlt > 7.2) near(f.along / f.across, P.spreadFactor(o.sunAlt), 1e-9, "spread");
    near(G.dot(f.alongDir, o.zenith), 0, 1e-9, "footprint lies on the ground");
  }
});

// ---------- grabs ----------
test("inverse maps round-trip: Earth longitude to date and Moon phase to time (within 15 minutes)", () => {
  for (let d = 0; d < 365; d += 7) {
    const t = d + 0.5, lon = P.norm360(P.sunAt(t).lon + 180);
    near(G.dateFromSunLon(lon, d + 3), t, 1e-4, "date");
  }
  for (let i = 0; i < 40; i++) {
    const st = base({ date: 20 + Math.floor(rnd() * 320), hour: Math.round(rnd() * 95) / 4 }), t = st.date + st.hour / 24;
    const back = G.timeFromMoonPhase(P.moonPhaseAngle(t), st); near(back, t, 15 / 1440, "moon");
  }
  near(G.timeFromMoonPhase(0, base({ date: 0, hour: 0 })), Math.max(0, P.nearestSyzygy(0, 0)), 1e-9, "clamped at the year start");
  assert.ok(G.timeFromMoonPhase(180, base({ date: 364, hour: 23.75 })) <= 364.99);
});
test("E1 detents and wrap; T3 detents; H4 clamp; L5 latitude", () => {
  const lonOf = (d) => P.norm360(P.sunAt(d + 0.5).lon + 180);
  assert.deepEqual(G.dateFromHand(lonOf(170), base({ date: 168 })), { date: 171, detent: true });
  assert.deepEqual(G.dateFromHand(lonOf(150), base({ date: 150 })), { date: 150, detent: false });
  assert.equal(G.dateFromHand(lonOf(364), base({ date: 363 })).date, 364);
  assert.equal(G.dateFromHand(lonOf(0), base({ date: 364 })).date, 0, "wraps Dec 31 to Jan 1");
  const tv = (deg) => [Math.sin(deg * Math.PI / 180), Math.cos(deg * Math.PI / 180), 0];
  assert.deepEqual(G.tiltFromHand(tv(22.6)), { tilt: 23.4, detent: true });
  assert.deepEqual(G.tiltFromHand(tv(40.04)), { tilt: 40, detent: false });
  assert.equal(G.tiltFromHand(tv(120)).tilt, 90);
  assert.equal(G.hourFromTurn(23, 90), 23.75); assert.equal(G.hourFromTurn(1, -90), 0); assert.equal(G.hourFromTurn(12, 15), 13);
  assert.equal(G.latFromPoint([Math.cos(0.7), Math.sin(0.7), 0], [0, 1, 0]), 40);
});

// ---------- console and board ----------
const views = () => { const out = []; for (const m of P.MODES) for (const page of ["modes", "sliders", "presets", "graph"]) for (let sp = 0; sp < 2; sp++) out.push([m, { page, sliderPage: sp }]); return out; };
test("console: every slider and chip of every mode is reachable; targets at least 112 px", () => {
  for (const m of P.MODES) {
    const st = base({ mode: m }), keys = new Set(), chips = new Set();
    for (let sp = 0; sp < 3; sp++) for (const it of L.consoleLayout(st, { page: "sliders", sliderPage: sp }).items) if (it.kind === "slider") keys.add(it.key);
    for (const it of L.consoleLayout(st, { page: "presets" }).items) if (it.chip) chips.add(it.chip.label);
    assert.deepEqual([...keys].sort(), [...C.CONTROLS[m]].sort(), m + " sliders");
    for (const c of C.chips(m, st)) assert.ok(chips.has(c.label), m + " chip " + c.label);
  }
  for (const [m, v] of views()) for (const it of L.consoleLayout(base({ mode: m }), v).items) {
    if (["label", "title", "note", "diagram", "slider"].includes(it.kind)) continue;
    assert.ok(it.rect.h >= L.MIN_HIT && it.rect.w >= L.MIN_HIT, m + " " + it.id + " " + JSON.stringify(it.rect));
  }
});
test("console: items stay inside the canvas, never overlap, and labels fit at 56 px", () => {
  for (const [m, v] of views()) {
    const items = L.consoleLayout(base({ mode: m, playing: true }), v).items.filter((i) => i.kind !== "diagram");
    for (const it of items) { const r = it.rect; assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= L.CON_W && r.y + r.h <= L.CON_H, m + " " + it.id); }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const a = items[i].rect, b = items[j].rect, ov = a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
      if (items[i].id === "title" && items[j].id === "grip") continue;
      assert.ok(!ov, m + " " + v.page + " overlap " + items[i].id + " / " + items[j].id);
    }
    for (const it of items) {
      if (it.kind === "label") assert.ok(L.approxMeasure(it.label, 56) + L.approxMeasure(it.value, 64) + 24 <= it.rect.w, "label and value fit: " + it.label + " " + it.value);
      else if (it.label && ["button", "tab", "chip"].includes(it.kind)) assert.ok(L.approxMeasure(it.label, L.MIN_TEXT) <= it.rect.w - 24, "fits: " + it.label);
    }
  }
  assert.ok(L.MIN_TEXT >= 56 && L.MIN_HIT >= 112);
});
test("console: consoleHit finds the item under a pixel and ignores labels", () => {
  const lay = L.consoleLayout(base({ mode: "seasons" }), { page: "sliders", sliderPage: 0 });
  for (const it of lay.items) {
    const hit = L.consoleHit(lay, it.rect.x + it.rect.w / 2, it.rect.y + it.rect.h / 2);
    if (["label", "title", "note"].includes(it.kind)) assert.ok(!hit || hit.id !== it.id); else assert.equal(hit && hit.id, it.id);
  }
  const sl = lay.items.find((i) => i.kind === "slider" && i.key === "tilt");
  assert.equal(L.sliderValueAt(sl, sl.rect.x), 0); assert.equal(L.sliderValueAt(sl, sl.rect.x + sl.rect.w), 90);
  near(L.sliderValueAt(sl, sl.rect.x + sl.rect.w / 2), 45, 0.051);
});
test("wrap: measured width, words never split", () => {
  const lines = L.wrap(P.CAPTIONS.eclipses, 900, 56);
  for (const ln of lines) assert.ok(L.approxMeasure(ln, 56) <= 900 || !ln.includes(" "), ln);
  assert.equal(lines.join(" "), P.CAPTIONS.eclipses.split(/\s+/).join(" "));
  assert.deepEqual(L.wrap("Supercalifragilistic", 10, 56), ["Supercalifragilistic"]);
});
test("board: pages carry every readout row and the caption; rows fit the board", () => {
  for (const m of P.MODES) for (const extra of [{}, { lat: 39.8 }, { date: 223, hour: 17.75 }]) {
    const st = base({ mode: m, ...extra }), snap = P.snapshot(st), pages = L.boardPages(st, snap);
    const rows = pages.filter((p) => p.kind === "rows").flatMap((p) => p.rows), want = P.readouts(m, st, snap);
    assert.equal(rows.length, want.length, m);
    rows.forEach((r, i) => { assert.equal(r.label.join(" "), want[i].label); assert.equal(r.value.join(" "), want[i].text); });
    for (const p of pages) if (p.kind === "rows") assert.ok(p.rows.reduce((h, r) => h + L.rowHeight(r), 0) <= L.BOARD_H - 260, m);
    assert.equal(pages.filter((p) => p.kind === "notes").flatMap((p) => p.lines).join(" "), P.CAPTIONS[m].split(/\s+/).join(" "));
    for (const t of Object.values(L.TAKEAWAY)) { assert.ok(t.split(" ").length <= 7, t); assert.ok(L.approxMeasure(t, 56) <= L.BOARD_W - 2 * L.PAD, t); }
  }
});

// ---------- hygiene ----------
test("VR files: vendored three only, no em-dashes, no console.log, versioned imports agree", () => {
  const dir = new URL("../public/seasons/vr/", import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith(".js"));
  const ver = pub("seasons-ui.js").match(/sv-core\.js\?v=(\w+)/)[1]; // the desktop's string is the one every VR import must share
  for (const f of files) {
    const src = readFileSync(new URL(f, dir), "utf8");
    assert.ok(!src.includes("\u2014"), f + " em-dash"); assert.ok(!/console\.log/.test(src), f + " console.log");
    assert.ok(!/cdn\.|jsdelivr|unpkg|threejs\.org/.test(src), f + " no CDN");
    for (const m of src.matchAll(/from "(\.[^"]*sv-core\.js[^"]*)"/g)) assert.ok(m[1].endsWith("?v=" + ver), f + " one sv-core instance");
  }
  assert.ok(pub("seasons-ui.js").includes("sv-vr.js?v=" + ver), "sv-vr import shares the cache string");
  assert.match(pub("seasons/vr/sv-vr.js"), /vendor\/three\/three\.module\.min\.js/);
  const html = pub("study-seasons-eclipses.html");
  assert.match(html, /<button id="vrBtn"[^>]*hidden>Enter VR<\/button>/);
  assert.ok(html.includes("seasons-ui.js?v=" + ver), "page bumps seasons-ui.js");
  const ui = pub("seasons-ui.js");
  assert.ok(ui.indexOf("requestSession") < ui.indexOf('import("./seasons/vr/sv-vr.js'), "session request comes before the dynamic import");
  const vr = pub("seasons/vr/sv-vr.js");
  assert.ok(vr.indexOf("setFoveation(1)") < vr.indexOf("await r.xr.setSession(session)"), "foveation before setSession");
  assert.ok(vr.indexOf("const ctrls = [0, 1].map") < vr.indexOf("await r.xr.setSession(session)"), "rig built before setSession");
  assert.match(vr, /updateMatrixWorld\(true\)/); assert.match(vr, /setAnimationLoop\(frame\)/);
});
