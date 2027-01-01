// Luminosity & Brightness VR entry: WebXR session, ?xrsim=1 preview, HUD, comfort.

import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRComfort, isReducedMotion } from "../../shared/vr-kit/index.js";
import {
  defaultState,
  applyPreset,
  derivedStar,
  stefanBoltzmannL,
  clearCatalogPreset,
  T_SUN,
} from "./lum-vr-model.js";
import { layoutConsole, layoutBoard, hitTest, SNAP_TURN_DEG, ALLOW_SMOOTH_YAW, DRAW_CALL_BUDGET, TRIANGLE_BUDGET, CONSOLE_W, BOARD_W, BOARD_H, PANEL_FONT, EXIT_VR_ID, hitPxAtStandardScale } from "./lum-vr-panel-layout.js";
import { paintConsole, paintBoard } from "./lum-vr-panels.js";
import { instrumentPanel, summarizePanel, PX_PER_M } from "./lum-vr-effective.js";
import { buildLuminosityScene, updateLuminosityScene, railDistanceFromX } from "./lum-vr-scene.js";
import { updatePips } from "./lum-vr-shells.js";

const EYE_SEATED = 1.05;
const EYE_STANDING = 1.2;
const ARC_R = 1.20;
const ARC_YAW = 30 * Math.PI / 180;
const PANEL_Y_OFF = -0.15;
const TARGET_EFFECTIVE = 56.5;
const SIM_FOV = 72;

function worldHeightForCanvas(canvasH) {
  return (TARGET_EFFECTIVE * canvasH) / (PANEL_FONT * PX_PER_M);
}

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

function faceEye(mesh, eye) {
  const dx = eye.x - mesh.position.x;
  const dz = eye.z - mesh.position.z;
  mesh.rotation.set(0, Math.atan2(dx, dz), 0);
}

function countBudget(renderer) {
  const info = renderer.info.render;
  return { drawCalls: info.calls, triangles: info.triangles };
}

export async function startLuminosityVR(opts = {}) {
  if (bootPromise) return bootPromise;
  bootPromise = boot(opts);
  return bootPromise;
}

async function boot() {
  const sim = qs().get("xrsim") === "1";
  const calm = qs().get("calm") === "1" || isReducedMotion();
  const state = defaultState();
  state.playing = !calm;
  state.consolePage = "main";
  state.eyeY = EYE_STANDING;
  state.standing = true;

  const canvas = document.createElement("canvas");
  canvas.className = "lum-xr-canvas";
  canvas.setAttribute("aria-label", "Luminosity VR diorama");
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
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 20);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);

  const bits = buildLuminosityScene(THREE, state.eyeY);
  scene.add(bits.root);

  const conH = layoutConsole(state).height;
  const con = makePanel(CONSOLE_W, conH, worldHeightForCanvas(conH) * (CONSOLE_W / conH));
  const board = makePanel(BOARD_W, BOARD_H, worldHeightForCanvas(BOARD_H) * (BOARD_W / BOARD_H));
  instrumentPanel(con, "console");
  instrumentPanel(board, "board");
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
    { id: "aperture", position: [0.62, -0.02, -0.95], yawDeg: 90 },
    { id: "compare", position: [-0.28, 0.08, -0.25], yawDeg: 0 },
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
  let grabbing = false;
  let vrInput = null;
  let session = null;
  const raycaster = new THREE.Raycaster();

  function placePanels() {
    const eye = new THREE.Vector3();
    camera.getWorldPosition(eye);
    const panelY = eye.y + PANEL_Y_OFF;
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    forward.y = 0;
    if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
    forward.normalize();
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const ahead = ARC_R * Math.cos(ARC_YAW);
    const side = ARC_R * Math.sin(ARC_YAW);
    con.mesh.position.set(
      eye.x + forward.x * ahead - right.x * side,
      panelY,
      eye.z + forward.z * ahead - right.z * side,
    );
    board.mesh.position.set(
      eye.x + forward.x * ahead + right.x * side,
      panelY,
      eye.z + forward.z * ahead + right.z * side,
    );
    con.mesh.lookAt(eye.x, panelY, eye.z);
    board.mesh.lookAt(eye.x, panelY, eye.z);
    con.mesh.rotation.set(0, con.mesh.rotation.y, 0);
    board.mesh.rotation.set(0, board.mesh.rotation.y, 0);
    if (sim) {
      const viewQ = new THREE.Quaternion();
      camera.getWorldQuaternion(viewQ);
      con.mesh.quaternion.copy(viewQ);
      board.mesh.quaternion.copy(viewQ);
    }
    con.mesh.visible = panelsVisible;
    board.mesh.visible = panelsVisible;
  }

  function syncConsoleCanvas() {
    const h = layoutConsole(state).height;
    if (con.canvas.height === h) return;
    con.canvas.height = h;
    con.ctx = con.canvas.getContext("2d");
    instrumentPanel(con, "console");
    con.tex.dispose();
    con.tex = new THREE.CanvasTexture(con.canvas);
    con.tex.colorSpace = THREE.SRGBColorSpace;
    con.tex.generateMipmaps = false;
    con.tex.minFilter = THREE.LinearFilter;
    con.tex.magFilter = THREE.LinearFilter;
    con.mesh.material.map = con.tex;
    con.mesh.material.needsUpdate = true;
    con.mesh.geometry.dispose();
    const worldH = worldHeightForCanvas(h);
    const worldW = worldH * (CONSOLE_W / h);
    con.mesh.geometry = new THREE.PlaneGeometry(worldW, worldH);
  }

  function paintHud(force) {
    const now = performance.now();
    if (!force && !dirty && now - lastHud < 1000 / 15) return;
    lastHud = now;
    syncConsoleCanvas();
    con.samples = [];
    board.samples = [];
    paintConsole(con.ctx, state, hoverId);
    paintBoard(board.ctx, state);
    con.tex.needsUpdate = true;
    board.tex.needsUpdate = true;
    dirty = false;
  }

  function applyControl(id) {
    if (id === "page-main") state.consolePage = "main";
    else if (id === "page-stars") state.consolePage = "stars";
    else if (id === "page-adjust") state.consolePage = "adjust";
    else if (id === "page-distance") state.consolePage = "distance";
    else if (id === "eq-toggle") state.equationsOpen = !state.equationsOpen;
    else if (id === "caption-toggle") state.captionOpen = !state.captionOpen;
    else if (id === "mode-shell") { state.mode = "shell"; state.shellMode = true; state.compare = false; }
    else if (id === "mode-builder") { state.mode = "builder"; state.shellMode = false; }
    else if (id === "mode-compare") { state.mode = "compare"; state.compare = true; }
    else if (id === "dist-half") state.starA.d = Math.max(0.1, state.starA.d * 0.5);
    else if (id === "dist-1x") state.starA.d = state.shellMode ? state.d0 : 1;
    else if (id === "dist-2x") state.starA.d = state.shellMode ? 2 * state.d0 : 2;
    else if (id === "dist-3x") state.starA.d = state.shellMode ? 3 * state.d0 : 3;
    else if (id === "dist-10pc") state.starA.d = 10;
    else if (id === "L-down") { state.starA.L = Math.max(0.01, state.starA.L / 1.4); clearCatalogPreset(state.starA); }
    else if (id === "L-up") { state.starA.L = Math.min(100000, state.starA.L * 1.4); clearCatalogPreset(state.starA); }
    else if (id === "d-down") state.starA.d = Math.max(0.1, state.starA.d / 1.25);
    else if (id === "d-up") state.starA.d = Math.min(802, state.starA.d * 1.25);
    else if (id === "A-down") { state.starA.A = Math.max(0, (state.starA.A || 0) - 0.2); state.dustA = state.starA.A; }
    else if (id === "A-up") { state.starA.A = Math.min(2, (state.starA.A || 0) + 0.2); state.dustA = state.starA.A; }
    else if (id === "R-down") { state.starA.R = Math.max(0.1, state.starA.R / 1.3); state.starA.L = stefanBoltzmannL(state.starA.R, state.starA.T); clearCatalogPreset(state.starA); }
    else if (id === "R-up") { state.starA.R = Math.min(100, state.starA.R * 1.3); state.starA.L = stefanBoltzmannL(state.starA.R, state.starA.T); clearCatalogPreset(state.starA); }
    else if (id === "T-down") { state.starA.T = Math.max(2800, state.starA.T - 200); state.starA.L = stefanBoltzmannL(state.starA.R, state.starA.T); clearCatalogPreset(state.starA); }
    else if (id === "T-up") { state.starA.T = Math.min(30000, state.starA.T + 200); state.starA.L = stefanBoltzmannL(state.starA.R, state.starA.T); clearCatalogPreset(state.starA); }
    else if (id === "view-1") setView(0);
    else if (id === "view-2") setView(1);
    else if (id === "view-3") setView(2);
    else if (id === "graph-scale") state.graphLog = !state.graphLog;
    else if (id === "reset") {
      const fresh = defaultState();
      state.starA = { ...fresh.starA };
      state.starB = { ...fresh.starB };
      state.mode = fresh.mode;
      state.shellMode = fresh.shellMode;
      state.compare = false;
      state.consolePage = "main";
    }
    else if (id && id.startsWith("preset-")) {
      const map = { sirius: "Sirius", vega: "Vega", sun: "Sun", proxima: "Proxima Centauri", betelgeuse: "Betelgeuse", rigel: "Rigel", deneb: "Deneb" };
      applyPreset(state, map[id.slice(7)]);
      state.shellMode = false;
    }
    else if (id === EXIT_VR_ID) {
      if (session && session.isActive()) session.exitVR();
      else if (sim) canvas.style.display = "none";
      return;
    }
    dirty = true;
    updateLuminosityScene(bits, state);
  }

  function setView(i) {
    state.viewIndex = i;
    fadeT = 0.18;
    comfort.setViewpoint(viewpoints[i].id, { blink: false });
    if (sim) applySimCamera();
    placePanels();
  }

  function panelInFrame(mesh, margin) {
    mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld(true);
    const pos = mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera);
      if (v.x < -1 + margin || v.x > 1 - margin || v.y < -1 + margin || v.y > 1 - margin) return false;
    }
    return true;
  }

  function framingReport() {
    const panels = [
      { name: "console", mesh: con.mesh },
      { name: "board", mesh: board.mesh },
    ];
    return {
      width: canvas.clientWidth || window.innerWidth,
      height: canvas.clientHeight || window.innerHeight,
      fov: camera.fov,
      aspect: camera.aspect,
      panels: panels.map((p) => ({ name: p.name, inFrame: panelInFrame(p.mesh, 0.02) })),
      allInFrame: panels.every((p) => panelInFrame(p.mesh, 0.02)),
    };
  }

  function fitPortraitPreview() {
    if (!sim) return;
    camera.fov = SIM_FOV;
    camera.updateProjectionMatrix();
    if (camera.aspect >= 1) return;
    for (let fov = SIM_FOV; fov <= 120; fov += 1) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
      if (panelInFrame(con.mesh, 0.02) && panelInFrame(board.mesh, 0.02)) return;
    }
  }

  function applySimCamera() {
    const y = state.eyeY;
    camera.fov = SIM_FOV;
    camera.updateProjectionMatrix();
    if (state.viewIndex === 0) {
      camera.position.set(0, y, 0.72);
      camera.lookAt(0, y - 0.15, -1.05);
    } else if (state.viewIndex === 1) {
      camera.position.set(0.28, y - 0.02, 0.62);
      camera.lookAt(0.28, y - 0.15, -1.05);
    } else {
      camera.position.set(-0.22, y + 0.04, 0.58);
      camera.lookAt(-0.22, y - 0.15, -1.05);
    }
    fitPortraitPreview();
  }

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    if (sim) {
      applySimCamera();
      placePanels();
    }
  }

  function hitPanel(mesh, origin, dir, panel, layout) {
    if (!mesh.visible) return null;
    raycaster.set(origin, dir);
    const hit = raycaster.intersectObject(mesh, false)[0];
    if (!hit || !hit.uv) return null;
    return hitTest(layout, hit.uv.x * panel.canvas.width, (1 - hit.uv.y) * panel.canvas.height);
  }

  function handleControllerSelect(i, ray) {
    if (!ray) return null;
    const conHit = hitPanel(con.mesh, ray.origin, ray.dir, con, layoutConsole(state));
    if (conHit) {
      applyControl(conHit.id);
      return conHit;
    }
    const boardHit = hitPanel(board.mesh, ray.origin, ray.dir, board, layoutBoard());
    if (boardHit) applyControl(boardHit.id);
    return boardHit;
  }

  function rayAtButton(id) {
    const layout = layoutConsole(state);
    const b = layout.buttons.find((item) => item.id === id);
    if (!b) return null;
    con.mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld(true);
    const u = (b.x + b.w / 2) / con.canvas.width;
    const v = 1 - (b.y + b.h / 2) / con.canvas.height;
    const local = new THREE.Vector3((u - 0.5) * con.mesh.geometry.parameters.width, (v - 0.5) * con.mesh.geometry.parameters.height, 0);
    const world = local.applyMatrix4(con.mesh.matrixWorld);
    const origin = new THREE.Vector3();
    camera.getWorldPosition(origin);
    return { origin, dir: world.sub(origin).normalize() };
  }

  function selectAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const targets = [];
    if (con.mesh.visible) targets.push(con.mesh);
    if (board.mesh.visible) targets.push(board.mesh);
    targets.push(bits.sled);
    const hits = raycaster.intersectObjects(targets, true);
    if (!hits.length) return;
    if (hits[0].object === con.mesh || hits[0].object.parent === con.mesh) {
      const uv = hits[0].uv;
      const b = hitTest(layoutConsole(state), uv.x * con.canvas.width, (1 - uv.y) * con.canvas.height);
      if (b) applyControl(b.id);
    } else if (hits[0].object === board.mesh || hits[0].object.parent === board.mesh) {
      const uv = hits[0].uv;
      const b = hitTest(layoutBoard(), uv.x * board.canvas.width, (1 - uv.y) * board.canvas.height);
      if (b) applyControl(b.id);
    }
  }

  updateLuminosityScene(bits, state);
  paintHud(true);
  resize();
  window.addEventListener("resize", resize);

  if (sim) {
    camera.position.set(0, state.eyeY, 0);
    applySimCamera();
    placePanels();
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
        applySimCamera();
        placePanels();
      }
    });
    canvas.addEventListener("pointerdown", (e) => {
      if (e.shiftKey) grabbing = true;
      else selectAt(e.clientX, e.clientY);
    });
    canvas.addEventListener("pointerup", () => { grabbing = false; });
    canvas.addEventListener("pointermove", (e) => {
      if (!grabbing) return;
      const rect = canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -bits.sled.position.y);
      const pt = new THREE.Vector3();
      if (raycaster.ray.intersectPlane(plane, pt)) {
        state.starA.d = railDistanceFromX(pt.x, bits.star.x, state);
        dirty = true;
      }
    });
  }

  const inputCallbacks = {
    onSelectStart: (i, ray) => handleControllerSelect(i, ray),
    onSqueezeStart: () => { grabbing = true; },
    onSqueezeEnd: () => { grabbing = false; },
    onThumbstick: (i, axes) => {
      if (i === 1) comfort.processThumbstick(axes.x);
      if (i === 0 && Math.abs(axes.y) > 0.65) {
        state.starA.d = Math.max(0.1, Math.min(802, state.starA.d * (axes.y > 0 ? 1.04 : 0.96)));
        dirty = true;
      }
    },
    onTogglePanel: () => { panelsVisible = !panelsVisible; placePanels(); },
  };

  function ensureKitInput() {
    if (vrInput) return;
    vrInput = new VRInput(THREE, renderer, scene, inputCallbacks);
    window.__vrKitTarget0 = renderer.xr.getController(0);
    window.__vrKitTarget1 = renderer.xr.getController(1);
  }

  function aimKit(i, buttonId) {
    ensureKitInput();
    const ray = rayAtButton(buttonId);
    const controller = renderer.xr.getController(i);
    const auto = controller.matrixAutoUpdate;
    controller.matrixAutoUpdate = true;
    controller.position.copy(ray.origin);
    const aim = new THREE.Matrix4().lookAt(ray.origin, ray.origin.clone().add(ray.dir), new THREE.Vector3(0, 1, 0));
    controller.quaternion.setFromRotationMatrix(aim);
    controller.updateMatrixWorld(true);
    controller.matrixAutoUpdate = auto;
  }

  if (sim) ensureKitInput();

  session = createVRSession({
    renderer,
    onBuildRig: () => { ensureKitInput(); },
    onSessionStart: () => { canvas.style.display = "block"; placePanels(); },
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
    updateLuminosityScene(bits, state);
    updatePips(THREE, bits.shells, t, new THREE.Vector3(bits.star.x, bits.star.y, bits.star.z), !state.playing);
    if (vrInput) vrInput.update(dt);
    if (sim && (comfort.yawDeg || 0)) {
      rig.rotation.y = comfort.yawRad;
    }
    paintHud(false);
    renderer.render(scene, camera);
  }
  renderer.setAnimationLoop(frame);

  const diag = {
    moduleId: "luminosity",
    get drawCalls() { return countBudget(renderer).drawCalls; },
    get triangles() { return countBudget(renderer).triangles; },
    get state() {
      return {
        mode: state.mode,
        consolePage: state.consolePage,
        starA: { ...state.starA },
        starB: { ...state.starB },
        dustA: state.starA.A || 0,
        shellMode: state.shellMode,
        viewIndex: state.viewIndex,
        derived: derivedStar(state.starA),
      };
    },
    panels: { console: true, board: true },
    viewpoints: viewpoints.map((v) => v.id),
    selectControl: (id) => applyControl(id),
    selectRay: (i, ray) => handleControllerSelect(i, ray),
    rayAtButton: (id) => rayAtButton(id),
    aimKit: (i, id) => aimKit(i, id),
    panelClear: () => {
      const eye = new THREE.Vector3();
      camera.getWorldPosition(eye);
      const report = [];
      for (const mesh of [con.mesh, board.mesh]) {
        mesh.updateWorldMatrix(true, false);
        const center = new THREE.Vector3();
        mesh.getWorldPosition(center);
        const dir = center.clone().sub(eye);
        const dist = dir.length();
        raycaster.set(eye, dir.normalize());
        const hits = raycaster.intersectObjects(scene.children, true);
        let blocked = false;
        for (const hit of hits) {
          if (hit.object === mesh) break;
          if (hit.object === con.mesh || hit.object === board.mesh) continue;
          if (hit.object === fade || hit.object.type === "LineSegments" || hit.object.type === "Line") continue;
          if (hit.point && hit.point.y < eye.y - 0.7) continue;
          if (hit.distance < dist - 0.02) { blocked = true; break; }
        }
        report.push({ blocked });
      }
      return report.every((row) => !row.blocked);
    },
    exited: () => canvas.style.display === "none",
    setViewpoint: (i) => setView(i),
    budget: { drawCalls: DRAW_CALL_BUDGET, triangles: TRIANGLE_BUDGET },
    allowSmoothYaw: ALLOW_SMOOTH_YAW,
    snapTurnDeg: SNAP_TURN_DEG,
    tSun: T_SUN,
    effective: () => ({
      console: summarizePanel(con, "console"),
      board: summarizePanel(board, "board"),
    }),
    framing: () => framingReport(),
    legibility: () => {
      const eye = new THREE.Vector3();
      camera.getWorldPosition(eye);
      const rows = [];
      for (const panel of [con, board]) {
        panel.mesh.updateWorldMatrix(true, false);
        const center = new THREE.Vector3();
        panel.mesh.getWorldPosition(center);
        const dist = center.distanceTo(eye);
        const worldH = panel.mesh.geometry.parameters.height;
        for (const sample of panel.samples || []) {
          const glyphM = sample.drawn * worldH / panel.canvas.height;
          rows.push({ kind: "panel", text: sample.text, dist, deg: Math.atan(glyphM / dist) * 180 / Math.PI });
        }
      }
      return rows;
    },
    buttons: () => {
      const conLayout = layoutConsole(state);
      const boardLayout = layoutBoard();
      const conWorldW = worldHeightForCanvas(con.canvas.height) * (CONSOLE_W / con.canvas.height);
      const boardWorldW = worldHeightForCanvas(BOARD_H) * (BOARD_W / BOARD_H);
      const rows = [];
      for (const b of conLayout.buttons) {
        rows.push({
          panel: "console",
          id: b.id,
          canvasH: b.h,
          standardPx: hitPxAtStandardScale(b.h, CONSOLE_W, conWorldW),
        });
      }
      for (const b of boardLayout.buttons) {
        rows.push({
          panel: "board",
          id: b.id,
          canvasH: b.h,
          standardPx: hitPxAtStandardScale(b.h, BOARD_W, boardWorldW),
        });
      }
      return {
        minStandardPx: Math.min(...rows.map((r) => r.standardPx)),
        rows,
      };
    },
  };
  window.__POPBOARD_XRSIM__ = diag;

  return { session, state, diag, canvas, sim };
}

if (typeof window !== "undefined") {
  const sim = new URLSearchParams(location.search).get("xrsim") === "1";
  if (sim) startLuminosityVR();
}
