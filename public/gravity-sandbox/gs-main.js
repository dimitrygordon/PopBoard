// Split-World Gravity Sandbox VR: entry point. Renderer, the split room, flat input (mouse, touch, keys) and WebXR
// (Quest 3 and 3S controllers and hands). Same shell as the Gravity Force Lab: Enter VR shows only when immersive-vr
// is supported, local-floor reference space, optional hand-tracking, Night Sky's XRInput for rays and hand joints.
// In the headset there is no panel and no HUD at all (spec section 2): pause is the B or Y button.
import * as THREE from "../vendor/three/three.module.min.js";
import { XRInput } from "../night-sky/ns-input.js";
import { WORLD_ORDER } from "./gs-config.js";
import { parseState, serializeState } from "./gs-state.js";
import { createSandbox, step, grab, moveHeld, release, setWorld, cycleWorld, fireRig, resetRig, resetAll, setPaused, objectById, SIDES } from "./gs-sim.js";
import { SandboxView, drawResetGlyph, ENV_UNIFORMS, initLightMask, updateLightMask } from "./gs-scene.js";
import { WORLD_ICON, TOOL_ICON, iconMarkup } from "./gs-icons.js";
import { isLowEnd } from "./gs-anim.js";
import { WORLD_NAMES, UI } from "./gs-strings.js";

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const statusEl = $("gsStatus");
const fail = (msg) => { if (statusEl) { statusEl.hidden = false; statusEl.textContent = msg; } };
const url = parseState(location.search);
const calm = q.get("calm") === "1" || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
const S = createSandbox(url, { calm });
// ?xrsim=1: flat headset-view preview (no panels, no text, the same room as in the headset). Side-by-side stereo unless xr_mono=1.
const xrSim = q.get("xrsim") === "1";
const xrMono = q.get("xr_mono") === "1";
const SIM_EYE = q.get("xr_eye") ? +q.get("xr_eye") : 1.6, SIM_FOV = q.get("xr_fov") ? +q.get("xr_fov") : 90;
const SIM_X = q.get("xr_x") ? +q.get("xr_x") : 0, SIM_Z = q.get("xr_z") ? +q.get("xr_z") : 1.0, SIM_PITCH = q.get("xr_pitch") ? +q.get("xr_pitch") : 28, SIM_YAW = q.get("xr_yaw") ? +q.get("xr_yaw") : 0;
if (xrSim) {
  document.body.classList.add("gs-xrsim", "gs-noui");
  const ex = document.createElement("button"); ex.type = "button"; ex.className = "gs-xrsim-exit"; ex.textContent = UI.exitPreview;
  ex.addEventListener("click", () => { document.body.classList.remove("gs-xrsim", "gs-noui"); ex.remove(); hint.remove(); });
  document.body.appendChild(ex);
  const hint = document.createElement("div"); hint.className = "gs-xrsim-hint";
  hint.textContent = UI.xrHint;
  document.body.appendChild(hint);
  const hideHint = () => { hint.style.opacity = "0"; };
  window.addEventListener("pointerdown", hideHint, { once: true });
  window.addEventListener("keydown", hideHint, { once: true });
}

const canvas = $("gsCanvas");
let renderer;
// antialias (MSAA) is required for the feather's alpha-to-coverage in both the flat view and the XR layer (three.js copies this flag onto XRWebGLLayer).
// Class Session (multiplayer) only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1. alpha only then (Class Passthrough clears to
// alpha 0); solo keeps its opaque context byte for byte.
const MP_CTX = ["board", "teacher", "mp", "mplocal", "mplite"].some((k) => q.has(k));
const mpLock = { on: false, reason: "" }, mpRay = new THREE.Raycaster(), mpEvents = { fire: { left: 0, right: 0 }, resets: 0 }; let mpLayer = null, mpBoot = null, gsXrMode = "immersive-vr";
const MP_HELD = /^(world|cycle|reset|rig|rigreset|hold2|drop2)$/; // shared inputs and hands-on moves a locked student watches instead
const mpToast = (msg) => { if (!statusEl) return; const n = (mpToast.n = (mpToast.n || 0) + 1); fail(msg); setTimeout(() => { if (mpToast.n === n) statusEl.hidden = true; }, 2400); }; // the reason copy comes from the session runtime
const mpBlocked = () => { if (!mpLock.on) return false; mpToast(mpLock.reason || "Teacher is demoing"); return true; };
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: MP_CTX, powerPreference: "high-performance", preserveDrawingBuffer: q.has("shot") }); }
catch (e) { fail(UI.noGL); }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, 1, 0.02, 6000);
initLightMask(THREE);
const view = new SandboxView(THREE, S, { calm, border: q.get("border"), lowEnd: isLowEnd(q, typeof navigator !== "undefined" ? navigator : null) }); scene.add(view.root);
if (renderer) { renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local-floor"); renderer.setClearColor(0x050a1e, 1); renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.localClippingEnabled = true; }

// ---------------- actions (one path for the flat bar, keys, 3D picks and the headset) ----------------
function syncUrl() { url.left = S.worlds.left; url.right = S.worlds.right; const s = serializeState(url); history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash); }
function act(id, remote = false) {
  if (!id) return false; const [k, a, b] = id.split(":"); let ok = false;
  if (!remote && MP_HELD.test(k) && mpBlocked()) return false; // Class Session: Demo Lock, Observer or Freeze
  if (k === "world") { ok = setWorld(S, a, b); if (ok) syncUrl(); }
  else if (k === "cycle") { ok = cycleWorld(S, a, Number(b) || 1); if (ok) syncUrl(); }
  else if (k === "reset") { releaseAllHeld(); ok = resetAll(S); }
  else if (k === "rig") ok = fireRig(S, a);
  else if (k === "rigreset") ok = resetRig(S, a);
  else if (k === "pause") ok = (setPaused(S, !S.paused), true);
  else if (k === "hold2") { pair.on = !pair.on; if (!pair.on) dropPair(false); ok = true; }
  else if (k === "drop2") { dropPair(true); ok = true; }
  if (ok && (k === "rig" || k === "reset")) view.pressButton(k === "rig" ? "rig:" + a : "reset");
  if (ok && !remote && k === "rig" && (a === "left" || a === "right")) mpEvents.fire[a]++; // launches travel as event counters, never as sim output
  if (ok && !remote && k === "reset") mpEvents.resets++;
  drawBar(); return ok;
}
window.__gs = { S, act, view, camera, renderer, frames: 0, held: () => ({ ...heldBy }) };

// ---------------- held objects ----------------
const heldBy = {};   // objId -> hand key ("mouse", "pair", "xr0", "xr1")
function doGrab(id, hand) { if (mpBlocked()) return false; if (!grab(S, id, hand)) return false; heldBy[id] = hand; return true; }
function doRelease(id, v) { if (heldBy[id] == null) return; delete heldBy[id]; release(S, id, v); }
function releaseAllHeld() { for (const id of Object.keys(heldBy)) doRelease(id, [0, 0, 0]); }
const pair = { on: false, ids: [] };
function dropPair(together) {
  if (together && pair.ids.length) for (const id of pair.ids) doRelease(id, [0, 0, 0]);   // same sim frame, zero velocity
  else for (const id of pair.ids) doRelease(id, [0, 0, 0]);
  pair.ids = []; pair.on = false; drawBar();
}

// ---------------- flat icon bar (no numbers, no prompts) ----------------
const bar = $("gsBar");
const SVG = {
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 6v12M15 6v12"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10-6.5z"/></svg>',
  rig: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 20h18"/><circle cx="6" cy="5" r="2"/><circle cx="12" cy="5" r="2"/><path d="M6 8v7M4.5 13.5 6 15l1.5-1.5"/><path d="M14 5h6M18.5 3.5 20 5l-1.5 1.5"/></svg>',
  half: (side) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="5" width="16" height="14" rx="3"/><path d="${side === "left" ? "M7 5h5v14H7a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3z" : "M12 5h5a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-5z"}" fill="currentColor" stroke="none"/><path d="M12 3v18" stroke-dasharray="2 2"/></svg>`,
  hold2: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="9" r="3"/><circle cx="17" cy="9" r="3"/><path d="M7 14v3M17 14v3M4 20h6M14 20h6"/></svg>',
  drop2: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="5" r="2.5"/><circle cx="17" cy="5" r="2.5"/><path d="M7 10v8M4.5 15.5 7 18l2.5-2.5M17 10v8M14.5 15.5 17 18l2.5-2.5"/></svg>',
};
function glyphCanvas(draw) { const c = document.createElement("canvas"); c.width = c.height = 64; draw(c.getContext("2d")); return c; }
const ICON = {};   // Leo's currentColor SVGs, inlined once loaded
Promise.all([...Object.entries(WORLD_ICON).map(([k, f]) => iconMarkup(f).then((m) => { ICON["w:" + k] = m; })),
  ...Object.entries(TOOL_ICON).map(([k, f]) => iconMarkup(f).then((m) => { ICON["t:" + k] = m; }))]).catch((e) => console.info("Gravity Sandbox: icons", e)).finally(() => drawBar());
const ic = (k, fallback) => ICON[k] || fallback || "";
function drawBar() {
  if (!bar) return; const parts = [];
  const worldGroup = (side) => `<div class="gs-group world" role="group" aria-label="${side === "left" ? UI.leftWorld : UI.rightWorld}"><span class="gs-half" aria-hidden="true">${ic("t:" + side, SVG.half(side))}</span>${WORLD_ORDER.map((w) => `<button type="button" class="gs-ib" data-act="world:${side}:${w}" data-world="${w}" aria-pressed="${S.worlds[side] === w}" aria-label="${(side === "left" ? UI.leftWorld : UI.rightWorld) + ": " + WORLD_NAMES[w]}"${S.lock.has(side) ? " disabled" : ""}><span class="gl">${ic("w:" + w)}</span><span class="nm">${WORLD_NAMES[w]}</span></button>`).join("")}</div>`;
  parts.push(worldGroup("left"));
  parts.push(`<div class="gs-group tools">
    <button type="button" class="gs-ib tool" data-act="rig:left" aria-label="${UI.rigLeft}" title="${UI.rigLeft}" style="transform:scaleX(-1)">${ic("t:rig", SVG.rig)}</button>
    <button type="button" class="gs-ib tool" data-act="hold2" aria-pressed="${pair.on}" aria-label="${UI.holdTwo}" title="${UI.holdTwo}">${ic("t:hold2", SVG.hold2)}</button>
    <button type="button" class="gs-ib tool" data-act="drop2" aria-label="${UI.dropTogether}" title="${UI.dropTogether}"${pair.ids.length ? "" : " disabled"}>${ic("t:drop2", SVG.drop2)}</button>
    <button type="button" class="gs-ib tool" data-act="reset" aria-label="${UI.reset}" title="${UI.reset}">${ICON["t:reset"] || '<span class="gl reset"></span>'}<span class="nm">${UI.resetShort}</span></button>
    <button type="button" class="gs-ib tool" data-act="pause" aria-pressed="${S.paused}" aria-label="${S.paused ? UI.resume : UI.pause}" title="${S.paused ? UI.resume : UI.pause}">${S.paused ? ic("t:resume", SVG.play) : ic("t:pause", SVG.pause)}</button>
    <button type="button" class="gs-ib tool" data-act="rig:right" aria-label="${UI.rigRight}" title="${UI.rigRight}">${ic("t:rig", SVG.rig)}</button>
  </div>`);
  parts.push(worldGroup("right"));
  bar.innerHTML = parts.join("");
  const rs = bar.querySelector(".gl.reset"); if (rs) rs.replaceWith(glyphCanvas((g) => drawResetGlyph(g, 32, 32, 26)));
}
if (bar) bar.addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b && !b.disabled) act(b.dataset.act); });
if (!url.ui) document.body.classList.add("gs-noui");

// ---------------- flat camera: seated on the seam, looking at the table and both worlds ----------------
const look = { yaw: 0, pitch: -0.36, x: 0, z: 1.7, y: 1.55 };
const keys = new Set(); const layout = { w: 1, h: 1, phone: false };
function resize() {
  const w = innerWidth, h = innerHeight; layout.w = w; layout.h = h; layout.phone = w < 760;
  if (!renderer || renderer.xr.isPresenting) { view.setSwitchersVisible(true); return; }
  view.setSwitchersVisible(!layout.phone || xrSim);
  renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = xrSim ? SIM_FOV : w / h < 0.8 ? 80 : w / h < 1.2 ? 70 : 60; camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
function flatCamera(dt) {
  const sp = 1.6 * dt; const f = [Math.sin(look.yaw) * -1, Math.cos(look.yaw) * -1];
  if (keys.has("w") || keys.has("arrowup")) { look.x += f[0] * sp; look.z += f[1] * sp; }
  if (keys.has("s") || keys.has("arrowdown")) { look.x -= f[0] * sp; look.z -= f[1] * sp; }
  if (keys.has("a") || keys.has("arrowleft")) { look.x += f[1] * sp; look.z -= f[0] * sp; }
  if (keys.has("d") || keys.has("arrowright")) { look.x -= f[1] * sp; look.z += f[0] * sp; }
  look.x = Math.max(-2.8, Math.min(2.8, look.x)); look.z = Math.max(-5.5, Math.min(2.2, look.z));
  const portrait = layout.w / layout.h < 0.8;
  camera.position.set(look.x, look.y + (portrait ? 0.1 : 0), look.z + (portrait ? 0.4 : 0));
  camera.rotation.set(look.pitch - (portrait ? 0.04 : 0), look.yaw, 0, "YXZ");
}
addEventListener("keydown", (e) => {
  if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (k === "q") act("cycle:left:-1"); else if (k === "e") act("cycle:left:1");
  else if (k === "[") act("cycle:right:-1"); else if (k === "]") act("cycle:right:1");
  else if (k === "r") act("reset"); else if (k === "p") act("pause");
  else if (k === " ") { e.preventDefault(); const dir = new THREE.Vector3(); camera.getWorldDirection(dir); act("rig:" + (camera.position.x + dir.x * 1.2 < 0 ? "left" : "right")); }
});
addEventListener("keyup", (e) => keys.delete(e.key.toLowerCase()));
addEventListener("blur", () => keys.clear());

const ray = new THREE.Raycaster(); let drag = null;
function ndc(e) { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
function pickAt(e) { ray.setFromCamera(ndc(e), camera); const hit = ray.intersectObjects(view.pickables, true).find((h) => h.object.visible !== false); return hit ? { ...SandboxView.resolve(hit.object), point: hit.point } : null; }
const samples = [];   // flat throw velocity: recent held positions
function sample(p) { const t = performance.now() / 1000; samples.push({ t, p: p.clone() }); while (samples.length > 2 && t - samples[0].t > 0.12) samples.shift(); }
function flickVelocity() {
  if (samples.length < 2) return [0, 0, 0]; const a = samples[0], b = samples[samples.length - 1]; const dt = b.t - a.t;
  if (dt < 0.01 || performance.now() / 1000 - b.t > 0.08) return [0, 0, 0];   // held still before letting go: a drop
  const v = b.p.clone().sub(a.p).divideScalar(dt);
  // a screen flick has no depth: an upward flick also throws forward, the way a real toss leaves the hand
  const fwd = new THREE.Vector3(); camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
  const up = Math.max(0, v.y); v.addScaledVector(fwd, up * 0.9); v.y -= up * 0.35;
  return v.toArray();
}
canvas.addEventListener("pointerdown", (e) => {
  if (renderer && renderer.xr.isPresenting) return;
  if (mpLayer && xrSim) { const r = canvas.getBoundingClientRect(); mpRay.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera); if (mpLayer.select({ origin: mpRay.ray.origin.clone(), dir: mpRay.ray.direction.clone() }, mpRay)) return; } // the Class Session strip (mono preview)
  canvas.setPointerCapture(e.pointerId); const hit = pickAt(e);
  if (hit && hit.act) { if (!hit.locked) act(hit.act); drag = { id: e.pointerId, kind: "none" }; return; }
  if (hit && hit.obj) {
    const o = objectById(S, hit.obj);
    if (pair.on) {
      if (pair.ids.includes(o.id) || pair.ids.length >= 2 || !doGrab(o.id, "pair")) { drag = { id: e.pointerId, kind: "none" }; return; }
      pair.ids.push(o.id); moveHeld(S, o.id, [o.p[0], Math.max(o.p[1], 1.55), o.p[2] - 0.05]); drawBar(); drag = { id: e.pointerId, kind: "none" }; return;
    }
    if (doGrab(o.id, "mouse")) {
      const p = new THREE.Vector3(...o.p); const n = new THREE.Vector3(); camera.getWorldDirection(n);
      const lifted = p.clone().add(new THREE.Vector3(0, 0.08, 0));
      drag = { id: e.pointerId, kind: "obj", obj: o.id, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n.negate(), lifted), r: o.r };
      samples.length = 0; moveHeld(S, o.id, lifted.toArray()); sample(lifted); return;
    }
  }
  drag = { id: e.pointerId, kind: "look", x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch };
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag || drag.id !== e.pointerId) return;
  if (drag.kind === "look") { look.yaw = drag.yaw + (e.clientX - drag.x) * 0.005; look.pitch = Math.max(-1.2, Math.min(1.0, drag.pitch + (e.clientY - drag.y) * 0.004)); return; }
  if (drag.kind === "obj") {
    ray.setFromCamera(ndc(e), camera); const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(drag.plane, p)) return;
    p.y = Math.max(drag.r + 0.005, Math.min(2.6, p.y)); moveHeld(S, drag.obj, p.toArray()); sample(p);
  }
});
function endDrag(e) { if (!drag || drag.id !== e.pointerId) return; if (drag.kind === "obj") doRelease(drag.obj, flickVelocity()); drag = null; }
canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);

// ---------------- WebXR ----------------
let xrSession = null; const vrBtn = $("gsVR"), vrNote = $("gsVRNote");
async function checkXr() {
  let ok = false; if (navigator.xr && navigator.xr.isSessionSupported) { try { ok = await navigator.xr.isSessionSupported("immersive-vr"); } catch { ok = false; } }
  if (vrBtn) vrBtn.hidden = !ok; if (vrNote) vrNote.hidden = ok;
}
let baseRef = null, turn = 0;
function applyTurn() { if (!baseRef || typeof XRRigidTransform === "undefined") return; const h = turn / 2; try { renderer.xr.setReferenceSpace(baseRef.getOffsetReferenceSpace(new XRRigidTransform({ x: 0, y: 0, z: 0 }, { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }))); } catch (err) { console.warn(err); } }
if (vrBtn) vrBtn.addEventListener("click", async () => {
  if (xrSession) { await xrSession.end(); return; }
  try {
    // immersive-ar (passthrough) only inside a live Class Session on a capable headset, one immersive-vr retry; solo stays immersive-vr
    const opts = { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] };
    let session = null; gsXrMode = "immersive-vr";
    if (mpBoot && mpBoot.arOk && mpBoot.rt && mpBoot.rt.st.live) { try { session = await navigator.xr.requestSession("immersive-ar", opts); gsXrMode = "immersive-ar"; } catch (e) { console.warn("Gravity Sandbox: immersive-ar refused, using immersive-vr", e); } }
    if (!session) session = await navigator.xr.requestSession("immersive-vr", opts);
    xrSession = session; releaseAllHeld();
    session.addEventListener("end", () => { xrSession = null; baseRef = null; turn = 0; releaseAllHeld(); vrBtn.querySelector(".lbl").textContent = UI.enterVR; resize(); });
    await renderer.xr.setSession(session); vrBtn.querySelector(".lbl").textContent = UI.inVR; baseRef = renderer.xr.getReferenceSpace();
  } catch (err) { xrSession = null; console.warn(err); fail(UI.noVR); }
});
function pulse(i, k = 0.4, ms = 25) { const st = xin && xin.ctrl[i]; const g = st && st.source && st.source.gamepad; const h = g && g.hapticActuators && g.hapticActuators[0]; if (h && h.pulse) h.pulse(k, ms); }
const hands = [0, 1].map(() => ({ hist: [], obj: null, pokePrev: null, snapWas: false }));
/** The point that holds things: a pinch point for tracked hands, the grip pose for controllers. Returns a Matrix4. */
function handMatrix(i) {
  const st = xin.ctrl[i]; const m = new THREE.Matrix4();
  if (st.handInput && st.hand && st.hand.joints) { const a = st.hand.joints["index-finger-tip"], b = st.hand.joints["thumb-tip"], w = st.hand.joints.wrist; if (a && b && a.visible !== false) { const pa = a.getWorldPosition(new THREE.Vector3()), pb = b.getWorldPosition(new THREE.Vector3()); const q = (w || a).getWorldQuaternion(new THREE.Quaternion()); return m.compose(pa.add(pb).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)); } }
  const obj = st.grip || st.c; obj.updateMatrixWorld(); return m.copy(obj.matrixWorld);
}
const posOf = (m) => new THREE.Vector3().setFromMatrixPosition(m);
function xrGrab(i, r) {
  const H = hands[i]; if (H.obj) return; const hm = handMatrix(i); const hp = posOf(hm);
  let best = null, bd = 0.16;
  for (const o of S.objects) { if (o.held || o.gone > 0) continue; const d = hp.distanceTo(new THREE.Vector3(...o.p)) - o.r; if (d < bd) { bd = d; best = o; } }
  if (!best && r) { const hit = new THREE.Raycaster(r.origin, r.dir, 0, 6).intersectObjects(view.pickables, true)[0]; const res = hit && SandboxView.resolve(hit.object); if (res && res.act) { if (!res.locked && act(res.act)) pulse(i); return; } if (res && res.obj) best = objectById(S, res.obj); }
  if (best && doGrab(best.id, "xr" + i)) { H.obj = best.id; H.hist.length = 0; pulse(i, 0.5, 30); }
}
function xrRelease(i) {
  const H = hands[i]; if (!H.obj) return; const id = H.obj; H.obj = null;
  const h = H.hist; let v = [0, 0, 0];
  if (h.length >= 2) { const b = h[h.length - 1]; let a = h[0]; for (const s of h) if (b.t - s.t >= 0.05) a = s; const dt = b.t - a.t; if (dt > 0.005) v = b.p.clone().sub(a.p).divideScalar(dt).toArray(); }
  doRelease(id, v); pulse(i, 0.25, 15);
}
const xin = renderer ? new XRInput(THREE, renderer, scene, {
  onSelectStart: (i, r) => { if (mpLayer && mpLayer.select(r, mpRay)) return; xrGrab(i, r); }, // the Class Session strip sits in front of the room
  onSelectEnd: (i) => xrRelease(i),
  onScrubHours: () => {},
  onTogglePanel: () => act("pause"),   // B or Y: one-press pause (no panel exists in this lab)
  onHover: (i, r) => { const hit = new THREE.Raycaster(r.origin, r.dir, 0, 6).intersectObjects(view.pickables, true)[0]; xin.setRayLength(i, hit ? hit.distance : 1.5); },
}) : null;
if (xin) xin.ctrl.forEach((st, i) => { st.c.addEventListener("squeezestart", () => xrGrab(i, null)); st.c.addEventListener("squeezeend", () => xrRelease(i)); });
const POKE_R = 0.035; window.__gs.hands = hands;
function xrFrame() {
  const now = performance.now() / 1000;
  for (let i = 0; i < 2; i++) {
    const st = xin.ctrl[i]; if (!st || !st.source) continue; const H = hands[i]; const hm = handMatrix(i); const hp = posOf(hm);
    H.hist.push({ t: now, p: hp.clone() }); while (H.hist.length > 2 && now - H.hist[0].t > 0.12) H.hist.shift();
    if (H.obj) {   // held: the object's grip empty sits in the hand, -Z along the handle
      const mesh = view.meshes.get(H.obj); const g = mesh && mesh.userData.grip; const wm = g ? hm.clone().multiply(g.clone().invert()) : hm.clone();
      const p = new THREE.Vector3(), qq = new THREE.Quaternion(), sc = new THREE.Vector3(); wm.decompose(p, qq, sc);
      moveHeld(S, H.obj, p.toArray()); if (mesh) { mesh.position.copy(p); mesh.quaternion.copy(qq); }
    }
    // poke: a fingertip or controller tip touching an icon or a button presses it once
    let tip = hp; if (st.handInput && st.hand && st.hand.joints && st.hand.joints["index-finger-tip"]) tip = st.hand.joints["index-finger-tip"].getWorldPosition(new THREE.Vector3());
    let poked = null; for (const pk of view.pickables) { if (!pk.userData.act) continue; const c = pk.getWorldPosition(new THREE.Vector3()); if (c.distanceTo(tip) < POKE_R + 0.03) { poked = pk.userData.locked ? null : pk.userData.act; break; } }
    if (poked && poked !== H.pokePrev && !H.obj) { if (act(poked)) pulse(i); }
    H.pokePrev = poked;
    // snap turn on the right stick (comfort); smooth locomotion stays off in a classroom Guardian
    const gp = st.source.gamepad; const x = gp && gp.axes.length >= 4 ? gp.axes[2] : 0;
    if (st.source.handedness === "right") { const on = Math.abs(x) > 0.7; if (on && !H.snapWas) { turn += x > 0 ? -Math.PI / 6 : Math.PI / 6; applyTurn(); } H.snapWas = on; }
  }
}

// ---------------- loop ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  const presenting = renderer.xr.isPresenting;
  view.ribbonScale = presenting || xrSim ? 2 : 1;   // headset: twice Leo's widths, same ratios
  if (presenting && !view.switchersOn) { view.setSwitchersVisible(true); view.switchersOn = true; } else if (!presenting && view.switchersOn) { view.switchersOn = false; resize(); }
  if (presenting) xrFrame(); else if (xrSim) simHead(); else flatCamera(dt);
  // Cabin wall dither (uWallFade) stays off: ISS v2.0 is a spacewalk, not a rack-lined cabin.
  ENV_UNIFORMS.uWallFade.value = 0;
  if (presenting && ENV_UNIFORMS.uHead.value) renderer.xr.getCamera().getWorldPosition(ENV_UNIFORMS.uHead.value);
  if (xin) xin.update(dt);
  step(S, dt);
  view.update(dt, presenting ? Object.fromEntries(hands.filter((h) => h.obj).map((h) => [h.obj, true])) : {});
  updateLightMask(scene);
  if (mpLayer) { const g = scene.getObjectByName("vr-mp"), on = presenting || xrSim; if (g) g.visible = on; if (on) mpLayer.frame(dt, presenting ? renderer.xr.getCamera() : camera); } // classmates only in the headset (or ?xrsim=1)
  if (xrSim && !presenting && !xrMono) renderStereo(); else { renderer.render(scene, camera); }
  window.__gs.frames++;
}
const stereo = new THREE.StereoCamera(); stereo.eyeSep = 0.064;
function simHead() {
  camera.fov = SIM_FOV; camera.aspect = xrMono ? layout.w / layout.h : (layout.w / 2) / layout.h; camera.updateProjectionMatrix();
  camera.position.set(SIM_X, SIM_EYE, SIM_Z); camera.rotation.set(-SIM_PITCH * Math.PI / 180, SIM_YAW * Math.PI / 180, 0, "YXZ"); camera.updateMatrixWorld();
}
function renderStereo() {
  stereo.update(camera); const w = layout.w, h = layout.h, hw = Math.floor(w / 2);
  const prevAutoClear = renderer.autoClear;
  const prevShadowAuto = renderer.shadowMap.autoUpdate;
  renderer.autoClear = false;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = (window.__gs.frames % 2 === 0);
  renderer.setScissorTest(true);
  renderer.setScissor(0, 0, hw, h); renderer.setViewport(0, 0, hw, h);
  renderer.clear(true, true, true);
  renderer.render(scene, stereo.cameraL);
  renderer.shadowMap.needsUpdate = false;
  renderer.setScissor(hw, 0, w - hw, h); renderer.setViewport(hw, 0, w - hw, h);
  renderer.clear(true, true, true);
  renderer.render(scene, stereo.cameraR);
  renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h);
  renderer.autoClear = prevAutoClear;
  renderer.shadowMap.autoUpdate = prevShadowAuto;
}
if (statusEl) statusEl.hidden = true;
drawBar(); checkXr(); resize();
if (renderer) renderer.setAnimationLoop(frame);
// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1 ----------
if (MP_CTX) {
  let envCache = null, envAt = 0;
  // Passthrough hides the scenery around the bench: sky half-domes, and inside each world the big backdrop, walls and
  // distant terrain (any mesh over ENV_MIN_R m in radius: terrain, walls, deck rails). The bench, the rigs, the objects and small props stay in the room.
  // A mesh joins the set once, while it is visible (hidden colliders never do), and stays in it, so turning passthrough
  // off restores exactly the meshes it hid.
  const ENV_MIN_R = 0.45, envSet = new Set(), wp = new THREE.Vector3(), wq = new THREE.Quaternion(), ws = new THREE.Vector3();
  const inWorld = (o) => { for (let p = o.parent; p && p !== view.root; p = p.parent) if (/^(left|right):/.test(p.name || "")) return true; return false; };
  const big = (o) => { const g = o.geometry; if (!g) return false; if (!g.boundingSphere) g.computeBoundingSphere(); o.updateWorldMatrix(true, false); o.matrixWorld.decompose(wp, wq, ws); return g.boundingSphere.radius * Math.max(ws.x, ws.y, ws.z) > ENV_MIN_R; };
  const env = () => {
    const now = performance.now(); if (envCache && now - envAt < 1000) return envCache;
    view.root.traverse((o) => { if (o.isMesh && o.visible && !envSet.has(o) && (/sky/i.test(o.name || "") || (inWorld(o) && big(o)))) envSet.add(o); });
    envCache = [...envSet].filter((o) => o.parent); envAt = now; return envCache;
  };
  const anchor = () => ({ x: 0, y: 0.9, z: 0, yaw: 0 });
  const bridge = {
    S, mpEvents, anchor, env,
    act: (id) => act(id, true), syncUrl, refresh: () => drawBar(),
    lock(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; if (on) releaseAllHeld(); drawBar(); },
    toast: mpToast, sceneStats: () => (mpLayer ? mpLayer.stats() : null),
    applyPassthrough: () => { if (mpLayer) mpLayer.applyPolicy(); }
  };
  import("./gs-mp.js?v=20261212f").then(async ({ startSandboxMp, MP_HUD_POSE, PEER_RING }) => {
    const { boot } = await startSandboxMp(bridge, { hdr: $("gsTop"), controls: $("gsBar"), stage: document.body });
    if (!boot || !renderer) return;
    mpBoot = boot;
    const { attachLabXr } = await import("../vr-mp/vr-mp-lab.js");
    mpLayer = await attachLabXr(THREE, { boot, renderer, scene, camera, anchor, environment: env, hudPose: MP_HUD_POSE, peerRing: PEER_RING, isAr: () => gsXrMode === "immersive-ar" && !!xrSession, reducedMotion: () => calm, backdropColor: "#050a1e" });
    window.__gs.mp = mpLayer;
  }).catch((e) => console.warn("Gravity Sandbox: Class Session unavailable", e));
}
export { S };
