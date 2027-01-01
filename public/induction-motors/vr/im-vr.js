// Induction and Motors VR entry: 1:1 hand-drag speed, ?xrsim=1 preview.
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession, VRInput, createVRComfort, isReducedMotion
} from "../../shared/vr-kit/index.js";
import {
  coilEmf, linkage, magnetRun, genPeak, rms, omega, genEmf, CIRCUIT_R
} from "../induction-physics.js";
import {
  defaultInductionState, handDragVelocity, vrToPhysX, DISCLAIMERS, expectedPeakMv
} from "./im-vr-faraday.js";
import { stepMotor, motorReadouts } from "./im-vr-motor.js";
import {
  inductionConsoleLayout, inductionBoardLayout, hitItem, sliderValueAt, CON_W, CON_H, BOARD_W, BOARD_H,
  panelPose, EYE_Y, PANEL_WORLD_W, PREVIEW_CAMERA_Z, PREVIEW_FOV
} from "./im-vr-panel-layout.js";
import { paintLayout, configureTexture, canvasTextDraws } from "./im-vr-panels.js";
import { effectivePx, meshWorldWidth } from "./im-vr-text.js";
import { buildInductionScene, VIEWPOINTS } from "./im-vr-scene.js";

const CON_WLD = PANEL_WORLD_W;

function makePanel(scene, w, h, worldW) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.dataset.vrPanel = "1";
  canvas.height = h;
  const tex = configureTexture(THREE, new THREE.CanvasTexture(canvas));
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW, worldW * h / w),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );
  scene.add(mesh);
  return { canvas, tex, mesh, worldW };
}

function fitPanel(panel, layout) {
  if (panel.canvas.width === layout.w && panel.canvas.height === layout.h) return;
  panel.canvas.width = layout.w;
  panel.canvas.dataset.vrPanel = "1";
  panel.canvas.height = layout.h;
  panel.mesh.geometry.dispose();
  panel.mesh.geometry = new THREE.PlaneGeometry(panel.worldW, panel.worldW * layout.h / layout.w);
  panel.tex.needsUpdate = true;
}

function panelPixel(mesh, point, W, H, worldW) {
  const p = mesh.worldToLocal(point.clone());
  const worldH = worldW * H / W;
  return { px: (p.x / worldW + 0.5) * W, py: (0.5 - p.y / worldH) * H };
}

export async function startInductionVR({ xrsim = false } = {}) {
  if (window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.moduleId === "induction-motors") return window.__POPBOARD_XRSIM__;

  const state = defaultInductionState(location.search);
  const calm = isReducedMotion() || new URLSearchParams(location.search).get("calm") === "1";
  if (calm) state.playing = false;
  const mSign = () => (state.pole === "S" ? -state.magM : state.magM);

  const canvas = document.createElement("canvas");
  canvas.className = "im-xrsim-canvas";
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100%", height: "100%", zIndex: "80", display: xrsim ? "block" : "none" });
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.xr.enabled = true;
  renderer.shadowMap.enabled = false;

  const built = buildInductionScene(THREE, renderer);
  const { scene } = built;
  const camera = new THREE.PerspectiveCamera(PREVIEW_FOV, 1, 0.05, 30);
  camera.position.set(0, 1.22, xrsim ? PREVIEW_CAMERA_Z : 0);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);

  const eye = new THREE.Vector3(0, EYE_Y, xrsim ? PREVIEW_CAMERA_Z : 0);
  const consoleP = makePanel(scene, CON_W, CON_H, CON_WLD);
  const conPose = panelPose(34);
  consoleP.mesh.position.set(conPose.x, conPose.y, conPose.z);
  consoleP.mesh.lookAt(eye.x, consoleP.mesh.position.y, eye.z);
  consoleP.mesh.rotation.x = 0;
  consoleP.mesh.rotation.z = 0;
  const boardP = makePanel(scene, BOARD_W, BOARD_H, CON_WLD);
  const boardPose = panelPose(-34);
  boardP.mesh.position.set(boardPose.x, boardPose.y, boardPose.z);
  boardP.mesh.lookAt(eye.x, boardP.mesh.position.y, eye.z);
  boardP.mesh.rotation.x = 0;
  boardP.mesh.rotation.z = 0;

  const comfort = createVRComfort({ rig, viewpoints: VIEWPOINTS });
  let panelsVisible = true;
  let dirty = true;
  let vrInput = null;
  let tRun = 0;
  let lastMagX = state.magnetX;
  const raycaster = new THREE.Raycaster();

  function resize() {
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }
  window.addEventListener("resize", resize);
  resize();

  function applyControl(id, px) {
    if (!id) return;
    if (id.startsWith("mode:")) state.mode = id.slice(5);
    else if (id.startsWith("turns:")) state.turns = Number(id.slice(6));
    else if (id === "flip") state.pole = state.pole === "N" ? "S" : "N";
    else if (id === "auto") state.autoPass = !state.autoPass;
    else if (id === "fields") state.fieldLines = !state.fieldLines;
    else if (id === "commutator") state.commutator = !state.commutator;
    else if (id === "vectors") state.showVectors = !state.showVectors;
    else if (id === "play") state.playing = !state.playing;
    else if (id === "step") state.theta = (state.theta + Math.PI / 4) % (Math.PI * 2);
    else if (id.startsWith("genN:")) state.genN = Number(id.slice(5));
    else if (id === "spin") state.autoSpin = !state.autoSpin;
    else if (id === "flux") state.showFlux = !state.showFlux;
    else if (id === "eqToggle") state.equationsOpen = !state.equationsOpen;
    else if (id.startsWith("slider:")) {
      const key = id.slice(7);
      const item = inductionConsoleLayout(state).items.find((i) => i.id === id);
      state[key] = sliderValueAt(item, px);
    } else if (id.startsWith("view:")) {
      state.viewpoint = Number(id.slice(5));
      comfort.setViewpoint(VIEWPOINTS[state.viewpoint].id);
    } else if (id === "reset") {
      Object.assign(state, defaultInductionState(location.search));
      comfort.setViewpoint(VIEWPOINTS[0].id);
    } else if (id === "recenter") {
      state.viewpoint = 0;
      comfort.setViewpoint(VIEWPOINTS[0].id);
    } else if (id === "exit") {
      if (session && session.isActive()) session.exitVR();
      else if (xrsim) {
        const q = new URLSearchParams(location.search);
        q.delete("xrsim");
        location.assign(location.pathname + (q.toString() ? "?" + q.toString() : "") + location.hash);
      }
    }
    dirty = true;
  }

  function telemetryRows() {
    if (state.mode === "faraday") {
      return [
        { label: "Position", value: (state.magnetX * 100).toFixed(1) + " cm" },
        { label: "Speed", value: state.magnetV.toFixed(2) + " m/s" },
        { label: "EMF", value: (state.emf * 1000).toFixed(2) + " mV" }
      ];
    }
    if (state.mode === "motor") {
      const r = motorReadouts(state.motorI, state.motorB, state.theta, state.commutator);
      return [
        { label: "Force", value: r.F.toFixed(3) + " N" },
        { label: "Torque", value: r.tau.toFixed(4) + " N m" },
        { label: "Angle", value: (state.theta * 180 / Math.PI).toFixed(0) + " deg" }
      ];
    }
    const w = omega(state.genF);
    const peak = genPeak(state.genN, state.genB, 0.01, w);
    return [
      { label: "Peak EMF", value: peak.toFixed(2) + " V" },
      { label: "RMS EMF", value: rms(peak).toFixed(2) + " V" },
      { label: "Frequency", value: state.genF + " Hz" }
    ];
  }

  function redraw() {
    const consoleLayout = inductionConsoleLayout(state);
    const boardLayout = inductionBoardLayout(state);
    fitPanel(consoleP, consoleLayout);
    fitPanel(boardP, boardLayout);
    paintLayout(consoleP.canvas, consoleLayout);
    paintLayout(boardP.canvas, boardLayout, {
      rows: telemetryRows(),
      equations: ["emf = -d(N Phi)/dt", "tau = N I A B sin(theta)"],
      disclaimer: ["Point-dipole magnet model"]
    });
    consoleP.tex.needsUpdate = true;
    boardP.tex.needsUpdate = true;
    dirty = false;
  }

  function selectMesh(hit) {
    const panel = hit.object === consoleP.mesh ? consoleP : boardP;
    const layout = hit.object === consoleP.mesh ? inductionConsoleLayout(state) : inductionBoardLayout(state);
    const pix = panelPixel(hit.object, hit.point, panel.canvas.width, panel.canvas.height, CON_WLD);
    const item = hitItem(layout, pix.px, pix.py);
    if (item) applyControl(item.id, pix.px);
  }

  canvas.addEventListener("click", (e) => {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects([consoleP.mesh, boardP.mesh], false);
    if (hits[0]) selectMesh(hits[0]);
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "1") applyControl("view:0");
    if (e.key === "2") applyControl("view:1");
    if (e.key === "3") applyControl("view:2");
    if (e.key === "q" || e.key === "Q") comfort.snapTurn(1);
    if (e.key === "e" || e.key === "E") comfort.snapTurn(-1);
  });

  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
        onSelectStart: (i, ray) => {
          raycaster.set(ray.origin, ray.dir);
          const hits = raycaster.intersectObjects([consoleP.mesh, boardP.mesh], false);
          if (hits[0]) selectMesh(hits[0]);
        },
        onThumbstick: (i, axes) => { if (i === 1) comfort.processThumbstick(axes.x); },
        onTogglePanel: () => { panelsVisible = !panelsVisible; }
      });
    },
    onSessionStart: () => { canvas.style.display = "block"; },
    onSessionEnd: () => { canvas.style.display = xrsim ? "block" : "none"; }
  });

  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state.playing && !calm) tRun += dt;
    if (state.mode === "faraday") {
      if (state.autoPass) {
        const run = magnetRun(tRun, state.speed);
        state.magnetX = run.x;
        state.magnetV = run.vx;
      } else {
        state.magnetV = handDragVelocity(state.magnetX - lastMagX, dt);
      }
      lastMagX = state.magnetX;
      state.emf = coilEmf(mSign(), state.turns, state.magnetX, state.magnetV);
    } else if (state.mode === "motor" && state.playing && !calm) {
      const st = { theta: state.theta, omega: state.omega };
      stepMotor(st, dt, state.motorI, state.motorB, state.commutator);
      state.theta = st.theta;
      state.omega = st.omega;
    } else if (state.mode === "generator" && state.playing && !calm && state.autoSpin) {
      state.theta = (state.theta + omega(0.5) * dt) % (Math.PI * 2);
    }
    built.applyState(state);
    consoleP.mesh.visible = panelsVisible;
    boardP.mesh.visible = panelsVisible;
    if (dirty) redraw();
    if (vrInput) vrInput.update(dt);
    renderer.render(scene, camera);
  });

  const handle = {
    moduleId: "induction-motors",
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() {
      return {
        mode: state.mode, turns: state.turns, pole: state.pole, magM: state.magM, speed: state.speed,
        magnetX: state.magnetX, magnetV: state.magnetV, emf: state.emf, commutator: state.commutator,
        motorI: state.motorI, motorB: state.motorB, genN: state.genN, genF: state.genF, genB: state.genB, theta: state.theta
      };
    },
    get panels() { return { console: inductionConsoleLayout(state), board: inductionBoardLayout(state) }; },
    viewpoints: VIEWPOINTS,
    selectControl(id) { applyControl(id); return handle.state; },
    setViewpoint(index) { applyControl("view:" + index); return state.viewpoint; },
    sessionActive() { return !!(session && session.isActive()); },
    aimController(i, px, py) {
      const mesh = consoleP.mesh;
      mesh.updateWorldMatrix(true, false);
      const worldW = mesh.geometry.parameters.width;
      const worldH = mesh.geometry.parameters.height;
      const local = new THREE.Vector3((px / consoleP.canvas.width - 0.5) * worldW, (0.5 - py / consoleP.canvas.height) * worldH, 0.02);
      const world = mesh.localToWorld(local);
      const normal = new THREE.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
      const ctrl = renderer.xr.getController(i);
      if (ctrl.parent) ctrl.parent.updateWorldMatrix(true, true);
      const origin = world.clone().addScaledVector(normal, 0.35);
      if (ctrl.parent) ctrl.position.copy(ctrl.parent.worldToLocal(origin.clone()));
      else ctrl.position.copy(origin);
      ctrl.matrixAutoUpdate = true;
      ctrl.lookAt(origin.clone().sub(world).add(origin));
      ctrl.updateMatrix();
      ctrl.updateMatrixWorld(true);
    },
    redrawNow() { dirty = true; redraw(); },
    controller(i) { return renderer.xr.getController(i); },
    clearance() {
      scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      const cam = new THREE.Vector3();
      camera.getWorldPosition(cam);
      const raycaster = new THREE.Raycaster();
      const panels = [consoleP.mesh, boardP.mesh];
      const blocked = [];
      for (const mesh of panels) {
        const w = mesh.geometry.parameters.width;
        const h = mesh.geometry.parameters.height;
        for (const u of [-0.42, 0, 0.42]) {
          for (const v of [-0.42, 0, 0.42]) {
            const target = mesh.localToWorld(new THREE.Vector3(u * w, v * h, 0));
            const dir = target.clone().sub(cam);
            const dist = dir.length();
            raycaster.set(cam, dir.normalize());
            const hit = raycaster.intersectObjects(scene.children, true).find((row) => row.object.isMesh && row.object.visible && row.object !== consoleP.mesh && row.object !== boardP.mesh && !(row.object.material && row.object.material.transparent && row.object.material.opacity < 0.05) && row.distance < dist - 0.02);
            if (hit) blocked.push({ panel: mesh === consoleP.mesh ? "console" : "board", distance: hit.distance, panelDistance: dist });
          }
        }
      }
      return blocked;
    },
    fireKitSelect(i) {
      const ctrl = renderer.xr.getController(i);
      ctrl.updateMatrixWorld(true);
      ctrl.dispatchEvent({ type: "selectstart" });
    },
    textMetrics() {
      const pack = (mesh, canvas) => {
        const worldW = meshWorldWidth(mesh) || CON_WLD;
        const mapped = canvasTextDraws(canvas).map((d) => ({ ...d, effectivePx: effectivePx(d.drawnPx, worldW, canvas.width) }));
        const minEffectivePx = mapped.length ? Math.min(...mapped.map((r) => r.effectivePx)) : 0;
        return { worldWidthM: worldW, canvasWidth: canvas.width, canvasHeight: canvas.height, minEffectivePx, draws: mapped };
      };
      return { console: pack(consoleP.mesh, consoleP.canvas), board: pack(boardP.mesh, boardP.canvas) };
    },
    peakMv: expectedPeakMv(2, 10, 1),
    linkageNow: () => linkage(mSign(), state.turns, state.magnetX),
    current: () => state.emf / CIRCUIT_R,
    genEmfNow: () => genEmf(state.genN, state.genB, 0.01, omega(state.genF), tRun),
    vrToPhysX,
    enterVR: () => session.enterVR()
  };
  window.__POPBOARD_XRSIM__ = handle;
  redraw();
  return handle;
}

if (typeof window !== "undefined") {
  const xrsim = new URLSearchParams(location.search).get("xrsim") === "1";
  if (xrsim) {
    startInductionVR({ xrsim: true });
    if (!document.querySelector(".vr-kit-exit-preview, #im-exit-preview")) {
      const exit = document.createElement("button");
      exit.id = "im-exit-preview";
      exit.type = "button";
      exit.textContent = "Exit VR Preview";
      Object.assign(exit.style, {
        position: "fixed", top: "12px", right: "12px", zIndex: "10000", minHeight: "44px",
        padding: "8px 16px", borderRadius: "999px", background: "#2A1B18", border: "2px solid #D55E00",
        color: "#F4EFE6", font: "600 14px/1.2 Inter, system-ui, sans-serif", cursor: "pointer"
      });
      exit.addEventListener("click", () => {
        const q = new URLSearchParams(location.search);
        q.delete("xrsim");
        location.assign(location.pathname + (q.toString() ? "?" + q.toString() : "") + location.hash);
      });
      document.body.appendChild(exit);
    }
  }
}
