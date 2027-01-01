// Gases and Thermodynamics VR: session, piston thermodynamics, P_wall telemetry, ?xrsim=1.
import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRComfort, isReducedMotion } from "../../shared/vr-kit/index.js";
import {
  GASES, L, pressure, meanKE, vRms, vMean, vProbable, adiabaticTo, isothermalTo,
  moleculeMass, rescale, sandboxStep, settle, weightPressure, WEIGHTS, SOURCES, T_MIN, T_MAX,
} from "../gas-physics.js";
import { buildScene } from "./gt-vr-scene.js";
import {
  spawnParticles, visualDotCount, stepParticles3D, makeChamberBox, PHYSICS_RADIUS,
  createImpulseWindow, pushImpulse, windowPressure, clampInside, particleSpeeds, isDiatomic,
} from "./gt-vr-particles.js";
import {
  MODULE_ID, VIEWPOINTS, consoleLayout, boardLayout, hitTest, originHeight, ALLOW_SMOOTH_YAW, SNAP_TURN_DEG,
  QUASI_STATIC_CAPTION, DIATOMIC_CAPTION, HE_VRMS_LABEL, PANEL_WORLD_W,
} from "./gt-vr-panel-layout.js";
import { panelTextDraws } from "./gt-vr-panels.js";
import { effectivePx, meshWorldWidth } from "./gt-vr-text.js";

let runtime = null;
function query() { return new URLSearchParams(location.search); }
function calmMode() { return query().get("calm") === "1" || isReducedMotion(window); }

async function boot({ xrsim = false } = {}) {
  if (runtime) return runtime;
  const canvas = document.createElement("canvas");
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

  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 20);
  camera.position.set(0, 1.2, xrsim ? 1.60 : 0);
  const rig = new THREE.Group();
  rig.add(camera);
  const S = buildScene(THREE, xrsim ? 1.60 : 0);
  S.scene.add(rig);
  camera.add(S.fade);
  S.fade.position.set(0, 0, -0.2);

  const state = {
    gasId: "n2",
    n: 0.08,
    T: 300,
    V: 2 * L,
    piston: "isothermal",
    source: "none",
    weights: [],
    highN: false,
    eqOpen: false,
    plot: "mb",
    hoverId: null,
    Oy: originHeight(1.2),
    panels: true,
    calm: calmMode(),
    Pwall: 0,
    quasi: false,
    slider: "T",
  };

  let parts = [];
  let win = createImpulseWindow();
  const comfort = createVRComfort({ rig, viewpoints: VIEWPOINTS, initialViewpointId: "bench" });

  function gas() { return GASES[state.gasId]; }
  function nDots() { return visualDotCount(state.n, state.highN); }

  function rebuildParticles() {
    parts = spawnParticles(gas(), state.T, nDots(), state.V, 11);
    win = createImpulseWindow();
  }

  function Pideal() { return pressure(state.n, state.T, state.V); }

  function boardState() {
    const g = gas();
    const speeds = particleSpeeds(parts);
    const bins = Array(16).fill(0);
    const vmax = Math.max(1, vRms(g, state.T) * 2.4);
    speeds.forEach((v) => { bins[Math.min(15, Math.floor((v / vmax) * 16))]++; });
    const he = Math.round(vRms(GASES.he, 300));
    return {
      ...state,
      diatomic: isDiatomic(g),
      bins,
      rows: [
        { label: "Ideal pressure", value: (Pideal() / 1000).toFixed(1) + " kPa" },
        { label: "Wall pressure", value: (state.Pwall / 1000).toFixed(1) + " kPa" },
        { label: "Volume", value: (state.V / L).toFixed(2) + " L" },
        { label: "Temperature", value: state.T.toFixed(0) + " K" },
        { label: "Amount", value: state.n.toFixed(3) + " mol" },
        { label: "RMS speed", value: vRms(g, state.T).toFixed(0) + " m/s" },
        { label: "Mean KE", value: meanKE(state.T).toExponential(2) + " J" },
        { label: "Helium speed", value: he + " m/s" },
      ],
    };
  }

  function applyThermoVolume(V2) {
    const g = gas();
    const V1 = state.V, T1 = state.T;
    V2 = Math.max(0.5 * L, Math.min(4.5 * L, V2));
    if (state.piston === "adiabatic") {
      const r = adiabaticTo(g, state.n, T1, V1, V2);
      rescale(parts, T1, r.T2);
      state.T = r.T2;
      state.quasi = true;
    } else if (state.piston === "isothermal") {
      isothermalTo(g, state.n, state.T, V1, V2);
      state.quasi = false;
    }
    state.V = V2;
    const box = makeChamberBox(state.V, PHYSICS_RADIUS);
    clampInside(parts, box);
    S.chamber.setVolume(state.V);
  }

  function applyLayout() {
    S.placeDiorama(state.Oy);
    S.chamber.setVolume(state.V);
    S.chamber.setSource(state.source);
    S.chamber.setTemp(state.T);
    S.chamber.setNeedles(Pideal(), state.Pwall);
    S.chamber.setWeights(state.weights.length);
    S.syncParticles(parts, gas());
    S.redraw(boardState(), state.hoverId);
    S.consoleMesh.visible = S.boardMesh.visible = state.panels;
  }

  function setViewpoint(i) {
    const vp = VIEWPOINTS[(i + VIEWPOINTS.length) % VIEWPOINTS.length];
    comfort.setViewpoint(vp.id, { blink: true });
  }

  function press(id) {
    if (id.startsWith("gas-")) { state.gasId = id.slice(4); rebuildParticles(); }
    if (id === "mode-iso") state.piston = "isothermal";
    if (id === "mode-adia") state.piston = "adiabatic";
    if (id === "mode-lock") state.piston = "lock";
    if (id === "mode-free") state.piston = "free";
    if (id.startsWith("bath-")) state.source = id.slice(5);
    if (id === "high-n") { state.highN = !state.highN; rebuildParticles(); }
    if (id === "weight-add" && state.weights.length < 3) state.weights.push(WEIGHTS.small);
    if (id === "weight-remove") state.weights.pop();
    if (id === "slider-toggle") state.slider = state.slider === "T" ? "n" : "T";
    if (id === "slider") {
      if (state.slider === "T") {
        const T2 = Math.min(T_MAX, state.T + 25);
        rescale(parts, state.T, T2);
        state.T = T2;
      } else {
        state.n = Math.min(0.16, Math.max(0.02, state.n + 0.01));
        rebuildParticles();
      }
    }
    if (id === "plot-mb") state.plot = "mb";
    if (id === "plot-pv") state.plot = "pv";
    if (id === "viewpoint") {
      const idx = VIEWPOINTS.findIndex((v) => v.id === (comfort.getViewpoint() && comfort.getViewpoint().id));
      setViewpoint(idx + 1);
    }
    if (id === "equations") state.eqOpen = !state.eqOpen;
    if (id === "reset") {
      state.gasId = "n2";
      state.n = 0.08;
      state.T = 300;
      state.V = 2 * L;
      state.piston = "isothermal";
      state.source = "none";
      state.weights = [];
      state.highN = false;
      state.eqOpen = false;
      state.plot = "mb";
      state.slider = "T";
      rebuildParticles();
    }
    if (id === "recenter") {
      state.Oy = originHeight(1.2);
      comfort.setViewpoint("bench", { blink: true });
    }
    if (id === "exit") {
      if (session && session.isActive()) session.exitVR();
      else if (xrsim) {
        const q = new URLSearchParams(location.search);
        q.delete("xrsim");
        location.assign(location.pathname + (q.toString() ? "?" + q.toString() : "") + location.hash);
      }
    }
    applyLayout();
  }

  rebuildParticles();
  applyLayout();

  let vrInput = null;
  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, S.scene, {
        onSelectStart: (i, ray) => onRay(ray, true),
        onThumbstick: (i, axes) => {
          if (i === 1) comfort.processThumbstick(axes.x);
          if (i === 0 && Math.abs(axes.y) > 0.65) press("slider");
        },
        onSecondaryButton: () => { state.panels = !state.panels; applyLayout(); },
        onSqueezeStart: () => { state.dragging = true; },
        onSqueezeEnd: () => { state.dragging = false; },
      });
    },
    onSessionEnd: () => { vrInput && vrInput.dispose(); vrInput = null; },
  });

  const raycaster = new THREE.Raycaster();
  function onRay(ray, select) {
    raycaster.set(ray.origin, ray.dir);
    const hits = raycaster.intersectObjects([S.consoleMesh, S.boardMesh], false);
    if (hits[0] && hits[0].uv) {
      const lay = hits[0].object === S.consoleMesh ? consoleLayout() : boardLayout();
      const btn = hitTest(lay, hits[0].uv.x * lay.width, (1 - hits[0].uv.y) * lay.height);
      state.hoverId = btn && btn.id;
      if (select && btn) press(btn.id);
    }
  }

  window.addEventListener("resize", () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
  });

  if (xrsim) {
    canvas.addEventListener("pointerdown", (ev) => {
      const ndc = new THREE.Vector2((ev.clientX / innerWidth) * 2 - 1, -(ev.clientY / innerHeight) * 2 + 1);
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
  let hudT = 0;
  renderer.setAnimationLoop(() => {
    const dt = Math.min(0.05, clock.getDelta());
    if (vrInput) vrInput.update(dt);
    if (!state.calm) {
      const box = makeChamberBox(state.V, PHYSICS_RADIUS);
      const { impulse, hits } = stepParticles3D(parts, box, dt, moleculeMass(gas()));
      pushImpulse(win, impulse, dt);
      state.Pwall = windowPressure(win, state.n, parts.length, state.V);
      hits.slice(0, 4).forEach((h) => S.spawnFlash(h));
      S.tickFlashes(dt);
      if (state.piston === "free") {
        const Pext = 101325 + weightPressure(state.weights);
        const next = sandboxStep(gas(), { n: state.n, T: state.T, V: state.V, Pext, locked: false }, state.source, dt);
        if (Math.abs(next.T - state.T) > 1e-6) rescale(parts, state.T, next.T);
        state.T = next.T;
        state.V = next.V;
        clampInside(parts, makeChamberBox(state.V, PHYSICS_RADIUS));
        S.chamber.setVolume(state.V);
      } else if (state.source !== "none" && (state.piston === "lock" || state.piston === "isothermal")) {
        const src = SOURCES[state.source];
        if (src && src.Ts != null) {
          const nextT = src.Ts + (state.T - src.Ts) * Math.exp(-0.25 * dt / (state.n * 20));
          rescale(parts, state.T, nextT);
          state.T = nextT;
        }
      }
      S.syncParticles(parts, gas());
    }
    hudT += dt;
    if (hudT > 0.1) {
      hudT = 0;
      S.chamber.setNeedles(Pideal(), state.Pwall);
      S.chamber.setTemp(state.T);
      S.redraw(boardState(), state.hoverId);
    }
    renderer.render(S.scene, camera);
  });

  runtime = { renderer, state, session, press, selectControl: press, setViewpoint, applyThermoVolume };
  window.__POPBOARD_XRSIM__ = {
    moduleId: MODULE_ID,
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() { return boardState(); },
    get panels() { return { console: consoleLayout(), board: boardLayout(), eqOpen: state.eqOpen }; },
    panelPNG() {
      return { console: S.conCv.toDataURL("image/png"), board: S.brdCv.toDataURL("image/png") };
    },
    textMetrics() {
      const draws = panelTextDraws();
      const pack = (mesh, canvas, rows) => {
        const worldW = meshWorldWidth(mesh) || PANEL_WORLD_W;
        const mapped = rows.map((d) => ({ ...d, effectivePx: effectivePx(d.drawnPx, worldW, canvas.width) }));
        const minEffectivePx = mapped.length ? Math.min(...mapped.map((r) => r.effectivePx)) : 0;
        return { worldWidthM: worldW, canvasWidth: canvas.width, canvasHeight: canvas.height, minEffectivePx, draws: mapped };
      };
      return {
        console: pack(S.consoleMesh, S.conCv, draws.console),
        board: pack(S.boardMesh, S.brdCv, draws.board),
      };
    },
    viewpoints: VIEWPOINTS,
    selectControl: (id) => press(id),
    setViewpoint: (i) => setViewpoint(i),
    sessionActive() { return !!(session && session.isActive()); },
    enterVR: () => session.enterVR(),
    aimController(i, px, py) {
      const mesh = S.consoleMesh;
      mesh.updateWorldMatrix(true, false);
      const worldW = mesh.geometry.parameters.width;
      const worldH = mesh.geometry.parameters.height;
      const local = new THREE.Vector3((px / S.conCv.width - 0.5) * worldW, (0.5 - py / S.conCv.height) * worldH, 0.02);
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
    redrawNow() { S.redraw(boardState(), state.hoverId); },
    controller(i) { return renderer.xr.getController(i); },
    clearance() {
      S.scene.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      const cam = new THREE.Vector3();
      camera.getWorldPosition(cam);
      const raycaster = new THREE.Raycaster();
      const panels = [S.consoleMesh, S.boardMesh];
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
            const hit = raycaster.intersectObjects(S.scene.children, true).find((row) => row.object.isMesh && row.object.visible && row.object !== S.consoleMesh && row.object !== S.boardMesh && !(row.object.material && row.object.material.transparent && row.object.material.opacity < 0.05) && row.distance < dist - 0.02);
            if (hit) blocked.push({ panel: mesh === S.consoleMesh ? "console" : "board", distance: hit.distance, panelDistance: dist });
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
    allowSmoothYaw: ALLOW_SMOOTH_YAW,
    snapTurnDeg: SNAP_TURN_DEG,
    quasiCaption: QUASI_STATIC_CAPTION,
    diatomicCaption: DIATOMIC_CAPTION,
    heVrmsLabel: HE_VRMS_LABEL,
  };
  return runtime;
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
