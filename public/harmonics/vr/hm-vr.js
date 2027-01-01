// Harmonics VR entry: session, mute-by-default audio, ?xrsim=1 preview.
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession, VRInput, createVRComfort, isReducedMotion
} from "../../shared/vr-kit/index.js";
import {
  defaultHarmonicsState, stringSpeed, stringFundamental, stringHarmonic, stringWavelength,
  airFrequency, applyPreset, DISCLAIMERS, VISUAL_HZ
} from "./hm-vr-model.js";
import {
  harmonicsConsoleLayout, harmonicsBoardLayout, hitItem, sliderValueAt, CON_W, CON_H, BOARD_W, BOARD_H,
  panelPose, PANEL_WORLD_H, BOARD_WORLD_H, PREVIEW_CAMERA_Z, PREVIEW_FOV
} from "./hm-vr-panel-layout.js";
import { paintLayout, configureTexture, canvasTextDraws } from "./hm-vr-panels.js";
import { effectivePx, meshWorldWidth } from "./hm-vr-text.js";
import { PANEL_WORLD_W, BOARD_WORLD_W } from "./hm-vr-panel-layout.js";
import { buildHarmonicsScene, VIEWPOINTS } from "./hm-vr-scene.js";
import { createHarmonicsAudio } from "./hm-vr-audio.js";

function makePanel(scene, w, h, worldW) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.dataset.vrPanel = "1";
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
  panel.canvas.height = layout.h;
  panel.canvas.dataset.vrPanel = "1";
  panel.mesh.geometry.dispose();
  panel.mesh.geometry = new THREE.PlaneGeometry(panel.worldW, panel.worldW * layout.h / layout.w);
  panel.tex.needsUpdate = true;
}

function panelPixel(mesh, point, W, H, worldH) {
  const worldW = worldH * W / H;
  const p = mesh.worldToLocal(point.clone());
  return { px: (p.x / worldW + 0.5) * W, py: (0.5 - p.y / worldH) * H };
}

export async function startHarmonicsVR({ xrsim = false } = {}) {
  if (window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.moduleId === "harmonics") return window.__POPBOARD_XRSIM__;

  const state = defaultHarmonicsState();
  const calm = isReducedMotion() || new URLSearchParams(location.search).get("calm") === "1";
  if (calm) state.playing = false;
  state.audioMuted = true;
  const audio = createHarmonicsAudio();

  const canvas = document.createElement("canvas");
  canvas.className = "hm-xrsim-canvas";
  Object.assign(canvas.style, { position: "fixed", inset: "0", width: "100%", height: "100%", zIndex: "80", display: xrsim ? "block" : "none" });
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.xr.enabled = true;
  renderer.shadowMap.enabled = false;

  const built = buildHarmonicsScene(THREE, renderer);
  const { scene } = built;
  const camera = new THREE.PerspectiveCamera(PREVIEW_FOV, 1, 0.05, 30);
  camera.position.set(0, 1.22, xrsim ? PREVIEW_CAMERA_Z : 0);
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(camera);

  const eyeZ = xrsim ? PREVIEW_CAMERA_Z : 0;
  function faceEyeYaw(mesh) {
    mesh.lookAt(0, mesh.position.y, eyeZ);
    mesh.rotation.x = 0;
    mesh.rotation.z = 0;
  }
  const consoleP = makePanel(scene, CON_W, CON_H, PANEL_WORLD_W);
  const conPose = panelPose(34);
  consoleP.mesh.position.set(conPose.x, conPose.y, conPose.z);
  faceEyeYaw(consoleP.mesh);
  const boardP = makePanel(scene, BOARD_W, BOARD_H, BOARD_WORLD_W);
  const boardPose = panelPose(-34);
  boardP.mesh.position.set(boardPose.x, boardPose.y, boardPose.z);
  faceEyeYaw(boardP.mesh);

  const comfort = createVRComfort({ rig, viewpoints: VIEWPOINTS });
  let panelsVisible = true;
  let dirty = true;
  let vrInput = null;
  let tVis = 0;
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
    else if (id === "audio") {
      audio.toggle(state.harmonics, state.timF);
      state.audioMuted = audio.muted;
    } else if (id === "play") state.playing = !state.playing;
    else if (id === "pluck") state.phase = 0;
    else if (id === "eqToggle") state.equationsOpen = !state.equationsOpen;
    else if (id.startsWith("n:")) state.n = Number(id.slice(2));
    else if (id === "travel") state.showTraveling = !state.showTraveling;
    else if (id === "snap") state.driveF = Math.round(stringHarmonic(state.n, state.L, state.T, state.mu));
    else if (id === "nodes") state.showNodes = !state.showNodes;
    else if (id.startsWith("airn:")) {
      const h = Number(id.slice(5));
      state.airMode = state.airType === "openclosed" ? (h + 1) / 2 : h;
    } else if (id === "airType") {
      state.airType = state.airType === "openclosed" ? "openopen" : "openclosed";
      state.airMode = 1;
    } else if (id === "airView") {
      state.airView = state.airView === "both" ? "disp" : state.airView === "disp" ? "press" : "both";
    } else if (id.startsWith("preset:")) state.harmonics = applyPreset(id.slice(7));
    else if (id.startsWith("A:")) {
      const k = Number(id.slice(2));
      const item = harmonicsConsoleLayout(state).items.find((i) => i.id === id);
      state.harmonics[k - 1] = sliderValueAt(item, px);
    } else if (id.startsWith("view:")) {
      state.viewpoint = Number(id.slice(5));
      comfort.setViewpoint(VIEWPOINTS[state.viewpoint].id);
    } else if (id === "reset") {
      const fresh = defaultHarmonicsState();
      Object.assign(state, fresh, { harmonics: fresh.harmonics.slice(), audioMuted: true });
      audio.mute();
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
    if (state.mode === "air") {
      const fn = airFrequency(state.airType, state.airMode, state.airL, state.airTemp);
      return [
        { label: "Frequency", value: fn.toFixed(1) + " Hz" },
        { label: "Length", value: state.airL.toFixed(2) + " m" },
        { label: "Tube", value: state.airType === "openclosed" ? "Open-Closed" : "Open-Open" }
      ];
    }
    if (state.mode === "timbre") {
      return [
        { label: "Fundamental", value: state.timF + " Hz" },
        { label: "Partials", value: "A1 to A6" },
        { label: "Audio", value: state.audioMuted ? "Muted" : "On" }
      ];
    }
    const v = stringSpeed(state.T, state.mu);
    const f1 = stringFundamental(state.L, state.T, state.mu);
    return [
      { label: "Wave speed", value: v.toFixed(1) + " m/s" },
      { label: "Frequency", value: (state.n * f1).toFixed(1) + " Hz" },
      { label: "Wavelength", value: stringWavelength(state.n, state.L).toFixed(2) + " m" }
    ];
  }

  function redraw() {
    const consoleLayout = harmonicsConsoleLayout(state);
    const boardLayout = harmonicsBoardLayout(state);
    fitPanel(consoleP, consoleLayout);
    fitPanel(boardP, boardLayout);
    paintLayout(consoleP.canvas, consoleLayout);
    paintLayout(boardP.canvas, boardLayout, {
      rows: telemetryRows(),
      equations: ["v = sqrt(T/mu)", "f_n = n v / 2L"],
      disclaimer: ["Slow-motion visual: motion slowed to 0.9 Hz"]
    });
    consoleP.tex.needsUpdate = true;
    boardP.tex.needsUpdate = true;
    dirty = false;
  }

  function selectMesh(hit) {
    const panel = hit.object === consoleP.mesh ? consoleP : boardP;
    const layout = hit.object === consoleP.mesh ? harmonicsConsoleLayout(state) : harmonicsBoardLayout(state);
    const pix = panelPixel(hit.object, hit.point, panel.canvas.width, panel.canvas.height, panel.worldW * panel.canvas.height / panel.canvas.width);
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
    onSessionEnd: () => { audio.mute(); state.audioMuted = true; canvas.style.display = xrsim ? "block" : "none"; }
  });

  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (state.playing && !calm) tVis += dt;
    state.audioMuted = audio.muted;
    built.applyState(state, tVis);
    consoleP.mesh.visible = panelsVisible;
    boardP.mesh.visible = panelsVisible;
    if (dirty) redraw();
    if (vrInput) vrInput.update(dt);
    renderer.render(scene, camera);
  });

  const handle = {
    moduleId: "harmonics",
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() {
      return {
        mode: state.mode, n: state.n, L: state.L, T: state.T, mu: state.mu, driveF: state.driveF, Q: state.Q,
        airType: state.airType, airMode: state.airMode, airL: state.airL, airTemp: state.airTemp, airView: state.airView,
        harmonics: state.harmonics.slice(), audioMuted: state.audioMuted, playing: state.playing
      };
    },
    get panels() { return { console: harmonicsConsoleLayout(state), board: harmonicsBoardLayout(state) }; },
    panelPNG() {
      return { console: consoleP.canvas.toDataURL("image/png"), board: boardP.canvas.toDataURL("image/png") };
    },
    textMetrics() {
      const pack = (mesh, canvas, fallbackW) => {
        const worldW = meshWorldWidth(mesh) || fallbackW;
        const mapped = canvasTextDraws(canvas).map((d) => ({ ...d, effectivePx: effectivePx(d.drawnPx, worldW, canvas.width) }));
        const minEffectivePx = mapped.length ? Math.min(...mapped.map((r) => r.effectivePx)) : 0;
        return { worldWidthM: worldW, canvasWidth: canvas.width, canvasHeight: canvas.height, minEffectivePx, draws: mapped };
      };
      return {
        console: pack(consoleP.mesh, consoleP.canvas, PANEL_WORLD_W),
        board: pack(boardP.mesh, boardP.canvas, BOARD_WORLD_W),
      };
    },
    viewpoints: VIEWPOINTS,
    selectControl(id) { applyControl(id); return handle.state; },
    setViewpoint(index) { applyControl("view:" + index); return state.viewpoint; },
    visualHz: VISUAL_HZ,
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
    fireKitSelect(i) {
      const ctrl = renderer.xr.getController(i);
      ctrl.updateMatrixWorld(true);
      ctrl.dispatchEvent({ type: "selectstart" });
    },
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
            const hit = raycaster.intersectObjects(scene.children, true).find((row) => row.object.isMesh && row.object.visible && row.object !== mesh && row.object !== consoleP.mesh && row.object !== boardP.mesh && !(row.object.material && row.object.material.transparent && row.object.material.opacity < 0.05) && row.distance < dist - 0.02);
            if (hit) blocked.push({ panel: mesh === consoleP.mesh ? "console" : "board", distance: hit.distance, panelDistance: dist });
          }
        }
      }
      return blocked;
    },
    enterVR: () => session.enterVR()
  };
  window.__POPBOARD_XRSIM__ = handle;
  redraw();
  return handle;
}

if (typeof window !== "undefined") {
  const xrsim = new URLSearchParams(location.search).get("xrsim") === "1";
  if (xrsim) {
    startHarmonicsVR({ xrsim: true });
    if (!document.querySelector(".vr-kit-exit-preview, #hm-exit-preview")) {
      const exit = document.createElement("button");
      exit.id = "hm-exit-preview";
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
