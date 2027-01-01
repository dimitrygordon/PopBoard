// Quantum Physics VR entry: WebXR session, ?xrsim=1 preview, HUD, comfort.

import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRComfort, isReducedMotion } from "../../shared/vr-kit/index.js";
import { defaultState, derived, H, QE, ME, BARRIER_EV_LIMIT, RAMSAUER } from "./q-vr-model.js";
import { layoutConsole, hitTest, SNAP_TURN_DEG, ALLOW_SMOOTH_YAW, DRAW_CALL_BUDGET, TRIANGLE_BUDGET, CONSOLE_W, CONSOLE_H, BOARD_W, BOARD_H } from "./q-vr-panel-layout.js";
import { paintConsole, paintBoard } from "./q-vr-panels.js";
import { buildQuantumScene, updateQuantumScene } from "./q-vr-scene.js";
import { installFillTextProbe } from "./q-vr-text-metrics.js";

const textProbe = installFillTextProbe();

const EYE_SEATED = 1.05;
const EYE_STANDING = 1.2;
const PANEL_RADIUS = 1.20;
const PANEL_AZ = 34 * Math.PI / 180;

let bootPromise = null;

function qs() {
  return new URLSearchParams(location.search);
}

function makePanel(w, h, worldW) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW, worldW * (h / w)),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );
  return { canvas, ctx: canvas.getContext("2d"), tex, mesh };
}

function countBudget(renderer) {
  const info = renderer.info.render;
  return { drawCalls: info.calls, triangles: info.triangles };
}

export async function startQuantumVR(opts = {}) {
  if (bootPromise) return bootPromise;
  bootPromise = boot(opts);
  return bootPromise;
}

async function boot() {
  const sim = qs().get("xrsim") === "1";
  const calm = qs().get("calm") === "1" || isReducedMotion();
  const state = defaultState();
  state.playing = !calm;
  state.eyeY = EYE_STANDING;
  state.standing = true;

  const canvas = document.createElement("canvas");
  canvas.className = "q-xr-canvas";
  canvas.setAttribute("aria-label", "Quantum VR diorama");
  canvas.style.cssText = sim
    ? "position:fixed;inset:0;width:100%;height:100%;z-index:80;background:#060A14"
    : "position:fixed;inset:0;width:100%;height:100%;z-index:80;display:none;background:#060A14";
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  renderer.xr.setFramebufferScaleFactor?.(1.0);
  try { renderer.xr.setFoveation?.(1); } catch { /* optional */ }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a14);
  const camera = new THREE.PerspectiveCamera(sim ? 126 : 72, 1, 0.05, 20);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);

  const bits = buildQuantumScene(THREE);
  scene.add(bits.root);

  const panelWorldH = 0.88 * CONSOLE_H / CONSOLE_W;
  const con = makePanel(CONSOLE_W, CONSOLE_H, 0.88);
  const board = makePanel(BOARD_W, BOARD_H, panelWorldH * BOARD_W / BOARD_H);
  scene.add(con.mesh, board.mesh);

  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({ color: 0x060a14, transparent: true, opacity: 0, depthTest: false })
  );
  fade.position.set(0, 0, -0.4);
  fade.renderOrder = 99;
  camera.add(fade);

  const viewpoints = [
    { id: "overview", position: [0, 0, 0], yawDeg: 0 },
    { id: "slit", position: [-0.2, -0.02, -0.5], yawDeg: 0 },
    { id: "barrier", position: [0.3, -0.02, -0.45], yawDeg: 0 },
  ];
  const comfort = createVRComfort({
    snapAngleDeg: SNAP_TURN_DEG,
    rig,
    viewpoints,
    initialViewpointId: "overview",
  });

  let panelsVisible = true;
  let hoverId = null;
  let dirty = true;
  let lastHud = 0;
  let fadeT = 0;
  let vrInput = null;
  const raycaster = new THREE.Raycaster();

  function placePanels() {
    const y = state.eyeY;
    const eyeZ = sim ? camera.position.z : 0;
    const eyeX = sim ? camera.position.x : 0;
    const panelY = y - 0.15;
    con.mesh.position.set(eyeX + PANEL_RADIUS * Math.sin(-PANEL_AZ), panelY, eyeZ - PANEL_RADIUS * Math.cos(PANEL_AZ));
    con.mesh.lookAt(eyeX, panelY, eyeZ);
    board.mesh.position.set(eyeX + PANEL_RADIUS * Math.sin(PANEL_AZ), panelY, eyeZ - PANEL_RADIUS * Math.cos(PANEL_AZ));
    board.mesh.lookAt(eyeX, panelY, eyeZ);
    con.mesh.visible = panelsVisible;
    board.mesh.visible = panelsVisible;
  }

  function paintHud(force) {
    const now = performance.now();
    if (!force && !dirty && now - lastHud < 1000 / 15) return;
    lastHud = now;
    paintConsole(con.ctx, state, hoverId);
    paintBoard(board.ctx, state);
    con.tex.needsUpdate = true;
    board.tex.needsUpdate = true;
    dirty = false;
  }

  function applyControl(id) {
    if (id === "bench-slit") state.bench = "slit";
    else if (id === "bench-well") state.bench = "well";
    else if (id === "bench-bar") state.bench = "barrier";
    else if (id === "eq-toggle") state.equationsOpen = !state.equationsOpen;
    else if (id === "watch") state.watched = !state.watched;
    else if (id === "E-down") state.E_eV = Math.max(0.2, +(state.E_eV - 0.25).toFixed(4));
    else if (id === "E-up") state.E_eV = Math.min(20, +(state.E_eV + 0.25).toFixed(4));
    else if (id === "preset-eq") {
      state.bench = "barrier";
      state.E_eV = BARRIER_EV_LIMIT.V0;
      state.V0_eV = BARRIER_EV_LIMIT.V0;
      state.Lb_nm = BARRIER_EV_LIMIT.L_nm;
    } else if (id === "preset-rt") {
      state.bench = "barrier";
      state.E_eV = RAMSAUER.E;
      state.V0_eV = RAMSAUER.V0;
      state.Lb_nm = RAMSAUER.L_nm;
    } else if (id === "n-down") state.wellN = Math.max(1, state.wellN - 1);
    else if (id === "n-up") state.wellN = Math.min(6, state.wellN + 1);
    else if (id === "play") state.playing = !state.playing;
    else if (id === "view-1") setView(0);
    else if (id === "view-2") setView(1);
    else if (id === "view-3") setView(2);
    else if (id === "view-next") setView((state.viewIndex + 1) % 3);
    else if (id === "reset") Object.assign(state, defaultState(), { eyeY: state.eyeY, standing: state.standing });
    else if (id === "exit-vr") {
      if (sim) {
        const url = new URL(location.href);
        url.searchParams.delete("xrsim");
        location.href = url.pathname + url.search + url.hash;
      } else session.exitVR();
    }
    dirty = true;
    updateQuantumScene(bits, state, 0);
  }

  function setView(i) {
    state.viewIndex = i;
    fadeT = 0.18;
    comfort.setViewpoint(viewpoints[i].id, { blink: false });
    if (sim) applySimCamera();
  }

  function applySimCamera() {
    const y = state.eyeY;
    camera.fov = sim ? 126 : 72;
    camera.updateProjectionMatrix();
    camera.position.set(0, y, 1.20);
    camera.lookAt(0, y - 0.15, 0);
    placePanels();
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  function hitPanel(mesh, origin, dir, panel) {
    raycaster.set(origin, dir);
    const hit = raycaster.intersectObject(mesh, false)[0];
    if (!hit || !hit.uv) return null;
    return hitTest(layoutConsole(state), hit.uv.x * panel.canvas.width, (1 - hit.uv.y) * panel.canvas.height);
  }

  function selectAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObject(con.mesh, false);
    if (!hits.length || !hits[0].uv) return;
    const uv = hits[0].uv;
    const b = hitTest(layoutConsole(state), uv.x * con.canvas.width, (1 - uv.y) * con.canvas.height);
    if (b) applyControl(b.id);
  }

  placePanels();
  updateQuantumScene(bits, state, 0);
  paintHud(true);
  resize();
  window.addEventListener("resize", resize);

  if (sim) {
    applySimCamera();
    canvas.style.display = "block";
    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.textContent = "Exit VR Preview";
    exitBtn.style.cssText = "position:fixed;top:12px;right:12px;z-index:90;min-height:44px;padding:8px 14px;border-radius:8px;border:2px solid #E6B84C;background:#1D2432;color:#F3EAD6;font:700 14px/1.2 system-ui,sans-serif;cursor:pointer";
    exitBtn.addEventListener("click", () => {
      const url = new URL(location.href);
      url.searchParams.delete("xrsim");
      location.href = url.pathname + url.search + url.hash;
    });
    document.body.appendChild(exitBtn);
    window.addEventListener("keydown", (e) => {
      if (e.key === "1") setView(0);
      if (e.key === "2") setView(1);
      if (e.key === "3") setView(2);
      if (e.key === "q" || e.key === "Q") comfort.snapTurn(1);
      if (e.key === "e" || e.key === "E") comfort.snapTurn(-1);
      if (e.key === "r" || e.key === "R") {
        state.standing = !state.standing;
        state.eyeY = state.standing ? EYE_STANDING : EYE_SEATED;
        placePanels();
        applySimCamera();
      }
    });
    canvas.addEventListener("pointerdown", (e) => selectAt(e.clientX, e.clientY));
  }

  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, scene, {
        onSelectStart: (i, ray) => {
          const b = hitPanel(con.mesh, ray.origin, ray.dir, con);
          if (b) applyControl(b.id);
        },
        onThumbstick: (i, axes) => {
          if (i === 1) comfort.processThumbstick(axes.x);
        },
        onTogglePanel: () => { panelsVisible = !panelsVisible; placePanels(); },
      });
    },
    onSessionStart: () => { canvas.style.display = "block"; },
    onSessionEnd: () => {
      canvas.style.display = sim ? "block" : "none";
      vrInput && vrInput.dispose();
      vrInput = null;
    },
  });

  const clock = new THREE.Clock();
  function frame() {
    const t = clock.getElapsedTime();
    const dt = clock.getDelta();
    if (fadeT > 0) {
      fadeT -= 0.016;
      fade.material.opacity = Math.min(1, Math.max(0, fadeT / 0.18));
    } else fade.material.opacity = 0;
    updateQuantumScene(bits, state, t);
    if (vrInput) vrInput.update(dt);
    if (sim && (comfort.yawDeg || 0)) rig.rotation.y = comfort.yawRad;
    paintHud(false);
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);

  const diag = {
    moduleId: "quantum",
    get drawCalls() { return countBudget(renderer).drawCalls; },
    get triangles() { return countBudget(renderer).triangles; },
    get state() { return { ...state, derived: derived(state) }; },
    panels: { console: true, board: true },
    viewpoints: viewpoints.map((v) => v.id),
    selectControl: (id) => applyControl(id),
    setViewpoint: (i) => setView(i),
    budget: { drawCalls: DRAW_CALL_BUDGET, triangles: TRIANGLE_BUDGET },
    allowSmoothYaw: ALLOW_SMOOTH_YAW,
    snapTurnDeg: SNAP_TURN_DEG,
    constants: { H, QE, ME },
    textReport: () => textProbe.report([
      { id: "console", canvas: con.canvas, mesh: con.mesh, worldWidth: 0.88 },
      { id: "board", canvas: board.canvas, mesh: board.mesh, worldWidth: panelWorldH * BOARD_W / BOARD_H },
    ]),
  };
  window.__POPBOARD_XRSIM__ = diag;

  return { session, state, diag, canvas, sim };
}

if (typeof window !== "undefined") {
  const sim = new URLSearchParams(location.search).get("xrsim") === "1";
  if (sim) startQuantumVR();
}
