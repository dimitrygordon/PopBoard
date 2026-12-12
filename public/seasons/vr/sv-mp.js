// Seasons & Eclipses Class Session adapter. Syncs control INPUTS only: the mode, the slider keys of every mode (tilt,
// date, lat, hour, incl, year, snapped to each slider's step), and the autoplay as { playing, rate, epoch } with the play
// anchor (the value of the playing slider when Play was pressed). Never synced: the derived snapshot(st) output, the VR
// table height, the 3x node exaggeration, camera and panel pages. Each device runs its own clock from the shared anchor.
import { createLabAdapter, startLabMp, overlayHost, num, bool } from "../../vr-mp/vr-mp-lab.js";
import * as P from "../../seasons-physics.js";
import { snapSlider, PLAY_RATE, SPEEDS } from "./sv-core.js?v=20261212f";

export const SLIDER_KEYS = ["tilt", "date", "lat", "hour", "incl", "year"];
export const MP_KEYS = ["mode", ...SLIDER_KEYS, "playing", "rate", "epoch"];
export const PRIVATE_KEYS = ["tableOffset", "nodes3x", "slow"]; // per-device view and comfort
/** Classmates stand outside the floor ring, either side of the orrery, clear of the console (right) and the wall board (left, high). */
export const PEER_RING = { r: 1.3, angScale: 0.6, shift: 0.25, rightShift: 0, pill: { scale: 1.4 } }; // first pair at -0.2 / +0.7 rad: inside the view, right of the wall board, left of the console
export const SUMMARY = [{ k: "mode", label: "mode" }, { k: "tilt", label: "tilt", unit: "deg" }, { k: "lat", label: "lat", unit: "deg" }];
/** Keys that move while the clock runs (an hour clock also rolls the date). */
export const playKeys = (mode) => { const k = (PLAY_RATE[mode] || PLAY_RATE.seasons)[0]; return k === "hour" ? ["hour", "date"] : [k]; };
const RATES = SPEEDS.map((s) => s[1]);

/** clock: { epoch, was, anchor } (module-local per adapter). While playing, the moving keys report their anchor. */
export function seasonsState(st, clock) {
  const o = { mode: st.mode, playing: !!st.playing, rate: PLAY_RATE.sandbox[1] };
  for (const k of SLIDER_KEYS) o[k] = snapSlider(k, st[k]);
  if (st.playing && !clock.was) { clock.epoch++; clock.anchor = {}; for (const k of playKeys(st.mode)) clock.anchor[k] = o[k]; }
  clock.was = !!st.playing;
  if (st.playing && clock.anchor) for (const k of Object.keys(clock.anchor)) o[k] = clock.anchor[k];
  o.epoch = clock.epoch;
  return o;
}
/** Apply a payload: snap every slider, follow the clock (restart from the anchor on a new epoch), never touch derived output. */
export function applySeasons(st, s, clock, { setMode, setPlaying }) {
  if (P.MODES.includes(s.mode) && s.mode !== st.mode) setMode(s.mode);
  const playing = bool(s.playing), e = Number.isFinite(s.epoch) ? Math.max(0, Math.round(s.epoch)) : clock.epoch;
  const moving = playing && st.playing && e === clock.epoch ? playKeys(st.mode) : []; // same run: my own clock owns these
  for (const k of SLIDER_KEYS) if (s[k] !== undefined && !moving.includes(k)) { const sl = P.SLIDERS[k]; st[k] = snapSlider(k, num(s[k], sl.min, sl.max, st[k])); }
  if (RATES.includes(s.rate)) PLAY_RATE.sandbox[1] = s.rate;
  clock.epoch = e; clock.was = playing;
  clock.anchor = playing ? Object.fromEntries(playKeys(st.mode).map((k) => [k, snapSlider(k, st[k])])) : null;
  if (playing !== !!st.playing) setPlaying(playing);
}

/** bridge: { st, hostParent, hdr, setMode(m), setPlaying(p), refresh(), lock(on, reason), toast(msg), anchor(), environment(), sceneStats(), applyPassthrough() } */
export function createSeasonsAdapter(bridge) {
  const st = bridge.st, clock = { epoch: 0, was: !!st.playing, anchor: null };
  return createLabAdapter({
    id: "seasons-eclipses", keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, peerRing: PEER_RING, events: ["play"],
    read: () => seasonsState(st, clock),
    write(s) { applySeasons(st, s, clock, bridge); bridge.refresh(); },
    lock: (on, reason) => bridge.lock(on, reason), toast: (m) => bridge.toast(m),
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats()
  });
}

/** Called by seasons-ui.js only when the URL carries a class context. */
export async function startSeasonsMp(bridge) {
  const adapter = createSeasonsAdapter(bridge);
  const boot = await startLabMp(adapter, { moduleInfo: { moduleId: "seasons-eclipses", file: "study-seasons-eclipses.html", title: "Seasons & Eclipses" }, host: overlayHost(bridge.hostParent, { top: "36px" }) /* under the stage caption chip */, hdr: bridge.hdr, controls: bridge.controls, applyPassthrough: () => bridge.applyPassthrough() });
  return { adapter, boot };
}
