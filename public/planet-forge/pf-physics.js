// Planet Forge physics: pure functions, no DOM. Every number comes from pf-config.js.
import { CONST, CLASSIFIER, CLASSES, FEEL, DENSITY_HINTS, VALIDITY } from "./pf-config.js?v=20261211c";

const { G, c, M_EARTH, R_EARTH, g_EARTH, M_JUP, M_SUN, R_SUN, R_JUP } = CONST;
const BY_ID = Object.fromEntries(CLASSES.map((k, i) => [k.id, { ...k, order: i + 1 }]));

// r is the distance from the center: R, or R + h when altitude is on (spec 5.2, 8).
export function distance({ R, h = 0, altitudeOn = false }) {
  return altitudeOn ? R + Math.max(0, h) : R;
}
export function gravity(M, r) { return (G * M) / (r * r); }
export function densityKgM3(M, R) { return M / ((4 / 3) * Math.PI * R ** 3); }
export function densityGcc(M, R) { return densityKgM3(M, R) / 1000; }
export function schwarzschild(M) { return (2 * G * M) / (c * c); }
export function dropTime(g, height = FEEL.dropHeight) { return Math.sqrt((2 * height) / g); }
export function jumpHeight(g) { return (FEEL.jumpOnEarth * g_EARTH) / g; }
export function earthMultiple(g) { return g / g_EARTH; }
// Astronomy shortcut, same answer in Earth units: g / g_Earth-model = (M/M_E) / (R/R_E)^2
export function earthRatioShortcut(M, r) { return (M / M_EARTH) / (r / R_EARTH) ** 2; }

export function densityHint(rhoGcc) {
  return DENSITY_HINTS.find((d) => rhoGcc < d.below).text;
}

function within(x, lo, hi) { return x >= lo && x <= hi; }

// Build a Star main-sequence radius, Sun radii (science doc section 4)
export function msRadius(Ms) {
  if (Ms < 0.35) return 0.35 ** 0.8 * (Ms / 0.35) ** 1.125;
  if (Ms < 1) return Ms ** 0.8;
  if (Ms < 2) return Ms ** 1.06;
  return 1.41 * Ms ** 0.56;
}
// Cold white dwarf radius (Nauenberg form), Sun radii
export function wdRadius(Ms) {
  const x = Ms / CLASSIFIER.chandrasekhar;
  return CLASSIFIER.whiteDwarf.rwd0 * Math.sqrt(Math.max(x ** (-2 / 3) - x ** (2 / 3), 1e-9));
}
export function ironCeiling(Me) {
  const k = CLASSIFIER.ironCeiling;
  return Math.max(k.floor, k.k * Math.min(Me, k.meCap) ** CLASSIFIER.compressionExp);
}
export function compressedDensity(rho, Me) { return rho / Math.max(1, Me) ** CLASSIFIER.compressionExp; }

// "What did you actually build?" Locked decision order from the science doc section 4. Single label, no gaps.
// Altitude never enters: the black hole test uses R only (Rule A). Returns { id, label, reason, variant, note, ... }.
export function classify({ M, R }) {
  const K = CLASSIFIER;
  const rho = densityGcc(M, R), rs = schwarzschild(M);
  const Ms = M / M_SUN, Me = M / M_EARTH, Rj = R / R_JUP;
  const out = (id, extra = {}) => {
    const base = BY_ID[id];
    const v = extra.variant && base.variants ? base.variants[extra.variant] : null;
    const reason = (extra.reasonKey && base.reasons && base.reasons[extra.reasonKey]) || (v && v.reason) || base.reason;
    return { ...base, label: base.label, sublabel: v ? v.label : "", reason, rho, rs, mostLike: !!base.mostLike, variant: extra.variant || "", reasonKey: extra.reasonKey || "", note: extra.note || "" };
  };
  if (R <= rs) return out("black-hole");
  if (Ms >= K.star.msMin) {
    const Rs = R / R_SUN;
    if (within(Ms, K.neutronStar.msMin, K.neutronStar.msMax) && within(R, K.neutronStar.rMin, K.neutronStar.rMax)) return out("neutron-star");
    const wd = K.whiteDwarf;
    if (Ms >= wd.msMin && Ms < wd.msMax && within(Rs, wd.bandLo * wdRadius(Ms), wd.bandHi * wdRadius(Ms))) return out("white-dwarf");
    const rms = msRadius(Ms);
    if (Rs >= K.star.rFrac * rms) return out("star", { note: Rs > K.star.giantFrac * rms ? BY_ID.star.giantNote : "" });
    // Row 6a: gravity wins (the star-mass object cannot stay as it is)
    if (Ms > K.neutronStar.msMax) return out("unstable", { reasonKey: "over-mass" });
    if (Ms >= K.collapseToBh.msMin && R < K.collapseToBh.rBelow) return out("unstable", { reasonKey: "squeezed-ns" });
    if (Ms >= K.chandrasekhar) return out("unstable", { reasonKey: "over-chandrasekhar" });
    // Below 1.44 Suns: smaller than 0.6 R_wd, pressure pushes back out (6b); otherwise gravity pulls it in (6a)
    if (Rs < wd.bandLo * wdRadius(Ms)) return out("too-compressed", { reasonKey: "star-core" });
    return out("unstable", { reasonKey: "star-squeezed" });
  }
  if (M >= K.brownDwarf.mjMin * M_JUP) {
    if (within(Rj, K.brownDwarf.rjMin, K.brownDwarf.rjMax)) return out("brown-dwarf");
    return Rj < K.brownDwarf.rjMin ? out("too-compressed", { reasonKey: "giant-too-small" }) : out("fluff");
  }
  if (Me >= K.gasGiant.meMin) {
    if (within(Rj, K.gasGiant.rjMin, K.gasGiant.rjMax)) return out("gas-giant");
    return Rj < K.gasGiant.rjMin ? out("too-compressed", { reasonKey: "giant-too-small" }) : out("fluff");
  }
  if (rho > ironCeiling(Me)) return out("too-compressed", { reasonKey: "denser-than-iron" });
  if (rho < K.fluffRho) return out("fluff");
  const rc = compressedDensity(rho, Me);
  if (R < K.smallBodyR) return out("small-body");
  if (Me >= K.iceGiantMe && rc < K.iceCut) return out("ice-world", { variant: "ice-giant" });
  if (Me >= K.miniNeptuneMe && rc < K.iceCut) return out("ice-world", { variant: "mini-neptune" });
  if (rc < K.iceCut && rc >= K.looseIceCut) return out("ice-world", { variant: "icy-world" });
  if (rc < K.looseIceCut) return out("loose-ice");
  if (rc <= K.ironCut) return out("rocky-planet");
  return out("iron-rich");
}

export function classLabel(cls) {
  const name = cls.sublabel ? `${cls.label} (${cls.sublabel.toLowerCase()})` : cls.label;
  return cls.mostLike ? `${CLASSIFIER.mostLikePrefix}: ${name}` : name;
}

// Close call: does a small nudge to M or R change the label? (UI convention, CLASSIFIER.closeCallBand)
export function closeCall(phys) {
  const b = CLASSIFIER.closeCallBand;
  const here = classify(phys);
  for (const [dm, dr] of [[1 + b, 1], [1 - b, 1], [1, 1 + b], [1, 1 - b]]) {
    const other = classify({ M: phys.M * dm, R: phys.R * dr });
    if (other.id !== here.id || other.variant !== here.variant) return other;
  }
  return null;
}

// Rule B: how far Newtonian g can be trusted at distance r.
export function gValidity(M, R, r) {
  const rs = schwarzschild(M);
  if (r <= rs) return "horizon";
  return rs / r >= VALIDITY.newtonianRatio ? "newtonian" : "ok";
}

// Every physics output, from physics inputs only. Styling is never an argument (spec 9, 17).
export function derive(phys) {
  const { M, R } = phys;
  const r = distance(phys);
  const validity = gValidity(M, R, r);
  const g = validity === "horizon" ? null : gravity(M, r);
  const rhoKg = densityKgM3(M, R);
  const cls = classify(phys);
  const near = closeCall(phys);
  return {
    r, g, validity, gx: g == null ? null : earthMultiple(g), rhoKg, rho: rhoKg / 1000, rs: schwarzschild(M),
    drop: g == null ? null : dropTime(g), jump: g == null ? null : jumpHeight(g), cls, hint: densityHint(rhoKg / 1000),
    closeCall: near ? `Close call: a ${Math.round(CLASSIFIER.closeCallBand * 100)}% change in M or R would make this ${classLabel(near).replace(/^Most like: /, "")}.` : "",
    atAltitude: !!phys.altitudeOn, label: phys.altitudeOn ? "g at altitude h" : "Surface gravity g",
    mJup: M / M_JUP
  };
}

// ---- Number formatting ----
const SUP = { "-": "\u207b", 0: "\u2070", 1: "\u00b9", 2: "\u00b2", 3: "\u00b3", 4: "\u2074", 5: "\u2075", 6: "\u2076", 7: "\u2077", 8: "\u2078", 9: "\u2079" };
export function splitSci(x, digits = 3) {
  if (!isFinite(x) || x === 0) return { m: x === 0 ? 0 : x, e: 0 };
  let e = Math.floor(Math.log10(Math.abs(x)));
  let m = +(x / 10 ** e).toFixed(digits - 1);
  if (Math.abs(m) >= 10) { m /= 10; e += 1; m = +m.toFixed(digits - 1); }
  return { m, e };
}
// "5.97 x 10^24" (plain text, for copy and tests)
export function sci(x, digits = 3) {
  const { m, e } = splitSci(x, digits);
  if (e === 0 || (e > -3 && e < 4 && Math.abs(x) >= 0.01)) return trim(x, digits);
  return `${m.toFixed(digits - 1)} x 10^${e}`;
}
// "5.97 × 10²⁴" (display)
export function sciPretty(x, digits = 3) {
  const { m, e } = splitSci(x, digits);
  if (e === 0 || (e > -3 && e < 4 && Math.abs(x) >= 0.01)) return trim(x, digits);
  return `${m.toFixed(digits - 1)} \u00d7 10${String(e).split("").map((ch) => SUP[ch]).join("")}`;
}
// "5.97e24" (telemetry tags)
export function sciTag(x, digits = 3) {
  const { m, e } = splitSci(x, digits);
  return `${m.toFixed(digits - 1)}e${e}`;
}
export function trim(x, digits = 3) {
  if (x === 0) return "0";
  const p = Math.max(0, digits - 1 - Math.floor(Math.log10(Math.abs(x))));
  return (+x.toFixed(Math.min(p, 6))).toLocaleString("en-US", { maximumFractionDigits: Math.min(p, 6) });
}

// The student's own numbers, substituted (spec 5.2).
export function substitutedEquation(phys, gValue) {
  const r = distance(phys);
  const rTxt = phys.altitudeOn ? `(${sci(phys.R)} + ${sci(phys.h)})` : `(${sci(r)})`;
  const tail = gValue == null ? "?" : `${sci(gValue)} m/s^2`;
  // G prints to 3 figures (6.67e-11, the lesson value); the result uses 6.6743e-11 (0.06% apart)
  return `g = (${sci(G)})(${sci(phys.M)}) / ${rTxt}^2 = ${tail}`;
}
