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
const A = await import("../public/planet-forge/pf-assets.js");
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
  const clash = Mo.resolveScene(P.classify({ M: ME, R: RE }), { ...s.style, look: "gaseous" });
  assert.match(clash.note, /^You painted a gaseous surface/);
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
  for (const k of ["Designer", "Planet name", "Mass M", "Radius R", "My hand-calculated g", "Simulator Surface gravity g", "Bulk density", "Object type", "Mode", "Host star", "Distance vibe (for fun)"]) assert.ok(keys.includes(k), k);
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
  assert.equal(man.assets.length, 112);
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
  assert.equal(man.gifs.items.length, 21);
  const byPath = new Map(man.gifs.items.map((g) => [g.path_1x, g]));
  for (const [id, g] of Object.entries(A.GIFS)) {
    const m = byPath.get(g.src);
    assert.ok(m, id);
    assert.equal(m.path_static_fallback, g.still, id);
    assert.equal(m.w, g.w, id); assert.equal(m.h, g.h, id);
    assert.ok(existsSync(join(PF, "art", g.src)) && existsSync(join(PF, "art", g.still)), id);
  }
  assert.equal(Object.keys(A.GIFS).length, 21);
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
