// Ripple Tank Class Session adapter (the reference adapter). Syncs control INPUTS only: f, line, barrier, a, d, nodal,
// dipper positions s0x..s3y (SHARE_SCHEMA / toShare) and a run epoch. Slow motion is per-device and never synced. The grid, sponge, overlays and every Tesla-checked
// readout are computed locally on each device from those inputs, so the science stays in rt-model.js.
import { defineAdapter, watchByPolling } from "../../vr-mp/vr-mp-adapter.js"; // same URL vr-mp-session.js resolves: one module instance, one echo-guard flag
import { toShare, fromShare, sanitizeConfig, TANK_CM, SHARE_SCHEMA } from "../rt-model.js";

export const PRIVATE_KEYS = ["slow"]; // comfort setting: a teacher can never switch off slow motion on a student device (Tesla rule)
export const MP_KEYS = Object.keys(SHARE_SCHEMA).filter((k) => !PRIVATE_KEYS.includes(k)).concat(["epoch"]);
/** Classmate busts sit on this arc around the tank, 18 cm wider than the default, so none touch the lamp or the Readout board. */
export const PEER_RING = { r: 1.2, angScale: 1.08, shift: -0.03, rightShift: -0.1 }; // shift: the lamp is on the left; rightShift pulls the right seat left, into the gap between the Readout board and the Console
export const SUMMARY = [{ k: "f", label: "f", unit: "Hz" }, { k: "barrier", label: "wall" }, { k: "nodal", label: "nodal" }];

/** Adapter state: the share schema minus the private comfort keys, plus the run epoch. */
export function rippleState(st, epoch = 0) { const o = { ...toShare(st), epoch }; for (const k of PRIVATE_KEYS) delete o[k]; return o; }

/** Merge incoming inputs into the local config. Blocks stay local (Sandbox paint). Slow is ALWAYS the device's own
 *  choice, on screen and in the headset (Tesla comfort rule: every headset entry starts in Gentle, under 3 Hz), even if a
 *  payload that still carries "slow" arrives from an older client. */
export function mergeRemote(local, s, { H = TANK_CM * 0.7 } = {}) {
  const raw = fromShare(s), next = sanitizeConfig({ ...raw, blocks: local.blocks }, TANK_CM, H);
  if (!Object.keys(s).some((k) => /^s\dx$/.test(k))) next.sources = [];
  next.slow = !!local.slow;
  return next;
}

/** bridge: { sim, H(), configChanged(), refresh(), setLockedUI(on, reason), inVR(), anchor(), environment(), sceneStats() } */
export function createRippleAdapter(bridge) {
  let epoch = 0, locked = false;
  const getState = () => rippleState(bridge.sim.st, epoch);
  return defineAdapter({
    id: "ripple-tank", schema: 1,
    getState,
    applyState(s, { source = "peer", epoch: e } = {}) {
      bridge.sim.st = mergeRemote(bridge.sim.st, s, { H: bridge.H() });
      const ne = Number.isFinite(s.epoch) ? s.epoch : Number.isFinite(e) ? e : epoch;
      if (source === "fork" || ne !== epoch) { epoch = ne; bridge.sim.clearWater(); } // Run / Reset / snapshot: everyone restarts from still water
      bridge.configChanged(); bridge.refresh();
    },
    setLocked(on, reason) { locked = !!on; bridge.setLockedUI(locked, reason); },
    onControlChange: (cb) => watchByPolling(getState, cb, { ms: 250 }),
    peerRing: PEER_RING,
    keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, lockGroups: [], events: ["reset"],
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats(),
  });
}

/** Called by rt-ui.js only when the URL carries a class context (?board=, ?teacher=, ?mp=, ?mplocal=1). */
export async function startRippleMp(bridge) {
  const adapter = createRippleAdapter(bridge);
  const { bootClassSession } = await import("../../vr-mp/vr-mp-boot.js?v=20261212b");
  const boot = await bootClassSession(adapter, { moduleInfo: { moduleId: "ripple-tank", file: "study-ripple-tank.html", title: "Ripple Tank" }, applyPassthrough: (on) => bridge.applyPassthrough(on) });
  return { adapter, boot };
}
