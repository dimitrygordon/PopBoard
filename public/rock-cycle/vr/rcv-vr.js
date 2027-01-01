// Rock Cycle VR entry: local-floor session, rig, loop, and ?xrsim=1 preview.

import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, isReducedMotion } from "../../shared/vr-kit/index.js";
import {
  createState, describeState, labSnapshot, setTemp, setDepth, setCooling, setComposition,
  setWater, setGas, setSediment, runProcess, saveToShelf, recallShelf, breakCircleStatus,
  createLabProgress, trackLabSeen, labStepReady,
} from "../rc-model.js";
import { diagramInverse } from "../rc-pt-diagram.js";
import { buildRockCycleScene } from "./rcv-scene.js";
import { createRockCycleInput } from "./rcv-input.js";
import {
  MODULE_ID, VIEWPOINTS, LIVE_PAINT_MS, SNAP_TURN_DEG, ALLOW_SMOOTH_YAW, BOARD_W, BOARD_H,
} from "./rcv-layout.js";
import {
  firstTrackedPose, pedestalHeight, createDirtyFlags, markAllDirty, budgetOk, detectStance,
} from "./rcv-core.js";

let runtime = null;
let bootPromise = null;

function query() { return new URLSearchParams(location.search); }
function calmMode() {
  return query().get("calm") === "1" || isReducedMotion(window);
}


function createProceduralRoomEnvironment() {
  const envScene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  geometry.deleteAttribute("uv");
  const roomMaterial = new THREE.MeshStandardMaterial({ side: THREE.BackSide });
  const boxMaterial = new THREE.MeshStandardMaterial();
  const mainLight = new THREE.PointLight(0xffffff, 5.0, 28, 2);
  mainLight.position.set(0.418, 16.199, 0.3);
  envScene.add(mainLight);
  const room = new THREE.Mesh(geometry, roomMaterial);
  room.position.set(-0.757, 13.219, 0.717);
  room.scale.set(31.713, 28.305, 28.591);
  envScene.add(room);
  const areaLights = [
    { color: 0xffffff, intensity: 17, pos: [-16.116, 14.37, 8.208], scale: [0.1, 2.428, 2.739] },
    { color: 0xffd2a1, intensity: 50, pos: [-16.109, 18.021, -8.207], scale: [0.1, 2.425, 2.751] },
    { color: 0xaad4ff, intensity: 17, pos: [14.904, 12.198, -1.832], scale: [0.15, 4.265, 6.331] },
    { color: 0xffffff, intensity: 100, pos: [0.0, 20.0, 0.0], scale: [1.0, 0.1, 1.0] },
  ];
  const mats = [roomMaterial, boxMaterial];
  for (const al of areaLights) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(al.color).multiplyScalar(al.intensity) });
    mats.push(mat);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(al.pos[0], al.pos[1], al.pos[2]);
    mesh.scale.set(al.scale[0], al.scale[1], al.scale[2]);
    envScene.add(mesh);
  }
  return {
    scene: envScene,
    dispose() { geometry.dispose(); for (const m of mats) m.dispose(); },
  };
}

function makeHandle(rt) {
  const api = {
    ready: true,
    module: MODULE_ID,
    moduleId: MODULE_ID,
    getState: () => labSnapshot(rt.state),
    setTemp: (t) => { rt.state = setTemp(rt.state, t); rt.refresh(true); return api.getState(); },
    setDepth: (z) => { rt.state = setDepth(rt.state, z); rt.refresh(true); return api.getState(); },
    setCooling: (c) => { rt.state = setCooling(rt.state, c); rt.refresh(true); return api.getState(); },
    setComposition: (c) => { rt.state = setComposition(rt.state, c); rt.refresh(true); return api.getState(); },
    setWater: (w) => { rt.state = setWater(rt.state, w); rt.refresh(true); return api.getState(); },
    runProcess: (p) => { rt.state = runProcess(rt.state, p); rt.refresh(true); return api.getState(); },
    saveToShelf: (i) => { rt.state = saveToShelf(rt.state, i); rt.refresh(true); return api.getState(); },
    recallShelf: (i) => { rt.state = recallShelf(rt.state, i); rt.refresh(true); return api.getState(); },
    getLab: () => rt.lab,
    setPage: (next) => rt.setPage(next),
    setViewpoint: (id) => rt.setViewpoint(id),
    snapTurn: (dir) => rt.snapTurn(dir),
    recenter: () => rt.recenter(),
    getStats: () => rt.getStats(),
    getAssetsLoaded: () => (rt.getAssetsLoaded ? rt.getAssetsLoaded() : null),
    getPage: () => rt.getPage(),
    describe: () => describeState(rt.state),
  };
  return api;
}

async function boot({ xrsim = false } = {}) {
  if (runtime) return runtime;
  if (bootPromise) return bootPromise;
  bootPromise = bootInner({ xrsim }).finally(() => { bootPromise = null; });
  return bootPromise;
}

async function bootInner({ xrsim = false } = {}) {
  if (runtime) return runtime;

  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:80;background:#0b1220";
  document.body.appendChild(canvas);

  if (xrsim && document.body) document.body.classList.add("is-xrsim");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = false;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  renderer.xr.setFramebufferScaleFactor(1.0);
  try { renderer.xr.setFoveation(1); } catch (e) {}

  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 20);
  camera.position.set(0, xrsim ? 1.42 : 1.2, xrsim ? 1.62 : 0);
  if (xrsim) camera.lookAt(-0.12, 1.18, -0.72);

  const rig = new THREE.Group();
  rig.add(camera);

  const S = buildRockCycleScene(THREE);
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = createProceduralRoomEnvironment();
    S.scene.environment = pmrem.fromScene(roomEnv.scene, 0.04).texture;
    S.scene.environmentIntensity = 0.75;
    roomEnv.dispose();
    pmrem.dispose();
  } catch (e) {}
  S.scene.add(rig);
  camera.add(S.fade);
  S.fade.position.set(0, 0, -0.2);

  let state = createState({
    tempC: 180, depthKm: 8, composition: "felsic", water: true, cooling: "deep",
    node: "Igneous", rockId: "granite", sedimentId: "lime",
  });
  let page = "lab";
  state = { ...state, vrPage: "lab" };
  let hoverId = null;
  let lab = createLabProgress();
  let lastRock = state.rockId;
  let fadeT = 0;
  let pose = { locked: false, stance: "seated", height: 0.95 };
  let stance = "seated";
  const flags = createDirtyFlags();
  let lastPaint = 0;
  let gripHeld = false;
  const calm = calmMode();
  const t0 = performance.now();

  const rt = {
    renderer, state, session: null, input: null,
    refresh(force) { if (force) markAllDirty(flags); paintMaybe(true); S.updateMeshes(state, calm, (performance.now() - t0) / 1000); },
    setViewpoint(id) {
      const vp = VIEWPOINTS.find((v) => v.id === id) || VIEWPOINTS[0];
      rig.position.set(vp.position[0], vp.position[1], vp.position[2]);
      return vp;
    },
    snapTurn(dir) {
      const delta = (dir >= 0 ? 1 : -1) * SNAP_TURN_DEG;
      if (rt.input) return rt.input.snap(delta);
      rig.rotation.y += (-delta * Math.PI) / 180;
      return { turned: true, deltaDeg: delta, yawDeg: (rig.rotation.y * 180) / Math.PI };
    },
    recenter() {
      pose = firstTrackedPose({ locked: false }, { isPresenting: true, camY: camera.position.y || 1.2 });
      stance = pose.stance;
      S.place(pose.height);
      markAllDirty(flags);
    },
    getStats() {
      const info = renderer.info.render;
      return budgetOk({ drawCalls: info.calls, triangles: info.triangles });
    },
    getAssetsLoaded() {
      return S.getAssetsLoaded ? S.getAssetsLoaded() : null;
    },
    getPage() {
      return page;
    },
  };

  function applyHeight() {
    S.place(pedestalHeight(stance));
  }

  function paintMaybe(force) {
    const now = performance.now();
    if (!force && now - lastPaint < LIVE_PAINT_MS) return;
    if (flags.consoleDirty) { S.paintConsole(state, page, hoverId, lab); flags.consoleDirty = false; }
    if (flags.ptBoardDirty) { S.paintPT(state); flags.ptBoardDirty = false; }
    if (flags.webBoardDirty) { S.paintWeb(state); flags.webBoardDirty = false; }
    if (S.paintIndiana) S.paintIndiana();
    if (flags.shelfDirty) { S.paintShelf(state); flags.shelfDirty = false; }
    lastPaint = now;
  }

  function press(id) {
    if (!id) return;
    if (id === "page:forge" || id === "page:comfort" || id === "page:lab") { page = id.slice(5); state = { ...state, vrPage: page }; flags.consoleDirty = true; return; }
    if (id === "snap:-30") { rt.snapTurn(-1); return; }
    if (id === "snap:30") { rt.snapTurn(1); return; }
    if (id === "height") { stance = stance === "seated" ? "standing" : "seated"; applyHeight(); flags.consoleDirty = true; return; }
    if (id === "recenter") { rt.recenter(); return; }
    if (id === "circle") { state = { ...state, classicCircle: !state.classicCircle }; flags.webBoardDirty = true; return; }
    if (id.startsWith("shelf:")) {
      const slot = Number(id.slice(6));
      state = state.shelf[slot] ? recallShelf(state, slot) : saveToShelf(state, slot);
      flags.shelfDirty = true;
      flags.consoleDirty = true;
      return;
    }
    if (id.startsWith("comp:")) { state = setComposition(state, id.slice(5)); markAllDirty(flags); return; }
    if (id.startsWith("cool:")) { state = setCooling(state, id.slice(5)); markAllDirty(flags); return; }
    if (id.startsWith("sed:")) { state = setSediment(state, id.slice(4)); markAllDirty(flags); return; }
    if (id === "water") { state = setWater(state, !state.water); markAllDirty(flags); return; }
    if (id === "gas") { state = setGas(state, !state.gas); markAllDirty(flags); return; }
    if (id === "lab:next") {
      lab = trackLabSeen(lab, state);
      if (labStepReady(lab, state)) lab.labStep = Math.min(4, lab.labStep + 1);
      else lab.feedback = "Finish this step first";
      flags.consoleDirty = true;
      return;
    }
    if (id.startsWith("lab:predict:")) { lab.predict = id.slice(12); lab.feedback = lab.predict === "granite" ? "Check your idea in the cooling race." : "Try the cooling race and compare crystal sizes."; flags.consoleDirty = true; return; }
    if (id.startsWith("lab:why:")) { lab.why = id.slice(8); flags.consoleDirty = true; return; }
    if (id === "lab:size:cooling") { lab.raceAnswers.size = "cooling"; lab.feedback = "Correct!"; flags.consoleDirty = true; return; }
    if (id === "lab:size:color") { lab.raceAnswers.size = "color"; lab.feedback = "Try again..."; flags.consoleDirty = true; return; }
    if (id === "lab:color:composition") { lab.raceAnswers.color = "composition"; lab.feedback = "Correct!"; flags.consoleDirty = true; return; }
    if (id === "lab:color:cooling") { lab.raceAnswers.color = "cooling"; lab.feedback = "Try again..."; flags.consoleDirty = true; return; }
    if (id === "lab:marble:yes") { lab.marbleAnswer = "yes"; lab.feedback = "Marble forms without melting."; flags.consoleDirty = true; return; }
    if (id === "lab:marble:no") { lab.marbleAnswer = "no"; lab.feedback = "Marble forms by solid-state recrystallization."; flags.consoleDirty = true; return; }
    if (id.startsWith("exit:")) { lab.exitChoice = id.slice(5); lab.feedback = "Exit ticket recorded."; flags.consoleDirty = true; return; }
    if (id === "lab:status") { lab = trackLabSeen(lab, state); flags.consoleDirty = true; return; }
    if (["melt", "cool", "weather", "lithify", "metamorphose", "uplift"].includes(id)) {
      state = runProcess(state, id);
      lab = trackLabSeen(lab, state);
      markAllDirty(flags);
    }
  }

  const raycaster = new THREE.Raycaster();
  function onRay(ray, select) {
    raycaster.set(ray.origin, ray.dir);
    const hits = raycaster.intersectObjects([S.consoleMesh, S.ptMesh, S.specimen, ...S.shelf], false);
    const hit = hits[0];
    if (!hit) return;
    if (hit.object === S.consoleMesh && hit.uv) {
      const item = rt.input ? rt.input.hitConsole(hit.uv, page, lab.labStep) : null;
      const nextHover = item && item.id;
      if (nextHover !== hoverId) {
        hoverId = nextHover;
        flags.consoleDirty = true;
      }
      if (select && item) {
        if (item.kind === "slider") {
          const x = hit.uv.x * (page ? 1024 : 1024);
          const t = Math.max(0, Math.min(1, (hit.uv.x * 1024 - item.rect.x) / item.rect.w));
          if (item.id === "temp") state = setTemp(state, 20 + t * 1280);
          if (item.id === "depth") state = setDepth(state, t * 40);
          markAllDirty(flags);
        } else press(item.id);
      }
      return;
    }
    if (select && hit.object === S.ptMesh && hit.uv) {
      const p = diagramInverse(hit.uv.x * BOARD_W, (1 - hit.uv.y) * BOARD_H, BOARD_W, BOARD_H, { left: 430, right: 126, top: 128, bottom: 120 });
      state = setDepth(setTemp(state, p.tempC), p.depthKm);
      markAllDirty(flags);
      return;
    }
    if (select && hit.object.userData && hit.object.userData.slot !== undefined) {
      const slot = hit.object.userData.slot;
      state = state.shelf[slot] ? recallShelf(state, slot) : saveToShelf(state, slot);
      flags.shelfDirty = true;
      flags.consoleDirty = true;
    }
  }

  applyHeight();
  paintMaybe(true);
  S.updateMeshes(state, calm, 0);

  const session = createVRSession({
    renderer,
    optionalFeatures: ["local-floor", "hand-tracking"],
    onBuildRig: () => {
      rt.input = createRockCycleInput({
        THREE, renderer, scene: S.scene, rig,
        onAction: (ev) => {
          if (ev.type === "leftY") { stance = stance === "seated" ? "standing" : "seated"; applyHeight(); }
          if (ev.type === "leftX") { state = { ...state, classicCircle: !state.classicCircle }; flags.webBoardDirty = true; }
          if (ev.type === "grip") {
            gripHeld = !!ev.held;
            if (gripHeld) S.specimen.position.set(0.2, pose.height + 0.3, -0.3);
            else S.specimen.position.set(0, pose.height + 0.22, -0.55);
          }
          if (ev.ray && (ev.type === "select" || ev.type === "grip")) onRay(ev.ray, ev.type === "select");
        },
      });
    },
    onSessionEnd: () => { if (rt.input) rt.input.dispose(); rt.input = null; },
  });
  rt.session = session;

  if (xrsim) {
    canvas.addEventListener("pointerdown", (ev) => {
      const ndc = new THREE.Vector2((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
      const origin = camera.getWorldPosition(new THREE.Vector3());
      const dir = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(camera).sub(origin).normalize();
      onRay({ origin, dir }, true);
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "q" || ev.key === "Q") rt.snapTurn(1);
      if (ev.key === "e" || ev.key === "E") rt.snapTurn(-1);
    });
  }

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  });

  renderer.setAnimationLoop(() => {
    if (rt.input) rt.input.update(0.016);
    const presenting = !!(renderer.xr && renderer.xr.isPresenting);
    const camY = camera.position.y;
    if (!pose.locked) {
      const next = firstTrackedPose(pose, { isPresenting: presenting || xrsim, camY: xrsim ? 1.2 : camY });
      if (next.locked) {
        pose = next;
        stance = next.stance;
        applyHeight();
      }
    }
    if (gripHeld && rt.input) {
      S.specimen.rotation.y += 0.02;
    }
    if (state.rockId !== lastRock) {
      lastRock = state.rockId;
      if (!calm) fadeT = 0.18;
    }
    if (fadeT > 0) {
      fadeT = Math.max(0, fadeT - 0.016);
      S.fade.material.opacity = fadeT > 0 ? 0.55 : 0;
    }
    S.updateMeshes(state, calm, (performance.now() - t0) / 1000);
    paintMaybe(false);
    renderer.render(S.scene, camera);
  });

  rt.setPage = (next) => {
    page = next;
    state = { ...state, vrPage: page };
    flags.consoleDirty = true;
    rt.refresh(true);
    return page;
  };
  rt.state = state;
  Object.defineProperty(rt, "state", {
    get() { return state; },
    set(v) { state = v; },
  });

  runtime = rt;
  rt.lab = lab;
  const handle = makeHandle(rt);
  window.__rockCycleVR = handle;
  window.__POPBOARD_XRSIM__ = handle;
  return rt;
}

export async function enterFromPage() {
  const xrsim = query().get("xrsim") === "1";
  const rt = await boot({ xrsim });
  if (!xrsim) await rt.session.enterVR();
  return rt;
}

export async function bootXrSim() { return boot({ xrsim: true }); }

if (typeof window !== "undefined" && query().get("xrsim") === "1") {
  bootXrSim().catch((err) => console.error(err));
}

export { SNAP_TURN_DEG, ALLOW_SMOOTH_YAW, detectStance };
