// Class Session glue shared by the Batch 1 lab adapters (Plate Tectonics, E&M Fields, Seasons & Eclipses, Night Sky,
// Gravity Force, Gravity Sandbox, Gravity Well, Planet Forge). The Ripple Tank reference adapter wires the same pieces by
// hand; this file keeps the per-lab adapters small and identical in behaviour:
//   createLabAdapter  getState / applyState / setLocked / onControlChange over a picked key list (private keys never leave)
//   startLabMp        lazy boot of vr-mp-boot.js, only when the URL carries a class context
//   labXrMode         immersive-ar only inside a LIVE Class Session on a device that supports it, else immersive-vr
//   attachLabXr       presence avatars + quad batch + HUD strip + passthrough + opaque backdrop for a lab's VR scene
// Imported by every lab adapter as "../vr-mp/vr-mp-lab.js" or "../../vr-mp/vr-mp-lab.js" with NO query string, so it
// and vr-mp-adapter.js resolve to the same module instances the session runtime uses (one echo-guard flag).
import { defineAdapter, watchByPolling, applyRemote } from "./vr-mp-adapter.js";

export const MP_VER = "20261212c"; // the cache-buster PR #240 ships for vr-mp-boot.js, vr-mp-presence.js and vr-mp-xr.js
export const CLASS_KEYS = ["board", "teacher", "mp", "mplocal", "mplite"];
/** True only when the page was opened with a class context. Solo pages never load any Class Session code. */
export const hasClassContext = (search = globalThis.location ? location.search : "") => { const q = new URLSearchParams(search); return CLASS_KEYS.some((k) => q.has(k)); };

/** Copy only the listed keys (and never a private one). Undefined values are dropped so the payload stays JSON-clean. */
export function pick(obj, keys, privateKeys = []) {
  const out = {};
  for (const k of keys) if (!privateKeys.includes(k) && obj && obj[k] !== undefined) out[k] = obj[k];
  return out;
}
/** Strip private keys from an incoming payload (an older or hostile client may still send them). */
export function stripPrivate(s, privateKeys = []) { const o = { ...(s || {}) }; for (const k of privateKeys) delete o[k]; return o; }
export const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
export const oneOf = (v, list, d) => (list.includes(v) ? v : d);
export const bool = (v, d = false) => (typeof v === "boolean" ? v : d);

/**
 * spec: { id, keys, privateKeys, read() -> lab state, write(s, meta) applies a sanitized partial, lock(on, reason),
 *         summaryKeys, lockGroups, events, peerRing, anchor, environment, sceneStats, toast(msg) }
 * Demo Lock is enforced twice: the lab's own input gate (spec.lock) and a revert guard here, so a locked student whose
 * click still slipped through (keyboard shortcut, VR console) snaps back to the shared state within one poll.
 */
export function createLabAdapter(spec) {
  const keys = spec.keys, priv = spec.privateKeys || [];
  let locked = false, reason = "", authority = null, warned = 0;
  const getState = () => pick(spec.read(), keys, priv);
  const adapter = defineAdapter({
    id: spec.id, schema: spec.schema || 1,
    getState,
    applyState(s, meta = {}) { const clean = stripPrivate(s, priv); spec.write(clean, meta); authority = JSON.stringify(getState()); },
    setLocked(on, why) {
      const next = !!on;
      if (next && !locked) authority = JSON.stringify(getState());
      locked = next; reason = why || "";
      if (spec.lock) spec.lock(locked, reason);
    },
    onControlChange(cb) {
      return watchByPolling(getState, (s) => {
        if (locked && authority && JSON.stringify(s) !== authority) { // a locked device never drifts from the shared state
          applyRemote(adapter, JSON.parse(authority), { source: "restore" });
          const t = Date.now(); if (spec.toast && t - warned > 2500) { warned = t; spec.toast(reason || "Teacher is demoing"); }
          return;
        }
        cb(s);
      }, { ms: 250 });
    },
    keys: keys.filter((k) => !priv.includes(k)), privateKeys: priv, summaryKeys: spec.summaryKeys || [], lockGroups: spec.lockGroups || [], events: spec.events || [],
    peerRing: spec.peerRing || null,
    anchor: spec.anchor, environment: spec.environment, sceneStats: spec.sceneStats
  });
  Object.defineProperty(adapter, "locked", { get: () => locked });
  return adapter;
}

/** Lazy Class Session boot. Returns the boot API, or null on a solo page. Caches whether immersive-ar is available. */
export async function startLabMp(adapter, { moduleInfo, host, controls, hdr, applyPassthrough } = {}) {
  if (!hasClassContext()) return null;
  const { bootClassSession } = await import("./vr-mp-boot.js?v=" + MP_VER);
  const opts = { moduleInfo, applyPassthrough: applyPassthrough || (() => {}) };
  if (host) opts.host = host; if (controls) opts.controls = controls; if (hdr) opts.hdr = hdr;
  const boot = await bootClassSession(adapter, opts);
  if (!boot) return null;
  boot.arOk = false;
  try { const xr = navigator.xr; if (xr && xr.isSessionSupported && await xr.isSessionSupported("immersive-ar")) boot.arOk = true; } catch { /* immersive-vr */ }
  return boot;
}
/** Synchronous, so requestSession stays the first await of the Enter VR click. */
export function labXrMode(boot) {
  return boot && boot.arOk && boot.rt && boot.rt.st && boot.rt.st.live ? "immersive-ar" : "immersive-vr";
}
/** Request the lab's session: immersive-ar inside a live Class Session, one immersive-vr retry, never camera-access. */
export async function requestLabSession(xr, boot, opts) {
  const mode = labXrMode(boot);
  if (mode === "immersive-ar") {
    try { return { session: await xr.requestSession("immersive-ar", opts), mode }; }
    catch (e) { console.warn("Class Session: immersive-ar refused, using immersive-vr", e); }
  }
  return { session: await xr.requestSession("immersive-vr", opts), mode: "immersive-vr" };
}

/**
 * Presence + passthrough for a lab's VR scene. o: { boot, renderer, scene, camera, anchor() -> {x,y,z,yaw},
 * environment() -> [Object3D], hudPose { pos, yaw, pitch, scale }, hudParent, peerRing { r, angScale, shift, rightShift, pill: { scale, lift } },
 *     pill (overrides peerRing.pill), isAr(), reducedMotion(), backdropColor, getPose() }
 * Returns the vr-mp-xr object (frame, select, hoverAt, captures, stats, dispose) or null when the page has no session.
 */
export async function attachLabXr(THREE, o) {
  const boot = o.boot; if (!boot || !boot.rt) return null;
  const [{ createPresence }, { attachMpXr }] = await Promise.all([import("./vr-mp-presence.js?v=" + MP_VER), import("./vr-mp-xr.js?v=" + MP_VER)]);
  const reducedMotion = o.reducedMotion || (() => !!(globalThis.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches));
  const peerRing = o.peerRing || (boot.adapter && boot.adapter.peerRing) || null;
  const presence = createPresence(THREE, { scene: o.scene, anchor: o.anchor, reducedMotion, hudPose: o.hudPose, pill: o.pill || (peerRing && peerRing.pill) || null });
  const mp = attachMpXr(THREE, { renderer: o.renderer, scene: o.scene, camera: o.camera, rt: boot.rt, presence, environment: o.environment || (() => []), anchor: o.anchor, backdropColor: o.backdropColor || "#0d0f12", reducedMotion, hudPose: o.hudPose, peerRing, simCount: boot.sim.peers, arSim: boot.sim.ar, isAr: o.isAr || (() => false) });
  if (o.hudParent) o.hudParent.add(presence.hud); // a lab room that turns to face the viewer carries the strip with it (hudPose is room-local)
  const cam = () => (o.renderer.xr && o.renderer.xr.isPresenting ? o.renderer.xr.getCamera() : o.camera);
  boot.setPoseGetter(o.getPose || (() => {
    const c = cam(); if (!c) return null;
    const h = c.getWorldPosition(new THREE.Vector3()), e = new THREE.Euler().setFromQuaternion(c.getWorldQuaternion(new THREE.Quaternion()), "YXZ");
    return { head: h.toArray(), rot: [e.x, e.y, 0], rh: null, lh: null, flags: o.renderer.xr && o.renderer.xr.isPresenting ? 1 : 0 };
  }));
  if (boot.sim.ar && typeof document !== "undefined") { // ?arsim=1 stills: a painted room stands in for the camera feed
    const cv = o.renderer.domElement; cv.style.background = "transparent";
    let room = document.querySelector(".mp-arsim-room");
    if (!room) { document.body.classList.add("mp-arsim"); room = document.createElement("div"); room.className = "mp-arsim-room"; room.setAttribute("aria-hidden", "true"); document.body.prepend(room); }
    const cz = parseInt(getComputedStyle(cv).zIndex, 10); // the painted room sits one layer under the lab's headset canvas
    room.style.zIndex = Number.isFinite(cz) ? String(cz - 1) : "0"; // z-index auto canvas: layer 0, painted first (the room is prepended), so the canvas draws over it
  }
  globalThis.__mpXr = mp; // test hook
  return mp;
}

/** A small overlay host for the student HUD and Join banner on labs without a status column: top-left of the stage,
 *  shrink-to-fit (never a full-width strip that would swallow clicks on the lab), inline styles only. */
export function overlayHost(parent, { id = "mpHost", top = "10px", left = "10px", bottom = "auto", z = 6 } = {}) {
  if (!parent) return null;
  let d = document.getElementById(id); if (d) return d;
  d = document.createElement("div"); d.id = id; d.className = "mp-host";
  const fixed = typeof document !== "undefined" && parent === document.body; // a full-window lab: pin to the viewport, never restyle <body>
  Object.assign(d.style, { position: fixed ? "fixed" : "absolute", top, left, bottom, zIndex: String(z), maxWidth: "calc(100% - 20px)", display: "flex", flexDirection: "column", alignItems: "flex-start", gap: "6px" });
  if (!fixed && getComputedStyle(parent).position === "static") parent.style.position = "relative";
  parent.append(d); return d;
}

/** Ray from a three.js Object3D (controller): fresh matrices, -Z forward. */
export function rayFrom(THREE, obj) {
  if (!obj) return null; obj.updateMatrixWorld(true);
  return { origin: new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld), dir: new THREE.Vector3(0, 0, -1).transformDirection(obj.matrixWorld) };
}
/** Ray through a mouse event on a canvas (xrsim previews). */
export function rayAtEvent(THREE, camera, canvas, e) {
  const r = canvas.getBoundingClientRect(), ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, camera); return { origin: rc.ray.origin.clone(), dir: rc.ray.direction.clone() };
}
/** WebGL alpha only in a class context: solo pages keep their exact WebGL context (alpha false, opaque canvas). */
export const rendererAlpha = () => hasClassContext();

/**
 * Epoch clock for time-based sims (spec 9.1): the running time is never streamed. A Run press bumps the epoch and
 * publishes the start time; every follower restarts its own clock from there when it sees a new epoch (skew budget 1.5 s).
 * While paused the exact time is shared (scrubbing), rounded to keep float noise out of the poll diff.
 */
export function runClock({ round = 10 } = {}) {
  let epoch = 0, t0 = 0, was = false;
  const r = (t) => Math.round(t * round) / round;
  return {
    read(playing, t) { if (playing && !was) { epoch++; t0 = r(t); } was = !!playing; return { playing: !!playing, t: playing ? t0 : r(t), epoch }; },
    /** Returns { playing, t, restart }: restart is true when the follower must jump to t (new run, or paused time). */
    apply(s, playingNow) {
      const playing = !!s.playing, e = Number.isFinite(s.epoch) ? s.epoch : epoch, t = Number.isFinite(s.t) ? s.t : 0;
      const restart = !playing || !playingNow || e !== epoch;
      epoch = e; was = playing; t0 = r(t);
      return { playing, t, restart };
    },
    get epoch() { return epoch; }
  };
}
