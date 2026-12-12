// Plate Tectonics VR: session, controller rig, render loop, the ?xrsim=1 flat preview and the test hooks.
// One state: every change goes through the shared controller (pv-core.js, the same object the desktop page uses), so
// VR and desktop never diverge and leaving VR keeps everything. Science comes only from pt-model.js via pv-geom.js.
import * as THREE from "../../vendor/three/three.module.min.js";
import { OrbitControls } from "../../vendor/three/OrbitControls.js";
import { XRInput } from "../../night-sky/ns-input.js";
import { MAX_TIME, SCENES, SHARE_SCHEMA, BOUNDARY, MANTLE_INFO, SCALE_LABEL, classify } from "../pt-model.js";
import { featureTag, springStep, QUAKE_TOAST } from "./pv-core.js?v=20261212a";
import { diorama, foci as genFoci, FOCI_CAP, BLOCK } from "./pv-geom.js?v=20261212a";
import { PANEL, BOARD, RES, layoutConsole, layoutBoard, hitTest, sliderValue } from "./pv-panel-layout.js?v=20261212a";
import { paintConsole, paintBoard } from "./pv-panel.js?v=20261212a";
import { createDiorama, ROOM, canvasTexture } from "./pv-scene.js?v=20261212b";
import * as IN from "./pv-input.js?v=20261212a";

const EYE = 1.6;
const MP_HUD_POSE = { pos: [-0.55, 1.85, -0.55], yaw: 0.78, pitch: 0.2 }; // Class Session strip (room frame): upper left, clear of the specimen, board and console
const REBUILD_MS = 100;            // specimen geometry rebuilds at most 10 times a second
const SLOW_MS = 1000 / 60;         // a frame slower than this counts toward the fallback ladder
const SLOW_FRAMES = 60;
const CAMS = {
  default: [[0.45, 1.58, 1.1], [0.4, 1.32, -0.85]],
  class: [[0.45, 1.62, 1.35], [0.4, 1.37, -0.85]], // Class Session stills: a step back and a touch up, room for the classmates and the top readout
  front: [[0, 1.3, 0.55], [0, 1.18, -0.85]],
  under: [[0, 0.9, -0.2], [0, 1.18, -0.85]],
  top: [[0, 2.35, -0.35], [0, 1.38, -0.86]],
  quarter: [[0.95, 1.72, 0.2], [0, 1.2, -0.85]],
  "close-trench": [[-0.1, 1.33, -0.25], [-0.1, 1.25, -0.85]],
  puzzle: [[-1.35, 1.5, 0.3], [-1.45, 0.82, -0.5]],
  console: [[0.5, 1.45, 0.72], [1.0, 1.28, -0.2]],
  board: [[0, 2.05, -0.3], [0, 2.22, -1.8]]
};

// api (from pt-ui.js): core, reduced(), toast(msg), tick(f), buzz(ms), sound, engine, setMode(m), outcome(), earned(), setActive(on)
export function createPlateVR(api) {
  const core = api.core, st = core.st, q = new URLSearchParams(location.search);
  const sim = q.get("xrsim") === "1";
  let renderer = null, scene, camera, room, D = null, consoleMesh, consoleTex, cg, boardMesh, boardTex, bg, input = null, controls = null, toastSprite = null;
  let mode = null, placed = false, ui = { tab: q.get("vrtab") || "guided", hover: null }, items = [], itemsH = 720, boardItems = [];
  let view = { ruler: true, foci: true, lock: false, about: false, sound: !!api.sound?.on, height: 0 };
  let lastKey = "", lastBuild = 0, buildPending = false, fociKey = "", fociCap = FOCI_CAP, fallback = false, slow = 0, consoleDirty = true, boardText = "", lastPaint = 0;
  let lastType = classify(st.vx, st.vy), shakeT = -1, inspectSpring = 0, inspectState = { yaw: 0, tilt: 0 }, lastInspect = 0;
  const seed = Math.max(1, parseInt(q.get("vrseed") || "1", 10) || 1), forceMs = Math.max(0, Math.min(100, parseFloat(q.get("vrforceMs") || "0") || 0));
  const grabs = [null, null, null];        // per hand (0, 1) and the preview mouse (2)
  const pokers = [new IN.PokeTracker(), new IN.PokeTracker()];
  const plateBack = { x: { x: 0, v: 0 }, z: { x: 0, v: 0 } };
  const stats = { fps: 0, frames: 0, t0: performance.now(), rebuilds: 0, last: 0, fallback: false };
  const raycaster = new THREE.Raycaster(), tv = new THREE.Vector3(), tv2 = new THREE.Vector3();
  // Class Session layer (only when pt-ui.js booted a class context): presence, HUD strip, passthrough
  const mpCtx = ["board", "teacher", "mp", "mplocal", "mplite"].some((k) => q.has(k));
  let mp = null, mpLoading = false, xrMode = null;
  const mpLocked = () => !!(api.locked && api.locked());
  const MP_VIEW_ONLY = /^(tab:view|ruler|foci|lock|about|sound|exit|height:)/; // viewing and comfort never change shared inputs

  const canvas = document.createElement("canvas");
  canvas.className = "pv-vrcanvas"; canvas.setAttribute("aria-label", "Plate tectonics diorama preview. Drag to orbit, click the console, hold Shift and drag to grab.");
  canvas.hidden = true;
  const simBar = document.createElement("div"); simBar.className = "pv-vrbar"; simBar.hidden = true;
  const simExit = document.createElement("button"); simExit.type = "button"; simExit.textContent = "Exit preview";
  simBar.append(simExit); document.body.append(canvas, simBar);
  simExit.addEventListener("click", () => exitSim());
  const unsub = core.on(onCoreEvent);

  function setup() {
    if (renderer) return;
    // alpha only in a class context, so Class Passthrough can clear to alpha 0; solo keeps its opaque context byte for byte
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: mpCtx, powerPreference: "high-performance", preserveDrawingBuffer: sim });
    if (mpCtx) renderer.setClearAlpha(1);
    renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.xr.enabled = true;
    renderer.xr.setReferenceSpaceType("local-floor");
    renderer.xr.setFramebufferScaleFactor?.(1.0);
    scene = new THREE.Scene(); scene.background = new THREE.Color(0x101317);
    camera = new THREE.PerspectiveCamera(55, 1, 0.02, 30);
    room = new THREE.Group(); scene.add(room);
    D = createDiorama(THREE); room.add(D.root);
    // lectern console: one CanvasTexture, repainted only when something changed
    const pc = document.createElement("canvas"); pc.width = Math.round(PANEL.W * RES); pc.height = Math.round(PANEL.H * RES); cg = pc.getContext("2d");
    consoleTex = canvasTexture(THREE, pc);
    const cw = ROOM.console.w, ch = cw * PANEL.H / PANEL.W;
    consoleMesh = new THREE.Mesh(new THREE.PlaneGeometry(cw, ch), new THREE.MeshBasicMaterial({ map: consoleTex, transparent: true, alphaTest: 0.02 })); // empty canvas area never hides what is behind it
    consoleMesh.position.set(ROOM.console.x, ROOM.console.y, ROOM.console.z); consoleMesh.renderOrder = 20; consoleMesh.name = "console"; room.add(consoleMesh);
    consoleMesh.lookAt(0.1, EYE, 0.25);
    const bc = document.createElement("canvas"); bc.width = Math.round(BOARD.W * RES); bc.height = Math.round(BOARD.H * RES); bg = bc.getContext("2d");
    boardTex = canvasTexture(THREE, bc);
    const bw = ROOM.board.w; boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(bw, bw * BOARD.H / BOARD.W), new THREE.MeshBasicMaterial({ map: boardTex }));
    boardMesh.position.set(ROOM.board.x, ROOM.board.y, ROOM.board.z); boardMesh.name = "board"; room.add(boardMesh);
    addEventListener("resize", resize);
    api.mpReady = () => ensureMp();
  }
  async function ensureMp() {
    if (!renderer || mp || mpLoading || !api.mp || !api.mp.rt) return;
    mpLoading = true;
    try {
      const { attachLabXr } = await import("../../vr-mp/vr-mp-lab.js");
      const env = () => [D.root.getObjectByName("floor"), D.root.getObjectByName("floorGlow")].filter(Boolean);
      const anchor = () => { room.updateMatrixWorld(true); const p = room.localToWorld(new THREE.Vector3(ROOM.pedestal.x, ROOM.specBase, ROOM.pedestal.z)); return { x: p.x, y: p.y, z: p.z, yaw: room.rotation.y }; };
      mp = await attachLabXr(THREE, { boot: api.mp, renderer, scene, camera, anchor, environment: env, hudPose: MP_HUD_POSE, hudParent: room, isAr: () => xrMode === "immersive-ar", reducedMotion: api.reduced });
      api.mpApply = () => mp && mp.applyPolicy(); api.mpAnchor = anchor; api.mpEnvironment = env;
    } catch (e) { console.warn("Plate Tectonics: Class Session layer unavailable", e); }
    mpLoading = false;
  }

  // The controller rig is built BEFORE renderer.xr.setSession (PopBoard Quest convention), so the first select binds.
  function rig() {
    if (input) return;
    input = new XRInput(THREE, renderer, scene, {
      onHover: () => {},                                   // hover runs in frame() with a fresh ray
      onSelectStart: (i) => { farSelect(input.ctrl[i], i, freshRay(i)); },
      onSelectEnd: (i) => { if (grabs[i] && grabs[i].by === "select") release(i); },
      onScrubHours: () => {},                              // no thumbstick verbs (comfort and parity)
      onTogglePanel: () => { consoleMesh.visible = !consoleMesh.visible; }
    });
    input.ctrl.forEach((s, i) => {
      s.c.addEventListener("squeezestart", () => { s.squeezing = true; });
      s.c.addEventListener("squeezeend", () => { s.squeezing = false; });
      s.pinch = new IN.Hysteresis(IN.PINCH_ON, IN.PINCH_OFF); s.fist = new IN.Hysteresis(IN.FIST_ON, IN.FIST_OFF);
    });
  }
  // Fresh matrices before every ray: the controller and the panel, or the ray lags a frame (and misses small targets).
  function freshRay(i) {
    const s = input && input.ctrl[i]; if (!s) return null;
    s.c.updateMatrixWorld(true); consoleMesh.updateMatrixWorld(true);
    const o = new THREE.Vector3().setFromMatrixPosition(s.c.matrixWorld), d = new THREE.Vector3(0, 0, -1).transformDirection(s.c.matrixWorld);
    return { origin: o, dir: d };
  }
  function hitConsoleRay(r) {
    if (!r || !consoleMesh.visible) return null;
    raycaster.set(r.origin, r.dir); const h = raycaster.intersectObject(consoleMesh, false)[0];
    if (!h || !h.uv) return null;
    const px = h.uv.x * PANEL.W, py = (1 - h.uv.y) * PANEL.H; if (py > itemsH) return null;
    return { distance: h.distance, px, py, point: h.point };
  }
  const interactive = () => [D.handle, D.knob, D.runBtn, ...D.trayItems, ...D.africa.children, D.featG.getObjectByName("featureTag")].filter(Boolean);
  function hitWorld(r) {
    if (!r) return null; raycaster.set(r.origin, r.dir);
    const h = raycaster.intersectObjects(interactive(), true)[0]; return h || null;
  }

  // ---------- console actions (all through the shared core) ----------
  function press(id, px) {
    tickHaptic(0.15, 15);
    if (id === "exit") return leave();
    if (mpLocked() && !MP_VIEW_ONLY.test(id)) { showToast(api.lockReason()); return; } // Class Session: Demo Lock, Observer or Freeze
    if (id.startsWith("tab:")) {
      const t = id.slice(4); ui.tab = t;
      if (t !== "view" && core.mode !== t) { api.setMode(t); }
    } else if (id.startsWith("scene:")) { if (core.mode !== "guided") api.setMode("guided"); core.applyScene(id.slice(6)); }
    else if (id.startsWith("crust:")) { const [, side, k] = id.split(":"); core.setCrust(side, k); }
    else if (id === "hotspot") core.toggleHotspot();
    else if (id === "stop") core.stopPlates();
    else if (id === "play") core.togglePlay();
    else if (id.startsWith("step:")) core.scrub(Math.round((st.t + Number(id.slice(5))) * 10) / 10);
    else if (id === "time") core.scrub(Math.round(sliderValue(items.find((x) => x.id === "time"), px) * MAX_TIME * 10) / 10);
    else if (id.startsWith("guess:")) core.setGuess(id.slice(6));
    else if (id === "pullApart") core.pullApart();
    else if (id === "ruler" || id === "foci" || id === "lock") view[id] = !view[id];
    else if (id === "about") view.about = !view.about;
    else if (id === "sound") { api.sound.on = !api.sound.on; view.sound = api.sound.on; if (api.sound.on) api.tick(660); }
    else if (id.startsWith("height:")) { view.height = Math.max(-0.3, Math.min(0.3, view.height + 0.1 * Number(id.slice(7)))); room.position.y = sim ? 0 : view.height; if (sim) D.root.position.y = view.height; }
    consoleDirty = true; lastPaint = 0;
  }
  function onCoreEvent(e) {
    if (!mode) return;
    consoleDirty = true;
    if (e.type === "quake") { shakeT = performance.now(); tickHaptic(0.5, 40); showToast(QUAKE_TOAST); }
    else if (e.type === "resolved") showToast(e.text);
    else if (e.type === "earn") { showToast("Medal earned"); tickHaptic(0.5, 40); }
    else if (e.type === "fossil") { showToast("Fossils line up: these continents were once joined"); tickHaptic(0.5, 40); }
    else if (e.type === "reset") { fociKey = ""; plateBack.x = { x: 0, v: 0 }; plateBack.z = { x: 0, v: 0 }; }
  }
  function tickHaptic(intensity, ms) {
    if (mode !== "xr" || !input) return;
    for (const s of input.ctrl) { const a = s.source && !s.source.hand && s.source.gamepad && s.source.gamepad.hapticActuators && s.source.gamepad.hapticActuators[0]; if (a && a.pulse) try { a.pulse(intensity, ms); } catch (err) { /* no haptics */ } }
  }
  let toastUntil = 0;
  function showToast(msg) {
    api.toast(msg);
    if (toastSprite) { room.remove(toastSprite); toastSprite.material.map.dispose(); toastSprite.material.dispose(); toastSprite = null; }
    const c = document.createElement("canvas"), g = c.getContext("2d"); g.font = "800 56px system-ui, sans-serif";
    const w = Math.ceil(g.measureText(msg).width) + 64; c.width = w; c.height = 104; g.font = "800 56px system-ui, sans-serif";
    g.fillStyle = "rgba(29,34,40,0.95)"; g.beginPath(); g.roundRect(3, 3, w - 6, 98, 49); g.fill(); g.strokeStyle = "#b9954a"; g.lineWidth = 5; g.stroke();
    g.fillStyle = "#f6efe2"; g.textBaseline = "middle"; g.fillText(msg, 32, 54);
    const tex = canvasTexture(THREE, c);
    toastSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true })); toastSprite.renderOrder = 40;
    toastSprite.scale.set(0.09 * w / 104, 0.09, 1); room.add(toastSprite);
    toastSprite.position.set(ROOM.board.x - ROOM.board.w / 2 - 0.36, ROOM.board.y - 0.12, ROOM.board.z + 0.05);   // beside the board, never over the specimen
    toastUntil = performance.now() + 2400;
  }

  // Hands have no far ray (the ray is hidden): a missed pinch must never press anything unseen. Hands poke the console with the
  // fingertip (PokeTracker) and pinch only for near grabs. Controllers and the preview mouse keep the far ray.
  function farSelect(src, i, r) { if (!IN.farRayOk(src)) return false; select(i, r); return true; }
  function farHover(src, r) { if (!IN.farRayOk(src)) return null; const h = hitConsoleRay(r); return { h, it: h && hitTest(items, h.px, h.py) }; }

  // ---------- select (trigger, pinch, click) ----------
  function select(i, r) {
    if (mp && mp.select(r, raycaster)) return; // the Class Session strip sits in front of the lab
    const h = hitConsoleRay(r);
    if (h) { const it = hitTest(items, h.px, h.py); if (it) { if (it.kind === "handle") startGrab(i, "console", r, h.distance, "select"); else press(it.id, h.px); } return; }
    const w = hitWorld(r); if (!w) return;
    const o = w.object;
    if (mpLocked() && o.name !== "featureTag" && !(core.mode === "fossils" && (D.africa.children.includes(o) || o.parent === D.africa))) { showToast(api.lockReason()); return; }
    if (o === D.runBtn) { core.togglePlay(); tickHaptic(0.15, 15); }
    else if (o.name && o.name.startsWith("tray:")) core.setGuess(o.name.slice(5));
    else if (o.name === "featureTag") showToast(BOUNDARY[core.outcomeType || classify(st.vx, st.vy)].blurb);
    else if (o === D.handle) startGrab(i, "plate", r, w.distance, "select");
    else if (o === D.knob) startGrab(i, "lever", r, w.distance, "select");
    else if (D.africa.children.includes(o) || o.parent === D.africa) startGrab(i, "piece", r, w.distance, "select");
  }

  // ---------- grabs (P1 plate, P2 lever, P8 inspect, P9 fossil, console bar) ----------
  // A grab keeps the hand's start point; the object follows the hand from where it was, so it never jumps.
  function handPoint(i, r, dist) { return r.origin.clone().addScaledVector(r.dir, dist); }
  function startGrab(i, kind, r, dist, by = "grip", pos = null) {
    const p0 = pos || handPoint(i, r, dist);
    const g = { kind, by, dist, p0, last: p0.clone() };
    if (kind === "plate") Object.assign(g, { vx0: st.vx, vy0: st.vy, wasType: classify(st.vx, st.vy) });
    else if (kind === "lever") { g.t0 = st.t; core.playing = false; }
    else if (kind === "piece") { g.x0 = core.piece.x; g.y0 = core.piece.y; }
    else if (kind === "inspect") { g.yaw0 = inspectState.yaw; g.tilt0 = inspectState.tilt; }
    else if (kind === "console") { g.off = consoleMesh.position.clone().sub(room.worldToLocal(p0.clone())); }
    grabs[i] = g; tickHaptic(0.15, 15);
  }
  function moveGrab(i, p) {
    const g = grabs[i]; if (!g) return;
    const pl = room.worldToLocal(p.clone()), p0 = room.worldToLocal(g.p0.clone());
    const dx = pl.x - p0.x, dy = pl.y - p0.y, dz = pl.z - p0.z;
    if (g.kind === "plate") {
      const before = { vx: st.vx, vy: st.vy }, r = IN.handToRate(g.vx0, g.vy0, dx, dz); st.vx = r.vx; st.vy = r.vy;
      const f = IN.plateFollow(dx, dz); g.follow = f;
      if (IN.rateTicks(before.vx, st.vx) + IN.rateTicks(before.vy, st.vy) > 0) tickHaptic(0.15, 15);
      const t = classify(st.vx, st.vy); if (t !== g.wasType) { g.wasType = t; tickHaptic(0.5, 40); consoleDirty = true; }
    } else if (g.kind === "lever") {
      const t = IN.leverToTime(IN.timeToLever(g.t0) + dx / IN.LEVER.len);
      if (IN.detentsCrossed(st.t, t) > 0) tickHaptic(0.5, 40);
      if (t !== st.t) core.scrub(t);
    } else if (g.kind === "piece") {
      core.movePiece(g.x0, g.y0, IN.metersToUnits(dx), IN.metersToUnits(dz));
    } else if (g.kind === "inspect") {
      const other = grabs[1 - i] && grabs[1 - i].kind === "inspect";
      const a = IN.inspectAngles(g.yaw0, g.tilt0, other ? 0 : dx * 3, other ? -dy * 3 : 0);
      inspectState = a; lastInspect = performance.now();
    } else if (g.kind === "console") {
      consoleMesh.position.copy(pl).add(g.off); camera.getWorldPosition(tv); consoleMesh.lookAt(tv);
    }
    g.last.copy(p);
  }
  function release(i) {
    const g = grabs[i]; if (!g) return; grabs[i] = null;
    if (g.kind === "plate") { const f = g.follow || { x: 0, z: 0 }; plateBack.x = { x: f.x, v: 0 }; plateBack.z = { x: f.z, v: 0 }; core.releasePlate(); }
    else if (g.kind === "piece") core.releasePiece();
    else if (g.kind === "inspect") lastInspect = performance.now();
    consoleDirty = true;
  }
  function nearestGrab(p) {
    const cand = [[D.handle, "plate"], [D.knob, "lever"], [D.africa, "piece"]];
    let best = null;
    for (const [obj, kind] of cand) { obj.getWorldPosition(tv2); const d = tv2.distanceTo(p); if (d < IN.GRAB_R && (!best || d < best.d)) best = { kind, d }; }
    if (best) return best.kind;
    // the brass frame of the specimen: within 6 cm of the block's outer box
    const sp = D.specimen.worldToLocal(p.clone()), hx = BLOCK.half + 0.06, hz = BLOCK.d / 2 + 0.06;
    if (Math.abs(sp.x) <= hx && Math.abs(sp.z) <= hz && sp.y <= 0.08 && sp.y >= BLOCK.bottom - 0.06 && (Math.abs(sp.x) > BLOCK.half - 0.03 || Math.abs(sp.z) > BLOCK.d / 2 - 0.03)) return "inspect";
    return null;
  }

  // ---------- per-frame headset input ----------
  function gripPoint(s) {
    if (s.handInput && s.hand && s.hand.joints) {
      const a = s.hand.joints["index-finger-tip"], b = s.hand.joints["thumb-tip"]; if (a && b && a.visible && b.visible) return a.getWorldPosition(new THREE.Vector3()).add(b.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
      return null;
    }
    s.grip.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(s.grip.matrixWorld);
  }
  function xrInputFrame() {
    let hoverId = null;
    input.ctrl.forEach((s, i) => {
      if (!s.source) { if (grabs[i]) release(i); return; }
      const r = freshRay(i);
      // hands: pinch and fist with hysteresis, and poking the console with the index fingertip
      let pinch = false, fist = false;
      if (s.handInput && s.hand && s.hand.joints) {
        const J = s.hand.joints, P = (n) => J[n] && J[n].visible ? J[n].getWorldPosition(new THREE.Vector3()) : null;
        const it = P("index-finger-tip"), th = P("thumb-tip"), wr = P("wrist");
        if (it && th) pinch = s.pinch.update(it.distanceTo(th)).on;
        const tips = ["index-finger-tip", "middle-finger-tip", "ring-finger-tip", "pinky-finger-tip"].map(P).filter(Boolean);
        if (wr && tips.length === 4) fist = s.fist.update(tips.reduce((a, t) => a + t.distanceTo(wr), 0) / 4).on;
        if (it) {
          const local = consoleMesh.worldToLocal(it.clone());
          if (pokers[i].update(local.z) && consoleMesh.visible) {
            const cw = ROOM.console.w, ch = cw * PANEL.H / PANEL.W, px = (local.x / cw + 0.5) * PANEL.W, py = (0.5 - local.y / ch) * PANEL.H;
            const hit = hitTest(items, px, py); if (hit && hit.kind !== "handle") press(hit.id, px);
          }
        }
      }
      const gp = gripPoint(s);
      const want = IN.wantsGrab({ squeeze: s.squeezing, pinch, fist });
      if (want && !grabs[i] && gp) {
        const kind = nearestGrab(gp);
        if (kind) startGrab(i, kind, r, 0, "grip", gp);
        else if (s.squeezing && r) { const w = hitWorld(r); if (w) { const o = w.object; const k = o === D.handle ? "plate" : o === D.knob ? "lever" : (o.parent === D.africa || D.africa.children.includes(o)) ? "piece" : null; if (k) startGrab(i, k, r, w.distance, "ray"); } }
      }
      if (grabs[i] && grabs[i].by !== "select" && !want) release(i);
      else if (grabs[i]) moveGrab(i, grabs[i].by === "grip" && gp ? gp : handPoint(i, r, grabs[i].dist));
      const fh = farHover(s, r);
      if (fh) { input.setRayLength(i, fh.h ? fh.h.distance : 3); if (fh.it) hoverId = hoverId || fh.it.id; }
    });
    setHover(hoverId);
  }
  function setHover(id) { if (ui.hover !== id) { ui.hover = id; consoleDirty = true; lastPaint = 0; } }

  // ---------- frame ----------
  function descKey(o) {
    return [st.left, st.right, st.hotspot ? 1 : 0, o.type, o.feature, Math.round(o.openKm / 2), Math.round(o.shortenKm / 4), Math.round(o.mountainKm * 20), Math.round(o.islandKm * 40), o.volcano ? 1 : 0, o.subducting, Math.round(o.slipKm / 2)].join("|");
  }
  function update(now, dt) {
    const held = grabs.some((g) => g && g.kind === "lever");
    if (!held) core.tick(dt);
    const o = api.outcome();
    core.outcomeType = o.type;
    const key = descKey(o);
    if (key !== lastKey && now - lastBuild >= REBUILD_MS) {
      D.build(diorama(st, { outcome: o }), st, { tag: featureTag(o) }); lastKey = key; lastBuild = now; stats.rebuilds++;
    }
    const fk = key + "|" + fociCap + "|" + view.foci;
    if (fk !== fociKey) { D.setFoci(view.foci ? genFoci(o, seed, fociCap) : [], fociCap); fociKey = fk; }
    D.rulerG.visible = view.ruler;
    core.checkState(o);
    // the right plate follows the hand while held, springs back after
    const pg = grabs.find((g) => g && g.kind === "plate");
    if (pg && pg.follow) { D.rightG.position.set(pg.follow.x, 0, pg.follow.z); }
    else {
      for (const k of ["x", "z"]) { plateBack[k] = springStep(plateBack[k], 0, dt); if (api.reduced() || Math.abs(plateBack[k].x) < 0.0005) plateBack[k] = { x: 0, v: 0 }; }
      D.rightG.position.set(plateBack.x.x, 0, plateBack.z.x);
    }
    // fossil piece: spring home when it fits
    core.springPiece(dt);
    D.africa.position.set(IN.unitsToMeters(core.piece.x), 0, IN.unitsToMeters(core.piece.y));
    // time lever knob and medals mirror the state
    D.knob.position.x = (IN.timeToLever(st.t) - 0.5) * IN.LEVER.len;
    D.setMedals(api.earned());
    D.trayItems.forEach((m) => { m.position.y = m.userData.y0 + (m.name === "tray:" + core.guess ? 0.012 : 0); });
    // specimen view: inspect rotation springs back upright after 5 s unless locked; quake shake moves the specimen only
    const holding = grabs.some((g) => g && g.kind === "inspect");
    if (!holding && !view.lock && now - lastInspect > IN.SPRING_BACK_MS) { inspectState.yaw *= Math.pow(0.02, dt); inspectState.tilt *= Math.pow(0.02, dt); }
    D.inspect.rotation.set(inspectState.tilt, inspectState.yaw, 0);
    const sh = shakeT > 0 && !api.reduced() ? Math.max(0, 1 - (now - shakeT) / 400) : 0;
    D.specimen.position.x = ROOM.pedestal.x + (sh ? Math.sin(now * 0.09) * 0.002 * sh : 0);
    D.tickRibbons(dt, api.reduced());
    { camera.getWorldPosition(tv); D.specimen.getWorldPosition(tv2); D.setViewAngle(Math.atan2(tv.x - tv2.x, tv.z - tv2.z) * 180 / Math.PI, Math.atan2(tv.y - tv2.y, Math.hypot(tv.x - tv2.x, tv.z - tv2.z)) * 180 / Math.PI); }
    if (toastSprite && now > toastUntil) { room.remove(toastSprite); toastSprite.material.map.dispose(); toastSprite.material.dispose(); toastSprite = null; }
    // console and board repaint only when they changed
    const bt = JSON.stringify([o.type, o.feature, Math.round(st.vx * 2), Math.round(st.vy * 2), st.t.toFixed(1), Math.round(o.openKm), o.mountainKm.toFixed(1), core.fault.quakes, Math.round(core.fault.stress * 20), st.left, st.right]);
    if (bt !== boardText) { boardText = bt; boardItems = layoutBoard({ o, st, fault: core.fault }); stats.board = paintBoard(bg, boardItems); boardTex.needsUpdate = true; consoleDirty = true; }
    if (consoleDirty && now - lastPaint >= PANEL.REPAINT_MS) {
      const L = layoutConsole({ tab: ui.tab, mode: core.mode, sceneId: core.sceneId, st, playing: core.playing, guess: core.guess, piece: core.piece, view, aboutText: MANTLE_INFO + " " + SCALE_LABEL });
      items = L.items; itemsH = L.h; stats.console = paintConsole(cg, items, ui.hover, itemsH); consoleTex.needsUpdate = true; consoleDirty = false; lastPaint = now;
    }
  }
  function frameLoop(t, xrFrame) {
    const now = performance.now(), dt = Math.min(0.1, (now - (stats.last || now)) / 1000); stats.last = now;
    if (forceMs) { const end = performance.now() + forceMs; while (performance.now() < end) { /* forced slow frame for the fallback test */ } }
    if (mode === "xr") { if (!placed && xrFrame) placeAtHead(xrFrame); xrInputFrame(); input.update(dt); }
    else if (controls) controls.update();
    update(now, dt);
    if (mp) mp.frame(dt, mode === "xr" ? renderer.xr.getCamera() : camera);
    renderer.render(scene, camera);
    const ft = performance.now() - now + (dt * 1000 > SLOW_MS * 1.5 ? dt * 1000 : 0);
    if (!fallback && (ft > SLOW_MS || forceMs)) { if (++slow >= SLOW_FRAMES) setFallback(true); } else if (!fallback) slow = Math.max(0, slow - 1);
    stats.frames++; if (now - stats.t0 >= 1000) { stats.fps = Math.round(stats.frames * 1000 / (now - stats.t0)); stats.frames = 0; stats.t0 = now; }
  }
  function setFallback(on) { fallback = on; stats.fallback = on; fociCap = on ? 200 : FOCI_CAP; D.setLevel({ fallback: on }); fociKey = ""; }
  // first presenting frame: put the room in front of the viewer, facing where they look
  function placeAtHead(xrFrame) {
    const pose = xrFrame.getViewerPose(renderer.xr.getReferenceSpace()); if (!pose) return;
    const p = pose.transform.position, o = pose.transform.orientation;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(o.x, o.y, o.z, o.w));
    room.position.set(p.x, view.height, p.z); room.rotation.set(0, Math.atan2(-fwd.x, -fwd.z), 0); placed = true;
  }
  function resize() {
    if (!renderer || mode === "xr") return;
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / Math.max(1, innerHeight); camera.updateProjectionMatrix();
  }
  function begin(m) {
    mode = m; lastKey = ""; fociKey = ""; boardText = ""; consoleDirty = true; lastPaint = 0; stats.last = 0;
    api.setActive(true);
    renderer.setAnimationLoop(frameLoop);
  }
  function leave() { if (mode === "xr") { const s = renderer.xr.getSession(); if (s) s.end(); } else if (mode === "sim") exitSim(); }
  // session end (or preview exit): release grabs, restore the desktop page and write the share state to the URL hash
  function ended() {
    renderer.setAnimationLoop(null);
    for (let i = 0; i < grabs.length; i++) if (grabs[i]) release(i);
    pokers.forEach((p) => p.reset());
    mode = null; placed = false; room.position.set(0, 0, 0); room.rotation.set(0, 0, 0);
    if (toastSprite) { room.remove(toastSprite); toastSprite.material.map.dispose(); toastSprite.material.dispose(); toastSprite = null; }
    try { history.replaceState(null, "", location.pathname + location.search + core.shareHash()); } catch (err) { /* sandboxed */ }
    api.setActive(false);
  }

  // ---------- immersive VR (Quest) ----------
  async function enterVR(session, sessionMode = "immersive-vr") {
    if (mode === "sim") exitSim();
    try {
      setup(); rig(); xrMode = sessionMode; await ensureMp();                                      // rig BEFORE setSession
      renderer.xr.setFoveation(1);
      session.addEventListener("end", ended, { once: true });
      await renderer.xr.setSession(session);
      begin("xr");
    } catch (err) {
      // a failed start leaves nothing running: no loop, no end listener, the page is the desktop again, the session is closed
      session.removeEventListener("end", ended);
      try { renderer && renderer.setAnimationLoop(null); } catch (e) { /* nothing to stop */ }
      mode = null; api.setActive(false);
      try { await session.end(); } catch (e) { /* already ended */ }
      throw err;
    }
  }

  // ---------- ?xrsim=1: the same scene, flat, with a mouse rig ----------
  function applyParams() {
    const num = (k, a, b) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : null; };
    const crust = (k) => (q.get(k) === "oceanic" || q.get(k) === "continental" ? q.get(k) : null);
    const m = q.get("mode"), sc = q.get("scene");
    if (sc && SCENES.some((s) => s.id === sc)) { api.setMode("guided"); core.applyScene(sc); }
    else if (m === "guided" || m === "sandbox" || m === "fossils") api.setMode(m);
    const any = ["left", "right", "vx", "vy", "t", "hotspot"].some((k) => q.has(k));
    if (any) {
      if (!sc && core.mode === "guided") api.setMode("sandbox");
      if (crust("left")) st.left = crust("left"); if (crust("right")) st.right = crust("right");
      if (q.has("hotspot") || !sc) st.hotspot = q.get("hotspot") === "1";
      const vx = num("vx", -10, 10), vy = num("vy", -10, 10), t = num("t", 0, MAX_TIME);
      if (vx != null) st.vx = vx; if (vy != null) st.vy = vy;
      core.resetRun(); core.muted = true;
      try { if (t != null) { const n = Math.round(t * 10); for (let i = 0; i < n; i++) core.advance(0.1); core.advance(t - st.t); } } finally { core.muted = false; } // stepped like a run, so quakes add up
    }
    if (!q.get("vrtab")) ui.tab = core.mode === "fossils" ? "fossils" : core.mode;
    if (q.get("vrpanel") === "0") { consoleMesh.visible = false; boardMesh.visible = false; }
  }
  function setCam(name) {
    const c = CAMS[name] || CAMS.default; camera.position.set(...c[0]); controls.target.set(...c[1]); controls.update();
  }
  let simReady = false;
  function startSim() {
    setup();
    if (mode) return;
    api.setActive(true);                                   // pause the desktop loop before presets change the state
    canvas.hidden = false; simBar.hidden = false; document.documentElement.classList.add("pv-vr-sim");
    if (!controls) {
      controls = new OrbitControls(camera, canvas); controls.enablePan = false; controls.minDistance = 0.2; controls.maxDistance = 4; controls.enableDamping = false;
      canvas.addEventListener("pointerdown", onDown, { capture: true });
      canvas.addEventListener("pointermove", onMove);
      addEventListener("pointerup", onUp);
      canvas.addEventListener("wheel", (e) => { if (grabs[2]) { e.preventDefault(); e.stopImmediatePropagation(); grabs[2].dist = Math.max(0.1, grabs[2].dist - e.deltaY * 0.001); } }, { capture: true, passive: false });
    }
    if (!simReady) { applyParams(); simReady = true; }
    ensureMp();
    setCam(q.get("vrcam"));
    resize(); begin("sim");
    const frames = parseInt(q.get("vrframe") || "0", 10);
    if (frames > 0) { for (let i = 0; i < frames; i++) { update(performance.now() + i * 14, 1 / 72); } renderer.render(scene, camera); }
  }
  function exitSim() {
    if (mode !== "sim") return;
    canvas.hidden = true; simBar.hidden = true; document.documentElement.classList.remove("pv-vr-sim");
    ended();
  }
  const mouseRay = (e) => {
    const r = canvas.getBoundingClientRect(), ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera); return { origin: raycaster.ray.origin.clone(), dir: raycaster.ray.direction.clone() };
  };
  function onDown(e) {
    if (mode !== "sim") return;
    const r = mouseRay(e);
    if (e.shiftKey) {
      const w = hitWorld(r), h = hitConsoleRay(r);
      if (h && hitTest(items, h.px, h.py)?.kind === "handle") { startGrab(2, "console", r, h.distance, "mouse"); }
      else if (w) { const o = w.object; const k = o === D.handle ? "plate" : o === D.knob ? "lever" : (o.parent === D.africa || D.africa.children.includes(o)) ? "piece" : null; if (k) startGrab(2, k, r, w.distance, "mouse"); else startGrab(2, "inspect", r, w.distance, "mouse"); }
      if (grabs[2]) { e.stopImmediatePropagation(); canvas.setPointerCapture?.(e.pointerId); }
      return;
    }
    if (mp && mp.select(r, raycaster)) { e.stopImmediatePropagation(); return; }
    const h = hitConsoleRay(r), w = !h && hitWorld(r);
    if (h || w) { e.stopImmediatePropagation(); select(2, r); if (grabs[2]) canvas.setPointerCapture?.(e.pointerId); }
  }
  function onMove(e) {
    if (mode !== "sim") return;
    const r = mouseRay(e);
    if (grabs[2]) { moveGrab(2, handPoint(2, r, grabs[2].dist)); return; }
    if (mp && mp.hoverAt(r, raycaster)) return;
    const h = hitConsoleRay(r); const it = h && hitTest(items, h.px, h.py); setHover(it ? it.id : null);
  }
  function onUp() { if (grabs[2]) release(2); }

  /** What the scene really holds on the GPU: every texture (w x h x 4 bytes RGBA8, plus the 4/3 mip tail on any texture that keeps mipmaps)
   *  and every vertex, index and instance buffer, each counted once. */
  function gpuBytes() {
    const texs = new Set(), geos = new Set(), bufs = new Set(); let tex = 0, geo = 0;
    scene.traverse((o) => {
      for (const m of [].concat(o.material || [])) for (const k of Object.keys(m)) { const v = m[k]; if (v && v.isTexture) texs.add(v); }
      if (o.geometry) geos.add(o.geometry);
      for (const a of [o.instanceMatrix, o.instanceColor]) if (a) bufs.add(a);
    });
    gpuBytes.list = [...texs].map((t) => [t.image && t.image.width, t.image && t.image.height]);
    for (const t of texs) { const im = t.image; if (!im || !im.width) continue; const mip = t.generateMipmaps && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter; tex += im.width * im.height * 4 * (mip ? 4 / 3 : 1); }
    for (const g of geos) { if (g.index) bufs.add(g.index); for (const k of Object.keys(g.attributes)) bufs.add(g.attributes[k]); }
    for (const b of bufs) geo += b.array.byteLength;
    return { tex, geo, total: tex + geo, texCount: texs.size };
  }

  // ---------- test hooks ----------
  const hooks = {
    st, core, farSelect, farHover,
    outcome: () => api.outcome(),
    foci: () => genFoci(api.outcome(), seed, fociCap),
    desc: () => D && D.desc,
    sceneStats: () => {
      if (!renderer) return null;
      const gpu = gpuBytes();
      const info = renderer.info; let tris = 0, calls = 0;
      return { calls: info.render.calls, realVramMiB: gpu.total / 1048576, texMiB: gpu.tex / 1048576, geoMiB: gpu.geo / 1048576, texCount: gpu.texCount, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, fps: stats.fps, rebuilds: stats.rebuilds, fallback: stats.fallback, fociCap, foci: D.fociMesh.count, owned: D.ownedCount(), mode, console: stats.console, board: stats.board, tab: ui.tab, hover: ui.hover, consoleVisible: consoleMesh.visible, mp: mp ? mp.stats() : null };
    },
    /** A ray at a console item, from 0.5 m in front of it (room coordinates), for the hand and controller tests. */
    consoleRay(id) {
      const it = items.find((q) => q.id === id); if (!it) return null; consoleMesh.updateMatrixWorld(true);
      const cw = ROOM.console.w, ch = cw * PANEL.H / PANEL.W, c = consoleMesh.localToWorld(new THREE.Vector3(((it.rect.x + it.rect.w / 2) / PANEL.W - 0.5) * cw, (0.5 - (it.rect.y + it.rect.h / 2) / PANEL.H) * ch, 0));
      const n = new THREE.Vector3(0, 0, 1).transformDirection(consoleMesh.matrixWorld), o = c.clone().addScaledVector(n, 0.5);
      return { origin: room.worldToLocal(o.clone()).toArray(), dir: room.worldToLocal(c.clone()).sub(room.worldToLocal(o.clone())).normalize().toArray() };
    },
    farSelectRoom(handInput, origin, dir) { const r = { origin: room.localToWorld(new THREE.Vector3(...origin)), dir: new THREE.Vector3(...dir).transformDirection(room.matrixWorld).normalize() }; const ran = farSelect({ handInput }, 0, r); if (grabs[0]) release(0); return ran; },
    farHoverRoom(handInput, origin, dir) { const r = { origin: room.localToWorld(new THREE.Vector3(...origin)), dir: new THREE.Vector3(...dir).transformDirection(room.matrixWorld).normalize() }; const f = farHover({ handInput }, r); return f && f.it ? f.it.id : null; },
    /** Fire a select along a ray given in room coordinates (arrays). */
    vrSim(origin, dir, opts = {}) { const r = { origin: room.localToWorld(new THREE.Vector3(...origin)), dir: new THREE.Vector3(...dir).transformDirection(room.matrixWorld).normalize() }; if (opts.hover) { const h = hitConsoleRay(r); setHover(h && hitTest(items, h.px, h.py)?.id || null); return ui.hover; } select(2, r); const g = !!grabs[2]; if (!opts.hold) release(2); return g; },
    /** Grab samples: [{ i, pos: [x, y, z] (room), grab: bool }] run through the same grab code as the headset. */
    injectHands(samples) { for (const s of samples) { const i = s.i ?? 0, p = room.localToWorld(new THREE.Vector3(...s.pos)); if (s.grab && !grabs[i]) { const k = s.kind || nearestGrab(p); if (k) startGrab(i, k, null, 0, "grip", p); } else if (s.grab && grabs[i]) moveGrab(i, p); else if (!s.grab && grabs[i]) release(i); } return grabs.map((g) => g && g.kind); },
    hitConsole(px, py) { const it = hitTest(items, px, py); if (it && it.kind !== "handle") press(it.id, px); return it ? it.id : null; },
    items: () => items.map((it) => ({ id: it.id, kind: it.kind, rect: it.rect, label: it.label || it.text })),
    worldOf(name) { const o = name === "handle" ? D.handle : name === "knob" ? D.knob : name === "africa" ? D.africa : null; if (!o) return null; o.getWorldPosition(tv); return room.worldToLocal(tv.clone()).toArray(); },
    texList: () => { gpuBytes(); return gpuBytes.list; },
    renderNow() { if (renderer) { update(performance.now(), 1 / 72); renderer.render(scene, camera); } },
    setCam: (n) => setCam(n), setFallback, enterSim: () => startSim(), get mode() { return mode; },
    exit: () => leave(), dispose
  };
  window.__ptVR = hooks;
  function dispose() { if (mode) leave(); unsub(); if (D) D.dispose(); consoleTex?.dispose(); boardTex?.dispose(); consoleMesh?.geometry.dispose(); boardMesh?.geometry.dispose(); renderer?.dispose(); }
  return { startSim, enterVR, exitSim, hooks };
}
