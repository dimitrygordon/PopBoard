// Planet Forge Class Session adapter. Syncs control INPUTS only: the physics inputs phys { M, R, h, altitudeOn }, the style
// (look, colours, moons, rings, star, distance, planet name), units, mode and the challenge settings. Never synced: student
// (NEVER: each student's own name on their World Card), reached (the goals that student has made), hand (their own hand
// calculation), and every derived output (g, density, class, escape speed, the voxel planet).
import { createLabAdapter, startLabMp, overlayHost, num, bool, oneOf } from "../vr-mp/vr-mp-lab.js";
import { RANGES, CHALLENGE, CLASSES, SURFACE_STYLES, RING_OPTIONS, STAR_CLASSES, ENV } from "./pf-config.js?v=20261211c";
import { setPhys } from "./pf-model.js?v=20261211c";

export const MP_KEYS = ["phys", "style", "units", "mode", "challenge"];
export const PRIVATE_KEYS = ["student", "reached", "hand"];
/** Classmates stand beyond the planet, either side, clear of the console (right) and the host star. */
export const PEER_RING = { r: 1.45, angScale: 1.35, shift: 0, rightShift: -0.3, pill: { scale: 1.4 } }; // outside the widest ring style, the right seat pulled in off the console
export const SUMMARY = [{ k: "mode", label: "mode" }, { k: "units", label: "units" }];

export function forgeState(S) {
  return { phys: { M: S.phys.M, R: S.phys.R, h: S.phys.h, altitudeOn: !!S.phys.altitudeOn }, style: { ...S.style }, units: S.units, mode: S.mode, challenge: JSON.parse(JSON.stringify(S.challenge)) };
}
const CONS_IDS = CHALLENGE.constraints.map((k) => k.id);
const GOAL_IDS = CLASSES.map((k) => k.id);
const TARGET_MAX = 1e6; // m/s^2, far above any teacher target (the largest preset is 54)
const clean = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
/** Sanitize a payload into the next state. Physics goes through setPhys (clamps, keeps my own goals reached and hand logic). */
export function applyForge(S, s) {
  const p = clean(s.phys);
  let next = setPhys(S, { M: num(p.M, RANGES.M.min, RANGES.M.max, S.phys.M), R: num(p.R, RANGES.R.min, RANGES.R.max, S.phys.R), h: num(p.h, 0, RANGES.h.max, S.phys.h), altitudeOn: bool(p.altitudeOn, S.phys.altitudeOn) });
  // style: every field checked against the lab's own allowlists (setStyle rules); an invalid value keeps the current one
  const st = { ...S.style };
  for (const [k, v] of Object.entries(clean(s.style))) {
    if (k === "look") st.look = oneOf(v, SURFACE_STYLES, st.look);
    else if (k === "star") st.star = typeof v === "string" && Object.hasOwn(STAR_CLASSES, v) ? v : st.star;
    else if (k === "atm") st.atm = oneOf(v, ENV.tiers, st.atm);
    else if (k === "rings") st.rings = oneOf(v, RING_OPTIONS, st.rings);
    else if (k === "distance") st.distance = num(v, 0, 1, st.distance);
    else if (k === "moons") { if (Number.isFinite(Number(v)) && v !== null && v !== "") st.moons = Math.min(RANGES.moonsMax, Math.max(0, Math.round(Number(v)))); }
    else if (k === "name") { if (typeof v === "string") st.name = v.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, RANGES.nameMax); }
    else if (["surface", "glow", "bands"].includes(k)) { if (v === "auto" || (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v))) st[k] = v; }
  }
  // challenge: target > 0, band 0..1, known constraint and goal ids only, check boolean; anything else keeps the current value
  const ch = clean(s.challenge), c = { ...S.challenge };
  if ("target" in ch && Number.isFinite(Number(ch.target)) && Number(ch.target) > 0 && typeof ch.target !== "boolean") c.target = Math.min(Number(ch.target), TARGET_MAX);
  if ("band" in ch && typeof ch.band === "number" && Number.isFinite(ch.band)) c.band = Math.min(1, Math.max(0, ch.band));
  if (Array.isArray(ch.constraints)) c.constraints = [...new Set(ch.constraints.filter((x) => typeof x === "string" && CONS_IDS.includes(x)))].slice(0, 8);
  if (ch.goals === null) c.goals = null;
  else if (Array.isArray(ch.goals)) { const g = [...new Set(ch.goals.filter((x) => typeof x === "string" && GOAL_IDS.includes(x)))]; if (g.length) c.goals = g; }
  if (typeof ch.check === "boolean") c.check = ch.check;
  next = { ...next, style: { ...S.style, ...st }, units: oneOf(s.units, ["si", "earth"], S.units), mode: oneOf(s.mode, ["free", "target"], S.mode), challenge: c };
  return next; // student, reached and hand are carried over from S untouched
}
export function createForgeAdapter(bridge) {
  return createLabAdapter({
    id: "planet-forge", keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, peerRing: PEER_RING,
    read: () => forgeState(bridge.state()),
    write(s) { bridge.apply(applyForge(bridge.state(), s)); },
    lock: (on, reason) => bridge.lock(on, reason), toast: (m) => bridge.toast(m),
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats()
  });
}
export async function startForgeMp(bridge, { hdr, stage } = {}) {
  const adapter = createForgeAdapter(bridge);
  const boot = await startLabMp(adapter, { moduleInfo: { moduleId: "planet-forge", file: "study-planet-forge.html", title: "Planet Forge" }, host: overlayHost(stage), hdr, applyPassthrough: () => bridge.applyPassthrough() });
  return { adapter, boot };
}
