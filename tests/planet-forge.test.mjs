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
test("each category lists the looks it can wear; kinds without a surface wear none", () => {
  const worldKinds = {
    rocky: cls(ME, RE), "gas-giant": cls(1e27, 7e7), "ice-giant": cls(1e26, 2.5e7), "mini-neptune": cls(8.2 * ME, 2.74 * RE), "icy-world": cls(1.5e23, 2.6e6),
    "iron-rich": cls(2.6 * ME, 1.16 * RE), "loose-ice": cls(3e20, 1e6), "small-body": cls(1e18, 2e5), fluff: cls(1e24, 3e8), star: cls(MS, 6.957e8),
    "brown-dwarf": cls(7e28, 6.3e7), "white-dwarf": cls(1.018 * MS, 5.8e6), "neutron-star": cls(1.4 * MS, 12e3), "black-hole": cls(10 * MS, 1.5e4),
    unstable: cls(3 * MS, 1e5), "too-compressed": cls(2 * ME, 0.4 * RE)
  };
  for (const [kind, c] of Object.entries(worldKinds)) assert.equal(Mo.sceneKind(c), kind, kind);
  assert.deepEqual(Mo.allowedLooks("gas-giant"), ["gaseous"]);
  assert.deepEqual(Mo.allowedLooks("icy-world"), ["icy"]);
  assert.deepEqual(Mo.allowedLooks("loose-ice"), ["icy"]);
  assert.ok(Mo.allowedLooks("rocky").includes("oceanic") && !Mo.allowedLooks("rocky").includes("gaseous"));
  assert.ok(Mo.allowedLooks("iron-rich").includes("volcanic"));
  assert.ok(Mo.allowedLooks("ice-giant").includes("icy") && Mo.allowedLooks("ice-giant").includes("gaseous"));
  for (const k of ["small-body", "fluff", "star", "brown-dwarf", "white-dwarf", "neutron-star", "black-hole", "unstable", "too-compressed"]) assert.deepEqual(Mo.allowedLooks(k), [], k);
  for (const [kind, list] of Object.entries(C.LOOKS_BY_KIND)) { assert.ok(list.includes(C.DEFAULT_LOOK[kind]), kind); for (const l of list) assert.ok(C.SURFACE_STYLES.includes(l)); }
});
test("changing the category auto-switches an invalid look to the new category's default", () => {
  let s = Mo.createState();
  s = Mo.setStyle(s, { look: "volcanic" });                       // an Earth-sized rocky world, lava look
  s = Mo.setPhys(s, { M: 1e27, R: 7e7 });                          // becomes a gas giant
  assert.equal(s.style.look, "gaseous");
  s = Mo.setPhys(s, { M: 1.5e23, R: 2.6e6 });                      // an icy world
  assert.equal(s.style.look, "icy");
  s = Mo.setPhys(s, { M: ME, R: RE });                             // rocky again: icy is allowed, so it stays
  assert.equal(s.style.look, "icy");
  s = Mo.setStyle(s, { look: "volcanic" });
  s = Mo.setPhys(s, { M: 2.6 * ME, R: 1.16 * RE });                // iron-rich accepts volcanic
  assert.equal(s.style.look, "volcanic");
  s = Mo.setPhys(s, { M: 8.2 * ME, R: 2.74 * RE });                // mini-neptune: volcanic is not allowed
  assert.equal(s.style.look, "oceanic");
  s = Mo.setPhys(s, { M: 10 * MS, R: 1.5e4 });                     // a black hole wears none: the look is left alone
  assert.equal(s.style.look, "oceanic");
  s = Mo.setPhys(s, { M: ME, R: RE });
  assert.equal(s.style.look, "oceanic");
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
