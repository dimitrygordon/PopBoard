// Light Spectra Sandbox VR entry: WebXR, ?xrsim=1, Kirchhoff modes.

import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRComfort, isReducedMotion } from "../../shared/vr-kit/index.js";
import {
  defaultState,
  wienPeakNm,
  stefan,
  velocityNonRelKms,
  newMystery,
  T_SUN,
} from "./sp-vr-model.js";
import { layoutConsole, layoutBoard, hitTest, SNAP_TURN_DEG, ALLOW_SMOOTH_YAW, DRAW_CALL_BUDGET, TRIANGLE_BUDGET, CONSOLE_W, BOARD_W, BOARD_H, PANEL_FONT, EXIT_VR_ID, hitPxAtStandardScale } from "./sp-vr-panel-layout.js";
import { paintConsole, paintBoard } from "./sp-vr-panels.js";
import { instrumentPanel, summarizePanel, PX_PER_M } from "./sp-vr-effective.js";
import { buildSpectraScene, updateSpectraScene } from "./sp-vr-scene.js";

const EYE_SEATED = 1.05;
const EYE_STANDING = 1.2;
const ARC_R = 1.20;
const ARC_YAW = 30 * Math.PI / 180;
const PANEL_Y_OFF = -0.15;
const TARGET_EFFECTIVE = 56.5;
const WALL_ARC = 1.4;
const WALL_RADIUS = 0.28;
const SIM_FOV = 72;

function worldHeightForCanvas(canvasH) {
  return (TARGET_EFFECTIVE * canvasH) / (PANEL_FONT * PX_PER_M);
}

let bootPromise = null;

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

export async function startSpectraVR() {
  if (bootPromise) return bootPromise;
  bootPromise = boot();
  return bootPromise;
}

async function boot() {
  const q = new URLSearchParams(location.search);
  const sim = q.get("xrsim") === "1";
  const calm = q.get("calm") === "1" || isReducedMotion();
  const state = defaultState();
  state.consolePage = "main";
  state.eyeY = EYE_STANDING;
  state.standing = true;
  state.playing = !calm;
  state.guessT = 5800;
  state.checkMsg = "";

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:80;background:#060A14;" + (sim ? "" : "display:none");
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

  const bits = buildSpectraScene(THREE, state.eyeY);
  scene.add(bits.root);
  const conH = layoutConsole(state).height;
  const con = makePanel(CONSOLE_W, conH, worldHeightForCanvas(conH) * (CONSOLE_W / conH));
  const board = makePanel(BOARD_W, BOARD_H, worldHeightForCanvas(BOARD_H) * (BOARD_W / BOARD_H));
  instrumentPanel(con, "console");
  instrumentPanel(board, "board");
  const wallPanel = {
    canvas: bits.spec.userData.canvas,
    ctx: bits.spec.userData.ctx,
    mesh: bits.spec.userData.wall,
  };
  instrumentPanel(wallPanel, "wall", WALL_RADIUS * WALL_ARC);
  scene.add(con.mesh, board.mesh);

  const viewpoints = [
    { id: "overview", position: [0, 0, 0], yawDeg: 0 },
    { id: "eyepiece", position: [0.14, -0.04, -0.52], yawDeg: -40 },
    { id: "chamber", position: [-0.34, -0.02, -0.48], yawDeg: 0 },
  ];
  const comfort = createVRComfort({ snapAngleDeg: SNAP_TURN_DEG, rig, viewpoints, initialViewpointId: "overview" });

  let panelsVisible = true;
  let hoverId = null;
  let dirty = true;
  let lastHud = 0;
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

  function panelOccluded(mesh, eye) {
    mesh.updateWorldMatrix(true, false);
    const center = new THREE.Vector3();
    mesh.getWorldPosition(center);
    const dir = center.clone().sub(eye);
    const dist = dir.length();
    if (dist < 1e-4) return false;
    raycaster.set(eye, dir.normalize());
    const hits = raycaster.intersectObjects(scene.children, true);
    for (const hit of hits) {
      if (hit.object === mesh) return false;
      if (hit.object === con.mesh || hit.object === board.mesh) continue;
      if (hit.point && hit.point.y < eye.y - 0.7) continue;
      if (hit.distance < dist - 0.02) return true;
    }
    return false;
  }

  function clearPanelOcclusion(mesh, eye) {
    for (let step = 0; step < 24 && panelOccluded(mesh, eye); step += 1) {
      mesh.position.lerp(eye, 0.12);
      mesh.lookAt(eye.x, mesh.position.y, eye.z);
      mesh.rotation.set(0, mesh.rotation.y, 0);
      if (sim) {
        const viewQ = new THREE.Quaternion();
        camera.getWorldQuaternion(viewQ);
        mesh.quaternion.copy(viewQ);
      }
    }
    if (panelOccluded(mesh, eye)) {
      mesh.material.depthTest = false;
      mesh.renderOrder = 20;
    } else {
      mesh.material.depthTest = true;
      mesh.renderOrder = 0;
    }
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

  function setView(i) {
    state.viewIndex = i;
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
      { name: "wall", mesh: wallPanel.mesh },
    ];
    return {
      width: canvas.clientWidth || innerWidth,
      height: canvas.clientHeight || innerHeight,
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
      if (panelInFrame(con.mesh, 0.02) && panelInFrame(board.mesh, 0.02) && panelInFrame(wallPanel.mesh, 0.02)) return;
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
      camera.position.set(0.22, y - 0.02, 0.18);
      camera.lookAt(0.16, y - 0.08, -1.32);
    } else {
      camera.position.set(-0.28, y - 0.02, 0.16);
      camera.lookAt(-0.22, y - 0.04, -1.20);
    }
    fitPortraitPreview();
  }

  function applyControl(id) {
    if (id === "page-main") state.consolePage = "main";
    else if (id === "page-elem") state.consolePage = "elem";
    else if (id === "page-tune") state.consolePage = "tune";
    else if (id === "eq-toggle") state.equationsOpen = !state.equationsOpen;
    else if (id && id.startsWith("mode-")) {
      state.mode = id.slice(5);
      state.lampOn = state.mode !== "emission";
      state.chamberIn = state.mode === "absorption" || state.mode === "workbench" || state.mode === "mystery";
      if (state.mode === "mystery") state.mystery = newMystery();
      if (state.mystery && state.mode === "mystery") {
        state.T = state.mystery.T;
        state.element1 = state.mystery.gases[0];
      }
    } else if (id === "optic-grating") state.opticType = "grating";
    else if (id === "optic-prism") state.opticType = "prism";
    else if (id === "T-down") state.T = Math.max(500, state.T - 200);
    else if (id === "T-up") state.T = Math.min(30000, state.T + 200);
    else if (id === "z-down") state.z = Math.max(-0.01, +(state.z - 0.01).toFixed(3));
    else if (id === "z-up") state.z = Math.min(0.1, +(state.z + 0.01).toFixed(3));
    else if (id === "view-1") setView(0);
    else if (id === "view-2") setView(1);
    else if (id === "view-3") setView(2);
    else if (id === "chamber") state.chamberIn = !state.chamberIn;
    else if (id === "check") {
      if (state.mystery) {
        const tErr = Math.abs(state.guessT - state.mystery.T) / state.mystery.T;
        state.checkMsg = tErr <= 0.2 ? "Temperature close" : "Check Wien peak";
      }
    } else if (id && id.startsWith("balmer-")) state.bohrN = Number(id.slice(7));
    else if (id && id.startsWith("el-")) state.element1 = id.slice(3);
    else if (id === "zoom-full") state.zoom = "full";
    else if (id === "axis-nm") state.axis = "nm";
    else if (id === "axis-ev") state.axis = "ev";
    else if (id === "reset") {
      const fresh = defaultState();
      Object.assign(state, fresh);
      state.consolePage = "main";
      state.checkMsg = "";
    }
    else if (id === EXIT_VR_ID) {
      if (session && session.isActive()) session.exitVR();
      else if (sim) canvas.style.display = "none";
      return;
    }
    dirty = true;
  }

  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    if (sim) {
      applySimCamera();
      placePanels();
    }
  }

  function handleControllerSelect(i, ray) {
    if (!ray) return null;
    raycaster.set(ray.origin, ray.dir);
    const targets = [];
    if (con.mesh.visible) targets.push(con.mesh);
    if (board.mesh.visible) targets.push(board.mesh);
    const hits = raycaster.intersectObjects(targets, false);
    if (!hits.length || !hits[0].uv) return null;
    const target = hits[0].object === board.mesh ? board : con;
    const layout = hits[0].object === board.mesh ? layoutBoard() : layoutConsole(state);
    const b = hitTest(layout, hits[0].uv.x * target.canvas.width, (1 - hits[0].uv.y) * target.canvas.height);
    if (b) applyControl(b.id);
    return b;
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
    const hits = raycaster.intersectObjects(targets, false);
    if (!hits.length || !hits[0].uv) return;
    const panel = hits[0].object === board.mesh ? board : con;
    const layout = hits[0].object === board.mesh ? layoutBoard() : layoutConsole(state);
    const b = hitTest(layout, hits[0].uv.x * panel.canvas.width, (1 - hits[0].uv.y) * panel.canvas.height);
    if (b) applyControl(b.id);
  }

  paintHud(true);
  resize();
  addEventListener("resize", resize);

  if (sim) {
    applySimCamera();
    placePanels();
    addEventListener("keydown", (e) => {
      if (e.key === "1") setView(0);
      if (e.key === "2") setView(1);
      if (e.key === "3") setView(2);
      if (e.key === "q" || e.key === "Q") comfort.snapTurn(1);
      if (e.key === "e" || e.key === "E") comfort.snapTurn(-1);
      if (e.key === "r" || e.key === "R") {
        state.standing = !state.standing;
        state.eyeY = state.standing ? EYE_STANDING : EYE_SEATED;
        applySimCamera();
        placePanels();
      }
    });
    canvas.addEventListener("pointerdown", (e) => selectAt(e.clientX, e.clientY));
  }

  const inputCallbacks = {
    onSelectStart: (i, ray) => handleControllerSelect(i, ray),
    onThumbstick: (i, axes) => {
      if (i === 1) comfort.processThumbstick(axes.x);
      if (i === 0 && Math.abs(axes.y) > 0.55) {
        state.cursorNm = Math.max(380, Math.min(750, state.cursorNm + (axes.y > 0 ? 4 : -4)));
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
    onSessionEnd: () => { canvas.style.display = sim ? "block" : "none"; vrInput && vrInput.dispose(); vrInput = null; },
  });

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const t = clock.getElapsedTime();
    const dt = clock.getDelta();
    wallPanel.samples = [];
    updateSpectraScene(bits, state, state.playing ? t : 0);
    if (vrInput) vrInput.update(dt);
    paintHud(false);
    renderer.render(scene, camera);
  });

  window.__POPBOARD_XRSIM__ = {
    moduleId: "spectra",
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() {
      return {
        mode: state.mode,
        opticType: state.opticType,
        T: state.T,
        element1: state.element1,
        element2: state.element2,
        colDensity: state.colDensity,
        gasTemp: state.gasTemp,
        z: state.z,
        axis: state.axis,
        zoom: state.zoom,
        mystery: state.mystery,
        viewIndex: state.viewIndex,
        derived: {
          wienPeakNm: wienPeakNm(state.T),
          stefanWm2: stefan(state.T),
          velocityKms: velocityNonRelKms(state.z),
        },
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
      return !panelOccluded(con.mesh, eye) && !panelOccluded(board.mesh, eye);
    },
    exited: () => canvas.style.display === "none",
    setViewpoint: (i) => setView(i),
    budget: { drawCalls: DRAW_CALL_BUDGET, triangles: TRIANGLE_BUDGET },
    allowSmoothYaw: ALLOW_SMOOTH_YAW,
    tSun: T_SUN,
    effective: () => ({
      console: summarizePanel(con, "console"),
      board: summarizePanel(board, "board"),
      wall: summarizePanel(wallPanel, "wall"),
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
        rows.push({ panel: "console", id: b.id, canvasH: b.h, standardPx: hitPxAtStandardScale(b.h, CONSOLE_W, conWorldW) });
      }
      for (const b of boardLayout.buttons) {
        rows.push({ panel: "board", id: b.id, canvasH: b.h, standardPx: hitPxAtStandardScale(b.h, BOARD_W, boardWorldW) });
      }
      return { minStandardPx: Math.min(...rows.map((r) => r.standardPx)), rows };
    },
  };

  return { session, state };
}

if (typeof window !== "undefined" && new URLSearchParams(location.search).get("xrsim") === "1") {
  startSpectraVR();
}
