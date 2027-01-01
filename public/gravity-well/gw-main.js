// Gravity Well Sandbox VR: entry point. Renderer, flat input (mouse, touch, keys) and WebXR (Quest 3 and 3S controllers
// and hands), the same shell as the Split-World Gravity Sandbox: Enter VR shows only when immersive-vr is supported,
// local-floor reference space, optional hand-tracking, Night Sky's XRInput for rays and hand joints. In the headset there
// is no panel and no HUD: the only text is the name label on each object, and pause is the B or Y button.
import * as THREE from "../vendor/three/three.module.min.js";
import { XRInput } from "../night-sky/ns-input.js";
import { createVRPanel } from "../shared/vr-kit/panel.js";
import { SHEET, SUNS, SUN_ORDER, THROW, NUDGE, LAYOUT, LOOK, ENV_LOOK } from "./gw-config.js";
import { parseState, serializeState } from "./gw-state.js";
import * as P from "./gw-physics.js";
import { WellView } from "./gw-scene.js";
import { Chimes } from "./gw-audio.js";
import { UI, SUN_NAMES } from "./gw-strings.js";

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const statusEl = $("gwStatus");
const fail = (msg) => { if (statusEl) { statusEl.hidden = false; statusEl.textContent = msg; } };
const url = parseState(location.search);
const calm = q.get("calm") === "1" || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
const lowEnd = q.get("lowend") === "1" || (typeof navigator !== "undefined" && typeof navigator.deviceMemory === "number" && navigator.deviceMemory > 0 && navigator.deviceMemory <= 4);
const S = P.createSim({ sun: url.sun }); P.setWedges(S, url.wedges);
// ?xrsim=1: flat headset-view preview (no panels, the same room as in the headset). Side-by-side stereo unless xr_mono=1.
const xrSim = q.get("xrsim") === "1", xrMono = q.get("xr_mono") === "1";
const num = (k, d) => (q.get(k) != null && Number.isFinite(+q.get(k)) ? +q.get(k) : d);
const SIM = { eye: num("xr_eye", 1.55), fov: num("xr_fov", 90), x: num("xr_x", 0), z: num("xr_z", 0.05), pitch: num("xr_pitch", 34), yaw: num("xr_yaw", 0) };
if (xrSim) {
  document.body.classList.add("gw-xrsim", "gw-noui");
  const ex = document.createElement("button"); ex.type = "button"; ex.className = "gw-xrsim-exit"; ex.textContent = UI.exitPreview;
  ex.addEventListener("click", () => { document.body.classList.remove("gw-xrsim", "gw-noui"); ex.remove(); hint.remove(); });
  document.body.appendChild(ex);
  const hint = document.createElement("div"); hint.className = "gw-xrsim-hint"; hint.textContent = UI.xrHint;
  document.body.appendChild(hint);
  const hideHint = () => { hint.style.opacity = "0"; };
  window.addEventListener("pointerdown", hideHint, { once: true });
  window.addEventListener("keydown", hideHint, { once: true });
}
if (!url.ui) document.body.classList.add("gw-noui");

const canvas = $("gwCanvas");
let renderer;
// Class Session (multiplayer) only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1. alpha only then (Class Passthrough clears to
// alpha 0); solo keeps its opaque context byte for byte.
const MP_CTX = ["board", "teacher", "mp", "mplocal", "mplite"].some((k) => q.has(k));
const mpLock = { on: false, reason: "" }, mpRay = new THREE.Raycaster(), mpEvents = { resets: 0 }; let mpLayer = null, mpBoot = null, gwXrMode = "immersive-vr";
const MP_HELD = /^(sun|heavier|lighter|wedges|reset)$/; // shared inputs a locked student watches instead (pause stays free)
const mpToast = (m) => { if (!statusEl) return; statusEl.hidden = false; statusEl.textContent = m; clearTimeout(mpToast.t); mpToast.t = setTimeout(() => { if (statusEl.textContent === m) statusEl.hidden = true; }, 2400); };
const mpBlocked = () => { if (!mpLock.on) return false; mpToast(mpLock.reason || "Teacher is demoing"); return true; };
const mpSpawn = (...a) => (mpBlocked() ? null : P.spawnHeld(...a)); // a locked student does not launch marbles
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: !lowEnd, alpha: MP_CTX, powerPreference: "high-performance", preserveDrawingBuffer: q.has("shot") }); }
catch (e) { fail(UI.noGL); }
const scene = new THREE.Scene(); scene.background = new THREE.Color(LOOK.clear);
const camera = new THREE.PerspectiveCamera(60, 1, 0.02, 200);
// flat screens sit farther back than an arm's length, so name labels draw larger there (the headset keeps true size)
const wedgeNear = q.get("wedgenear") === "fade" ? "fade" : "boost";
const view = new WellView(THREE, S, { calm, lowEnd, labelScale: xrSim ? 1 : 1.6, wedgeNear }); scene.add(view.root);
// GW-1 VR Console: left Well Telemetry + right Launch Controls on the 1.20 m cockpit arc (56 px text, 112 px buttons)
const gwVrRig = new THREE.Group();
gwVrRig.visible = false;
scene.add(gwVrRig);
const vrTelem = createVRPanel({
  title: "Well Telemetry",
  width: 1024,
  height: 540,
  worldWidth: 0.86,
  fontPx: 56,
  titleFontPx: 68,
  buttonHeight: 112,
  columns: 1,
  readouts: [
    { id: "star", label: "Star", value: SUN_NAMES[S.sun.id] || "Yellow Star", color: "#E6A82E" },
    { id: "depth", label: "Well Depth", value: Math.round(S.depth * 100) + " cm", color: "#56B4E9" },
    { id: "active", label: "Marbles", value: S.marbles.length + " / 12", color: "#F4EFE6" },
    { id: "fans", label: "Kepler Fans", value: S.wedgesOn ? "On" : "Off", color: "#009E73" },
  ],
  THREE,
});
const vrCtrl = createVRPanel({
  title: "Launch Controls",
  width: 1024,
  height: 620,
  worldWidth: 0.86,
  fontPx: 56,
  titleFontPx: 68,
  buttonHeight: 112,
  columns: 2,
  buttons: [
    { id: "launch", label: "Launch Marble", active: true, colSpan: 2 },
    { id: "wedges", label: "Kepler Fans", active: !!S.wedgesOn },
    { id: "pause", label: S.paused ? "Resume" : "Pause", active: !!S.paused },
    { id: "reset", label: "Reset Well" },
    { id: "exit", label: "Exit VR", variant: "danger" },
  ],
  THREE,
});
if (vrTelem.mesh) {
  vrTelem.mesh.position.set(-0.42, 1.36, -1.07);
  vrTelem.mesh.lookAt(SIM.x, SIM.eye, SIM.z);
  vrTelem.mesh.renderOrder = 20;
  gwVrRig.add(vrTelem.mesh);
}
if (vrCtrl.mesh) {
  vrCtrl.mesh.position.set(0.42, 1.36, -1.07);
  vrCtrl.mesh.lookAt(SIM.x, SIM.eye, SIM.z);
  vrCtrl.mesh.renderOrder = 20;
  gwVrRig.add(vrCtrl.mesh);
}
let vrPanelKey = "";
function syncVrPanels(force = false) {
  const key = [S.sun.id, Math.round(S.depth * 100), S.marbles.length, S.wedgesOn ? 1 : 0, S.paused ? 1 : 0].join("|");
  if (!force && key === vrPanelKey) return;
  vrPanelKey = key;
  vrTelem.setReadouts([
    { id: "star", label: "Star", value: SUN_NAMES[S.sun.id] || "Yellow Star", color: "#E6A82E" },
    { id: "depth", label: "Well Depth", value: Math.round(S.depth * 100) + " cm", color: "#56B4E9" },
    { id: "active", label: "Marbles", value: S.marbles.length + " / 12", color: "#F4EFE6" },
    { id: "fans", label: "Kepler Fans", value: S.wedgesOn ? "On" : "Off", color: "#009E73" },
  ]);
  vrCtrl.setButtons([
    { id: "launch", label: "Launch Marble", active: true, colSpan: 2 },
    { id: "wedges", label: "Kepler Fans", active: !!S.wedgesOn },
    { id: "pause", label: S.paused ? "Resume" : "Pause", active: !!S.paused },
    { id: "reset", label: "Reset Well" },
    { id: "exit", label: "Exit VR", variant: "danger" },
  ]);
  vrTelem.render();
  vrCtrl.render();
}
function handleVrButton(id) {
  if (id === "launch") { launch(P.nextBody(S), 0.36, 0, 0, -0.55); syncVrPanels(true); return true; }
  if (id === "wedges" || id === "pause" || id === "reset") { act(id); syncVrPanels(true); return true; }
  if (id === "exit") {
    if (renderer && renderer.xr.isPresenting && xrSession) { xrSession.end().catch(() => {}); }
    else { document.body.classList.remove("gw-xrsim", "gw-noui"); gwVrRig.visible = false; }
    return true;
  }
  return false;
}
if (renderer) { renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, lowEnd ? 1 : 2)); renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local-floor"); renderer.setClearColor(LOOK.clear, 1); renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1; }
function sceneStats() {
  let tris = 0, meshes = 0;
  scene.traverse((o) => {
    if (!o.isMesh || o.visible === false) return;
    const g = o.geometry; if (!g) return; meshes++;
    tris += (g.index ? g.index.count : (g.attributes.position ? g.attributes.position.count : 0)) / 3;
  });
  const info = renderer ? renderer.info : { render: { calls: 0 }, memory: {} };
  return { tris: Math.round(tris), meshes, draws: info.render.calls, geometries: info.memory.geometries || 0, textures: info.memory.textures || 0 };
}
const chimes = new Chimes();
const unlockAudio = () => chimes.unlock();
addEventListener("pointerdown", unlockAudio, { capture: true }); addEventListener("keydown", unlockAudio, { capture: true });
document.addEventListener("visibilitychange", () => chimes.setMuted(document.hidden || S.paused));

// ---------------- actions (one path for the flat bar, keys, 3D presses and the headset) ----------------
function syncUrl() { url.sun = S.sun.id; url.wedges = S.wedgesOn; const s = serializeState(url); history.replaceState(null, "", location.pathname + (s ? "?" + s : "") + location.hash); }
function act(id, remote = false) {
  if (!id) return false; const [k, a] = id.split(":"); let ok = false;
  if (!remote && MP_HELD.test(k) && mpBlocked()) return false; // Class Session: Demo Lock, Observer or Freeze
  if (k === "sun") { ok = P.setSun(S, a); if (ok) syncUrl(); }
  else if (k === "heavier") ok = P.nudgeSun(S, NUDGE.flatStep);
  else if (k === "lighter") ok = P.nudgeSun(S, -NUDGE.flatStep);
  else if (k === "wedges") { P.setWedges(S, !S.wedgesOn); view.pressButton("wedges"); syncUrl(); ok = true; }
  else if (k === "reset") { releaseAll(); P.resetAll(S); view.pressButton("reset"); syncUrl(); ok = true; if (!remote) mpEvents.resets++; } // a reset travels as an event counter
  else if (k === "pause") { P.setPaused(S, !S.paused); chimes.setMuted(S.paused); ok = true; }
  drawBar(); return ok;
}
/** Review and test hook: launch a marble with a sheet velocity directly (skips the hand mapping). */
function launch(body, x, z, vx, vz) { const m = P.spawnHeld(S, body, x, z); if (!m) return null; P.release(S, m.id, 0, 0); m.vx = vx; m.vz = vz; return m.id; }
/** Review hook: run the sim forward (e.g. to let trails form for a still) in fixed frames. */
function advance(sec, fps = 60) { const n = Math.round(sec * fps); for (let i = 0; i < n; i++) P.step(S, 1 / fps); S.events.length = 0; }
window.__gw = { S, P, act, view, camera, renderer, launch, advance, frames: 0, assetsReady: false, stats: sceneStats, nearPoints: [] };
const startShippedAssets = () => view.loadShipped().then(() => {
  if (view.starMap) {
    scene.background = view.starMap;
    if ("backgroundIntensity" in scene) scene.backgroundIntensity = ENV_LOOK.backgroundIntensity;
    if (scene.backgroundRotation) scene.backgroundRotation.set(-Math.PI / 6, 0, Math.PI);
  }
  window.__gw.assetsReady = true;
}).catch(() => { window.__gw.assetsReady = true; });
if (document.readyState === "complete") setTimeout(startShippedAssets, 0); else window.addEventListener("load", () => setTimeout(startShippedAssets, 0), { once: true });

// ---------------- flat icon bar (no numbers, no prompts) ----------------
const bar = $("gwBar");
const dot = (c, r) => `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="${r}" fill="#${c.toString(16).padStart(6, "0")}"/><circle cx="12" cy="12" r="${r + 2.5}" fill="none" stroke="#${c.toString(16).padStart(6, "0")}" stroke-opacity="0.35" stroke-width="2"/></svg>`;
const SVG = {
  pause: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M9 6v12M15 6v12"/></svg>',
  play: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13l10-6.5z"/></svg>',
  heavier: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8c4 0 5 9 9 9s5-9 9-9"/><path d="M12 3v6M9.5 6.5 12 9l2.5-2.5"/></svg>',
  lighter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12c4 0 5 3 9 3s5-3 9-3"/><path d="M12 9V3M9.5 5.5 12 3l2.5 2.5"/></svg>',
  wedges: '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="18" r="2"/><path d="M5 18 L13 3 A15 15 0 0 1 17 5 Z" opacity="0.9"/><path d="M5 18 L19 8 A15 15 0 0 1 20 12 Z" opacity="0.65"/><path d="M5 18 L21 16 A15 15 0 0 1 21 19 Z" opacity="0.45"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/></svg>',
};
const SUN_UI = { light: UI.sunLight, medium: UI.sunMedium, heavy: UI.sunHeavy };
function drawBar() {
  if (!bar) return;
  const b = (actId, label, svg, pressed) => `<button type="button" class="gw-ib" data-act="${actId}" aria-label="${label}" title="${label}"${pressed == null ? "" : ` aria-pressed="${pressed}"`}>${svg}</button>`;
  bar.innerHTML = `<div class="gw-group suns" role="group">${SUN_ORDER.map((id) => b("sun:" + id, SUN_UI[id], dot(SUNS[id].color, 4 + SUN_ORDER.indexOf(id) * 1.6), S.sun.id === id)).join("")}</div>`
    + `<div class="gw-group">${b("lighter", UI.lighter, SVG.lighter)}${b("heavier", UI.heavier, SVG.heavier)}</div>`
    + `<div class="gw-group">${b("wedges", UI.wedges, SVG.wedges, S.wedgesOn)}${b("reset", UI.reset, SVG.reset + '<span class="nm">' + UI.resetShort + '</span>')}${b("pause", S.paused ? UI.resume : UI.pause, S.paused ? SVG.play : SVG.pause, S.paused)}</div>`;
}
if (bar) bar.addEventListener("click", (e) => { const t = e.target.closest("[data-act]"); if (t && !t.disabled) act(t.dataset.act); });

// ---------------- flat camera: orbit around the sheet ----------------
const layout = { w: 1, h: 1, portrait: false };
const look = { yaw: 0, pitch: 0.7, dist: 2.75 };
const TARGET = new THREE.Vector3(0, 0.78, SHEET.centerZ + 0.02);
function resize() {
  const w = innerWidth, h = innerHeight; layout.w = w; layout.h = h; layout.portrait = w / h < 0.8;
  if (!renderer || renderer.xr.isPresenting) return;
  renderer.setSize(w, h, false); camera.aspect = w / h;
  camera.fov = xrSim ? SIM.fov : layout.portrait ? 60 : w / h < 1.2 ? 56 : 48; camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
function flatCamera() {
  const d = look.dist * (layout.portrait ? 1.3 : 1), p = look.pitch + (layout.portrait ? 0.32 : 0);
  camera.position.set(TARGET.x + d * Math.sin(look.yaw) * Math.cos(p), TARGET.y + d * Math.sin(p), TARGET.z + d * Math.cos(look.yaw) * Math.cos(p));
  camera.lookAt(TARGET.x, TARGET.y - (layout.portrait ? 0.05 : 0), TARGET.z);
}
addEventListener("keydown", (e) => {
  if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
  const k = e.key.toLowerCase();
  if (k === "r") act("reset"); else if (k === "p") act("pause"); else if (k === "f") act("wedges");
  else if (k === "=" || k === "+") act("heavier"); else if (k === "-") act("lighter");
  else if (k === "arrowleft") look.yaw -= 0.08; else if (k === "arrowright") look.yaw += 0.08;
});

const ray = new THREE.Raycaster(); let drag = null;
function ndc(e) { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
function pickAt(e) { ray.setFromCamera(ndc(e), camera); const hit = ray.intersectObjects(view.pickables, true).find((h) => visible(h.object) && !h.object.userData.isLabel); return hit ? { ...WellView.resolve(hit.object), point: hit.point } : null; }
function visible(o) { while (o) { if (o.visible === false) return false; o = o.parent; } return true; }
/** Where the pointer ray meets the curved sheet, in sheet coordinates (x, z). Iterates plane hits at the local height. */
function sheetPoint(e) {
  ray.setFromCamera(ndc(e), camera); const o = ray.ray.origin, d = ray.ray.direction; let y = SHEET.rimY, x = 0, z = 0;
  for (let i = 0; i < 4; i++) { if (Math.abs(d.y) < 1e-4) return null; const t = (y - o.y) / d.y; if (t < 0) return null; x = o.x + d.x * t; z = o.z + d.z * t - SHEET.centerZ; y = Math.hypot(x, z) <= SHEET.radius ? P.sheetHeight(S, x, z) : SHEET.rimY; }
  return { x, z };
}
const samples = [];
function sample(p) { const t = performance.now() / 1000; samples.push({ t, x: p.x, z: p.z }); while (samples.length > 2 && t - samples[0].t > 0.1) samples.shift(); }
function flick() {
  if (samples.length < 2) return [0, 0]; const a = samples[0], b = samples[samples.length - 1], dt = b.t - a.t;
  if (dt < 0.008 || performance.now() / 1000 - b.t > 0.08) return [0, 0];
  return [(b.x - a.x) / dt, (b.z - a.z) / dt];
}
function inBin(x, z) { const Z = view.zones(); return Math.hypot(x - Z.bin.x, z + SHEET.centerZ - Z.bin.z) < Z.binR * 1.1; }
function inTray(x, z) { const Z = view.zones(); return Math.abs(x - Z.tray.x) < Z.trayW / 2 + 0.02 && Math.abs(z + SHEET.centerZ - Z.tray.z) < Z.trayD / 2 + 0.03; }
function holdMarble(id, e) { drag = { id: e.pointerId, kind: "marble", m: id }; samples.length = 0; const p = sheetPoint(e); if (p) { P.moveHeld(S, id, p.x, p.z); sample(p); } }
canvas.addEventListener("pointerdown", (e) => {
  if (renderer && renderer.xr.isPresenting) return;
  if (gwVrRig.visible && vrCtrl.mesh) {
    ray.setFromCamera(ndc(e), camera);
    const hitP = ray.intersectObject(vrCtrl.mesh, false)[0];
    if (hitP && hitP.uv) {
      const btn = vrCtrl.hitTestUV(hitP.uv.x, hitP.uv.y);
      if (btn && handleVrButton(btn.id)) return;
    }
  }
  try { canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or already-released pointer */ }
  const hit = pickAt(e); const sp = sheetPoint(e);
  if (hit && hit.button) { act(hit.button === "reset" ? "reset" : "wedges"); drag = { id: e.pointerId, kind: "none" }; return; }
  if (hit && hit.activeSun && mpBlocked()) { drag = { id: e.pointerId, kind: "none" }; return; } // the sun's mass is shared
  if (hit && hit.standSun) { act("sun:" + hit.standSun); drag = { id: e.pointerId, kind: "none" }; return; }
  if (hit && hit.activeSun) { drag = { id: e.pointerId, kind: "sun", y: e.clientY }; return; }
  if (hit && hit.marble != null && P.catchMarble(S, hit.marble)) { holdMarble(hit.marble, e); return; }
  if (hit && hit.trayBody && sp) { const m = mpSpawn(S, hit.trayBody, sp.x, sp.z); if (m) { holdMarble(m.id, e); return; } }
  const onSheet = sp && Math.hypot(sp.x, sp.z) <= SHEET.radius && Math.hypot(sp.x, sp.z) > P.sunRadius(S) * 1.1;
  if (!hit && onSheet) { const m = mpSpawn(S, P.nextBody(S), sp.x, sp.z); if (m) { holdMarble(m.id, e); return; } }
  drag = { id: e.pointerId, kind: "look", x: e.clientX, y: e.clientY, yaw: look.yaw, pitch: look.pitch };
});
let hover = null;
function updateHover(e) {
  if ((renderer && renderer.xr.isPresenting) || drag) { hover = null; return; }
  const hit = pickAt(e);
  hover = (hit && hit.trayBody) ? { trayBody: hit.trayBody } : null;
}
canvas.addEventListener("pointermove", (e) => {
  updateHover(e);
  if (!drag || drag.id !== e.pointerId) return;
  if (drag.kind === "look") { look.yaw = drag.yaw - (e.clientX - drag.x) * 0.005; look.pitch = Math.max(0.15, Math.min(1.35, drag.pitch + (e.clientY - drag.y) * 0.004)); return; }
  if (drag.kind === "sun") { P.nudgeSun(S, (e.clientY - drag.y) * 0.004); drag.y = e.clientY; return; }
  if (drag.kind === "marble") { const p = sheetPoint(e); if (p) { P.moveHeld(S, drag.m, p.x, p.z); sample(p); } }
});
canvas.addEventListener("pointerleave", () => { if (!drag) hover = null; });
function endDrag(e) {
  if (!drag || drag.id !== e.pointerId) return;
  if (drag.kind === "marble") {
    const m = P.marbleById(S, drag.m);
    if (m && (inBin(m.x, m.z) || inTray(m.x, m.z))) P.removeMarble(S, m.id, "bin");
    else { const v = flick(); P.release(S, drag.m, v[0], v[1], THROW.gainFlat); }
  }
  drag = null;
}
canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
canvas.addEventListener("wheel", (e) => { const hit = pickAt(e); if (hit && hit.activeSun) { e.preventDefault(); P.nudgeSun(S, e.deltaY > 0 ? NUDGE.flatStep : -NUDGE.flatStep); } else { look.dist = Math.max(1.2, Math.min(3.4, look.dist * (e.deltaY > 0 ? 1.06 : 0.94))); } }, { passive: false });
function releaseAll() { if (drag && drag.kind === "marble") P.release(S, drag.m, 0, 0); drag = null; for (const H of hands) xrDrop(H); }

// ---------------- WebXR ----------------
let xrSession = null; const vrBtn = $("gwVR"), vrNote = $("gwVRNote");
async function checkXr() {
  let ok = false; if (navigator.xr && navigator.xr.isSessionSupported) { try { ok = await navigator.xr.isSessionSupported("immersive-vr"); } catch { ok = false; } }
  if (vrBtn) vrBtn.hidden = !ok; if (vrNote) vrNote.hidden = ok;
}
let baseRef = null, turn = 0;
function applyTurn() { if (!baseRef || typeof XRRigidTransform === "undefined") return; const h = turn / 2; try { renderer.xr.setReferenceSpace(baseRef.getOffsetReferenceSpace(new XRRigidTransform({ x: 0, y: 0, z: 0 }, { x: 0, y: Math.sin(h), z: 0, w: Math.cos(h) }))); } catch (err) { console.warn(err); } }
if (vrBtn) vrBtn.addEventListener("click", async () => {
  unlockAudio();
  if (xrSession) { await xrSession.end(); return; }
  try {
    // immersive-ar (passthrough) only inside a live Class Session on a capable headset, one immersive-vr retry; solo stays immersive-vr
    const opts = { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] };
    let session = null; gwXrMode = "immersive-vr";
    if (mpBoot && mpBoot.arOk && mpBoot.rt && mpBoot.rt.st.live) { try { session = await navigator.xr.requestSession("immersive-ar", opts); gwXrMode = "immersive-ar"; } catch (e) { console.warn("Gravity Well: immersive-ar refused, using immersive-vr", e); } }
    if (!session) session = await navigator.xr.requestSession("immersive-vr", opts);
    xrSession = session; releaseAll();
    session.addEventListener("end", () => { xrSession = null; baseRef = null; turn = 0; releaseAll(); vrBtn.querySelector(".lbl").textContent = UI.enterVR; resize(); });
    await renderer.xr.setSession(session); vrBtn.querySelector(".lbl").textContent = UI.inVR; baseRef = renderer.xr.getReferenceSpace();
  } catch (err) { xrSession = null; console.warn(err); fail(UI.noVR); }
});
function pulse(i, k = 0.4, ms = 25) { const st = xin && xin.ctrl[i]; const g = st && st.source && st.source.gamepad; const h = g && g.hapticActuators && g.hapticActuators[0]; if (h && h.pulse) h.pulse(k, ms); }
const hands = [0, 1].map((i) => ({ i, hist: [], kind: null, id: null, y0: 0, pokePrev: null, snapWas: false, pos: new THREE.Vector3() }));
function handPos(i) {
  const st = xin.ctrl[i];
  if (st.handInput && st.hand && st.hand.joints) { const a = st.hand.joints["index-finger-tip"], b = st.hand.joints["thumb-tip"]; if (a && b && a.visible !== false) return a.getWorldPosition(new THREE.Vector3()).add(b.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5); }
  const o = st.grip || st.c; o.updateMatrixWorld(); return new THREE.Vector3().setFromMatrixPosition(o.matrixWorld);
}
const toSheet = (w) => ({ x: w.x, z: w.z - SHEET.centerZ });
function xrGrab(i, r) {
  const H = hands[i]; if (H.kind) return; const hp = handPos(i); let best = null, bd = 0.1;
  const consider = (p, rad, pick) => { const d = hp.distanceTo(p) - rad; if (d < bd) { bd = d; best = pick; } };
  for (const m of S.marbles) if (!m.fade && !m.held) consider(view.marbleMeshes.get(m.id) ? view.marbleMeshes.get(m.id).getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(m.x, SHEET.rimY, m.z + SHEET.centerZ), m.radius, { marble: m.id });
  for (const [body, mesh] of Object.entries(view.trayMarbles)) consider(mesh.getWorldPosition(new THREE.Vector3()), 0.02, { trayBody: body });
  for (const [id, mesh] of Object.entries(view.standSuns)) if (mesh.visible) consider(mesh.getWorldPosition(new THREE.Vector3()), SUNS[id].radius, { standSun: id });
  consider(view.activeSun.getWorldPosition(new THREE.Vector3()), P.sunRadius(S), { activeSun: S.sun.id });
  if (!best && r) { const hit = new THREE.Raycaster(r.origin, r.dir, 0, 6).intersectObjects(view.pickables, true).find((h) => visible(h.object) && !h.object.userData.isLabel); best = hit && WellView.resolve(hit.object); }
  if (!best) return;
  if (best.button) { act(best.button === "reset" ? "reset" : "wedges"); pulse(i); return; }
  if (best.marble != null && P.catchMarble(S, best.marble)) { H.kind = "marble"; H.id = best.marble; }
  else if (best.trayBody) { const s = toSheet(hp); const m = mpSpawn(S, best.trayBody, s.x, s.z); if (m) { H.kind = "marble"; H.id = m.id; } }
  else if (best.standSun) { H.kind = "standSun"; H.id = best.standSun; }
  else if (best.activeSun) { H.kind = "sun"; H.y0 = hp.y; }
  if (H.kind) { H.hist.length = 0; pulse(i, 0.5, 30); }
}
function xrDrop(H) { if (H.kind === "marble") P.release(S, H.id, 0, 0); if (H.kind === "standSun") view.standSuns[H.id].position.set(0, SUNS[H.id].radius * 0.8 + 0.012, 0); H.kind = null; H.id = null; view.sunLift = 0; }
function xrRelease(i) {
  const H = hands[i]; if (!H.kind) return; const hp = handPos(i);
  if (H.kind === "marble") {
    const h = H.hist; let v = [0, 0];
    if (h.length >= 2) { const b = h[h.length - 1]; let a = h[0]; for (const s of h) if (b.t - s.t >= 0.05) a = s; const dt = b.t - a.t; if (dt > 0.005) v = [(b.p.x - a.p.x) / dt, (b.p.z - a.p.z) / dt]; }
    const s = toSheet(hp), Z = view.zones();
    const overBin = Math.hypot(hp.x - Z.bin.x, hp.z - Z.bin.z) < Z.binR * 1.2 && hp.y < Z.bin.y + 0.25;
    const overTray = Math.abs(hp.x - Z.tray.x) < Z.trayW / 2 + 0.03 && Math.abs(hp.z - Z.tray.z) < Z.trayD / 2 + 0.04 && hp.y < Z.tray.y + 0.2;
    if (overBin || overTray) { P.removeMarble(S, H.id, "bin"); H.kind = null; H.id = null; return; }
    P.moveHeld(S, H.id, s.x, s.z); P.release(S, H.id, v[0], v[1], THROW.gainXR);
  } else if (H.kind === "standSun") {
    const s = toSheet(hp); if (Math.hypot(s.x, s.z) < SHEET.radius + 0.1) act("sun:" + H.id);
  }
  xrDrop(H); pulse(i, 0.25, 15);
}
const xin = renderer ? new XRInput(THREE, renderer, scene, {
  onSelectStart: (i, r) => {
    if (mpLayer && mpLayer.select(r, mpRay)) return; // the Class Session strip sits in front of the sheet
    if (gwVrRig.visible && vrCtrl.mesh && r) {
      const hitP = new THREE.Raycaster(r.origin, r.dir, 0, 6).intersectObject(vrCtrl.mesh, false)[0];
      if (hitP && hitP.uv) {
        const btn = vrCtrl.hitTestUV(hitP.uv.x, hitP.uv.y);
        if (btn && handleVrButton(btn.id)) return;
      }
    }
    xrGrab(i, r);
  },
  onSelectEnd: (i) => xrRelease(i),
  onScrubHours: () => {},
  onTogglePanel: () => act("pause"),
  onHover: (i, r) => { const hit = new THREE.Raycaster(r.origin, r.dir, 0, 6).intersectObjects(view.pickables, true)[0]; xin.setRayLength(i, hit ? hit.distance : 1.5); },
}) : null;
if (xin) xin.ctrl.forEach((st, i) => { st.c.addEventListener("squeezestart", () => xrGrab(i, null)); st.c.addEventListener("squeezeend", () => xrRelease(i)); });
const POKE_R = 0.05; window.__gw.hands = hands; window.__gw.handPos = (i) => (xin && xin.ctrl[i].source ? handPos(i) : null);
function xrFrame(dt) {
  const now = performance.now() / 1000; const held = {}; let lift = 0;
  for (let i = 0; i < 2; i++) {
    const st = xin.ctrl[i]; if (!st || !st.source) continue; const H = hands[i]; const hp = handPos(i); H.pos.copy(hp);
    H.hist.push({ t: now, p: hp.clone() }); while (H.hist.length > 2 && now - H.hist[0].t > 0.12) H.hist.shift();
    const gp = st.source.gamepad;
    if (H.kind === "marble") { const s = toSheet(hp); P.moveHeld(S, H.id, s.x, s.z); held[H.id] = hp; }
    else if (H.kind === "standSun") { const slot = view.standSlots[H.id]; view.standSuns[H.id].position.copy(slot.worldToLocal(hp.clone())); }
    else if (H.kind === "sun") {
      // grab and squeeze: push the sun down into the sheet to make it heavier, lift it to make it lighter;
      // the trigger (while holding with the grip) and the thumbstick nudge it too
      const dy = Math.max(-0.1, Math.min(0.1, hp.y - H.y0)); lift = dy * 0.6;
      let rate = -dy * NUDGE.pushPerMetre * NUDGE.perSecond;
      if (gp) { const trig = gp.buttons[0] ? gp.buttons[0].value : 0; const sy = gp.axes.length >= 4 ? gp.axes[3] : 0; if (!st.selecting) rate += trig * NUDGE.perSecond; if (Math.abs(sy) > 0.2) rate += -sy * NUDGE.perSecond; }
      if (P.nudgeSun(S, rate * dt) && Math.random() < 0.15) pulse(i, 0.15, 10);
    }
    // poke: a fingertip or controller tip touching a button presses it once
    // controllers poke with their front (the target-ray origin), tracked hands with the index fingertip
    let tip = new THREE.Vector3().setFromMatrixPosition(st.c.matrixWorld); if (st.handInput && st.hand && st.hand.joints && st.hand.joints["index-finger-tip"]) tip = st.hand.joints["index-finger-tip"].getWorldPosition(new THREE.Vector3());
    const Z = view.zones(); let poked = null;
    if (tip.distanceTo(Z.wedge) < POKE_R) poked = "wedges"; else if (tip.distanceTo(Z.reset) < POKE_R) poked = "reset";
    if (poked && poked !== H.pokePrev && !H.kind) { act(poked); pulse(i); }
    H.pokePrev = poked;
    const x = gp && gp.axes.length >= 4 ? gp.axes[2] : 0;
    if (st.source.handedness === "right" && H.kind !== "sun") { const on = Math.abs(x) > 0.7; if (on && !H.snapWas) { turn += x > 0 ? -Math.PI / 6 : Math.PI / 6; applyTurn(); } H.snapWas = on; }
  }
  return { held, lift };
}

// VR name labels: 56 px text on a canvas 1.6x the font height needs a sprite about 0.076 m tall to reach
// 56 effective px at 1204.7 px/m. Grow every label sprite to that height while the VR panels are shown;
// the flat desktop and mobile views keep their original label sizes.
const GW_VR_LABEL_H = 0.076;
const gwLabelA = new THREE.Vector3(), gwLabelB = new THREE.Vector3(), gwLabelC = new THREE.Vector3();
let gwVrLabelsOn = null;
function syncVrLabelSize(on) {
  gwVrLabelsOn = on;
  scene.traverse((o) => {
    if (!o.userData || !o.userData.isLabel || !o.userData.labelAspect) return;
    // setActiveSun() and newly spawned marbles reset a label to its flat size, so re-check every frame.
    if (o.userData.labelBaseH == null || Math.abs(o.scale.y - o.userData.labelAppliedH) > 1e-6) o.userData.labelBaseH = o.scale.y;
    const h0 = o.userData.labelBaseH;
    const h = on ? Math.max(h0, GW_VR_LABEL_H) : h0;
    if (Math.abs(o.scale.y - h) > 1e-6) o.scale.set(h * o.userData.labelAspect, h, 1);
    o.userData.labelAppliedH = h;
    // Enlarged marble names grow sideways into the star name. Push them outward from the star in VR.
    const marble = o.parent && String(o.parent.name || "").startsWith("marble_");
    if (marble) {
      if (o.userData.labelBaseX == null) { o.userData.labelBaseX = o.position.x; o.userData.labelBaseZ = o.position.z; }
      o.position.x = o.userData.labelBaseX;
      o.position.z = o.userData.labelBaseZ;
      if (on) {
        const mw = o.parent.getWorldPosition(gwLabelA);
        const sw = view.sunG.getWorldPosition(gwLabelB);
        let dx = mw.x - sw.x, dz = mw.z - sw.z;
        const len = Math.hypot(dx, dz);
        if (len > 1e-4) {
          dx /= len; dz /= len;
          const push = 0.07;
          gwLabelC.set(mw.x + dx * push, mw.y, mw.z + dz * push);
          o.parent.worldToLocal(gwLabelC);
          o.position.x = gwLabelC.x;
          o.position.z = gwLabelC.z;
        }
      }
    }
  });
}

// ---------------- loop ----------------
let last = performance.now();
const stereo = new THREE.StereoCamera(); stereo.eyeSep = 0.064;
// Preview only: pull the simulated head back along its view direction until both VR panels fit inside
// each eye view (0.96 of the frame), as Vectors does in frameXrsimPreview(). Headset placement is unchanged.
const gwPreviewCorner = new THREE.Vector3(), gwPreviewBack = new THREE.Vector3();
let gwPreviewDolly = 0, gwPreviewKey = "";
function gwPanelFits(mesh, cams, margin = 0.96) {
  mesh.updateWorldMatrix(true, false);
  const pos = mesh.geometry.attributes.position;
  for (const cam of cams) {
    // Stereo eye cameras keep their pose in matrixWorld directly (matrixAutoUpdate off), so do not recompute it.
    if (cam === camera) cam.updateWorldMatrix(true, false);
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    for (let i = 0; i < pos.count; i++) {
      gwPreviewCorner.fromBufferAttribute(pos, i);
      mesh.localToWorld(gwPreviewCorner);
      gwPreviewCorner.project(cam);
      if (gwPreviewCorner.z > 1 || Math.abs(gwPreviewCorner.x) > margin || Math.abs(gwPreviewCorner.y) > margin) return false;
    }
  }
  return true;
}
function gwPreviewCams() {
  if (xrMono) return [camera];
  stereo.update(camera);
  return [stereo.cameraL, stereo.cameraR];
}
function gwPanelsFit() {
  const cams = gwPreviewCams();
  return (!vrTelem.mesh || gwPanelFits(vrTelem.mesh, cams)) && (!vrCtrl.mesh || gwPanelFits(vrCtrl.mesh, cams));
}
function placeSimHead(dolly) {
  camera.position.set(SIM.x, SIM.eye, SIM.z);
  camera.rotation.set(-SIM.pitch * Math.PI / 180, SIM.yaw * Math.PI / 180, 0, "YXZ");
  camera.updateMatrixWorld();
  if (dolly > 0) {
    camera.getWorldDirection(gwPreviewBack);
    camera.position.addScaledVector(gwPreviewBack, -dolly);
    camera.updateMatrixWorld();
  }
}
function frameGwPreview() {
  if (!gwVrRig.visible || !vrTelem.mesh || !vrCtrl.mesh) { gwPreviewDolly = 0; return; }
  placeSimHead(0);
  if (gwPanelsFit()) { gwPreviewDolly = 0; return; }
  let lo = 0, hi = 0.5;
  while (hi < 12) {
    placeSimHead(hi);
    if (gwPanelsFit()) break;
    hi *= 1.6;
  }
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    placeSimHead(mid);
    if (gwPanelsFit()) hi = mid; else lo = mid;
  }
  gwPreviewDolly = hi + 0.75;
}
function simHead() {
  camera.fov = SIM.fov; camera.aspect = xrMono ? layout.w / layout.h : (layout.w / 2) / layout.h; camera.updateProjectionMatrix();
  const key = [layout.w, layout.h, gwVrRig.visible ? 1 : 0].join("|");
  if (key !== gwPreviewKey) { gwPreviewKey = key; frameGwPreview(); }
  placeSimHead(gwPreviewDolly);
}
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  const presenting = renderer.xr.isPresenting; let held = {}, lift = 0;
  if (presenting) ({ held, lift } = xrFrame(dt)); else if (xrSim) simHead(); else flatCamera();
  if (xin) xin.update(dt);
  P.step(S, dt);
  for (const ev of S.events.splice(0)) if (ev.type === "chime" && ev.freq > 0 && Number.isFinite(ev.freq)) chimes.play(ev.freq, ev.x / SHEET.radius, 1);
  const cam = (presenting && renderer.xr.getCamera) ? renderer.xr.getCamera() : camera;
  const near = [];
  if (presenting) for (const H of hands) { if (xin && xin.ctrl[H.i] && xin.ctrl[H.i].source) near.push(H.pos); }
  if (Array.isArray(window.__gw.nearPoints)) for (const q of window.__gw.nearPoints) if (q) near.push(q);
  view.update(dt, { held, sunLift: lift, wide: presenting || xrSim, camera: cam, hover, near });
  const showVrPanels = presenting || (xrSim && document.body.classList.contains("gw-xrsim"));
  syncVrLabelSize(showVrPanels);
  gwVrRig.visible = showVrPanels;
  if (showVrPanels) syncVrPanels();
  if (mpLayer) { const g = scene.getObjectByName("vr-mp"), on = presenting || xrSim; if (g) g.visible = on; if (on) mpLayer.frame(dt, presenting ? renderer.xr.getCamera() : camera); } // classmates only in the headset (or ?xrsim=1)
  if (xrSim && !presenting && !xrMono) {
    stereo.update(camera); const w = layout.w, h = layout.h; renderer.setScissorTest(true);
    renderer.setScissor(0, 0, w / 2, h); renderer.setViewport(0, 0, w / 2, h); renderer.render(scene, stereo.cameraL);
    renderer.setScissor(w / 2, 0, w / 2, h); renderer.setViewport(w / 2, 0, w / 2, h); renderer.render(scene, stereo.cameraR);
    renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h);
  } else renderer.render(scene, camera);
  window.__gw.frames++;
}
if (statusEl) statusEl.hidden = true;
drawBar(); checkXr(); resize();
if (renderer) renderer.setAnimationLoop(frame);
// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1 ----------
if (MP_CTX) {
  const env = () => [view.floor].filter(Boolean); // the stone floor disc; the star map background is cleared by the passthrough layer
  const anchor = () => ({ x: 0, y: SHEET.rimY, z: SHEET.centerZ, yaw: 0 });
  const bridge = {
    S, P, mpEvents, anchor, env, NUDGE,
    act: (id) => act(id, true), syncUrl, refresh: () => drawBar(),
    lock(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; if (on) releaseAll(); drawBar(); },
    toast: mpToast, sceneStats: () => (mpLayer ? mpLayer.stats() : null),
    applyPassthrough: () => { if (mpLayer) mpLayer.applyPolicy(); }
  };
  import("./gw-mp.js?v=20261212f").then(async ({ startWellMp, MP_HUD_POSE, PEER_RING }) => {
    const { boot } = await startWellMp(bridge, { hdr: $("gwTop"), controls: $("gwBar"), stage: document.body });
    if (!boot || !renderer) return;
    mpBoot = boot;
    const { attachLabXr } = await import("../vr-mp/vr-mp-lab.js");
    mpLayer = await attachLabXr(THREE, { boot, renderer, scene, camera, anchor, environment: env, hudPose: MP_HUD_POSE, peerRing: PEER_RING, isAr: () => gwXrMode === "immersive-ar" && !!xrSession, reducedMotion: () => calm });
    window.__gw.mp = mpLayer;
  }).catch((e) => console.warn("Gravity Well: Class Session unavailable", e));
}
export { S };
