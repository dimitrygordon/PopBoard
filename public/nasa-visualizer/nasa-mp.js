// NASA Space Image Visualizer Class Session adapter (public/vr-mp/).
// Syncs control inputs only (SPEC.md section 6):
//   imgA, imgB, imgC, compareMode, wipe, overlay, curveDeg, heightM, radiusM, infoLocked, spotlightSeq.
// Never synced (private per student): headPose, searchHistory, localPassthrough, drawerOpen.

import { createLabAdapter, startLabMp, num, oneOf, bool } from "../vr-mp/vr-mp-lab.js";
import {
  CURVE_MIN_DEG, CURVE_MAX_DEG,
  HEIGHT_MIN_M, HEIGHT_MAX_M,
  RADIUS_MIN_M, RADIUS_MAX_M,
} from "./nasa-geom.js";

export const MP_KEYS = Object.freeze([
  "imgA", "imgB", "imgC",
  "compareMode", "wipe", "overlay",
  "curveDeg", "heightM", "radiusM",
  "infoLocked", "spotlightSeq",
]);

export const PRIVATE_KEYS = Object.freeze([
  "headPose", "searchHistory", "localPassthrough", "drawerOpen", "recentSearches",
]);

export const COMPARE_MODES = Object.freeze(["off", "side", "wipe", "overlay"]);
export const PEER_RING = Object.freeze({ r: 1.6, angScale: 1.5, shift: 0.4, rightShift: 0.0, pill: { scale: 1.25 } });
export const SUMMARY = Object.freeze([
  { k: "imgA", label: "image" },
  { k: "compareMode", label: "compare" },
  { k: "curveDeg", label: "arc", unit: "deg" },
  { k: "infoLocked", label: "captions locked" },
]);

const IMAGE_KEY_RE = /^(nasa-science|images-api):[A-Za-z0-9._\/-]{1,160}$/;

export function sanitizeImageKey(v) {
  if (typeof v !== "string") return "";
  const s = v.trim();
  if (!s) return "";
  return IMAGE_KEY_RE.test(s) ? s : "";
}

/**
 * Clamp and validate incoming multiplayer state. Rejects unknown keys, hostile strings, and out-of-range numbers.
 */
export function sanitizeNasaMpState(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const o = {};
  if (s.imgA !== undefined) o.imgA = sanitizeImageKey(s.imgA);
  if (s.imgB !== undefined) o.imgB = sanitizeImageKey(s.imgB);
  if (s.imgC !== undefined) o.imgC = sanitizeImageKey(s.imgC);
  if (s.compareMode !== undefined) o.compareMode = oneOf(s.compareMode, COMPARE_MODES, "off");
  if (s.wipe !== undefined) o.wipe = Math.round(num(s.wipe, 0.05, 0.95, 0.5) * 1000) / 1000;
  if (s.overlay !== undefined) o.overlay = Math.round(num(s.overlay, 0, 1, 0.5) * 1000) / 1000;
  if (s.curveDeg !== undefined) o.curveDeg = Math.round(num(s.curveDeg, CURVE_MIN_DEG, CURVE_MAX_DEG, 90));
  if (s.heightM !== undefined) o.heightM = Math.round(num(s.heightM, HEIGHT_MIN_M, HEIGHT_MAX_M, 3.0) * 100) / 100;
  if (s.radiusM !== undefined) o.radiusM = Math.round(num(s.radiusM, RADIUS_MIN_M, RADIUS_MAX_M, 4.0) * 100) / 100;
  if (s.infoLocked !== undefined) o.infoLocked = bool(s.infoLocked, false);
  if (s.spotlightSeq !== undefined) {
    const n = Number(s.spotlightSeq);
    o.spotlightSeq = Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  }
  return o;
}

/**
 * Create the PopBoard vr-mp adapter for NASA Space Image Visualizer.
 * bridge: { getState(), applyState(clean, meta), lock(on, reason), toast(msg),
 *           anchor(), environment(), sceneStats(), applyPassthrough() }
 */
export function createNasaAdapter(bridge) {
  return createLabAdapter({
    id: "nasa-visualizer",
    keys: MP_KEYS,
    privateKeys: PRIVATE_KEYS,
    summaryKeys: SUMMARY,
    peerRing: PEER_RING,
    events: ["spotlight"],
    read: () => bridge.getState(),
    write(raw, meta) {
      const clean = sanitizeNasaMpState(raw);
      bridge.applyState(clean, meta);
    },
    lock: (on, reason) => bridge.lock(on, reason),
    toast: (m) => bridge.toast(m),
    anchor: () => bridge.anchor(),
    environment: () => bridge.environment(),
    sceneStats: () => bridge.sceneStats(),
  });
}

export async function startNasaMp(bridge) {
  const adapter = createNasaAdapter(bridge);
  const boot = await startLabMp(adapter, {
    moduleInfo: {
      moduleId: "nasa-visualizer",
      file: "study-nasa-visualizer.html",
      title: "NASA Space Image Visualizer",
    },
    applyPassthrough: () => bridge.applyPassthrough(),
  });
  return { adapter, boot };
}
