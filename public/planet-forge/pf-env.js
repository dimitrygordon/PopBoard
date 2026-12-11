// Planet Forge Section 13: planetary environment and auto-constraints. Pure, no DOM.
// Line-for-line port of section13.py (Tesla, docs/planet-forge-science.md section 13). Numbers live in pf-config.js (ENV).
// One direction only: class -> T_eq -> retention -> effective Atmosphere -> T_surf -> effective Surface -> Rings, Moons,
// tidal lock and visual cues. Nothing later feeds back. The student's choices come in as the request and are never written.
import { ENV, CONST, LOOK_LABELS } from "./pf-config.js?v=20261211c";
import { classify } from "./pf-physics.js?v=20261211c";

const { G } = CONST;
const TIERS = ENV.tiers;
export const SURFACES = ["Ice", "Oceanic", "Rocky", "Desert", "Lava", "Gas Banded"];
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round = (x, n) => Math.round(x * 10 ** n) / 10 ** n;

// ---- object kinds (13.0 table) from the Section 4 class ----
const NONPLANET = ["black-hole", "neutron-star", "white-dwarf", "star", "unstable", "too-compressed"];
export function kindOf(cls) {
  if (NONPLANET.includes(cls.id)) return "NONPLANET";
  if (cls.id === "fluff") return "FLUFF";
  if (cls.id === "brown-dwarf" || cls.id === "gas-giant") return "ENVELOPE";
  if (cls.id === "ice-world") return cls.variant === "icy-world" ? "SOLID" : "ENVELOPE";
  return "SOLID";
}
// small_icy: Very loose ice ball (9d) and Asteroid/comet/dwarf planet (12).
// icy_class: section13.py tests `"icy world" in label`, and every row 9 label is "Ice giant / icy world (...)", so ice
// giants and mini-Neptunes count as icy too (mu = 4e9 Pa in t_lock). The doc text says 9c, 9d and 12 only; the code
// is matched here and the difference is flagged for Tesla. It only changes t_lock for ENVELOPE row 9 worlds.
export const smallIcy = (cls) => cls.id === "loose-ice" || cls.id === "small-body";
export const icyClass = (cls) => smallIcy(cls) || cls.id === "ice-world";

// ---- 13.1 / 13.2 ----
export function sEff(kind, teff) {
  const K = ENV.kopparapu, T = clamp(teff, K.teffMin, K.teffMax) - K.teffRef;
  const [s0, a, b, c, d] = K[kind];
  return s0 + a * T + b * T ** 2 + c * T ** 3 + d * T ** 4;
}
export function tEq(L, dAU) {
  return ((L * ENV.L_SUN * (1 - ENV.albedo)) / (16 * Math.PI * ENV.SIGMA * (dAU * ENV.AU) ** 2)) ** 0.25;
}
export function greenhouse(tier, S, Teq, sRun, sMg) {
  const g = ENV.greenhouse;
  if (tier === "None") return [Teq, ""];
  if (tier === "Thin") return [Teq + g.thin, ""];
  if (S >= sRun) return [Teq + g.runaway, "runaway"];
  if (S >= sMg) return [Math.max(Teq + (tier === "Earth-like" ? g.earth : g.thickBand), g.floor), ""];
  return [Teq + (tier === "Earth-like" ? g.earth : g.thickCold), "cold"];
}
export function dayNight(Teq, eps, dT) {
  const Td = Teq * Math.SQRT2 * (2 / 3 - (5 * eps) / 12) ** 0.25;
  const Tn = Math.max(Teq * eps ** 0.25, ENV.nightFloor);
  return [Td + dT, Tn + dT];
}
const rgbOf = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const hexOf = (v) => "#" + v.map((x) => x.toString(16).toUpperCase().padStart(2, "0")).join("");
// 8-stop thermal tint: [hex, alpha]. Stops with alpha 0 borrow the neighbor's color so only alpha fades.
export function tint(T) {
  const R = ENV.ramp;
  if (T <= R[0][0]) return [R[0][1], R[0][2]];
  if (T >= R[R.length - 1][0]) return [R[R.length - 1][1], R[R.length - 1][2]];
  for (let i = 0; i < R.length - 1; i++) {
    const [t0, c0, a0] = R[i], [t1, c1, a1] = R[i + 1];
    if (t0 <= T && T <= t1) {
      const f = (T - t0) / (t1 - t0);
      let r0 = rgbOf(c0), r1 = rgbOf(c1);
      if (a0 === 0) r0 = r1;
      if (a1 === 0) r1 = r0;
      return [hexOf(r0.map((x, k) => Math.round(x + (r1[k] - x) * f))), round(a0 + (a1 - a0) * f, 3)];
    }
  }
  return [R[0][1], 0];
}
export function vibeOf(T) { return ENV.vibes.find((v) => T < v.below).id; }

// ---- 13.3 retention ----
export const vesc = (M, R) => Math.sqrt((2 * G * M) / R);
export const shoreline = (S, v) => S / (ENV.shoreline.s0 * (v / ENV.shoreline.v0) ** 4);
export const retention = (q) => (q < ENV.shoreline.retained ? "Retained" : q < ENV.shoreline.stripped ? "Actively stripping" : "Stripped");

// ---- 13.4 couplings ----
export function hillOk(M, MsKg, dAU, R) {
  const RH = dAU * ENV.AU * (M / (3 * MsKg)) ** (1 / 3);
  return [RH >= ENV.hill * R, RH];
}
export function tLockYr(M, R, dAU, MsKg, icy) {
  const mu = icy ? ENV.lock.muIce : ENV.lock.muRock;
  return ((6 * (dAU * ENV.AU) ** 6 * R * mu) / (M * MsKg ** 2)) * 1e10;
}

// Distance slider position (0..1) <-> AU on the log scale.
export function auOf(pos) { const D = ENV.distance; return 10 ** (Math.log10(D.minAU) + clamp(pos, 0, 1) * (Math.log10(D.maxAU) - Math.log10(D.minAU))); }
export function posOf(au) { const D = ENV.distance; return (Math.log10(au) - Math.log10(D.minAU)) / (Math.log10(D.maxAU) - Math.log10(D.minAU)); }

// The whole pass. req = { star, dAU, atm, surf, rings (bool), moons (count), Lstar?, Mstar?, teff? }.
// Returns the effective values and cues; keys follow section13.py (camelCase where Python used snake_case).
export function evaluate(M, R, req = {}, cls = classify({ M, R })) {
  const star = ENV.stars[req.star] ? req.star : "G";
  const base = ENV.stars[star];
  const ls = req.Lstar != null ? req.Lstar : base.L, ms = req.Mstar != null ? req.Mstar : base.M, tf = req.teff != null ? req.teff : base.Teff;
  const dAU = req.dAU != null ? req.dAU : 1, atm = TIERS.includes(req.atm) ? req.atm : "None", surf = req.surf || "Rocky";
  const rings = !!req.rings, moons = req.moons | 0;
  const MsKg = ms * ENV.M_SUN;
  const kind = kindOf(cls);
  const out = { cls, kind, star, dAU };
  if (kind === "NONPLANET") return Object.assign(out, { atm: "disabled", surface: "disabled", rings: "disabled", moons: "disabled", tint: null });
  const S = ls / dAU ** 2, Teq = tEq(ls, dAU), v = vesc(M, R);
  Object.assign(out, { S, Teq, vesc: v });
  const sRun = sEff("run", tf), sMg = sEff("maxgh", tf);
  const icy = icyClass(cls);
  const [hok, RH] = hillOk(M, MsKg, dAU, R);
  const tl = tLockYr(M, R, dAU, MsKg, icy), locked = tl < ENV.lock.years;
  Object.assign(out, { rhOverR: RH / R, tLock: tl, locked, sRun, sMg });
  if (kind === "FLUFF") return Object.assign(out, { atm: "locked envelope", surface: "Gas Banded", rings: "disabled", moons: "disabled", tint: null });
  const ringState = !rings ? "off" : !hok ? "none (hill)" : Teq <= ENV.iceLineT ? "icy" : Teq <= ENV.ringDustT ? "dusty" : "sublimated away";
  const moonState = moons === 0 ? "off" : !hok ? "disabled (hill)" : locked ? "disabled (tidal lock)" : "enabled";
  Object.assign(out, { rings: ringState, moons: moonState });
  if (kind === "ENVELOPE") {
    const [Td, Tn] = dayNight(Teq, ENV.eps.envelope, 0);
    const hot = Teq >= ENV.ultraHotT ? "ultra-hot" : Teq >= ENV.hotJupiterT ? "hot Jupiter" : "no";
    const tail = Teq >= ENV.hotJupiterT ? clamp((Teq - ENV.hotJupiterT) / ENV.outflowSpan, 0, 1) : 0;
    return Object.assign(out, { atm: "locked envelope", surface: "Gas Banded", Tsurf: Teq, hot, tail: round(tail, 2),
      tint: cls.id === "brown-dwarf" ? null : tint(Teq), dayNight: locked ? [Td, Tn] : null });
  }
  // SOLID
  const q = shoreline(S, v), state = retention(q);
  const effAtm = TIERS[Math.min(TIERS.indexOf(atm), ENV.maxTier[state])];
  const [Tsurf, gh] = greenhouse(effAtm, S, Teq, sRun, sMg);
  const small = smallIcy(cls);
  const iceLim = small ? ENV.smallIceT : ENV.freezeT;
  const thick = effAtm === "Earth-like" || effAtm === "Thick";
  const oceanOk = thick && ENV.freezeT <= Tsurf && Tsurf <= ENV.boilT && gh === "";
  let allowed;
  if (Tsurf >= ENV.lavaT) allowed = ["Lava"];
  else {
    allowed = ["Rocky", "Desert"];
    if (Tsurf < iceLim) allowed.push("Ice");
    if (oceanOk) allowed.push("Oceanic");
  }
  let def;
  if (Tsurf >= ENV.lavaT) def = "Lava";
  else if (oceanOk) def = "Oceanic";
  else if (Tsurf < ENV.deepColdT || (icy && Tsurf < iceLim) || (thick && Tsurf < ENV.freezeT)) def = "Ice";
  else def = effAtm !== "None" ? "Desert" : "Rocky";
  if (!allowed.includes(def)) throw new Error(`default ${def} not in ${allowed}`);
  const effSurf = allowed.includes(surf) ? surf : def;
  const [Td, Tn] = dayNight(Teq, ENV.eps[effAtm], Tsurf - Teq);
  const cue = locked ? { Tday: Td, Tnight: Tn, contrast: Td - Tn, daysideLava: Td >= ENV.lavaT } : null;
  let coma = null;
  if ((small || (cls.id === "ice-world" && cls.variant === "icy-world" && state === "Stripped")) && effSurf === "Ice" && ENV.iceLineT <= Teq && Teq < ENV.smallIceT)
    coma = round(Math.min(1, (Teq - ENV.iceLineT) / ENV.comaSpan), 2);
  const tail = state === "Actively stripping" ? round(Math.min(1, Math.log(q / ENV.shoreline.retained) / Math.log(4)), 2) : 0;
  return Object.assign(out, { q, retention: state, atm: effAtm, atmAllowed: TIERS.slice(0, ENV.maxTier[state] + 1), Tsurf, gh: gh || "-",
    allowed: [...allowed].sort(), default: def, surface: effSurf, tail, coma, tint: tint(Tsurf), cue,
    rings: ringState === "dusty" ? "dusty" : ringState });
}

// ---- the page's view of Section 13: request (style) in, effective controls and cues out ----
// Look ids key Leo's art; the student reads Section 13 names. One map, both directions.
export const SURFACE_OF_LOOK = LOOK_LABELS;
export const LOOK_OF_SURFACE = Object.fromEntries(Object.entries(SURFACE_OF_LOOK).map(([k, v]) => [v, k]));
export const requestOf = (style) => ({ star: style.star, dAU: auOf(style.distance), atm: style.atm, surf: SURFACE_OF_LOOK[style.look] || "Rocky", rings: style.rings !== "none", moons: style.moons });

// Everything the UI and renderer need: effective look, rings, moons, enabled options and their reasons.
export function environment(phys, style, cls = classify(phys)) {
  const e = evaluate(phys.M, phys.R, requestOf(style), cls);
  const T = () => (e.kind === "SOLID" ? e.Tsurf : e.Teq);
  const look = e.kind === "SOLID" ? LOOK_OF_SURFACE[e.surface] : e.kind === "ENVELOPE" || e.kind === "FLUFF" ? "gaseous" : null;
  // which surface buttons are enabled (by look id), with the reason a disabled one gives
  const surfaces = {};
  for (const [lk, name] of Object.entries(SURFACE_OF_LOOK)) {
    let ok = false, why = "";
    if (e.kind === "NONPLANET") why = "nonplanet";
    else if (e.kind !== "SOLID") { ok = name === "Gas Banded"; why = ok ? "" : "envelope"; }
    else { ok = e.allowed.includes(name); why = ok ? "" : e.Tsurf >= ENV.lavaT ? "molten" : name; }
    surfaces[lk] = { ok, why };
  }
  const tiers = Object.fromEntries(TIERS.map((t) => [t, e.kind === "SOLID" && e.atmAllowed.includes(t)]));
  const ringsOn = e.rings === "icy" || e.rings === "dusty";
  // controls that can be used at all; a blocked request keeps its value and returns when the world allows it
  const ringCtl = e.kind === "SOLID" || e.kind === "ENVELOPE";
  const hok = ringCtl && e.rhOverR >= ENV.hill;
  const ringsWhy = !ringCtl ? "" : !hok ? "hill" : e.Teq > ENV.ringDustT ? "gone" : e.Teq > ENV.iceLineT ? "dusty" : "";
  const moonsWhy = !ringCtl ? "" : !hok ? "hill" : e.locked ? "lock" : "";
  const temp = e.kind === "NONPLANET" ? null : T();
  return {
    ...e, look, surfaces, tiers, temp, vibe: temp == null ? null : vibeOf(temp),
    ringsDraw: ringsOn ? style.rings : "none", ringsDusty: e.rings === "dusty", ringsWhy, ringCtl: ringCtl && ringsWhy !== "hill" && ringsWhy !== "gone",
    moonsDraw: e.moons === "enabled" ? style.moons : 0, moonsWhy, moonCtl: ringCtl && !moonsWhy,
    starCtl: e.kind !== "NONPLANET"
  };
}
