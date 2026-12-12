// Moving-Front Tank Class Session adapter. Syncs control INPUTS only: model (cold or warm), temperature difference dT, valve
// inflow Q, port mixing, playback speed, vertical exaggeration, the valve's open or shut state and a run epoch (Reset, Replay
// and a model change restart every tank from full). Never synced: the student's own prediction (pred, judged), whether they
// have turned the handle yet (valveUsed) and the label toggle. Every readout, the front, the plume and the graph are computed
// locally from those inputs by mft-model.js, so the Tesla-checked science stays in one place.
import { defineAdapter, watchByPolling } from "../vr-mp/vr-mp-adapter.js"; // same URL vr-mp-session.js resolves: one module instance, one echo-guard flag
import { DT_RANGE, Q_RANGE, MIX_RANGE } from "./mft-model.js?v=20261209a";

export const SPEEDS = [1, 2, 4, 8];
export const EXAGS = [1, 3, 5];
export const MP_KEYS = ["mode", "dT", "Q", "mix", "speed", "exag", "open", "epoch"];
export const PRIVATE_KEYS = ["pred", "judged", "valveUsed", "labels", "stage"]; // student work and personal view: never leave the device
/** Classmates stand at the table's two ends first (86 deg), then on the viewer's side; the far-side seats (52 deg) stand
 * 1.9 m out, behind the caption board and the reservoir rather than in them. */
export const PEER_RING = { r: 1.9, angScale: 2.0, shift: 0, rightShift: 0 };
export const SUMMARY = [{ k: "mode", label: "model" }, { k: "dT", label: "dT", unit: "C" }, { k: "Q", label: "Q", unit: "L/s" }];
export const MODULE_INFO = { moduleId: "moving-front-tank", file: "study-moving-front-tank.html", title: "Moving-Front Tank" };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== "" ? +v : d);

/** Adapter state from the page state and the current run. */
export function mftState(st, run, epoch = 0) {
  return { mode: st.mode, dT: st.dT, Q: st.Q, mix: st.mix, speed: st.speed, exag: st.exag, open: !!(run && run.open), epoch };
}
/** Clamp an incoming payload to the lab's own ranges (anything missing keeps the local value). */
export function sanitizeMft(s, cur) {
  const o = s || {};
  return {
    mode: o.mode === "warm" || o.mode === "cold" ? o.mode : cur.mode,
    dT: Math.round(clamp(num(o.dT, cur.dT), DT_RANGE.min, DT_RANGE.max)),
    Q: +clamp(num(o.Q, cur.Q), Q_RANGE.min, Q_RANGE.max).toFixed(2),
    mix: +clamp(num(o.mix, cur.mix), MIX_RANGE.min, MIX_RANGE.max).toFixed(2),
    speed: SPEEDS.includes(+o.speed) ? +o.speed : cur.speed,
    exag: EXAGS.includes(+o.exag) ? +o.exag : cur.exag,
    open: typeof o.open === "boolean" ? o.open : !!cur.open,
    epoch: Number.isFinite(o.epoch) ? Math.max(0, Math.floor(o.epoch)) : cur.epoch
  };
}

/**
 * bridge (from mft-main.js): { st, run(), epoch(), applyInputs(s, { newRun }), setLockedUI(on, reason), anchor(),
 * environment(), sceneStats() }. applyInputs writes the clamped inputs into the page and, when newRun is set, restarts the
 * tank keeping the student's prediction.
 */
export function createMftAdapter(bridge) {
  const getState = () => mftState(bridge.st, bridge.run(), bridge.epoch());
  return defineAdapter({
    id: "moving-front-tank", schema: 1,
    getState,
    applyState(s, { source = "peer" } = {}) {
      const cur = getState(), n = sanitizeMft(s, cur);
      bridge.applyInputs(n, { newRun: source === "fork" || n.epoch !== cur.epoch || n.mode !== cur.mode });
    },
    setLocked(on, reason) { bridge.setLockedUI(!!on, reason || ""); },
    onControlChange: (cb) => watchByPolling(getState, cb, { ms: 250 }),
    peerRing: PEER_RING,
    keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, lockGroups: [], events: ["valve", "newRun"],
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats()
  });
}

/** Called by mft-main.js only when the URL carries a class context (?board=, ?teacher=, ?mp=, ?mplocal=1). */
export async function startMftMp(bridge) {
  const adapter = createMftAdapter(bridge);
  const { startLabMp, mountHost } = await import("../vr-mp/vr-mp-lab.js?v=20261212a");
  return startLabMp(adapter, { moduleInfo: MODULE_INFO, applyPassthrough: (on) => bridge.applyPassthrough(on), host: mountHost({}, [document.getElementById("hud"), document.getElementById("banner")]), controls: document.getElementById("controls"), hdr: document.getElementById("hud") });
}
