// Relativity Sandbox VR entry: WebXR session, ?xrsim=1 preview, HUD, comfort.
// Stationary tabletop only. Lightspeed Ride is never started from this module.

import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRComfort, isReducedMotion } from "../../shared/vr-kit/index.js";
import { defaultState, derived, C } from "./rel-vr-model.js";
import { layoutConsole, hitTest, SNAP_TURN_DEG, ALLOW_SMOOTH_YAW, DRAW_CALL_BUDGET, TRIANGLE_BUDGET } from "./rel-vr-panel-layout.js";
import { paintConsole, paintBoard } from "./rel-vr-panels.js";
import { buildRelativityScene, updateRelativityScene } from "./rel-vr-scene.js";

const EYE_SEATED = 1.05;
const EYE_STANDING = 1.2;
const CON_POSE = { x: -0.94, yOff: -0.06, z: -0.82, yaw: 0.46 };
const BOARD_POSE = { x: 0.96, yOff: 0.0, z: -0.88, yaw: -0.46 };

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

export async function startRelativityVR(opts = {}) {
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
  canvas.className = "rel-xr-canvas";
  canvas.setAttribute("aria-label", "Relativity VR diorama");
  canvas.style.cssText = sim
    ? "position:fixed;inset:0;width:100%;height:100%;z-index:80;background:#0B1018"
    : "position:fixed;inset:0;width:100%;height:100%;z-index:80;display:none;background:#0B1018";
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = false;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  renderer.xr.setFramebufferScaleFactor?.(1.0);
  try { renderer.xr.setFoveation?.(1); } catch { /* optional */ }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1018);
  const camera = new THREE.PerspectiveCamera(72, 1, 0.05, 20);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);

  const bits = buildRelativityScene(THREE, state.eyeY);
  scene.add(bits.root);

  const con = makePanel(1360, 768, 1.1422);
  const board = makePanel(1280, 800, 1.04);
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
    { id: "clock", position: [-0.35, -0.02, -0.55], yawDeg: 0 },
    { id: "train", position: [0.2, -0.02, -0.5], yawDeg: 0 },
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
    con.mesh.position.set(CON_POSE.x, y + CON_POSE.yOff, CON_POSE.z);
    con.mesh.rotation.set(0, CON_POSE.yaw, 0);
    board.mesh.position.set(BOARD_POSE.x, y + BOARD_POSE.yOff, BOARD_POSE.z);
    board.mesh.rotation.set(0, BOARD_POSE.yaw, 0);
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
    if (id === "bench-clock") state.bench = "clock";
    else if (id === "bench-length") state.bench = "length";
    else if (id === "bench-simul") state.bench = "simultaneity";
    else if (id === "bench-mink") state.bench = "minkowski";
    else if (id === "eq-toggle") state.equationsOpen = !state.equationsOpen;
    else if (id === "beta-down") state.beta = Math.max(0, +(state.beta - 0.05).toFixed(2));
    else if (id === "beta-up") state.beta = Math.min(0.95, +(state.beta + 0.05).toFixed(2));
    else if (id === "beta-08" || id === "twin") state.beta = 0.8;
    else if (id === "play") state.playing = !state.playing;
    else if (id === "view-1") setView(0);
    else if (id === "view-2") setView(1);
    else if (id === "view-3") setView(2);
    else if (id === "reset") Object.assign(state, defaultState(), { eyeY: state.eyeY, standing: state.standing });
    else if (id === "exit-vr") {
      if (session && session.exitVR) session.exitVR();
      if (sim) canvas.style.display = "none";
      return;
    }
    dirty = true;
    updateRelativityScene(bits, state, 0);
  }

  function setView(i) {
    state.viewIndex = i;
    fadeT = 0.18;
    comfort.setViewpoint(viewpoints[i].id, { blink: false });
    if (sim) frameXrsimPreview();
  }

  function applySimCamera() {
    const y = state.eyeY;
    camera.fov = 72;
    camera.updateProjectionMatrix();
    camera.position.set(0, y + 0.38, 1.18);
    camera.lookAt(0, 0.82, -0.85);
  }

  const previewCorner = new THREE.Vector3();
  const previewBack = new THREE.Vector3();

  function previewPanelFits(mesh, margin = 0.96) {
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

  function previewPanelsFit() {
    return previewPanelFits(con.mesh) && previewPanelFits(board.mesh);
  }

  function setPreviewDolly(dist) {
    camera.getWorldDirection(previewBack);
    const world = new THREE.Vector3();
    camera.getWorldPosition(world);
    world.addScaledVector(previewBack, -dist);
    if (camera.parent) camera.parent.worldToLocal(world);
    camera.position.copy(world);
    camera.updateWorldMatrix(true, false);
  }

  // ?xrsim=1 uses the window aspect. A tall portrait preview (1832x1920) clips both side panels.
  // Pull the preview camera back along its view direction until both panels are inside 0.96 of the frame,
  // as Vectors does in frameXrsimPreview(). Preview only: headset placement is unchanged.
  function frameXrsimPreview() {
    if (!sim) return;
    if (renderer.xr && renderer.xr.isPresenting) return;
    applySimCamera();
    if (previewPanelsFit()) return;
    let lo = 0;
    let hi = 0.5;
    while (hi < 12) {
      applySimCamera();
      setPreviewDolly(hi);
      if (previewPanelsFit()) break;
      hi *= 1.6;
    }
    for (let i = 0; i < 16; i++) {
      const mid = (lo + hi) / 2;
      applySimCamera();
      setPreviewDolly(mid);
      if (previewPanelsFit()) hi = mid;
      else lo = mid;
    }
    applySimCamera();
    setPreviewDolly(hi);
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    if (sim) frameXrsimPreview();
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
    const b = hitTest(layoutConsole(state), (uv.x * con.canvas.width), (1 - uv.y) * 768);
    if (b) applyControl(b.id);
  }

  placePanels();
  updateRelativityScene(bits, state, 0);
  paintHud(true);
  resize();
  window.addEventListener("resize", resize);

  if (sim) {
    frameXrsimPreview();
    canvas.style.display = "block";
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
        frameXrsimPreview();
      }
    });
    canvas.addEventListener("pointerdown", (e) => selectAt(e.clientX, e.clientY));
  }

  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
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
    updateRelativityScene(bits, state, t);
    if (vrInput) vrInput.update(dt);
    if (sim && (comfort.yawDeg || 0)) rig.rotation.y = comfort.yawRad;
    paintHud(false);
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);

  const diag = {
    moduleId: "relativity",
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
    c: C,
    lightspeedRide: false,
  };
  window.__POPBOARD_XRSIM__ = diag;

  return { session, state, diag, canvas, sim };
}

if (typeof window !== "undefined") {
  const sim = new URLSearchParams(location.search).get("xrsim") === "1";
  const ride = new URLSearchParams(location.search).get("mode") === "lightspeed-ride";
  if (sim && !ride) startRelativityVR();
}
