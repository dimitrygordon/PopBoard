// Planet Forge Class Session adapter. Syncs control INPUTS only: the physics inputs phys { M, R, h, altitudeOn }, the style
// (look, colours, moons, rings, star, distance, planet name), units, mode and the challenge settings. Never synced: student
// (NEVER: each student's own name on their World Card), reached (the goals that student has made), hand (their own hand
// calculation), and every derived output (g, density, class, escape speed, the voxel planet).
import { createLabAdapter, startLabMp, overlayHost, num, bool, oneOf } from "../vr-mp/vr-mp-lab.js";
import { RANGES } from "./pf-config.js?v=20261211c";
import { setPhys } from "./pf-model.js?v=20261211c";

export const MP_KEYS = ["phys", "style", "units", "mode", "challenge"];
export const PRIVATE_KEYS = ["student", "reached", "hand"];
/** Classmates stand beyond the planet, either side, clear of the console (right) and the host star. */
export const PEER_RING = { r: 1.45, angScale: 1.35, shift: 0, rightShift: -0.3, pill: { scale: 1.4 } }; // outside the widest ring style, the right seat pulled in off the console
export const SUMMARY = [{ k: "mode", label: "mode" }, { k: "units", label: "units" }];

export function forgeState(S) {
  return { phys: { M: S.phys.M, R: S.phys.R, h: S.phys.h, altitudeOn: !!S.phys.altitudeOn }, style: { ...S.style }, units: S.units, mode: S.mode, challenge: JSON.parse(JSON.stringify(S.challenge)) };
}
const clean = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
/** Sanitize a payload into the next state. Physics goes through setPhys (clamps, keeps my own goals reached and hand logic). */
export function applyForge(S, s) {
  const p = clean(s.phys);
  let next = setPhys(S, { M: num(p.M, RANGES.M.min, RANGES.M.max, S.phys.M), R: num(p.R, RANGES.R.min, RANGES.R.max, S.phys.R), h: num(p.h, 0, RANGES.h.max, S.phys.h), altitudeOn: bool(p.altitudeOn, S.phys.altitudeOn) });
  const st = {}; for (const [k, v] of Object.entries(clean(s.style))) if (k in S.style && (typeof v === typeof S.style[k] || v === null)) st[k] = typeof v === "string" ? v.slice(0, 64) : v;
  const ch = clean(s.challenge), c = { ...S.challenge };
  for (const k of Object.keys(c)) if (k in ch) c[k] = ch[k];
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
