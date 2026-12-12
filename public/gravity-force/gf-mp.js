// Gravity Force Class Session adapter. Syncs control INPUTS only: scene, the Moon distance (dist), the two masses (a, b),
// the world, the altitude, the sheet object and the twin toggle. Never synced: who (NEVER: "me" is each student's own body on
// the scale), prediction answers and sort bins (private), help level, view tabs, calm, lock and ui, and every derived output
// (forces, weights, marble runs). Lock gating lives in gf-main.js doAct: a held action is undone at once, predictions stay open.
import { createLabAdapter, startLabMp, overlayHost, num, oneOf, bool } from "../vr-mp/vr-mp-lab.js";
import { SCENES, WORLDS, ALTS, SHEET_OBJS, CHIPS } from "./gf-state.js";
import { S1 } from "./gf-scenes.js";

export const MP_KEYS = ["scene", "dist", "a", "b", "world", "alt", "obj", "twin"];
export const PRIVATE_KEYS = ["who", "help", "lock", "ui", "view", "pred", "sort", "calm", "extra"];
/** Classmates stand beyond the floor ring, behind the props, either side of centre. */
export const PEER_RING = { r: 2.5, angScale: 0.75, shift: 0, rightShift: 0.38, pill: { scale: 2, lift: 0.62 } }; // names ride above the world labels; the right seat sits under Neutron star, clear of the two-line Jupiter label than the default, above the world labels
export const MP_HUD_POSE = { pos: [-0.85, 1.1, -0.75], yaw: 0.4, pitch: 0.25, scale: 1.6 }; // 1.6x, left of the figure in the open air above the pads, clear of the scale, the labels and the classmates
export const SUMMARY = [{ k: "scene", label: "scene" }, { k: "dist", label: "dist", unit: "x" }, { k: "world", label: "world" }];

export function forceState(u) { const o = {}; for (const k of MP_KEYS) o[k] = u[k]; return o; }
export function applyForce(lab, s) {
  const u = lab.url;
  const scene = oneOf(s.scene, SCENES, u.scene);
  if (scene !== u.scene) { u.scene = scene; lab.view = null; }
  u.dist = num(s.dist, S1.minRatio, S1.maxRatio, u.dist);
  u.a = oneOf(s.a, CHIPS, u.a); u.b = oneOf(s.b, CHIPS, u.b);
  const w = oneOf(s.world, WORLDS, u.world); if (w !== u.world) { u.world = w; if (lab.visited) lab.visited[w] = true; } // no teleport: I keep standing where I am
  u.alt = oneOf(s.alt, ALTS, u.alt); u.obj = oneOf(s.obj, SHEET_OBJS, u.obj);
  u.twin = bool(s.twin, u.twin);
}

/** bridge: { lab, refresh(), lock(on, reason), toast(m), anchor(), env(), sceneStats(), applyPassthrough() } */
export function createForceAdapter(bridge) {
  return createLabAdapter({
    id: "gravity-force", keys: MP_KEYS, privateKeys: PRIVATE_KEYS, summaryKeys: SUMMARY, peerRing: PEER_RING, lockGroups: ["scene"],
    read: () => forceState(bridge.lab.url),
    write(s) { applyForce(bridge.lab, s); bridge.refresh(); },
    lock: (on, reason) => bridge.lock(on, reason), toast: (m) => bridge.toast(m),
    anchor: () => bridge.anchor(), environment: () => bridge.env(), sceneStats: () => bridge.sceneStats()
  });
}
/** The page HUD sits bottom-left of the stage; the ?xrsim=1 headset preview shows the in-scene strip instead. */
function mpHost(stage) { const h = overlayHost(stage, { top: "auto", bottom: "12px" }); if (h && document.body.classList.contains("gf-xrsim")) h.style.display = "none"; return h; }
export async function startGravityForceMp(bridge, { hdr, stage } = {}) {
  const adapter = createForceAdapter(bridge);
  const boot = await startLabMp(adapter, { moduleInfo: { moduleId: "gravity-force", file: "study-gravity-force.html", title: "Gravity Force" }, host: mpHost(stage), hdr, applyPassthrough: () => bridge.applyPassthrough() });
  return { adapter, boot };
}
