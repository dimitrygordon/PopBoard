// E&M Fields Class Session adapter. Syncs control INPUTS only: core.shareState() v1 (mode, charges, wires, test charge,
// probe, overlays, Circles and Selector dials, Sandbox tools and parts) plus the Circles play state and a Sandbox launch
// epoch. Never synced: Sandbox slow motion (comfort, per device), the running particle and its trail (each device
// re-simulates from the same inputs), the VR-only 2D/3D rules, tilt, camera and panel placement. All clamps stay in applyShare.
import { createLabAdapter, startLabMp, overlayHost } from "../../vr-mp/vr-mp-lab.js";

export const MP_KEYS = ["v", "mode", "charges", "wires", "test", "probe", "show", "cyc", "selr", "box", "cycRun", "epoch"];
export const PRIVATE_KEYS = ["slowmo", "rules", "tilt"]; // comfort and VR-only view settings
/** Classmates stand off the bench ends, clear of the wall board (behind) and the console (right). */
export const PEER_RING = { r: 1.05, angScale: 1.433, shift: 0, rightShift: 0 };
export const SUMMARY = [{ k: "mode", label: "station" }];

/** The adapter state: the share v1 payload minus per-device comfort keys, plus play state and launch epoch. */
export function fieldsState(core, launch) {
  const s = core.shareState(), st = core.st;
  if (s.box) delete s.box.slowmo;
  if (st.box.running && !launch.was) launch.epoch++;
  launch.was = !!st.box.running;
  return { ...s, cycRun: !!st.cyc.running, epoch: launch.epoch };
}
/** Apply through the lab's own clamps (applyShare), keep local slow motion, then follow play and launches. */
export function applyFields(core, s, launch) {
  const st = core.st, slow = st.box.slowmo;
  const share = { ...s, v: 1, box: s.box ? { ...s.box, slowmo: slow } : undefined };
  core.applyShare(share);
  st.box.slowmo = slow;
  if (typeof s.cycRun === "boolean") st.cyc.running = s.cycRun;
  const e = Number.isFinite(s.epoch) ? Math.max(0, Math.round(s.epoch)) : launch.epoch;
  if (e !== launch.epoch && st.mode === "sandbox") { core.resetBox(); st.box.running = true; } // a launch: every device fires the same particle
  launch.epoch = e; launch.was = !!st.box.running;
}

/** bridge: { core, hostParent, refresh(), lock(on, reason), toast(msg), anchor(), environment(), sceneStats(), applyPassthrough() } */
export function createFieldsAdapter(bridge) {
  const core = bridge.core, launch = { epoch: 0, was: !!core.st.box.running };
  return createLabAdapter({
    id: "em-fields", keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, peerRing: PEER_RING, events: ["launch"],
    read: () => fieldsState(core, launch),
    write(s) { applyFields(core, s, launch); bridge.refresh(); },
    lock: (on, reason) => bridge.lock(on, reason), toast: (m) => bridge.toast(m),
    anchor: () => bridge.anchor(), environment: () => bridge.environment(), sceneStats: () => bridge.sceneStats()
  });
}

/** Called by emfields-ui.js only when the URL carries a class context. */
export async function startFieldsMp(bridge) {
  const adapter = createFieldsAdapter(bridge);
  const boot = await startLabMp(adapter, { moduleInfo: { moduleId: "em-fields", file: "study-em-fields.html", title: "E&M Fields" }, host: overlayHost(bridge.hostParent), applyPassthrough: () => bridge.applyPassthrough() });
  return { adapter, boot };
}
