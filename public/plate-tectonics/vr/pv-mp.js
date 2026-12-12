// Plate Tectonics Class Session adapter. Syncs control INPUTS only (SHARE_SCHEMA left, right, vx, vy, hotspot, plus the
// guided scene, the guided/sandbox mode and the run clock as { playing, t, epoch }). Never synced: the fossil puzzle
// placements and predictions (student work), the running time while it plays (each device runs its own clock from the
// shared epoch), the camera, ruler, foci, sound and table height. Every outcome is computed locally by pt-model.js.
import { createLabAdapter, startLabMp, runClock, num, oneOf, bool } from "../../vr-mp/vr-mp-lab.js";
import { SCENES, MAX_RATE, MAX_TIME } from "../pt-model.js";

export const MP_KEYS = ["left", "right", "vx", "vy", "hotspot", "scene", "mode", "playing", "t", "epoch"];
export const PRIVATE_KEYS = ["piece", "guess", "ruler", "foci", "sound", "height"]; // student work and per-device view
export const SYNC_MODES = ["guided", "sandbox"]; // the fossil match is each student's own puzzle
/** Classmate arc around the pedestal: wide enough to clear the console (right, near) and the fossil table (left). */
export const PEER_RING = { r: 1.15, angScale: 1.6, shift: -0.2, rightShift: 0.0, pill: { scale: 1.3 } }; // first two seats stand beside the specimen, never behind its glass top
export const SUMMARY = [{ k: "scene", label: "scene" }, { k: "vx", label: "vx", unit: "cm/yr" }, { k: "vy", label: "vy", unit: "cm/yr" }];
const CRUST = ["oceanic", "continental"], SCENE_IDS = SCENES.map((s) => s.id);

/** The adapter state from the shared controller (pv-core.js). */
export function plateState(core, clock) {
  const st = core.st, c = clock.read(core.playing, st.t);
  const o = { left: st.left, right: st.right, vx: Math.round(st.vx * 100) / 100, vy: Math.round(st.vy * 100) / 100, hotspot: !!st.hotspot, scene: core.sceneId, playing: c.playing, t: c.t, epoch: c.epoch };
  if (SYNC_MODES.includes(core.mode)) o.mode = core.mode;
  return o;
}
/** Clamp an incoming payload to the lab's own ranges. Unknown or bad values are dropped. */
export function sanitizePlate(s) {
  const o = {};
  if (CRUST.includes(s.left)) o.left = s.left; if (CRUST.includes(s.right)) o.right = s.right;
  if (s.vx !== undefined) o.vx = num(s.vx, -MAX_RATE, MAX_RATE, 0); if (s.vy !== undefined) o.vy = num(s.vy, -MAX_RATE, MAX_RATE, 0);
  if (typeof s.hotspot === "boolean") o.hotspot = s.hotspot;
  if (SCENE_IDS.includes(s.scene)) o.scene = s.scene; if (SYNC_MODES.includes(s.mode)) o.mode = s.mode;
  o.playing = bool(s.playing); o.t = num(s.t, 0, MAX_TIME, 0); o.epoch = Number.isFinite(s.epoch) ? Math.max(0, Math.round(s.epoch)) : 0;
  return o;
}

/** Jump the local run to time t the way a run gets there (0.1 Myr steps, muted), so fault stress and quake counts match. */
export function replay(core, t) {
  const st = core.st; core.muted = true;
  try { st.t = 0; core.fault = { stress: 0, quakes: 0 }; const n = Math.round(t * 10); for (let i = 0; i < n; i++) core.advance(0.1); core.advance(t - st.t); }
  finally { core.muted = false; }
}

/** bridge: { core, setMode(m), refresh(), lock(on, reason), toast(msg), anchor(), environment(), sceneStats() } */
export function createPlateAdapter(bridge) {
  const core = bridge.core, clock = runClock();
  return createLabAdapter({
    id: "plate-tectonics", keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, peerRing: PEER_RING, events: ["run"],
    read: () => plateState(core, clock),
    write(raw) {
      const s = sanitizePlate(raw), st = core.st;
      if (s.mode && s.mode !== core.mode) bridge.setMode(s.mode);
      if (core.mode === "guided" && s.scene && s.scene !== core.sceneId) core.applyScene(s.scene);
      else if (s.scene) core.sceneId = s.scene;
      for (const k of ["left", "right", "hotspot", "vx", "vy"]) if (s[k] !== undefined) st[k] = s[k];
      const c = clock.apply(s, core.playing);
      if (c.restart && Math.abs(st.t - c.t) > 1e-9) replay(core, c.t);
      core.playing = c.playing;
      bridge.refresh();
    },
    lock: (on, reason) => bridge.lock(on, reason), toast: (m) => bridge.toast(m),
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats()
  });
}

/** Called by pt-ui.js only when the URL carries a class context. */
export async function startPlateMp(bridge) {
  const adapter = createPlateAdapter(bridge);
  const boot = await startLabMp(adapter, { moduleInfo: { moduleId: "plate-tectonics", file: "study-plate-tectonics.html", title: "Plate Tectonics" }, applyPassthrough: () => bridge.applyPassthrough() });
  return { adapter, boot };
}
