// E&M Fields VR: session, controller rig, render loop, the ?xrsim=1 flat preview and the test hooks.
// One state: every change goes through the shared controller (ev-core.js, the same object the desktop page uses), so
// VR and desktop never diverge and leaving VR keeps everything. Physics: emfields-physics.js and emfields-3d.js only.
import * as THREE from "../../vendor/three/three.module.min.js";
import { OrbitControls } from "../../vendor/three/OrbitControls.js";
import { XRInput } from "../../night-sky/ns-input.js";
import { PARTICLES, MODES } from "../emfields-physics.js";
import { rhrFrame, wrongHandFrame, wirePose } from "./ev-hand.js";
import { PANEL, BOARD, layoutConsole, layoutBoard, hitTest, sliderStepAt } from "./ev-panel-layout.js";
import { paintConsole, paintBoard, measureWith } from "./ev-panel.js";
import { createBenchScene } from "./ev-scene.js";
import { CAMS, BENCH, PLANE_Y, fromScene, toScene, clampToView, inBin, clampZ, rectOf, scaleFor } from "./ev-geom.js";
import * as IN from "./ev-input.js";

const MP_HUD_POSE = { pos: [-0.6, 1.84, -0.75], yaw: 0.67, pitch: 0.2 }; // Class Session strip (room frame): upper left, clear of the bench, board and console
const EYE = 1.6, SLOW_MS = 1000 / 60, SLOW_FRAMES = 60, BOARD_MS = 150;
// The console hangs from a fixed top edge, so its lowest possible edge stays above 0.95 m (clear of the bench corner)
const CON = { x: 1.02, top: 1.92, z: -0.34, w: 0.86 }, BRD = { x: 0, y: 1.38, z: -1.32, w: 0.95 };
CON.y = CON.top - CON.w * PANEL.HMAX / PANEL.W / 2;
// Canvas textures are stored at 5/8 resolution (drawn in logical pixels through a scaled context): keeps GPU texture memory under 12 MiB.
const TEX_SCALE = 0.625;
const CAMS_ALL = { ...CAMS, default: CAMS.bench };

// api (from emfields-ui.js): core, reduced(), setActive(on), toast(msg)
export function createFieldsVR(api) {
  const core = api.core, st = core.st, q = new URLSearchParams(location.search), sim = q.get("xrsim") === "1";
  let renderer = null, scene, camera, room, B = null, consoleMesh, consoleTex, cg, boardMesh, boardTex, bgx, input = null, controls = null;
  let mode = null, placed = false, items = [], itemsH = 720, boardItems = [], boardInfo = { pages: 1, page: 0 };
  const ui = { tab: st.mode, page: "parts", hover: null, boardHover: null, board: "read", boardPage: 0 };
  const view = { rules: "flat", rhr: false, wrong: false, height: 0, card: true, terrain: false, cardZ: 0 };
  let fallback = false, slow = 0, consoleDirty = true, lastPaint = 0, boardKey = "", lastBoard = 0, phase = 0;
  const forceMs = Math.max(0, Math.min(100, parseFloat(q.get("vrforceMs") || "0") || 0));
  const grabs = [null, null, null];
  const pokers = [new IN.PokeTracker(), new IN.PokeTracker()];
  const stats = { fps: 0, frames: 0, t0: performance.now(), last: 0, fallback: false, console: null, board: null };
  const raycaster = new THREE.Raycaster(), tv = new THREE.Vector3();
  // Class Session layer (only when emfields-ui.js booted a class context): presence, HUD strip, passthrough
  const mpCtx = ["board", "teacher", "mp", "mplocal", "mplite"].some((k) => q.has(k));
  let mp = null, mpLoading = false, xrMode = null;
  const mpLocked = () => !!(api.locked && api.locked());
  const MP_VIEW_ONLY = /^(tab:view|exit|card|terrain|page:|tilt:|rules:|rhr|wrong|height:|sound|about)/; // viewing and comfort never change shared inputs

  const canvas = document.createElement("canvas");
  canvas.className = "ev-vrcanvas"; canvas.setAttribute("aria-label", "E and M vector bench preview. Drag to orbit, click the console, hold Shift and drag to grab.");
  canvas.hidden = true;
  const simBar = document.createElement("div"); simBar.className = "ev-vrbar"; simBar.hidden = true;
  const simExit = document.createElement("button"); simExit.type = "button"; simExit.textContent = "Exit VR Preview";
  simBar.append(simExit); document.body.append(canvas, simBar);
  simExit.addEventListener("click", () => exitSim());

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
    scene = new THREE.Scene(); scene.background = new THREE.Color(0x050608);
    camera = new THREE.PerspectiveCamera(62, 1, 0.02, 30);
    room = new THREE.Group(); scene.add(room);
    B = createBenchScene(THREE); room.add(B.root);
    const pc = document.createElement("canvas"); pc.width = Math.round(PANEL.W * TEX_SCALE); pc.height = Math.round(PANEL.HMAX * TEX_SCALE); cg = pc.getContext("2d"); cg.scale(TEX_SCALE, TEX_SCALE);
    consoleTex = new THREE.CanvasTexture(pc); consoleTex.colorSpace = THREE.SRGBColorSpace; consoleTex.generateMipmaps = false; consoleTex.minFilter = THREE.LinearFilter; consoleTex.magFilter = THREE.LinearFilter;  consoleTex.anisotropy = 4;
    consoleMesh = new THREE.Mesh(new THREE.PlaneGeometry(CON.w, CON.w * PANEL.HMAX / PANEL.W), new THREE.MeshBasicMaterial({ map: consoleTex, transparent: true, alphaTest: 0.02 }));
    consoleMesh.position.set(CON.x, CON.y, CON.z); consoleMesh.renderOrder = 20; consoleMesh.name = "console"; room.add(consoleMesh);
    consoleMesh.lookAt(0.1, EYE, 0.2);
    const bc = document.createElement("canvas"); bc.width = Math.round(BOARD.W * TEX_SCALE); bc.height = Math.round(BOARD.H * TEX_SCALE); bgx = bc.getContext("2d"); bgx.scale(TEX_SCALE, TEX_SCALE);
    boardTex = new THREE.CanvasTexture(bc); boardTex.colorSpace = THREE.SRGBColorSpace; boardTex.generateMipmaps = false; boardTex.minFilter = THREE.LinearFilter; boardTex.magFilter = THREE.LinearFilter;  boardTex.anisotropy = 4;
    boardMesh = new THREE.Mesh(new THREE.PlaneGeometry(BRD.w, BRD.w * BOARD.H / BOARD.W), new THREE.MeshBasicMaterial({ map: boardTex }));
    boardMesh.position.set(BRD.x, BRD.y, BRD.z); boardMesh.name = "board"; room.add(boardMesh);
    addEventListener("resize", resize);
    api.mpReady = () => ensureMp();
  }
  async function ensureMp() {
    if (!renderer || mp || mpLoading || !api.mp || !api.mp.rt) return;
    mpLoading = true;
    try {
      const { attachLabXr } = await import("../../vr-mp/vr-mp-lab.js");
      const env = () => [B.root.getObjectByName("floor")].filter(Boolean);
      const anchor = () => { room.updateMatrixWorld(true); const p = room.localToWorld(new THREE.Vector3(BENCH.cx, PLANE_Y, BENCH.cz)); return { x: p.x, y: p.y, z: p.z, yaw: room.rotation.y }; };
      mp = await attachLabXr(THREE, { boot: api.mp, renderer, scene, camera, anchor, environment: env, hudPose: MP_HUD_POSE, hudParent: room, isAr: () => xrMode === "immersive-ar", reducedMotion: api.reduced });
      api.mpApply = () => mp && mp.applyPolicy(); api.mpAnchor = anchor; api.mpEnvironment = env;
    } catch (e) { console.warn("E&M Fields: Class Session layer unavailable", e); }
    mpLoading = false;
  }

  // The controller rig is built BEFORE renderer.xr.setSession (PopBoard Quest convention), so the first select binds.
  function rig() {
    if (input) return;
    input = new XRInput(THREE, renderer, scene, {
      onHover: () => {},                                   // hover runs in frame() with a fresh ray
      onSelectStart: (i) => { if (IN.farRayOk(input.ctrl[i].source)) select(i, freshRay(i)); },   // a hand pinch never fires an unseen far select
      onSelectEnd: (i) => { if (grabs[i] && grabs[i].by === "select") release(i); },
      onScrubHours: () => {},                              // no thumbstick verbs (comfort and parity)
      onTogglePanel: () => { consoleMesh.visible = !consoleMesh.visible; }
    });
    input.ctrl.forEach((s) => {
      s.c.addEventListener("squeezestart", () => { s.squeezing = true; });
      s.c.addEventListener("squeezeend", () => { s.squeezing = false; });
      s.pinch = new IN.Hysteresis(IN.PINCH_ON, IN.PINCH_OFF); s.fist = new IN.Hysteresis(IN.FIST_ON, IN.FIST_OFF);
    });
  }
  // Fresh matrices before every ray: the controller and the panels, or the ray lags a frame and misses small targets.
  function freshRay(i) {
    const s = input && input.ctrl[i]; if (!s) return null;
    s.c.updateMatrixWorld(true); consoleMesh.updateMatrixWorld(true); boardMesh.updateMatrixWorld(true); B.root.updateMatrixWorld(true);
    const o = new THREE.Vector3().setFromMatrixPosition(s.c.matrixWorld), d = new THREE.Vector3(0, 0, -1).transformDirection(s.c.matrixWorld);
    return { origin: o, dir: d };
  }
  function hitPanel(mesh, r, W, H, limit) {
    if (!r || !mesh.visible) return null;
    raycaster.set(r.origin, r.dir); const h = raycaster.intersectObject(mesh, false)[0];
    if (!h || !h.uv) return null;
    const px = h.uv.x * W, py = (1 - h.uv.y) * H; if (limit && py > limit) return null;
    return { distance: h.distance, px, py, point: h.point };
  }
  const hitConsoleRay = (r) => hitPanel(consoleMesh, r, PANEL.W, PANEL.HMAX, itemsH);
  const hitBoardRay = (r) => hitPanel(boardMesh, r, BOARD.W, BOARD.H);

  // ---------- console and board actions (all through the shared core) ----------
  function press(id, px) {
    tickHaptic(0.15, 15);
    const [a, b, c] = id.split(":");
    if (id === "exit") return leave();
    if (mpLocked() && !MP_VIEW_ONLY.test(id)) { api.toast(api.lockReason()); return; } // Class Session: Demo Lock, Observer or Freeze
    if (a === "tab") { ui.tab = b; if (b !== "view" && st.mode !== b) { core.setMode(b); ui.boardPage = 0; } }
    else if (a === "preset") core.applyPreset(b);
    else if (a === "wpreset") core.applyWirePreset(b);
    else if (a === "add") core.addCharge(b);
    else if (id === "flip") core.flipCharge();
    else if (id === "remove") core.removeCharge();
    else if (a === "addwire") core.addWire(b);
    else if (id === "flipwire") core.flipWire();
    else if (id === "removewire") core.removeWire();
    else if (a === "toggle") core.toggle(b);
    else if (id === "card") view.card = !view.card;
    else if (id === "terrain") view.terrain = !view.terrain;
    else if (a === "part") core.setParticle(b, c);
    else if (a === "bdir") core.setCycDir(b);
    else if (id === "run") core.run();
    else if (id === "reset") core.reset();
    else if (id === "match") core.matchSel();
    else if (id === "clear") core.clearAll();
    else if (a === "page") ui.page = b;
    else if (a === "tool") core.setTool(b);
    else if (a === "edir") core.setEdir(b);
    else if (a === "boxbdir") core.setBoxBdir(b);
    else if (a === "vdir") core.setVdir(b);
    else if (a === "tilt") core.setTilt(Number(b));
    else if (a === "rules") { view.rules = b === "3d" ? "3d" : "flat"; core.setRules(view.rules); }
    else if (id === "rhr") view.rhr = !view.rhr;
    else if (id === "wrong") { view.wrong = !view.wrong; if (view.wrong) view.rhr = true; }
    else if (a === "height") { view.height = Math.max(-0.3, Math.min(0.3, view.height + 0.1 * Number(b))); B.root.position.y = view.height; }
    else if (a === "step") { const k = b; core.setSliderStep(k, core.sliderStep(k) + Number(c)); }
    else if (a === "slider") { const it = items.find((x) => x.id === id); if (it) core.setSliderStep(b, sliderStepAt(it, px)); }
    else if (id === "board:read") { ui.board = "read"; ui.boardPage = 0; }
    else if (id === "board:note") { ui.board = "note"; ui.boardPage = 0; }
    else if (id === "board:more") ui.boardPage = (ui.boardPage + 1) % Math.max(1, boardInfo.pages);
    consoleDirty = true; lastPaint = 0; boardKey = "";
  }
  function tickHaptic(intensity, ms) {
    if (mode !== "xr" || !input) return;
    for (const s of input.ctrl) { const h = s.source && !s.source.hand && s.source.gamepad && s.source.gamepad.hapticActuators && s.source.gamepad.hapticActuators[0]; if (h && h.pulse) try { h.pulse(intensity, ms); } catch (err) { /* no haptics */ } }
  }

  // ---------- grabbing parts on the bench ----------
  const benchLocal = (p) => B.root.worldToLocal(p.clone());
  function partRef(hit) {
    if (!hit) return null;
    const list = st.mode === "sandbox" ? st.box.charges : st.charges, wl = st.mode === "sandbox" ? st.box.wires : st.wires;
    if (hit.kind === "charge") return { kind: "charge", o: list[hit.index] };
    if (hit.kind === "wire") return { kind: "wire", o: wl[hit.index] };
    if (hit.kind === "test") return { kind: "test", o: st.test };
    if (hit.kind === "probe") return { kind: "probe", o: st.probe };
    if (hit.kind === "launch") return { kind: "launch", o: st.box.launch };
    if (hit.kind === "knob") return { kind: "knob", index: hit.index };
    if (hit.kind === "card") return { kind: "card" };
    return null;
  }
  function simOf(pWorld) { const l = benchLocal(pWorld); return fromScene(st.mode, l.x, l.y, l.z); }
  function rollOf(i) {
    const s = input && input.ctrl[i]; if (!s) return 0;
    s.grip.updateMatrixWorld(true); const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromRotationMatrix(s.grip.matrixWorld), "YXZ"); return e.z;
  }
  function startGrab(i, ref, r, dist, by, pWorld = null) {
    if (!ref || !ref.kind) return;
    const p0 = pWorld || r.origin.clone().addScaledVector(r.dir, dist);
    const g = { ...ref, by, dist, p0 };
    if (ref.kind === "knob") { const k = (B.kit.knobs.count && currentKnobs()[ref.index]); if (!k) return; g.slider = k; g.twist = new IN.KnobTwist(core.sliderStep(k), by === "grip" ? rollOf(i) : 0); g.mx = null; }
    else if (ref.kind === "console") { g.off = consoleMesh.position.clone().sub(room.worldToLocal(p0.clone())); }
    else if (ref.kind === "card") { g.z0 = view.cardZ; g.y0 = benchLocal(p0).y; }
    else {
      const s = simOf(p0); g.off = { x: ref.o.x - s.x, y: ref.o.y - s.y, z: (ref.o.z || 0) - s.z }; g.planeY = toScene(st.mode, ref.o.x, ref.o.y, view.rules === "3d" ? ref.o.z || 0 : 0)[1];
      if (ref.kind === "charge") core.setSelCharge(ref.o); else if (ref.kind === "wire") core.setSelWire(ref.o);
    }
    grabs[i] = g; tickHaptic(0.15, 15); consoleDirty = true;
  }
  const currentKnobs = () => ({ field: ["charge", "testCharge"], potential: ["charge", "testCharge"], magnetic: ["current"], cyclotron: ["cycB", "cycV"], selector: ["selE", "selB", "selV"], sandbox: ["boxE", "boxB", "boxV", "slowmo"] })[st.mode];
  /** Move a grab. pWorld: the hand (grip) point, or for rays the point where the ray meets the part's height plane. */
  function moveGrab(i, pWorld, r, dx = 0) {
    const g = grabs[i]; if (!g) return;
    if (g.kind === "console") { const pl = room.worldToLocal(pWorld.clone()); consoleMesh.position.copy(pl).add(g.off); camera.getWorldPosition(tv); consoleMesh.lookAt(tv); return; }
    if (g.kind === "knob") {
      const roll = g.by === "grip" ? rollOf(i) : g.twist.last + dx;
      const res = g.twist.update(roll); if (res.ticks) tickHaptic(0.15, 15); if (res.atStop && res.ticks) tickHaptic(0.5, 40);
      if (core.sliderStep(g.slider) !== res.step) core.setSliderStep(g.slider, res.step);
      consoleDirty = true; return;
    }
    if (g.kind === "card") { const y = benchLocal(pWorld).y; view.cardZ = clampZ(st.mode, g.z0 + (y - g.y0) / scaleFor(st.mode)); return; }   // scene meters back to sim meters
    let p = pWorld;
    if (g.by !== "grip" && r) { const l0 = benchLocal(r.origin), l1 = benchLocal(r.origin.clone().add(r.dir)); const hit = IN.rayPlaneHit([l0.x, l0.y, l0.z], [l1.x - l0.x, l1.y - l0.y, l1.z - l0.z], [0, g.planeY, 0], [0, 1, 0]); if (hit) p = B.root.localToWorld(new THREE.Vector3(...hit)); }
    const s = simOf(p), x = s.x + g.off.x, y = s.y + g.off.y;
    g.raw = { x, y };
    const c = clampToView(st.mode, x, y);
    g.o.x = c.x; g.o.y = c.y;
    if (view.rules === "3d" && g.by === "grip" && (g.kind === "charge" || g.kind === "launch") && st.mode !== "cyclotron") g.o.z = clampZ(st.mode, s.z + g.off.z);
    if (st.mode === "sandbox" && !st.box.running && (g.kind === "charge" || g.kind === "launch" || g.kind === "wire")) core.resetBox();
    dragging = performance.now();
  }
  let dragging = 0;
  function release(i) {
    const g = grabs[i]; if (!g) return; grabs[i] = null;
    if ((g.kind === "charge" || g.kind === "wire") && g.raw && inBin(st.mode, g.raw.x, g.raw.y)) {
      if (g.kind === "charge") core.removeCharge(g.o); else core.removeWire(g.o);
      if (st.mode === "sandbox") core.resetBox();
      tickHaptic(0.5, 40);
    } else tickHaptic(0.15, 15);
    consoleDirty = true; boardKey = "";
  }

  // ---------- select (trigger, pinch, click) ----------
  function select(i, r) {
    if (!r) return;
    if (mp && mp.select(r, raycaster)) return; // the Class Session strip sits in front of the lab
    const h = hitConsoleRay(r);
    if (h) { const it = hitTest(items, h.px, h.py); if (it && !it.disabled) { if (it.kind === "handle") startGrab(i, { kind: "console" }, r, h.distance, "select"); else press(it.id, h.px); } return; }
    const bh = hitBoardRay(r);
    if (bh) { const it = hitTest(boardItems, bh.px, bh.py); if (it && !it.disabled) press(it.id, bh.px); return; }
    const w = B.pick(r.origin, r.dir, { card: st.mode === "potential" });
    if (mpLocked() && (w || st.mode === "sandbox")) { api.toast(api.lockReason()); return; }
    if (st.mode === "sandbox" && st.box.tool === "erase") { const ref = partRef(w); if (ref && (ref.kind === "charge" || ref.kind === "wire")) { core.eraseAt(ref.kind === "charge" ? ref.o : null, ref.kind === "wire" ? ref.o : null); core.resetBox(); tickHaptic(0.5, 40); } return; }
    if (st.mode === "sandbox" && st.box.tool !== "move" && (!w || w.kind === "card")) {
      const p = B.pickStage(r.origin, r.dir); if (!p) return;
      const s = simOf(p), c = clampToView(st.mode, s.x, s.y), res = core.placeAt(st.box.tool, c.x, c.y);
      if (res) { tickHaptic(0.15, 15); consoleDirty = true; }
      return;
    }
    if (w) { const ref = partRef(w); if (ref && !(st.mode === "sandbox" && st.box.tool !== "move" && ref.kind !== "knob")) startGrab(i, ref, r, w.distance, "select"); }
  }

  // ---------- per-frame headset input ----------
  function gripPoint(s) {
    if (s.handInput && s.hand && s.hand.joints) {
      const a = s.hand.joints["index-finger-tip"], b = s.hand.joints["thumb-tip"]; if (a && b && a.visible && b.visible) return a.getWorldPosition(new THREE.Vector3()).add(b.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
      return null;
    }
    s.grip.updateMatrixWorld(true); return new THREE.Vector3().setFromMatrixPosition(s.grip.matrixWorld);
  }
  function nearestPart(p) {
    const l = benchLocal(p), cand = [];
    const consider = (kind, o, index) => { const s = toScene(st.mode, o.x, o.y, view.rules === "3d" ? o.z || 0 : 0); const d = Math.hypot(s[0] - l.x, (kind === "wire" ? Math.max(0, Math.abs(l.y - (PLANE_Y + 0.1)) - 0.15) : s[1] - l.y), s[2] - l.z); if (d < IN.GRAB_R) cand.push({ kind, index, d }); };
    const list = st.mode === "sandbox" ? st.box.charges : st.charges, wl = st.mode === "sandbox" ? st.box.wires : st.wires;
    if (st.mode === "field" || st.mode === "potential" || st.mode === "sandbox") list.forEach((c, i) => consider("charge", c, i));
    if (st.mode === "field" || st.mode === "potential") consider("test", st.test);
    if (st.mode === "magnetic" || st.mode === "sandbox") wl.forEach((w, i) => consider("wire", w, i));
    if (st.mode === "magnetic") consider("probe", st.probe);
    if (st.mode === "sandbox") consider("launch", st.box.launch);
    B.knobX.forEach((x, i) => { const d = Math.hypot(x - l.x, l.y - (BENCH.top + 0.014), (BENCH.cz + BENCH.d / 2 - 0.045) - l.z); if (d < IN.GRAB_R) cand.push({ kind: "knob", index: i, d }); });
    cand.sort((a, b) => a.d - b.d);
    return cand[0] ? partRef(cand[0]) : null;
  }
  function xrInputFrame() {
    let hoverId = null, boardHover = null;
    input.ctrl.forEach((s, i) => {
      if (!s.source) { if (grabs[i]) release(i); return; }
      const r = freshRay(i);
      let pinch = false, fist = false;
      if (s.handInput && s.hand && s.hand.joints) {
        const J = s.hand.joints, Pj = (n) => J[n] && J[n].visible ? J[n].getWorldPosition(new THREE.Vector3()) : null;
        const it = Pj("index-finger-tip"), th = Pj("thumb-tip"), wr = Pj("wrist");
        if (it && th) pinch = s.pinch.update(it.distanceTo(th)).on;
        const tips = ["index-finger-tip", "middle-finger-tip", "ring-finger-tip", "pinky-finger-tip"].map(Pj).filter(Boolean);
        if (wr && tips.length === 4) fist = s.fist.update(tips.reduce((a, t) => a + t.distanceTo(wr), 0) / 4).on;
        if (it && consoleMesh.visible) {
          const local = consoleMesh.worldToLocal(it.clone());
          if (pokers[i].update(local.z)) {
            const cw = CON.w, ch = cw * PANEL.HMAX / PANEL.W, px = (local.x / cw + 0.5) * PANEL.W, py = (0.5 - local.y / ch) * PANEL.HMAX;
            const hit = py <= itemsH && hitTest(items, px, py); if (hit && hit.kind !== "handle" && !hit.disabled) press(hit.id, px);
          }
        }
      }
      const gp = gripPoint(s);
      const far = IN.farRayOk(s.source);
      const want = IN.wantsGrab({ squeeze: s.squeezing, pinch, fist });   // a hand pinch near a part is never blocked by its unseen ray
      if (want && !grabs[i] && gp) {
        const ref = nearestPart(gp);
        if (ref) startGrab(i, ref, r, 0, "grip", gp);
        else if (s.squeezing && r && far) { const h = hitConsoleRay(r); if (h && hitTest(items, h.px, h.py)?.kind === "handle") startGrab(i, { kind: "console" }, r, h.distance, "ray"); else { const w = B.pick(r.origin, r.dir); if (w) startGrab(i, partRef(w), r, w.distance, "ray"); } }
      }
      if (grabs[i] && grabs[i].by !== "select" && !want) release(i);
      else if (grabs[i]) moveGrab(i, grabs[i].by === "grip" && gp ? gp : r.origin.clone().addScaledVector(r.dir, grabs[i].dist), r);
      const h = far && hitConsoleRay(r), bh = far && !h && hitBoardRay(r);
      if (far) input.setRayLength(i, h ? h.distance : bh ? bh.distance : 3);
      if (h) { const it = hitTest(items, h.px, h.py); if (it) hoverId = hoverId || it.id; }
      if (bh) { const it = hitTest(boardItems, bh.px, bh.py); if (it) boardHover = boardHover || it.id; }
    });
    setHover(hoverId, boardHover);
  }
  // hover repaints at once (no throttle), so the highlight follows the ray
  function setHover(id, bid = ui.boardHover) {
    if (ui.hover !== id) { ui.hover = id; consoleDirty = true; lastPaint = 0; }
    if (ui.boardHover !== bid) { ui.boardHover = bid; boardKey = ""; lastBoard = 0; }
  }

  // ---------- frame ----------
  const measure = () => measureWith(cg, 56, 700);
  function update(now, dt) {
    const held = grabs.some((g) => g && g.kind !== "console");
    core.tick(dt, { maxSteps: 1500, carry: true });            // VR cap: 1,500 substeps a frame, the rest carries over
    if (!api.reduced()) phase += dt;
    B.update({ mode: st.mode, st, core, rules: view.rules, rhr: view.rhr, wrong: view.wrong, card: view.card, terrain: view.terrain, cardZ: view.cardZ, fallback, now, reduced: api.reduced(), phase, dragging: held && now - dragging < 120 });
    // readout board: the exact desktop text for the active mode, paged, color-coded
    const text = core.readouts();
    const bk = JSON.stringify([text, st.mode, ui.board, ui.boardPage, ui.boardHover, view.rules, view.terrain, st.box.part]);
    if (bk !== boardKey && (now - lastBoard >= BOARD_MS || ui.boardHover !== null || boardKey === "")) {
      const L = layoutBoard({ mode: st.mode, rules: view.rules, view: ui.board, page: ui.boardPage, lines: text.split("\n"), electron: st.mode === "sandbox" && st.box.part === "electron", terrain: view.terrain }, measure());
      boardItems = L.items; boardInfo = L; ui.boardPage = L.page; stats.board = paintBoard(bgx, boardItems, ui.boardHover); boardTex.needsUpdate = true; boardKey = bk; lastBoard = now;
      consoleDirty = consoleDirty || st.mode === "sandbox";
    }
    if (consoleDirty && now - lastPaint >= PANEL.REPAINT_MS) {
      if (ui.tab !== "view" && ui.tab !== st.mode) ui.tab = st.mode;
      const L = layoutConsole({ tab: ui.tab, page: ui.page, st, sel: core.selCharge(), selWire: core.selWire(), sliderStep: core.sliderStep, sliderFmt: core.sliderFmt, sliderGet: core.sliderGet, disabled: core.sliderDisabled, toggleOn: core.toggleOn, view: { ...view }, tilt: core.vtilt }, measure());
      items = L.items; itemsH = L.h; stats.console = paintConsole(cg, items, ui.hover, itemsH); consoleTex.needsUpdate = true; consoleDirty = false; lastPaint = now;
    }
  }

  // Preview only: pull the preview camera back along its view direction until the console and board fit
  // inside 0.96 of the frame, as Vectors does in frameXrsimPreview(). The headset placement is unchanged,
  // and the orbit pose is restored before the next controls update so dragging still orbits normally.
  const previewCorner = new THREE.Vector3();
  const previewBack = new THREE.Vector3();
  const previewOrbit = new THREE.Vector3();
  let previewApplied = false;
  function previewPanelFits(mesh, margin = 0.96) {
    if (!mesh || !mesh.visible) return true;
    mesh.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      previewCorner.fromBufferAttribute(pos, i);
      mesh.localToWorld(previewCorner);
      previewCorner.project(camera);
      if (previewCorner.z > 1 || Math.abs(previewCorner.x) > margin || Math.abs(previewCorner.y) > margin) return false;
    }
    return true;
  }
  function setPreviewDolly(dist) {
    camera.position.copy(previewOrbit);
    camera.getWorldDirection(previewBack);
    camera.position.addScaledVector(previewBack, -dist);
    camera.updateWorldMatrix(true, false);
  }
  function frameXrsimPreview() {
    previewOrbit.copy(camera.position);
    const fits = () => previewPanelFits(consoleMesh) && previewPanelFits(boardMesh);
    if (fits()) return;
    let lo = 0, hi = 0.5;
    while (hi < 8) {
      setPreviewDolly(hi);
      if (fits()) break;
      hi *= 1.6;
    }
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      setPreviewDolly(mid);
      if (fits()) hi = mid; else lo = mid;
    }
    setPreviewDolly(hi);
    previewApplied = true;
  }
  function frameLoop(t, xrFrame) {
    const now = performance.now(), dt = Math.min(0.1, (now - (stats.last || now)) / 1000); stats.last = now;
    if (forceMs) { const end = performance.now() + forceMs; while (performance.now() < end) { /* forced slow frame for the fallback test */ } }
    if (mode === "xr") { if (!placed && xrFrame) placeAtHead(xrFrame); xrInputFrame(); input.update(dt); }
    else if (controls) {
      if (previewApplied) { camera.position.copy(previewOrbit); previewApplied = false; }
      controls.update();
    }
    if (mode === "sim") frameXrsimPreview();
    update(now, dt);
    if (mp) mp.frame(dt, mode === "xr" ? renderer.xr.getCamera() : camera);
    renderer.render(scene, camera);
    const ft = performance.now() - now + (dt * 1000 > SLOW_MS * 1.5 ? dt * 1000 : 0);
    if (!fallback && (ft > SLOW_MS || forceMs)) { if (++slow >= SLOW_FRAMES) setFallback(true); } else if (!fallback) slow = Math.max(0, slow - 1);
    stats.frames++; if (now - stats.t0 >= 1000) { stats.fps = Math.round(stats.frames * 1000 / (now - stats.t0)); stats.frames = 0; stats.t0 = now; }
  }
  // fallback ladder after 60 slow frames: wider ribbons with fewer points, vector grid to 300, trail to 800
  function setFallback(on) { fallback = !!on; stats.fallback = fallback; B.setLevel({ fallback }); }
  function placeAtHead(xrFrame) {
    const pose = xrFrame.getViewerPose(renderer.xr.getReferenceSpace()); if (!pose) return;
    const p = pose.transform.position, o = pose.transform.orientation;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(new THREE.Quaternion(o.x, o.y, o.z, o.w));
    room.position.set(p.x, 0, p.z); room.rotation.set(0, Math.atan2(-fwd.x, -fwd.z), 0); placed = true;
  }
  function resize() {
    if (!renderer || mode === "xr") return;
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / Math.max(1, innerHeight); camera.updateProjectionMatrix();
  }
  function begin(m) {
    mode = m; boardKey = ""; consoleDirty = true; lastPaint = 0; stats.last = 0;
    ui.tab = ui.tab === "view" ? "view" : st.mode;
    api.setActive(true);
    renderer.setAnimationLoop(frameLoop);
  }
  function leave() { if (mode === "xr") { const s = renderer.xr.getSession(); if (s) s.end(); } else if (mode === "sim") exitSim(); }
  // session end (or preview exit): release grabs, restore the desktop page and write the share state to the URL hash
  function ended() {
    renderer.setAnimationLoop(null);
    for (let i = 0; i < grabs.length; i++) if (grabs[i]) release(i);
    pokers.forEach((p) => p.reset?.());
    mode = null; placed = false; room.position.set(0, 0, 0); room.rotation.set(0, 0, 0);
    api.setActive(false);   // the desktop rewrites ?mode= first, then the hash carries the bench state
    try { history.replaceState(null, "", location.pathname + location.search + core.shareHash()); } catch (err) { /* sandboxed */ }
  }

  // ---------- immersive VR (Quest) ----------
  async function enterVR(session, sessionMode = "immersive-vr") {
    if (mode === "sim") exitSim();
    setup(); rig(); xrMode = sessionMode; await ensureMp();                                        // rig BEFORE setSession
    renderer.xr.setFoveation(1);
    session.addEventListener("end", ended, { once: true });
    try { await renderer.xr.setSession(session); }
    catch (err) { try { await session.end(); } catch (e) { /* already ended */ } throw err; }
    begin("xr");
  }

  /** What the scene really holds on the GPU: every texture (w x h x 4 bytes RGBA8, plus the 4/3 mip tail on any texture that keeps mipmaps)
   *  and every vertex, index and instance buffer, each counted once. */
  function gpuBytes() {
    const texs = new Set(), geos = new Set(), bufs = new Set(); let tex = 0, geo = 0;
    scene.traverse((o) => {
      for (const m of [].concat(o.material || [])) for (const k of Object.keys(m)) { const v = m[k]; if (v && v.isTexture) texs.add(v); }
      if (o.background && o.background.isTexture) texs.add(o.background);
      if (o.geometry) geos.add(o.geometry);
      for (const at of [o.instanceMatrix, o.instanceColor]) if (at) bufs.add(at);
    });
    for (const t of texs) { const im = t.image; if (!im || !im.width) continue; const mip = t.generateMipmaps && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter; tex += im.width * im.height * 4 * (mip ? 4 / 3 : 1); }
    for (const g of geos) { if (g.index) bufs.add(g.index); for (const k of Object.keys(g.attributes)) bufs.add(g.attributes[k]); }
    for (const bf of bufs) geo += bf.array.byteLength;
    return { tex, geo, total: tex + geo, texCount: texs.size };
  }
  // ---------- ?xrsim=1: the same scene, flat, with a mouse rig ----------
  function applyParams() {
    const r = q.get("rules"); if (r === "3d") { view.rules = "3d"; core.setRules("3d"); }
    const h = q.get("rhr"); if (h === "1") view.rhr = true; else if (h === "wrong") { view.rhr = true; view.wrong = true; }
    const tab = q.get("vrtab"); if (tab && (MODES.includes(tab) || tab === "view")) ui.tab = tab; else if (["parts", "fields", "launch"].includes(tab)) { ui.tab = st.mode; ui.page = tab; }
    const pg = q.get("vrpage"); if (["parts", "fields", "launch"].includes(pg)) ui.page = pg;
    const tilt = parseFloat(q.get("vrtilt")); if (Number.isFinite(tilt)) core.setTilt(tilt);
    const cz = parseFloat(q.get("vrcard")); if (Number.isFinite(cz)) view.cardZ = clampZ(st.mode, cz);
    if (q.get("vrterrain") === "1") view.terrain = true;
    if (q.get("vrvectors") === "1") st.show.vectors = true;
    if (q.get("vrrun") === "1" && st.mode === "sandbox" && !st.box.running) core.run();
    if (q.get("vrpanel") === "0") { consoleMesh.visible = false; boardMesh.visible = false; }
  }
  function setCam(name) { const c = CAMS_ALL[name] || CAMS_ALL.default; camera.position.set(...c[0]); controls.target.set(...c[1]); controls.update(); }
  let simReady = false;
  function startSim() {
    setup();
    if (mode) return;
    api.setActive(true);
    canvas.hidden = false; simBar.hidden = false; document.documentElement.classList.add("ev-vr-sim");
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
    const frames = Math.min(2000, parseInt(q.get("vrframe") || "0", 10) || 0);
    if (frames > 0) { const t0 = performance.now(); for (let i = 0; i < frames; i++) update(t0 + i * 1000 / 72, 1 / 72); renderer.render(scene, camera); }
  }
  function exitSim() {
    if (mode !== "sim") return;
    canvas.hidden = true; simBar.hidden = true; document.documentElement.classList.remove("ev-vr-sim");
    ended();
  }
  const mouseRay = (e) => {
    const r = canvas.getBoundingClientRect(), ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera); return { origin: raycaster.ray.origin.clone(), dir: raycaster.ray.direction.clone() };
  };
  let lastMX = 0;
  function onDown(e) {
    if (mode !== "sim") return;
    const r = mouseRay(e); lastMX = e.clientX;
    if (e.shiftKey) {
      const h = hitConsoleRay(r);
      if (h && hitTest(items, h.px, h.py)?.kind === "handle") startGrab(2, { kind: "console" }, r, h.distance, "mouse");
      else { const w = B.pick(r.origin, r.dir, { card: st.mode === "potential" }); if (w) startGrab(2, partRef(w), r, w.distance, "mouse"); }
      if (grabs[2]) { e.stopImmediatePropagation(); canvas.setPointerCapture?.(e.pointerId); }
      return;
    }
    if (mp && mp.select(r, raycaster)) { e.stopImmediatePropagation(); return; }
    const h = hitConsoleRay(r) || hitBoardRay(r), w = !h && (B.pick(r.origin, r.dir) || (st.mode === "sandbox" && st.box.tool !== "move" && B.pickStage(r.origin, r.dir)));
    if (h || w) { e.stopImmediatePropagation(); select(2, r); if (grabs[2]) canvas.setPointerCapture?.(e.pointerId); }
  }
  function onMove(e) {
    if (mode !== "sim") return;
    const r = mouseRay(e);
    if (grabs[2]) { const dx = (e.clientX - lastMX) * 0.01; lastMX = e.clientX; moveGrab(2, r.origin.clone().addScaledVector(r.dir, grabs[2].dist), r, dx); return; }
    if (mp && mp.hoverAt(r, raycaster)) return;
    const h = hitConsoleRay(r), it = h && hitTest(items, h.px, h.py), bh = !h && hitBoardRay(r), bit = bh && hitTest(boardItems, bh.px, bh.py);
    setHover(it ? it.id : null, bit ? bit.id : null);
  }
  function onUp() { if (grabs[2]) release(2); }

  // ---------- test hooks ----------
  function rhrInfo() {
    const m = st.mode;
    if (m === "magnetic") { const w = core.selWire(); return w ? { kind: "wire", pose: wirePose(w, { x: st.probe.x, y: st.probe.y, z: 0 }), visible: B.hands.wire.visible } : null; }
    let p = null, part = null, Bv = null;
    if (m === "cyclotron") { const c = core.cycState(); p = { x: c.x, y: c.y, vx: c.vx, vy: c.vy }; part = c.P; Bv = { x: 0, y: 0, z: st.cyc.dir * st.cyc.B }; }
    else if (m === "sandbox" && st.box.p) { p = st.box.p; part = PARTICLES[st.box.part]; const f = view.rules === "3d" && p.vz !== undefined ? core.boxFields3()(p.x, p.y, p.z) : null; Bv = f ? { x: f.Bx, y: f.By, z: f.Bz } : { x: 0, y: 0, z: st.box.Bon ? st.box.Bdir * st.box.B : 0 }; }
    else if (m === "selector") { p = { x: 0.1, y: 0, vx: st.selr.v, vy: 0 }; part = PARTICLES[st.selr.part]; Bv = { x: 0, y: 0, z: -st.selr.B }; }
    if (!p) return null;
    const v = { x: p.vx, y: p.vy, z: p.vz || 0 };
    return { kind: "particle", q: part.q, frame: rhrFrame(v, Bv, part.q), wrong: wrongHandFrame(v, Bv), visible: B.hands.right.visible, leftVisible: B.hands.left.visible, electronTag: B.labels.electron.visible, rightScaleX: B.hands.right.scale.x, leftScaleX: B.hands.left.scale.x, rightDet: B.hands.right.matrix.determinant(), leftDet: B.hands.left.matrix.determinant() };
  }
  const hooks = {
    st, core,
    readouts: () => core.readouts(),
    sceneStats: () => {
      if (!renderer) return null;
      const gpu = gpuBytes();
      const info = renderer.info;
      return { textureBytes: gpu.tex, geometryBytes: gpu.geo, gpuBytes: gpu.total, textureCount: gpu.texCount, calls: info.render.calls, triangles: info.render.triangles, geometries: info.memory.geometries, textures: info.memory.textures, owned: B.ownedCount(), fps: stats.fps, fallback: stats.fallback,
        ribbonVertices: B.stats.ribbonVertices, ribbonPoints: B.stats.ribbonPoints, arrows: B.stats.arrows, retraces: B.stats.retraces, lineStep: B.stats.lineStep, handTris: B.stats.handTris, apronClipped: B.stats.apronClipped || [],
        mode, station: st.mode, console: stats.console, board: stats.board, tab: ui.tab, page: ui.page, hover: ui.hover, consoleVisible: consoleMesh.visible, view: { ...view }, mp: mp ? mp.stats() : null };
    },
    rhr: () => rhrInfo(),
    /** Fire a select along a ray given in room coordinates (arrays). opts.hover: hover only; opts.hold: keep the grab. */
    vrSim(origin, dir, opts = {}) {
      room.updateMatrixWorld(true);
      const r = { origin: room.localToWorld(new THREE.Vector3(...origin)), dir: new THREE.Vector3(...dir).transformDirection(room.matrixWorld).normalize() };
      if (opts.hover) { const h = hitConsoleRay(r); setHover(h && hitTest(items, h.px, h.py)?.id || null); return ui.hover; }
      select(2, r); const g = grabs[2] && grabs[2].kind; if (!opts.hold) release(2); return g || null;
    },
    /** Grab samples [{ i, pos: [x, y, z] (bench frame), grab: bool, roll? }] through the same grab code as the headset. */
    injectHands(samples) {
      B.root.updateMatrixWorld(true);
      for (const s of samples) {
        const i = s.i ?? 0, p = B.root.localToWorld(new THREE.Vector3(...s.pos));
        if (s.grab && !grabs[i]) { const ref = nearestPart(p); if (ref) startGrab(i, ref, null, 0, "grip", p); if (grabs[i] && grabs[i].kind === "knob") grabs[i].twist.last = s.roll || 0; }
        else if (s.grab && grabs[i]) { if (grabs[i].kind === "knob") { const res = grabs[i].twist.update(s.roll || 0); core.setSliderStep(grabs[i].slider, res.step); } else moveGrab(i, p, null); }
        else if (!s.grab && grabs[i]) release(i);
      }
      return grabs.map((g) => g && g.kind);
    },
    hitConsole(px, py) { const it = hitTest(items, px, py); if (it && it.kind !== "handle" && !it.disabled) press(it.id, px); return it ? it.id : null; },
    hitBoard(px, py) { const it = hitTest(boardItems, px, py); if (it && !it.disabled) press(it.id, px); return it ? it.id : null; },
    hover(id) { setHover(id); return ui.hover; },
    items: () => items.map((it) => ({ id: it.id, kind: it.kind, rect: it.rect, label: it.label || it.text, disabled: !!it.disabled })),
    boardItems: () => boardItems.map((it) => ({ id: it.id, kind: it.kind, rect: it.rect, text: it.label || it.text, role: it.role })),
    /** Bench-frame position of a part: "charge:0", "wire:0", "test", "probe", "launch", "knob:0". */
    worldOf(name) {
      const [k, n] = name.split(":"), i = Number(n || 0), list = st.mode === "sandbox" ? st.box.charges : st.charges, wl = st.mode === "sandbox" ? st.box.wires : st.wires;
      const o = k === "charge" ? list[i] : k === "wire" ? wl[i] : k === "test" ? st.test : k === "probe" ? st.probe : k === "launch" ? st.box.launch : null;
      if (k === "knob") return B.knobX[i] == null ? null : [B.knobX[i], BENCH.top + 0.014, BENCH.cz + BENCH.d / 2 - 0.045];
      if (!o) return null; const s = toScene(st.mode, o.x, o.y, view.rules === "3d" ? o.z || 0 : 0); return k === "wire" ? [s[0], PLANE_Y + 0.1, s[2]] : s;
    },
    renderNow() { if (renderer) { update(performance.now(), 1 / 72); renderer.render(scene, camera); } },
    setCam: (n) => setCam(n), setFallback, enterSim: () => startSim(), get mode() { return mode; },
    exit: () => leave(), dispose,
    /** Numbers the browser check holds the bench to (label sizes, console clearance, hand spacing, cutaway opacity). */
    audit() {
      const sp = B.kit.sprites.map((s) => ({ text: s.userData.text, h: s.scale.y, w: s.scale.x, px: s.userData.px, visible: s.visible }));
      consoleMesh.updateMatrixWorld(true);
      const pl = consoleMesh.geometry.parameters, y0 = new THREE.Vector3(0, -pl.height / 2, 0).applyMatrix4(consoleMesh.matrixWorld).y;
      const hands = B.hands, wd = hands.left.visible && hands.right.visible ? Math.hypot(hands.left.matrix.elements[12] - hands.right.matrix.elements[12], hands.left.matrix.elements[14] - hands.right.matrix.elements[14]) : null;
      const up = B.kit.upper.material, cu = B.kit.coilU.material;
      return { sprites: sp, consoleBottom: y0, consoleX: consoleMesh.position.x, consoleW: pl.width, wrongSep: wd, upperOpacity: up.transparent ? up.opacity : 1, coilUpperOpacity: cu.transparent ? cu.opacity : 1,
        hudShown: getComputedStyle(document.querySelector(".hud")).display !== "none", scaleXNegative: [hands.left, hands.right, hands.wire].some((h) => h.scale.x < 0 || h.matrixWorld.determinant() < 0),
        floor: B.kit.M.floor.color.getHex(), bg: scene.background.getHex() };
    }
  };
  window.__emfieldsVR = hooks;
  function dispose() { if (mode) leave(); if (B) B.dispose(); consoleTex?.dispose(); boardTex?.dispose(); consoleMesh?.geometry.dispose(); consoleMesh?.material.dispose(); boardMesh?.geometry.dispose(); boardMesh?.material.dispose(); renderer?.dispose(); }
  return { startSim, enterVR, exitSim, hooks };
}
