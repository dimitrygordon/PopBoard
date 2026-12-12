// Moving-Front Tank Class Session adapter. Syncs control INPUTS only: model (cold or warm), temperature difference dT, valve
// inflow Q, port mixing, playback speed, vertical exaggeration, the valve's open or shut state and a run epoch (Reset, Replay
// and a model change restart every tank from full). Never synced: the student's own prediction (pred, judged), whether they
// have turned the handle yet (valveUsed) and the label toggle. Every readout, the front, the plume and the graph are computed
// locally from those inputs by mft-model.js, so the Tesla-checked science stays in one place.
import { defineAdapter, watchByPolling } from "../vr-mp/vr-mp-adapter.js"; // same URL vr-mp-session.js resolves: one module instance, one echo-guard flag
import { guardLockedState } from "../vr-mp/vr-mp-lab2.js?v=20261212d"; // Demo Lock state-revert guard (same URL the lab glue is loaded from: one instance)
import { DT_RANGE, Q_RANGE, MIX_RANGE } from "./mft-model.js?v=20261209a";

export const SPEEDS = [1, 2, 4, 8];
export const EXAGS = [1, 3, 5];
export const MP_KEYS = ["mode", "dT", "Q", "mix", "speed", "exag", "open", "epoch"];
export const PRIVATE_KEYS = ["pred", "judged", "valveUsed", "labels", "stage"]; // student work and personal view: never leave the device
/** Around the tank centre, radians from its far side (positive to the right): the reservoir stand and the valve fill the left
 * end and the caption board floats over the far side, so classmates gather at the open right end first (77 and 99 deg, past
 * the spill line and the bucket), then at the left end beyond the reservoir, then on the near corners. */
export const PEER_RING = { r: 1.8, seats: [1.34, 1.73, -1.5, 2.1, -2.1, 2.45, -2.45, -1.15] };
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
  return guardLockedState(defineAdapter({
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
  }));
}

/** Called by mft-main.js only when the URL carries a class context (?board=, ?teacher=, ?mp=, ?mplocal=1). */
export async function startMftMp(bridge) {
  const adapter = createMftAdapter(bridge);
  const { startLabMp, mountHost } = await import("../vr-mp/vr-mp-lab2.js?v=20261212d");
  const hud = document.getElementById("hud"), banner = document.getElementById("banner");
  const host = mountHost({}, []);
  fitHost(host, hud, banner);
  return startLabMp(adapter, { moduleInfo: MODULE_INFO, applyPassthrough: (on) => bridge.applyPassthrough(on), host, controls: document.getElementById("controls"), hdr: hud });
}

/** The class strip rides in the header bar, between the title and the ? / View / Record buttons, so it never sits over the
 * reservoir or the prediction banner. When the bar has no room for it (narrow screens, Record mode, or a taller Join banner)
 * it drops under the header and the banner, as on every other lab. */
function fitHost(host, hud, banner) {
  if (!host || !hud) return;
  const fit = () => {
    const title = hud.querySelector(".title"), help = document.getElementById("helpBtn");
    const r = hud.getBoundingClientRect(), t = title && title.getBoundingClientRect(), h = help && help.getBoundingClientRect();
    const room = t && h && r.height ? h.left - t.right - 28 : 0;
    if (innerWidth >= 900 && room >= 420) {
      host.style.top = Math.round(r.top + Math.max(0, (r.height - 32) / 2)) + "px"; host.style.left = Math.round(t.right + 14) + "px"; host.style.maxWidth = Math.round(room) + "px";
      if (host.offsetHeight <= r.height + 2) return;
    }
    let top = 0;
    for (const b of [hud, banner]) { const q = b && b.getBoundingClientRect(); if (!q || !q.height || q.top > innerHeight / 3 || q.left > Math.min(innerWidth, 400)) continue; top = Math.max(top, q.bottom + 8); }
    host.style.top = top ? Math.round(top) + "px" : ""; host.style.left = ""; host.style.maxWidth = "";
  };
  fit(); addEventListener("resize", fit);
  if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(fit); for (const b of [hud, banner, host]) if (b) ro.observe(b); }
}
