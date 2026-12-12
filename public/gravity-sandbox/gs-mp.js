// Gravity Sandbox Class Session adapter. Syncs control INPUTS only: the world on each half (left, right) and the launch
// and reset buttons as event counters ({ fire: { left, right }, resets }): a counter that moves past the last one seen fires
// that rig (or resets the room) on every device, so each one runs its own physics. Never synced: object positions,
// velocities and ribbons (sim output), what anyone is holding, pause, calm, turn and the camera.
import { createLabAdapter, startLabMp, overlayHost, oneOf } from "../vr-mp/vr-mp-lab.js";
import { WORLD_ORDER } from "./gs-config.js";

export const MP_KEYS = ["left", "right", "fire", "resets"];
export const PRIVATE_KEYS = ["paused", "held", "calm", "turn", "border"];
/** Classmates stand beyond the deck, either side of the seam, facing the rigs. */
export const PEER_RING = { r: 1.7, angScale: 1.15, shift: 0, rightShift: 0 };
export const MP_HUD_POSE = { pos: [-1.5, 1.2, -0.5], yaw: 0.8, pitch: 0.15 }; // upper left of the deck, in front of the viewer, above the left world dock, clear of the rigs and classmates
export const SUMMARY = [{ k: "left", label: "left" }, { k: "right", label: "right" }];
const cnt = (v, d) => (Number.isInteger(v) && v >= 0 && v < 1e9 ? v : d);

export function sandboxState(S, ev) { return { left: S.worlds.left, right: S.worlds.right, fire: { left: ev.fire.left, right: ev.fire.right }, resets: ev.resets }; }
/** Apply a payload. seen: the counters last applied (null on the first apply: adopt them, never replay old launches). */
export function applySandbox(bridge, s, seen) {
  const { S, mpEvents: ev } = bridge;
  for (const side of ["left", "right"]) { const w = oneOf(s[side], WORLD_ORDER, S.worlds[side]); if (w !== S.worlds[side]) bridge.act("world:" + side + ":" + w); }
  const f = s.fire || {}, next = { left: cnt(f.left, ev.fire.left), right: cnt(f.right, ev.fire.right), resets: cnt(s.resets, ev.resets) };
  if (seen) {
    if (next.resets > seen.resets) bridge.act("reset");
    for (const side of ["left", "right"]) if (next[side] > seen[side]) bridge.act("rig:" + side);
  }
  ev.fire.left = next.left; ev.fire.right = next.right; ev.resets = next.resets;
  bridge.syncUrl();
  return next;
}
/** The page HUD sits under the top bar; the ?xrsim=1 headset preview shows the in-scene strip instead. */
function mpHost(stage) { const h = overlayHost(stage, { top: "64px", z: 40 }); if (h && document.body.classList.contains("gs-xrsim")) h.style.display = "none"; return h; }
export function createSandboxAdapter(bridge) {
  let seen = null;
  return createLabAdapter({
    id: "gravity-sandbox", keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, peerRing: PEER_RING, events: ["fire", "resets"],
    read: () => sandboxState(bridge.S, bridge.mpEvents),
    write(s) { seen = applySandbox(bridge, s, seen); bridge.refresh(); },
    lock: (on, reason) => bridge.lock(on, reason), toast: (m) => bridge.toast(m),
    anchor: () => bridge.anchor(), environment: () => bridge.env(), sceneStats: () => bridge.sceneStats()
  });
}
export async function startSandboxMp(bridge, { hdr, controls, stage } = {}) {
  const adapter = createSandboxAdapter(bridge);
  const boot = await startLabMp(adapter, { moduleInfo: { moduleId: "gravity-sandbox", file: "study-gravity-sandbox.html", title: "Gravity Sandbox" }, host: mpHost(stage), hdr, controls, applyPassthrough: () => bridge.applyPassthrough() });
  return { adapter, boot };
}
