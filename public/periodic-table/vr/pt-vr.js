// Periodic Table Studio VR: WebXR session, state bridge, and ?xrsim=1 preview.
import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRComfort, isReducedMotion } from "../../shared/vr-kit/index.js";
import { loadElements, stateAt, eaMissing, defaultOrbital } from "../pt-core.js";
import { occupiedOrbitals } from "./pt-vr-orbitals.js";
import { buildScene } from "./pt-vr-scene.js";
import {
  MODULE_ID, VIEWPOINTS, consoleLayout, hitTest, originHeight, ALLOW_SMOOTH_YAW, SNAP_TURN_DEG,
  DISCLAIMER_QM, CON_WORLD_W, BOARD_WORLD_W, TILE_W,
} from "./pt-vr-panel-layout.js";
import { installFillTextProbe } from "./pt-vr-text-metrics.js";

const textProbe = installFillTextProbe();

const TREND_FIELDS = ["cov", "ie1kj", "en", "eakj", "density", "mp", "mass"];

let runtime = null;
let bootPromise = null;

function query() {
  return new URLSearchParams(location.search);
}

function calmMode() {
  return query().get("calm") === "1" || isReducedMotion(window);
}

function phaseLabel(el, T) {
  const s = stateAt(el, T);
  if (s === "unknown") return "Unknown";
  return s[0].toUpperCase() + s.slice(1);
}

function trendText(el, field) {
  if (field === "eakj" && el.eakj == null) return "EA: " + eaMissing(el);
  const v = el[field];
  return v == null ? "missing (flush bar)" : field + " " + v;
}

async function boot({ xrsim = false } = {}) {
  if (runtime) return runtime;
  if (bootPromise) return bootPromise;
  bootPromise = bootInner({ xrsim });
  return bootPromise;
}

async function bootInner({ xrsim = false } = {}) {
  if (runtime) return runtime;
  const elements = await loadElements();
  const canvas = document.createElement("canvas");
  canvas.className = "pt-xr-canvas";
  canvas.setAttribute("aria-label", "Periodic Table Studio headset view");
  canvas.style.cssText = "position:fixed;inset:0;width:100%;height:100%;z-index:80;background:#060A14";
  document.body.appendChild(canvas);

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType("local-floor");
  renderer.xr.setFramebufferScaleFactor(1.0);
  try { renderer.xr.setFoveation(1); } catch { /* optional */ }

  const camera = new THREE.PerspectiveCamera(xrsim ? 126 : 70, window.innerWidth / window.innerHeight, 0.05, 20);
  camera.position.set(0, 1.2, xrsim ? 1.45 : 0);
  if (xrsim) camera.lookAt(0, 1.05, 1.45 - 1.20);
  const rig = new THREE.Group();
  rig.add(camera);
  const S = buildScene(THREE, elements);
  S.scene.add(rig);
  camera.add(S.fade);
  S.fade.position.set(0, 0, -0.2);

  const state = {
    mode: "category",
    T: 293,
    trendField: "cov",
    inspector: "qm",
    z: 6,
    orbIndex: 0,
    eqOpen: false,
    hoverId: null,
    Oy: originHeight(1.2),
    panels: true,
    calm: calmMode(),
  };

  const comfort = createVRComfort({
    rig,
    viewpoints: VIEWPOINTS,
    initialViewpointId: "overview",
  });

  function currentEl() {
    return elements[state.z - 1];
  }

  function defaultOrbIndex(el) {
    const list = occupiedOrbitals(el);
    const def = defaultOrbital(el.orbs || []);
    const i = list.findIndex((o) => o.label === (def && def.label));
    return i < 0 ? 0 : i;
  }

  function refreshInspector() {
    const el = currentEl();
    const orb = S.orbitalAt(el, state.orbIndex);
    S.inspector.setMode(state.inspector, el, orb);
    S.wall.poseHighlight(S.wall.selected, el, state.Oy);
    return orb;
  }

  function snapshot() {
    const el = currentEl();
    const orb = S.orbitalAt(el, state.orbIndex);
    return {
      ...state,
      element: el,
      elements,
      phaseLabel: phaseLabel(el, state.T),
      trendLabel: trendText(el, state.trendField),
      orbitalLabel: orb ? (orb.label + " (" + orb.e + "/" + orb.cap + " e-)") : "",
    };
  }

  function eyePose() {
    const p = camera.getWorldPosition(new THREE.Vector3());
    return { x: p.x, y: p.y || 1.2, z: p.z };
  }

  function applyLayout() {
    S.placeDiorama(state.Oy, eyePose());
    S.wall.place(state.Oy, snapshot());
    refreshInspector();
    S.redraw(snapshot(), state.hoverId);
    S.consoleMesh.visible = S.boardMesh.visible = state.panels;
  }

  function setViewpoint(i) {
    const vp = VIEWPOINTS[(i + VIEWPOINTS.length) % VIEWPOINTS.length];
    comfort.setViewpoint(vp.id, { blink: true });
    state.viewpoint = vp.id;
  }

  function press(id) {
    if (!id) return;
    if (id.startsWith("mode-")) {
      const next = id.slice(5);
      if (next === "trends" && state.mode === "trends") {
        const i = TREND_FIELDS.indexOf(state.trendField);
        state.trendField = TREND_FIELDS[(i + 1) % TREND_FIELDS.length];
      }
      if (next === "phase" && state.mode === "phase") {
        const presets = [0, 273, 293, 373, 1811, 5778];
        const i = presets.indexOf(state.T);
        state.T = presets[(i + 1 + presets.length) % presets.length];
      }
      state.mode = next;
    }
    if (id === "trend-next" || id === "trend-prev") {
      const i = TREND_FIELDS.indexOf(state.trendField);
      const d = id === "trend-next" ? 1 : -1;
      state.trendField = TREND_FIELDS[(i + d + TREND_FIELDS.length) % TREND_FIELDS.length];
      state.mode = "trends";
    }
    if (id.startsWith("preset-")) state.T = Number(id.slice(7));
    if (id === "elem-prev") { state.z = state.z <= 1 ? 118 : state.z - 1; state.orbIndex = defaultOrbIndex(currentEl()); }
    if (id === "elem-next") { state.z = state.z >= 118 ? 1 : state.z + 1; state.orbIndex = defaultOrbIndex(currentEl()); }
    if (id === "insp-qm") state.inspector = "qm";
    if (id === "insp-bohr") state.inspector = "bohr";
    if (id === "sub-next") state.orbIndex++;
    if (id === "sub-prev") state.orbIndex--;
    if (id === "viewpoint") {
      const idx = VIEWPOINTS.findIndex((v) => v.id === (comfort.getViewpoint() && comfort.getViewpoint().id));
      setViewpoint(idx + 1);
    }
    if (id === "equations") state.eqOpen = !state.eqOpen;
    if (id === "recenter") state.Oy = originHeight(camera.position.y || 1.2);
    if (id === "reset") {
      state.mode = "category";
      state.T = 293;
      state.trendField = "cov";
      state.inspector = "qm";
      state.z = 6;
      state.orbIndex = defaultOrbIndex(currentEl());
      state.eqOpen = false;
    }
    if (id === "exit-vr") {
      if (xrsim) {
        const url = new URL(location.href);
        url.searchParams.delete("xrsim");
        location.href = url.pathname + url.search + url.hash;
      } else session.exitVR();
    }
    if (id === "slider") {
      if (state.mode === "phase") state.T = Math.min(6000, state.T + 250);
      else {
        const i = TREND_FIELDS.indexOf(state.trendField);
        state.trendField = TREND_FIELDS[(i + 1) % TREND_FIELDS.length];
        state.mode = "trends";
      }
    }
    applyLayout();
  }

  state.orbIndex = defaultOrbIndex(currentEl());
  applyLayout();

  let vrInput = null;
  let session = null;
  session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, S.scene, {
        onSelectStart: (i, ray) => onRay(ray, true),
        onThumbstick: (i, axes) => {
          if (i === 1) comfort.processThumbstick(axes.x);
          if (i === 0 && Math.abs(axes.y) > 0.65) {
            if (state.mode === "phase") state.T = Math.max(0, Math.min(6000, state.T + (axes.y > 0 ? 25 : -25)));
            else state.orbIndex += axes.y > 0 ? 1 : -1;
            applyLayout();
          }
        },
        onSecondaryButton: () => { state.panels = !state.panels; applyLayout(); },
      });
    },
    onSessionEnd: () => { vrInput && vrInput.dispose(); vrInput = null; },
  });

  const raycaster = new THREE.Raycaster();
  function onRay(ray, select) {
    raycaster.set(ray.origin, ray.dir);
    const panelHits = raycaster.intersectObjects([S.consoleMesh, S.boardMesh], false);
    if (panelHits[0] && panelHits[0].uv) {
      const uv = panelHits[0].uv;
      const lay = panelHits[0].object === S.consoleMesh ? consoleLayout() : { buttons: [] };
      const px = uv.x * lay.width, py = (1 - uv.y) * lay.height;
      const btn = hitTest(lay, px, py);
      state.hoverId = btn && btn.id;
      if (select && btn) press(btn.id);
      S.redraw(snapshot(), state.hoverId);
      return;
    }
    const tileHits = raycaster.intersectObject(S.wall.tiles, false);
    if (tileHits[0] && tileHits[0].instanceId != null) {
      const el = elements[tileHits[0].instanceId];
      S.wall.poseHighlight(S.wall.hover, el, state.Oy);
      if (select && el) { state.z = el.z; state.orbIndex = defaultOrbIndex(el); applyLayout(); }
    }
  }

  function onResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }
  window.addEventListener("resize", onResize);

  if (xrsim) {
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
    const mouse = { x: 0, y: 0 };
    canvas.addEventListener("pointermove", (ev) => {
      mouse.x = (ev.clientX / window.innerWidth) * 2 - 1;
      mouse.y = -(ev.clientY / window.innerHeight) * 2 + 1;
    });
    canvas.addEventListener("pointerdown", (ev) => {
      const ndc = new THREE.Vector2((ev.clientX / window.innerWidth) * 2 - 1, -(ev.clientY / window.innerHeight) * 2 + 1);
      raycaster.setFromCamera(ndc, camera);
      const origin = camera.getWorldPosition(new THREE.Vector3());
      const dir = new THREE.Vector3(ndc.x, ndc.y, 0.5).unproject(camera).sub(origin).normalize();
      onRay({ origin, dir }, true);
    });
    window.addEventListener("keydown", (ev) => {
      if (ev.key === "1") setViewpoint(0);
      if (ev.key === "2") setViewpoint(1);
      if (ev.key === "3") setViewpoint(2);
      if (ev.key === "q" || ev.key === "Q") comfort.snapTurn(1);
      if (ev.key === "e" || ev.key === "E") comfort.snapTurn(-1);
      if (ev.key === "r" || ev.key === "R") { state.Oy = originHeight(1.2); applyLayout(); }
    });
  }

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    if (vrInput) vrInput.update(dt);
    if (!state.calm) S.inspector.root.rotation.y += dt * 0.15;
    renderer.render(S.scene, camera);
  });

  runtime = {
    renderer, state, session, press, applyLayout, snapshot,
    selectControl: (id) => press(id),
    setViewpoint: (i) => setViewpoint(i),
  };

  window.__POPBOARD_XRSIM__ = {
    moduleId: MODULE_ID,
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() { return snapshot(); },
    get panels() { return { console: consoleLayout(), eqOpen: state.eqOpen }; },
    viewpoints: VIEWPOINTS,
    selectControl: (id) => press(id),
    setViewpoint: (i) => setViewpoint(i),
    getInputController: (i) => (vrInput && vrInput.ctrl[i] ? vrInput.ctrl[i].c : null),
    getButtonPoint: (id) => {
      const lay = consoleLayout();
      const button = lay.buttons.find((b) => b.id === id);
      if (!button || !S.consoleMesh) return null;
      const uvx = (button.x + button.w / 2) / lay.width;
      const uvy = 1 - (button.y + button.h / 2) / lay.height;
      const geo = S.consoleMesh.geometry.parameters;
      const local = new THREE.Vector3((uvx - 0.5) * geo.width, (uvy - 0.5) * geo.height, 0);
      S.consoleMesh.updateWorldMatrix(true, false);
      return S.consoleMesh.localToWorld(local).toArray();
    },
    allowSmoothYaw: ALLOW_SMOOTH_YAW,
    snapTurnDeg: SNAP_TURN_DEG,
    disclaimer: DISCLAIMER_QM,
    textReport: () => textProbe.report([
      { id: "console", canvas: S.conCv, mesh: S.consoleMesh, worldWidth: CON_WORLD_W },
      { id: "board", canvas: S.brdCv, mesh: S.boardMesh, worldWidth: BOARD_WORLD_W },
      { id: "wall", canvasWidth: 2048, worldWidth: TILE_W * 2048 / 186 },
    ]),
  };
  return runtime;
}

export async function enterFromPage() {
  const xrsim = query().get("xrsim") === "1";
  const rt = await boot({ xrsim });
  if (!xrsim) await rt.session.enterVR();
  return rt;
}

export async function bootXrSim() {
  return boot({ xrsim: true });
}

if (typeof window !== "undefined" && query().get("xrsim") === "1") {
  bootXrSim().catch((err) => console.error(err));
}
