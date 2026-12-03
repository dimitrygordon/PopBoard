// Gravity Force Lab VR: the five scenes as pure models (teaching spec v1.2, section 4). No DOM, no three.js.
// Every number comes from gf-sim. The page (gf-main.js), the headset panel (gf-xr.js) and the tests all read
// sceneModel(), so the flat screen and the headset always say the same thing.
//   node --test tests/gravity-force-vr.test.mjs
import {
  GF, pull, surfaceG, weighN, timesEarth, worldsBySurfaceG, lbFromN, lbText, s3NewtonText, bhHorizonText,
  issAt, moonDistanceRatio, distanceFactor, accelOf, pairForce, s1ArrowLength, s2Arrows, formatSci, roundSig,
} from "./gf-sim.js";
import { formatNewtons } from "./gf-panel.js";
import { isLocked } from "./gf-state.js";

export const SCENE_ORDER = ["pull", "mass", "weigh", "iss", "well"];
export const SCENE_TITLE = {
  pull: "Pull Meter", mass: "Mass Dial", weigh: "Weigh Yourself Anywhere", iss: "Astronauts Still Have Gravity", well: "The Gravity-Well Sheet",
};
export const SCENE_SHORT = { pull: "S1 Pull", mass: "S2 Mass", weigh: "S3 Weigh", iss: "S4 Station", well: "S5 Sheet" };
// Leo's round 8 sheet adds two views on top of the five URL scenes: S5c "Real or model?" (the sort, inside the S5
// sheet) and S6 "The Equation" (the live equation panel inside the S1 Pull Meter). They are views, not new scenes:
// the URL scene stays well or pull, and ?view=sort or ?view=eq picks the view.
export const VIEWS_OF = { sort: "well", eq: "pull" };
export const TAB_ORDER = [["pull", null], ["mass", null], ["weigh", null], ["iss", null], ["well", null], ["well", "sort"], ["pull", "eq"]];
export const TAB_SHORT = { sort: "S5c Sort", eq: "S6 Equation" };
export function tabId(scene, view) { return view ? "view:" + view : "scene:" + scene; }
export function tabsFor(lab) {
  return TAB_ORDER.map(([sc, v]) => ({ id: tabId(sc, v), label: v ? TAB_SHORT[v] : SCENE_SHORT[sc], on: lab.url.scene === sc && (lab.view || null) === v, disabled: isLocked(lab.url, "scene") && lab.url.scene !== sc }));
}

const group = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
const trim = (n, d = 2) => String(+n.toFixed(d));

export const SCENE_WORLDS = ["earth", "moon", "mars", "jupiter", "ns"];

// ---------------- predictions (T18: the result shows only after a commit; a chip is never marked wrong) ----------------
export const PREDICT = {
  pull: { text: "If you pull the Moon twice as far away, what happens to the pull?", chips: ["stronger", "the same", "half as strong", "one quarter as strong"], model: "one quarter as strong" },
  massA: { text: "Double the mass of one object. What happens to the pull?", chips: ["twice as strong", "four times as strong", "the same", "half as strong"], model: "twice as strong" },
  massB: { text: "Earth and the Sun pull on each other. Which one feels the bigger pull?", chips: ["the Sun feels more", "Earth feels more", "the same"], model: "the same" },
  weigh: { text: "Put the five worlds in order, from lightest you to heaviest you. Tap them in order.", order: true, model: "Moon, Mars, Earth, Jupiter, neutron star" },
  iss: { text: "How strong is gravity at the space station?", chips: ["zero", "very weak", "about half", "almost the same"], model: "almost the same" },
  eq: { text: "The Moon is now twice as far away. Predict the change in the pull.", chips: ["x2", "x4", "x1/4", "same"], model: "x1/4" },
  well: { text: "A marble rolls past at the same speed and distance. Will it bend more past Earth or past the Sun?", chips: ["more past Earth", "more past the Sun", "the same"], model: "more past the Sun" },
};

export const WORLD_NAME = { earth: "Earth", moon: "Moon", mars: "Mars", jupiter: "Jupiter", ns: "Neutron star" };
export const OBJ_NAME = { earth: "Earth", wd: "White dwarf", sun: "Sun", bh: "Black hole" };
export const CHIP_NAME = { ball: "Bowling ball", earth: "Earth", sun: "Sun", wd: "White dwarf" };

// ---------------- lab state ----------------
/** Fresh per-scene working state, layered on the URL state from gf-state.parseState. */
export function createLab(urlState) {
  const s = urlState;
  return {
    url: s,
    predict: {},            // key -> picked chip text (or the order array for weigh)
    order: [],              // weigh: worlds tapped so far
    pins: [],               // S1 pins: { dist, pull }
    massMode: "A", mA: 1, mB: 1, multB: { a: 1, b: 1 },
    s3: s3Fresh(s),
    view: null, issStep: "ride", visited: {}, sortPicks: {}, speed: "medium", marbles: [], whyCard: false, wrongCard: false, wordsSeen: false,
  };
}

export function predictKey(lab) {
  const sc = lab.url.scene;
  if (lab.view === "eq" && sc === "pull") return "eq";
  if (lab.view === "sort" && sc === "well") return null;
  return sc === "mass" ? (lab.massMode === "A" ? "massA" : "massB") : sc;
}
export function committed(lab, key = predictKey(lab)) { return lab.predict[key] != null; }

/** Commit a prediction chip. Returns false when the prediction is locked and already set. */
export function commitPredict(lab, chip, key = predictKey(lab)) {
  if (isLocked(lab.url, "predict") && lab.predict[key] != null) return false;
  const P = key && PREDICT[key]; if (!P) return false;
  if (P.order) {
    if (!WORLD_NAME[chip] || lab.order.includes(chip)) return false;
    lab.order.push(chip);
    if (lab.order.length === 5) lab.predict.weigh = lab.order.map((w) => WORLD_NAME[w]).join(", ");
    return true;
  }
  if (!P.chips.includes(chip)) return false;
  lab.predict[key] = chip; return true;
}

/** "You picked" next to "The model". Never marks the student wrong. */
export function revealOf(lab, key = predictKey(lab)) {
  if (!key) return null; const picked = lab.predict[key]; if (picked == null) return null;
  return { picked, model: PREDICT[key].model, same: picked === PREDICT[key].model };
}

// ---------------- S1 Pull Meter ----------------
export const S1 = { startM: 0.38, minRatio: 0.25, maxRatio: 4, startArrowM: 0.2 };
export function clampDist(d) { return Math.min(S1.maxRatio, Math.max(S1.minRatio, Math.round(d * 100) / 100)); }

/** "1/4 of the start", "4 times the start", "about 0.44 of the start". */
export function pullText(dist) {
  const f = distanceFactor(dist);
  const n = Math.round(dist);
  if (Math.abs(dist - n) < 0.005 && n >= 1) return n === 1 ? "the same as the start" : `1/${n * n} of the start`;
  const inv = Math.round(1 / dist);
  if (Math.abs(1 / dist - inv) < 0.005 && inv >= 2) return `${inv * inv} times the start`;
  return f >= 1 ? `about ${trim(roundSig(f, 2), 2)} times the start` : `about ${trim(roundSig(f, 2), 3)} of the start`;
}
export function distText(dist) {
  return Math.abs(dist - 1) < 0.005 ? "the starting distance" : `${trim(dist, 2)} times the start`;
}

export function s1Model(lab) {
  const { help } = lab.url; const dist = lab.url.dist;
  const f = distanceFactor(dist);
  const arrow = s1ArrowLength(dist, S1.startArrowM);
  const r = dist * GF.earthMoonM;
  const out = {
    arrowM: arrow, ghostM: S1.startArrowM, keepsGoing: S1.startArrowM * f > S1.startArrowM * 4 + 1e-9,
    moonX: dist * S1.startM, readout: { label: "Pull", main: dist === 1 ? "1" : pullText(dist).replace(/ of the start| the start/, "").replace("the same as", "1"), sub: `Distance: ${distText(dist)}` },
    lines: [`Pull: ${pullText(dist)}`, `Distance: ${distText(dist)}`],
    labels: { earth: "Pull on Earth", moon: "Pull on the Moon" },
    eq: { m1: GF.worlds.earth.massKg, m2: GF.worlds.moon.massKg, r },
    cards: ["Drag the Moon. Watch the pull."],
    notes: ["Sizes are not to scale. The Moon is drawn bigger than it should be, and the rail is a model of the real distance, 384,400 km."],
  };
  out.readout.main = s1MainNumber(dist);
  out.readout.unit = "of the start pull";
  if (help >= 1) {
    out.lines.push(`F is proportional to 1 / r^2. Double r, F is divided by 2 x 2 = 4.`);
    out.why = { text: "Picture the pull spread over a bigger and bigger area. Twice as far means four times the area, so each patch gets a quarter.", foot: "This picture helps. It is not a proof." };
  }
  if (help >= 2) out.lines.push(`Pull on the Moon from Earth: ${formatNewtons(pull(GF.worlds.earth.massKg, GF.worlds.moon.massKg, r))} at ${group(r / 1000)} km`);
  if (committed(lab, "pull")) {
    out.result = "Twice as far, one quarter the pull. Three times as far, one ninth.";
    out.followUp = "What about 3 times?";
  }
  return out;
}
/** Big readout number for S1: "1/4", "16", "0.44". */
export function s1MainNumber(dist) {
  const t = pullText(dist);
  if (t.startsWith("the same")) return "1";
  if (t.startsWith("1/")) return t.split(" ")[0];
  if (/^\d+ times/.test(t)) return t.split(" ")[0];
  return t.replace(/^about /, "").split(" ")[0];
}
export function addPin(lab) {
  if (lab.pins.length >= 12) lab.pins.shift();
  lab.pins.push({ dist: lab.url.dist, pull: distanceFactor(lab.url.dist) });
  return lab.pins.length;
}

// ---------------- S2 Mass Dial ----------------
export const S2 = { arrowUnitA: 0.06, arrowMaxA: 0.24, rB: 1.0e10, multMin: 0.25, multMax: 4, arrowMinM: 0.06, arrowMaxM: 0.42, meterMin: -30, meterMax: 45 };
const clampMult = (m) => Math.min(S2.multMax, Math.max(S2.multMin, m));
export function massAct(lab, id) {
  const [who, op] = id.split(":");
  if (lab.massMode === "A") {
    const k = op === "x2" ? 2 : op === "half" ? 0.5 : op === "x3" ? 3 : 1;
    if (who === "A") lab.mA = clampMult(lab.mA * k); else if (who === "B") lab.mB = clampMult(lab.mB * k);
    else if (who === "reset") { lab.mA = 1; lab.mB = 1; }
    return;
  }
  if (who === "a" || who === "b") {
    if (op === "x2" || op === "half") lab.multB[who] = clampMult(lab.multB[who] * (op === "x2" ? 2 : 0.5));
    else if (CHIP_NAME[op]) { lab.url[who] = op; lab.multB[who] = 1; }
  }
}
export function multText(m) {
  if (m >= 1) return `x${trim(m, 2)}`;
  const inv = 1 / m; return Number.isInteger(inv) ? `x1/${inv}` : `x${trim(m, 3)}`;
}
/** Log power-of-ten meter position 0..1 for a force. */
export function meterPos(F) {
  const l = Math.log10(F); return Math.min(1, Math.max(0, (l - S2.meterMin) / (S2.meterMax - S2.meterMin)));
}
export function s2Model(lab) {
  const { help } = lab.url;
  if (lab.massMode === "A") {
    const mult = lab.mA * lab.mB;
    const mA = GF.worlds.earth.massKg * lab.mA, mB = GF.worlds.moon.massKg * lab.mB;
    const F = pull(mA, mB, GF.earthMoonM);
    const len = Math.max(0.015, Math.min(S2.arrowMaxA, S2.arrowUnitA * mult));
    const out = {
      mode: "A", mult, arrows: { a: len, b: len }, keepsGoing: S2.arrowUnitA * mult > S2.arrowMaxA + 1e-9, sizes: { a: Math.cbrt(lab.mA), b: Math.cbrt(lab.mB) },
      readout: { label: "Pull multiplier", main: multText(mult), unit: "times the start" },
      lines: [`Pull is now ${multText(mult).replace("x", "")} times the start.`, `A ${multText(lab.mA)}, B ${multText(lab.mB)}`],
      labels: { a: "Pull on A", b: "Pull on B", same: "Same size on both" },
      eq: { m1: mA, m2: mB, r: GF.earthMoonM },
      cards: ["Both objects feel the same size pull. Neither one 'wins'."],
    };
    if (mult === 1) out.lines[0] = "Pull is the same as the start.";
    if (help >= 1) out.lines.push("The pull depends on mass A times mass B.");
    if (help >= 2) out.lines.push(`A starts with Earth's mass and B with the Moon's, 384,400 km apart. Pull now: ${formatNewtons(F)} on each.`);
    if (committed(lab, "massA")) out.result = "Double one mass, double the pull. Double both, 4 times the pull.";
    return out;
  }
  const a = lab.url.a, b = lab.url.b;
  const ma = GF.chips[a].massKg * lab.multB.a, mb = GF.chips[b].massKg * lab.multB.b;
  const pf = pairForce(ma, mb, S2.rB);
  const lens = s2Arrows(ma, mb, S2.rB);
  const pos = meterPos(pf.on1);
  const len = S2.arrowMinM + (S2.arrowMaxM - S2.arrowMinM) * pos;
  const out = {
    mode: "B", meter: pos, power: Math.round(lens.a), arrows: { a: len, b: len }, chips: { a, b }, mult: { ...lab.multB },
    readout: { label: "Pull on A and on B", main: "Same on both", unit: `power-of-ten meter: step ${Math.floor(lens.a) - S2.meterMin} of ${S2.meterMax - S2.meterMin}` },
    lines: [`${chipLabel(a, lab.multB.a)} and ${chipLabel(b, lab.multB.b)}, 10 million km apart.`, "This meter counts in powers of ten."],
    labels: { a: "Pull on A", b: "Pull on B", same: "Same size on both" },
    eq: { m1: ma, m2: mb, r: S2.rB },
    cards: ["Both objects feel the same size pull. Neither one 'wins'."],
  };
  if (help >= 2) { out.readout.main = formatNewtons(pf.on1); out.readout.unit = "on each, the same size"; }
  if (help >= 1) out.lines.push("The pull depends on mass A times mass B.");
  if (help >= 2) {
    out.lines.push(`Pull on each: ${formatNewtons(pf.on1)}`);
    out.lines.push(`${CHIP_NAME[a]} speeds up by ${formatSci(accelOf(ma, mb, S2.rB), 2)} m/s^2, ${CHIP_NAME[b].toLowerCase()} by ${formatSci(accelOf(mb, ma, S2.rB), 2)} m/s^2.`);
    out.lines.push("The pull is the same on both. The lighter one speeds up more, because acceleration is pull divided by mass.");
  }
  if (committed(lab, "massB")) out.result = "Same size, opposite directions.";
  return out;
}
function chipLabel(id, m) { return m === 1 ? CHIP_NAME[id] : `${CHIP_NAME[id]} ${multText(m)}`; }

// ---------------- S3 Weigh Yourself Anywhere ----------------
export const SCALE_FULL_N = 1500;   // spring scale full scale (Angelo: angle_Y = -45 deg - 270 deg x f)
export function needleAngleDeg(n) { const f = Math.min(1, Math.max(0, n / SCALE_FULL_N)); return -45 - 270 * f; }

// Dimitry t507: by default the student weighs themselves. They enter their own Earth weight and walk (or step) onto
// the five scale pads. "Use robot" swaps every reading for the 50 kg robot, so student and robot numbers never mix.
// The weight lives only in this tab's memory: never in the URL, never saved, never sent.
// Lab coordinates: the five pads sit in a row at z = S3_Z, metres, the student starts at the origin facing -Z.
export const S3_Z = -1.6;
export const S3_X = (i) => (i - 2) * 0.62;
/** Pad footprint (the platform is 0.50 m across). The head must come within `enter` of a pad centre to stand on it and
 *  leaves it past `leave`, so leaning over the dial does not flicker the reading. `offZ` is where "Step off" puts you. */
export const S3_PAD = { r: 0.25, enter: 0.27, leave: 0.33, offZ: 0.5 };
/** Walkable area for desktop keys (metres) and the desktop walking speed (m/s). */
export const S3_WALK = { minX: -1.9, maxX: 1.9, minZ: -2.4, maxZ: 0.4, speed: 1.2 };
export const S3_ME = Object.freeze({
  kgPerLb: 0.45359237,
  lb: Object.freeze({ min: 40, max: 450, start: 120 }),
  kg: Object.freeze({ min: 18, max: 204, start: 54 }),
});
export function padCenter(world) { const i = SCENE_WORLDS.indexOf(world); return i < 0 ? null : { x: S3_X(i), z: S3_Z }; }
/** Which pad a point (the headset's XZ, or the desktop walker) is standing on, with hysteresis on the pad already held. */
export function padUnder(x, z, prev = null) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const held = prev && padCenter(prev);
  if (held && Math.hypot(x - held.x, z - held.z) <= S3_PAD.leave) return prev;
  let best = null, bd = Infinity;
  for (const w of SCENE_WORLDS) { const c = padCenter(w); const d = Math.hypot(x - c.x, z - c.z); if (d < bd) { bd = d; best = w; } }
  return bd <= S3_PAD.enter ? best : null;
}
/** A typed or stepped weight, as a whole number inside the unit's range. Returns null for anything that is not a number. */
export function clampWeight(v, unit = "lb") {
  const R = unit === "kg" ? S3_ME.kg : S3_ME.lb; const n = typeof v === "string" ? Number(v.trim()) : v;
  if (typeof n !== "number" || !Number.isFinite(n) || (typeof v === "string" && v.trim() === "")) return null;
  return Math.min(R.max, Math.max(R.min, Math.round(n)));
}
/** The student's mass and Earth weight from what they typed. null until they enter a weight. */
export function myBody(s3) {
  if (!s3 || s3.wt == null) return null;
  const kg = s3.unit === "kg" ? s3.wt : s3.wt * S3_ME.kgPerLb;
  const earthLb = s3.unit === "kg" ? s3.wt / S3_ME.kgPerLb : s3.wt;
  return { kg, earthLb };
}
/** One scale reading. weight_N = m g_world; weight_lb = Earth lb x g_world / g_earth (the student's own pounds). */
export function myWeigh(world, earthLb) {
  const kg = earthLb * S3_ME.kgPerLb; const n = weighN(world, kg); const lbf = earthLb * timesEarth(world);
  return { world, who: "me", kg, n, lbf, main: s3NewtonText(world, kg), sub: lbText(lbf).text };
}
export function robotWeigh(world) {
  const n = weighN(world, GF.travelerKg); const lb = lbFromN(n);
  return { world, who: "robot", kg: GF.travelerKg, n, lbf: lb.lbf, main: s3NewtonText(world), sub: lb.text };
}
/** What one pad reads right now: the robot on its pad, the student on the pad under them, or null (an empty pad reads 0). */
export function padLoad(lab, world) {
  const s = lab.s3;
  if (lab.url.who === "robot") return world === lab.url.world ? robotWeigh(world) : null;
  const me = myBody(s); return me && s.on === world ? myWeigh(world, me.earthLb) : null;
}
/** The recorded readings for whoever is on the scales now, in pad order. Student values follow the weight they entered. */
export function s3Readings(lab) {
  const robot = lab.url.who === "robot"; const seen = robot ? lab.s3.seen.robot : lab.s3.seen.me; const me = myBody(lab.s3);
  if (!robot && !me) return [];
  return SCENE_WORLDS.filter((w) => seen[w]).map((w) => { const r = robot ? robotWeigh(w) : myWeigh(w, me.earthLb); return { world: w, name: WORLD_NAME[w], main: r.main, sub: r.sub }; });
}
function s3Fresh(u) {
  const c = padCenter(u.world) || { x: 0 };
  return { wt: null, unit: "lb", pos: { x: c.x, z: S3_Z + S3_PAD.offZ }, on: null, teleport: null, seen: { me: {}, robot: u.who === "robot" ? { [u.world]: true } : {} } };
}
/** Move the student (headset XZ or the desktop walker). Returns true when the pad under them changed. */
export function s3MoveTo(lab, x, z) {
  const s = lab.s3; if (!Number.isFinite(x) || !Number.isFinite(z)) return false;
  s.pos = { x, z }; const on = padUnder(x, z, s.on); if (on === s.on) return false;
  s.on = on;
  if (on && lab.url.who !== "robot") { lab.url.world = on; lab.visited[on] = true; if (myBody(s)) s.seen.me[on] = true; }   // the robot only moves by its own buttons
  return true;
}
/** Desktop and phone walking (keys), kept inside the room. */
export function s3Walk(lab, dx, dz) {
  const p = lab.s3.pos;
  return s3MoveTo(lab, Math.min(S3_WALK.maxX, Math.max(S3_WALK.minX, p.x + dx)), Math.min(S3_WALK.maxZ, Math.max(S3_WALK.minZ, p.z + dz)));
}
function s3SetWeight(lab, v, w) {
  const s = lab.s3; const R = s.unit === "kg" ? S3_ME.kg : S3_ME.lb;
  let next;
  if (v === "set") next = clampWeight(w, s.unit);
  else if (/^[-+]\d+$/.test(v || "")) next = clampWeight((s.wt == null ? R.start : s.wt) + Number(v), s.unit);
  else if (v === "clear") next = null;
  else return false;
  if (next == null && v !== "clear") return false;
  if (next === s.wt) return false;
  s.wt = next; if (s.wt != null && s.on) s.seen.me[s.on] = true;
  if (s.wt == null) s.seen.me = {};
  return true;
}
function s3SetUnit(lab, unit) {
  const s = lab.s3; if ((unit !== "lb" && unit !== "kg") || unit === s.unit) return false;
  const me = myBody(s); s.unit = unit;
  if (me) s.wt = clampWeight(unit === "kg" ? me.kg : me.earthLb, unit);
  return true;
}
function s3SetWho(lab, who) {
  const u = lab.url; if ((who !== "me" && who !== "robot") || u.who === who) return false;
  u.who = who; if (who === "robot") lab.s3.seen.robot[u.world] = true;
  return true;
}

const S3_RATIO = { earth: "the starting pull", moon: "about 1/6 of Earth's", mars: "about 2/5 of Earth's", jupiter: "about 2 and a half times Earth's", ns: "over a hundred billion times Earth's" };
const S3_LINE = {   // the 50 kg robot
  earth: (r) => `The 50 kg robot. On Earth the pull on it is ${r.main} (${r.sub}). That is its weight here.`,
  moon: (r) => `On the Moon: ${r.main} (${r.sub}), about one sixth of Earth's. The robot's mass is still 50 kg.`,
  mars: (r) => `On Mars: ${r.main} (${r.sub}), about two fifths of Earth's.`,
  jupiter: (r) => `Near Jupiter's cloud tops: ${r.main} (${r.sub}), about 2.5 times Earth's. Jupiter has no solid ground. This is near where the thick clouds are.`,
  ns: (r) => `On a neutron star: ${r.main} (${r.sub}), over 100 billion times Earth's. This star is a ball about 24 km across (about 12 km in radius), with about 1.4 Suns of mass. Imagine the 50 kg robot here. A real one would be crushed flat.`,
};
const S3_ME_LINE = {   // the student, on their own weight
  earth: (r, kg) => `On Earth the scale reads ${r.main} (${r.sub}). That is your weight here, the pull of Earth on your ${kg} kg.`,
  moon: (r, kg) => `On the Moon: ${r.main} (${r.sub}), about one sixth of Earth's. Your mass is still ${kg} kg.`,
  mars: (r) => `On Mars: ${r.main} (${r.sub}), about two fifths of Earth's.`,
  jupiter: (r) => `Near Jupiter's cloud tops: ${r.main} (${r.sub}), about 2.5 times Earth's. Jupiter has no solid ground. This is near where the thick clouds are.`,
  ns: (r) => `On a neutron star: ${r.main} (${r.sub}), over 100 billion times Earth's. This star is a ball about 24 km across (about 12 km in radius), with about 1.4 Suns of mass. A real person here would be crushed flat.`,
};
export const S3_TEXT = {
  words: "In this lab, 'weight' means the pull of the world on you. Mass is how much matter you are made of.",
  reveal: "Your mass stays the same. The pull on you changes.",
  revealRobot: "The robot's mass stays 50 kg. The pull on it changes.",
  scaleHelp: "The scale shows newtons and pounds. Pounds here are a measure of pull, rounded. Mass stays in kilograms.",
  spin: "Real worlds spin, which makes a scale read a little less than the pull, most at the equator. This lab ignores spin.",
  einstein: "Close to a neutron star, Einstein's gravity gives a stronger pull than Newton's, about 1.2 times more. This lab uses Newton's law, so its neutron star numbers are about 20 percent low.",
  nsSign: "about 24 km across, the size of a city",
  enter: "Set your Earth weight below, then walk onto a scale. Your weight stays on this device. Rather not? Tap Use robot.",
  step: "Walk or step onto any scale to weigh yourself on that world.",
  robot: "The 50 kg robot is on the scales. Pick a world to move it.",
  privacy: "Your weight is never saved or sent. It is gone when you close the page.",
};
const kgShown = (kg) => String(Math.round(kg));
export function s3Model(lab) {
  const { help } = lab.url; const robot = lab.url.who === "robot"; const s = lab.s3;
  const me = robot ? null : myBody(s);
  const world = robot ? lab.url.world : (s.on || lab.url.world);
  const load = padLoad(lab, world);
  const g = surfaceG(world); const W = GF.worlds[world];
  const massKg = robot ? GF.travelerKg : me ? me.kg : null;
  const zero = { main: "0 N", sub: "about 0 lb" };
  const shown = load || zero;
  const balance = massKg == null ? "not set" : `${kgShown(massKg)} kg`;
  const out = {
    world, name: WORLD_NAME[world], who: robot ? "robot" : "me", figure: robot ? "robot" : "you",
    on: robot ? world : s.on, weight: robot ? null : { value: s.wt, unit: s.unit, kg: me ? me.kg : null, earthLb: me ? me.earthLb : null, min: (s.unit === "kg" ? S3_ME.kg : S3_ME.lb).min, max: (s.unit === "kg" ? S3_ME.kg : S3_ME.lb).max },
    balance: { main: balance, label: "Balance" },
    spring: { main: shown.main, sub: shown.sub, label: "Spring scale" },
    needleDeg: needleAngleDeg(load ? load.n : 0), offDial: !!load && load.n > SCALE_FULL_N,
    bar: timesEarth(world),
    readout: { label: load ? `Spring scale, ${WORLD_NAME[world]}` : "Spring scale", main: shown.main, sub: load ? shown.sub : robot ? shown.sub : me ? "Step onto a scale" : "Set your weight first", second: { label: "Balance", main: balance } },
    lines: [],
    eq: { m1: massKg == null ? GF.travelerKg : massKg, m2: W.massKg, r: W.radiusM },
    cards: [S3_TEXT.words],
    notes: [S3_TEXT.spin, S3_TEXT.einstein, ...(robot ? [] : [S3_TEXT.privacy])],
    order: lab.order.slice(),
    log: { title: robot ? "Robot's readings" : "Your readings", rows: s3Readings(lab) },
  };
  if (robot) out.lines.push(help >= 1 ? S3_LINE[world](load) : `Robot on ${WORLD_NAME[world]}: ${S3_RATIO[world]}.`);
  else {
    out.lines.push(!me ? S3_TEXT.enter : s.unit === "kg" ? `Your mass: ${s.wt} kg, so your Earth weight is about ${Math.round(me.earthLb)} lb.` : `Your Earth weight: ${s.wt} lb, so your mass is about ${kgShown(me.kg)} kg.`);
    if (me) out.lines.push(!load ? S3_TEXT.step : help >= 1 ? S3_ME_LINE[world](load, kgShown(me.kg)) : `${WORLD_NAME[world]}: ${load.main} (${load.sub}), ${S3_RATIO[world]}.`);
  }
  out.lines.push(S3_TEXT.scaleHelp);
  if (help >= 2 && (robot || load)) {
    const m = robot ? "m = 50 kg" : `m = ${kgShown(massKg)} kg`;
    out.lines.push(world === "ns"
      ? `g: about ${formatSci(g, 2)} m/s^2 by Newton's law. F = G m M / R^2 with ${m}, M = ${formatSci(W.massKg, 3)} kg and R = 12 km.`
      : `g: ${trim(roundSig(g, 3), 2)} m/s^2. F = G m M / R^2 with ${m}, M = ${formatSci(W.massKg, 4)} kg and R = ${group(W.radiusM / 1000)} km.`);
  }
  if (committed(lab, "weigh")) out.result = robot ? S3_TEXT.revealRobot : S3_TEXT.reveal;
  return out;
}

// ---------------- S4 Astronauts Still Have Gravity ----------------
export const S4 = { rulerM: 2.0, rulerKm: 400 };   // the ruler is to scale up to 400 km: 2.0 m stands for 400 km
export const ALT_NAME = { 0: "Ground", 100: "100 km", 400: "Space station, 400 km", 35786: "35,786 km", 384400: "The Moon's distance" };
/** Altitude above the ground for a stop. The Moon's distance stop is 384,400 km centre to centre (GF.earthMoonM, the
 * same distance S1 and S2 use), so its altitude is 384,400 km minus Earth's radius, 378,029 km (Tesla's ruling). */
export function s4AltKm(alt) { return alt === 384400 ? (GF.earthMoonM - GF.worlds.earth.radiusM) / 1000 : alt; }
export function s4Height(alt) { return Math.min(alt, S4.rulerKm) / S4.rulerKm * S4.rulerM; }
export function s4Model(lab) {
  const { help, alt } = lab.url;
  const st = issAt(s4AltKm(alt));
  const ground = issAt(0).pull;
  const out = {
    alt, step: lab.issStep, ratio: st.ratio, ghost: 1, arrow: st.ratio, overScale: alt > S4.rulerKm,
    readout: { label: "Pull compared with the ground", main: alt === 0 ? "100" : ratioOutOf100(st.ratio), unit: "out of 100" },
    lines: [], eq: { m1: GF.travelerKg, m2: GF.worlds.earth.massKg, r: GF.worlds.earth.radiusM + s4AltKm(alt) * 1000 },
    cards: ["Ride the elevator up. Watch the pull arrow."],
    tryLink: { href: "study-newtons-cannonball-fire.html", label: "Try it yourself" },
  };
  if (alt === 0) out.lines.push("On the ground. The ghost arrow shows the pull here.");
  else if (alt === 400) {
    out.lines.push("Almost as long as on the ground.");
    if (help >= 1) out.lines.push("About 89 out of every 100.");
    if (help >= 2) out.lines.push(`${trim(st.ratio * 100, 1)} percent at 400 km. ${trim(st.g, 2)} m/s^2. ${group(st.pull)} N on the traveler.`, "To stay up, the station moves sideways at about 7.7 km/s, so the ground curves away as fast as it falls. One lap takes about 92 minutes.");
  } else if (alt === 100) out.lines.push(`At 100 km: about ${Math.round(st.ratio * 100)} out of 100.`);
  else if (alt === 35786) out.lines.push(`At 35,786 km, where some satellites stay over one spot: about ${Math.round(st.ratio * 100)} out of 100. Smaller, and not zero.`, `The ruler is not long enough. To scale, this stop would be about ${Math.round(35786 / S4.rulerKm * S4.rulerM)} m up.`);
  else if (alt === 384400) out.lines.push("Gravity weakens with height, but slowly. At the Moon's distance, Earth's pull on 1 kg is about 1/3,600 of what it is on the ground. It is small, and it is not zero.");
  if (help >= 2 && alt !== 400 && alt !== 0) out.lines.push(`${alt === 384400 ? st.g.toPrecision(3) : trim(roundSig(st.g, 3), 6)} m/s^2. ${formatNewtons(st.pull)} on the traveler.`);
  if (alt === 0 && help >= 2) out.lines.push(`9.82 m/s^2. ${group(ground)} N on the traveler.`);
  if (lab.issStep === "cut") {
    out.cutLabels = { pull: `Pull from Earth: ${group(issAt(400).pull)} N`, scale: "Scale reading: 0 N" };
    out.cards = ["Cut the cable and you float, because you are falling. But you would fall straight down."];
    out.readout = { label: "Scale reading", main: "0 N", sub: `Pull from Earth: ${group(issAt(400).pull)} N` };
  } else if (lab.issStep === "station") {
    out.cards = ["The station floats for the same reason, falling, but it also moves sideways at about 7.7 km/s, so it keeps missing Earth.", "The traveler, the scale and the station are all falling together, so the scale is not pushed."];
    out.readout = { label: "Scale reading", main: "0 N", sub: `Pull from Earth: ${group(issAt(400).pull)} N` };
  }
  if (committed(lab, "iss")) out.result = help >= 2 ? "Almost as strong as on the ground, about 89 out of 100. 88.5 percent at 400 km." : "Almost as strong as on the ground, about 89 out of 100.";
  return out;
}
export function ratioOutOf100(r) { const v = r * 100; return v >= 1 ? String(Math.round(v)) : trim(roundSig(v, 2), 4); }
export function moonDistanceText() { return `about 1/${group(Math.round(1 / moonDistanceRatio() / 10) * 10)}`; }

// ---------------- S5 The Gravity-Well Sheet ----------------
export const SHEET = { radiusM: 0.75, e: 0.12, eTwin: 0.03, k: 0.015, sunSurface: 0.07, capture: 0.035, startX: -0.95, startY: 0.42, speeds: { slow: 0.2, medium: 0.4, fast: 0.85 } };
export const S5_TEXT = {
  opening: "This stretchy sheet is a model, not the real thing. In the model, the ball rolls into the dents because Earth's gravity pulls it down. Real gravity has no 'down' to roll toward: mass curves space and time themselves, and objects follow those curves.",
  wrong: [
    "It uses gravity to explain gravity. The marble rolls into the dent because something below the table pulls it down. In space there is no table and no 'below'.",
    "It is a flat sheet. Space has three dimensions, and time bends too. The sheet shows only one slice.",
    "The dents here are drawn so the steepness matches the pull. A real rubber sheet makes a different shape.",
    "Sizes and dents are not to scale.",
    "Close to a black hole, Newton's rule is not enough. This lab only trusts it far from the hole.",
  ],
  notToScale: "Not to scale. Real masses differ much more than the sheet can show.",
  bhLabel: "Up close, Newton's law isn't accurate",
  twin: "From far away, a black hole pulls just like a star of the same mass. This is a pretend swap: the Sun will not become a black hole.",
  twinLink: "See the full black hole pull test in Life of a Star.",
  result: "Heavier means more bending at the same speed and distance.",
};
export function objCard(obj) {
  if (obj === "earth") return `Earth: 5.97 x 10^24 kg. Strength 1.`;
  if (obj === "wd") return `White dwarf: about 0.6 Suns, about 9,000 km in radius (a little bigger than Earth). Strength 5.`;
  if (obj === "sun") return `Sun: 1 Sun. Strength 8.`;
  return `Black hole: 10 Suns (an example), horizon ${bhHorizonText()} in radius. Strength 16.`;
}
export const SORT_CARDS = [
  { id: "c1", text: "The closer to the mass, the stronger the pull.", bin: "real", why: "Real: S1 showed it, twice as far gives a quarter of the pull." },
  { id: "c2", text: "A heavier object pulls harder.", bin: "real", why: "Real: S2 showed it, double a mass and the pull doubles." },
  { id: "c3", text: "A marble's path bends toward the object.", bin: "real", why: "Real: paths near a mass bend, like the station falling around Earth." },
  { id: "c4", text: "Space is a stretchy rubber sheet.", bin: "model", why: "Model: the sheet is a picture. Space is not made of rubber." },
  { id: "c5", text: "Marbles roll because Earth is pulling them down under the table.", bin: "model", why: "Model: that is the sheet using gravity to explain gravity." },
  { id: "c6", text: "The sheet is flat, so space only has two dimensions.", bin: "model", why: "Model: space has three dimensions. The sheet shows one slice." },
];
export function sortPick(lab, id, bin) {
  if (!SORT_CARDS.some((c) => c.id === id) || !["real", "model"].includes(bin)) return false;
  lab.sortPicks[id] = bin; return true;
}
export function sortReveal(lab) {
  return SORT_CARDS.filter((c) => lab.sortPicks[c.id]).map((c) => ({ id: c.id, text: c.text, picked: lab.sortPicks[c.id], model: c.bin, why: c.why }));
}
/** Sheet strength in sim units. The twin is the Sun's mass (strength 8), never the 10 Sun black hole's 16. */
export function sheetStrength(obj, twin) { return SHEET.k * GF.sheet[twin && obj === "sun" ? "sun" : obj].strength; }
export function sheetSoft(obj, twin) { return twin && obj === "sun" ? SHEET.eTwin : SHEET.e; }
export function launchMarble(lab, speed = lab.speed, opts = {}) {
  const v = SHEET.speeds[speed] || SHEET.speeds.medium;
  const y = opts.y != null ? opts.y : SHEET.startY;
  const m = { x: SHEET.startX, y, vx: v, vy: 0, s: sheetStrength(lab.url.obj, lab.url.twin), e: sheetSoft(lab.url.obj, lab.url.twin), mass: opts.mass || 0.005, trail: [[SHEET.startX, y]], t: 0, done: null, speed, ghost: !!opts.ghost };
  lab.marbles.push(m); if (lab.marbles.length > 8) lab.marbles.shift();
  return m;
}
export function s5Model(lab) {
  const { help, obj, twin } = lab.url;
  const out = {
    obj, twin: !!twin && obj === "sun", name: twin && obj === "sun" ? "Same mass twin" : OBJ_NAME[obj], strength: GF.sheet[obj].strength,
    readout: { label: "Sheet strength", main: String(twin && obj === "sun" ? 8 : GF.sheet[obj].strength), unit: "not to scale" },
    lines: [objCard(obj), S5_TEXT.notToScale], cards: [S5_TEXT.opening], wrong: S5_TEXT.wrong,
    eq: { m1: obj === "earth" ? GF.worlds.earth.massKg : obj === "wd" ? GF.wdMassKg : obj === "sun" ? GF.sunMassKg : GF.bhMassKg, m2: 1, r: GF.auM },
    eqNote: "Equation tiles: the center object and 1 kg at 1 AU (Earth's distance from the Sun).",
    sort: SORT_CARDS.map((c) => ({ id: c.id, text: c.text, picked: lab.sortPicks[c.id] || null })), sortReveal: sortReveal(lab),
  };
  if (obj === "bh") out.label = S5_TEXT.bhLabel;
  if (out.twin) { out.lines.unshift(S5_TEXT.twin); out.link = { href: "study-stellar-life.html", label: S5_TEXT.twinLink }; out.lines[1] = `Same mass twin: a pretend black hole of 1 Sun, horizon about 3 km. Strength 8.`; }
  if (help >= 1) out.lines.push("Faint path: the same flick at twice the distance.");
  const last = lab.marbles.filter((m) => !m.ghost).slice(-1)[0];
  if (help >= 2 && last) {
    const r = Math.hypot(last.x, last.y), r0 = Math.hypot(SHEET.startX, last.trail[0][1]);
    out.lines.push(`Marble distance from the center: ${trim(r / SHEET.radiusM * SHEET.radiusM, 2)} sheet units. Pull compared with the launch point: ${trim(roundSig((r0 / Math.max(r, 1e-3)) ** 2, 2), 2)} times.`);
  }
  if (committed(lab, "well")) out.result = S5_TEXT.result;
  return out;
}
/** Advance marbles. Stops at the Sun's surface (not for the twin) and inside the capture radius. */
export function stepSheet(lab, dt, stepFn) {
  const sun = lab.url.obj === "sun" && !lab.url.twin;
  for (const m of lab.marbles) {
    if (m.done) continue;
    const n = Math.max(1, Math.ceil(dt / 0.004)); const h = dt / n;
    for (let i = 0; i < n; i++) {
      const nx = stepFn(m, h); m.x = nx.x; m.y = nx.y; m.vx = nx.vx; m.vy = nx.vy; m.t += h;
      const r = Math.hypot(m.x, m.y);
      if (sun && r < SHEET.sunSurface) { m.done = "surface"; break; }
      if (r < SHEET.capture * (lab.url.obj === "bh" ? 1.4 : 1) && !sun) { m.done = "fell in"; break; }
      if (r > 1.35 || m.t > 14) { m.done = "left"; break; }
    }
    m.trail.push([m.x, m.y]); if (m.trail.length > 600) m.trail.shift();
  }
}

// ---------------- S5c Real or model? (Leo's round 8 frame; the required sort inside the S5 stretch) ----------------
export const S5C_TEXT = {
  sub: "Six cards, two bins",
  how: "Put each card in a bin. Real: true about gravity. Model: true only about the stretchy sheet.",
  done: "All six sorted. Both lists are true: one about gravity, one about the picture.",
  wrongTitle: "What the picture gets wrong",
};
export function s5cModel(lab) {
  const picks = lab.sortPicks; const n = SORT_CARDS.filter((c) => picks[c.id]).length;
  const out = {
    view: "sort", sub: S5C_TEXT.sub, readout: null,
    cards: [S5C_TEXT.how], lines: [S5_TEXT.opening], wrong: S5_TEXT.wrong, wrongTitle: S5C_TEXT.wrongTitle,
    sort: SORT_CARDS.map((c) => ({ id: c.id, text: c.text, picked: picks[c.id] || null })), sortReveal: sortReveal(lab),
    sortCount: n, eq: s5Model(lab).eq,
  };
  if (n === SORT_CARDS.length) out.result = S5C_TEXT.done;
  return out;
}

// ---------------- S6 The Equation (the live panel in the S1 Pull Meter, Leo's round 8 frame) ----------------
export const S6_TEXT = {
  sub: "Live panel in the Pull Meter",
  how: "Drag the Moon. Every tile updates. Pin a point to add it to the graph.",
  tileG: "N m^2/kg^2", tileM1: "Earth", tileM2: "Moon",
  pinTitle: "Pin it", pinX: "Distance (starting distances)", pinY: "Pull (times the start)",
  readDist: "Distance", readPull: "Pull on the Moon", pullEarth: "Pull on Earth", pullMoon: "Pull on the Moon",
};
/** "r x2 so r^2 x4" style bubble for the r^2 tile. */
const SUP = { "-": "\u207B", 0: "\u2070", 1: "\u00B9", 2: "\u00B2", 3: "\u00B3", 4: "\u2074", 5: "\u2075", 6: "\u2076", 7: "\u2077", 8: "\u2078", 9: "\u2079" };
/** Display form for S6 tiles and labels: "x 10^19" becomes a times sign and superscripts, "m1" becomes m with a subscript. */
export function pretty(t) {
  return String(t).replace(/ x 10\^(-?\d+)/g, (_, e) => " \u00D7 10" + [...e].map((ch) => SUP[ch]).join("")).replace(/\^2/g, "\u00B2").replace(/\bm1\b/g, "m\u2081").replace(/\bm2\b/g, "m\u2082").replace(/ x(\d)/g, " \u00D7$1");
}
export function rBubble(dist) {
  if (Math.abs(dist - 1) < 0.005) return "the starting distance";
  const r = trim(dist, 2), r2 = trim(roundSig(dist * dist, 3), 4);
  return `r x${r} so r^2 x${r2}`;
}
export function rTileText(dist) {
  const km = group(dist * GF.earthMoonM / 1000);
  if (Math.abs(dist - 1) < 0.005) return `The Earth to Moon distance (${km} km)`;
  if (Math.abs(dist - 2) < 0.005) return `Twice the Earth to Moon distance (${km} km)`;
  return `${trim(dist, 2)} times the Earth to Moon distance (${km} km)`;
}
export function s6Model(lab) {
  const dist = lab.url.dist; const r = dist * GF.earthMoonM;
  const m1 = GF.worlds.earth.massKg, m2 = GF.worlds.moon.massKg; const F = pull(m1, m2, r);
  const s1 = s1Model(lab);
  const out = {
    view: "eq", sub: S6_TEXT.sub, arrowM: s1.arrowM, ghostM: s1.ghostM, keepsGoing: s1.keepsGoing, moonX: s1.moonX,
    readout: { label: S6_TEXT.readPull, main: formatNewtons(F), sub: pullText(dist), second: { label: S6_TEXT.readDist, main: `${group(r / 1000)} km` } },
    lines: [`Pull: ${pullText(dist)}`, `Distance: ${distText(dist)}`],
    labels: { earth: `${S6_TEXT.pullEarth}\n${formatNewtons(F)}`, moon: `${S6_TEXT.pullMoon}\n${formatNewtons(F)}` },
    cards: [S6_TEXT.how],
    eq: { m1, m2, r },
    tiles: [
      { id: "G", sym: "G", val: formatSci(GF.G, 4), unit: S6_TEXT.tileG },
      { id: "m1", sym: "m1", val: `${formatSci(m1, 3)} kg`, unit: S6_TEXT.tileM1 },
      { id: "m2", sym: "m2", val: `${formatSci(m2, 3)} kg`, unit: S6_TEXT.tileM2 },
      { id: "r", sym: "r^2", val: `(${formatSci(r, 3)} m)^2`, unit: rTileText(dist), bubble: rBubble(dist), glow: Math.abs(dist - 1) >= 0.005 },
    ],
    force: formatNewtons(F), forceSub: pullText(dist),
    pins: lab.pins.map((p) => ({ dist: p.dist, pull: p.pull })), pinTitle: S6_TEXT.pinTitle, pinX: S6_TEXT.pinX, pinY: S6_TEXT.pinY,
  };
  if (committed(lab, "eq")) out.result = "Twice as far, r^2 is 4 times bigger, so the pull is 1/4 of the start.";
  return out;
}

// ---------------- the whole scene, for the page and the headset ----------------
export function sceneModel(lab) {
  const sc = lab.url.scene;
  const v = lab.view && VIEWS_OF[lab.view] === sc ? lab.view : null;
  const m = v === "sort" ? s5cModel(lab) : v === "eq" ? s6Model(lab) : sc === "pull" ? s1Model(lab) : sc === "mass" ? s2Model(lab) : sc === "weigh" ? s3Model(lab) : sc === "iss" ? s4Model(lab) : s5Model(lab);
  const key = predictKey(lab); const P = key ? PREDICT[key] : null;
  m.scene = sc; m.view = v; m.title = v === "sort" ? "Real or model?" : v === "eq" ? "The Equation" : SCENE_TITLE[sc];
  m.kicker = v === "sort" ? "Gravity Lab | S5c" : v === "eq" ? "Gravity Lab | S6" : `Gravity Lab | S${SCENE_ORDER.indexOf(sc) + 1}`;
  m.help = lab.url.help;
  m.predict = !P ? null : { key, text: P.text, chips: P.order ? SCENE_WORLDS.map((w) => WORLD_NAME[w]) : P.chips, ids: P.order ? SCENE_WORLDS : P.chips, order: !!P.order, picked: lab.predict[key] ?? null, progress: P.order ? lab.order.map((w) => WORLD_NAME[w]) : null };
  m.reveal = revealOf(lab, key);
  if (!m.reveal && v !== "sort") delete m.result;   // T18: nothing about the answer before a commit
  m.showEq = v === "eq" || lab.url.help >= 1;
  return m;
}

// ---------------- controls and actions (the same list on the page and on the headset panel) ----------------
export function controlsFor(lab) {
  const u = lab.url; const b = (id, label, o = {}) => ({ id, label, ...o });
  const out = [];
  const v = lab.view && VIEWS_OF[lab.view] === u.scene ? lab.view : null;
  if (v === "eq") {
    out.push(b("dist:closer", "Closer"), b("dist:farther", "Farther"), b("dist:x2", "x2 distance"), b("dist:half", "Half distance"), b("pin", "Pin it", { primary: true }));
  } else if (v === "sort") {
    for (const c of SORT_CARDS) for (const bin of ["real", "model"]) out.push(b(`sort:${c.id}:${bin}`, bin === "real" ? "Real" : "Model", { on: lab.sortPicks[c.id] === bin, group: c.id }));
    out.push(b("sortclear", "Clear the bins"));
  } else if (u.scene === "pull") {
    out.push(b("dist:closer", "Closer"), b("dist:farther", "Farther"), b("dist:x2", "x2 distance"), b("dist:half", "Half distance"), b("pin", "Pin it", { primary: true }));
    if (u.help >= 1) out.push(b("why", "Why?", { on: lab.whyCard }));
  } else if (u.scene === "mass") {
    if (lab.massMode === "A") out.push(b("A:x2", "A x2"), b("A:half", "A half"), b("B:x2", "B x2"), b("B:half", "B half"), b("A:x3", "A x3"), b("mode:B", "Real bodies", { primary: true }));
    else {
      for (const w of ["a", "b"]) for (const c of ["ball", "earth", "sun", "wd"]) out.push(b(`${w}:${c}`, `${w.toUpperCase()}: ${CHIP_NAME[c]}`, { on: u[w] === c && lab.multB[w] === 1, group: w }));
      out.push(b("a:x2", "A x2"), b("a:half", "A half"), b("b:x2", "B x2"), b("b:half", "B half"), b("mode:A", "Doubling"));
    }
  } else if (u.scene === "weigh") {
    if (u.who === "robot") {
      out.push(b("who:me", "Use my weight", { group: "who" }));
      for (const w of SCENE_WORLDS) out.push(b(`world:${w}`, WORLD_NAME[w], { on: u.world === w }));
    } else {
      const un = lab.s3.unit; const R = un === "kg" ? S3_ME.kg : S3_ME.lb; const wt = lab.s3.wt;
      out.push(b("wt:-10", `-10 ${un}`, { group: "who", disabled: wt != null && wt <= R.min }), b("wt:-1", `-1 ${un}`, { group: "who", disabled: wt != null && wt <= R.min }),
        b("wt:+1", `+1 ${un}`, { group: "who", disabled: wt != null && wt >= R.max }), b("wt:+10", `+10 ${un}`, { group: "who", disabled: wt != null && wt >= R.max }),
        b(un === "kg" ? "unit:lb" : "unit:kg", un === "kg" ? "Use lb" : "Use kg", { group: "who" }), b("who:robot", "Use robot", { group: "who", primary: true }));
      for (const w of SCENE_WORLDS) out.push(b(`world:${w}`, `Step on ${WORLD_NAME[w]}`, { on: lab.s3.on === w }));
      out.push(b("stepoff", "Step off", { disabled: !lab.s3.on }));
    }
  } else if (u.scene === "iss") {
    for (const a of [0, 100, 400, 35786, 384400]) out.push(b(`alt:${a}`, a === 0 ? "Ground" : a === 384400 ? "Moon's distance" : `${group(a)} km`, { on: u.alt === a && lab.issStep === "ride" }));
    out.push(b("cut", "Cut the cable", { disabled: u.alt !== 400 || lab.issStep !== "ride", on: lab.issStep === "cut" }));
    out.push(b("station", "Now ride the station", { disabled: lab.issStep !== "cut", on: lab.issStep === "station" }));
  } else {
    for (const o of ["earth", "wd", "sun", "bh"]) out.push(b(`obj:${o}`, OBJ_NAME[o], { on: u.obj === o && !(o === "sun" && u.twin) }));
    out.push(b("twin", "Same mass twin", { on: !!u.twin, disabled: u.obj !== "sun" }));
    for (const sp of ["slow", "medium", "fast"]) out.push(b(`speed:${sp}`, sp[0].toUpperCase() + sp.slice(1), { on: lab.speed === sp }));
    out.push(b("flick", "Flick a marble", { primary: true }), b("clear", "Clear marbles"), b("wrong", "What the picture gets wrong", { on: lab.wrongCard }), b("view:sort", "Real or model? sort"));
  }
  out.push(b("calm", "Calm lines", { on: !!lab.calm, group: "nav" }), b("reset", "Reset scene"), b("next", "Next"));
  return out;
}

/** Apply one control. Returns true when something changed. canHelp is gf-state.canSetHelp. */
export function act(lab, id, canHelp) {
  const u = lab.url; const [k, v, w] = id.split(":");
  if (k === "predict") return commitPredict(lab, id.slice(8));
  if (k === "scene") { if (isLocked(u, "scene") || !SCENE_ORDER.includes(v)) return false; u.scene = v; lab.view = null; return true; }
  if (k === "view") { const sc = VIEWS_OF[v]; if (!sc || (isLocked(u, "scene") && u.scene !== sc)) return false; u.scene = sc; lab.view = v; return true; }
  if (k === "next") {
    if (isLocked(u, "scene")) return false;
    const i = TAB_ORDER.findIndex(([sc, vv]) => sc === u.scene && vv === (lab.view || null)); const [sc, vv] = TAB_ORDER[(i + 1) % TAB_ORDER.length];
    u.scene = sc; lab.view = vv; return true;
  }
  if (k === "calm") { lab.calm = !lab.calm; return true; }
  if (k === "help") { const lv = +v; if (!canHelp || !canHelp(lv, "tab", u)) return false; u.help = lv; return true; }
  if (k === "reset") { resetScene(lab); return true; }
  if (u.scene === "pull") {
    if (k === "dist") { const d = u.dist; u.dist = clampDist(v === "x2" ? d * 2 : v === "half" ? d / 2 : v === "closer" ? d - 0.25 : v === "farther" ? d + 0.25 : +v); return true; }
    if (k === "pin") { addPin(lab); return true; }
    if (k === "why") { lab.whyCard = !lab.whyCard; return true; }
  }
  if (u.scene === "mass") {
    if (k === "mode") { lab.massMode = v === "B" ? "B" : "A"; return true; }
    massAct(lab, id); return true;
  }
  if (u.scene === "weigh") {
    const s = lab.s3;
    if (k === "who") return s3SetWho(lab, v);
    if (k === "unit") return s3SetUnit(lab, v);
    if (k === "wt") return s3SetWeight(lab, v, w);
    if (k === "world" && WORLD_NAME[v]) {
      u.world = v; lab.visited[v] = true;
      if (u.who === "robot") { s.seen.robot[v] = true; return true; }
      const c = padCenter(v); s.teleport = { x: c.x, z: c.z }; s3MoveTo(lab, c.x, c.z); return true;
    }
    if (k === "stepoff" && u.who !== "robot") {
      if (!s.on) return false; const c = padCenter(s.on); const z = c.z + S3_PAD.offZ; s.teleport = { x: c.x, z }; s3MoveTo(lab, c.x, z); return true;
    }
  }
  if (u.scene === "iss") {
    if (k === "alt") { u.alt = +v; lab.issStep = "ride"; return true; }
    if (k === "cut" && u.alt === 400) { lab.issStep = "cut"; return true; }
    if (k === "station" && lab.issStep === "cut") { lab.issStep = "station"; return true; }
  }
  if (u.scene === "well") {
    if (k === "obj" && OBJ_NAME[v]) { u.obj = v; if (v !== "sun") u.twin = false; lab.marbles = []; return true; }
    if (k === "twin") { if (u.obj !== "sun") return false; u.twin = !u.twin; lab.marbles = []; return true; }
    if (k === "speed" && SHEET.speeds[v]) { lab.speed = v; return true; }
    if (k === "flick") { launchMarble(lab); if (u.help >= 1) launchMarble(lab, lab.speed, { y: SHEET.startY * 2, ghost: true }); return true; }
    if (k === "clear") { lab.marbles = []; return true; }
    if (k === "wrong") { lab.wrongCard = !lab.wrongCard; return true; }
    if (k === "sort") return sortPick(lab, v, w);
    if (k === "sortclear") { lab.sortPicks = {}; return true; }
  }
  return false;
}
export function resetScene(lab) {
  const u = lab.url;
  if (u.scene === "pull") { u.dist = 1; lab.pins = []; lab.whyCard = false; }
  else if (u.scene === "mass") { lab.mA = 1; lab.mB = 1; lab.multB = { a: 1, b: 1 }; u.a = "earth"; u.b = "sun"; lab.massMode = "A"; }
  else if (u.scene === "weigh") {
    u.world = "earth"; lab.order = []; if (!isLocked(u, "predict")) delete lab.predict.weigh;
    const keep = lab.s3; lab.s3 = s3Fresh(u); lab.s3.wt = keep.wt; lab.s3.unit = keep.unit; lab.s3.teleport = { ...lab.s3.pos, home: true };   // the weight they typed stays; the headset walks you home
  }
  else if (u.scene === "iss") { u.alt = 0; lab.issStep = "ride"; }
  else { u.obj = "earth"; u.twin = false; lab.marbles = []; lab.speed = "medium"; lab.wrongCard = false; lab.sortPicks = {}; }
}
