// Batch 2 lab glue (Stellar Life, Spaceships, Beyond 3D, Moving-Front Tank): what every lab does the same way once a
// class context has booted, following the Ripple Tank reference: boot, immersive-ar negotiation (live sessions only), the
// in-headset presence layer, and the opaque AR guard. Solo pages never import this file (each lab imports it only when the
// URL has ?board=, ?teacher=, ?mp= or ?mplocal=1).
import { bootClassSession, wantsClassSession } from "./vr-mp-boot.js?v=20261212d";
import { applyRemote } from "./vr-mp-adapter.js"; // same URL the adapters and the session runtime resolve: one module instance, one echo-guard flag

export const MP_VER = "20261212d"; // aligned past Batch 1 (20261212c) so a merge never loads two vr-mp-boot.js instances
export { wantsClassSession };
const live = (boot) => !!(boot && boot.rt && boot.rt.st && boot.rt.st.live);

/**
 * Demo Lock state-revert guard, shared by the four Batch 2 adapters. Wraps a defined adapter: while the device is locked,
 * the last authoritative shared state is remembered (captured when the lock turns on, refreshed by every remote apply:
 * stage, fork, pod, spotlight, restore). A local control mutation that slipped past the lab's own input gate is seen by the
 * poll in onControlChange and put straight back to that state through applyRemote (no echo), and the change callback is
 * not called, so nothing leaves the device. Unlocked devices behave exactly as before.
 * same(authority, now) may compare less than the whole state; by default the JSON of both is compared.
 */
export function guardLockedState(adapter, { same = (a, b) => JSON.stringify(a) === JSON.stringify(b) } = {}) {
  let locked = false, authority = null;
  const applyState = adapter.applyState, setLocked = adapter.setLocked, onControlChange = adapter.onControlChange;
  adapter.applyState = function (s, meta) { const r = applyState.call(this, s, meta); authority = JSON.stringify(adapter.getState()); return r; };
  adapter.setLocked = function (on, why) {
    const next = !!on;
    if (next && !locked) authority = JSON.stringify(adapter.getState());
    locked = next;
    return setLocked.call(this, on, why);
  };
  adapter.onControlChange = (cb) => onControlChange((s) => {
    if (locked && authority !== null) {
      const now = JSON.stringify(s);
      if (now !== authority && !same(JSON.parse(authority), JSON.parse(now))) {
        applyRemote(adapter, JSON.parse(authority), { source: "restore" });
        return;
      }
    }
    cb(s);
  });
  Object.defineProperty(adapter, "locked", { get: () => locked });
  return adapter;
}

/** A fixed strip under the lab header for the student HUD and the Join banner (labs without a status column). */
export function mountHost(style = {}, below = []) {
  let el = document.getElementById("mpHost");
  if (!el) { el = document.createElement("div"); el.id = "mpHost"; el.className = "mp-host"; document.body.append(el); }
  for (const [k, v] of Object.entries(style)) el.style.setProperty(k, v);
  // below: page chrome the strip must clear. It drops under each one that is shown in the top third of the view and shares its
  // left column; the rest of the time it keeps the stylesheet's top. Re-measured on resize and whenever one of them changes size.
  const els = below.filter(Boolean);
  if (els.length) {
    const fit = () => {
      const col = Math.min(innerWidth, 400); let top = 0;
      for (const b of els) { const r = b.getBoundingClientRect(); if (!r.height || r.top > innerHeight / 3 || r.left > col) continue; top = Math.max(top, r.bottom + 8); }
      el.style.top = top ? Math.round(top) + "px" : "";
    };
    fit(); addEventListener("resize", fit);
    if (typeof ResizeObserver === "function") { const ro = new ResizeObserver(fit); for (const b of els) ro.observe(b); }
  }
  return el;
}

/**
 * Boot a lab's Class Session. opts: { moduleInfo, applyPassthrough, host, controls, hdr }.
 * Returns null without a class context (or signed out), else the lab handle:
 * { adapter, boot, xrMode(), requestSession(opts), attachXr(THREE, o), arGuard(THREE, scene, colorHex) }.
 */
/** immersive-ar only inside a LIVE Class Session on a headset that offers it; everything else is immersive-vr. */
export function xrModeFor(arOk, isLive) { return arOk && isLive ? "immersive-ar" : "immersive-vr"; }
/** requestSession is the first await (user activation). immersive-ar falls back to immersive-vr once; returns { session, mode }. */
export async function requestXrSession(xr, mode, opts, id = "lab") {
  if (mode === "immersive-ar") { try { return { session: await xr.requestSession("immersive-ar", opts), mode }; } catch (e) { console.warn(id + ": immersive-ar refused, using immersive-vr", e); } }
  return { session: await xr.requestSession("immersive-vr", opts), mode: "immersive-vr" };
}

export async function startLabMp(adapter, { moduleInfo, applyPassthrough = () => {}, host, controls = null, hdr } = {}) {
  const o = { moduleInfo, applyPassthrough, controls };
  if (host) o.host = host;
  if (hdr) o.hdr = hdr;
  const boot = await bootClassSession(adapter, o);
  if (!boot) return null;
  let arOk = false;
  try { const xr = navigator.xr; if (xr && xr.isSessionSupported) arOk = !!(await xr.isSessionSupported("immersive-ar")); } catch { /* immersive-vr */ }
  const lab = {
    adapter, boot,
    /** immersive-ar only inside a LIVE Class Session on a capable headset: a board student with no live session gets immersive-vr. */
    xrMode: () => xrModeFor(arOk, live(boot)),
    /** The lab's Enter VR request: the first await is requestSession (user activation), immersive-ar first, one immersive-vr retry. Never camera-access. */
    requestSession: (opts) => requestXrSession(navigator.xr, lab.xrMode(), opts, adapter.id),
    attachXr: (THREE, x) => attachLabXr(THREE, boot, x),
    arGuard: (THREE, scene, color) => createArGuard(THREE, scene, color)
  };
  return lab;
}

/**
 * The opaque far-plane fill for immersive-ar without the presence layer (a student with no session runtime yet): three
 * clears to alpha 0 in alpha-blend, so scene.background alone would leave the camera feed showing. Returns set(need).
 */
export function createArGuard(THREE, scene, color = 0x0d0f12) {
  let m = null;
  return function set(need) {
    if (need && !m) {
      const c = scene.background && scene.background.isColor ? scene.background.clone() : new THREE.Color(color);
      m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { c: { value: c } }, vertexShader: "void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }", fragmentShader: "uniform vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }", depthWrite: false }));
      m.frustumCulled = false; m.renderOrder = -2000; m.name = "mp-ar-guard"; scene.add(m);
    }
    if (m) m.visible = !!need;
    return !!need;
  };
}

/**
 * The in-headset presence layer (3 draw calls): classmate busts on the lab's PEER_RING arc, the HUD strip, pair-up rings,
 * the passthrough policy. o: { renderer, scene, camera, anchor(), environment(), hudPose, hudFollow(), peerRing, isAr(),
 * reducedMotion(), hands(), backdropColor }. hudFollow (optional) re-poses the strip every frame for labs whose rig is
 * placed at the viewer (Spaceships, Stellar Life). Returns the attachMpXr handle with frame() wrapped, or null.
 */
export async function attachLabXr(THREE, boot, o) {
  if (!boot || !boot.rt) return null;
  const [{ createPresence }, { attachMpXr }] = await Promise.all([import("./vr-mp-presence.js?v=" + MP_VER), import("./vr-mp-xr.js?v=" + MP_VER)]);
  const anchor = o.anchor || (() => ({ x: 0, y: 1, z: -1, yaw: 0 }));
  const presence = createPresence(THREE, { scene: o.scene, anchor, reducedMotion: o.reducedMotion, hudPose: o.hudPose, nameplateTop: true }); // Batch 2 opt-in: name pills over translucent walls
  const peerRing = o.peerRing || (boot.adapter && boot.adapter.peerRing) || null;
  const mp = attachMpXr(THREE, { renderer: o.renderer, scene: o.scene, camera: o.camera, rt: boot.rt, presence, environment: o.environment || (() => []), anchor, reducedMotion: o.reducedMotion, hudPose: o.hudPose, peerRing, simCount: boot.sim.peers, arSim: boot.sim.ar, isAr: o.isAr || (() => false), backdropColor: o.backdropColor || "#0d0f12" });
  const frame = mp.frame.bind(mp);
  mp.frame = (dt, cam, t) => {
    if (o.hudFollow) { const p = o.hudFollow(); if (p) { presence.hud.position.set(...p.pos); presence.hud.rotation.set(p.pitch || 0, p.yaw || 0, 0, "YXZ"); } }
    frame(dt, cam, t);
  };
  window.__mpXr = mp; // test hook
  boot.setPoseGetter(() => { // head + hands for my presence doc (1 Hz, deadbanded by the runtime)
    const r = o.renderer, cam = r.xr.isPresenting ? r.xr.getCamera() : o.camera;
    const h = cam.getWorldPosition(new THREE.Vector3()), e = new THREE.Euler().setFromQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()), "YXZ");
    const hs = o.hands ? o.hands() : [null, null], rel = (p) => (p ? [p.x - h.x, p.y - h.y, p.z - h.z] : null);
    return { head: h.toArray(), rot: [e.x, e.y, 0], rh: rel(hs[0]), lh: rel(hs[1]), flags: r.xr.isPresenting ? 1 : 0 };
  });
  if (boot.sim.ar) { // ?arsim=1 stills: a painted room stands in for the camera feed behind the transparent canvas
    document.body.classList.add("mp-arsim");
    const cv = o.renderer.domElement; // the lab canvas paints the room itself (inline, so no lab canvas rule can cover it)
    if (cv && cv.style && !document.querySelector(".ss-arsim-room")) cv.style.setProperty("background", "var(--mp-room)", "important"); // Spaceships paints the room in its own layer under the canvas
  }
  return mp;
}
