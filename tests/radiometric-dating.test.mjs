import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import {
  CLOCKS,
  SPECIMENS,
  DEEP_TIME_LAYERS,
  SUPERPOSITION_NOTE,
  AMS_NOTE,
  JACK_HILLS_NOTE,
  TREX_TRAP_NOTE,
  MINERAL_PAIRING_MESSAGE,
  C14_BENCHMARK_50K,
  C14_BENCHMARK_TOL,
  STATUS,
  VR_BENCH,
  SYNTHETIC_YOUNG_LAVA,
  SYNTHETIC_YOUNG_ZIRCON,
  remainingFraction,
  ageFromC14Remaining,
  ageFromK40Ratio,
  ageFromU238Ratio,
  daughterParentRatio,
  measureSpecimen,
  measureRecord,
  formulaSteps,
  createLattice,
  stepLattice,
  latticeCounts,
  aboutNotes,
} from "../public/radiometric-dating/rd-physics.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const EM = "\u2014";

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, acc);
    else acc.push(p);
  }
  return acc;
}

function createdFiles() {
  return [
    join(root, "public/study-radiometric-dating.html"),
    ...walk(join(root, "public/radiometric-dating")),
    ...walk(join(root, "tests")).filter((p) => /radiometric-dating.*\.test\.mjs$/.test(p)),
  ];
}

test("M1: Deep Time Wall uses 66.0 / ~66.5 / 66.8 Ma superposition", () => {
  assert.equal(DEEP_TIME_LAYERS[0].label, "Upper Ash (K-Pg Boundary Bentonite): 66.0 Ma");
  assert.equal(DEEP_TIME_LAYERS[1].label, "T. rex Sandstone (Hell Creek Formation): ~66.5 Ma");
  assert.equal(DEEP_TIME_LAYERS[2].label, "Lower Volcanic Ash Bed: 66.8 Ma");
  const html = readFileSync(join(root, "public/study-radiometric-dating.html"), "utf8");
  const ui = readFileSync(join(root, "public/radiometric-dating/rd-ui.js"), "utf8");
  const vr = readFileSync(join(root, "public/radiometric-dating/vr/rd-vr.js"), "utf8");
  const physics = readFileSync(join(root, "public/radiometric-dating/rd-physics.js"), "utf8");
  const blob = html + ui + vr + physics + SUPERPOSITION_NOTE;
  assert.match(blob, /66\.0 Ma/);
  assert.match(blob, /~66\.5 Ma/);
  assert.match(blob, /66\.8 Ma/);
  assert.doesNotMatch(blob, /65\.8/);
  assert.doesNotMatch(blob, /66\.2 Ma/);
  assert.match(SUPERPOSITION_NOTE, /66\.8 Ma and 66\.0 Ma/);
  assert.match(SUPERPOSITION_NOTE, /K-Pg extinction/);
});

test("M2: Mode 2 C-14 observable is remaining P / N_0, not D / P", () => {
  assert.equal(CLOCKS.C14.observableLabel, "C-14 Remaining (P / N_0)");
  assert.equal(CLOCKS.C14.formula, "t = -(t_half / ln 2) * ln(P / N_0)");
  assert.equal(CLOCKS.C14.decayLabel, "C-14 -> N-14");
  const m = measureSpecimen("mammoth", "C14");
  assert.equal(m.observable.label, "C-14 Remaining (P / N_0)");
  assert.equal(m.formula, "t = -(t_half / ln 2) * ln(P / N_0)");
  assert.match(m.explanation, /C-14 \/ C-12/);
  assert.match(AMS_NOTE, /Nitrogen-14/);
  const html = readFileSync(join(root, "public/study-radiometric-dating.html"), "utf8");
  const vr = readFileSync(join(root, "public/radiometric-dating/vr/rd-vr.js"), "utf8");
  assert.match(html, /C-14 Remaining \(P \/ N_0\)/);
  assert.match(vr, /C-14 Remaining \(P \/ N_0\)/);
  const physics = readFileSync(join(root, "public/radiometric-dating/rd-physics.js"), "utf8");
  assert.match(physics, /C-14 -> N-14/);
  assert.match(html, /C-14 -&gt; N-14/);
  const k = measureSpecimen("kpg_ash", "K40");
  assert.equal(k.observable.key, "D_over_P");
});

test("M3: 50,000 yr C-14 remaining fraction is 0.002362", () => {
  const p = remainingFraction("C14", 50000);
  assert.ok(Math.abs(p - 0.002362) <= C14_BENCHMARK_TOL, String(p));
  assert.equal(C14_BENCHMARK_50K, 0.002362);
  assert.notEqual(Number(p.toFixed(6)), 0.002364);
});

test("Q1: NNDC K-40 constants and About notes", () => {
  assert.equal(CLOCKS.K40.halfLifeYr, 1.248e9);
  assert.equal(CLOCKS.K40.lambda, 5.554064e-10);
  assert.equal(CLOCKS.K40.fAr, 0.1072);
  assert.equal(CLOCKS.K40.fCa, 0.8928);
  const notes = aboutNotes().map((n) => n.body).join("\n");
  assert.match(notes, /Fish Canyon sanidine/);
  assert.match(notes, /Renne et al\. 2011/);
  assert.match(notes, /0\.001%/);
});

test("Q2: Cambridge C-14 half-life with Libby and IntCal20 notes", () => {
  assert.equal(CLOCKS.C14.halfLifeYr, 5730);
  const notes = aboutNotes().map((n) => n.body).join("\n");
  assert.match(notes, /5,568 yr/);
  assert.match(notes, /IntCal20/);
});

test("Q3: DEAD_BACKGROUND floor is P / N_0 < 0.0020", () => {
  assert.equal(CLOCKS.C14.deadBackground, 0.0020);
  const t = ageFromC14Remaining(0.0020);
  assert.ok(Math.abs(t - 51374) < 2, String(t));
  const ash = measureSpecimen("kpg_ash", "C14");
  assert.equal(ash.status, STATUS.DEAD_BACKGROUND);
  assert.match(ash.explanation, /inorganic/);
  assert.match(ash.explanation, /66,000,000 yr \/ 5,730 yr = 11,518 half-lives/);
});

test("Q4: U-238 chain is 14 steps to Pb-206 with concordia note", () => {
  assert.equal(CLOCKS.U238.halfLifeYr, 4.468e9);
  assert.equal(CLOCKS.U238.chainSteps, 14);
  assert.equal(CLOCKS.U238.alphaSteps, 8);
  assert.equal(CLOCKS.U238.betaSteps, 6);
  const notes = aboutNotes().map((n) => n.body).join("\n");
  assert.match(notes, /U-235 to Pb-207/);
  assert.match(notes, /concordia/);
});

test("Q5: Allende K-Ar is VALID (CAVEAT) at 4.567 Ga", () => {
  const m = measureSpecimen("allende_meteorite", "K40");
  assert.equal(m.status, STATUS.VALID_CAVEAT);
  assert.match(m.ageLabel, /4\.567 Ga/);
  assert.match(m.explanation, /shock/);
  assert.match(m.explanation, /gold standard/);
  const u = measureSpecimen("allende_meteorite", "U238");
  assert.equal(u.status, STATUS.VALID);
});

test("Q6: TOO_YOUNG floors for K-40 and U-238", () => {
  assert.equal(CLOCKS.K40.tooYoungRatio, 5.0e-5);
  assert.equal(CLOCKS.U238.tooYoungRatio, 1.5e-3);
  const k = measureRecord(SYNTHETIC_YOUNG_LAVA, "K40");
  assert.equal(k.status, STATUS.TOO_YOUNG);
  const u = measureRecord(SYNTHETIC_YOUNG_ZIRCON, "U238");
  assert.equal(u.status, STATUS.TOO_YOUNG);
  assert.ok(daughterParentRatio("K40", 8000) < 5.0e-5);
});

test("Advisory 1: Jack Hills zircon versus T. rex sandstone detrital trap", () => {
  const z = measureSpecimen("jack_hills_zircon", "U238");
  assert.equal(z.status, STATUS.VALID);
  assert.match(z.ageLabel, /4\.374 Ga/);
  const sand = measureSpecimen("trex_sandstone", "U238");
  assert.equal(sand.status, STATUS.DETRITAL_TRAP);
  assert.match(sand.explanation, /~180 Ma to 1\.4 Ga/);
  assert.match(sand.explanation, /Upper Ash 66\.0 Ma/);
  assert.match(sand.explanation, /Lower Volcanic Ash Bed 66\.8 Ma/);
  assert.match(sand.explanation, /~66\.5 Ma/);
  assert.match(JACK_HILLS_NOTE, /Jack Hills/);
  assert.match(TREX_TRAP_NOTE, /T\. rex|sandstone/);
});

test("Advisory 3: status precedence for organics and K-Pg ash", () => {
  assert.equal(measureSpecimen("mammoth", "K40").status, STATUS.WRONG_MATERIAL);
  assert.equal(measureSpecimen("mammoth", "U238").status, STATUS.WRONG_MATERIAL);
  assert.equal(measureSpecimen("mammoth", "K40").explanation, MINERAL_PAIRING_MESSAGE);
  assert.equal(measureSpecimen("cedar", "K40").explanation, MINERAL_PAIRING_MESSAGE);
  assert.equal(measureSpecimen("kpg_ash", "C14").status, STATUS.DEAD_BACKGROUND);
  assert.equal(measureSpecimen("kpg_ash", "K40").status, STATUS.VALID);
});

test("Advisory 4: VR bench heights are 0.88 m seated and 1.02 m standing", () => {
  assert.equal(VR_BENCH.seatedM, 0.88);
  assert.equal(VR_BENCH.standingM, 1.02);
  assert.equal(VR_BENCH.seatedMaxY, 1.35);
  const vr = readFileSync(join(root, "public/radiometric-dating/vr/rd-vr.js"), "utf8");
  assert.match(vr, /VR_BENCH/);
  assert.doesNotMatch(vr, /bench[^\n]*1\.05/);
  assert.doesNotMatch(vr, /1\.20 m/);
  assert.match(vr, /0\.88 m/);
  assert.match(vr, /1\.02 m/);
});

test("mammoth is exactly 2.0 C-14 half-lives with 25.00% remaining", () => {
  const m = measureSpecimen("mammoth", "C14");
  assert.equal(m.status, STATUS.VALID);
  assert.ok(Math.abs(m.remaining - 0.25) < 1e-9);
  assert.match(m.ageLabel, /11,460 yr/);
});

test("C-14 age equation inverts the remaining fraction", () => {
  const p = remainingFraction("C14", 11460);
  const t = ageFromC14Remaining(p);
  assert.ok(Math.abs(t - 11460) < 1e-6);
  const kAge = ageFromK40Ratio(daughterParentRatio("K40", 66e6));
  assert.ok(Math.abs(kAge - 66e6) / 66e6 < 1e-6);
  const uAge = ageFromU238Ratio(daughterParentRatio("U238", 4.374e9));
  assert.ok(Math.abs(uAge - 4.374e9) / 4.374e9 < 1e-6);
});

test("Monte Carlo lattice starts full and decays", () => {
  const lattice = createLattice(400, "C14", 7);
  assert.equal(latticeCounts(lattice).parent, 400);
  stepLattice(lattice, CLOCKS.C14.halfLifeYr);
  const c = latticeCounts(lattice);
  assert.ok(c.parent < 400);
  assert.ok(c.remaining > 0.35 && c.remaining < 0.65);
  assert.equal(c.parent + c.daughter, c.total);
});

test("six mystery specimens are present", () => {
  assert.equal(SPECIMENS.length, 6);
  assert.deepEqual(SPECIMENS.map((s) => s.id), [
    "mammoth", "cedar", "kpg_ash", "trex_sandstone", "jack_hills_zircon", "allende_meteorite",
  ]);
  assert.equal(SPECIMENS.filter((s) => s.track === "core").length, 3);
  assert.equal(SPECIMENS.filter((s) => s.track === "bonus").length, 2);
});

test("K-40 reports radiogenic Ar-40 separately from total decay", () => {
  const m = measureSpecimen("kpg_ash", "K40");
  assert.equal(m.status, STATUS.VALID);
  assert.ok(Math.abs(m.ar40Fraction * 100 - 0.39) < 0.02, String(m.ar40Fraction));
  assert.ok(Math.abs(m.totalDecayedFraction * 100 - 3.60) < 0.05, String(m.totalDecayedFraction));
  assert.ok(m.ar40Fraction < m.totalDecayedFraction);
  const ui = readFileSync(join(root, "public/radiometric-dating/rd-ui.js"), "utf8");
  const html = readFileSync(join(root, "public/study-radiometric-dating.html"), "utf8");
  const vr = readFileSync(join(root, "public/radiometric-dating/vr/rd-vr.js"), "utf8");
  assert.match(ui, /% Ar-40/);
  assert.match(html, /% Decayed \(Ar-40 \+ Ca-40\)/);
  assert.match(vr, /% Ar-40/);
  assert.match(vr, /% Decayed \(Ar-40 \+ Ca-40\)/);
});

test("formulaSteps and trap ratios refuse a fake age", () => {
  const sand = measureSpecimen("trex_sandstone", "U238");
  assert.equal(sand.trap, true);
  assert.equal(sand.ratioDisplay, "detrital grains");
  assert.equal(sand.ageLabel, "n/a");
  const steps = formulaSteps("U238", sand, "66 Ma");
  assert.equal(steps[0], "No valid age");
  assert.equal(steps[1], STATUS.DETRITAL_TRAP);
  assert.doesNotMatch(steps.join(" "), /66\.50 Ma/);
  const wrong = measureSpecimen("mammoth", "K40");
  assert.equal(wrong.ratioDisplay, "n/a");
  assert.equal(formulaSteps("K40", wrong)[0], "No valid age");
  const dead = measureSpecimen("kpg_ash", "C14");
  assert.equal(dead.ratioDisplay, "n/a");
  const young = measureRecord(SYNTHETIC_YOUNG_LAVA, "K40");
  assert.equal(young.ratioDisplay, "n/a");
});

test("student estimate comparison is appended once", () => {
  const m = measureSpecimen("mammoth", "C14");
  const steps = formulaSteps("C14", m, "11.46 ka");
  const hits = steps.filter((s) => /Spot-on|Close:|Your estimate|Enter a numeric|No valid age applies/.test(s));
  assert.equal(hits.length, 1);
  const ui = readFileSync(join(root, "public/radiometric-dating/rd-ui.js"), "utf8");
  assert.doesNotMatch(ui, /steps\.push\(compareStudentGuess/);
  assert.match(ui, /formulaSteps\(state\.specClockId, state\.measurement, guess\)/);
});

test("sandbox x = 6 year label is clamped so 34.38 ka stays on canvas", () => {
  const ui = readFileSync(join(root, "public/radiometric-dating/rd-ui.js"), "utf8");
  assert.match(ui, /pad = \{ l: 36, r: 28, t: 18, b: 40 \}/);
  assert.match(ui, /xTick === 6/);
  assert.match(ui, /Math\.min\(cssW - 4, xOf\(xTick\)\)/);
  assert.match(ui, /ctx\.textAlign = "right"/);
});

test("Jack Hills precision and six spec specimens", () => {
  const z = SPECIMENS.find((s) => s.id === "jack_hills_zircon");
  assert.equal(z.ageYr, 4.374e9);
  assert.equal(SPECIMENS.length, 6);
  assert.doesNotMatch(TREX_TRAP_NOTE, /about ~/);
  assert.match(TREX_TRAP_NOTE, /~180 Ma/);
});

test("created files contain zero em-dash characters", () => {
  for (const file of createdFiles()) {
    const text = readFileSync(file, "utf8");
    assert.equal(text.includes(EM), false, file + " contains an em dash");
  }
});

test("VR module uses vendored Three.js r170, vr-kit, and local-floor", () => {
  const vr = readFileSync(join(root, "public/radiometric-dating/vr/rd-vr.js"), "utf8");
  assert.match(vr, /vendor\/three\/three\.module\.min\.js/);
  assert.match(vr, /shared\/vr-kit\/index\.js/);
  assert.match(vr, /local-floor/);
  assert.match(vr, /InstancedMesh/);
  assert.match(vr, /SNAP_TURN_DEG = 30/);
  assert.match(vr, /56px/);
});
