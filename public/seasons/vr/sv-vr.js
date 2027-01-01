// Seasons & Eclipses VR: session, controller rig, grabs, console and board, ?xrsim=1 preview, test hooks.
// Drives the desktop page's own state object and controller (sv-core.js), so both views always agree.
import * as THREE from "../../vendor/three/three.module.min.js";
import { OrbitControls } from "../../vendor/three/OrbitControls.js";
import * as P from "../../seasons-physics.js";
import * as C from "./sv-core.js?v=20261212f";
import * as G from "./sv-geom.js?v=20261212e";
import * as L from "./sv-panel-layout.js?v=20261212e";
import { drawConsole, drawBoard, drawDiagramCard, measurer, boardMoreRect } from "./sv-panel.js?v=20261212e";
import { buildScene, ORRERY_Z } from "./sv-scene.js?v=20261212e";

const CON_WORLD_W = 0.85, BOARD_WORLD_W = 1.04, GRAB_R = { earth: 0.09, moon: 0.05, tip: 0.05, ring: 0.035, observer: 0.035 };
const HOUR_MODES = ["eclipses", "nodes", "sky", "sandbox"];
const CAMS = {
  orrery: [[0, 1.92, 0.56], [0, 1.08, -0.9], 70],
  top: [[0, 2.35, ORRERY_Z + 0.02], [0, 0.97, ORRERY_Z], 60],
  ecliptic: [[0.0, 0.985, 0.2], [0, 0.97, ORRERY_Z], 55],
  globe: null, dome: [[0, 1.4, 0.6], [0, 2.6, -1.6], 85], sky: [[0, 1.55, 0.2], [0, 2.1, -2.0], 90],
  console: [[0.02, 1.5, 0.12], [0.84, 1.24, -1.58], 62], board: [[0, 1.6, 0.3], [-0.78, 1.30, -2.05], 60],
  class: [[0, 1.75, 0.7], [0, 1.12, -0.9], 70] // Class Session stills: a step back, so the strip, both classmates, the Date board and the console fit
};
const PAGE_ALIAS = { modes: "modes", mode: "modes", sliders: "sliders", controls: "sliders", presets: "presets", chips: "presets", graph: "graph", diagram: "graph" };

let R = null; // one renderer, scene and rig, reused across sessions (re-entering twice works)

function readParams(search) {
  const q = new URLSearchParams(search);
  const int = (k, d) => { const v = Number(q.get(k)); return q.has(k) && Number.isFinite(v) ? v : d; };
  return { tab: (q.get("vrtab") || "").toLowerCase(), cam: (q.get("vrcam") || "").toLowerCase(), frame: Math.max(0, Math.min(2000, Math.round(int("vrframe", 0)))),
    panel: q.get("vrpanel") !== "0", grab: q.get("vrgrab") || "", seed: Math.round(int("vrseed", 7)), forceMs: Math.max(0, Math.min(100, int("vrforceMs", 0))) };
}

// Class Session layer (only when seasons-ui.js booted a class context): presence, HUD strip, passthrough
const MP_CTX = ["board", "teacher", "mp", "mplocal", "mplite"].some((k) => new URLSearchParams(location.search).has(k));
const MP_HUD_POSE = { pos: [-0.9, 1.0, -0.55], yaw: 0.6, pitch: 0.3 }; // low and left of the orrery table, clear of the Earth, the wall board and the classmates, inside the view
const MP_VIEW_ONLY = /^(exit|sprev|snext|pprev|pnext|eye|tdown|tup|grip|page:.*)$/; // view, paging and table height never change shared inputs
const mpLocked = () => !!(R && R.api.locked && R.api.locked());
function mpBlocked() { if (!mpLocked()) return false; R.api.toast(R.api.lockReason()); return true; }
async function ensureMp() {
  if (!R || R.mp || R.mpLoading || !R.api.mp || !R.api.mp.rt) return;
  R.mpLoading = true;
  try {
    const { attachLabXr } = await import("../../vr-mp/vr-mp-lab.js");
    const env = () => ["sv-dome", "sv-stars", "floor", "floorRing"].map((n) => R.S.scene.getObjectByName(n)).filter(Boolean);
    const anchor = () => { const p = R.S.app.getWorldPosition(new THREE.Vector3()); return { x: p.x, y: p.y + 0.97, z: p.z, yaw: 0 }; };
    R.mp = await attachLabXr(THREE, { boot: R.api.mp, renderer: R.renderer, scene: R.S.scene, camera: R.camera, anchor, environment: env, hudPose: MP_HUD_POSE, isAr: () => R.xrMode === "immersive-ar", reducedMotion: () => R.api.reducedMotion() });
    R.api.mpApply = () => R.mp && R.mp.applyPolicy(); R.api.mpAnchor = anchor; R.api.mpEnvironment = env;
  } catch (e) { console.warn("Seasons: Class Session layer unavailable", e); }
  R.mpLoading = false;
}
function build(api, prm) {
  const canvas = document.createElement("canvas"); canvas.className = "sv-xrsim-canvas"; canvas.setAttribute("aria-label", "Orrery headset view");
  // alpha only in a class context, so Class Passthrough can clear to alpha 0; solo keeps its opaque context byte for byte
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: MP_CTX, powerPreference: "high-performance" });
  if (MP_CTX) renderer.setClearAlpha(1);
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.NoToneMapping;
  const S = buildScene(renderer, { seed: prm.seed, mapUrl: new URL("./earth-equirect.webp", import.meta.url).href });
  const camera = new THREE.PerspectiveCamera(72, 1, 0.01, 30); camera.position.set(0, 1.6, 0.3);
  S.scene.add(camera);
  // console and board (CanvasTextures, redrawn on change only)
  const conCv = document.createElement("canvas"); conCv.width = L.CON_W; conCv.height = L.CON_H;
  // panels are seen near 1:1 (console magnified, board under 1.3x minified), so no mipmaps: a third less texture memory
  const conTex = new THREE.CanvasTexture(conCv); conTex.colorSpace = THREE.SRGBColorSpace; conTex.generateMipmaps = false; conTex.minFilter = THREE.LinearFilter;
  const con = new THREE.Mesh(new THREE.PlaneGeometry(CON_WORLD_W, CON_WORLD_W * L.CON_H / L.CON_W), new THREE.MeshBasicMaterial({ map: conTex, transparent: true, toneMapped: false }));
  con.position.set(0.84, 1.24, -1.58); con.rotation.set(-0.06, -0.50, 0, "YXZ"); S.scene.add(con);
  const brdCv = document.createElement("canvas"); brdCv.width = L.BOARD_W; brdCv.height = L.BOARD_H;
  const brdTex = new THREE.CanvasTexture(brdCv); brdTex.colorSpace = THREE.SRGBColorSpace; brdTex.generateMipmaps = false; brdTex.minFilter = THREE.LinearFilter;
  const board = new THREE.Mesh(new THREE.PlaneGeometry(BOARD_WORLD_W, BOARD_WORLD_W * L.BOARD_H / L.BOARD_W), new THREE.MeshBasicMaterial({ map: brdTex, transparent: true, toneMapped: false }));
  board.position.set(-0.78, 1.30, -2.05); board.rotation.y = Math.atan2(0.78, 2.05); S.scene.add(board); // left of north, above the compass N
  const diagCv = document.createElement("canvas"); diagCv.width = L.DIAG_W; diagCv.height = L.DIAG_H;
  // controller rig: built once, before any setSession. Controllers get a brass handset model on the grip; tracked hands get
  // joint spheres and a glowing index tip. Both keep the target ray (for hands it is the system pinch ray) with hover.
  const brassM = new THREE.MeshStandardMaterial({ color: 0xc9a24a, metalness: 0.8, roughness: 0.35 }), glowM = new THREE.MeshBasicMaterial({ color: 0xffd36e, toneMapped: false });
  const jointGeo = new THREE.SphereGeometry(0.0065, 10, 8), tipGeo = new THREE.SphereGeometry(0.0095, 12, 10);
  const ctrls = [0, 1].map((i) => {
    const c = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i);
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]), new THREE.LineBasicMaterial({ color: 0xffd36e, transparent: true, opacity: 0.7 }));
    line.scale.z = 3; line.visible = false; c.add(line);
    const model = new THREE.Group(); model.visible = false; grip.add(model);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.019, 0.1, 16), brassM); body.rotation.x = Math.PI / 2 - 0.5; body.position.set(0, -0.012, 0.03); model.add(body);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.0035, 8, 32), brassM); halo.position.set(0, 0.006, -0.03); halo.rotation.x = 0.4; model.add(halo);
    const btn = new THREE.Mesh(new THREE.SphereGeometry(0.0055, 10, 8), glowM); btn.position.set(0, 0.012, -0.004); model.add(btn);
    const joints = new THREE.InstancedMesh(jointGeo, new THREE.MeshStandardMaterial({ color: 0xefe3c2, roughness: 0.6, metalness: 0 }), 25); joints.count = 0; joints.frustumCulled = false; joints.visible = false; S.scene.add(joints);
    const tip = new THREE.Mesh(tipGeo, glowM); tip.visible = false; S.scene.add(tip);
    const s = { i, c, grip, hand, line, model, joints, tip, source: null, handInput: false, squeezing: false, selecting: false, poke: { armed: false, at: 0 } };
    c.addEventListener("connected", (e) => { s.source = e.data; s.handInput = !!e.data.hand; line.visible = true; model.visible = !s.handInput; joints.visible = tip.visible = s.handInput; });
    c.addEventListener("disconnected", () => { s.source = null; line.visible = model.visible = joints.visible = tip.visible = false; releaseGrab(s.i); });
    c.addEventListener("selectstart", () => { s.selecting = true; onSelect(s); });
    c.addEventListener("selectend", () => { s.selecting = false; if (R.grab[s.i] && R.grab[s.i].by === "select") releaseGrab(s.i); });
    c.addEventListener("squeezestart", () => { s.squeezing = true; tryGrab(s.i, handPoint(s), "squeeze"); });
    c.addEventListener("squeezeend", () => { s.squeezing = false; releaseGrab(s.i); });
    S.scene.add(c, grip, hand);
    return s;
  });
  return { api, canvas, renderer, S, camera, con, conCv, conTex, board, brdCv, brdTex, diagCv, ctrls, controls: null, grab: {}, view: null, raycaster: new THREE.Raycaster(), measure: measurer(conCv.getContext("2d")), diagCache: {} };
}

// ---------- state helpers ----------
const st = () => R.api.st;
function changed(urgent) { R.dirty = true; if (urgent) R.panelDue = 0; }
/** Rebuilds the desktop controls behind the headset. Deferred while presenting in XR (nobody sees them); finish() catches up. */
function syncDesktop(force) {
  if (R.mode === "xr") { R.desktopStale = true; return; }
  const now = performance.now(); if (force || now - (R.lastSync || 0) > 400) { R.lastSync = now; R.api.refresh(); }
}
function writeUrl() {
  try {
    const q = new URLSearchParams(location.search);
    for (const k of [...q.keys()]) if (k.startsWith("vr") || k === "xrsim") q.delete(k);
    const s = st(); q.set("mode", s.mode);
    for (const k of Object.keys(P.SLIDERS)) q.set(k, String(Math.round(s[k] * 1000) / 1000));
    history.replaceState(null, "", location.pathname + "?" + q.toString() + location.hash);
  } catch { /* URL writes are best effort */ }
}

// ---------- console actions ----------
function pressItem(it, px) {
  const s = st(), v = R.view;
  if (!it) return false;
  if (it.id === "exit") { exit(); return true; }
  if (!MP_VIEW_ONLY.test(it.id) && !(it.kind === "chip" && it.chip && it.chip.act.exag) && mpBlocked()) return true; // Class Session: Demo Lock, Observer or Freeze
  if (it.id.startsWith("page:")) v.page = it.id.slice(5);
  else if (it.id.startsWith("mode:")) { R.api.setMode(it.id.slice(5)); v.sliderPage = 0; v.presetPage = 0; v.boardPage = 0; }
  else if (it.kind === "step") { const sl = P.SLIDERS[it.key]; s[it.key] = C.snapSlider(it.key, s[it.key] + it.dir * sl.step); }
  else if (it.kind === "slider") s[it.key] = L.sliderValueAt(it, px);
  else if (it.id === "sprev") v.sliderPage = Math.max(0, v.sliderPage - 1);
  else if (it.id === "snext") v.sliderPage += 1;
  else if (it.id === "pprev") v.presetPage = Math.max(0, (v.presetPage || 0) - 1);
  else if (it.id === "pnext") v.presetPage = (v.presetPage || 0) + 1;
  else if (it.kind === "chip" && it.chip) { if (it.chip.act.exag) v.nodes3x = !v.nodes3x; else R.api.ctl.applyChip(it.chip); }
  else if (it.id === "play") R.api.setPlaying(!s.playing);
  else if (it.id === "eye") seatAtEcliptic();
  else if (it.id === "tdown") v.tableOffset = Math.max(-G.S.TABLE_MAX, +(v.tableOffset - G.S.TABLE_STEP).toFixed(2));
  else if (it.id === "tup") v.tableOffset = Math.min(G.S.EYE_MAX, +(v.tableOffset + G.S.TABLE_STEP).toFixed(2));
  else if (it.id === "grip") return false;
  changed(true); syncDesktop(true);
  return true;
}
function seatAtEcliptic() {
  const eye = new THREE.Vector3(); R.camera.getWorldPosition(eye);
  if (R.renderer.xr.isPresenting) R.renderer.xr.getCamera().getWorldPosition(eye);
  R.view.tableOffset = P.clamp(eye.y - G.S.ECL_Y, -G.S.TABLE_MAX, G.S.EYE_MAX); // read once; no following
}
function consoleLayout() { return L.consoleLayout(st(), R.view, { nodes3x: R.view.nodes3x, measure: R.measure }); }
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
  const p = panelPixel(R.board, hit.point, L.BOARD_W, L.BOARD_H, BOARD_WORLD_W), m = boardMoreRect();
  const onMore = p.px >= m.x && p.px <= m.x + m.w && p.py >= m.y && p.py <= m.y + m.h;
  return { panel: "board", ...p, item: onMore ? { id: "more" } : null, dist: hit.distance };
}
function pressPanel(hit) {
  if (!hit || !hit.item) return false;
  if (hit.panel === "board") { R.view.boardPage += 1; changed(true); return true; }
  return pressItem(hit.item, hit.px);
}
function hitConsole(px, py) { const it = L.consoleHit(consoleLayout(), px, py); return it ? (pressItem(it, px), it.id) : null; }

// ---------- grabs (pure math in sv-geom; this is the glue) ----------
function freshRay(i) {
  const c = R.ctrls[i].c; c.updateMatrixWorld(true); R.con.updateMatrixWorld(); R.board.updateMatrixWorld();
  return { origin: new THREE.Vector3().setFromMatrixPosition(c.matrixWorld), dir: new THREE.Vector3(0, 0, -1).transformDirection(c.matrixWorld) };
}
function handPoint(s) {
  if (s.handInput && s.hand.joints) {
    const a = s.hand.joints["thumb-tip"], b = s.hand.joints["index-finger-tip"];
    if (a && b) return a.getWorldPosition(new THREE.Vector3()).add(b.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
  }
  s.grip.updateMatrixWorld(true);
  const g = new THREE.Vector3().setFromMatrixPosition(s.grip.matrixWorld);
  return g.lengthSq() > 0 ? g : freshRay(s.i).origin;
}
function targetPoints() {
  const S = R.S; S.orr.updateMatrixWorld(true);
  const w = (o) => o.getWorldPosition(new THREE.Vector3());
  return { earth: w(S.grabbables.earth), moon: w(S.grabbables.moon), tip: w(S.grabbables.tip), ring: w(S.grabbables.ring), observer: w(S.grabbables.observer) };
}
function nearestTarget(pt) {
  const s = st(), tp = targetPoints(), allowed = { earth: true, moon: R.S.grabbables.moon.visible, tip: true, ring: HOUR_MODES.includes(s.mode), observer: s.mode !== "eclipses" && s.mode !== "nodes" };
  let best = null;
  for (const k of ["tip", "observer", "moon", "ring", "earth"]) {
    if (!allowed[k]) continue;
    let d = pt.distanceTo(tp[k]);
    if (k === "ring") d = Math.abs(pt.distanceTo(tp.earth) - G.S.EARTH_R * 1.1);
    if (d <= GRAB_R[k] && (!best || d < best.d)) best = { k, d };
  }
  return best && best.k;
}
const toLocal = (pt) => R.S.orr.worldToLocal(pt.clone()).toArray();
function tryGrab(i, pt, by, forced) {
  const k = forced || nearestTarget(pt);
  if (!k) return null;
  if (mpBlocked()) return null; // grabbing Earth or the Moon moves shared inputs
  const s = st(), snap = P.snapshot(s), o = G.orrery(s, snap, { nodes3x: R.view.nodes3x }), lp = toLocal(pt);
  const g = { k, by, wasPlaying: s.playing, last: null };
  if (k === "earth") g.off = P.norm360(o.earthLon - G.lonFromPoint(lp));
  else if (k === "moon") g.off = P.norm360(snap.theta - G.phaseFromPoint(lp, o.earth, snap.sun.lon));
  else if (k === "tip") g.off = s.tilt - G.tiltFromHand(G.sub(lp, o.earth)).tilt;
  else if (k === "ring") { g.hour0 = s.hour; g.ref = G.sub(lp, o.earth); g.pole = o.pole; }
  else if (k === "observer") g.off = s.lat - G.latFromPoint(G.sub(lp, o.earth), o.pole);
  if (s.playing) R.api.setPlaying(false); // grabbing pauses play; release restores it
  R.grab[i] = g; R.view.moonGrab = k === "moon"; haptic(i, 0.35, 25);
  return k;
}
function moveGrab(i, pt) {
  const g = R.grab[i]; if (!g) return;
  const s = st(), lp = toLocal(pt), snap = P.snapshot(s), o = G.orrery(s, snap, { nodes3x: R.view.nodes3x });
  let detent = false, before = JSON.stringify([s.date, s.hour, s.tilt, s.lat]);
  if (g.k === "earth") { const r = G.dateFromHand(P.norm360(G.lonFromPoint(lp) + g.off), s); s.date = r.date; detent = r.detent; }
  else if (g.k === "moon") { R.api.ctl.jumpTo(G.timeFromMoonPhase(G.phaseFromPoint(lp, o.earth, snap.sun.lon) + g.off, s)); }
  else if (g.k === "tip") { const r = G.tiltFromHand(G.sub(lp, o.earth)); const t = P.clamp(Math.round((r.tilt + (r.detent ? 0 : g.off)) * 10) / 10, 0, 90); s.tilt = r.detent ? r.tilt : t; detent = r.detent; }
  else if (g.k === "ring") s.hour = G.hourFromTurn(g.hour0, G.angleAbout(G.sub(lp, o.earth), g.pole, g.ref));
  else if (g.k === "observer") s.lat = P.clamp(G.latFromPoint(G.sub(lp, o.earth), o.pole) + Math.round(g.off), -90, 90);
  if (JSON.stringify([s.date, s.hour, s.tilt, s.lat]) !== before) { haptic(i, detent ? 0.5 : 0.15, detent ? 40 : 15); changed(false); syncDesktop(false); }
}
function releaseGrab(i) {
  const g = R && R.grab[i]; if (!g) return;
  delete R.grab[i]; R.view.moonGrab = Object.values(R.grab).some((x) => x.k === "moon");
  if (g.wasPlaying && !Object.keys(R.grab).length) R.api.setPlaying(true);
  changed(true); syncDesktop(true);
}
function haptic(i, amp, ms) {
  const s = R.ctrls[i]; R.haptics = (R.haptics || 0) + 1;
  const h = s && s.source && !s.handInput && s.source.gamepad && s.source.gamepad.hapticActuators && s.source.gamepad.hapticActuators[0];
  if (h && h.pulse) try { h.pulse(amp, ms); } catch { /* no haptics */ }
}
function onSelect(s) {
  if (R.mp && R.mp.select(freshRay(s.i), R.raycaster)) return; // the Class Session strip sits in front of the lab
  const pt = handPoint(s);
  if (s.handInput && tryGrab(s.i, pt, "select")) return; // a pinch on an object grabs it
  pressPanel(rayPanels(freshRay(s.i)));
}

// ---------- frame ----------
function redrawPanels(now, force) {
  const s = st(), v = R.view;
  const snap = R.snap;
  const due = force || now >= R.panelDue;
  if (!due) return;
  const shown = v.page === "sliders" ? C.CONTROLS[s.mode].slice((v.sliderPage || 0) * L.SLIDERS_PER_PAGE, ((v.sliderPage || 0) + 1) * L.SLIDERS_PER_PAGE).map((k) => s[k])
    : v.page === "presets" ? [v.presetPage, v.nodes3x, C.chips(s.mode, s).map((c) => !!c.pressed)]
    : v.page === "graph" ? [s.tilt, s.date, s.hour, s.lat, s.incl, s.year] : [];
  const conKey = JSON.stringify([s.mode, s.playing, v.page, v.sliderPage, v.hover, shown]);
  if (conKey !== R.conKey) {
    if (v.page === "graph" && (now - (R.diagAt || 0) > 200 || force)) { R.diagAt = now; drawDiagramCard(R.diagCv, R.api, s, snap, R.diagCache); }
    drawConsole(R.conCv.getContext("2d"), consoleLayout(), v.hover, R.diagCv); R.conTex.needsUpdate = true; R.conKey = conKey; R.conDraws = (R.conDraws || 0) + 1;
  }
  const pages = L.boardPages(s, snap, R.measure);
  if (v.boardPage >= pages.length) v.boardPage = 0;
  const brdKey = JSON.stringify([s.mode, v.boardPage, v.hoverBoard, pages.length, pages[v.boardPage]]);
  if (brdKey !== R.brdKey) { drawBoard(R.brdCv.getContext("2d"), s, pages, v.boardPage, v.hoverBoard, P.MODE_LABELS[s.mode]); R.brdTex.needsUpdate = true; R.brdKey = brdKey; R.brdDraws = (R.brdDraws || 0) + 1; }
  R.panelDue = now + (Object.keys(R.grab).length ? 100 : s.playing ? 333 : 0); // about 10 repaints a second while grabbing, 3 while playing
}
function step(dt, now) {
  const s = st();
  if (s.playing && !Object.keys(R.grab).length) { R.api.ctl.advance(dt); R.dirty = true; syncDesktop(false); }
  // hands and controllers: fresh rays every frame, hover, grabs, pokes
  if (R.renderer.xr.isPresenting) {
    let hov = null, hovB = null;
    for (const c of R.ctrls) {
      if (!c.source) continue;
      if (R.grab[c.i]) moveGrab(c.i, handPoint(c));
      const h = rayPanels(freshRay(c.i)); // controller ray or the hand's pinch ray: both hover
      if (h && h.item) { if (h.panel === "console") hov = h.item.id; else hovB = "more"; }
      c.line.scale.z = h ? h.dist : 3; c.line.material.opacity = h && h.item ? 1 : 0.6;
      if (c.handInput) { pokeStep(c, now); drawHand(c); }
    }
    if (hov !== R.view.hover || hovB !== R.view.hoverBoard) { R.view.hover = hov; R.view.hoverBoard = hovB; R.panelDue = 0; }
  } else if (R.injected) for (const smp of R.injected) {
    const id = smp.id || 0, pt = new THREE.Vector3(...smp.grab), on = !!(smp.squeeze || smp.pinch);
    if (on && !R.grab[id] && !R.injWas[id]) tryGrab(id, pt, "inject", smp.target);
    else if (on && R.grab[id]) moveGrab(id, pt);
    else if (!on && R.grab[id]) releaseGrab(id);
    R.injWas[id] = on;
  }
  if (R.dirty) { R.snap = P.snapshot(s); R.S.update(s, R.snap, R.view); R.dirty = false; }
  R.S.animate(now / 1000, s.playing);
  redrawPanels(now, false);
}
const _hm = new THREE.Matrix4(), _hq = new THREE.Quaternion(), _hs = new THREE.Vector3(1, 1, 1), _hp = new THREE.Vector3();
/** Tracked hand: a sphere per visible joint, and a glowing index tip (where pokes land). */
function drawHand(c) {
  const js = c.hand && c.hand.joints ? Object.values(c.hand.joints) : [];
  c.joints.count = 0;
  for (const j of js) { if (!j.visible || c.joints.count >= 25) continue; _hm.compose(j.getWorldPosition(_hp), _hq, _hs); c.joints.setMatrixAt(c.joints.count++, _hm); }
  c.joints.instanceMatrix.needsUpdate = true;
  const tip = c.hand && c.hand.joints && c.hand.joints["index-finger-tip"];
  c.tip.visible = !!(tip && tip.visible); if (c.tip.visible) tip.getWorldPosition(c.tip.position);
}
function pokeStep(c, now) {
  const tip = c.hand && c.hand.joints && c.hand.joints["index-finger-tip"]; if (!tip || !R.con.visible) return;
  const p = panelPixel(R.con, tip.getWorldPosition(new THREE.Vector3()), L.CON_W, L.CON_H, CON_WORLD_W);
  const inside = p.px >= 0 && p.px <= L.CON_W && p.py >= 0 && p.py <= L.CON_H;
  if (!inside || p.z > 0.02) { c.poke.armed = inside && p.z > 0.006; return; }
  if (p.z > 0.006) { c.poke.armed = true; return; }
  if (c.poke.armed && now - c.poke.at > 350) { c.poke.armed = false; c.poke.at = now; const it = L.consoleHit(consoleLayout(), p.px, p.py); if (it) { haptic(c.i, 0.4, 20); pressItem(it, p.px); } }
}
let slowFrames = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - (R.last || now)) / 1000); R.last = now; R.frames = (R.frames || 0) + 1;
  const t0 = performance.now();
  step(dt, now);
  if (R.controls && R.controls.enabled) R.controls.update();
  const xc = R.renderer.xr.isPresenting ? R.renderer.xr.getCamera() : null;
  R.S.declutter(xc && xc.cameras && xc.cameras[0] ? xc.cameras[0] : R.camera, [R.con, R.board]);
  if (R.mp) R.mp.frame(dt, xc || R.camera);
  R.renderer.render(R.S.scene, R.camera);
  const ms = performance.now() - t0 + R.prm.forceMs;
  slowFrames = ms > 12 ? slowFrames + 1 : 0;
  if (slowFrames > 60 && !R.S.state.slow) R.S.setSlow(true);
}

// ---------- camera presets (xrsim) ----------
function applyCam(name) {
  let c = CAMS[name] || CAMS.orrery;
  if (name === "beam") { // screenshot view: from the Sun's side, so the sunlit footprint faces the lens
    R.S.orr.updateMatrixWorld(true); const e = R.S.grabbables.earth.getWorldPosition(new THREE.Vector3()), s = R.S.objects.sun.getWorldPosition(new THREE.Vector3());
    const d = s.sub(e).setY(0).normalize(), side = new THREE.Vector3(-d.z, 0, d.x);
    c = [[e.x + d.x * 0.3 + side.x * 0.16, e.y + 0.16, e.z + d.z * 0.3 + side.z * 0.16], [e.x + d.x * 0.08, e.y + 0.01, e.z + d.z * 0.08], 55];
  }
  if (name === "globe") { R.S.orr.updateMatrixWorld(true); const e = R.S.grabbables.earth.getWorldPosition(new THREE.Vector3()); c = [[e.x + 0.12, e.y + 0.2, e.z + 0.42], [e.x, e.y + 0.05, e.z], 55]; }
  R.camera.position.set(...c[0]); R.camera.fov = c[2]; R.camera.updateProjectionMatrix();
  if (R.controls) { R.controls.target.set(...c[1]); R.controls.update(); } else R.camera.lookAt(...c[1]);
}
function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  R.renderer.setSize(w, h, false); R.camera.aspect = w / h; R.camera.updateProjectionMatrix();
}
function applyGrabParam(spec) {
  const [k, raw] = spec.split(":"), v = Number(raw), s = st();
  if (!Number.isFinite(v)) return;
  if (k === "earth") { const d = P.clamp(Math.round(v), 0, 364); const lon = P.norm360(P.sunAt(d + s.hour / 24).lon + 180); s.date = G.dateFromHand(lon, { ...s, date: d }).date; }
  else if (k === "moon") R.api.ctl.jumpTo(G.timeFromMoonPhase(v, s));
  else if (k === "tilt") { const r = G.tiltFromHand([Math.sin(v * Math.PI / 180), Math.cos(v * Math.PI / 180), 0]); s.tilt = r.tilt; }
}

// ---------- sim mouse rig ----------
function attachMouse() {
  const cv = R.canvas, ndc = new THREE.Vector2();
  const rayAt = (e) => { const r = cv.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); R.raycaster.setFromCamera(ndc, R.camera); return { origin: R.raycaster.ray.origin.clone(), dir: R.raycaster.ray.direction.clone() }; };
  let down = null, mg = null;
  cv.addEventListener("pointermove", (e) => {
    const ray = rayAt(e);
    if (mg) { moveGrab(9, ray.origin.clone().addScaledVector(ray.dir, mg.dist)); return; }
    if (R.mp && R.mp.hoverAt(ray, R.raycaster)) return;
    const h = rayPanels(ray), hov = h && h.panel === "console" && h.item ? h.item.id : null, hb = h && h.panel === "board" && h.item ? "more" : null;
    if (hov !== R.view.hover || hb !== R.view.hoverBoard) { R.view.hover = hov; R.view.hoverBoard = hb; R.panelDue = 0; }
  });
  cv.addEventListener("pointerdown", (e) => {
    const ray = rayAt(e);
    if (e.shiftKey) {
      R.raycaster.set(ray.origin, ray.dir);
      const objs = Object.values(R.S.grabbables).filter((o) => o.visible), hit = R.raycaster.intersectObjects(objs, false)[0];
      if (hit) { const k = Object.keys(R.S.grabbables).find((key) => R.S.grabbables[key] === hit.object); if (tryGrab(9, hit.point, "mouse", k)) { mg = { dist: hit.distance }; R.controls.enabled = false; cv.setPointerCapture(e.pointerId); } }
      return;
    }
    down = { x: e.clientX, y: e.clientY };
  });
  cv.addEventListener("pointerup", (e) => {
    if (mg) { mg = null; releaseGrab(9); R.controls.enabled = true; return; }
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6) { const ray = rayAt(e); if (!(R.mp && R.mp.select(ray, R.raycaster))) pressPanel(rayPanels(ray)); }
    down = null;
  });
  cv.addEventListener("wheel", (e) => { if (mg) { mg.dist = Math.max(0.05, mg.dist - e.deltaY * 0.0005); e.preventDefault(); } }, { passive: false });
  window.addEventListener("resize", () => { if (R && R.mode === "sim") resize(); });
}

// ---------- entry and exit ----------
function exit() {
  if (!R) return;
  for (const i of Object.keys(R.grab)) releaseGrab(i);
  if (R.session) { R.session.end().catch(() => {}); return; } // the end event finishes the job
  finish();
}
function finish() {
  R.renderer.setAnimationLoop(null);
  R.canvas.remove(); R.mode = null; R.session = null;
  writeUrl(); R.desktopStale = false;
  R.api.setExternal(false); R.api.refresh();
  const b = document.getElementById("vrBtn"); if (b) b.focus();
}
export async function start(api, { sim = false, session = null, xrMode = "immersive-vr" } = {}) {
  const prm = readParams(location.search);
  if (!R) { R = build(api, prm); R.injWas = {}; attachMouse();
    const ex = document.createElement("button"); ex.type = "button"; ex.className = "sv-xrsim-exit"; ex.textContent = "Exit VR Preview";
    ex.addEventListener("click", () => exit()); document.body.appendChild(ex); R.exitBtn = ex; }
  if (R.mode) return; // already open
  R.api = api; R.prm = prm; R.xrMode = session ? xrMode : null;
  api.mpReady = () => ensureMp(); api.vrRefresh = () => { if (R && R.mode) changed(true); };
  R.view = R.view || { page: "modes", sliderPage: 0, presetPage: 0, boardPage: 0, tableOffset: 0, nodes3x: true, hover: null, hoverBoard: null, moonGrab: false, resetGhost: true };
  R.view.resetGhost = true;
  if (api.reducedMotion()) api.setPlaying(false);
  api.setExternal(true); api.say("");
  document.body.appendChild(R.canvas);
  R.dirty = true; R.conKey = R.brdKey = null; R.panelDue = 0;
  if (session) {
    R.mode = "xr"; R.session = session; R.canvas.style.display = "none";
    const r = R.renderer;
    r.xr.enabled = true; r.xr.setReferenceSpaceType("local-floor"); r.xr.setFramebufferScaleFactor(1.0);
    r.xr.setFoveation(1);
    await ensureMp();
    const onEnd = () => { r.xr.enabled = false; R.canvas.style.display = ""; if (R.mode) finish(); };
    session.addEventListener("end", onEnd, { once: true }); // bound before the await, so an early end still cleans up
    try { await r.xr.setSession(session); }
    catch (err) {
      session.removeEventListener("end", onEnd);
      r.xr.enabled = false; R.mode = null; R.session = null; R.canvas.remove(); R.canvas.style.display = "";
      api.setExternal(false);
      throw err; // seasons-ui ends the session and tells the student; the next Enter VR starts clean
    }
    if (R.controls) R.controls.enabled = false;
    r.setAnimationLoop(frame);
    return;
  }
  R.mode = "sim"; R.canvas.style.display = "";
  ensureMp();
  if (!R.controls) { R.controls = new OrbitControls(R.camera, R.canvas); R.controls.enableDamping = false; }
  R.controls.enabled = true;
  resize();
  // URL presets
  const tab = prm.tab;
  if (P.MODES.includes(tab) || P.MODE_ALIASES[tab]) { api.setMode(P.MODES.includes(tab) ? tab : P.MODE_ALIASES[tab]); R.view.page = "sliders"; }
  else if (PAGE_ALIAS[tab]) R.view.page = PAGE_ALIAS[tab];
  else if (tab === "caption" || tab === "notes") { R.snap = P.snapshot(api.st); R.view.boardPage = L.boardPages(api.st, R.snap, R.measure).findIndex((p) => p.kind === "notes"); }
  if (prm.grab) applyGrabParam(prm.grab);
  R.con.visible = R.board.visible = prm.panel;
  R.snap = P.snapshot(api.st); R.S.update(api.st, R.snap, R.view); R.dirty = true;
  applyCam(prm.cam || "orrery");
  for (let i = 0; i < prm.frame; i++) step(1 / 72, i * 1000 / 72);
  api.refresh();
  R.renderer.setAnimationLoop(frame);
  window.__seasonsVR.ready = true;
}

/** Every texture the scene can put on the GPU (hidden objects included), with real bytes: RGBA8 canvases and images, the
 *  HalfFloat PMREM environment target, and a third more for mipmapped textures. Shared textures are counted once. */
function textureInventory() {
  const seen = new Map();
  const add = (t, name) => {
    if (!t || seen.has(t.uuid)) return;
    if (t.isRenderTargetTexture || (R.S.scene.environment === t)) {
      const im = t.image || {}, w = im.width || 0, h = im.height || 0, bpp = t.type === THREE.HalfFloatType ? 8 : t.type === THREE.FloatType ? 16 : 4;
      seen.set(t.uuid, { name, w, h, mips: !!t.generateMipmaps, bytes: w * h * bpp * (t.generateMipmaps ? 4 / 3 : 1) }); return;
    }
    if (t.userData && t.userData.label && !t.userData.resident) return; // hidden label: its GPU copy was freed
    const im = t.image; if (!im) return;
    const faces = Array.isArray(im) ? im : [im], w = faces[0].width || 0, h = faces[0].height || 0;
    const mips = t.generateMipmaps !== false && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter;
    seen.set(t.uuid, { name, w, h, mips, bytes: w * h * 4 * faces.length * (mips ? 4 / 3 : 1) });
  };
  add(R.S.scene.environment, "environment (PMREM)");
  R.S.scene.traverse((o) => {
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) { add(m.map, o.type + (o.name ? " " + o.name : "")); if (m.uniforms) for (const [k, u] of Object.entries(m.uniforms)) if (u && u.value && u.value.isTexture) add(u.value, "uniform " + k); }
  });
  return [...seen.values()];
}

// Test hooks (mirror of window.__mft): state, snapshot, rays, injected hands, console presses and the budget numbers.
window.__seasonsVR = {
  get st() { return R && R.api.st; },
  snapshot: () => P.snapshot(R.api.st),
  geometry: () => R && R.S.state,
  vrSim(origin, dir, { select = true, squeeze = false } = {}) {
    const ray = { origin: new THREE.Vector3(...origin), dir: new THREE.Vector3(...dir).normalize() };
    if (squeeze) { R.raycaster.set(ray.origin, ray.dir); const hit = R.raycaster.intersectObjects(Object.values(R.S.grabbables), false)[0]; return hit ? tryGrab(8, hit.point, "sim") : null; }
    if (select) { const h = rayPanels(ray); return h && h.item && pressPanel(h) ? h.item.id : null; }
    return null;
  },
  injectHands(samples) { R.injected = samples; if (!samples) { for (const i of Object.keys(R.grab)) releaseGrab(i); R.injWas = {}; } },
  hitConsole, step: (n = 1) => { for (let i = 0; i < n; i++) step(1 / 72, performance.now()); R.renderer.render(R.S.scene, R.camera); },
  targets() { const t = targetPoints(); return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.toArray()])); },
  layout: () => consoleLayout(),
  view: () => R.view, cam: (n) => applyCam(n), exit,
  panelDraws: () => ({ console: R.conDraws || 0, board: R.brdDraws || 0 }),
  textures: () => textureInventory(),
  sceneStats() {
    R.S.declutter(R.camera, [R.con, R.board]); R.renderer.render(R.S.scene, R.camera);
    const info = R.renderer.info, inv = textureInventory(), bytes = inv.reduce((a, t) => a + t.bytes, 0);
    return { labelClashes: R.S.state.labelClashes || 0, drawCalls: info.render.calls, triangles: info.render.triangles, textureMB: +(bytes / 1048576).toFixed(2), textureMiB: +(bytes / 1048576).toFixed(2), textures: inv.length, gpuTextures: info.memory.textures,
      instances: { stars: 700, beams: 9, studs: 4 }, slow: R.S.state.slow, frames: R.frames || 0, slowFrames, mp: R.mp ? R.mp.stats() : null };
  }
};
