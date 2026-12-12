// Stellar Life Cycle Class Session adapter. Syncs control INPUTS only: which life is running (screen, mass, skipped formation)
// and the timeline (stage si and fraction t at the last teacher action, playing, speed). Time runs on its own: t is an ANCHOR
// stamped with an epoch counter ep and a wall clock at, so a student lands where the teacher's clock is now and then runs
// alongside, with no frame by frame stream. Never synced: answers, H-R pins, mass guesses, predict mode, help level,
// the exit ticket and the card (all student work), Calm lines, narration and music, the camera.
import { defineAdapter, watchByPolling } from "../vr-mp/vr-mp-adapter.js"; // same URL vr-mp-session.js resolves: one module instance, one echo-guard flag
import { guardLockedState } from "../vr-mp/vr-mp-lab2.js?v=20261212d"; // Demo Lock state-revert guard (same URL the lab glue is loaded from: one instance)

export const SPEEDS = [0.5, 1, 2, 4];
export const MP_KEYS = ["screen", "mass", "skip", "si", "t", "playing", "speed", "ep", "at"];
export const PRIVATE_KEYS = ["answers", "pins", "massGuess", "predict", "help", "card", "ticket", "calm", "narration", "music"];
/** The stage floats 2.3 m ahead and the panel spawns 46 deg to the left, so the open sky is on the right: the first classmates
 * stand 2 m out at 22 and 42 deg right of the star (above the strip, which sits low under it), later ones further round,
 * then past the panel on the far left. Radians, positive to the right of the seat. */
export const PEER_RING = { r: 2.0, seats: [0.384, 0.733, 1.08, -1.75, 1.43, -2.18, 1.78, -2.6] };
export const SUMMARY = [{ k: "mass", label: "mass", unit: " Suns" }, { k: "si", label: "stage" }, { k: "speed", label: "speed", unit: "x" }];
export const MODULE_INFO = { moduleId: "stellar-life", file: "study-stellar-life.html", title: "Stellar Life Cycle" };
/** Catch-up past this many seconds is capped (a stale anchor from a long pause never fast-forwards a whole life). */
export const CATCH_UP_MAX_S = 600;

export function sanitizeSl(s, masses) {
  if (!s || typeof s !== "object") return null;
  const stage = s.screen === "stage" && typeof s.mass === "string" && (!masses || masses.includes(s.mass));
  return {
    screen: stage ? "stage" : "hub", mass: stage ? s.mass : "", skip: !!s.skip,
    si: Math.max(0, Math.min(40, Math.round(+s.si || 0))), t: Math.max(0, Math.min(1, +s.t || 0)),
    playing: s.playing !== false, speed: SPEEDS.includes(+s.speed) ? +s.speed : 1,
    ep: Math.max(0, Math.round(+s.ep || 0)), at: Number.isFinite(+s.at) ? +s.at : 0
  };
}
/** Seconds of teacher time since the anchor, as this device sees it (0 when paused). */
export function catchUp(s, now = Date.now()) {
  if (!s || !s.playing || !s.at) return 0;
  return Math.max(0, Math.min(CATCH_UP_MAX_S, (now - s.at) / 1000));
}

/**
 * bridge: { state() -> the MP_KEYS object, masses(), run() -> {screen, mass}, toHub(), startRun(mass, skip), jump(si, t, playing,
 * speed, secs), adopt(s), setLockedUI(on, reason), anchor(), environment(), sceneStats() }. adopt stores the remote anchor
 * so this device's getState equals it (the echo guard then sees no change).
 */
export function createSlAdapter(bridge) {
  const getState = () => bridge.state();
  return guardLockedState(defineAdapter({
    id: "stellar-life", schema: 1,
    getState,
    applyState(raw, { source = "peer" } = {}) {
      const s = sanitizeSl(raw, bridge.masses()); if (!s) return;
      const cur = getState(), run = bridge.run();
      if (s.screen === "hub") { if (run.screen === "stage") bridge.toHub(); bridge.adopt(s); return; }
      const fresh = run.screen !== "stage" || run.mass !== s.mass || cur.skip !== s.skip;
      if (fresh) bridge.startRun(s.mass, s.skip);
      if (fresh || s.ep !== cur.ep || source === "fork") bridge.jump(s.si, s.t, s.playing, s.speed, catchUp(s));
      else bridge.jump(null, null, s.playing, s.speed, 0);
      bridge.adopt(s);
    },
    setLocked(on, reason) { bridge.setLockedUI(!!on, reason || ""); },
    onControlChange: (cb) => watchByPolling(getState, cb, { ms: 250 }),
    peerRing: PEER_RING,
    keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, lockGroups: [], events: [],
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats()
  }));
}

/** Called only when the URL carries a class context (?board=, ?teacher=, ?mp=, ?mplocal=1). */
export async function startSlMp(bridge) {
  const { startLabMp, mountHost } = await import("../vr-mp/vr-mp-lab2.js?v=20261212d");
  return startLabMp(createSlAdapter(bridge), { moduleInfo: MODULE_INFO, applyPassthrough: (on) => bridge.applyPassthrough(on), host: mountHost(bridge.hostStyle || {}, [document.getElementById("slTop")]), controls: null, hdr: document.getElementById("slTop") });
}
