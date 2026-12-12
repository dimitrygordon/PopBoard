// Gravity Well Class Session adapter. Syncs control INPUTS only: the sun (which one, and its squeeze nudge on the mass),
// the equal-time wedges toggle, and the Reset button as an event counter. Never synced: marbles, trails, wedge shapes and the
// sheet depth (sim output), what anyone is holding, pause, calm, chimes (audio), turn and the camera.
import { createLabAdapter, startLabMp, overlayHost, num, bool, oneOf } from "../vr-mp/vr-mp-lab.js";
import { SUN_ORDER, NUDGE } from "./gw-config.js";

export const MP_KEYS = ["sun", "nudge", "wedges", "resets"];
export const PRIVATE_KEYS = ["paused", "held", "calm", "sound", "turn"];
/** Classmates stand beyond the sheet rim, either side, clear of the sun stand and the marble tray. */
export const PEER_RING = { r: 1.45, angScale: 1.2, shift: 0, rightShift: 0 };
export const MP_HUD_POSE = { pos: [0, 1.68, -1.15], yaw: 0, pitch: -0.05 }; // top centre, between the two classmates, above the sheet: always in view, clear of the sun stand (right)
export const SUMMARY = [{ k: "sun", label: "sun" }, { k: "wedges", label: "wedges" }];
const cnt = (v, d) => (Number.isInteger(v) && v >= 0 && v < 1e9 ? v : d);

export function wellState(S, ev) { return { sun: S.sun.id, nudge: +S.sun.nudge.toFixed(3), wedges: !!S.wedgesOn, resets: ev.resets }; }
export function applyWell(bridge, s, seen) {
  const { S, P, mpEvents: ev } = bridge;
  const id = oneOf(s.sun, SUN_ORDER, S.sun.id);
  if (id !== S.sun.id) bridge.act("sun:" + id);
  S.sun.nudge = num(s.nudge, NUDGE.min, NUDGE.max, S.sun.nudge);
  const w = bool(s.wedges, S.wedgesOn); if (w !== S.wedgesOn) bridge.act("wedges");
  const r = cnt(s.resets, ev.resets); if (seen != null && r > seen) bridge.act("reset");
  ev.resets = r; bridge.syncUrl();
  return r;
}
/** The page HUD sits under the top bar; the ?xrsim=1 headset preview shows the in-scene strip instead. */
function mpHost(stage) { const h = overlayHost(stage, { top: "64px", z: 40 }); if (h && document.body.classList.contains("gw-xrsim")) h.style.display = "none"; return h; }
export function createWellAdapter(bridge) {
  let seen = null;
  return createLabAdapter({
    id: "gravity-well", keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, peerRing: PEER_RING, events: ["resets"],
    read: () => wellState(bridge.S, bridge.mpEvents),
    write(s) { seen = applyWell(bridge, s, seen); bridge.refresh(); },
    lock: (on, reason) => bridge.lock(on, reason), toast: (m) => bridge.toast(m),
    anchor: () => bridge.anchor(), environment: () => bridge.env(), sceneStats: () => bridge.sceneStats()
  });
}
export async function startWellMp(bridge, { hdr, controls, stage } = {}) {
  const adapter = createWellAdapter(bridge);
  const boot = await startLabMp(adapter, { moduleInfo: { moduleId: "gravity-well", file: "study-gravity-well.html", title: "Gravity Well" }, host: mpHost(stage), hdr, controls, applyPassthrough: () => bridge.applyPassthrough() });
  return { adapter, boot };
}
