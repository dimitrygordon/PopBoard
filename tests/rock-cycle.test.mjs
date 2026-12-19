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
  assert.match(panel, /pad\.left \+ 490/);
  const { computeFieldCentroids } = await import("../public/rock-cycle/vr/rcv-panel.js");
  const { lookupField, diagramPoint, FIELD } = await import("../public/rock-cycle/rc-pt-diagram.js");
  const states = [
    { composition: "felsic", water: true, tempC: 180, depthKm: 8 },
    { composition: "felsic", water: false, tempC: 180, depthKm: 8 },
    { composition: "mafic", water: true, tempC: 180, depthKm: 8 },
    { composition: "felsic", water: true, tempC: 180, depthKm: 8, rockId: "marble" },
  ];
  const pad = { left: 460, right: 168, top: 110, bottom: 140 };
  for (const partial of states) {
    const cents = computeFieldCentroids(partial, 1200, 1100, pad);
    for (const field of Object.keys(cents)) {
      const c = cents[field];
      assert.ok(c.count > 0, field);
      assert.ok(c.x >= pad.left && c.x <= 1200 - pad.right, field + " x");
      assert.ok(c.y >= pad.top && c.y <= 1100 - pad.bottom + 20, field + " y");
      const invT = 20 + ((c.x - pad.left) / (1200 - pad.left - pad.right)) * (1300 - 20);
      const invZ = ((c.y - pad.top) / (1100 - pad.top - pad.bottom)) * 40;
      const sampled = lookupField({ tempC: invT, depthKm: Math.max(0, Math.min(40, invZ)), composition: partial.composition, water: partial.water });
      if (field !== FIELD.DIAGENESIS) assert.equal(sampled, field, field + " centroid stays in field for " + partial.composition);
    }
  }
  assert.ok(460 + 490 + 140 < 1180);
});

test("science doc lists all four Tesla Mandatory Fixes", () => {
  const doc = readFileSync(join(root, "docs/rock-cycle-science.md"), "utf8");
  assert.match(doc, /Fix 4/);
  assert.match(doc, /Fix 3/);
  assert.match(doc, /Fix 1/);
  assert.match(doc, /Fix 2/);
  assert.match(doc, /27.44 MPa\/km/);
});
