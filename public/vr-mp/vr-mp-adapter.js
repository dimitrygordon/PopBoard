// Adapter contract + registry. Imported by every lab; no Firebase. Size target: tiny.
import { hasNestedArray, encodeState, decodeState } from "./vr-mp-core.js";

const REG = new Map();
const REQUIRED = ["getState", "applyState", "setLocked", "onControlChange"];

/** Validate and register a Class Session adapter. Throws on a missing member or nested-array state. */
export function defineAdapter(a) {
  if (!a || typeof a !== "object") throw new Error("adapter required");
  if (!a.id) throw new Error("adapter.id required");
  for (const k of REQUIRED) if (typeof a[k] !== "function") throw new Error("adapter." + k + " required");
  const sample = a.getState();
  if (!sample || typeof sample !== "object" || Array.isArray(sample)) throw new Error("getState must return an object");
  if (hasNestedArray(sample)) throw new Error("getState must not use nested arrays");
  encodeState(sample, a.privateKeys || []); // also enforces the 6000-char cap
  const out = {
    id: a.id, schema: a.schema || 1,
    getState: a.getState, applyState: a.applyState, setLocked: a.setLocked, onControlChange: a.onControlChange,
    keys: a.keys || Object.keys(sample), privateKeys: a.privateKeys || [], summaryKeys: a.summaryKeys || [], lockGroups: a.lockGroups || [],
    peerRing: a.peerRing || null,
    anchor: a.anchor || (() => null), xr: a.xr || (() => null), environment: a.environment || (() => []),
    inputGate: a.inputGate || (() => false), events: a.events || [], presets: a.presets || null,
    sceneStats: a.sceneStats || null, degrade: a.degrade || (() => {}), frame: a.frame || (() => {})
  };
  REG.set(out.id, out);
  return out;
}
export const registerMp = defineAdapter;
export function getAdapter(id) { return REG.get(id) || null; }
export function listAdapters() { return [...REG.keys()]; }

/** Default onControlChange: JSON-diff poll of getState. Returns unsubscribe. Echo-safe when suppressApply is true. */
const RESYNC = new Set();
export function watchByPolling(getState, cb, { ms = 250, timer = (f, t) => setTimeout(f, t), clear = (h) => clearTimeout(h) } = {}) {
  let last = JSON.stringify(getState()), h = null, live = true;
  const resync = () => { last = JSON.stringify(getState()); };
  RESYNC.add(resync);
  const tick = () => {
    if (!live) return;
    if (!watchByPolling.suppress) {
      const s = getState(), j = JSON.stringify(s);
      if (j !== last) { last = j; cb(s); }
    }
    h = timer(tick, ms);
  };
  h = timer(tick, ms);
  return () => { live = false; RESYNC.delete(resync); if (h) clear(h); };
}
watchByPolling.suppress = false;

/** Apply remote state without echoing: sets suppress around applyState. */
export function applyRemote(adapter, s, meta) {
  watchByPolling.suppress = true;
  try { adapter.applyState(s, meta || { source: "peer" }); for (const r of RESYNC) r(); }
  finally { watchByPolling.suppress = false; }
}

/** Wire state: encode for the transport, decode + applyRemote on receive. */
export function encodeAdapterState(adapter) { return encodeState(adapter.getState(), adapter.privateKeys); }
export function decodeAndApply(adapter, json, meta) { const o = decodeState(json); if (o) applyRemote(adapter, o, meta); return o; }

/**
 * Pick immersive-ar when Class Session is active and the device supports it; otherwise immersive-vr.
 * Never requests camera-access. Solo users (no session context) stay on immersive-vr.
 */
export async function mpXrMode({ sessionActive = false, preferAr = true, xr = globalThis.navigator && globalThis.navigator.xr } = {}) {
  if (!sessionActive || !preferAr || !xr || !xr.isSessionSupported) return "immersive-vr";
  try { if (await xr.isSessionSupported("immersive-ar")) return "immersive-ar"; } catch { /* fall through */ }
  return "immersive-vr";
}

/** Request a session: try immersive-ar first when negotiated, then one immersive-vr retry. */
export async function requestMpSession(xr, { sessionActive = false, preferAr = true, optionalFeatures = ["local-floor", "hand-tracking"], requiredFeatures } = {}) {
  const mode = await mpXrMode({ sessionActive, preferAr, xr });
  const opts = { optionalFeatures: [...optionalFeatures] };
  if (requiredFeatures) opts.requiredFeatures = requiredFeatures;
  try { return { session: await xr.requestSession(mode, opts), mode }; }
  catch (err) {
    if (mode === "immersive-ar") {
      try { return { session: await xr.requestSession("immersive-vr", opts), mode: "immersive-vr", arRejected: err }; }
      catch (err2) { throw err2; }
    }
    throw err;
  }
}

/** Summary chips for the Director Console from adapter.summaryKeys. */
export function summarize(adapter, state) {
  return (adapter.summaryKeys || []).map(({ k, label, unit }) => {
    const v = String(k).split(".").reduce((o, part) => (o != null && typeof o === "object" ? o[part] : undefined), state); return { k, label: label || k, unit: unit || "", text: v == null ? "-" : String(v) + (unit ? " " + unit : "") };
  });
}
