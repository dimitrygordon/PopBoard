// Gravity Well Sandbox VR: page wiring, the pure-sandbox copy rules, URL state, and the asset contract sent to Angelo,
// without a headset.   node --test tests/gravity-well-sandbox.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { parseState, serializeState, DEFAULTS } from "../public/gravity-well/gw-state.js";
import { studentStrings, auditStrings, BODY_NAMES, SUN_NAMES, UI } from "../public/gravity-well/gw-strings.js";
import { SHEET, SUNS, SUN_ORDER, MARBLES, MARBLE_ORDER, LIMITS, LAYOUT, SHIPPED, ASSET_FILES, TRAIL_TINT, trailTint, WEDGE, LABEL_GAP, LABEL_NEAR, LABEL_FADE, SHIPPED_RADIUS, TEXTURE_FILES, SHIPPED_TEXTURES, TRAIL } from "../public/gravity-well/gw-config.js";
import * as P from "../public/gravity-well/gw-physics.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const walk = (d) => readdirSync(new URL(d, pub)).flatMap((f) => statSync(new URL(d + f, pub)).isDirectory() ? walk(d + f + "/") : [d + f]);
const FILES = ["study-gravity-well.html", ...walk("gravity-well/")];
const JS = FILES.filter((f) => f.endsWith(".js"));

test("page loads the sandbox with one cache-bust version; the Study library lists it with the VR flag", () => {
  const page = read("study-gravity-well.html");
  const vers = [...page.matchAll(/gravity-well\/[\w-]+\.(?:js|css)\?v=(\w+)/g)].map((m) => m[1]);
  assert.ok(vers.length >= 3); assert.equal(new Set(vers).size, 1);
  for (const m of page.matchAll(/(?:src|href)="(gravity-well\/[\w.-]+)\?/g)) assert.ok(existsSync(new URL(m[1], pub)), m[1]);
  assert.match(page, /id="studyBackBtn"/); assert.match(page, /astro-course\/story-return\.js/);
  assert.match(read("study.html"), /id: "gravity-well",\s*kind: "builtin",[\s\S]*?file: "study-gravity-well\.html",\s*vr: true/);
  const main = read("gravity-well/gw-main.js");
  assert.match(main, /isSessionSupported\("immersive-vr"\)/); assert.match(main, /"hand-tracking"/); assert.match(main, /setReferenceSpaceType\("local-floor"\)/);
  assert.match(main, /from "\.\.\/night-sky\/ns-input\.js"/, "same XR input shell as the Split-World Gravity Sandbox");
  assert.match(main, /from "\.\.\/vendor\/three\/three\.module\.min\.js"/, "vendored three.js");
  assert.match(main, /xrsim/); assert.match(main, /lowend/); assert.match(main, /prefers-reduced-motion/); assert.match(main, /gw-noui/);
  for (const f of JS) for (const m of read(f).matchAll(/from "\.\/([\w-]+\.js)"/g)) assert.ok(existsSync(new URL("gravity-well/" + m[1], pub)), f + " imports " + m[1]);
  for (const f of JS) assert.doesNotMatch(read(f), /from "https?:/, "no CDN imports: " + f);
});

test("pure sandbox: every student-facing string has no digits, no questions, no task copy", () => {
  assert.deepEqual(auditStrings(studentStrings()), []);
  const page = read("study-gravity-well.html").replace(/<head>[\s\S]*<\/head>/, "").replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<p id="gwCredits"[\s\S]*?<\/p>/, "");
  const visible = [...page.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).filter(Boolean);
  const attrs = [...page.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(auditStrings([...visible, ...attrs]), []);
  for (const s of [...visible, ...attrs]) assert.ok(studentStrings().includes(s), "page copy lives in gw-strings.js: " + s);
  assert.ok(auditStrings(["Predict the orbit", "Period 6 s", "How far?", "Kepler's third law"]).length >= 4, "the audit catches violations");
  for (const f of FILES.filter((f) => /\.(js|html|css)$/.test(f))) assert.doesNotMatch(read(f), /\u2014|\u2013/, "no em or en dashes in " + f);
});

test("no inputs, no readouts: the page has no form fields and the headset draws only name labels", () => {
  const page = read("study-gravity-well.html");
  assert.doesNotMatch(page, /<(input|select|textarea|form|output|progress|meter)\b/i);
  const scene = read("gravity-well/gw-scene.js"), main = read("gravity-well/gw-main.js");
  // the only text drawn into the 3D scene is labelCanvas(name) from BODY_NAMES / SUN_NAMES
  for (const m of scene.matchAll(/this\.label\(([^,)]+)/g)) assert.match(m[1], /BODY_NAMES|SUN_NAMES|spec\.name|s\.name|text/, "label source " + m[1]);
  assert.doesNotMatch(scene + main, /fillText\((?!text)/, "fillText only for name labels");
  assert.doesNotMatch(main, /innerHTML\s*=\s*[^;]*\$\{[^}]*(\.t|depth|nudge|freq|laps)\b/, "the flat bar never prints sim values");
  for (const n of Object.values(BODY_NAMES)) assert.match(n, /^[A-Z][a-z]+$/);
});

test("URL state: sun, wedges, ui; invalid values fall back; unknown params survive", () => {
  assert.deepEqual(parseState("").sun, DEFAULTS.sun);
  const s = parseState("?sun=heavy&wedges=1&ui=0&shot=1&xrsim=1");
  assert.equal(s.sun, "heavy"); assert.equal(s.wedges, true); assert.equal(s.ui, false);
  assert.equal(serializeState(s), "sun=heavy&wedges=1&ui=0&shot=1&xrsim=1");
  assert.equal(parseState("?sun=%3Cx%3E").sun, "medium"); assert.equal(serializeState(parseState("")), "");
  assert.equal(parseState("https://popboard.us/study-gravity-well?sun=light").sun, "light");
});

test("asset contract: sheet, suns, marbles and props match what Angelo was sent", () => {
  assert.equal(SHEET.radius * 2, 1.6); assert.equal(SHEET.rimY, 0.95); assert.equal(SHEET.maxDepth, 0.30);
  assert.deepEqual(SUN_ORDER, ["light", "medium", "heavy"]);
  assert.deepEqual(SUN_ORDER.map((k) => [SUNS[k].node, SUNS[k].body, SUNS[k].name, Math.round(SUNS[k].radius * 200), SUNS[k].playMass, SUNS[k].slot]),
    [["sun_light", "red_dwarf", "Red Dwarf", 18, 0.5, "stand_slot_light"], ["sun_medium", "yellow_star", "Yellow Star", 24, 1, "stand_slot_medium"], ["sun_heavy", "white_star", "White Star", 30, 2, "stand_slot_heavy"]]);
  assert.deepEqual([SUN_NAMES.light, SUN_NAMES.medium, SUN_NAMES.heavy], ["Red Dwarf", "Yellow Star", "White Star"]);
  assert.equal(UI.sunHeavy, "White Star");
  const S = P.createSim({ sun: "heavy" }); assert.ok(Math.abs(S.depth - 0.30) < 1e-9, "heavy well 0.30 m");
  assert.deepEqual(MARBLE_ORDER, ["pluto", "moon", "mercury", "mars", "earth", "neptune", "saturn", "jupiter"]);
  const d = MARBLES.map((m) => m.radius * 200); assert.equal(d[0], 1.4); assert.equal(d[d.length - 1], 5.5);
  for (let i = 1; i < d.length; i++) assert.ok(d[i] > d[i - 1], "size order");
  for (const m of MARBLES) { assert.equal(m.slot, "slot_" + m.body); assert.equal(m.node, "marble_" + m.body); assert.ok(m.realMassEarths > 0); }
  assert.equal(LIMITS.maxActive, 12);
  assert.ok(LAYOUT.tray.w >= 0.5 - 1e-9 && LAYOUT.tray.d === 0.15, "50 x 15 cm tray for 8 slots");
  assert.ok(LAYOUT.tray.w / MARBLES.length > MARBLES[MARBLES.length - 1].radius * 2, "Jupiter fits its slot");
  assert.equal(LAYOUT.pedestal.topY, 0.95); assert.equal(LAYOUT.stand.topY, 0.95);
  assert.ok(SHIPPED.length > 0, "Angelo's meshopt set is shipped");
  for (const k of SHIPPED) {
    assert.ok(ASSET_FILES[k], "ASSET_FILES has " + k);
    assert.match(ASSET_FILES[k], /_meshopt\.glb$/);
    const rel = "gravity-well/models/" + ASSET_FILES[k];
    assert.ok(existsSync(new URL(rel, pub)), rel);
  }
  for (const f of Object.values(ASSET_FILES)) assert.match(f, /_meshopt\.glb$/);
  assert.ok(SHIPPED.includes("glow_toggle") && ASSET_FILES.glow_toggle === "glow_toggle_meshopt.glb");
  assert.ok(!Object.keys(ASSET_FILES).includes("wedge_button"));
  assert.ok(!Object.keys(ASSET_FILES).includes("marbles"));
  const doc = read("gravity-well/asset_formats.md");
  for (const k of ["sun_light", "sun_medium", "sun_heavy", "stand_slot_light", "stand_slot_medium", "stand_slot_heavy", "red_dwarf", "yellow_star", "white_star", "White Star", "collider_sphere", "hit_wedge_button", "hit_reset", "catch_bin", "150k", "12 MB", "400 KB", "600 KB", "No baked text"]) assert.ok(doc.includes(k), "asset_formats.md mentions " + k);
  for (const m of MARBLES) { assert.ok(doc.includes("marble_" + m.body) && doc.includes("slot_" + m.body), m.body); assert.ok(doc.includes(m.name)); }
  assert.ok(existsSync(new URL("gravity-well/PHYSICS.md", pub)));
});

test("the sheet shader and the CPU agree on the well shape (marbles sit on the drawn surface)", () => {
  const scene = read("gravity-well/gw-scene.js");
  assert.match(scene, /float rr = max\(length\(p\), uCore\); return uRimY - uDepth \* clamp\(\(1\.0 \/ rr - 1\.0 \/ uR\) \/ \(1\.0 \/ uCore - 1\.0 \/ uR\), 0\.0, 1\.0\)/);
  const S = P.createSim(); const rs = P.sunRadius(S);
  assert.ok(Math.abs(P.sheetHeight(S, 0, 0) - (SHEET.rimY - S.depth)) < 1e-12, "flat floor under the sun");
  assert.ok(Math.abs(P.sheetHeight(S, SHEET.radius, 0) - SHEET.rimY) < 1e-12, "flat rim");
  let prev = -Infinity; for (let r = rs; r <= SHEET.radius; r += 0.01) { const h = P.sheetHeight(S, r, 0); assert.ok(h >= prev); prev = h; }
});

test("pause mutes the chimes; audio waits for a gesture; Law 2 and Law 3 are wired", () => {
  const main = read("gravity-well/gw-main.js"), audio = read("gravity-well/gw-audio.js");
  assert.match(main, /chimes\.setMuted\(S\.paused\)/); assert.match(main, /addEventListener\("pointerdown", unlockAudio/);
  assert.match(audio, /createGain\(\)/); assert.match(audio, /resume\(\)/); assert.match(audio, /suspend\(\)/);
  assert.match(main, /ev.type === "chime"/); assert.match(read("gravity-well/gw-scene.js"), /syncWedges\(\)/);
  const scene = read("gravity-well/gw-scene.js");
  assert.match(scene, /LOOK\.wedgeLight/); assert.match(scene, /LOOK\.wedgeDark/);
  assert.doesNotMatch(scene, /LOOK\.wedgeA|LOOK\.wedgeB/);
  assert.doesNotMatch(scene, /TRAIL_TINT\s*=/, "trail tints live in gw-config.js, not the view");
  assert.equal(WEDGE.alphaLight, 0.55); assert.equal(WEDGE.alphaDark, 0.20);
  assert.equal(WEDGE.edgeAlpha, 1);
  assert.ok(WEDGE.edgeWidth >= 0.001 && WEDGE.edgeWidth <= 0.002);
  assert.match(scene, /renderOrder = 4/); assert.match(scene, /glow\.renderOrder = 1/);
  const tints = { pluto: 0x4c6fff, moon: 0xf2e8d0, mercury: 0xe36aa5, mars: 0xd55e00, earth: 0x00c2d7, neptune: 0xc77dff, saturn: 0xf0e442, jupiter: 0xe69f00 };
  assert.deepEqual({ ...TRAIL_TINT }, tints);
  for (const b of MARBLE_ORDER) assert.equal(trailTint(b), tints[b]);
});

test("credits are on the page and in models/CREDITS.md", () => {
  const page = read("study-gravity-well.html");
  assert.match(page, /id="gwCredits"/);
  assert.match(page, /Solar System Scope/);
  assert.match(page, /gravity-well\/models\/CREDITS\.md/);
  const cred = read("gravity-well/models/CREDITS.md");
  assert.match(cred, /Solar System Scope/);
  assert.match(cred, /CC BY 4.0/);
  assert.match(cred, /INOVE/);
  assert.ok(existsSync(new URL("gravity-well/models/credits.json", pub)));
});

test("shipped models are meshopt only, under the texture budget, and have no heavy PNGs", () => {
  const dir = new URL("gravity-well/models/", pub);
  const files = readdirSync(dir);
  assert.equal(files.filter((f) => f.endsWith(".png")).length, 0, "no PNGs in models/");
  assert.equal(files.filter((f) => f.endsWith(".glb") && !f.endsWith("_meshopt.glb")).length, 0, "no source GLBs");
  let bytes = 0;
  for (const f of files) if (f.endsWith(".glb")) bytes += statSync(new URL(f, dir)).size;
  assert.ok(bytes < 12 * 1024 * 1024, "packed models under 12 MB, got " + bytes);
  const tdir = new URL("gravity-well/textures/", pub);
  let tbytes = 0;
  for (const k of SHIPPED_TEXTURES) {
    const f = TEXTURE_FILES[k];
    assert.ok(f && f.endsWith(".webp"), k + " is WebP");
    assert.ok(existsSync(new URL(f, tdir)), "texture " + f);
    tbytes += statSync(new URL(f, tdir)).size;
  }
  const texFiles = existsSync(tdir) ? readdirSync(tdir) : [];
  assert.equal(texFiles.filter((f) => f.endsWith(".png")).length, 0, "no PNGs in textures/");
  assert.ok(bytes + tbytes < 12 * 1024 * 1024, "models+look textures under 12 MB, got " + (bytes + tbytes));
  assert.equal(TRAIL.lift, 0.010);
  assert.equal(TRAIL.wedgeDim, 0.35);
  assert.equal(WEDGE.nearFadeStart, 0.012);
  const assets = read("gravity-well/gw-assets.js");
  assert.match(assets, /GLTFLoader/);
  assert.match(assets, /meshopt_decoder\.mjs/);
  assert.doesNotMatch(assets, /from "https?:/);
  assert.match(read("gravity-well/gw-scene.js"), /loadShipped/);
  assert.match(read("gravity-well/gw-scene.js"), /forceUniformScale/);
  assert.match(read("gravity-well/gw-scene.js"), /LABEL_GAP/);
  assert.equal(LABEL_GAP, 0.008);
  assert.equal(LABEL_NEAR, 0.12); assert.equal(LABEL_FADE, 0.12);
  assert.match(read("gravity-well/gw-scene.js"), /syncTrayLabels/); assert.match(read("gravity-well/gw-scene.js"), /LABEL_NEAR/);
});

test("Law 2: eight equal-time Kepler wedges of one period; unbound flights get no pie", () => {
  assert.equal(WEDGE.count, 8);
  const S = P.createSim();
  P.setWedges(S, true);
  const id = (body, x, z, vx, vz) => { const m = P.spawnHeld(S, body, x, z); P.release(S, m.id, 0, 0); m.vx = vx; m.vz = vz; return m; };
  const GM = P.gm(S);
  const r = 0.4, v = Math.sqrt(GM / r);
  const m = id("earth", r, 0, 0, v);
  P.step(S, 1 / 60);
  const live = S.wedges.filter((w) => w.retireT == null);
  assert.equal(live.length, 8, "eight slices on a bound orbit");
  assert.ok(live.every((w) => w.marble === m.id));
  const area = (pts) => {
    let A = 0; for (let i = 0; i < pts.length - 1; i++) A += pts[i].x * pts[i + 1].z - pts[i + 1].x * pts[i].z;
    return Math.abs(A) / 2;
  };
  const areas = live.sort((a, b) => a.k - b.k).map((w) => area(w.pts));
  const mean = areas.reduce((s, a) => s + a, 0) / areas.length;
  for (const a of areas) assert.ok(Math.abs(a - mean) / mean < 0.08, "equal-time slices have equal areas: " + areas);
  // rebuild when the sun's mass changes
  const key = S.wedgeKey;
  P.nudgeSun(S, 0.5);
  P.step(S, 1 / 60);
  assert.notEqual(S.wedgeKey, key, "pie rebuilds after a mass nudge");
  assert.equal(S.wedges.filter((w) => w.retireT == null).length, 8);
  // unbound: no closed pie
  const S2 = P.createSim();
  P.setWedges(S2, true);
  const esc = Math.sqrt(2 * P.gm(S2) / 0.3) * 1.2;
  const u = P.spawnHeld(S2, "mars", 0.3, 0); P.release(S2, u.id, 0, 0); u.vx = 0; u.vz = esc;
  P.step(S2, 1 / 60);
  assert.equal(S2.wedges.filter((w) => w.retireT == null).length, 0, "unbound flight has no closed 8-slice pie");
  const built = P.equalTimeWedges({ x: r, z: 0, vx: 0, vz: v }, GM);
  assert.equal(built.wedges.length, 8);
  assert.ok(SHIPPED_RADIUS.moon === 0.008 && SHIPPED_RADIUS.earth === 0.015);
});
