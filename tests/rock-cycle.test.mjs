import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import * as PT from "../public/rock-cycle/rc-pt-diagram.js";
import * as C from "../public/rock-cycle/rc-crystals.js";
import * as R from "../public/rock-cycle/rc-rocks.js";
import * as M from "../public/rock-cycle/rc-model.js";
import { STRINGS } from "../public/rock-cycle/rc-strings.js";


const root = fileURLToPath(new URL("..", import.meta.url));
const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");

const SIM5 = [
  "public/study-rock-cycle.html",
  "public/rock-cycle/rc-model.js",
  "public/rock-cycle/rc-pt-diagram.js",
  "public/rock-cycle/rc-crystals.js",
  "public/rock-cycle/rc-rocks.js",
  "public/rock-cycle/rc-strings.js",
  "public/rock-cycle/rc-desktop.js",
  "public/rock-cycle/rc-scene.js",
  "public/rock-cycle/rock-cycle-theme.css",
  "public/rock-cycle/vr/rcv-vr.js",
  "public/rock-cycle/vr/rcv-scene.js",
  "public/rock-cycle/vr/rcv-panel.js",
  "public/rock-cycle/vr/rcv-layout.js",
  "public/rock-cycle/vr/rcv-input.js",
  "public/rock-cycle/vr/rcv-core.js",
  "tests/rock-cycle.test.mjs",
  "tests/rock-cycle-vr.test.mjs",
  "docs/rock-cycle-science.md",
];

function within1pct(actual, expected) {
  return Math.abs(actual - expected) / expected <= 0.01;
}

test("Fix 4: depth to pressure gradient and 3-sig-fig benchmarks", () => {
  assert.equal(PT.RHO_KG_M3, 2800);
  assert.equal(PT.G_M_S2, 9.8);
  assert.equal(PT.GRADIENT_MPA_PER_KM, 27.44);
  assert.equal(PT.GRADIENT_GPA_PER_KM, 0.02744);
  const marks = [
    [10, 0.274, 2.74],
    [20, 0.549, 5.49],
    [35, 0.960, 9.60],
    [40, 1.098, 10.98],
  ];
  for (const [z, gpa, kbar] of marks) {
    assert.ok(within1pct(PT.pressureGPa(z), gpa), z + " GPa");
    assert.ok(within1pct(PT.pressureKbar(z), kbar), z + " kbar");
    assert.equal(PT.formatGPa3(PT.pressureGPa(z)), gpa);
    assert.equal(PT.formatKbar3(PT.pressureKbar(z)), kbar);
  }
});

test("Fix 3: curved continental geotherm benchmarks and wet felsic solidus", () => {
  assert.equal(PT.geothermC(0), 15);
  assert.equal(PT.geothermC(10), 240);
  assert.equal(PT.geothermC(20), 415);
  assert.equal(PT.geothermC(35), 583.75);
  assert.equal(PT.geothermC(40), 615);
  assert.equal(PT.geothermStaysBelowWetFelsicSolidus(), true);
  assert.equal(STRINGS.geotherm, PT.GEOTHERM_COPY);
  assert.match(PT.GEOTHERM_COPY, /25 degrees C per kilometer/);
});

test("Fix 1: solidus, liquidus, partial melt, and teaching copy", () => {
  const P = 0;
  assert.equal(PT.solidusC("felsic", true, P), 615 + 185);
  assert.equal(PT.solidusC("felsic", false, P), 950);
  assert.equal(PT.solidusC("intermediate", true, P), 680 + 160);
  assert.equal(PT.solidusC("intermediate", false, P), 1000);
  assert.equal(PT.solidusC("mafic", true, P), 820 + 180);
  assert.equal(PT.solidusC("mafic", false, P), 1100);
  assert.equal(PT.liquidusC("felsic", true, 0.2), PT.solidusC("felsic", true, 0.2) + 150);
  assert.equal(PT.liquidusC("mafic", false, 0.4), PT.solidusC("mafic", false, 0.4) + 120);
  const Ts = PT.solidusC("felsic", true, 0);
  const Tl = PT.liquidusC("felsic", true, 0);
  assert.equal(PT.meltState(Ts, "felsic", true, 0), PT.FIELD.PARTIAL);
  assert.equal(PT.meltState(Tl - 0.01, "felsic", true, 0), PT.FIELD.PARTIAL);
  assert.equal(PT.meltState(Tl, "felsic", true, 0), PT.FIELD.MELT);
  assert.equal(STRINGS.melt, PT.MELT_COPY);
  assert.match(PT.MANTLE_COPY, /partial melting/);
  assert.match(PT.MANTLE_COPY, /solid rock/);
  const desk = read("rock-cycle/rc-desktop.js");
  assert.match(desk, /Melting begins/);
  assert.match(desk, /Dry solidus \(no water\)/);
  assert.match(desk, /Wet solidus \(with water\)/);
});

test("Fix 2: exhaustive non-overlapping P-T partition", () => {
  const seen = new Set();
  for (let t = 20; t <= 1300; t += 10) {
    for (let z = 0; z <= 40; z += 1) {
      for (const composition of ["felsic", "intermediate", "mafic"]) {
        for (const water of [true, false]) {
          const field = PT.lookupField({ tempC: t, depthKm: z, composition, water });
          assert.ok(Object.values(PT.FIELD).includes(field), field);
          seen.add(field);
          const melt = PT.meltState(t, composition, water, z);
          if (melt === PT.FIELD.MELT) assert.equal(field, PT.FIELD.MELT);
          else if (melt === PT.FIELD.PARTIAL) assert.equal(field, PT.FIELD.PARTIAL);
        }
      }
    }
  }
  assert.equal(PT.lookupField({ tempC: 80, depthKm: 0.4, composition: "felsic", water: true }), PT.FIELD.SURFACE);
  assert.equal(PT.lookupField({ tempC: 80, depthKm: 4, composition: "felsic", water: true }), PT.FIELD.DIAGENESIS);
  assert.equal(PT.lookupField({ tempC: 80, depthKm: 20, composition: "felsic", water: true }), PT.FIELD.NOT_TYPICAL);
  assert.equal(PT.lookupField({ tempC: 400, depthKm: 4, composition: "felsic", water: true }), PT.FIELD.CONTACT);
  assert.equal(PT.lookupField({ tempC: 250, depthKm: 16, composition: "felsic", water: true }), PT.FIELD.LOW);
  assert.equal(PT.lookupField({ tempC: 400, depthKm: 16, composition: "felsic", water: true }), PT.FIELD.MEDIUM);
  assert.equal(PT.DIAGRAM_LABEL, "Simplified teaching diagram");
  assert.equal(PT.NOT_TYPICAL_CAPTION, "Too cold for this depth in Earth's crust");
  assert.ok(seen.has(PT.FIELD.HIGH) || seen.has(PT.FIELD.PARTIAL));
});

test("igneous classification table and SiO2 ranges", () => {
  const cases = [
    ["felsic", "deep", false, "Granite"],
    ["felsic", "shallow", false, "Granite Porphyry"],
    ["felsic", "volcanic", false, "Rhyolite"],
    ["felsic", "quench", false, "Obsidian"],
    ["felsic", "volcanic", true, "Pumice"],
    ["intermediate", "deep", false, "Diorite"],
    ["intermediate", "shallow", false, "Diorite Porphyry"],
    ["intermediate", "volcanic", false, "Andesite"],
    ["intermediate", "quench", false, "Obsidian"],
    ["intermediate", "volcanic", true, "Pumice"],
    ["mafic", "deep", false, "Gabbro"],
    ["mafic", "shallow", false, "Gabbro Porphyry"],
    ["mafic", "volcanic", false, "Basalt"],
    ["mafic", "quench", false, "Basaltic Glass"],
    ["mafic", "volcanic", true, "Scoria"],
  ];
  for (const [composition, cooling, gas, name] of cases) {
    assert.equal(R.classifyIgneous({ composition, cooling, gas }).name, name);
  }
  assert.equal(R.SIO2.felsic, "more than about 63% SiO2");
  assert.equal(R.SIO2.intermediate, "about 52 to 63% SiO2");
  assert.equal(R.SIO2.mafic, "about 45 to 52% SiO2");
  assert.match(R.PUMICE_NOTE, /float/);
  assert.match(R.SCORIA_NOTE, /sinks/);
});

test("Advisory 1: unclamped crystal size law, render count clamped", () => {
  assert.equal(C.crystalSizeForCooling("quench"), 0);
  const slow = C.crystalSizeMm(1e9);
  assert.ok(slow > 10, "analytic size is not clamped to the 10 mm teaching ceiling");
  assert.equal(C.renderCrystalCount(slow), 8);
  assert.ok(C.renderCrystalCount(0.01) <= 600);
  assert.equal(C.N_RENDER_MAX, 600);
  for (const mode of ["volcanic", "shallow", "deep"]) {
    const d = C.crystalSizeForCooling(mode);
    assert.equal(C.sizeInRange(mode, d), true, mode + " " + d);
  }
  const reported = C.crystalSizeMm(C.coolingYearsFor("deep"));
  assert.equal(reported, C.crystalSizeForCooling("deep"));
  assert.match(C.PEGMATITE_NOTE, /water-rich late fluids/);
});

test("sedimentary lithification, Indiana card, metamorphic paths", () => {
  assert.equal(R.lithifySediment("sand").id, "sandstone");
  assert.equal(R.lithifySediment("mud").id, "shale");
  assert.equal(R.lithifySediment("lime").id, "limestone");
  assert.equal(R.SEDIMENTS.sand.grain, "0.0625 to 2 mm");
  assert.equal(R.INDIANA_FIELD_CARD, "South-central and southern Indiana are famous for Middle Mississippian Salem and St. Louis limestones and karst caves and sinkholes (such as the Mitchell Plateau). Closer to home in Dubois County and the Patoka River valley, the bedrock is mostly younger Pennsylvanian shale and sandstone (Raccoon Creek Group) overlying Upper Mississippian shale, sandstone, and limestone along the Mississippian-Pennsylvanian unconformity.");
  assert.equal(R.SALEM_AGE, "about 330 to 340 million years old, Middle Mississippian");
  assert.match(R.SALEM_NOTE, /crinoids, bryozoans, and foraminifers/);
  assert.equal(R.metamorphoseRock("shale", PT.FIELD.LOW).id, "slate");
  assert.equal(R.metamorphoseRock("shale", PT.FIELD.MEDIUM).id, "schist");
  assert.equal(R.metamorphoseRock("shale", PT.FIELD.HIGH).id, "gneiss");
  assert.equal(R.metamorphoseRock("shale", PT.FIELD.CONTACT).id, "hornfels");
  assert.equal(R.metamorphoseRock("limestone", PT.FIELD.LOW).id, "marble");
  assert.equal(R.metamorphoseRock("limestone", PT.FIELD.HIGH).id, "marble");
  assert.equal(R.metamorphoseRock("sandstone", PT.FIELD.MEDIUM).id, "quartzite");
  assert.equal(R.metamorphoseRock("granite", PT.FIELD.HIGH).id, "granitic-gneiss");
  const html = read("study-rock-cycle.html");
  assert.match(html, /href="\/study-plate-tectonics"/);
  assert.match(html, /href="\/study-patoka-valley"/);
});

test("History Web shortcuts, marble melt note, and classic circle", () => {
  let s = M.createState({ node: "Igneous", rockId: "granite" });
  s = M.runProcess(s, "weather");
  s = M.runProcess(s, "lithify");
  assert.equal(s.node, "Sedimentary");
  assert.ok(s.edges.some((e) => e.fromNode === "Igneous" && e.toNode === "Sedimentary"));
  s = M.createState({ node: "Metamorphic", rockId: "marble", sedimentId: "lime" });
  s = M.runProcess(s, "weather");
  assert.equal(s.node, "Sediment");
  s = M.runProcess(s, "lithify");
  s = M.setDepth(M.setTemp(s, 420), 16);
  s = M.runProcess(s, "metamorphose");
  assert.equal(s.rockId, "marble");
  s = M.runProcess(s, "metamorphose");
  assert.equal(s.node, "Metamorphic");
  s = M.runProcess(s, "melt");
  assert.equal(s.node, "Magma");
  assert.equal(s.note, R.MARBLE_MELT_NOTE);
  const br = M.breakCircleStatus({
    edges: [
      { fromNode: "Metamorphic", process: "weather", toNode: "Sediment" },
      { fromNode: "Igneous", process: "weather", toNode: "Sediment" },
      { fromNode: "Sediment", process: "lithify", toNode: "Sedimentary" },
      { fromNode: "Igneous", process: "weather-lithify", toNode: "Sedimentary" },
    ],
  });
  assert.equal(br.ok, true);
  assert.ok(br.shortcutCount >= 2);
  assert.equal(M.CLASSIC_CIRCLE.length, 5);
});

test("desktop and VR share one snapshot over a 1000+ state parity grid", () => {
  const grid = M.parityGrid();
  assert.ok(grid.length >= 1000, "grid " + grid.length);
  for (const row of grid) {
    const again = M.labSnapshot(M.createState({
      tempC: row.tempC, depthKm: row.depthKm, composition: row.composition, water: row.water,
      node: "Igneous", rockId: "granite",
    }));
    assert.deepEqual(again, row);
    assert.equal(row.field, PT.lookupField(row));
  }
});

test("page chrome, theme key, and no CDN", () => {
  const html = read("study-rock-cycle.html");
  assert.match(html, /data-study-back/);
  assert.match(html, /Rock Cycle &amp; Crystal Cooling/);
  assert.match(html, /id="vrBtn"/);
  assert.match(html, /popboard.rock-cycle.theme/);
  assert.match(html, /aria-live="polite"/);
  const desk = read("rock-cycle/rc-desktop.js");
  assert.match(desk, /rcv-vr\.js/);
  const shipped = SIM5.filter((f) => f.startsWith("public/"));
  const all = shipped.map((f) => readFileSync(join(root, f), "utf8")).join("\n");
  assert.equal(/cdn\.|unpkg|jsdelivr|googleapis/.test(all), false);
  assert.match(read("rock-cycle/rc-scene.js"), /vendor\/three\/three\.module\.min\.js/);
});

test("Sim 5 files contain no em dash or en dash", () => {
  for (const f of SIM5) {
    const text = readFileSync(join(root, f), "utf8");
    assert.equal(text.includes("\u2014"), false, f + " em dash");
    assert.equal(text.includes("\u2013"), false, f + " en dash");
  }
});

test("Round 2: protolith metamorphism, no teleport, live igneous, migmatite restore", () => {
  assert.equal(R.metamorphoseRock("basalt", PT.FIELD.LOW).id, "greenschist");
  assert.equal(R.metamorphoseRock("basalt", PT.FIELD.HIGH).id, "amphibolite");
  assert.equal(R.metamorphoseRock("gabbro", PT.FIELD.HIGH).id, "amphibolite");
  assert.notEqual(R.metamorphoseRock("basalt", PT.FIELD.HIGH).id, "granitic-gneiss");
  assert.equal(R.metamorphoseRock("diorite", PT.FIELD.LOW).id, "greenschist");
  assert.equal(R.metamorphoseRock("diorite", PT.FIELD.MEDIUM).id, "amphibolite");
  assert.equal(R.metamorphoseRock("diorite", PT.FIELD.HIGH).id, "intermediate-gneiss");
  assert.notEqual(R.metamorphoseRock("diorite", PT.FIELD.HIGH).id, "granitic-gneiss");
  assert.equal(R.metamorphoseRock("granite", PT.FIELD.HIGH).id, "granitic-gneiss");
  assert.equal(R.metamorphoseRock("schist", PT.FIELD.CONTACT).id, "hornfels");
  assert.equal(R.metamorphoseRock("phyllite", PT.FIELD.CONTACT).id, "hornfels");
  assert.equal(R.metamorphoseRock("gneiss", PT.FIELD.CONTACT).id, "hornfels");
  assert.match(R.MAFIC_META_NOTE, /greenschist, then amphibolite/);

  let s = M.createState({ node: "Igneous", rockId: "granite", tempC: 180, depthKm: 8 });
  const marker = { tempC: s.tempC, depthKm: s.depthKm, rockId: s.rockId };
  s = M.runProcess(s, "metamorphose");
  assert.equal(s.rockId, marker.rockId);
  assert.equal(s.tempC, marker.tempC);
  assert.equal(s.depthKm, marker.depthKm);
  assert.equal(s.note, M.META_NEED_NOTE);

  s = M.setCooling(M.createState({ node: "Igneous", rockId: "granite", composition: "felsic", cooling: "deep" }), "quench");
  assert.equal(s.rockId, "obsidian");
  s = M.setCooling(M.createState({ node: "Igneous", rockId: "rhyolite", composition: "felsic", cooling: "volcanic" }), "volcanic");
  s = M.setGas(s, true);
  assert.equal(s.rockId, "pumice");

  s = M.createState({ node: "Igneous", rockId: "granite", tempC: 400, depthKm: 16, composition: "felsic", water: true });
  s = M.setTemp(s, 700);
  assert.equal(s.rockId, "migmatite");
  assert.equal(s.prevRockId, "granite");
  s = M.setTemp(s, 400);
  assert.equal(s.rockId, "granite");
  assert.equal(s.note, "");
});

test("Round 2: microscope quench grains, lithify porosity, guided lab has no auto-solve", () => {
  assert.equal(C.microscopeGrainCount("quench", 0), 0);
  assert.equal(R.SEDIMENTS.sand.porosityFrom, 0.40);
  assert.equal(R.SEDIMENTS.sand.porosityTo, 0.25);
  assert.equal(R.SEDIMENTS.mud.porosityFrom, 0.70);
  assert.equal(R.SEDIMENTS.mud.porosityTo, 0.18);
  assert.equal(R.SEDIMENTS.lime.porosityFrom, 0.50);
  assert.equal(R.SEDIMENTS.lime.porosityTo, 0.15);
  const desk = read("rock-cycle/rc-desktop.js");
  assert.equal(/Make granite|Quench obsidian|Make gabbro|Make limestone, then marble|Load challenge rocks/.test(desk), false);
  assert.match(desk, /STRINGS.predictPrompt/);
  assert.match(desk, /STRINGS.raceAskSize/);
  assert.match(desk, /STRINGS.marbleAsk/);
  assert.match(desk, /STRINGS.exitFast/);
  assert.equal(STRINGS.predictPrompt, "Which cooled more slowly? Why?");
  assert.match(read("rock-cycle/rc-scene.js"), /microscopeGrainCount/);
  assert.match(read("rock-cycle/rock-cycle-theme.css"), /align-content: flex-start/);
  assert.match(STRINGS.coolingSplit, /crystal size and texture/);
  assert.match(STRINGS.pressureNote, /average crust density/);
});

test("Round 3 science: B1-B5 marble, restore, uplift, shelf years, vesicular", () => {
  let s = M.createState({ node: "Metamorphic", rockId: "marble", tempC: 400, depthKm: 16, composition: "felsic", water: true });
  s = M.setTemp(s, 700);
  assert.equal(s.rockId, "marble");
  assert.notEqual(s.rockId, "migmatite");
  assert.match(s.note, /calcite|marble|melt/i);
  s = M.setTemp(s, 400);
  assert.equal(s.rockId, "marble");
  assert.equal(s.note, "");

  s = M.createState({ node: "Sedimentary", rockId: "limestone", tempC: 400, depthKm: 16, composition: "felsic", water: true });
  s = M.setTemp(s, 700);
  assert.equal(s.rockId, "limestone");
  s = M.setTemp(s, 400);
  assert.equal(s.note, "");

  s = M.createState({ node: "Metamorphic", rockId: "quartzite", tempC: 400, depthKm: 16, composition: "felsic", water: true });
  s = M.setTemp(s, 700);
  assert.equal(s.rockId, "quartzite");
  assert.match(s.note, /quartz/i);
  s = M.setTemp(s, 400);
  assert.equal(s.note, "");

  s = M.createState({ node: "Igneous", rockId: "rhyolite", tempC: 400, depthKm: 16, composition: "felsic", water: true, cooling: "volcanic" });
  s = M.setTemp(s, 700);
  assert.equal(s.rockId, "migmatite");
  assert.equal(s.prevRockId, "rhyolite");
  assert.equal(s.prevNode, "Igneous");
  s = M.setTemp(s, 400);
  assert.equal(s.rockId, "rhyolite");
  assert.equal(s.node, "Igneous");
  assert.equal(M.describeState(s).howFormed, "Magma cooled and crystallized.");

  s = M.createState({ node: "Igneous", rockId: "basalt", tempC: 400, depthKm: 16, composition: "mafic", water: true, cooling: "volcanic" });
  s = M.setTemp(s, 900);
  assert.equal(s.rockId, "migmatite");
  assert.equal(s.prevRockId, "basalt");
  assert.equal(s.prevNode, "Igneous");
  s = M.setTemp(s, 400);
  assert.equal(s.rockId, "basalt");
  assert.equal(s.node, "Igneous");
  assert.equal(M.describeState(s).howFormed, "Magma cooled and crystallized.");

  s = M.createState({ node: "Igneous", rockId: "granite", tempC: 400, depthKm: 16, composition: "felsic", water: true });
  s = M.setTemp(s, 700);
  assert.equal(s.rockId, "migmatite");
  s = M.runProcess(s, "uplift");
  assert.equal(s.rockId, "granite");
  assert.equal(s.node, "Igneous");
  assert.equal(/migmatite|Partial melt/i.test(s.note), false);

  s = M.createState({ node: "Igneous", rockId: "granite", cooling: "deep", coolingYears: C.coolingYearsFor("deep") });
  const size = M.describeState(s).crystalSizeMm;
  s = M.saveToShelf(s, 0);
  assert.equal(s.shelf[0].coolingYears, C.coolingYearsFor("deep"));
  s = M.setCooling(s, "quench");
  s = M.recallShelf(s, 0);
  assert.equal(s.cooling, "deep");
  assert.equal(s.coolingYears, C.coolingYearsFor("deep"));
  assert.equal(M.describeState(s).crystalSizeMm, size);
  assert.ok(M.describeState(s).crystalSizeMm > 0);

  assert.equal(R.ROCKS.pumice.texture, "vesicular");
  assert.equal(R.ROCKS.scoria.texture, "vesicular");
  s = M.createState({ node: "Igneous", rockId: "pumice", cooling: "volcanic", gas: true });
  assert.equal(M.describeState(s).textureRock, "vesicular");
});

test("Round 3 pedagogy: lab gating, exit canvases, disabled reasons", () => {
  let lab = M.createLabProgress();
  let s = M.createState();
  assert.equal(M.labStepReady(lab, s), false);
  lab.predict = "granite";
  lab.why = "slow";
  assert.equal(M.labStepReady(lab, s), true);
  lab.labStep = 1;
  assert.equal(M.labStepReady(lab, s), false);
  lab.seen = { granite: true, obsidian: true, gabbro: true, limestone: false, marble: false };
  lab.raceAnswers = { size: "cooling", color: "composition" };
  assert.equal(M.labStepReady(lab, s), true);
  const desk = read("rock-cycle/rc-desktop.js");
  assert.match(desk, /thumbObs/);
  assert.match(desk, /drawMiniWeb/);
  assert.match(desk, /aria-disabled/);
  assert.match(desk, /option value=\\"yes\\">Yes/);
  assert.equal(desk.includes("No, it recrystallized"), false);
  assert.match(read("study-rock-cycle.html"), /rc-labdock/);
  assert.equal(read("study-rock-cycle.html").includes("rc-modal\" id=\"labModal\""), false);
});

test("Round 4: lab dock CSS, labeled exit canvases, VR centroids, Geotherm legend", async () => {
  const css = read("rock-cycle/rock-cycle-theme.css");
  assert.match(css, /\.rc-labdock \{[\s\S]*max-height: none/);
  assert.match(css, /\.rc-labdock \{[\s\S]*overflow: visible/);
  assert.equal(/\.rc-labdock \{[^}]*max-height: 92px/.test(css), false);
  const desk = read("rock-cycle/rc-desktop.js");
  assert.match(desk, /Obsidian/);
  assert.match(desk, /Mini Web/);
  assert.match(desk, /FIELD_LABELS\[field\]/);
  assert.equal(desk.includes("\"SURF\""), false);
  assert.match(desk, /importVrModule/);
  const html = read("study-rock-cycle.html");
  assert.match(html, /rel="modulepreload"/);
  assert.match(html, /\/shared\/corners\/corners\.css/);
  const panel = readFileSync(join(root, "public/rock-cycle/vr/rcv-panel.js"), "utf8");
  assert.match(panel, /computeFieldCentroids/);
  assert.match(panel, /ctx\.fillText\("Geotherm", pad\.left \+ 700, plotBottom \+ 86\);/);
  const { PT_PAD } = await import("../public/rock-cycle/vr/rcv-panel.js");
  const { BOARD_W, BOARD_H } = await import("../public/rock-cycle/vr/rcv-layout.js");
  const { computeFieldCentroids } = await import("../public/rock-cycle/vr/rcv-panel.js");
  const { lookupField, diagramPoint, FIELD } = await import("../public/rock-cycle/rc-pt-diagram.js");
  const states = [
    { composition: "felsic", water: true, tempC: 180, depthKm: 8 },
    { composition: "felsic", water: false, tempC: 180, depthKm: 8 },
    { composition: "mafic", water: true, tempC: 180, depthKm: 8 },
    { composition: "felsic", water: true, tempC: 180, depthKm: 8, rockId: "marble" },
  ];
  const pad = PT_PAD;
  for (const partial of states) {
    const cents = computeFieldCentroids(partial, BOARD_W, BOARD_H, pad);
    for (const field of Object.keys(cents)) {
      const c = cents[field];
      assert.ok(c.count > 0, field);
      assert.ok(c.x >= pad.left && c.x <= BOARD_W - pad.right, field + " x");
      assert.ok(c.y >= pad.top && c.y <= BOARD_H - pad.bottom + 20, field + " y");
      const invT = 20 + ((c.x - pad.left) / (BOARD_W - pad.left - pad.right)) * (1300 - 20);
      const invZ = ((c.y - pad.top) / (BOARD_H - pad.top - pad.bottom)) * 40;
      const sampled = lookupField({ tempC: invT, depthKm: Math.max(0, Math.min(40, invZ)), composition: partial.composition, water: partial.water });
      if (field !== FIELD.DIAGENESIS) assert.equal(sampled, field, field + " centroid stays in field for " + partial.composition);
    }
  }
  assert.ok(pad.left + 700 + 280 < BOARD_W - pad.right);
});

function fullLabPath() {
  let s = M.createState({
    tempC: 180, depthKm: 8, composition: "felsic", water: true, cooling: "deep",
    node: "Igneous", rockId: "granite", sedimentId: "lime",
  });
  s = M.runProcess(s, "melt");
  s = M.setCooling(s, "deep");
  s = M.runProcess(s, "cool");
  s = M.runProcess(s, "melt");
  s = M.setCooling(s, "quench");
  s = M.runProcess(s, "cool");
  s = M.runProcess(s, "melt");
  s = M.setComposition(s, "mafic");
  s = M.setCooling(s, "deep");
  s = M.runProcess(s, "cool");
  s = M.setSediment(s, "lime");
  s = M.runProcess(s, "weather");
  s = M.runProcess(s, "lithify");
  s = M.setDepth(M.setTemp(s, 420), 16);
  s = M.runProcess(s, "metamorphose");
  s = M.runProcess(s, "weather");
  s = M.runProcess(s, "lithify");
  s = M.runProcess(s, "melt");
  s = M.setComposition(s, "felsic");
  s = M.setCooling(s, "deep");
  s = M.runProcess(s, "cool");
  s = M.runProcess(s, "weather");
  s = M.runProcess(s, "lithify");
  s.classicCircle = true;
  return s;
}

test("Round 6: History Web dedupes edges and keeps labels off nodes", async () => {
  const desk = await import("../public/rock-cycle/rc-desktop.js");
  const s = fullLabPath();
  const unique = desk.uniqueHistoryEdges(s);
  const keys = unique.map((e) => e.fromNode + "|" + e.toNode + "|" + e.process);
  assert.equal(keys.length, new Set(keys).size);
  assert.ok(unique.length < s.edges.length);
  const css = read("rock-cycle/rock-cycle-theme.css");
  assert.match(css, /#webCanvas \{ height: 9[6-8]px/);
  const sizes = [
    [677, 96, "1280x800"],
    [720, 96, "1366x768"],
    [760, 100, "1440x900"],
    [366, 140, "390x844"],
  ];
  for (const [w, h, view] of sizes) {
    const layout = desk.layoutHistoryWeb(s, w, h, (t) => t.length * 8.2);
    const labels = layout.labels.map((item) => item.rect);
    const names = layout.labels.map((item) => item.process);
    assert.equal(names.length, new Set(names).size, view + " process names drawn at most once");
    assert.ok(names.length <= 6, view + " at most 6 process labels");
    for (const name of ["cool", "weather", "lithify", "metamorphose", "melt"]) {
      assert.equal(names.filter((item) => item === name).length, 1, view + " " + name + " once");
    }
    if (layout.edges.some((e) => e.process === "weather-lithify")) {
      assert.equal(names.filter((item) => item === "weather-lithify").length, 1, view + " weather-lithify once");
    }
    for (const box of labels) {
      assert.ok(box.x >= 4 && box.y >= 4 && box.x + box.w <= w - 4 && box.y + box.h <= h - 4, view + " label inside canvas");
    }
    for (const lab of labels) {
      for (const node of layout.nodeBoxes) {
        const overlap = lab.x - 6 < node.x + node.w && lab.x + lab.w + 6 > node.x && lab.y - 6 < node.y + node.h && lab.y + lab.h + 6 > node.y;
        assert.equal(overlap, false, view + " label hits node " + node.name);
      }
    }
    for (let i = 0; i < labels.length; i++) {
      for (let j = i + 1; j < labels.length; j++) {
        const a = labels[i];
        const b = labels[j];
        const overlap = a.x - 6 < b.x + b.w && a.x + a.w + 6 > b.x && a.y - 6 < b.y + b.h && a.y + a.h + 6 > b.y;
        assert.equal(overlap, false, view + " label overlap");
      }
    }
  }
  const deskSrc = read("rock-cycle/rc-desktop.js");
  assert.match(deskSrc, /globalAlpha = 0\.88/);
  assert.match(deskSrc, /labeledProcesses/);
});

test("Round 7: desktop Mini Web labels clear dots and the shortcut", async () => {
  const desk = await import("../public/rock-cycle/rc-desktop.js");
  const nodes = desk.layoutDesktopMiniWeb((t) => t.length * 12);
  const samples = desk.desktopMiniWebShortcutSamples();
  assert.equal(nodes.length, 5);
  for (const node of nodes) {
    assert.ok(node.box.x >= 8 && node.box.y >= 8 && node.box.x + node.box.w <= 432 && node.box.y + node.box.h <= 212, node.name + " margin");
    for (const other of nodes) {
      const hitDot = node.box.x < other.dot.x + other.dot.w && node.box.x + node.box.w > other.dot.x && node.box.y < other.dot.y + other.dot.h && node.box.y + node.box.h > other.dot.y;
      assert.equal(hitDot, false, node.name + " hits " + other.name + " dot");
    }
    const hitLine = samples.some((p) => p.x >= node.box.x && p.x <= node.box.x + node.box.w && p.y >= node.box.y && p.y <= node.box.y + node.box.h);
    assert.equal(hitLine, false, node.name + " hits shortcut");
  }
});

test("Round 6: desktop layout CSS keeps History Web inside short viewports", () => {
  const css = read("rock-cycle/rock-cycle-theme.css");
  assert.match(css, /max-height: 800px/);
  assert.match(css, /max-height: 768px/);
  assert.match(css, /#webCanvas \{ height: 96px/);
  assert.match(css, /white-space: normal/);
  assert.match(css, /max-height: 28px/);
  assert.equal(/#processHint \{[^}]*text-overflow: ellipsis/.test(css.replace(/\n/g, " ")), false);
  const desk = read("rock-cycle/rc-desktop.js");
  assert.match(desk, /uniqueHistoryEdges/);
  assert.match(desk, /layoutHistoryWeb/);
});

test("Round 6: headless desktop layout and repeated xrsim loads", async (t) => {
  const { existsSync } = await import("node:fs");
  const { spawn } = await import("node:child_process");
  const http = await import("node:http");
  const { readFile } = await import("node:fs/promises");
  const { extname } = await import("node:path");
  const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome"].find((p) => existsSync(p));
  if (!chrome || typeof WebSocket === "undefined") {
    t.skip("headless Chrome is not available");
    return;
  }
  const pub = fileURLToPath(new URL("../public/", import.meta.url));
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".jpg": "image/jpeg", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = http.createServer(async (req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, "http://127.0.0.1").pathname);
      if (p.endsWith("/")) p += "index.html";
      let file = join(pub, p);
      if (!existsSync(file) && existsSync(file + ".html")) file += ".html";
      const body = await readFile(file);
      res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("nf");
    }
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const debugPort = 9400 + Math.floor(Math.random() * 200);
  const userDir = join("/tmp", "rc-r6-chrome-" + debugPort);
  const proc = spawn(chrome, ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDir}`, "about:blank"], { stdio: "ignore" });
  const cleanup = () => { try { proc.kill("SIGKILL"); } catch {} server.close(); };
  try {
    let version = null;
    for (let i = 0; i < 40 && !version; i++) {
      try { version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then((r) => r.json()); } catch { await new Promise((r) => setTimeout(r, 150)); }
    }
    assert.ok(version, "chrome debug port");
    const ws = new WebSocket(version.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    let id = 0;
    const pending = new Map();
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const wait = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) wait.rej(new Error(JSON.stringify(msg.error)));
        else wait.res(msg.result);
      }
    };
    const send = (method, params = {}, sessionId) => {
      const n = ++id;
      ws.send(JSON.stringify({ id: n, method, params, sessionId }));
      return new Promise((res, rej) => pending.set(n, { res, rej }));
    };
    const target = await send("Target.createTarget", { url: "about:blank" });
    const attached = await send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
    const sid = attached.sessionId;
    await send("Page.enable", {}, sid);
    await send("Runtime.enable", {}, sid);
    const errors = [];
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.method === "Runtime.exceptionThrown") errors.push(msg.params.exceptionDetails?.text || "exception");
    });
    const evaluate = async (expression) => {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true }, sid);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const open = async (url, w, h) => {
      await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false }, sid);
      await send("Page.navigate", { url }, sid);
      for (let i = 0; i < 30; i++) {
        if (await evaluate("!!document.getElementById('webCanvas') && !!document.querySelector('#labBody strong')")) break;
        await new Promise((r) => setTimeout(r, 120));
      }
      await new Promise((r) => setTimeout(r, 200));
    };
    const layout = () => evaluate(`(() => {
      const web = document.getElementById('webCanvas').getBoundingClientRect();
      const card = document.getElementById('rockCard');
      const how = [...card.querySelectorAll('p')].find((p) => p.textContent.startsWith('How it formed') && getComputedStyle(p).display !== 'none');
      const shelf = document.querySelector('.rc-shelf').getBoundingClientRect();
      const dock = document.getElementById('labModal');
      const hint = document.getElementById('processHint').getBoundingClientRect();
      const sliders = document.querySelector('.rc-sliders').getBoundingClientRect();
      return {
        scroll: document.documentElement.scrollHeight,
        inner: window.innerHeight,
        webBottom: web.bottom,
        dockClip: dock.scrollHeight > dock.clientHeight + 1,
        hintBelow: hint.top >= sliders.bottom - 1,
        howBottom: how ? how.getBoundingClientRect().bottom : 0,
        shelfTop: shelf.top,
        lab: document.querySelector('#labBody strong').textContent,
      };
    })()`);
    for (const [w, h] of [[1280, 800], [1366, 768]]) {
      await open(`http://127.0.0.1:${port}/study-rock-cycle.html`, w, h);
      const step1 = await layout();
      assert.ok(step1.scroll <= step1.inner, w + " step1 scroll");
      assert.ok(step1.webBottom <= step1.inner - 2, w + " step1 web " + step1.webBottom);
      assert.equal(step1.dockClip, false, w + " step1 dock");
      assert.equal(step1.hintBelow, true, w + " hint");
      assert.ok(step1.howBottom <= step1.shelfTop + 1, w + " step1 card");
      assert.match(step1.lab, /Predict/);
      await evaluate(`document.querySelector('[data-predict="granite"]').click()`);
      await evaluate(`(() => { const el = document.querySelector('#whySelect'); el.value = 'slow'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await evaluate(`document.querySelector('#labNext').click()`);
      for (const sel of ['[data-process="melt"]', '[data-comp="felsic"]', '[data-cool="deep"]', '[data-process="cool"]', '[data-process="melt"]', '[data-cool="quench"]', '[data-process="cool"]', '[data-process="melt"]', '[data-comp="mafic"]', '[data-cool="deep"]', '[data-process="cool"]']) {
        await evaluate(`document.querySelector(${JSON.stringify(sel)}).click()`);
      }
      await evaluate(`(() => { const el = document.querySelector('#sizeSelect'); el.value = 'cooling'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await evaluate(`(() => { const el = document.querySelector('#colorSelect'); el.value = 'composition'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await evaluate(`document.querySelector('#labNext').click()`);
      await evaluate(`document.querySelector('[data-process="weather"]').click()`);
      await evaluate(`document.querySelector('[data-sed="lime"]').click()`);
      await evaluate(`document.querySelector('[data-process="lithify"]').click()`);
      await evaluate(`(() => { const t = document.getElementById('tempSlider'); t.value = '420'; t.dispatchEvent(new Event('input', { bubbles: true })); const d = document.getElementById('depthSlider'); d.value = '16'; d.dispatchEvent(new Event('input', { bubbles: true })); })()`);
      await evaluate(`document.querySelector('[data-process="metamorphose"]').click()`);
      await evaluate(`(() => { const el = document.querySelector('#marbleSelect'); el.value = 'no'; el.dispatchEvent(new Event('change', { bubbles: true })); })()`);
      await evaluate(`document.querySelector('#labNext').click()`);
      await evaluate(`document.querySelector('[data-process="weather"]').click()`);
      await evaluate(`document.querySelector('[data-sed="lime"]').click()`);
      await evaluate(`document.querySelector('[data-process="lithify"]').click()`);
      await evaluate(`document.querySelector('[data-process="melt"]').click()`);
      await evaluate(`document.querySelector('[data-comp="felsic"]').click()`);
      await evaluate(`document.querySelector('[data-cool="deep"]').click()`);
      await evaluate(`document.querySelector('[data-process="cool"]').click()`);
      await evaluate(`document.querySelector('[data-process="weather"]').click()`);
      await evaluate(`document.querySelector('[data-process="lithify"]').click()`);
      await evaluate(`document.querySelector('#labNext').click()`);
      await new Promise((r) => setTimeout(r, 200));
      const step5 = await layout();
      assert.match(step5.lab, /Exit Ticket/);
      assert.ok(step5.scroll <= step5.inner, w + " step5 scroll");
      assert.ok(step5.webBottom <= step5.inner - 2, w + " step5 web " + step5.webBottom);
      assert.equal(step5.dockClip, false, w + " step5 dock");
      assert.ok(step5.howBottom <= step5.shelfTop + 1, w + " step5 card");
      if (w === 1366 && h === 768) {
        await evaluate(`document.querySelector('[data-comp="mafic"]').click()`);
        await evaluate(`document.querySelector('[data-process="melt"]').click()`);
        await evaluate(`document.querySelector('[data-cool="deep"]').click()`);
        await evaluate(`document.querySelector('[data-process="cool"]').click()`);
        await evaluate(`(() => { const t = document.getElementById('tempSlider'); t.value = '420'; t.dispatchEvent(new Event('input', { bubbles: true })); const d = document.getElementById('depthSlider'); d.value = '16'; d.dispatchEvent(new Event('input', { bubbles: true })); })()`);
        await evaluate(`document.querySelector('[data-process="metamorphose"]').click()`);
        await new Promise((r) => setTimeout(r, 150));
        const hint = await evaluate(`(() => {
          const hint = document.getElementById('processHint');
          const hr = hint.getBoundingClientRect();
          const depth = document.getElementById('depthSlider').getBoundingClientRect();
          const web = document.getElementById('webCanvas').getBoundingClientRect();
          const cs = getComputedStyle(hint);
          return {
            text: hint.textContent,
            top: hr.top,
            bottom: hr.bottom,
            depthBottom: depth.bottom,
            webTop: web.top,
            scroll: document.documentElement.scrollHeight,
            inner: window.innerHeight,
            scrollWidth: hint.scrollWidth,
            clientWidth: hint.clientWidth,
            scrollHeight: hint.scrollHeight,
            clientHeight: hint.clientHeight,
            whiteSpace: cs.whiteSpace,
            textOverflow: cs.textOverflow,
          };
        })()`);
        assert.ok(hint.text.length > 0, "process hint present");
        assert.match(hint.text, /Basalt and gabbro change into greenschist, then amphibolite/);
        assert.equal(hint.whiteSpace, "normal");
        assert.notEqual(hint.textOverflow, "ellipsis");
        assert.ok(hint.scrollWidth <= hint.clientWidth + 1, "hint truncated horizontally");
        assert.ok(hint.scrollHeight <= hint.clientHeight + 1, "hint truncated vertically");
        assert.ok(hint.top >= hint.depthBottom - 1, "hint overlaps depth slider");
        assert.ok(hint.bottom <= hint.webTop, "hint overlaps history web");
        assert.ok(hint.scroll <= hint.inner, "step5 hint scroll");
      }
    }
    for (let i = 0; i < 5; i++) {
      await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, sid);
      await send("Page.navigate", { url: `http://127.0.0.1:${port}/study-rock-cycle.html?xrsim=1` }, sid);
      await new Promise((r) => setTimeout(r, 1800));
      const info = await evaluate(`({ ready: !!(window.__rockCycleVR && window.__rockCycleVR.ready), canvases: document.querySelectorAll('canvas').length })`);
      assert.equal(info.ready, true, "xrsim load " + (i + 1));
      assert.ok(info.canvases >= 1, "xrsim canvas");
    }
    ws.close();
    assert.equal(errors.length, 0);
  } finally {
    cleanup();
  }
});

test("science doc lists all four Tesla Mandatory Fixes", () => {
  const doc = readFileSync(join(root, "docs/rock-cycle-science.md"), "utf8");
  assert.match(doc, /Fix 4/);
  assert.match(doc, /Fix 3/);
  assert.match(doc, /Fix 1/);
  assert.match(doc, /Fix 2/);
  assert.match(doc, /27.44 MPa\/km/);
});
