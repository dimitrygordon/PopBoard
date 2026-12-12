// Spaceships Class Session adapter. Syncs control INPUTS only: the craft on show, the spin time scale (1x/10x/30x/60x) and
// the model's turn about the vertical (yaw, radians from its rest pose). Never synced: real size or classroom size, Closer and
// Farther, the user's scale pinch and any tilt from a grip turn, the page camera orbit, AR, the help text. Those are each
// viewer's own view.
import { defineAdapter, watchByPolling } from "../vr-mp/vr-mp-adapter.js"; // same URL vr-mp-session.js resolves: one module instance, one echo-guard flag
import { guardLockedState } from "../vr-mp/vr-mp-lab2.js?v=20261212d"; // Demo Lock state-revert guard (same URL the lab glue is loaded from: one instance)

export const TIME_SCALES = [1, 10, 30, 60];
export const MP_KEYS = ["craft", "ts", "yaw"];
export const PRIVATE_KEYS = ["real", "distance", "scale", "tilt", "orbit"];
/** Seated at the viewer: the arc is centred 1.48 m ahead (ahead), so the first two classmates sit about 38 deg left and right of
 * the seat, about 2.3 m out, outside the craft: inside the view, beside the craft, clear of the panel and the strip below it. */
export const PEER_RING = { r: 1.5, angScale: 1.75, shift: 0, rightShift: 0, ahead: 1.48 };
export const SUMMARY = [{ k: "craft", label: "craft" }, { k: "ts", label: "speed", unit: "x" }];
export const MODULE_INFO = { moduleId: "spaceships", file: "study-spaceship.html", title: "Spaceships" };

const TAU = Math.PI * 2;
/** Wraps an angle into [-pi, pi) and rounds it to 0.01 rad so a resting model does not chatter on the wire. */
export function wrapYaw(y) {
  let v = Number(y); if (!Number.isFinite(v)) return 0;
  v = ((v + Math.PI) % TAU + TAU) % TAU - Math.PI;
  return Math.round(v * 100) / 100 || 0;
}
export function sanitizeSs(s, cur, craftIds) {
  const out = { ...cur };
  if (s && typeof s.craft === "string" && (!craftIds || craftIds.includes(s.craft))) out.craft = s.craft;
  if (s && TIME_SCALES.includes(Number(s.ts))) out.ts = Number(s.ts);
  if (s && s.yaw !== undefined && Number.isFinite(Number(s.yaw))) out.yaw = wrapYaw(s.yaw);
  return out;
}

/** bridge: { state() -> {craft, ts, yaw}, craftIds(), apply(next, prev), setLockedUI(on, reason), anchor(), environment(), sceneStats() } */
export function createSsAdapter(bridge) {
  const getState = () => { const s = bridge.state(); return { craft: s.craft, ts: s.ts, yaw: wrapYaw(s.yaw) }; };
  return guardLockedState(defineAdapter({
    id: "spaceships", schema: 1,
    getState,
    applyState(s) { const cur = getState(); const n = sanitizeSs(s, cur, bridge.craftIds()); if (n.craft !== cur.craft || n.ts !== cur.ts || n.yaw !== cur.yaw) bridge.apply(n, cur); },
    setLocked(on, reason) { bridge.setLockedUI(!!on, reason || ""); },
    onControlChange: (cb) => watchByPolling(getState, cb, { ms: 250 }),
    peerRing: PEER_RING,
    keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, lockGroups: [], events: [],
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats()
  }));
}

/** Called only when the URL carries a class context (?board=, ?teacher=, ?mp=, ?mplocal=1). */
export async function startSsMp(bridge) {
  const { startLabMp, mountHost } = await import("../vr-mp/vr-mp-lab2.js?v=20261212d");
  return startLabMp(createSsAdapter(bridge), { moduleInfo: MODULE_INFO, applyPassthrough: (on) => bridge.applyPassthrough(on), host: mountHost({}, [document.querySelector("header.hud")]), controls: document.getElementById("speedRow"), hdr: document.querySelector("header.hud") });
}
