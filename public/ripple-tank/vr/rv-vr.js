// Ripple Tank VR: session, controller rig, grabs, pokes, console and board, ?xrsim=1 preview, test hooks.
// Steps the desktop page's own simulation object (rt-sim.js) and writes the desktop config, so both views agree.
import * as THREE from "../../vendor/three/three.module.min.js";
import { OrbitControls } from "../../vendor/three/OrbitControls.js";
import { TANK_CM, settleTime, createGovernor, SCENES } from "../rt-model.js";
import { readoutLines } from "../rt-sim.js?v=20261212c";
import * as C from "./rv-core.js?v=20261212c";
import * as L from "./rv-panel-layout.js?v=20261212c";
import { drawConsole, drawBoard, measurer } from "./rv-panel.js?v=20261212c";
import { buildScene } from "./rv-scene.js?v=20261212c";

const CON_WORLD_W = 0.9, BOARD_WORLD_W = 1.2, GRAB_R = { bobber: 0.04, tray: 0.07, knob: 0.06, frame: 0.09, slot: 0.07 };
export const VR_GOVERNOR = { slowMs: 11, fastMs: 8, window: 45 }; // judged on JS time per frame (a 72 Hz frame is 13.9 ms)
export const CON_POSE = { pos: [0.78, 1.27, -0.22], yaw: -1.0, pitch: -0.45 }; // eased toward the tank, still readable from the bench
export const BOARD_POSE = { pos: [-0.05, 1.47, -1.5] };
export const MP_HUD_POSE = { pos: [-0.46, 1.25, -0.33], yaw: 0.68, pitch: -0.45 }; // Class Session strip: mirror of the console, left of the bench
// xrsim cameras [position, target, vertical fov]; "console" and "board" are placed square to their panel at run time
const CAMS = {
  bench: [[0.16, 1.64, 0.72], [0.34, 1.08, -0.5], 72],
  top: [[0, 1.72, -0.52], [0, 0.95, -0.62], 50],
  sheet: [[-0.02, 0.9, -0.3], [-0.08, 0.754, -0.6], 40],
  side: [[0.95, 1.0, 0.14], [-0.12, 1.16, -0.72], 58],
  close: [[0.12, 1.16, -0.3], [0.0, 0.95, -0.62], 60],
  floor: [[0.16, 1.64, 0.72], [-0.62, 0.4, -0.3], 84], // Class Session stills: looking down at the pair-up rings around your feet
  console: ["panel", 1.0, 58],
  board: ["board", 1.25, 50]
};
// portrait (phone) framings: the tank fills the width; the lamp head stays out of the top view; the bench frame hides the console
const PCAMS = {
  bench: [[-0.11, 1.55, 0.66], [-0.14, 0.96, -0.62], 88],
  top: [[0, 1.75, -0.5], [0, 0.95, -0.63], 92]
};

let R = null; // one renderer, scene and rig, reused across sessions

function build(api) {
  const canvas = document.createElement("canvas"); canvas.className = "rv-xrsim-canvas"; canvas.setAttribute("aria-label", "Ripple tank headset view");
  // alpha: true so a Class Session can switch passthrough on instantly (clear alpha 0); solo and passthrough OFF clear at alpha 1
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  renderer.setClearAlpha(1);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  const S = buildScene(renderer, { H: api.sim.H() });
  const camera = new THREE.PerspectiveCamera(72, 1, 0.01, 30); camera.position.set(0, 1.6, 0.2); S.scene.add(camera);
  // panel canvases are seen at or above 1:1 from the bench, so no mipmaps: their memory is exactly C.TEX
  const noMip = (t) => { t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
  const conCv = document.createElement("canvas"); conCv.width = L.CON_W; conCv.height = L.CON_H;
  const conTex = noMip(new THREE.CanvasTexture(conCv));
  const con = new THREE.Mesh(new THREE.PlaneGeometry(CON_WORLD_W, CON_WORLD_W * L.CON_H / L.CON_W), new THREE.MeshBasicMaterial({ map: conTex, transparent: true, toneMapped: false }));
  con.position.set(...CON_POSE.pos); con.rotation.set(CON_POSE.pitch, CON_POSE.yaw, 0, "YXZ"); S.scene.add(con);
  const brdCv = document.createElement("canvas"); brdCv.width = L.BOARD_W; brdCv.height = L.BOARD_H;
  const brdTex = noMip(new THREE.CanvasTexture(brdCv));
  const board = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_WORLD_W, BOARD_WORLD_W * L.BOARD_H / L.BOARD_W), new THREE.MeshBasicMaterial({ map: brdTex, transparent: true, toneMapped: false }));
  board.position.set(...BOARD_POSE.pos); S.scene.add(board);
  // controller rig: built once, before any setSession; rays draw on top so the console never hides them
  const rayMat = new THREE.LineBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.75, depthTest: false });
  // fingertip spheres (index and thumb) and an aim reticle: drawn on top of everything, so hands are never lost behind glass or panels
  const tipMat = new THREE.MeshBasicMaterial({ color: 0xffd98a, transparent: true, opacity: 0.95, depthTest: false });
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xffc21a, transparent: true, opacity: 0.95, depthTest: false });
  const tipGeo = new THREE.SphereGeometry(0.0065, 12, 8), dotGeo = new THREE.SphereGeometry(0.008, 12, 8);
  const overlayMesh = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.renderOrder = 1000; m.visible = false; S.scene.add(m); return m; };
  const ctrls = [0, 1].map((i) => {
    const c = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), rayMat);
    line.scale.z = 3; line.renderOrder = 999; c.add(line);
    const s = { i, c, grip, hand, line, tips: [overlayMesh(tipGeo, tipMat), overlayMesh(tipGeo, tipMat)], dot: overlayMesh(dotGeo, dotMat), source: null, handInput: false, selecting: false, poke: { armed: false, at: 0 }, water: C.createPoke(), paint: null };
    c.addEventListener("connected", (e) => { s.source = e.data; s.handInput = !!e.data.hand; line.visible = !s.handInput; });
    c.addEventListener("disconnected", () => { s.source = null; s.tips.forEach((m) => { m.visible = false; }); s.dot.visible = false; releaseGrab(s.i); });
    c.addEventListener("selectstart", () => { s.selecting = true; onSelect(s); });
    c.addEventListener("selectend", () => { s.selecting = false; s.paint = null; if (R.grab[s.i] && R.grab[s.i].by === "select") releaseGrab(s.i); });
    c.addEventListener("squeezestart", () => tryGrab(s.i, handPoint(s), "squeeze"));
    c.addEventListener("squeezeend", () => releaseGrab(s.i));
    S.scene.add(c, grip, hand);
    return s;
  });
  return { api, canvas, renderer, S, camera, con, conCv, conTex, board, brdCv, brdTex, ctrls, controls: null, grab: {}, view: null, raycaster: new THREE.Raycaster(), measure: measurer(conCv.getContext("2d")), waterPlane: new THREE.Plane() };
}

// ---------- state helpers ----------
const sim = () => R.api.sim, st = () => R.api.sim.st;
function changed(cfg) { R.cfgDirty = R.cfgDirty || !!cfg; R.panelDue = 0; }
function configChanged() { R.api.configChanged(); changed(true); }
function syncDesktop(force) { const now = performance.now(); if (force || now - (R.lastSync || 0) > 400) { R.lastSync = now; R.api.refresh(); } }
function toast(msg) { R.toast = msg; R.toastUntil = performance.now() + 2600; R.panelDue = 0; }

// ---------- console actions ----------
function pressItem(it, px) {
  const s = st(), v = R.view, api = R.api;
  if (!it) return false;
  const id = it.id;
  if (id === "exit") { exit(); return true; }
  if (id === "grip") return false;
  if (mpLocked() && !MP_VIEW_ONLY.test(id)) { toast(api.lockReason()); return true; }
  if (id.startsWith("page:")) v.page = id.slice(5);
  else if (id.startsWith("mode:")) api.setMode(id.slice(5));
  else if (id.startsWith("scene:")) { if (api.mode !== "guided") api.setMode("guided"); api.applyScene(id.slice(6)); }
  else if (id.startsWith("predict:")) api.predict(id.slice(8));
  else if (id.startsWith("tool:")) { if (api.mode !== "sandbox") api.setMode("sandbox"); api.setTool(id.slice(5)); }
  else if (id === "line") { s.line = !s.line; configChanged(); }
  else if (id === "clear") { api.clearTank(); changed(true); }
  else if (id.startsWith("barrier:")) { s.barrier = id.slice(8); configChanged(); }
  else if (it.kind === "step") { const D = L.DIALS[it.key]; s[it.key] = C.snapHalf(s[it.key] + it.dir * D.step, D.min, D.max); configChanged(); api.resolvePrediction(); }
  else if (it.kind === "slider") { s[it.key] = L.sliderValueAt(it, px); configChanged(); api.resolvePrediction(); }
  else if (id === "ov:nodal") s.nodal = !s.nodal;
  else if (id === "ov:anti") v.anti = !v.anti;
  else if (id === "ov:math") v.math = !v.math;
  else if (id === "slow") { s.slow = !s.slow; R.slowTouched = true; if (!s.slow) { v.gentle = false; toast(C.REAL_SPEED_NOTE); } }
  else if (id === "gentle") { v.gentle = !v.gentle; R.slowTouched = true; if (v.gentle) s.slow = true; }
  else if (id === "sharpen") v.sharpen = v.sharpen === 0 ? 0.5 : v.sharpen === 0.5 ? 1 : 0;
  else if (id.startsWith("tank:")) v.tankTrue = id === "tank:1.0";
  else if (id === "cork") { v.cork = !v.cork; if (v.cork) v.boardPage = Math.max(0, boardPages().findIndex((p) => p.title.startsWith("Model"))); } // show the cork placard at once
  else if (id === "play") v.paused = !v.paused;
  else if (id === "about") { const pages = boardPages(); const i = pages.findIndex((p) => p.title.startsWith("Model")); v.boardPage = v.boardPage === i ? 0 : i; }
  else if (id === "tdown") v.tableOffset = Math.max(-C.TABLE_MAX, +(v.tableOffset - C.TABLE_STEP).toFixed(2));
  else if (id === "tup") v.tableOffset = Math.min(C.TABLE_MAX, +(v.tableOffset + C.TABLE_STEP).toFixed(2));
  changed(true); syncDesktop(true);
  return true;
}
const ui = () => ({ mode: R.api.mode, sceneId: R.api.sceneId, tool: R.api.tool, guess: R.api.guess });
function consoleLayout() { return L.consoleLayout(st(), ui(), R.view, { measure: R.measure }); }
function boardPages() { return L.boardPages(st(), ui(), R.view, { measure: R.measure, H: sim().H(), toast: performance.now() < (R.toastUntil || 0) ? R.toast : null }); }
/** Pure-math hit on a panel mesh from a world point on its plane -> canvas pixels. */
function panelPixel(mesh, worldPt, W, H, worldW) {
  const p = mesh.worldToLocal(worldPt.clone()), worldH = worldW * H / W;
  return { px: (p.x / worldW + 0.5) * W, py: (0.5 - p.y / worldH) * H, z: p.z };
}
function rayPanels(ray) {
  if (!R.con.visible) return null;
  R.raycaster.set(ray.origin, ray.dir);
  const hit = R.raycaster.intersectObjects([R.con, R.board], false)[0];
  if (!hit) return null;
  if (hit.object === R.con) { const p = panelPixel(R.con, hit.point, L.CON_W, L.CON_H, CON_WORLD_W); return { panel: "console", ...p, item: L.consoleHit(consoleLayout(), p.px, p.py), dist: hit.distance }; }
  const p = panelPixel(R.board, hit.point, L.BOARD_W, L.BOARD_H, BOARD_WORLD_W), m = L.boardMoreRect();
  const onMore = p.px >= m.x && p.px <= m.x + m.w && p.py >= m.y && p.py <= m.y + m.h;
  return { panel: "board", ...p, item: onMore ? { id: "more" } : null, dist: hit.distance };
}
function pressPanel(hit) {
  if (!hit || !hit.item) return false;
  if (hit.panel === "board") { R.view.boardPage += 1; changed(false); return true; }
  return pressItem(hit.item, hit.px);
}
function hitConsole(px, py) { const it = L.consoleHit(consoleLayout(), px, py); return it ? (pressItem(it, px), it.id) : null; }

// ---------- rays, water tools ----------
function freshRay(i) {
  const c = R.ctrls[i].c; c.updateMatrixWorld(true);
  return { origin: new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), dir: new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld) };
}
/** Ray to the water plane -> sim point, or null when it misses the tank. */
function rayWater(ray) {
  R.S.tank.updateMatrixWorld(true);
  const y = R.S.tank.localToWorld(new THREE.Vector3(0, R.S.WATER_LY, 0)).y;
  R.waterPlane.set(new THREE.Vector3(0, 1, 0), -y);
  const hit = new THREE.Ray(ray.origin, ray.dir).intersectPlane(R.waterPlane, new THREE.Vector3());
  if (!hit) return null;
  const p = R.S.worldToSim(hit);
  return C.inTank(p, sim().H()) ? { X: p.X, Y: p.Y, dist: hit.distanceTo(ray.origin) } : null;
}
function waterTool(p, start) {
  const api = R.api, s = st(), tool = api.mode === "guided" ? "splash" : api.tool;
  if (mpLocked() && tool !== "splash") { if (start) toast(api.lockReason()); return null; }
  if (tool === "splash") { sim().splashAt(p.X, p.Y); return "splash"; }
  if (tool === "source") {
    if (!start) return null;
    if (s.sources.length >= 4) { toast("Up to 4 dippers"); return null; }
    s.sources.push({ x: p.X, y: p.Y }); configChanged(); api.resolvePrediction(); syncDesktop(true); return "source";
  }
  if (tool === "block") { if (C.paintBlock(s, start ? null : R.paintLast, p)) { R.paintLast = { X: p.X, Y: p.Y }; configChanged(); return "block"; } }
  return null;
}
function onSelect(s) {
  const pt = handPoint(s);
  if (R.mp && !s.handInput && R.mp.select(freshRay(s.i), R.raycaster)) return; // Class Session strip first: it is in front of the lab
  // hands: a pinch only grabs what is within reach; the console is pressed by poking it (pokeStep), never by an unseen far ray
  if (s.handInput) { tryGrab(s.i, pt, "select"); return; }
  const ray = freshRay(s.i), hp = rayPanels(ray);
  if (hp && hp.item && hp.item.id === "grip") { const p = ray.origin.clone().addScaledVector(ray.dir, hp.dist); R.grab[s.i] = { k: "panel", by: "select", ray: hp.dist, off: R.con.position.clone().sub(p) }; return; }
  if (hp) { pressPanel(hp); return; }
  const w = rayWater(ray);
  if (w) { const r = waterTool(w, true); if (r) haptic(s.i, 0.3, 20); if (r === "block" || (r === "splash" && R.api.mode === "sandbox")) s.paint = { last: w }; }
}

// ---------- grabs ----------
function handPoint(s) {
  if (s.handInput && s.hand.joints) {
    const a = s.hand.joints["thumb-tip"], b = s.hand.joints["index-finger-tip"];
    if (a && b) return a.getWorldPosition(new THREE.Vector3()).add(b.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
  }
  s.grip.updateMatrixWorld(true);
  const g = new THREE.Vector3().setFromMatrixPosition(s.grip.matrixWorld);
  return g.lengthSq() > 0 ? g : freshRay(s.i).origin;
}
function nearestTarget(pt) {
  const T = R.S.targets(st()); let best = null;
  const consider = (k, p, r, extra) => { if (!p) return; const d = pt.distanceTo(p); if (d <= r && (!best || d < best.d)) best = { k, d, ...extra }; };
  T.bobbers.forEach((p, i) => consider("bobber", p, GRAB_R.bobber, { i }));
  if (C.trayCount(st()) > 0) consider("tray", T.tray, GRAB_R.tray);
  consider("knob", T.knob, GRAB_R.knob);
  for (const kind of ["one", "two"]) consider("frame", T.frames[kind], GRAB_R.frame, { kind });
  if (T.slot) consider("frame", T.slot, GRAB_R.slot, { kind: st().barrier });
  return best;
}
/** World point of the console's grip bar (its frame handle). */
function gripWorld() {
  const it = consoleLayout().items.find((x) => x.id === "grip"), r = it.rect, w = CON_WORLD_W, h = w * L.CON_H / L.CON_W;
  R.con.updateMatrixWorld(true);
  return R.con.localToWorld(new THREE.Vector3(((r.x + r.w / 2) / L.CON_W - 0.5) * w, (0.5 - (r.y + r.h / 2) / L.CON_H) * h, 0));
}
/** Move the console: it follows the grip point with the offset captured at grab time, and turns to face the viewer (yaw only). */
function movePanel(g, pt) {
  R.con.position.copy(pt).add(g.off);
  const eye = new THREE.Vector3(); (R.renderer.xr.isPresenting ? R.renderer.xr.getCamera() : R.camera).getWorldPosition(eye);
  R.con.rotation.set(CON_POSE.pitch, Math.atan2(eye.x - R.con.position.x, eye.z - R.con.position.z), 0, "YXZ");
}
function tryGrab(i, pt, by, forced) {
  if (mpLocked() && !(forced && forced.k === "panel") && !(R.con.visible && pt.distanceTo(gripWorld()) < 0.1)) { const t = forced || nearestTarget(pt); if (t) toast(R.api.lockReason()); return null; }
  if ((forced && forced.k === "panel") || (!forced && R.con.visible && pt.distanceTo(gripWorld()) < 0.1)) {
    R.grab[i] = { k: "panel", by, off: R.con.position.clone().sub(pt) }; haptic(i, 0.35, 25); return "panel";
  }
  const t = forced || nearestTarget(pt); if (!t) return null;
  if (Object.values(R.grab).some((g) => g.k === t.k && (g.i ?? -9) === (t.i ?? -9) && g.kind === t.kind && t.k !== "tray")) return null; // one hand per object
  const g = { k: t.k, by, i: t.i, kind: t.kind };
  if (t.k === "tray") { g.k = "bobber"; g.i = -1; }
  if (g.k === "bobber") { const p = R.S.worldToSim(pt); const src = g.i >= 0 ? st().sources[g.i] : null; g.off = src ? [src.x - p.X, src.y - p.Y] : [0, 0]; R.view.carry = { k: "bobber", i: g.i, local: p.local }; }
  else if (g.k === "knob") { const c = R.S.knob.getWorldPosition(new THREE.Vector3()); g.center = c; g.a0 = Math.atan2(pt.x - c.x, pt.z - c.z); g.f0 = st().f; }
  else if (g.k === "frame") { R.view.carryBarrier = g.kind; R.view.carryRack = R.S.worldToRack(pt); changed(true); }
  R.grab[i] = g; haptic(i, 0.35, 25);
  return g.k;
}
function moveGrab(i, pt) {
  const g = R.grab[i]; if (!g) return;
  const s = st(), H = sim().H();
  if (g.k === "panel") { if (g.ray !== undefined) { const r = freshRay(i); pt = r.origin.addScaledVector(r.dir, g.ray); } movePanel(g, pt); return; }
  if (g.k === "bobber") {
    const p = R.S.worldToSim(pt); R.view.carry.local = p.local;
    if (g.i >= 0) { const X = p.X + g.off[0], Y = p.Y + g.off[1]; s.sources[g.i] = { x: X, y: Y }; R.api.readout(); } // keeps driving while carried, as a desktop drag
  } else if (g.k === "knob") {
    const a = Math.atan2(pt.x - g.center.x, pt.z - g.center.z); let da = g.a0 - a; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const f = C.knobValue(g.f0, da);
    if (f !== s.f) { const hard = f === 3 || f === 10; s.f = f; configChanged(); haptic(i, hard ? 0.5 : 0.15, hard ? 40 : 15); syncDesktop(false); }
  } else if (g.k === "frame") { R.view.carryRack = R.S.worldToRack(pt); changed(false); }
}
function releaseGrab(i) {
  const g = R && R.grab[i]; if (!g) return;
  delete R.grab[i];
  if (g.k === "panel") { haptic(i, 0.2, 15); return; }
  const s = st(), H = sim().H();
  if (g.k === "bobber") {
    const pt = R.view.carry && R.view.carry.local ? R.S.tank.localToWorld(new THREE.Vector3(...R.view.carry.local)) : null;
    const p = pt ? R.S.worldToSim(pt) : { X: -99, Y: -99, h: 1 };
    const q = g.i >= 0 ? { X: p.X + g.off[0], Y: p.Y + g.off[1] } : p;
    const r = C.releaseBobber(s, g.i, q, H, p.h < 0.2);
    if (r === "remove") toast("Dipper removed"); else if (r === "full") toast("Up to 4 dippers");
    R.view.carry = null; configChanged(); R.api.resolvePrediction(); haptic(i, 0.3, 20);
  } else if (g.k === "frame") {
    const pt = R.S.rack.localToWorld(new THREE.Vector3(...R.view.carryRack)), p = R.S.worldToSim(pt);
    const r = C.releaseBarrier(s, g.kind, p, H, C.inTank(p, H, 4) && p.h < 0.2);
    R.view.carryBarrier = null; R.view.carryRack = null; configChanged(); if (r === "slot") haptic(i, 0.5, 40);
  } else if (g.k === "knob") R.api.resolvePrediction();
  changed(true); syncDesktop(true);
}
function haptic(i, amp, ms) {
  const s = R.ctrls[i]; R.haptics = (R.haptics || 0) + 1;
  const h = s && s.source && !s.handInput && s.source.gamepad && s.source.gamepad.hapticActuators && s.source.gamepad.hapticActuators[0];
  if (h && h.pulse) try { h.pulse(amp, ms); } catch { /* no haptics */ }
}

// ---------- frame ----------
function redrawPanels(now, force) {
  const s = st(), v = R.view, toastOn = now < (R.toastUntil || 0);
  const conKey = JSON.stringify([s.f, s.a, s.d, s.barrier, s.line, s.nodal, s.slow, s.sources.length, R.api.mode, R.api.sceneId, R.api.tool, R.api.guess, v.page, v.hover, v.anti, v.math, v.gentle, v.sharpen, v.tankTrue, v.cork, v.paused, v.tableOffset]);
  const due = force || now >= R.panelDue;
  if (due && conKey !== R.conKey) { drawConsole(R.conCv.getContext("2d"), consoleLayout(), v.hover); R.conTex.needsUpdate = true; R.conKey = conKey; R.conDraws = (R.conDraws || 0) + 1; }
  const pages = boardPages(); if (v.boardPage >= pages.length) v.boardPage = 0;
  const earned = R.api.earned();
  const brdKey = JSON.stringify([v.boardPage, v.hoverBoard, pages[v.boardPage], earned, toastOn]);
  if (due && brdKey !== R.brdKey) { drawBoard(R.brdCv.getContext("2d"), pages, v.boardPage, v.hoverBoard, earned); R.brdTex.needsUpdate = true; R.brdKey = brdKey; R.brdDraws = (R.brdDraws || 0) + 1; }
  if (due) R.panelDue = now + 333; // about 3 repaints a second; hover and presses bypass this (panelDue = 0)
}
function step(dt, now, sampleMs) {
  const sm = sim(), t0 = performance.now();
  let painted = R.cfgDirty;
  if (!R.view.paused) {
    const change = sm.advance(Math.min(1 / 20, dt), sampleMs);
    if (change) { toast(change === "down" ? "Smoother waves: using a coarser grid" : "Sharper waves: grid detail back up"); }
    painted = painted || sm.steps > 0 || !!change;
    if ((R.frames || 0) % 20 === 0) R.api.report();
  }
  // controllers and hands: fresh rays every frame, hover, grabs, pokes
  if (R.renderer.xr.isPresenting) {
    let hov = null, hovB = null;
    for (const c of R.ctrls) {
      if (!c.source) continue;
      if (R.grab[c.i]) moveGrab(c.i, handPoint(c));
      const ray = !c.handInput ? freshRay(c.i) : null;
      showTips(c);
      if (ray && R.mp && R.mp.hoverAt(ray, R.raycaster)) { const mh = R.mp.presence.hudHit(ray, R.raycaster); c.line.scale.z = mh ? mh.dist : 1; c.dot.visible = !!mh; if (mh) c.dot.position.copy(ray.origin).addScaledVector(ray.dir, mh.dist); }
      else if (ray) {
        const h = rayPanels(ray), w = h ? null : rayWater(ray);
        if (h && h.item) { if (h.panel === "console") hov = h.item.id; else hovB = "more"; }
        c.line.scale.z = h ? h.dist : w ? w.dist : 3;
        c.dot.visible = !!(h || w); if (c.dot.visible) c.dot.position.copy(ray.origin).addScaledVector(ray.dir, h ? h.dist : w.dist);
        if (c.selecting && c.paint && w) waterToolDrag(c, w);
      } else { c.dot.visible = false; const hp = pokeStep(c, now); if (hp) hov = hp; }
      waterPoke(c, now);
    }
    if (hov !== R.view.hover || hovB !== R.view.hoverBoard) { R.view.hover = hov; R.view.hoverBoard = hovB; R.panelDue = 0; }
  } else if (R.injected) for (const smp of R.injected) {
    const id = smp.id || 0, pt = new THREE.Vector3(...smp.grab), on = !!(smp.squeeze || smp.pinch);
    if (on && !R.grab[id] && !R.injWas[id]) tryGrab(id, pt, "inject", smp.target ? { ...smp.target } : undefined);
    else if (on && R.grab[id]) moveGrab(id, pt);
    else if (!on && R.grab[id]) releaseGrab(id);
    if (smp.poke) { const p = R.S.worldToSim(pt); const sp = (R.injPoke[id] ||= C.createPoke()).update(p.h, p, now); if (sp && C.inTank(sp, sim().H())) { sim().splashAt(sp.X, sp.Y); R.splashes = (R.splashes || 0) + 1; } }
    R.injWas[id] = on;
  }
  R.S.update(sm, R.view, painted); R.cfgDirty = false;
  R.jsMs = performance.now() - t0;
  redrawPanels(now, false);
}
function waterToolDrag(c, w) {
  if (R.api.mode !== "sandbox") return;
  const tool = R.api.tool, last = c.paint.last;
  if (tool === "block") { if (C.paintBlock(st(), last, w)) { c.paint.last = w; configChanged(); } }
  else if (tool === "splash" && Math.hypot(w.X - last.X, w.Y - last.Y) > 1.2) { c.paint.last = w; sim().splashAt(w.X, w.Y); }
}
function waterPoke(c, now) {
  let tip = null;
  if (c.handInput) { const j = c.hand && c.hand.joints && c.hand.joints["index-finger-tip"]; if (j) tip = j.getWorldPosition(new THREE.Vector3()); }
  else { c.grip.updateMatrixWorld(true); tip = new THREE.Vector3(0, 0, -0.06).applyMatrix4(c.grip.matrixWorld); }
  if (!tip || R.grab[c.i]) return;
  const p = R.S.worldToSim(tip), H = sim().H();
  if (!C.inTank(p, H)) { c.water.update(1, p, now); return; }
  const sp = c.water.update(p.h, p, now);
  if (sp) { sim().splashAt(sp.X, sp.Y); haptic(c.i, 0.4, 25); R.splashes = (R.splashes || 0) + 1; }
}
/** Index fingertip on the console: hover within 6 cm in front, press on touch (armed again after lifting). Returns the hovered id. */
function pokeStep(c, now) {
  const tip = c.hand && c.hand.joints && c.hand.joints["index-finger-tip"]; if (!tip || !R.con.visible) return null;
  const p = panelPixel(R.con, tip.getWorldPosition(new THREE.Vector3()), L.CON_W, L.CON_H, CON_WORLD_W);
  const inside = p.px >= 0 && p.px <= L.CON_W && p.py >= 0 && p.py <= L.CON_H;
  const it = inside && p.z > -0.02 && p.z < 0.06 ? L.consoleHit(consoleLayout(), p.px, p.py) : null;
  if (!inside || p.z > 0.02) { c.poke.armed = inside && p.z > 0.006; return it ? it.id : null; }
  if (p.z > 0.006) { c.poke.armed = true; return it ? it.id : null; }
  if (c.poke.armed && now - c.poke.at > 350) { c.poke.armed = false; c.poke.at = now; if (it) { haptic(c.i, 0.4, 20); pressItem(it, p.px); } }
  return it ? it.id : null;
}
/** Fingertip spheres follow the index and thumb tips of a tracked hand (hidden for controllers). */
function showTips(c) {
  const j = c.handInput && c.hand && c.hand.joints;
  ["index-finger-tip", "thumb-tip"].forEach((name, k) => { const jt = j && j[name], m = c.tips[k]; m.visible = !!jt; if (jt) jt.getWorldPosition(m.position); });
}
let slowFrames = 0;
/** immersive-ar without the Class Session layer (it failed to load): an opaque far-plane fill so the student never sees
 *  their camera feed with no virtual room. three clears to alpha 0 in alpha-blend, so scene.background alone is not enough. */
function arGuard() {
  const need = R.xrMode === "immersive-ar" && !R.mp;
  if (need && !R.arBackdrop) {
    const bg = R.S.scene.background && R.S.scene.background.isColor ? R.S.scene.background : new THREE.Color(0x0d0f12);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { c: { value: bg.clone() } }, vertexShader: "void main() { gl_Position = vec4(position.xy, 1.0, 1.0); }", fragmentShader: "uniform vec3 c; void main() { gl_FragColor = vec4(c, 1.0); }", depthWrite: false }));
    m.frustumCulled = false; m.renderOrder = -2000; m.name = "rv-ar-backdrop"; R.S.scene.add(m); R.arBackdrop = m;
  }
  if (R.arBackdrop) R.arBackdrop.visible = need;
}
function frame(now) {
  arGuard();
  const dt = Math.min(0.05, (now - (R.last || now)) / 1000); R.last = now; R.frames = (R.frames || 0) + 1;
  // the governor judges the previous frame's JS time (sim, water mesh, painter), plus any forced test delay
  step(dt, now, (R.jsMs || 0) + R.prm.forceMs);
  if (R.controls && R.controls.enabled) R.controls.update();
  if (R.mp) R.mp.frame(dt, R.renderer.xr.isPresenting ? R.renderer.xr.getCamera() : R.camera);
  R.renderer.render(R.S.scene, R.camera);
  slowFrames = R.jsMs + R.prm.forceMs > 12 ? slowFrames + 1 : 0;
  // fallback ladder after the governor: water mesh 70 x 50, overlays at half rate
  if (slowFrames > 60 && !R.S.state.slow && sim().gov.level === 3) R.S.setSlow(true);
  if (slowFrames > 60 && R.prm.forceMs && !R.S.state.slow) R.S.setSlow(true);
}

// ---------- camera presets (xrsim) ----------
function applyCam(name) {
  const a = R.camera.aspect || 1, portrait = a < 1 && PCAMS[name];
  let c = portrait || CAMS[name] || CAMS.bench;
  if (c[0] === "panel" || c[0] === "board") { // square to the panel, far enough that all of it is in frame
    const m = c[0] === "panel" ? R.con : R.board; m.updateMatrixWorld(true);
    const n = new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion), ctr = m.position.clone();
    c = [ctr.clone().addScaledVector(n, c[1]).toArray(), ctr.toArray(), c[2]];
  }
  R.camera.position.set(...c[0]); R.camera.fov = c[2]; R.baseFov = c[2]; R.camName = name;
  // the phone bench frame is the tank plus the readout board; the console would only peek in at the edge, so it steps out of that one frame
  if (R.prm) R.con.visible = R.prm.panel && !(portrait && name === "bench");
  if (portrait) R.camera.updateProjectionMatrix(); else fitFov();
  if (a < 1 && !portrait) { // other portrait views: step back along the view line too, so the console stays in frame
    const t = new THREE.Vector3(...c[1]), d = R.camera.position.clone().sub(t);
    R.camera.position.copy(t).add(d.multiplyScalar(Math.min(1.6, 1 + 0.35 * (1 / a - 1))));
  }
  if (R.controls) { R.controls.target.set(...c[1]); R.controls.update(); } else R.camera.lookAt(...c[1]);
}
function fitFov() {
  // narrow (portrait) screens widen the vertical field so the console and tank stay in frame
  const a = R.camera.aspect || 1, base = R.baseFov || 70;
  R.camera.fov = a >= 1 ? base : Math.min(110, 2 * Math.atan(Math.tan((base * Math.PI) / 360) / a) * 180 / Math.PI);
  R.camera.updateProjectionMatrix();
}
function resize() { const w = window.innerWidth, h = window.innerHeight; R.renderer.setSize(w, h, false); R.camera.aspect = w / h; if (R.camName) applyCam(R.camName); else fitFov(); }

// ---------- sim mouse rig ----------
function attachMouse() {
  const cv = R.canvas, ndc = new THREE.Vector2();
  const rayAt = (e) => { const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); R.raycaster.setFromCamera(ndc, R.camera); return { origin: R.raycaster.ray.origin.clone(), dir: R.raycaster.ray.direction.clone() }; };
  let down = null, mg = null, md = null;
  cv.addEventListener("pointermove", (e) => {
    const ray = rayAt(e);
    if (mg) { moveGrab(9, ray.origin.clone().addScaledVector(ray.dir, mg.dist)); return; }
    if (md) { const w = rayWater(ray); if (w) waterToolDrag({ paint: md }, w); return; }
    const h = rayPanels(ray), hov = h && h.panel === "console" && h.item ? h.item.id : null, hb = h && h.panel === "board" && h.item ? "more" : null;
    if (hov !== R.view.hover || hb !== R.view.hoverBoard) { R.view.hover = hov; R.view.hoverBoard = hb; R.panelDue = 0; }
  });
  cv.addEventListener("pointerdown", (e) => {
    const ray = rayAt(e);
    if (e.shiftKey) {
      const w = rayWater(ray), pt = w ? R.S.simToWorld(w.X, w.Y, R.S.WATER_LY + 0.006) : ray.origin.clone().addScaledVector(ray.dir, 0.8);
      const t = nearestTarget(pt);
      if (t && tryGrab(9, pt, "mouse", t)) { mg = { dist: pt.distanceTo(ray.origin) }; R.controls.enabled = false; cv.setPointerCapture(e.pointerId); }
      return;
    }
    const hp = rayPanels(ray);
    if (hp && hp.item && hp.item.id === "grip") { const p = ray.origin.clone().addScaledVector(ray.dir, hp.dist); R.grab[9] = { k: "panel", by: "mouse", off: R.con.position.clone().sub(p) }; mg = { dist: hp.dist }; R.controls.enabled = false; cv.setPointerCapture(e.pointerId); return; }
    down = { x: e.clientX, y: e.clientY };
  });
  cv.addEventListener("pointerup", (e) => {
    if (mg) { mg = null; releaseGrab(9); R.controls.enabled = true; return; }
    md = null;
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && R.mp && R.mp.select(rayAt(e), R.raycaster)) { down = null; return; }
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) { const ray = rayAt(e), h = rayPanels(ray); if (h) pressPanel(h); else { const w = rayWater(ray); if (w) waterTool(w, true); } }
    down = null;
  });
  cv.addEventListener("wheel", (e) => { if (mg) { mg.dist = Math.max(0.05, mg.dist - e.deltaY * 0.0005); e.preventDefault(); } }, { passive: false });
  window.addEventListener("resize", () => { if (R && R.mode === "sim") resize(); });
}

// ---------- entry and exit ----------
function enterSim(api) {
  // VR starts the grid one level coarser and judges JS time per frame (VR_GOVERNOR); the desktop governor comes back on exit
  const sm = api.sim;
  R.saved = { gov: sm.gov, slow: sm.st.slow }; R.slowTouched = false;
  sm.gov = createGovernor(VR_GOVERNOR); sm.gov.level = Math.max(1, R.saved.gov.level);
  sm.rebuild(); sm.clearWater(); sm.configChanged();
}
function exit() {
  if (!R) return;
  for (const i of Object.keys(R.grab)) releaseGrab(i);
  if (R.session) { R.session.end().catch(() => {}); return; } // the end event finishes the job
  finish();
}
function finish() {
  R.renderer.setAnimationLoop(null);
  R.canvas.remove(); R.mode = null; R.session = null;
  const sm = sim();
  if (R.saved) { sm.gov = R.saved.gov; sm.st.slow = C.restoreSlow(R.saved.slow, R.slowTouched, sm.st.slow); sm.rebuild(); sm.clearWater(); sm.configChanged(); R.saved = null; }
  for (const c of R.ctrls) { c.tips.forEach((m) => { m.visible = false; }); c.dot.visible = false; }
  R.api.writeShare(); // a headset session can be continued on a laptop
  R.api.setExternal(false); R.api.refresh();
  const b = document.getElementById("vrBtn"); if (b) b.focus();
}
function settle() {
  const sm = sim(), slow = sm.st.slow, n = Math.ceil((settleTime() + 1.6) * 72);
  sm.st.slow = false;
  for (let i = 0; i < n; i++) sm.advance(1 / 72, null);
  sm.st.slow = slow; R.cfgDirty = true;
}
// ---------- Class Session layer (only when rt-ui.js booted a class context) ----------
const MP_VER = "20261212a";
const MP_VIEW_ONLY = /^(page:|mode:|tool:|predict:|tank:|ov:anti$|ov:math$|about$|cork$|gentle$|play$|sharpen$|slow$|tdown$|tup$)/; // viewing, comfort and reading never change shared inputs
const mpLocked = () => !!(R && R.api && R.api.locked && R.api.locked());
async function ensureMp() {
  const api = R && R.api; if (!R || R.mp || R.mpLoading || !api || !api.mp || !api.mp.rt) return;
  R.mpLoading = true;
  try {
    const [{ createPresence }, { attachMpXr }] = await Promise.all([import("../../vr-mp/vr-mp-presence.js?v=" + MP_VER), import("../../vr-mp/vr-mp-xr.js?v=" + MP_VER)]);
    const anchor = () => { const p = R.S.tank.getWorldPosition(new THREE.Vector3()); return { x: p.x, y: p.y, z: p.z, yaw: 0 }; };
    const presence = createPresence(THREE, { scene: R.S.scene, anchor, reducedMotion: api.reducedMotion, hudPose: MP_HUD_POSE });
    const peerRing = (api.mp.adapter && api.mp.adapter.peerRing) || null; // the lab's classmate arc (clear of lamp and board)
    R.mp = attachMpXr(THREE, { renderer: R.renderer, scene: R.S.scene, camera: R.camera, rt: api.mp.rt, presence, environment: () => [R.S.floor], anchor, reducedMotion: api.reducedMotion, hudPose: MP_HUD_POSE, peerRing, simCount: api.mp.sim.peers, arSim: api.mp.sim.ar, isAr: () => R.xrMode === "immersive-ar" });
    api.mpApply = () => R.mp && R.mp.applyPolicy();
    window.__mpXr = R.mp; // test hook
    api.mpAnchor = anchor; api.mpEnvironment = () => [R.S.floor];
    api.mp.setPoseGetter(() => { // head + hands for my presence doc (1 Hz, deadbanded by the runtime)
      if (!R || !R.mode) return null;
      const cam = R.renderer.xr.isPresenting ? R.renderer.xr.getCamera() : R.camera, h = cam.getWorldPosition(new THREE.Vector3()), e = new THREE.Euler().setFromQuaternion(cam.getWorldQuaternion(new THREE.Quaternion()), "YXZ");
      const hand = (i) => { const c = R.ctrls[i]; if (!c || !c.source) return null; const g = handPoint(c); return [g.x - h.x, g.y - h.y, g.z - h.z]; };
      return { head: h.toArray(), rot: [e.x, e.y, 0], rh: hand(0), lh: hand(1), flags: R.renderer.xr.isPresenting ? 1 : 0 };
    });
    if (api.mp.sim.ar && !document.querySelector(".mp-arsim-room")) { // ?arsim=1 stills: a painted room stands in for the camera feed
      document.body.classList.add("mp-arsim"); const room = document.createElement("div"); room.className = "mp-arsim-room"; room.setAttribute("aria-hidden", "true"); document.body.prepend(room);
    }
  } catch (e) { console.warn("Ripple Tank: Class Session layer unavailable", e); }
  R.mpLoading = false;
}
export async function start(api, { sim: isSim = false, session = null, mode = "immersive-vr" } = {}) {
  const prm = C.readParams(location.search);
  if (!R) { R = build(api); R.injWas = {}; R.injPoke = {}; attachMouse(); }
  if (R.mode) return; // already open
  R.api = api; R.prm = prm; R.xrMode = session ? mode : null;
  api.mpReady = () => ensureMp();
  await ensureMp();
  // Tesla override 3: every headset entry starts in Gentle mode (slow motion 1/4, so 0.75 to 2.5 Hz, under 3 Hz)
  R.view = { page: "scenes", hover: null, hoverBoard: null, boardPage: 0, paused: true, gentle: true, anti: false, math: false, sharpen: 1, tankTrue: false, cork: false, tableOffset: R.view ? R.view.tableOffset : 0, carry: null, carryBarrier: null, carryRack: null };
  api.setExternal(true); api.say("");
  enterSim(api);
  api.sim.st.slow = true;
  document.body.appendChild(R.canvas);
  R.cfgDirty = true; R.conKey = R.brdKey = null; R.panelDue = 0;
  if (session) {
    R.mode = "xr"; R.session = session; R.canvas.style.display = "none";
    const r = R.renderer;
    try {
      r.xr.enabled = true; r.xr.setReferenceSpaceType("local-floor"); r.xr.setFramebufferScaleFactor(1.0);
      r.xr.setFoveation(1);
      await r.xr.setSession(session);
    } catch (err) { // never strand the page: end the session and restore the screen view
      r.xr.enabled = false; session.end().catch(() => {}); R.session = null; finish(); throw err;
    }
    if (R.controls) R.controls.enabled = false;
    session.addEventListener("end", () => { r.xr.enabled = false; R.canvas.style.display = ""; finish(); }, { once: true });
    r.setAnimationLoop(frame);
    return;
  }
  R.mode = "sim"; R.canvas.style.display = "";
  if (!R.controls) { R.controls = new OrbitControls(R.camera, R.canvas); R.controls.enableDamping = false; }
  R.controls.enabled = true;
  resize();
  // URL presets (all optional, all clamped)
  if (prm.mode) api.setMode(prm.mode);
  if (prm.scene) { if (api.mode !== "guided") api.setMode("guided"); api.applyScene(prm.scene); }
  if (Object.keys(prm.cfg).length) { api.sim.setConfig(C.presetConfig(api.sim.st, prm.cfg, api.sim.H())); api.configChanged(); }
  if (prm.cfg.slow === false) R.view.gentle = false; else api.sim.st.slow = true;
  Object.assign(R.view, prm.view);
  if (R.view.gentle) api.sim.st.slow = true;
  if (prm.view.boardPage) { const pages = boardPages(); const i = pages.findIndex((p) => p.title.startsWith(prm.view.boardPage === "about" ? "Model" : "Readout")); R.view.boardPage = Math.max(0, i); }
  R.view.paused = prm.paused || (!prm.settle && !prm.frame);
  R.con.visible = R.board.visible = prm.panel;
  api.sim.clearWater();
  if (prm.settle) settle();
  applyCam(prm.cam);
  for (let i = 0; i < prm.frame; i++) step(1 / 72, i * 1000 / 72, null);
  if (!prm.frame) step(0, 0, null);
  api.refresh();
  R.renderer.setAnimationLoop(frame);
  window.__rtVR.ready = true;
}

// Test hooks (mirror of window.__mft): state, sim, rays, injected hands, console presses and the budget numbers.
window.__rtVR = {
  get st() { return R && R.api.sim.st; },
  get sim() { return R && R.api.sim; },
  grid: () => R && R.api.sim.g,
  readoutLines: () => readoutLines(R.api.sim.st),
  vrSim(origin, dir, { select = true, squeeze = false } = {}) {
    const ray = { origin: new THREE.Vector3(...origin), dir: new THREE.Vector3(...dir).normalize() };
    if (squeeze) { const w = rayWater(ray); return w ? tryGrab(8, R.S.simToWorld(w.X, w.Y, R.S.WATER_LY + 0.006), "sim") : null; }
    if (select) { const h = rayPanels(ray); if (h && h.item && pressPanel(h)) return h.item.id; const w = rayWater(ray); return w ? waterTool(w, true) : null; }
    return null;
  },
  injectHands(samples) { R.injected = samples; if (!samples) { for (const i of Object.keys(R.grab)) releaseGrab(i); R.injWas = {}; R.injPoke = {}; } },
  hitConsole, layout: () => consoleLayout(), boardPages: () => boardPages(),
  step: (n = 1, ms = null) => { for (let i = 0; i < n; i++) step(1 / 72, performance.now(), ms); R.renderer.render(R.S.scene, R.camera); },
  targets() { const t = R.S.targets(st()); return { bobbers: t.bobbers.map((v) => v.toArray()), tray: t.tray.toArray(), knob: t.knob.toArray(), frames: Object.fromEntries(Object.entries(t.frames).map(([k, v]) => [k, v && v.toArray()])), slot: t.slot && t.slot.toArray() }; },
  simToWorld: (X, Y, lift = 0) => R.S.simToWorld(X, Y, R.S.WATER_LY + lift).toArray(),
  view: () => R.view, cam: (n) => applyCam(n), exit, panelPose: () => ({ pos: R.con.position.toArray(), yaw: R.con.rotation.y }), gripWorld: () => gripWorld().toArray(), theory: () => R.S.state.theory, gold: () => R.S.state.goldCells,
  panelDraws: () => ({ console: R.conDraws || 0, board: R.brdDraws || 0 }), uploads: () => R.S.state.uploads, splashes: () => R.splashes || 0,
  /** Crest-to-trough luminance ratio over the painted sheet texels (walls excluded). */
  sheetContrast() {
    const px = R.S.pixels(), g = R.api.sim.g; let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < px.length; k++) { if (g.wall[k]) continue; const c = px[k], Lm = C.luminance([c & 255, (c >> 8) & 255, (c >> 16) & 255]); if (Lm < lo) lo = Lm; if (Lm > hi) hi = Lm; }
    return (hi + 0.05) / (lo + 0.05);
  },
  sceneStats() {
    if (R.mp) R.mp.frame(1 / 72, R.camera);
    R.renderer.render(R.S.scene, R.camera);
    // texture memory as the GPU holds it: w x h x 4, plus a third for a mip chain when the texture makes one
    const info = R.renderer.info; let texBytes = 0; const seen = new Set(), list = [];
    const mpGroup = R.S.scene.getObjectByName("vr-mp");
    R.S.scene.traverse((o) => { if (mpGroup && (o === mpGroup || o.parent === mpGroup)) return; const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : []; for (const m of ms) for (const t of [m.map, m.uniforms && m.uniforms.map && m.uniforms.map.value]) if (t && t.image && !seen.has(t)) {
      seen.add(t); const mip = t.generateMipmaps && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter;
      texBytes += C.textureBytes([t.image.width || 0, t.image.height || 0, mip]); list.push([t.image.width, t.image.height, mip]);
    } });
    return { drawCalls: info.render.calls, triangles: info.render.triangles, textureMB: +(texBytes / 1048576).toFixed(2), textures: list, grid: [R.api.sim.g.nx, R.api.sim.g.ny], level: R.api.sim.gov.level, water: R.S.state.seg, slow: R.S.state.slow, frames: R.frames || 0, slowFrames, jsMs: +(R.jsMs || 0).toFixed(2), mp: R.mp ? R.mp.stats() : null, totalTextureMiB: +((texBytes + (R.mp ? R.mp.stats().vramBytes : 0)) / 1048576).toFixed(2) };
  }
};
export { SCENES, TANK_CM };
