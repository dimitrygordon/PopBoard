// Planet Forge: physics, Tesla's locked classifier, validity rules, styling isolation, hand check, targets,
// World Card (student name, JPG export), Leo's art wiring and Try it wiring. Spec section 17 + docs/planet-forge-science.md.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUB = join(ROOT, "public");
const PF = join(PUB, "planet-forge");
const read = (p) => readFileSync(join(PUB, p), "utf8");

const C = await import("../public/planet-forge/pf-config.js");
const P = await import("../public/planet-forge/pf-physics.js");
const Mo = await import("../public/planet-forge/pf-model.js");
const { PALETTE } = await import("../public/planet-forge/pf-palette.js");
const FXm = await import("../public/planet-forge/pf-fx.js");
const A = await import("../public/planet-forge/pf-assets.js");
const E = await import("../public/planet-forge/pf-env.js");
const { CONST } = C;
const ME = CONST.M_EARTH, RE = CONST.R_EARTH, MS = CONST.M_SUN;
const close = (a, b, rel = 1e-9) => assert.ok(Math.abs(a - b) <= Math.abs(b) * rel, `${a} vs ${b}`);

test("locked constants match Tesla's science doc", () => {
  assert.equal(CONST.G, 6.6743e-11);
  assert.equal(CONST.M_EARTH, 5.9722e24);
  assert.equal(CONST.R_EARTH, 6.371e6);
  assert.equal(CONST.c, 299792458);
  close(CONST.g_EARTH, 9.8203, 1e-4);
  assert.ok(C.ALTITUDE_PRESETS.some((p) => p.h === 35786e3), "GEO 35,786 km");
  assert.equal(C.RANGES.R.min, 1e-3, "radius floor 1 mm");
  assert.equal(C.VALIDITY.newtonianRatio, 0.04);
  const doc = readFileSync(join(ROOT, "docs/planet-forge-science.md"), "utf8");
  assert.match(doc, /6\.6743/);
});

test("g = GM/r^2 with r = R, or R + h when altitude is on", () => {
  close(P.gravity(ME, RE), (CONST.G * ME) / RE ** 2);
  const surf = P.derive({ M: ME, R: RE, h: 400e3, altitudeOn: false });
  const alt = P.derive({ M: ME, R: RE, h: 400e3, altitudeOn: true });
  assert.equal(surf.r, RE);
  assert.equal(alt.r, RE + 400e3);
  close(alt.g, (CONST.G * ME) / (RE + 400e3) ** 2);
  assert.equal(alt.label, "g at altitude h");
  assert.equal(surf.label, "Surface gravity g");
  close(surf.g, 9.82, 1e-3);
});

test("density, monotonic g, earth shortcut", () => {
  close(P.densityKgM3(ME, RE), ME / ((4 / 3) * Math.PI * RE ** 3));
  close(P.densityGcc(ME, RE), 5.513, 1e-3);
  assert.ok(P.gravity(2 * ME, RE) > P.gravity(ME, RE));
  assert.ok(P.gravity(ME, 2 * RE) < P.gravity(ME, RE));
  close(P.earthRatioShortcut(2 * ME, 1.5 * RE), 2 / 2.25);
});

test("classifier reproduces all 50 of Tesla's test worlds", () => {
  const { worlds } = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/planet-forge-worlds.json"), "utf8"));
  assert.equal(worlds.length, 50);
  for (const w of worlds) assert.equal(P.classify({ M: w.M, R: w.R }).label, w.label, w.name);
});

test("classifier has no gaps over the whole slider range", () => {
  const ids = new Set(C.CLASSES.map((k) => k.id));
  for (let lm = 10; lm <= 32; lm += 0.25) for (let lr = -3; lr <= 10; lr += 0.25) {
    const k = P.classify({ M: 10 ** lm, R: 10 ** lr });
    assert.ok(k && ids.has(k.id), `${lm} ${lr}`);
  }
});

test("black hole uses R only: altitude never makes or unmakes one", () => {
  const M = 1.3 * MS, rs = P.schwarzschild(M);
  assert.equal(P.classify({ M, R: rs * 0.99 }).id, "black-hole");
  assert.notEqual(P.classify({ M, R: rs * 1.01 }).id, "black-hole");
  assert.equal(P.derive({ M, R: rs * 1.01, h: 1e9, altitudeOn: true }).cls.id, P.classify({ M, R: rs * 1.01 }).id);
  close(rs, 3840, 0.01); // D17: below 3.84 km
});

test("Newtonian tag at r_s/r >= 0.04, no surface g at or inside the horizon", () => {
  const M = 1.3 * MS, rs = P.schwarzschild(M);
  assert.equal(P.derive({ M, R: 12e3 }).validity, "newtonian");
  assert.equal(P.derive({ M: ME, R: RE }).validity, "ok");
  const bh = P.derive({ M, R: rs * 0.99 });
  assert.equal(bh.validity, "horizon");
  assert.equal(bh.g, null);
  assert.equal(bh.drop, null);
  const s = Mo.shrinkToBlackHole(Mo.createState());
  assert.equal(P.derive(s.phys).cls.id, "black-hole");
});

test("most like wording on planets, plain label on extremes", () => {
  assert.match(P.classLabel(P.classify({ M: ME, R: RE })), /^Most like: Rocky planet/);
  assert.equal(P.classLabel(P.classify({ M: MS, R: CONST.R_SUN })), "Star");
});

test("styling never changes physics; extreme states override styling with a note", () => {
  let s = Mo.createState();
  const before = JSON.stringify(P.derive(s.phys));
  s = Mo.setStyle(s, { look: "volcanic", rings: "tilted", moons: 5, star: "O", name: "Lava", surface: "#FF5D8F" });
  s = Mo.setStudent(s, "Ada");
  assert.equal(JSON.stringify(P.derive(s.phys)), before);
  const bh = P.classify({ M: ME, R: 1e-3 });
  const sc = Mo.resolveScene(bh, s.style);
  assert.equal(sc.override, true);
  assert.equal(sc.object, "black-hole");
  assert.match(sc.note, /styling steps aside/);
  // no mismatch note any more: a planet scene has an empty note whatever the look says
  assert.equal(Mo.resolveScene(P.classify({ M: ME, R: RE }), { ...s.style, look: "gaseous" }).note, "");
  assert.equal(Mo.resolveScene(P.classify({ M: 1e27, R: 7e7 }), s.style).note, "");
});

test("target challenge hides g until the hand calculation is submitted, then gives hints", () => {
  let s = Mo.createState(Mo.parseSettings("?lens=physics"));
  assert.equal(s.mode, "target");
  assert.equal(Mo.gHidden(s), true);
  assert.match(Mo.worldCard(s).rows.find(([k]) => k.startsWith("Simulator"))[1], /hidden/);
  const g = P.derive(s.phys).g;
  s = Mo.submitHand(s, String(g));
  assert.equal(Mo.gHidden(s), false);
  assert.equal(Mo.checkHand(s.phys, g).ok, true);
  const r = P.derive(s.phys).r;
  assert.match(Mo.checkHand(s.phys, (CONST.G * s.phys.M) / r).hint, /square/);
  assert.match(Mo.checkHand(s.phys, s.phys.M / r ** 2).hint, /G/);
  s = Mo.setPhys(s, { M: s.phys.M * 2 });
  assert.equal(s.hand, null, "changing M clears the hand answer");
});

test("altitude hints: h alone, and forgetting to add h", () => {
  const phys = { M: ME, R: RE, h: 400e3, altitudeOn: true };
  assert.match(Mo.checkHand(phys, P.gravity(ME, 400e3)).hint, /R \+ h/);
  assert.match(Mo.checkHand(phys, P.gravity(ME, RE)).hint, /add h/);
});

test("target 54 is framed as a new world, never inside Earth; D17 goals track", () => {
  const t54 = C.CHALLENGE.targets.find((t) => t.g === 54);
  assert.match(t54.note, /Jupiter/);
  assert.doesNotMatch(JSON.stringify(C.CHALLENGE) + JSON.stringify(C.LENSES), /inside Earth[^.]*54/i);
  let s = Mo.createState(Mo.parseSettings("?story=d17-19"));
  assert.deepEqual(s.challenge.goals, ["white-dwarf", "neutron-star", "black-hole"]);
  assert.equal(C.LENSES["astro-d17"].prompt, "Start with 1.3 solar masses. Shrink the radius to make a white dwarf (near 2,900 km), a neutron star (near 12 km), and a black hole (below 3.84 km). What changed: mass or size?");
  for (const R of [2.9e6, 12e3, 3e3]) s = Mo.setPhys(s, { R });
  assert.deepEqual(s.reached, ["white-dwarf", "neutron-star", "black-hole"]);
  assert.equal(Mo.targetResult(s).hit, true);
});

test("World Card carries every field, the student (Designer) name, and copyable text", () => {
  let s = Mo.createState();
  s = Mo.setStudent(s, "  Ada   Lovelace\u0007 ");
  assert.equal(s.student, "Ada Lovelace ");
  const card = Mo.worldCard(s);
  const keys = card.rows.map(([k]) => k);
  for (const k of ["Designer", "Planet name", "Mass M", "Radius R", "My hand-calculated g", "Simulator Surface gravity g", "Bulk density", "Object type", "Mode", "Host star", "Distance", "Temperature", "Air and surface"]) assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes("Distance vibe (for fun)"), "the for-fun vibe is replaced by Section 13 temperature");
  assert.equal(card.rows[0][1], "Ada Lovelace");
  const txt = Mo.worldCardText(s, { why: "Earth twin" });
  assert.match(txt, /Designer: Ada Lovelace/);
  assert.match(txt, /Why did I choose these values\? Earth twin/);
  assert.equal(Mo.worldCard(Mo.createState()).rows[0][1], "(write your name here)");
  assert.equal(Mo.setStudent(s, "x".repeat(99)).student.length, C.EXPORT.studentMax);
  const alt = Mo.worldCard(Mo.setPhys(s, { altitudeOn: true, h: 400e3 }));
  assert.ok(alt.rows.some(([k]) => k === "Altitude h"));
  assert.ok(alt.rows.some(([k]) => k === "Simulator g at altitude h"));
});

test("EXPORT JPG: print-ready JPEG at 0.95, whole-number scale, named after the student and world", () => {
  assert.equal(C.EXPORT.jpg.mime, "image/jpeg");
  assert.equal(C.EXPORT.jpg.quality, 0.95);
  assert.equal(C.EXPORT.jpg.label, "EXPORT JPG");
  assert.equal(C.EXPORT.jpg.theme, "print");
  assert.ok(Number.isInteger(C.EXPORT.scale) && C.EXPORT.scale >= 2);
  let s = Mo.setStyle(Mo.setStudent(Mo.createState(), "Ada Lovelace"), { name: "Nova Prime!" });
  assert.equal(Mo.exportFileName(s, "jpg"), "ada-lovelace-nova-prime-world-card.jpg");
  assert.equal(Mo.exportFileName(Mo.setStudent(s, ""), "png"), "nova-prime-world-card.png");
  const html = read("study-planet-forge.html"), ui = readFileSync(join(PF, "pf-ui.js"), "utf8");
  assert.match(html, /<button[^>]*id="jpgBtn"[^>]*>[^<]*<span[^>]*>[^<]*<\/span> EXPORT JPG<\/button>/);
  assert.match(html, /id="copyBtn"[^>]*>&gt; COPY AS TEXT</);
  assert.ok(html.indexOf('id="copyBtn"') < html.indexOf('id="jpgBtn"'), "Leo's stack: COPY AS TEXT over EXPORT JPG");
  assert.match(html, /TIP: PRINT-READY JPG/);
  assert.match(html, /<label for="studentBox">DESIGNER<\/label>[\s\S]{0,80}<input id="studentBox"[^>]*placeholder="YOUR NAME"/);
  assert.match(ui, /DESIGNER \[ \$\{S\.student\.trim\(\)\.toUpperCase\(\)\} \]/, "designer name is drawn into the exported image");
  assert.match(ui, /downloadCard\("jpg"\)/);
  assert.match(ui, /fmt0\.mime, fmt0\.quality/);
  assert.match(ui, /imageSmoothingEnabled = false/);
  assert.match(ui, /byLine/);
  assert.match(ui, /print:\s*\{ bg: "#FFFFFF"/);
});

test("star tints are locked in pf-config.js and match Leo's palette.json", () => {
  const want = { O: "#9BB0FF", B: "#AABFFF", A: "#CAD7FF", F: "#F8F7FF", G: "#FFF4EA", K: "#FFD2A1", M: "#FFCC6F" };
  const pal = JSON.parse(readFileSync(join(PF, "art/palette.json"), "utf8"));
  for (const [k, v] of Object.entries(want)) {
    assert.equal(C.STAR_CLASSES[k].tint, v, k);
    assert.equal(pal.star_tints[k].toUpperCase(), v, "palette " + k);
  }
  assert.deepEqual(PALETTE.bayer_8x8, pal.bayer_8x8);
  assert.deepEqual(PALETTE.student_presets, pal.student_presets);
  assert.equal(C.SCENE.bayer, 8);
});

test("every art slot points at a file in Leo's manifest", () => {
  const man = JSON.parse(readFileSync(join(PF, "art/manifest.json"), "utf8"));
  const paths = new Set(man.assets.map((a) => a.path));
  assert.equal(man.assets.length, 119);
  for (const a of man.assets) assert.ok(existsSync(join(PF, "art", a.path)), a.path);
  for (const [id, slot] of Object.entries(A.BADGES)) if (slot.src) assert.ok(paths.has(slot.src), id + " " + slot.src);
  for (const [id, s] of Object.entries(A.SPRITES)) for (const f of s.frames) assert.ok(paths.has(f), id + " " + f);
  for (const t of Object.values(A.TEXTURES)) { assert.ok(paths.has(t.mask)); assert.ok(paths.has(t.color)); }
  assert.ok(paths.has(A.CARD_FRAME.src));
  const size = (p) => man.assets.find((a) => a.path === p);
  for (const k of C.STAR_ORDER) assert.equal(size(A.SPRITES["host:" + k].frames[0]).w, 96);
  assert.equal(size(A.SPRITES["object:white-dwarf"].frames[0]).w, 32);
  assert.equal(A.SPRITES["object:neutron-star"].frames.length, 3);
});

test("Leo's GIFs: every slot has a GIF and a reduced-motion still, and custom palettes keep the live canvas", () => {
  const man = JSON.parse(readFileSync(join(PF, "art/manifest.json"), "utf8"));
  assert.equal(man.gifs.items.length, 32);
  const byPath = new Map(man.gifs.items.map((g) => [g.path_1x, g]));
  for (const [id, g] of Object.entries(A.GIFS)) {
    const m = byPath.get(g.src);
    assert.ok(m, id);
    assert.equal(m.path_static_fallback, g.still, id);
    assert.equal(m.w, g.w, id); assert.equal(m.h, g.h, id);
    assert.ok(existsSync(join(PF, "art", g.src)) && existsSync(join(PF, "art", g.still)), id);
  }
  assert.equal(Object.keys(A.GIFS).length, 32);
  const auto = { ...C.DEFAULT_STYLE, rings: "none", look: "icy" };
  const rocky = P.classify({ M: ME, R: RE });
  assert.equal(A.previewGifId(rocky, auto), "planet:icy");
  assert.equal(A.previewGifId(rocky, { ...auto, rings: "tilted" }), "rings:tilted");
  assert.equal(A.previewGifId(rocky, { ...auto, surface: "#FF5D8F" }), null, "custom palette: canvas only");
  assert.equal(A.previewGifId(P.classify({ M: ME, R: 1e-3 }), { ...auto, surface: "#FF5D8F" }), "object:black-hole");
  const assets = readFileSync(join(PF, "pf-assets.js"), "utf8");
  assert.match(assets, /prefers-reduced-motion: reduce/);
});

test("every classifier outcome has its own badge", () => {
  for (const k of C.CLASSES) {
    const variants = k.variants ? Object.keys(k.variants) : [null];
    for (const v of variants) assert.ok(A.BADGES[A.classBadgeId({ id: k.id, variant: v })], `${k.id} ${v}`);
  }
  assert.equal(A.classBadgeId({ id: "ice-world", variant: "mini-neptune" }), "class:mini-neptune");
});

test("parseNumber reads scientific notation the way students type it", () => {
  for (const [s, v] of [["5.97e24", 5.97e24], ["5.97 x 10^24", 5.97e24], ["5.97*10^24", 5.97e24], ["5.97 \u00d7 10^24", 5.97e24], ["6,371,000", 6371000], ["10^3", 1000]]) assert.equal(Mo.parseNumber(s), v, s);
  assert.ok(Number.isNaN(Mo.parseNumber("abc")));
});

test("Try it wiring: Physics M7 L2, Astronomy D08 25, D17 19, D20 14, Study Library", async () => {
  const map = JSON.parse(read("physics101/tryit/map.json"));
  assert.ok(map["m07-l02"].some((r) => r.id === "planet-forge"));
  assert.match(read("physics101/tryit.js"), /"planet-forge": \["Planet Forge", "study-planet-forge\.html\?lens=physics"/);
  const { EXTRAS, MODULES, tryItKeys } = await import("../public/astro-course/ac-extras.js");
  assert.equal(MODULES["planet-forge"].file, "study-planet-forge.html");
  assert.ok(tryItKeys(EXTRAS.d08.tryIt[25]).includes("planet-forge"));
  assert.ok(tryItKeys(EXTRAS.d17.tryIt[19]).includes("planet-forge"));
  assert.ok(tryItKeys(EXTRAS.d17.tryIt[19]).includes("black-hole"), "black hole card stays");
  assert.ok(tryItKeys(EXTRAS.d20.tryIt[14]).includes("planet-forge"));
  assert.ok(existsSync(join(PUB, "astro-course/thumbs/planet-forge.webp")));
  assert.ok(existsSync(join(PUB, "physics101/tryit/thumbs/study-planet-forge.webp")));
  assert.match(read("study-planet-forge.html"), /astro-course\/story-return\.js/);
  assert.match(read("study.html"), /id: "planet-forge",[\s\S]{0,400}file: "study-planet-forge\.html"/);
  assert.equal(C.STORY_LENS.d17, "astro-d17");
});

test("no em dashes in Planet Forge files", () => {
  const files = ["study-planet-forge.html", ...readdirSync(PF).filter((f) => /\.(js|css)$/.test(f)).map((f) => "planet-forge/" + f)];
  for (const f of files) assert.doesNotMatch(read(f), /\u2014/, f);
  assert.doesNotMatch(readFileSync(fileURLToPath(import.meta.url), "utf8"), new RegExp("\\u" + "2014"));
});


// ---------- Row 6 split (Tesla's doc, section 4): 6a Unstable (would collapse) and 6b Too compressed (would expand) ----------
const MJ = CONST.M_JUP, RJ = CONST.R_JUP;
const cls = (M, R) => P.classify({ M, R });
test("6a Unstable (would collapse): every branch of the doc, with its own reason", () => {
  const ms = (x) => x * MS;
  const rms = (x) => P.msRadius(x) * CONST.R_SUN;
  const rwd = (x) => P.wdRadius(x) * CONST.R_SUN;
  const cases = [
    ["over-mass", cls(ms(3), 1e5), cls(ms(10), 1e7)],
    ["squeezed-ns", cls(ms(1.2), 5e3), cls(ms(2.5), 8.5e3)],
    ["over-chandrasekhar", cls(ms(1.6), 5e4), cls(ms(2.4), 0.4 * rms(2.4))],
    ["star-squeezed", cls(ms(0.5), 3 * rwd(0.5)), cls(ms(1), 0.4 * rms(1))]
  ];
  for (const [key, ...worlds] of cases) for (const w of worlds) {
    assert.equal(w.id, "unstable", key);
    assert.equal(w.reasonKey, key);
    assert.equal(w.label, "Unstable (would collapse)");
    assert.ok(w.reason.length > 30);
  }
  assert.match(cls(ms(3), 1e5).reason, /collapse into a black hole/);
  assert.match(cls(ms(1.6), 5e4).reason, /collapse into a neutron star/);
  assert.match(cls(ms(1), 0.4 * rms(1)).reason, /pull it inward/);
  assert.ok(!cls(ms(3), 1e5).extreme);
});
test("6b Too compressed (would expand): every branch of the doc, with its own reason", () => {
  const rwd = (x) => P.wdRadius(x) * CONST.R_SUN;
  const cases = [
    ["star-core", cls(0.5 * MS, 0.3 * rwd(0.5)), cls(0.2 * MS, 0.1 * rwd(0.2))],
    ["giant-too-small", cls(50 * ME, 0.5 * RJ), cls(0.03 * MS, 0.4 * RJ), cls(20 * MJ, 0.3 * RJ)],
    ["denser-than-iron", cls(2 * ME, 0.4 * RE), cls(1e20, 1e3), cls(10 * ME, 0.6 * RE)]
  ];
  for (const [key, ...worlds] of cases) for (const w of worlds) {
    assert.equal(w.id, "too-compressed", key);
    assert.equal(w.reasonKey, key);
    assert.equal(w.label, "Too compressed (would expand)");
    assert.match(w.reason, /push|pressure/i);
  }
  assert.match(cls(2 * ME, 0.4 * RE).reason, /denser than pure iron/i);
});
test("6a and 6b never overlap, never replace stars or remnants, and the old 'Too dense' class is gone", () => {
  assert.equal(C.CLASSES.find((k) => k.id === "too-dense"), undefined);
  assert.equal(C.CLASSES.filter((k) => k.id === "unstable" || k.id === "too-compressed").length, 2);
  for (const [M, R] of [[MS, 6.957e8], [1.018 * MS, 0.0084 * 6.957e8], [1.4 * MS, 12e3], [10 * MS, 1.5e4]]) {
    assert.ok(!["unstable", "too-compressed"].includes(cls(M, R).id));
  }
  for (const k of ["unstable", "too-compressed"]) assert.ok(C.VISUALS[k].ramp.length === 5);
  // sweep: whatever lands in 6a/6b has a reason from its own list
  for (let lm = 18; lm <= 34; lm += 0.5) for (let lr = 2; lr <= 11; lr += 0.25) {
    const c = cls(10 ** lm, 10 ** lr);
    if (c.id === "unstable" || c.id === "too-compressed") assert.ok(Object.keys(C.CLASSES.find((k) => k.id === c.id).reasons).includes(c.reasonKey), `${lm} ${lr}`);
  }
});

// ---------- surface looks: allow-list, auto-switch, isolation (add-on d) ----------
test("surface buttons per category follow Section 13: envelopes lock Gas Banded, non-planets disable all six", () => {
  const style = Mo.createState().style;
  const ok = (M, R, st = style) => Object.entries(E.environment({ M, R }, st).surfaces).filter(([, v]) => v.ok).map(([k]) => k).sort();
  const worldKinds = {
    rocky: cls(ME, RE), "gas-giant": cls(1e27, 7e7), "ice-giant": cls(1e26, 2.5e7), "mini-neptune": cls(8.2 * ME, 2.74 * RE), "icy-world": cls(1.5e23, 2.6e6),
    "iron-rich": cls(2.6 * ME, 1.16 * RE), "loose-ice": cls(3e20, 1e6), "small-body": cls(1e18, 2e5), fluff: cls(1e24, 3e8), star: cls(MS, 6.957e8),
    "brown-dwarf": cls(7e28, 6.3e7), "white-dwarf": cls(1.018 * MS, 5.8e6), "neutron-star": cls(1.4 * MS, 12e3), "black-hole": cls(10 * MS, 1.5e4),
    unstable: cls(3 * MS, 1e5), "too-compressed": cls(2 * ME, 0.4 * RE)
  };
  for (const [kind, c] of Object.entries(worldKinds)) assert.equal(Mo.sceneKind(c), kind, kind);
  for (const [M, R] of [[1e27, 7e7], [1e26, 2.5e7], [8.2 * ME, 2.74 * RE], [7e28, 6.3e7], [1e24, 3e8]]) assert.deepEqual(ok(M, R), ["gaseous"], `${M} ${R}`);
  for (const [M, R] of [[MS, 6.957e8], [1.018 * MS, 5.8e6], [1.4 * MS, 12e3], [10 * MS, 1.5e4], [3 * MS, 1e5], [2 * ME, 0.4 * RE]]) {
    const env = E.environment({ M, R }, style);
    assert.deepEqual(ok(M, R), [], `${M} ${R}`);
    assert.equal(env.kind, "NONPLANET");
    assert.ok(Object.values(env.surfaces).every((v) => v.why === "nonplanet"));
    assert.equal(env.starCtl, false);
  }
  assert.deepEqual(ok(ME, RE), ["mixed", "oceanic", "rocky"]);          // Earth at 1 AU: Rocky, Desert, Oceanic (288 K, no Ice, no Lava)
  assert.deepEqual(ok(ME, RE, { ...style, distance: E.posOf(0.03) }), ["volcanic"]); // 1470 K, molten: Lava only
  assert.deepEqual(ok(ME, RE, { ...style, distance: E.posOf(0.05) }), ["mixed", "rocky"]); // 1139 K: stripped bare rock (day side melts)
  assert.deepEqual(ok(1.5e23, 2.6e6, { ...style, distance: E.posOf(9.5) }), ["icy", "mixed", "rocky"]); // icy world far out
  // never Gas Banded on a SOLID world
  for (const d of [0.01, 0.1, 1, 10, 100]) for (const [M, R] of [[ME, RE], [1.5e23, 2.6e6], [3e20, 1e6], [2.6 * ME, 1.16 * RE]]) assert.ok(!ok(M, R, { ...style, distance: E.posOf(d) }).includes("gaseous"));
});
test("Section 13 request is kept: sliding back into a valid regime brings the student's own choice back", () => {
  let s = Mo.createState();
  assert.equal(s.style.look, "oceanic"); assert.equal(s.style.atm, "Earth-like");
  assert.equal(Mo.envOf(s).surface, "Oceanic");
  s = Mo.setStyle(s, { distance: E.posOf(0.03) });                    // close in: stripped, molten
  let env = Mo.envOf(s);
  assert.equal(env.surface, "Lava"); assert.equal(env.atm, "None"); assert.equal(env.retention, "Stripped");
  assert.equal(s.style.look, "oceanic"); assert.equal(s.style.atm, "Earth-like"); // request untouched
  s = Mo.setStyle(s, { distance: 0.5 });                              // back to 1 AU
  env = Mo.envOf(s);
  assert.equal(env.surface, "Oceanic"); assert.equal(env.atm, "Earth-like");
  // category changes keep the request too
  s = Mo.setPhys(s, { M: 1e27, R: 7e7 });
  assert.equal(Mo.envOf(s).surface, "Gas Banded"); assert.equal(s.style.look, "oceanic");
  s = Mo.setPhys(s, { M: 10 * MS, R: 1.5e4 });
  assert.equal(Mo.envOf(s).surface, "disabled");
  s = Mo.setPhys(s, { M: ME, R: RE });
  assert.equal(Mo.envOf(s).surface, "Oceanic");
  // rings and moons: blocked, not erased
  s = Mo.setStyle(s, { rings: "saturn", moons: 3, distance: E.posOf(0.05) });
  env = Mo.envOf(s);
  assert.equal(env.moonsDraw, 0); assert.equal(env.moonsWhy, "lock"); assert.equal(s.style.moons, 3);
  s = Mo.setStyle(s, { distance: 0.5 });
  assert.equal(Mo.envOf(s).moonsDraw, 3); assert.equal(Mo.envOf(s).ringsDraw, "saturn");
});
test("disabled Surface and Atmosphere buttons are refused by the model, with a reason for each", () => {
  let s = Mo.setStyle(Mo.createState(), { distance: E.posOf(0.03) });   // molten Earth
  s = Mo.setStyle(s, { look: "icy" });
  assert.equal(s.style.look, "oceanic", "Ice refused while molten");
  s = Mo.setStyle(s, { atm: "Thick" });
  assert.equal(s.style.atm, "Earth-like", "Thick refused while stripped");
  const env = Mo.envOf(s);
  assert.equal(env.surfaces.icy.why, "molten");
  assert.equal(C.ENV_TEXT.surface.molten, "The surface is molten.");
  assert.equal(C.ENV_TEXT.atm.disabledTier, "This world cannot hold that much air at this distance.");
  s = Mo.setStyle(Mo.createState(), { look: "rocky" });
  s = Mo.setStyle(s, { look: "volcanic" });
  assert.equal(s.style.look, "rocky", "Lava refused at 288 K");
  assert.equal(Mo.envOf(s).surfaces.volcanic.why, "Lava");
  assert.equal(C.ENV_TEXT.surface.Lava, "Too cool for molten rock.");
  for (const k of ["Oceanic", "Ice", "Gas Banded"]) assert.ok(C.ENV_TEXT.surface[k]);
  const ui = readFileSync(join(PF, "pf-ui.js"), "utf8");
  assert.match(ui, /b\.disabled = !ok/);
  assert.match(ui, /b\.title = ok \? "" : whyOf\(v\)/);
  assert.ok(!/You painted|Keep the look if you like it/.test(ui + readFileSync(join(PF, "pf-model.js"), "utf8")), "no mismatch popups");
});
test("Section 13 golden replay: pf-env.js gives the same answers as section13.py (23 benchmarks + 1,400 sweep states)", () => {
  const fx = JSON.parse(readFileSync(join(ROOT, "tests/fixtures/planet-forge-section13.json"), "utf8"));
  assert.equal(fx.benchmarks.length, 23);
  const key = { RH_over_R: "rhOverR", t_lock: "tLock", day_night: "dayNight", atm_allowed: "atmAllowed", dayside_lava: "daysideLava" };
  const same = (a, b, path) => {
    if (typeof b === "number") return assert.ok(typeof a === "number" && Math.abs(a - b) <= 1e-5 * Math.max(1, Math.abs(b)) + (Math.abs(b) <= 1 ? 0.0051 : 0), `${path}: ${a} vs ${b}`);
    if (Array.isArray(b)) { assert.ok(Array.isArray(a) && a.length === b.length, `${path}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); return b.forEach((v, i) => same(a[i], v, path + "." + i)); }
    if (b && typeof b === "object") return Object.keys(b).forEach((k) => same(a && a[key[k] || k], b[k], path + "." + k));
    assert.equal(a, b, path);
  };
  let n = 0;
  for (const r of [...fx.benchmarks, ...fx.sweep]) {
    const k = r.in;
    const o = E.evaluate(k.M, k.R, { star: k.star || "G", dAU: k.d_au, atm: k.atm, surf: k.surf, rings: !!k.rings, moons: k.moons || 0, Lstar: k.Lstar, Mstar: k.Mstar, teff: k.teff });
    for (const [kk, v] of Object.entries(r.out)) same(o[key[kk] || kk], v, `${r.name} ${kk}`);
    n++;
  }
  assert.equal(n, 1423);
});

// The 23 named checks of expect13.py, ported one for one.
const BENCH = {
  Earth: [ME, RE, { star: "G", dAU: 1.0, atm: "Earth-like", surf: "Oceanic", rings: false, moons: 1 }],
  Venus: [4.8673e24, 6.0518e6, { dAU: 0.7233, atm: "Thick", surf: "Desert", moons: 1 }],
  Mars: [6.4169e23, 3.3895e6, { dAU: 1.5237, atm: "Thin", surf: "Desert", moons: 2 }],
  Mercury: [3.301e23, 2.4397e6, { dAU: 0.3871, atm: "None", surf: "Rocky", moons: 1 }],
  Moon: [7.346e22, 1.7374e6, { dAU: 1.0, atm: "None", surf: "Rocky" }],
  Titan: [1.3452e23, 2.5747e6, { dAU: 9.537, atm: "Thick", surf: "Ice" }],
  Pluto: [1.303e22, 1.1883e6, { dAU: 39.48, atm: "Thin", surf: "Ice", moons: 1 }],
  Saturn: [5.6834e26, 5.8232e7, { dAU: 9.537, atm: "Thick", surf: "Gas Banded", rings: true, moons: 3 }],
  Jupiter: [1.89813e27, 6.9911e7, { dAU: 5.204, atm: "Thick", surf: "Gas Banded", rings: true, moons: 4 }],
  HotJupiter: [1.89813e27, 1.4 * 7.1492e7, { dAU: 0.03, atm: "Thick", surf: "Gas Banded", rings: true, moons: 1 }],
  Comet1: [1.0e13, 1.7e3, { dAU: 1.0, atm: "None", surf: "Ice" }],
  Comet5: [1.0e13, 1.7e3, { dAU: 5.0, atm: "None", surf: "Ice" }],
  Comet03: [1.0e13, 1.7e3, { dAU: 0.3, atm: "None", surf: "Ice" }],
  Trappist: [0.692 * ME, 0.920 * RE, { star: "M", Lstar: 5.53e-4, Mstar: 0.0898, dAU: 0.02928, atm: "Earth-like", surf: "Oceanic", moons: 1 }],
  TrappistPicker: [0.692 * ME, 0.920 * RE, { star: "M", dAU: 0.157, atm: "Earth-like", surf: "Oceanic", moons: 1 }],
  Proxima: [1.07 * ME, 1.07 * RE, { star: "M", Lstar: 0.00155, Mstar: 0.1221, dAU: 0.0485, atm: "Earth-like", surf: "Oceanic", moons: 1 }],
  Earth005: [ME, RE, { star: "G", dAU: 0.05, atm: "Earth-like", surf: "Oceanic", moons: 1 }],
  Earth15: [ME, RE, { star: "G", dAU: 1.5, atm: "Earth-like", surf: "Oceanic" }],
  Earth19: [ME, RE, { star: "G", dAU: 1.9, atm: "Earth-like", surf: "Oceanic" }],
  Earth09: [ME, RE, { star: "G", dAU: 0.9, atm: "Earth-like", surf: "Oceanic" }],
  Ceres: [9.38e20, 4.697e5, { dAU: 2.77, atm: "Thick", surf: "Oceanic" }],
  BlackHole: [ME, 0.0087, { star: "G", dAU: 1.0, atm: "Thick", surf: "Rocky", rings: true, moons: 2 }]
};
const B13 = Object.fromEntries(Object.entries(BENCH).map(([k, [M, R, q]]) => [k, E.evaluate(M, R, { star: "G", ...q })]));
const near13 = (a, b, tol) => Math.abs(a - b) < tol;
const EXPECT13 = [
  ["Earth", (r = B13.Earth) => near13(r.Teq, 254.6, 0.1) && near13(r.Tsurf, 288, 1) && r.retention === "Retained" && r.surface === "Oceanic"],
  ["Venus", (r = B13.Venus) => near13(r.Tsurf, 737, 10) && r.retention === "Retained" && r.surface === "Desert" && r.gh === "runaway"],
  ["Mars", (r = B13.Mars) => near13(r.Tsurf, 210, 6) && r.retention === "Actively stripping" && r.atm === "Thin" && r.tail > 0],
  ["Mercury", (r = B13.Mercury) => r.retention === "Stripped" && r.atm === "None" && r.locked && r.moons.startsWith("disabled") && r.Teq > 400 && r.Teq < 420],
  ["Moon", (r = B13.Moon) => r.retention === "Stripped" && r.atm === "None" && r.surface === "Rocky"],
  ["Titan", (r = B13.Titan) => near13(r.Tsurf, 94, 3) && r.retention === "Retained" && r.atm === "Thick"],
  ["Pluto", (r = B13.Pluto) => near13(r.Tsurf, 44, 4) && r.retention === "Retained" && r.surface === "Ice"],
  ["Saturn", (r = B13.Saturn) => near13(r.Teq, 81, 3) && r.rings === "icy" && r.hot === "no"],
  ["Jupiter", (r = B13.Jupiter) => near13(r.Teq, 110, 3) && r.rings === "icy"],
  ["Hot Jupiter", (r = B13.HotJupiter) => near13(r.Teq, 1450, 60) && r.hot === "hot Jupiter" && r.tail > 0 && r.moons === "disabled (hill)" && r.locked],
  ["Comet 67P 1 AU", (r = B13.Comet1) => r.coma > 0 && r.surface === "Ice"],
  ["Comet 67P 5 AU", (r = B13.Comet5) => r.coma === null && r.surface === "Ice"],
  ["Comet 67P 0.3 AU", (r = B13.Comet03) => r.coma === null && r.surface === "Rocky"],
  ["TRAPPIST-1e, real star", (r = B13.Trappist) => r.locked && r.moons === "disabled (tidal lock)" && r.cue.contrast > 0 && r.retention === "Retained"],
  ["TRAPPIST-1e flux on picker M star", (r = B13.TrappistPicker) => r.locked && r.moons === "disabled (tidal lock)" && r.cue.contrast > 0 && r.retention === "Retained"],
  ["Proxima b", (r = B13.Proxima) => r.locked && r.moons === "disabled (tidal lock)" && r.cue.contrast > 0 && r.retention === "Retained"],
  ["Earth at 0.05 AU", (r = B13.Earth005) => r.retention === "Stripped" && r.atm === "None" && r.locked && r.cue.daysideLava && r.cue.Tnight < 100],
  ["Earth not locked", () => !B13.Earth.locked && !B13.Venus.locked && !B13.Mars.locked],
  ["Earth 1.5 AU oceanic", () => B13.Earth15.surface === "Oceanic"],
  ["Earth 1.9 AU ice", () => B13.Earth19.surface === "Ice"],
  ["Earth 0.9 AU runaway", () => B13.Earth09.gh === "runaway"],
  ["Ceres overreach", () => B13.Ceres.atm === "None" && B13.Ceres.surface === "Ice"],
  ["Black hole all off", () => B13.BlackHole.atm === "disabled"]
];
test("Section 13 real-world benchmarks: 23 of 23 (expect13.py)", () => {
  assert.equal(EXPECT13.length, 23);
  const failed = EXPECT13.filter(([, fn]) => !fn()).map(([n]) => n);
  assert.deepEqual(failed, [], `failed: ${failed.join(", ")}`);
});
test("Section 13 sweep (sweep13.py port): legal states, idempotent, no flip-flop along distance", () => {
  const worlds = [[ME, RE], [6.4169e23, 3.3895e6], [7.346e22, 1.7374e6], [1.3452e23, 2.5747e6], [1.303e22, 1.1883e6], [1e13, 1.7e3],
    [1.89813e27, 6.9911e7], [5 * ME, 5 ** 0.27 * RE], [9.38e20, 4.697e5], [8.6811e25, 2.5362e7]];
  const N = 240, ds = Array.from({ length: N }, (_, i) => 10 ** (-2 + (4 * i) / (N - 1)));
  const TIERS = C.ENV.tiers, SURFS = ["Ice", "Oceanic", "Rocky", "Desert", "Lava", "Gas Banded"];
  let bad = [], checks = 0;
  for (const star of "OBAFGKM") for (const [M, R] of worlds) {
    const c = cls(M, R);
    for (const atm of TIERS) for (const surf of SURFS) {
      const seen = { retention: [], atm: [], surface: [], rings: [], moons: [] };
      let Tprev = Infinity;
      for (const dAU of ds) {
        const q = { star, dAU, atm, surf, rings: true, moons: 2 };
        const r = E.evaluate(M, R, q, c); checks++;
        if (r.kind === "SOLID") {
          const r2 = E.evaluate(M, R, { ...q, atm: r.atm, surf: r.surface }, c);
          for (const k of Object.keys(seen)) if (r[k] !== r2[k]) bad.push(`not idempotent ${k}`);
          if (!r.allowed.includes(r.surface) || r.surface === "Gas Banded") bad.push("illegal surface");
          if (TIERS.indexOf(r.atm) > TIERS.indexOf(atm)) bad.push("atm raised");
          if (r.retention === "Stripped" && r.atm !== "None") bad.push("stripped with air");
          if (r.retention === "Actively stripping" && (r.atm === "Earth-like" || r.atm === "Thick")) bad.push("stripping but thick");
          if (r.surface === "Oceanic" && !(r.Tsurf >= 273.15 && r.Tsurf <= 373.15 && (r.atm === "Earth-like" || r.atm === "Thick"))) bad.push("ocean outside window");
          if (r.surface === "Lava" && r.Tsurf < 1300) bad.push("cold lava");
          if (r.Tsurf >= 1300 && r.surface !== "Lava") bad.push("hot not lava");
          if (r.surface === "Ice" && r.Tsurf >= (E.smallIcy(c) ? 400 : 273.15)) bad.push("warm ice");
        }
        if ((r.kind === "SOLID" || r.kind === "ENVELOPE") && r.Teq > Tprev + 1e-9) bad.push("Teq rose with distance");
        if (r.Teq != null) Tprev = r.Teq;
        if (r.kind === "ENVELOPE" && r.surface !== "Gas Banded") bad.push("envelope surface");
        if (r.rings === "dusty" && !(r.Teq > 170 && r.Teq <= 1500)) bad.push("dusty range");
        for (const k of Object.keys(seen)) if (!seen[k].length || seen[k].at(-1) !== r[k]) seen[k].push(r[k]);
      }
      for (const [k, runs] of Object.entries(seen)) if (runs.length !== new Set(runs).size) bad.push(`flip-flop ${star} ${M} ${atm} ${surf} ${k}: ${runs.join(" > ")}`);
    }
  }
  assert.equal(checks, 7 * 10 * 4 * 6 * N);
  assert.deepEqual(bad.slice(0, 5), []);
});
test("Section 13 constants, ramps and strings are in pf-config.js, and the doc is synced", () => {
  assert.equal(C.ENV.albedo, 0.30);
  assert.equal(C.ENV.ramp.length, 9); // 8 color stops, the 250..320 K neutral band spans two rows
  close(E.tEq(1, 1), 254.59, 1e-4);
  assert.deepEqual(E.tint(288), ["#FFFFFF", 0]);
  assert.deepEqual(E.tint(40), ["#6FA0FF", 0.45]);
  assert.deepEqual(E.tint(5000), ["#FF3B1A", 0.55]);
  assert.equal(E.vibeOf(249), "frozen"); assert.equal(E.vibeOf(300), "temperate"); assert.equal(E.vibeOf(1299), "hot"); assert.equal(E.vibeOf(1300), "molten");
  assert.equal(E.retention(0.49), "Retained"); assert.equal(E.retention(0.5), "Actively stripping"); assert.equal(E.retention(2), "Stripped");
  close(E.auOf(0.5), 1); close(E.auOf(0), 0.01); close(E.auOf(1), 100);
  assert.match(C.ENV_TEXT.mDwarf, /red dwarfs may lose more than this simple test says/);
  assert.match(C.ENV_TEXT.mDwarf, /today's total starlight/);
  assert.equal(C.ENV_TEXT.lockLabel, "Tidally locked or nearly");
  assert.ok(!/habitable/i.test(JSON.stringify(C.ENV_TEXT).replace(/not whether anything could live/, "")), "never call a world habitable");
  const ui = readFileSync(join(PF, "pf-ui.js"), "utf8");
  assert.match(ui, /T\.mDwarf/); assert.match(ui, /T\.lockLabel/);
  const doc = readFileSync(join(ROOT, "docs/planet-forge-science.md"), "utf8");
  assert.match(doc, /## 13\. Planetary environment and auto-constraints/);
  assert.match(doc, /23 of 23 pass/);
  const env = readFileSync(join(PF, "pf-env.js"), "utf8");
  assert.ok(!/\b\d+\.\d+e\d+|\b(1300|273\.15|0\.43|5030)\b/.test(env.replace(/\/\/.*$/gm, "")), "pf-env.js reads its numbers from ENV");
});
test("styling isolation still holds with Section 13: air, star and distance never touch g, density or the class", () => {
  let s = Mo.createState();
  for (const [M, R] of [[ME, RE], [1e27, 7e7], [1e13, 1.7e3]]) {
    s = Mo.setPhys(s, { M, R });
    const before = JSON.stringify(P.derive(s.phys));
    for (const atm of C.ENV.tiers) for (const d of [0, 0.3, 0.5, 1]) s = Mo.setStyle(s, { atm, distance: d, star: "O" });
    assert.equal(JSON.stringify(P.derive(s.phys)), before);
  }
});
test("Section 13 visuals are wired: thermal tint, lock split, molten day side, tails, coma, dusty rings, hook slots", () => {
  const rd = readFileSync(join(PF, "pf-render.js"), "utf8") + readFileSync(join(PF, "pf-sample.js"), "utf8"); // the shared sampler holds the per-pixel half
  for (const k of ["THERM", "escapeTail", "comaTail", "dustyRings", "daysideLava", "S13.dusty_ring", "S13.lava", "S13.hot_gas_outflow", "S13.atmosphere_escape", "S13.comet_ion_tail", "env.coma", "env.tail"]) assert.ok(rd.includes(k), k);
  assert.match(rd, /THERM && THERM\.locked \? 0/, "a locked world stops spinning relative to its star");
  for (const id of ["category:fluff", "category:small-body", "category:loose-ice", "category:unstable", "category:too-compressed",
    "env:stripping", "env:coma", "env:dusty-rings", "env:tidal-lock", "env:tidal-lock-128", "env:hot-jupiter"]) assert.ok(A.SECTION13_GIFS[id] && A.GIFS[id], id);
  assert.equal(PALETTE.section13_ramps.dusty_ring[3], C.ENV.ringDustTint, "Leo's dusty ring ramp carries the 13.6 tint");
  assert.equal(A.envGifId(Mo.envOf(Mo.setPhys(Mo.setStyle(Mo.createState(), { distance: E.posOf(0.03) }), { M: C.CONST.M_JUP, R: 1.4 * 7.1492e7 }))), "env:hot-jupiter");
  assert.equal(A.envGifId(Mo.envOf(Mo.setPhys(Mo.createState(), { M: 1e13, R: 1.7e3 }))), "env:coma");
  assert.equal(A.envGifId(Mo.envOf(Mo.createState())), "env:dusty-rings"); // Earth at 1 AU (T_eq 255 K) can only keep rock-dust rings
  assert.equal(A.envGifId(Mo.envOf(Mo.setStyle(Mo.createState(), { rings: "none" }))), null);
  // cache strings bumped on every Planet Forge import
  const files = ["study-planet-forge.html", ...readdirSync(PF).filter((f) => f.endsWith(".js")).map((f) => "planet-forge/" + f)];
  for (const f of files) { const t = read(f); assert.ok(!/\?v=20261211[ab]"/.test(t), f); }
  assert.match(read("study-planet-forge.html"), /pf-ui\.js\?v=20261212a/);
});
test("Leo's Section 13 pack: sizes, anchors, badges, ring halves and the layered preview order", () => {
  const man = JSON.parse(readFileSync(join(PF, "art/manifest.json"), "utf8"));
  const paths = new Set(man.assets.map((a) => a.path)), info = new Map(man.assets.map((a) => [a.path, a]));
  const s13 = new Map(man.gifs.items.map((g) => [g.path_1x, g]));
  for (const [id, g] of Object.entries(A.SECTION13_GIFS)) {
    const m = s13.get(g.src);
    assert.ok(m, id);
    assert.deepEqual([m.anchor.cx, m.anchor.cy], g.anchor, id); assert.equal(m.w, g.w, id); assert.equal(m.h, g.h, id);
  }
  for (const k of ["stripping", "coma", "dusty-rings", "tidal-lock", "hot-jupiter"]) {
    const b = A.BADGES["pathway:" + k];
    assert.ok(b && paths.has(b.src), k);
    assert.equal(info.get(b.src).w, 32); assert.equal(info.get(b.src).h, 32);
  }
  for (const f of [A.DUSTY_RING_LAYERS.back, A.DUSTY_RING_LAYERS.front]) { assert.ok(paths.has(f), f); assert.equal(info.get(f).w, 240); assert.equal(info.get(f).h, 144); }
  const st = (s) => A.previewStack(P.classify(s.phys), Mo.effectiveStyle(s.style, Mo.envOf(s)), Mo.envOf(s));
  const names = (k) => k.layers.map((l) => l.gif || l.src.split("/").pop());
  // Earth with Saturn rings at 1 AU: ring back > planet > ring front, planet centered on the ring anchor (120, 72)
  const earth = st(Mo.createState());
  assert.deepEqual(names(earth), ["ring_dusty_rocky_back.png", "planet:" + Mo.createState().style.look, "ring_dusty_rocky_front.png"]);
  assert.deepEqual([earth.layers[1].x, earth.layers[1].y], [80, 32]);
  // comet: coma behind the nucleus, clipped by strength along the tail axis
  const comet = st(Mo.setStyle(Mo.setPhys(Mo.createState(), { M: 1e13, R: 1.7e3 }), { rings: "none" }));
  assert.deepEqual(names(comet), ["env:coma", "planet:icy"]);
  assert.deepEqual([comet.layers[1].x, comet.layers[1].y], [20, 4]);
  assert.match(comet.layers[0].clip, /^polygon\(/);
  // hot Jupiter: planet, then the outflow on top (the overlay leaves the disc empty)
  const hj = st(Mo.setStyle(Mo.setPhys(Mo.createState(), { M: 1.898e27, R: 1e8 }), { rings: "none", distance: E.posOf(0.03) }));
  assert.equal(names(hj).at(-1), "env:hot-jupiter");
  assert.ok(names(hj).indexOf("env:tidal-lock") > names(hj).indexOf("planet:gaseous"));
  // Earth at 0.05 AU: tidally locked, molten day side overlay right over the planet
  const lock = st(Mo.setStyle(Mo.createState(), { rings: "none", distance: E.posOf(0.05) }));
  assert.ok(names(lock).includes("env:tidal-lock"));
  // plain Earth, no rings: just the planet
  assert.equal(st(Mo.setStyle(Mo.createState(), { rings: "none" })).layers.length, 1);
  // reduced motion + crisp pixels on every layer
  const css = read("planet-forge/planet-forge.css");
  assert.match(css, /\.pf-stack \.pf-layer \{[^}]*image-rendering: pixelated/);
});
test("an incompatible look is refused by the model, not only by the disabled button", () => {
  let s = Mo.setPhys(Mo.createState(), { M: 1e27, R: 7e7 });       // gas giant
  const before = s.style.look;
  s = Mo.setStyle(s, { look: "oceanic" });
  assert.equal(s.style.look, before);
  s = Mo.setPhys(s, { M: 1e24, R: 3e8 });                          // fluff wears no look: every look is refused
  s = Mo.setStyle(s, { look: "icy" });
  assert.equal(s.style.look, before);
  s = Mo.setStyle(s, { name: "Still works", moons: 3, rings: "faint", star: "K" });
  assert.equal(s.style.name, "Still works");
});
test("styling and auto-switching never change the physics", () => {
  let s = Mo.createState();
  for (const [M, R] of [[ME, RE], [1e27, 7e7], [1.5e23, 2.6e6], [10 * MS, 1.5e4], [3 * MS, 1e5]]) {
    s = Mo.setPhys(s, { M, R });
    const before = JSON.stringify(P.derive(s.phys));
    for (const look of C.SURFACE_STYLES) s = Mo.setStyle(s, { look, rings: "tilted", moons: 4, star: "M", distance: 0.9, surface: "#FF5D8F" });
    assert.equal(JSON.stringify(P.derive(s.phys)), before);
  }
  const src = readFileSync(join(PF, "pf-physics.js"), "utf8");
  assert.ok(!/style|look|palette/i.test(src.replace(/\/\/.*$/gm, "")), "physics must not read styling");
});
test("the scene resolves to an object for every class and carries no look-mismatch note", () => {
  const style = Mo.createState().style;
  for (const [M, R] of [[ME, RE], [1e27, 7e7], [1e24, 3e8], [3e20, 1e6], [10 * MS, 1.5e4], [3 * MS, 1e5], [2 * ME, 0.4 * RE]]) {
    const sc = Mo.resolveScene(cls(M, R), style);
    assert.ok(sc.object);
    if (!sc.override) assert.equal(sc.note, "");
    const pal = Mo.scenePalette(sc, style);
    assert.equal(pal.ramp.length, 5);
  }
  assert.equal(Mo.resolveScene(cls(3 * MS, 1e5), style).override, true);
  assert.equal(Mo.resolveScene(cls(2 * ME, 0.4 * RE), style).override, true);
});

// ---------- visual craft: pf-fx (pure), grid density, transitions ----------
test("grid: base 320 x 180 at 10 fps, Bayer 8, internal densities 2x and 1.5x then the 1x fallback", () => {
  assert.equal(C.SCENE.bayer, 8);
  assert.equal(C.SCENE.fps, 10);
  assert.deepEqual(C.SCENE.densities, [2, 1.5, 1]);
  for (const P of C.SCENE.densities) assert.ok(Number.isInteger(C.SCENE.w * P) && Number.isInteger(C.SCENE.h * P));
});
test("starfield and nebula are deterministic, layered and stepped; the shooting star is rare", () => {
  const a = FXm.starfield(640, 360, 2), b = FXm.starfield(640, 360, 2);
  assert.deepEqual(a, b);
  assert.deepEqual(a.map((L) => L.id), ["far", "mid", "near"]);
  assert.ok(a[0].speed < a[1].speed && a[1].speed < a[2].speed);
  for (let f = 0; f < 60; f++) { assert.ok(Number.isInteger(FXm.driftOf(a[2].speed, f))); for (const s of a[2].stars.slice(0, 5)) assert.ok([0, 1, 2].includes(FXm.twinkle(s, f))); }
  const n = FXm.nebulaField(640, 360, 7), n2 = FXm.nebulaField(640, 360, 7);
  assert.deepEqual([...n.a.slice(0, 500)], [...n2.a.slice(0, 500)]);
  const active = Array.from({ length: 600 }, (_, f) => FXm.shootingStar(f)).filter(Boolean).length;
  assert.ok(active > 0 && active < 60, `shooting star frames: ${active}`);
});
test("phase transitions play only when entering a star or remnant, and end on their own", () => {
  for (const id of ["star", "white-dwarf", "neutron-star", "black-hole"]) {
    assert.equal(FXm.transitionFor("rocky-planet", id), id);
    assert.equal(FXm.transitionFor(id, id), null);
    assert.equal(FXm.transitionAge(id, 0), 0);
    assert.equal(FXm.transitionAge(id, FXm.FX.transitions[id]), -1);
  }
  for (const id of ["rocky-planet", "gas-giant", "fluff", "unstable", "too-compressed", "brown-dwarf"]) assert.equal(FXm.transitionFor("star", id), null, id);
  assert.equal(FXm.transitionFor(null, "star"), null);   // the first render never plays one
});
test("renderer and page: reduced motion freezes on frame 0, the export is a clean 2x frame, no clipping on the GIF frame", () => {
  const ui = readFileSync(join(PF, "pf-ui.js"), "utf8"), rd = readFileSync(join(PF, "pf-render.js"), "utf8"), css = readFileSync(join(PF, "planet-forge.css"), "utf8");
  assert.match(ui, /animate: !reduced\.matches/);
  assert.match(rd, /const f = view\.animate \? frame : 0;/);
  assert.match(ui, /createRenderer\(cv, art, 2\)\.draw\(\{ \.\.\.view\(derive\(S\.phys\)\), animate: false, clean: true, transition: null \}, 0\)/);
  assert.match(css, /@media \(prefers-reduced-motion: no-preference\)[^}]*pf-blink/s);
  assert.match(css, /\.pf-classanim \{[^}]*max-width: 100%/);
  assert.ok(!/\.pf-classanim \{[^}]*overflow: hidden/.test(css));
  assert.match(rd, /image|putImageData/);
  assert.ok(!/imageSmoothingEnabled = true/.test(rd + ui));
});
