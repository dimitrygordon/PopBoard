// Rock Clock Lab: pure radiometric dating physics.
// Shared by the desktop page, the Quest 3S bench, and Node unit tests.
// No DOM. No Three.js. Ages use SI-style years unless a helper says otherwise.

export const LN2 = Math.LN2;

export const CLOCKS = Object.freeze({
  C14: Object.freeze({
    id: "C14",
    name: "Carbon-14",
    parent: "C-14",
    daughter: "N-14",
    decayLabel: "C-14 -> N-14",
    halfLifeYr: 5730,
    halfLifeLabel: "5,730 yr",
    lambda: LN2 / 5730,
    observable: "P_over_N0",
    observableLabel: "C-14 Remaining (P / N_0)",
    formula: "t = -(t_half / ln 2) * ln(P / N_0)",
    materials: Object.freeze(["organic"]),
    tooYoungYr: 0,
    deadBackground: 0.0020,
    deadBackgroundYr: 51374,
  }),
  K40: Object.freeze({
    id: "K40",
    name: "Potassium-40",
    parent: "K-40",
    daughter: "Ar-40",
    decayLabel: "K-40 -> Ar-40 / Ca-40",
    halfLifeYr: 1.248e9,
    halfLifeLabel: "1.248 Gyr",
    lambda: 5.554064e-10,
    fAr: 0.1072,
    fCa: 0.8928,
    observable: "D_over_P",
    observableLabel: "Ar-40 / K-40 (D / P)",
    formula: "t = (1 / lambda_total) * ln(1 + (Ar-40 / K-40) / f_Ar)",
    materials: Object.freeze(["volcanic_ash", "volcanic_rock", "meteorite"]),
    tooYoungYr: 1e6,
    tooYoungRatio: 5.0e-5,
  }),
  U238: Object.freeze({
    id: "U238",
    name: "Uranium-238",
    parent: "U-238",
    daughter: "Pb-206",
    decayLabel: "U-238 -> Pb-206",
    halfLifeYr: 4.468e9,
    halfLifeLabel: "4.468 Gyr",
    lambda: LN2 / 4.468e9,
    chainSteps: 14,
    alphaSteps: 8,
    betaSteps: 6,
    observable: "D_over_P",
    observableLabel: "Pb-206 / U-238 (D / P)",
    formula: "t = (1 / lambda) * ln(1 + Pb-206 / U-238)",
    materials: Object.freeze(["zircon", "meteorite"]),
    tooYoungYr: 1e7,
    tooYoungRatio: 1.5e-3,
  }),
});

export const C14_BENCHMARK_50K = 0.002362;
export const C14_BENCHMARK_TOL = 1e-5;

export const MINERAL_PAIRING_MESSAGE =
  "Potassium-40 dates potassium-bearing minerals such as sanidine and biotite, and Uranium-238 dates uranium-bearing minerals such as zircon. Neither clock works on wood, bone collagen, or charcoal; use Carbon-14.";

export const DEEP_TIME_LAYERS = Object.freeze([
  Object.freeze({
    id: "upper_ash",
    label: "Upper Ash (K-Pg Boundary Bentonite): 66.0 Ma",
    ageMa: 66.0,
    kind: "ash",
  }),
  Object.freeze({
    id: "trex_sandstone",
    label: "T. rex Sandstone (Hell Creek Formation): ~66.5 Ma",
    ageMa: 66.5,
    kind: "sandstone",
  }),
  Object.freeze({
    id: "lower_ash",
    label: "Lower Volcanic Ash Bed: 66.8 Ma",
    ageMa: 66.8,
    kind: "ash",
  }),
]);

export const TIMELINE_MARKS = Object.freeze([
  Object.freeze({ id: "present", label: "Present", ageYr: 0 }),
  Object.freeze({ id: "10ka", label: "10 ka", ageYr: 1e4 }),
  Object.freeze({ id: "66ma", label: "66 Ma", ageYr: 66e6 }),
  Object.freeze({ id: "4.374ga", label: "4.374 Ga", ageYr: 4.374e9 }),
  Object.freeze({ id: "4.57ga", label: "4.57 Ga", ageYr: 4.57e9 }),
]);

export const SUPERPOSITION_NOTE =
  "The T. rex fossil sits in Hell Creek sandstone. That sandstone cannot be dated with a crystal clock, because its grains were eroded from older rocks. The lower ash bed is 66.8 Ma and the upper K-Pg ash is 66.0 Ma, so superposition brackets the fossil between 66.8 Ma and 66.0 Ma, just before the K-Pg extinction.";

export const AMS_NOTE =
  "Accelerator mass spectrometry counts leftover C-14 atoms against stable C-12. Nitrogen-14 is already abundant in air, tissue, and the instrument, so a lab cannot treat every N-14 atom as a former C-14. The useful observable is the remaining C-14 / C-12 ratio, written here as P / N_0.";

export const JACK_HILLS_NOTE =
  "A Jack Hills detrital zircon is a crystal whose U-Pb clock started when the crystal grew, 4.374 Ga. A T. rex sandstone is a detrital trap: its zircon grains can be far older than the river sand that buried the dinosaur. Crystal age is not the same as deposition age.";

export const TREX_TRAP_NOTE =
  "Hell Creek sandstone holds eroded grains from ~180 Ma to 1.4 Ga. Upper Ash 66.0 Ma and Lower Volcanic Ash Bed 66.8 Ma bracket the sandstone at ~66.5 Ma. Crystal clocks date the grains, not the day the river buried the T. rex.";

export const STATUS = Object.freeze({
  VALID: "VALID",
  VALID_CAVEAT: "VALID (CAVEAT)",
  WRONG_MATERIAL: "WRONG_MATERIAL",
  TOO_YOUNG: "TOO_YOUNG",
  DEAD_BACKGROUND: "DEAD_BACKGROUND",
  DETRITAL_TRAP: "DETRITAL_TRAP",
});

function remainingC14(ageYr) {
  return Math.exp(-CLOCKS.C14.lambda * ageYr);
}

function k40Ratio(ageYr) {
  return CLOCKS.K40.fAr * (Math.exp(CLOCKS.K40.lambda * ageYr) - 1);
}

function u238Ratio(ageYr) {
  return Math.exp(CLOCKS.U238.lambda * ageYr) - 1;
}

export const SPECIMENS = Object.freeze([
  Object.freeze({
    id: "mammoth",
    name: "Indiana Woolly Mammoth Bone",
    shortName: "Mammoth Bone",
    material: "organic",
    materialLabel: "Organic bone collagen",
    ageYr: 11460,
    track: "core",
    blurb: "Indiana mammoth bone collagen. Two C-14 half-lives leave 25.00% of the starting C-14 / C-12 ratio.",
    mystery: true,
  }),
  Object.freeze({
    id: "cedar",
    name: "Ancient Egyptian Cedar",
    shortName: "Egyptian Cedar",
    material: "organic",
    materialLabel: "Organic wood",
    ageYr: 4500,
    track: "bonus",
    blurb: "Cedar wood from an Egyptian context, about 0.785 C-14 half-lives old.",
    mystery: true,
  }),
  Object.freeze({
    id: "kpg_ash",
    name: "K-Pg Volcanic Ash",
    shortName: "K-Pg Ash",
    material: "volcanic_ash",
    materialLabel: "Volcanic ash",
    ageYr: 66.0e6,
    track: "core",
    blurb: "Altered volcanic ash on the extinction boundary. Sanidine and zircon close K-Ar and U-Pb clocks when the ash erupted.",
    mystery: true,
  }),
  Object.freeze({
    id: "trex_sandstone",
    name: "Hell Creek T. rex Sandstone",
    shortName: "T. rex Sandstone",
    material: "sandstone",
    materialLabel: "Detrital sandstone",
    ageYr: 66.5e6,
    track: "trap",
    blurb: "Hell Creek river sandstone that holds T. rex bone. Detrital grains keep older crystal ages from about 180 Ma to 1.4 Ga.",
    mystery: true,
  }),
  Object.freeze({
    id: "jack_hills_zircon",
    name: "Jack Hills Zircon",
    shortName: "Jack Hills",
    material: "zircon",
    materialLabel: "Detrital zircon crystal",
    ageYr: 4.374e9,
    track: "core",
    blurb: "A Hadean zircon from Western Australia. U-238 to Pb-206 dates the crystal at 4.374 Ga.",
    mystery: true,
  }),
  Object.freeze({
    id: "allende_meteorite",
    name: "Allende Meteorite",
    shortName: "Allende",
    material: "meteorite",
    materialLabel: "Carbonaceous chondrite",
    ageYr: 4.567e9,
    track: "bonus",
    blurb: "A primitive meteorite from the birth of the Solar System. Pb-Pb ages on CAIs are the gold standard at 4.567 Ga.",
    mystery: true,
  }),
]);

export const SYNTHETIC_YOUNG_LAVA = Object.freeze({
  id: "synth_young_lava",
  name: "Synthetic Young Lava",
  shortName: "Young Lava",
  material: "volcanic_rock",
  materialLabel: "Volcanic rock",
  ageYr: 8000,
  track: "synthetic",
});

export const SYNTHETIC_YOUNG_ZIRCON = Object.freeze({
  id: "synth_young_zircon",
  name: "Synthetic Young Zircon",
  shortName: "Young Zircon",
  material: "zircon",
  materialLabel: "Zircon",
  ageYr: 1e6,
  track: "synthetic",
});

export function clockById(id) {
  return CLOCKS[id] || null;
}

export function specimenById(id) {
  return SPECIMENS.find((s) => s.id === id) || null;
}

export function remainingFraction(clockId, ageYr) {
  const clock = clockById(clockId);
  if (!clock) return NaN;
  return Math.exp(-clock.lambda * Math.max(0, ageYr));
}

export function daughterParentRatio(clockId, ageYr) {
  const t = Math.max(0, ageYr);
  if (clockId === "C14") {
    const p = remainingC14(t);
    return (1 - p) / Math.max(p, 1e-18);
  }
  if (clockId === "K40") return k40Ratio(t);
  if (clockId === "U238") return u238Ratio(t);
  return NaN;
}

export function ageFromC14Remaining(pOverN0) {
  const p = Number(pOverN0);
  if (!(p > 0) || p > 1) return NaN;
  return -(CLOCKS.C14.halfLifeYr / LN2) * Math.log(p);
}

export function ageFromK40Ratio(arOverK) {
  const r = Number(arOverK);
  if (!(r >= 0)) return NaN;
  return (1 / CLOCKS.K40.lambda) * Math.log(1 + r / CLOCKS.K40.fAr);
}

export function ageFromU238Ratio(pbOverU) {
  const r = Number(pbOverU);
  if (!(r >= 0)) return NaN;
  return (1 / CLOCKS.U238.lambda) * Math.log(1 + r);
}

export function formatAge(ageYr) {
  if (!Number.isFinite(ageYr)) return "n/a";
  const a = Math.abs(ageYr);
  if (a >= 1e9) {
    const ga = ageYr / 1e9;
    const three = ga.toFixed(3);
    return (three.endsWith("0") ? ga.toFixed(2) : three) + " Ga";
  }
  if (a >= 1e6) return (ageYr / 1e6).toFixed(2) + " Ma";
  if (a >= 1e3) return Math.round(ageYr).toLocaleString("en-US") + " yr";
  return Math.round(ageYr) + " yr";
}

export function formatRatio(value) {
  if (!Number.isFinite(value)) return "n/a";
  if (value === 0) return "0";
  if (Math.abs(value) >= 0.01) return value.toFixed(4);
  return value.toExponential(3);
}

export function formatPercent(fraction) {
  if (!Number.isFinite(fraction)) return "n/a";
  return (fraction * 100).toFixed(2) + "%";
}

function isOrganicClockMismatch(specimen, clockId) {
  return specimen.material === "organic" && (clockId === "K40" || clockId === "U238");
}

function materialFits(specimen, clock) {
  return clock.materials.includes(specimen.material);
}

export function measureSpecimen(specimenId, clockId) {
  const specimen = specimenById(specimenId);
  if (!specimen) {
    return {
      ok: false,
      status: "UNKNOWN",
      specimenId,
      clockId,
      explanation: "Unknown specimen or clock.",
    };
  }
  return measureRecord(specimen, clockId);
}

export function measureRecord(specimen, clockId) {
  const clock = clockById(clockId);
  if (!specimen || !clock) {
    return {
      ok: false,
      status: "UNKNOWN",
      specimenId: specimen && specimen.id,
      clockId,
      explanation: "Unknown specimen or clock.",
    };
  }

  const ageYr = specimen.ageYr;
  const remaining = remainingFraction(clockId, ageYr);
  const dp = daughterParentRatio(clockId, ageYr);

  if (isOrganicClockMismatch(specimen, clockId)) {
    return finish(specimen, clock, STATUS.WRONG_MATERIAL, remaining, dp, null, MINERAL_PAIRING_MESSAGE);
  }

  if (specimen.id === "kpg_ash" && clockId === "C14") {
    return finish(specimen, clock, STATUS.DEAD_BACKGROUND, remainingC14(ageYr), daughterParentRatio("C14", ageYr), null,
      "This K-Pg ash is inorganic volcanic ash, so it never held a living C-14 / C-12 clock. 66,000,000 yr / 5,730 yr = 11,518 half-lives, far past the 0.20% AMS background. Use K-40 or U-238 on the ash crystals.");
  }

  if (clockId === "C14") {
    if (specimen.material !== "organic") {
      if (remainingC14(ageYr) < CLOCKS.C14.deadBackground) {
        return finish(specimen, clock, STATUS.DEAD_BACKGROUND, remainingC14(ageYr), daughterParentRatio("C14", ageYr), null,
          specimen.name + " is older than the C-14 window. Remaining C-14 / C-12 would sit below 0.20% (about 51,374 yr), which AMS reports as background.");
      }
      return finish(specimen, clock, STATUS.WRONG_MATERIAL, remainingC14(ageYr), daughterParentRatio("C14", ageYr), null,
        "C-14 dates organic carbon that once exchanged with the atmosphere. " + specimen.name + " is " + specimen.materialLabel.toLowerCase() + ".");
    }
    const p = remainingC14(ageYr);
    if (p < CLOCKS.C14.deadBackground) {
      return finish(specimen, clock, STATUS.DEAD_BACKGROUND, p, daughterParentRatio("C14", ageYr), null,
        "C-14 Remaining (P / N_0) is below 0.0020 (0.20%). That floor is about 51,374 yr. AMS cannot separate the leftover C-14 from background.");
    }
    const measuredAge = ageFromC14Remaining(p);
    return finish(specimen, clock, STATUS.VALID, p, daughterParentRatio("C14", ageYr), measuredAge,
      "AMS reports C-14 Remaining (P / N_0) = " + p.toFixed(6) + ". Age t = -(t_half / ln 2) * ln(P / N_0) = " + formatAge(measuredAge) + ". " + AMS_NOTE);
  }

  if (specimen.id === "trex_sandstone") {
    return finish(specimen, clock, STATUS.DETRITAL_TRAP, remaining, dp, null, TREX_TRAP_NOTE);
  }

  if (specimen.material === "sandstone") {
    return finish(specimen, clock, STATUS.WRONG_MATERIAL, remaining, dp, null,
      "Sandstone is a pile of older grains. A crystal clock in those grains dates the source rock, not the day the sand was deposited.");
  }

  const ashZircon = specimen.id === "kpg_ash" && clockId === "U238";
  const meteorite = specimen.id === "allende_meteorite" || specimen.id === "allende";
  if (!materialFits(specimen, clock) && !meteorite && !ashZircon) {
    return finish(specimen, clock, STATUS.WRONG_MATERIAL, remaining, dp, null,
      clock.name + " is not the matching clock for " + specimen.materialLabel.toLowerCase() + ".");
  }

  if (clockId === "K40") {
    const ratio = k40Ratio(ageYr);
    if (ratio < CLOCKS.K40.tooYoungRatio || ageYr < CLOCKS.K40.tooYoungYr) {
      return finish(specimen, clock, STATUS.TOO_YOUNG, remaining, ratio, null,
        "K-40 needs about 1 Myr before radiogenic Ar-40 / K-40 rises above 5.0e-5. This specimen is " + formatAge(ageYr) + ".");
    }
    const measuredAge = ageFromK40Ratio(ratio);
    if (meteorite) {
      return finish(specimen, clock, STATUS.VALID_CAVEAT, remaining, ratio, measuredAge,
        "K-40 / Ar-40 on Allende can recover about 4.567 Ga, but shock and impact heating can leak Ar-40 and make the age too young. U-Pb and Pb-Pb on calcium-aluminum inclusions are the gold standard for this meteorite.");
    }
    return finish(specimen, clock, STATUS.VALID, remaining, ratio, measuredAge,
      "K-40 decays with lambda_total = 5.554064e-10 per yr. Only f_Ar = 0.1072 of decays become Ar-40. Age = " + formatAge(measuredAge) + ".");
  }

  if (clockId === "U238") {
    const ratio = u238Ratio(ageYr);
    if (ratio < CLOCKS.U238.tooYoungRatio || ageYr < CLOCKS.U238.tooYoungYr) {
      return finish(specimen, clock, STATUS.TOO_YOUNG, remaining, ratio, null,
        "U-238 needs about 10 Myr before Pb-206 / U-238 rises above 1.5e-3. This specimen is " + formatAge(ageYr) + ".");
    }
    if (!materialFits(specimen, clock) && !ashZircon && !meteorite) {
      return finish(specimen, clock, STATUS.WRONG_MATERIAL, remaining, ratio, null,
        "U-238 to Pb-206 is read in zircon or in meteorite minerals that locked uranium when they crystallized.");
    }
    const measuredAge = ageFromU238Ratio(ratio);
    const extra = meteorite
      ? " Pb-Pb on Allende CAIs is the 4.567 Ga gold standard."
      : specimen.id === "jack_hills_zircon" || specimen.id === "jack_hills"
        ? " " + JACK_HILLS_NOTE
        : " A parallel U-235 to Pb-207 concordia check can confirm the U-238 age.";
    return finish(specimen, clock, STATUS.VALID, remaining, ratio, measuredAge,
      "U-238 reaches Pb-206 through a 14-step chain (8 alpha + 6 beta-minus) in secular equilibrium. Age = " + formatAge(measuredAge) + "." + extra);
  }

  return finish(specimen, clock, STATUS.WRONG_MATERIAL, remaining, dp, null, "No measurement path for this pair.");
}

function finish(specimen, clock, status, remaining, ratio, ageYr, explanation) {
  const parentFrac = clock.id === "C14" ? remaining : remainingFraction(clock.id, specimen.ageYr);
  const totalDecayedFraction = Math.max(0, 1 - parentFrac);
  const ar40Fraction = clock.id === "K40" ? CLOCKS.K40.fAr * totalDecayedFraction : totalDecayedFraction;
  const ca40Fraction = clock.id === "K40" ? (1 - CLOCKS.K40.fAr) * totalDecayedFraction : 0;
  const daughterFrac = clock.id === "K40" ? ar40Fraction : totalDecayedFraction;
  const trap = status !== STATUS.VALID && status !== STATUS.VALID_CAVEAT;
  const observable = clock.id === "C14"
    ? { key: "P_over_N0", label: "C-14 Remaining (P / N_0)", value: remaining }
    : { key: "D_over_P", label: clock.observableLabel, value: ratio };
  const ratioDisplay = trap
    ? (specimen.id === "trex_sandstone" || specimen.material === "sandstone" ? "detrital grains" : "n/a")
    : formatRatio(clock.id === "C14" ? parentFrac : ratio);
  return {
    ok: !trap,
    status,
    specimenId: specimen.id,
    specimenName: specimen.name,
    clockId: clock.id,
    clockName: clock.name,
    remaining: parentFrac,
    daughterFraction: daughterFrac,
    ar40Fraction,
    ca40Fraction,
    decayedFraction: totalDecayedFraction,
    totalDecayedFraction,
    parentPercent: parentFrac * 100,
    daughterPercent: daughterFrac * 100,
    ratio: trap ? null : ratio,
    ratioDisplay,
    observable: trap ? { ...observable, value: null } : observable,
    ageYr: trap ? null : ageYr,
    ageLabel: trap || ageYr == null ? "n/a" : formatAge(ageYr),
    formula: clock.formula,
    decayLabel: clock.decayLabel,
    explanation,
    trap,
  };
}

export function formulaSteps(clockId, measurement, studentGuess) {
  const clock = clockById(clockId);
  if (!clock || !measurement) return [];
  if (measurement.trap) {
    const steps = [
      "No valid age",
      measurement.status,
      measurement.explanation || "This clock and specimen pair cannot produce a valid age.",
    ];
    if (studentGuess) steps.push(compareStudentGuess(measurement, studentGuess));
    return steps;
  }
  const steps = [];
  if (clockId === "C14") {
    const p = measurement.remaining;
    steps.push("P / N_0 = " + p.toFixed(6));
    steps.push("ln(P / N_0) = " + Math.log(Math.max(p, 1e-18)).toFixed(6));
    steps.push("t_half / ln 2 = " + (clock.halfLifeYr / LN2).toFixed(3) + " yr");
    steps.push("t = -(t_half / ln 2) * ln(P / N_0) = " + formatAge(ageFromC14Remaining(p)));
  } else if (clockId === "K40") {
    const r = measurement.ratio;
    steps.push("Ar-40 / K-40 = " + formatRatio(r));
    steps.push("(Ar-40 / K-40) / f_Ar = " + formatRatio(r / clock.fAr));
    steps.push("t = (1 / lambda_total) * ln(1 + (Ar-40 / K-40) / f_Ar) = " + formatAge(ageFromK40Ratio(r)));
  } else {
    const r = measurement.ratio;
    steps.push("Pb-206 / U-238 = " + formatRatio(r));
    steps.push("t = (1 / lambda) * ln(1 + Pb-206 / U-238) = " + formatAge(ageFromU238Ratio(r)));
  }
  if (studentGuess) steps.push(compareStudentGuess(measurement, studentGuess));
  return steps;
}

export function compareStudentGuess(measurement, studentGuess) {
  if (!measurement) return "Run the spectrometer before checking an estimate.";
  if (measurement.trap) {
    return "No valid age applies here (" + measurement.status + "). " + (measurement.explanation || "");
  }
  const raw = String(studentGuess || "").toLowerCase().replace(/,/g, "");
  const num = parseFloat(raw);
  if (!Number.isFinite(num) || !(measurement.ageYr > 0)) {
    return "Enter a numeric age estimate to compare with the measured age.";
  }
  let guessYr = num;
  if (/\bga\b/.test(raw)) guessYr = num * 1e9;
  else if (/\bma\b/.test(raw)) guessYr = num * 1e6;
  else if (/\bka\b/.test(raw)) guessYr = num * 1e3;
  const err = Math.abs(guessYr - measurement.ageYr) / measurement.ageYr;
  if (err <= 0.05) return "Spot-on: your estimate is within 5% of " + measurement.ageLabel + ".";
  if (err <= 0.15) return "Close: your estimate is within 15% of " + measurement.ageLabel + ".";
  const pct = (err * 100).toFixed(1);
  const order = Math.abs(Math.log10(Math.max(guessYr, 1) / measurement.ageYr));
  if (order >= 1) {
    return "Off by about " + order.toFixed(1) + " orders of magnitude. Measured age is " + measurement.ageLabel + ".";
  }
  return "Percent error is " + pct + "%. Measured age is " + measurement.ageLabel + ".";
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createLattice(count, clockId, seed = 1) {
  const n = Math.max(1, count | 0);
  const atoms = new Array(n);
  for (let i = 0; i < n; i++) {
    atoms[i] = { id: i, state: "parent", branch: null, flashUntil: 0 };
  }
  return {
    clockId,
    count: n,
    seed,
    rng: mulberry32(seed),
    atoms,
    elapsedYr: 0,
  };
}

export function resetLattice(lattice, seed) {
  const nextSeed = seed == null ? lattice.seed : seed;
  lattice.rng = mulberry32(nextSeed);
  lattice.seed = nextSeed;
  lattice.elapsedYr = 0;
  for (const atom of lattice.atoms) {
    atom.state = "parent";
    atom.branch = null;
    atom.flashUntil = 0;
  }
  return lattice;
}

export function stepLattice(lattice, dtYr, nowMs = 0) {
  const clock = clockById(lattice.clockId);
  const dt = Math.max(0, dtYr);
  if (!clock || dt === 0) return latticeCounts(lattice);
  const pDecay = 1 - Math.exp(-clock.lambda * dt);
  for (const atom of lattice.atoms) {
    if (atom.state !== "parent") continue;
    if (lattice.rng() < pDecay) {
      atom.state = "daughter";
      atom.flashUntil = nowMs + 250;
      if (clock.id === "K40") {
        atom.branch = lattice.rng() < clock.fAr ? "Ar-40" : "Ca-40";
      } else {
        atom.branch = clock.daughter;
      }
    }
  }
  lattice.elapsedYr += dt;
  return latticeCounts(lattice);
}

export function latticeCounts(lattice) {
  let parent = 0;
  let daughter = 0;
  let ar = 0;
  let ca = 0;
  for (const atom of lattice.atoms) {
    if (atom.state === "parent") parent += 1;
    else {
      daughter += 1;
      if (atom.branch === "Ar-40") ar += 1;
      if (atom.branch === "Ca-40") ca += 1;
    }
  }
  const n = lattice.count;
  return {
    parent,
    daughter,
    ar,
    ca,
    total: n,
    remaining: parent / n,
    expected: remainingFraction(lattice.clockId, lattice.elapsedYr),
    elapsedYr: lattice.elapsedYr,
  };
}

export function decayCurve(clockId, maxHalfLives = 6, samples = 80) {
  const clock = clockById(clockId);
  const pts = [];
  for (let i = 0; i <= samples; i++) {
    const h = (maxHalfLives * i) / samples;
    const t = h * clock.halfLifeYr;
    const p = remainingFraction(clockId, t);
    pts.push({ halfLives: h, t, remaining: p, logRemaining: Math.log(Math.max(p, 1e-12)) });
  }
  return pts;
}

export function aboutNotes() {
  return [
    {
      id: "k40",
      title: "K-40 constants",
      body: "This lab uses NNDC / ENSDF K-40 values: t_half = 1.248 Gyr, lambda_total = 5.554064e-10 per yr, f_Ar = 0.1072, f_Ca = 0.8928. Professional 40Ar/39Ar work also calibrates against standards such as Fish Canyon sanidine (Renne et al. 2011). A trace beta-plus branch exists at about 0.001% and is ignored in the classroom age equation.",
    },
    {
      id: "c14",
      title: "C-14 half-life and calibration",
      body: "The physical Cambridge half-life used here is 5,730 yr. Libby's original 5,568 yr value is still used in some conventional radiocarbon ages. Real calendar ages also need IntCal20 atmospheric calibration, because the C-14 / C-12 ratio of the air has not been constant.",
    },
    {
      id: "ams",
      title: "Why AMS reports remaining C-14",
      body: AMS_NOTE,
    },
    {
      id: "u238",
      title: "U-238 chain and concordia",
      body: "U-238 reaches stable Pb-206 through 14 steps: 8 alpha decays and 6 beta-minus decays. After a short time the chain sits in secular equilibrium, so the classroom model treats the chain as one parent-daughter clock with t_half = 4.468 Gyr. A parallel U-235 to Pb-207 measurement builds a concordia cross-check.",
    },
    {
      id: "superposition",
      title: "K-Pg superposition",
      body: SUPERPOSITION_NOTE,
    },
    {
      id: "detrital",
      title: "Jack Hills zircon and T. rex sandstone",
      body: JACK_HILLS_NOTE + " " + TREX_TRAP_NOTE,
    },
    {
      id: "allende",
      title: "Allende K-Ar caveat",
      body: "Allende is 4.567 Ga. K-40 / Ar-40 can be marked VALID (CAVEAT) because shock and impact heating can drive off Ar-40. U-Pb and Pb-Pb ages on CAIs remain the gold standard.",
    },
  ];
}

export const VR_BENCH = Object.freeze({
  seatedM: 0.88,
  standingM: 1.02,
  seatedMaxY: 1.35,
});

export const XR_BUDGET = Object.freeze({
  drawCalls: 80,
  triangles: 50000,
  latticeCount: 384,
  desktopLatticeCount: 400,
});
