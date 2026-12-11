// Planet Forge state, lenses, Target-g Challenge, scene resolution and World Card. Pure, no DOM.
import { CONST, EXPORT, VALIDITY, CHALLENGE, LENSES, STORY_LENS, DEFAULT_LENS, DEFAULT_STYLE, RANGES, STAR_CLASSES,
  SURFACE_STYLES, RING_OPTIONS, MASS_TO_CLASS, VISUALS, ENV } from "./pf-config.js?v=20261211c";
import { environment, auOf, SURFACE_OF_LOOK } from "./pf-env.js?v=20261211c";
import { PALETTE } from "./pf-palette.js?v=20261211c";
import { derive, gravity, distance, sci, classLabel, trim } from "./pf-physics.js?v=20261211c";

const { G, M_EARTH, R_EARTH, M_SUN } = CONST;
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const num = (v) => (v == null || v === "" ? NaN : Number(v));

// ---- Settings from the URL (spec 12) ----
export function parseSettings(search = "") {
  const p = new URLSearchParams(search);
  const story = /^([a-z0-9-]+?)-\d{1,3}$/.exec(p.get("story") || "");
  let lens = p.get("lens");
  if (!LENSES[lens]) lens = (story && STORY_LENS[story[1]]) || DEFAULT_LENS;
  const L = LENSES[lens];
  const mode = p.get("mode") === "free" || p.get("mode") === "target" ? p.get("mode") : L.mode;
  const t = num(p.get("target"));
  const band = num(p.get("band"));
  return {
    lens, mode,
    units: p.get("units") === "si" || p.get("units") === "earth" ? p.get("units") : L.units,
    target: t > 0 ? t : L.target != null ? L.target : 54,
    band: band > 0 && band < 1 ? band : CHALLENGE.successBand,
    goals: p.get("target") ? null : L.goals || null,
    constraints: (p.get("constraints") || "").split(",").filter((id) => CHALLENGE.constraints.some((k) => k.id === id)).concat(p.get("constraints") ? [] : L.constraints || []),
    check: p.get("check") !== "0",
    prompt: L.prompt, guide: L.guide, lensLabel: L.label, start: L.start || null
  };
}

// ---- State ----
export function createState(settings = parseSettings("")) {
  const phys = { M: M_EARTH, R: R_EARTH, h: 0, altitudeOn: false };
  if (settings.start) Object.assign(phys, settings.start);
  else if (settings.mode === "target" && !settings.goals) { phys.M = 2 * M_EARTH; phys.R = 1.5 * R_EARTH; }
  return {
    phys, style: { ...DEFAULT_STYLE }, units: settings.units, mode: settings.mode,
    challenge: { target: settings.target, band: settings.band, constraints: [...settings.constraints], goals: settings.goals, check: settings.check },
    student: "", // the student's own name for the World Card (not styling, not physics)
    reached: [], // goal classes the student has made so far (D17 sequence)
    hand: null // { value }, cleared when M, R or h change
  };
}

// Physics setters clamp to the spec ranges and clear a submitted hand calculation (it no longer matches).
export function setPhys(state, patch) {
  const phys = { ...state.phys, ...patch };
  phys.M = clamp(phys.M, RANGES.M.min, RANGES.M.max);
  phys.R = clamp(phys.R, RANGES.R.min, RANGES.R.max);
  phys.h = clamp(phys.h || 0, 0, RANGES.h.max);
  const same = phys.M === state.phys.M && phys.R === state.phys.R && phys.h === state.phys.h && phys.altitudeOn === state.phys.altitudeOn;
  const cls = derive(phys).cls, id = cls.id;
  const goals = state.challenge.goals || [];
  const reached = goals.includes(id) && !state.reached.includes(id) ? [...state.reached, id] : state.reached;
  // Section 13.0: the style is the student's request and is never rewritten here. Effective values come from environment().
  return { ...state, phys, reached, hand: same ? state.hand : null };
}
// Student name for the World Card: trimmed of control characters and capped. Never touches physics or style.
export function setStudent(state, name) {
  const v = String(name == null ? "" : name).replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trimStart().slice(0, EXPORT.studentMax);
  return { ...state, student: v };
}
// Download file name: student-world-world-card.jpg, safe characters only.
export function exportFileName(state, format = "jpg") {
  const slug = (t) => String(t || "").trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
  const parts = [slug(state.student), slug(state.style.name) || "world"].filter(Boolean);
  return `${parts.join("-")}-world-card.${EXPORT[format].ext}`;
}
// D17 helper: keep the mass, squeeze R to just inside the Schwarzschild radius.
export function shrinkToBlackHole(state) {
  const rs = (2 * G * state.phys.M) / (CONST.c * CONST.c);
  return setPhys(state, { R: Math.max(RANGES.R.min, rs * 0.99) });
}

// Styling setters touch state.style only (spec 9: styling never changes physics).
export function setStyle(state, patch) {
  const s = { ...state.style, ...patch };
  // A disabled Surface or Atmosphere button is refused here too (13.0 item 3). An accepted request is stored as is.
  const env = environment(state.phys, state.style);
  if (patch.look !== undefined && !(env.surfaces[patch.look] && env.surfaces[patch.look].ok)) s.look = state.style.look;
  if (patch.atm !== undefined && !env.tiers[patch.atm]) s.atm = state.style.atm;
  if (!ENV.tiers.includes(s.atm)) s.atm = "Earth-like";
  s.name = String(s.name || "").slice(0, RANGES.nameMax);
  s.moons = clamp(Math.round(+s.moons || 0), 0, RANGES.moonsMax);
  if (!RING_OPTIONS.includes(s.rings)) s.rings = "none";
  if (!SURFACE_STYLES.includes(s.look)) s.look = "rocky";
  if (!STAR_CLASSES[s.star]) s.star = "G";
  s.distance = clamp(+s.distance, 0, 1);
  for (const k of ["surface", "glow", "bands"]) if (s[k] !== "auto" && !/^#[0-9a-f]{6}$/i.test(String(s[k]))) s[k] = "auto";
  return { ...state, style: s };
}

// What the page draws: the request with Section 13's effective look, rings and moons swapped in. Never stored.
export function effectiveStyle(style, env) {
  return { ...style, look: env.look || style.look, rings: env.ringsDraw, moons: env.moonsDraw, dustyRings: !!env.ringsDusty };
}
export const envOf = (state) => environment(state.phys, state.style);

// ---- Unit conversion ----
export const toEarthM = (kg) => kg / M_EARTH;
export const toEarthR = (m) => m / R_EARTH;
export const fromEarthM = (x) => x * M_EARTH;
export const fromEarthR = (x) => x * R_EARTH;
export function massText(M, units) { return units === "earth" ? `${sci(toEarthM(M))} M_Earth` : `${sci(M)} kg`; }
export function radiusText(R, units) { return units === "earth" ? `${sci(toEarthR(R))} R_Earth` : `${sci(R)} m`; }
export function lengthText(m) { return m >= 1000 ? `${sci(m / 1000)} km` : `${sci(m)} m`; }

// ---- Check My Hand Calculation (spec 7.2) ----
// The simulator g stays hidden until a hand value is submitted (when the check is on, in Target mode).
export function gHidden(state) {
  return state.mode === "target" && state.challenge.check && !state.challenge.goals && !state.hand;
}
export function submitHand(state, value) {
  const v = num(value);
  if (!(v > 0) || !isFinite(v)) return { ...state, hand: null };
  return { ...state, hand: { value: v } };
}
const near = (a, b, band) => b > 0 && Math.abs(a - b) / b <= band;
export function checkHand(phys, hand) {
  const sim = derive(phys).g;
  if (sim == null) return { sim: null, pct: null, ok: false, hint: VALIDITY.horizonText };
  const pct = ((hand - sim) / sim) * 100;
  const ok = near(hand, sim, CHALLENGE.handBand);
  return { sim, pct, ok, hint: ok ? "" : mistakeHint(phys, hand) };
}
// Common slips, checked against the student's own numbers.
export function mistakeHint(phys, hand) {
  const b = CHALLENGE.hintBand;
  const r = distance(phys);
  const { M, R, h, altitudeOn } = phys;
  if (altitudeOn && h > 0 && near(hand, gravity(M, h), b)) return "Did you use R + h instead of h?";
  if (altitudeOn && h > 0 && near(hand, gravity(M, R), b)) return "You found the surface value. Did you add h to R?";
  if (near(hand, (G * M) / r, b)) return "Did you square the radius?";
  if (near(hand, M / (r * r), b)) return "Did you multiply by G?";
  if (near(hand, gravity(M, r / 1000), b) || near(hand, gravity(M, r * 1000), b)) return "Check your units: is r in meters, not kilometers?";
  const ratio = Math.log10(hand / gravity(M, r));
  if (Math.abs(ratio - Math.round(ratio)) < 0.02 && Math.round(ratio) !== 0) return "Your digits match but the power of ten is off. Check the exponents.";
  return "Check each step: units in kg and m, r squared, and G = 6.67 x 10^-11.";
}

// ---- Target result (spec 7.2) ----
export function targetResult(state) {
  const d = derive(state.phys);
  const ch = state.challenge;
  const fails = [];
  for (const id of ch.constraints) {
    if (id === "no-star" && ["star", "black-hole", "brown-dwarf", "white-dwarf", "neutron-star"].includes(d.cls.id)) fails.push("It turned into a star or stellar remnant.");
    if (id === "denser-than-water" && !(d.rho > 1)) fails.push("It is not denser than water.");
    if (id === "rocky" && !["rocky-planet", "iron-rich"].includes(d.cls.id)) fails.push("It is not a rocky world.");
    if (id === "altitude-earth" && !(isEarth(state.phys) && state.phys.altitudeOn)) fails.push("Keep Earth's M and R and change only h.");
  }
  if (ch.goals) {
    const reached = ch.goals.filter((g) => state.reached.includes(g) || d.cls.id === g);
    const hit = reached.length === ch.goals.length;
    return { kind: "class", hit: hit && !fails.length, gOk: hit, reached, fails, d };
  }
  const t = CHALLENGE.targets.find((x) => x.g === ch.target);
  if (t && t.notEarth && isEarthish(state.phys)) fails.push("Use a mass and radius that are not Earth's.");
  if (d.g == null) return { kind: "g", hit: false, gOk: false, off: null, fails: [...fails, "There is no surface g inside the event horizon."], d };
  const gOk = near(d.g, ch.target, ch.band);
  const off = (d.g - ch.target) / ch.target;
  return { kind: "g", hit: gOk && !fails.length, gOk, off, fails, d };
}
export function isEarth(phys) { return Math.abs(phys.M / M_EARTH - 1) < 1e-6 && Math.abs(phys.R / R_EARTH - 1) < 1e-6; }
function isEarthish(phys) {
  const b = CHALLENGE.notEarthBand;
  return Math.abs(phys.M / M_EARTH - 1) <= b || Math.abs(phys.R / R_EARTH - 1) <= b;
}
// Match meter: lit blocks out of n, from how close g is to the target on a log scale.
export function matchBlocks(g, target, n = 12) {
  const err = Math.abs(Math.log10(g / target));
  return Math.max(0, Math.min(n, Math.round(n * (1 - err / 2))));
}

// ---- Scene resolution: what the canvas draws and which note shows (spec 9, 15.3) ----
// Every class draws its own object; the Look chips paint rocky planets only. Colors the student picked still apply to all.
export const RINGED_KINDS = ["rocky", "gas-giant", "ice-giant", "mini-neptune", "icy-world", "iron-rich", "brown-dwarf", "small-body", "loose-ice"]; // kinds that can wear rings and moons (13.0: ENVELOPE and SOLID worlds)
const KIND_OF = { "gas-giant": "gas-giant", "iron-rich": "iron-rich", "loose-ice": "loose-ice", "small-body": "small-body", "fluff": "fluff", "rocky-planet": "rocky" };
// What the picture draws for a class. Extremes, 6a and 6b draw themselves.
export function sceneKind(cls) {
  if (cls.extreme || cls.id === "unstable" || cls.id === "too-compressed") return cls.id;
  if (cls.id === "ice-world") return cls.variant === "mini-neptune" ? "mini-neptune" : cls.variant === "icy-world" ? "icy-world" : "ice-giant";
  return KIND_OF[cls.id] || "rocky";
}
export function resolveScene(cls, style) {
  const object = sceneKind(cls);
  if (cls.extreme) return { object, override: true, note: `Your numbers made a ${cls.label.toLowerCase()}, so the styling steps aside.` };
  if (object === "unstable" || object === "too-compressed") return { object, override: true, note: "Your numbers cannot stay as they are, so the picture shows what would happen instead of a planet." };
  return { object, override: false, note: "" };
}
// Colors for the scene: rocky planets use Leo's look ramps; every other kind has its own ramp (VISUALS), recolored by the student's picks.
export function scenePalette(scene, style) {
  // style here is the effective style: Section 13 has already picked a surface that can exist
  const lookDriven = scene.object === "rocky" || (scene.object === "icy-world" && style.look !== "icy");
  if (lookDriven) return stylePalette(style);
  const lumpy = scene.object === "small-body" || scene.object === "loose-ice";
  // small bodies take their colors from the effective surface: ice, bare rock, dust or lava (13.4 A: a comet's ice can boil off)
  const v = lumpy ? VISUALS[style.look === "icy" ? "loose-ice" : "small-body"] : VISUALS[scene.object] || VISUALS["ice-giant"];
  const autoRamp = lumpy && (style.look === "mixed" || style.look === "volcanic") ? PALETTE.style_ramps[style.look] : v.ramp;
  return {
    ramp: style.surface === "auto" ? autoRamp : rampFor(style.surface),
    accents: style.bands === "auto" ? v.accents || null : rampFor(style.bands),
    glow: style.glow === "auto" ? v.glow : style.glow,
    ring: PALETTE.ring_ramp, storm: v.storm || null, dust: v.dust || null, crack: v.crack || null
  };
}
export function ownStarClass(M) { return MASS_TO_CLASS.find((k) => M / M_SUN < k.below).cls; }

// ---- World Card (spec 10) ----
export function worldCard(state) {
  const d = derive(state.phys);
  const other = state.units === "earth" ? "si" : "earth";
  const hand = state.hand ? state.hand.value : null;
  const hidden = gHidden(state);
  const tr = state.mode === "target" ? targetResult(state) : null;
  const env = environment(state.phys, state.style, d.cls);
  const rows = [
    ["Designer", (state.student || "").trim() || "(write your name here)"],
    ["Planet name", state.style.name || "Unnamed world"],
    ["Mass M", `${massText(state.phys.M, state.units)} (${massText(state.phys.M, other)})`],
    ["Radius R", `${radiusText(state.phys.R, state.units)} (${radiusText(state.phys.R, other)})`]
  ];
  if (state.phys.altitudeOn) rows.push(["Altitude h", `${lengthText(state.phys.h)} (r = R + h = ${sci(d.r)} m)`]);
  rows.push(["My hand-calculated g", hand == null ? "not entered" : `${sci(hand)} m/s^2`]);
  rows.push([`Simulator ${d.label}`, hidden ? "hidden until I check my hand calculation"
    : d.g == null ? VALIDITY.horizonText
    : `${sci(d.g)} m/s^2 (${sci(d.gx)} x Earth)${d.validity === "newtonian" ? ", " + VALIDITY.newtonianTag : ""}`]);
  rows.push(["Bulk density", `${sci(d.rho)} g/cm^3 (${sci(d.rhoKg)} kg/m^3)`]);
  rows.push(["Object type", classLabel(d.cls) + (d.cls.note ? ` (${d.cls.note.replace(/\.$/, "")})` : "")]);
  rows.push(["Mode", state.mode === "target"
    ? `Target Challenge, ${state.challenge.goals ? "goals: " + state.challenge.goals.join(", ").replace(/-/g, " ") : "target g = " + sci(state.challenge.target) + " m/s^2"}${tr && tr.hit ? " (TARGET HIT)" : ""}`
    : "Free Build"]);
  rows.push(["Host star", `Class ${state.style.star}`]);
  rows.push(["Distance", env.kind === "NONPLANET" ? "steps aside" : `${trim(auOf(state.style.distance), 3)} AU (starlight ${sci(env.S)} x Earth's)`]);
  if (env.kind !== "NONPLANET") rows.push(["Temperature", `${Math.round(env.temp)} K (${Math.round(env.temp - 273.15)} C), ${env.vibe}${env.kind === "SOLID" ? "" : ", equilibrium"}`]);
  if (env.kind === "SOLID") rows.push(["Air and surface", `${env.atm}, ${env.retention.toLowerCase()}. ${SURFACE_OF_LOOK[env.look]} surface`]);
  else if (env.kind !== "NONPLANET") rows.push(["Air and surface", "Deep gas envelope, banded"]);
  const stamp = state.mode === "target" && tr && tr.hit ? "TARGET HIT" : d.cls.extreme ? "EXTREME STATE" : state.mode === "target" ? "TARGET CHALLENGE" : "FREE BUILD";
  return { rows, stamp, d, hidden };
}
export function worldCardText(state, reasoning = {}) {
  const { rows, stamp } = worldCard(state);
  const lines = ["PLANET FORGE // WORLD CARD", `[ ${stamp} ]`, ...rows.map(([k, v]) => `${k}: ${v}`)];
  lines.push(`Why did I choose these values? ${reasoning.why ? reasoning.why : "(on paper)"}`);
  lines.push(`What surprised me? ${reasoning.surprise ? reasoning.surprise : "(on paper)"}`);
  return lines.join("\n");
}

// Typed numbers: "5.97e24", "5.97 x 10^24", "5.97*10^24", "5.97 × 10^24", "6,380,000". NaN when unreadable.
export function parseNumber(str) {
  let s = String(str == null ? "" : str).trim().replace(/,/g, "").replace(/\u2212/g, "-").replace(/\s+/g, "");
  if (!s) return NaN;
  const m = /^([-+]?\d*\.?\d+)(?:(?:[x×*]10\^?)([-+]?\d+))?$/i.exec(s);
  if (m) return Number(m[2] != null ? `${m[1]}e${m[2]}` : m[1]);
  const p = /^10\^([-+]?\d+)$/.exec(s);
  if (p) return Number(`1e${p[1]}`);
  const n = Number(s);
  return isFinite(n) ? n : NaN;
}
// Log slider position 0..steps <-> value
export function logToPos(v, min, max, steps = 1000) { return Math.round(((Math.log10(v) - Math.log10(min)) / (Math.log10(max) - Math.log10(min))) * steps); }
export function posToLog(p, min, max, steps = 1000) { return 10 ** (Math.log10(min) + (p / steps) * (Math.log10(max) - Math.log10(min))); }

// ---- Style colors -> render palette (Leo's ramps). Never read by the physics. ----
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const rgbHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("").toUpperCase();
const mixHex = (a, b, t) => { const A = hexRgb(a), B = hexRgb(b); return rgbHex(A.map((v, i) => v + (B[i] - v) * t)); };
// A student preset is picked by its middle shade; any other color gets a 5-shade ramp built around it.
export function rampFor(hex) {
  const preset = Object.values(PALETTE.student_presets).find((r) => r[2].toUpperCase() === String(hex).toUpperCase());
  if (preset) return preset;
  const v = PALETTE.ui.void, w = "#FFFFFF";
  return [mixHex(v, hex, 0.22), mixHex(v, hex, 0.55), hex.toUpperCase(), mixHex(hex, w, 0.35), mixHex(hex, w, 0.72)];
}
export function stylePalette(style) {
  const look = style.look;
  return {
    ramp: style.surface === "auto" ? PALETTE.style_ramps[look] : rampFor(style.surface),
    accents: style.bands === "auto" ? null : rampFor(style.bands), // null = Leo's accent pixels from the texture
    glow: style.glow === "auto" ? PALETTE.style_glow[look] : style.glow,
    ring: PALETTE.ring_ramp
  };
}
