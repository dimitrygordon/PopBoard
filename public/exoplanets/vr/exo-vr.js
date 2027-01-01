// Exoplanet Hunter VR entry: WebXR, ?xrsim=1, sandbox and mystery hunt.

import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRComfort, isReducedMotion } from "../../shared/vr-kit/index.js";
import {
  generateField,
  generateTarget,
  scoreVerdict,
  modelFlux,
  orbitState,
} from "../../exoplanets-physics.js";
import { buildSandboxTarget, derivedSandbox } from "./exo-vr-system.js";
import { layoutConsole, hitTest, SNAP_TURN_DEG, ALLOW_SMOOTH_YAW, DRAW_CALL_BUDGET, TRIANGLE_BUDGET, CONSOLE_W, CONSOLE_H, BOARD_W, BOARD_H, PANEL_WORLD_W, PANEL_RADIUS, PANEL_AZ_DEG, PANEL_AZ_PORTRAIT_DEG } from "./exo-vr-panel-layout.js";
import { paintConsole, paintBoard } from "./exo-vr-panels.js";
import { instrumentFillText, resetTextMeter, panelEffectiveReport, panelTextLayoutReport } from "./exo-vr-text-meter.js";
import { buildExoScene, updateExoScene } from "./exo-vr-scene.js";

const EYE_SEATED = 1.05;
const EYE_STANDING = 1.2;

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
  const ctx = canvas.getContext("2d");
  instrumentFillText(ctx);
  return { canvas, ctx, tex, mesh };
}

const INC_ARC_RADIUS = 0.20;

function clipSceneLines(bits) {
  const pts = [];
  for (let i = 0; i <= 24; i++) {
    const a = (i / 24) * (Math.PI / 2);
    pts.push(new THREE.Vector3(INC_ARC_RADIUS * Math.cos(a), INC_ARC_RADIUS * Math.sin(a), 0));
  }
  bits.arc.geometry.dispose();
  bits.arc.geometry = new THREE.BufferGeometry().setFromPoints(pts);
}

export async function startExoplanetsVR() {
  if (bootPromise) return bootPromise;
  bootPromise = boot();
  return bootPromise;
}

async function boot() {
  const q = new URLSearchParams(location.search);
  const sim = q.get("xrsim") === "1";
  const calm = q.get("calm") === "1" || isReducedMotion();

  const field = generateField(2026);
  const state = {
    mode: "sandbox",
    presetId: "hot-jupiter",
    seed: field[0].seed,
    incDeg: 90,
    phase: 0,
    playing: !calm,
    showNoise: false,
    showHZ: true,
    viewIndex: 0,
    trueK: true,
    equationsOpen: false,
    eyeY: EYE_STANDING,
    standing: true,
    fieldIndex: 0,
    verdict: null,
    score: null,
    tDays: 0,
  };

  let target = buildSandboxTarget(state.presetId, { incDeg: state.incDeg });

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

  const bits = buildExoScene(THREE, state.eyeY);
  scene.add(bits.root);
  clipSceneLines(bits);
  const con = makePanel(CONSOLE_W, CONSOLE_H, PANEL_WORLD_W);
  const board = makePanel(BOARD_W, BOARD_H, PANEL_WORLD_W);
  board.mesh.renderOrder = 8;
  con.mesh.renderOrder = 8;
  rig.add(con.mesh, board.mesh);
  const heroScale = 1.05;
  bits.root.scale.setScalar(heroScale);
  bits.root.position.set(0, bits.cy * (1 - heroScale) - 0.78, bits.cz * (1 - heroScale) - 0.92);

  const viewpoints = [
    { id: "overview", position: [0, 0, 0], yawDeg: 0 },
    { id: "telescope", position: [0, -0.02, -0.34], yawDeg: 0 },
    { id: "top", position: [0, 0.68, -0.95], yawDeg: 0 },
  ];
  const comfort = createVRComfort({ snapAngleDeg: SNAP_TURN_DEG, rig, viewpoints, initialViewpointId: "overview" });

  let panelsVisible = true;
  let hoverId = null;
  let dirty = true;
  let lastHud = 0;
  let vrInput = null;
  const raycaster = new THREE.Raycaster();
  const samples = { flux: new Float32Array(96), rv: new Float32Array(96) };

  function rebuildTarget() {
    if (state.mode === "mystery") {
      target = generateTarget(state.seed);
      state.kind = target.kind;
      state.incDeg = (target.orbits[0] ? target.orbits[0].inc * 180 / Math.PI : 90);
    } else {
      target = buildSandboxTarget(state.presetId, { incDeg: state.incDeg });
      state.kind = target.kind;
    }
    dirty = true;
  }

  function currentDerived() {
    const o = target.orbits[0];
    if (!o) {
      return { k: 0, depth: 0, depthPpm: 0, K: 0, b: 99, transits: false, T14Hours: 0, densityGcm3: 0, rv: 0, mapped: { star: { x: 0, y: 0, z: 0 }, planet: { x: 0, y: 0, z: 0 } }, aAU: 1 };
    }
    if (state.mode === "sandbox") return derivedSandbox(target, state.tDays);
    const s = orbitState(o, state.tDays);
    const mapped = {
      star: { x: -s.star.x, y: s.star.y, z: -s.star.z },
      planet: { x: -s.planet.x, y: s.planet.y, z: -s.planet.z },
    };
    const depth = Math.max(0, 1 - modelFlux(target, o.t0));
    return {
      k: o.radius / o.Rs,
      depth,
      depthPpm: depth * 1e6,
      K: o.K,
      b: 0,
      transits: true,
      T14Hours: 0,
      densityGcm3: 0,
      rv: s.rv,
      mapped,
      aAU: o.a / 1.495978707e11,
    };
  }

  function fillSamples() {
    const o = target.orbits[0];
    if (!o) return;
    for (let i = 0; i < 96; i++) {
      const t = o.t0 + ((i / 95) - 0.5) * o.period;
      samples.flux[i] = modelFlux(target, t);
      samples.rv[i] = orbitState(o, t).rv;
    }
  }

  function facePanelToEye(mesh, eye) {
    const dx = eye.x - mesh.position.x;
    const dz = eye.z - mesh.position.z;
    mesh.rotation.set(0, Math.atan2(dx, dz), 0);
  }

  function placePanels() {
    const eye = camera.position;
    const panelY = eye.y - 0.15;
    const radius = PANEL_RADIUS;
    const portrait = ((canvas.clientWidth || 1280) / Math.max(1, canvas.clientHeight || 800)) < 1.05;
    const azDeg = portrait ? PANEL_AZ_PORTRAIT_DEG : PANEL_AZ_DEG;
    const leftAz = (-azDeg * Math.PI) / 180;
    const rightAz = (azDeg * Math.PI) / 180;
    con.mesh.position.set(
      eye.x + radius * Math.sin(leftAz),
      panelY,
      eye.z - radius * Math.cos(leftAz)
    );
    board.mesh.position.set(
      eye.x + radius * Math.sin(rightAz),
      panelY,
      eye.z - radius * Math.cos(rightAz)
    );
    facePanelToEye(con.mesh, eye);
    facePanelToEye(board.mesh, eye);
    con.mesh.visible = panelsVisible;
    board.mesh.visible = panelsVisible;
  }

  function paintHud(force) {
    const now = performance.now();
    if (!force && !dirty && now - lastHud < 1000 / 15) return;
    lastHud = now;
    fillSamples();
    const layout = layoutConsole(state);
    if (con.canvas.height !== layout.height) {
      con.canvas.height = layout.height;
      con.mesh.geometry.dispose();
      con.mesh.geometry = new THREE.PlaneGeometry(PANEL_WORLD_W, PANEL_WORLD_W * (layout.height / layout.width));
      instrumentFillText(con.ctx);
    }
    resetTextMeter(con.ctx);
    resetTextMeter(board.ctx);
    paintConsole(con.ctx, state, hoverId);
    paintBoard(board.ctx, state, currentDerived(), samples);
    con.tex.needsUpdate = true;
    board.tex.needsUpdate = true;
    dirty = false;
  }

  function setView(i) {
    state.viewIndex = i;
    comfort.setViewpoint(viewpoints[i].id, { blink: false });
    if (sim) applySimCamera();
  }

  function applySimCamera() {
    const y = state.eyeY;
    camera.fov = (canvas.clientWidth / Math.max(1, canvas.clientHeight)) < 1.05 ? 122 : 96;
    camera.updateProjectionMatrix();
    if (state.viewIndex === 0) {
      camera.position.set(0, y + 0.18, 0.55);
      camera.lookAt(0, y - 0.2, -0.95);
    } else if (state.viewIndex === 1) {
      camera.position.set(0, y - 0.02, -0.34);
      camera.lookAt(0, y - 0.02, -0.95);
    } else {
      camera.position.set(0, y + 0.68, -0.95);
      camera.up.set(0, 0, -1);
      camera.lookAt(0, y - 0.16, -0.95);
      camera.up.set(0, 1, 0);
    }
  }

  function applyControl(id) {
    if (id === "mode-sandbox") { state.mode = "sandbox"; rebuildTarget(); }
    else if (id === "mode-mystery") { state.mode = "mystery"; rebuildTarget(); }
    else if (id === "eq-toggle") state.equationsOpen = !state.equationsOpen;
    else if (id && id.startsWith("preset-")) { state.presetId = id.slice(7); state.mode = "sandbox"; rebuildTarget(); }
    else if (id === "toggle-k") state.trueK = !state.trueK;
    else if (id === "inc-down") { state.incDeg = Math.max(0, state.incDeg - 1); rebuildTarget(); }
    else if (id === "inc-up") { state.incDeg = Math.min(90, state.incDeg + 1); rebuildTarget(); }
    else if (id === "inc-reset") { state.incDeg = 90; rebuildTarget(); }
    else if (id === "play") state.playing = !state.playing;
    else if (id === "noise") state.showNoise = !state.showNoise;
    else if (id === "hz") state.showHZ = !state.showHZ;
    else if (id === "view-1") setView(0);
    else if (id === "view-2") setView(1);
    else if (id === "view-3") setView(2);
    else if (id === "exit-vr") {
      window.__VR_EXIT_COUNT__ = (window.__VR_EXIT_COUNT__ || 0) + 1;
      if (session && typeof session.exitVR === "function") session.exitVR();
      if (sim && !window.__POPBOARD_VR_TEST__) {
        const url = new URL(location.href);
        url.searchParams.delete("xrsim");
        location.href = url.pathname + url.search + url.hash;
      }
    }
    else if (id === "height") {
      state.standing = !state.standing;
      state.eyeY = state.standing ? EYE_STANDING : EYE_SEATED;
      placePanels();
      if (sim) applySimCamera();
    }
    else if (id === "reset") {
      state.presetId = "hot-jupiter";
      state.incDeg = 90;
      state.trueK = true;
      state.showNoise = false;
      state.showHZ = true;
      state.playing = true;
      state.equationsOpen = false;
      rebuildTarget();
    }
    else if (id === "next-star") {
      state.fieldIndex = (state.fieldIndex + 1) % field.length;
      state.seed = field[state.fieldIndex].seed;
      rebuildTarget();
    } else if (id === "auto-fold") dirty = true;
    else if (id && id.startsWith("verdict-")) {
      const kind = id.slice(8);
      state.verdict = kind;
      state.score = scoreVerdict(target, { kind, period: target.orbits[0] ? target.orbits[0].period : 1, radiusEarth: 1, massEarth: 1 });
    }
    dirty = true;
  }

  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
  }

  function selectAt(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObject(con.mesh, false)[0];
    if (!hit || !hit.uv) return;
    const layout = layoutConsole(state);
    const b = hitTest(layout, hit.uv.x * layout.width, (1 - hit.uv.y) * layout.height);
    if (b) applyControl(b.id);
  }

  rebuildTarget();
  placePanels();
  paintHud(true);
  resize();
  addEventListener("resize", resize);

  if (sim) {
    const enterVrBtn = document.getElementById("enterVrBtn");
    if (enterVrBtn) enterVrBtn.hidden = true;
    const exitWrap = document.createElement("div");
    exitWrap.id = "exoVrExitWrap";
    exitWrap.style.cssText = "position:fixed;top:12px;right:12px;z-index:10001;";
    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.id = "exoVrExitBtn";
    exitBtn.textContent = "Exit VR Preview";
    exitBtn.style.cssText =
      "position:relative;min-height:44px;min-width:44px;padding:10px 16px;" +
      "border-radius:8px;border:2px solid #E6A82E;background:#1C2736;color:#F4EFE6;" +
      "font:700 14px/1.2 system-ui,sans-serif;cursor:pointer;";
    exitBtn.addEventListener("click", () => {
      const url = new URL(location.href);
      url.searchParams.delete("xrsim");
      location.href = url.pathname + url.search + url.hash;
    });
    exitWrap.appendChild(exitBtn);
    document.body.appendChild(exitWrap);
    const sweepKitExit = () => {
      for (const el of document.querySelectorAll(".vr-kit-exit-preview")) el.remove();
    };
    sweepKitExit();
    const sweepTimer = setInterval(sweepKitExit, 250);
    setTimeout(() => clearInterval(sweepTimer), 12000);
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
        placePanels();
        applySimCamera();
      }
    });
    canvas.addEventListener("pointerdown", (e) => selectAt(e.clientX, e.clientY));
  }

  function selectFromKit(i, ray) {
    if (!ray || !ray.origin || !ray.dir) return null;
    raycaster.set(ray.origin, ray.dir);
    const hit = raycaster.intersectObject(con.mesh, false)[0];
    if (hit && hit.uv) {
      const layout = layoutConsole(state);
      const b = hitTest(layout, hit.uv.x * layout.width, (1 - hit.uv.y) * layout.height);
      if (b) {
        applyControl(b.id);
        return b.id;
      }
    }
    return null;
  }

  const session = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
        onSelectStart: (i, ray) => { selectFromKit(i, ray); },
        onThumbstick: (i, axes) => {
          if (i === 1) comfort.processThumbstick(axes.x);
          if (i === 0 && Math.abs(axes.y) > 0.65) {
            state.incDeg = Math.max(0, Math.min(90, state.incDeg + (axes.y > 0 ? 0.2 : -0.2)));
            rebuildTarget();
          }
        },
        onTogglePanel: () => { panelsVisible = !panelsVisible; placePanels(); },
      });
    },
    onSessionStart: () => { canvas.style.display = "block"; },
    onSessionEnd: () => { canvas.style.display = sim ? "block" : "none"; vrInput && vrInput.dispose(); vrInput = null; },
  });

  const clock = new THREE.Clock();
  renderer.setAnimationLoop(() => {
    const dt = clock.getDelta();
    if (state.playing) {
      const P = target.orbits[0] ? target.orbits[0].period : 4;
      state.tDays += dt * (P / 8);
      dirty = true;
    }
    const derived = currentDerived();
    updateExoScene(bits, derived.mapped, derived, state);
    if (vrInput) vrInput.update(dt);
    placePanels();
    paintHud(false);
    renderer.render(scene, camera);
  });

  window.__POPBOARD_XRSIM__ = {
    moduleId: "exoplanets",
    get drawCalls() { return renderer.info.render.calls; },
    get triangles() { return renderer.info.render.triangles; },
    get state() {
      const d = currentDerived();
      return {
        mode: state.mode,
        presetId: state.presetId,
        seed: state.seed,
        incDeg: state.incDeg,
        phase: state.phase,
        playing: state.playing,
        showNoise: state.showNoise,
        showHZ: state.showHZ,
        viewIndex: state.viewIndex,
        trueK: state.trueK,
        derived: { depthPpm: d.depthPpm, K: d.K, b: d.b, transits: d.transits, T14Hours: d.T14Hours, densityGcm3: d.densityGcm3 },
      };
    },
    panels: { console: true, board: true },
    getEffectiveText: () => ({
      console: panelEffectiveReport(THREE, con),
      board: panelEffectiveReport(THREE, board),
    }),
    getTextLayout: () => ({
      console: panelTextLayoutReport(con.ctx),
      board: panelTextLayoutReport(board.ctx),
    }),
    getPanelFrame: () => {
      camera.updateMatrixWorld(true);
      const measure = (mesh) => {
        mesh.updateMatrixWorld(true);
        const hw = mesh.geometry.parameters.width / 2;
        const hh = mesh.geometry.parameters.height / 2;
        const vw = canvas.clientWidth || 1280;
        const vh = canvas.clientHeight || 800;
        const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => {
          const v = new THREE.Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld).project(camera);
          return { x: (v.x * 0.5 + 0.5) * vw, y: (-v.y * 0.5 + 0.5) * vh };
        });
        const ys = corners.map((c) => c.y);
        const xs = corners.map((c) => c.x);
        return {
          heightPct: ((Math.max(...ys) - Math.min(...ys)) / vh) * 100,
          minX: Math.min(...xs),
          maxX: Math.max(...xs),
          minY: Math.min(...ys),
          maxY: Math.max(...ys),
        };
      };
      return { console: measure(con.mesh), board: measure(board.mesh), fov: camera.fov, cam: camera.position.toArray() };
    },
    getPanelFacing: () => {
      camera.updateMatrixWorld(true);
      const eye = new THREE.Vector3();
      camera.getWorldPosition(eye);
      const measure = (mesh) => {
        mesh.updateMatrixWorld(true);
        const pos = mesh.getWorldPosition(new THREE.Vector3());
        const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
        const toEye = new THREE.Vector3(eye.x - pos.x, 0, eye.z - pos.z).normalize();
        const flat = new THREE.Vector3(normal.x, 0, normal.z).normalize();
        const dot = Math.min(1, Math.max(-1, flat.dot(toEye)));
        return { angleDeg: Math.acos(dot) * 180 / Math.PI, y: pos.y };
      };
      return { console: measure(con.mesh), board: measure(board.mesh) };
    },
    viewpoints: viewpoints.map((v) => v.id),
    selectControl: (id) => applyControl(id),
    selectFromKit: (i, ray) => selectFromKit(i, ray),
    getButtonAim: (id) => {
      const layout = layoutConsole(state);
      const button = layout.buttons.find((b) => b.id === id);
      if (!button) return null;
      con.mesh.updateMatrixWorld(true);
      const u = (button.x + button.w / 2) / layout.width;
      const v = 1 - (button.y + button.h / 2) / layout.height;
      const local = new THREE.Vector3((u - 0.5) * con.mesh.geometry.parameters.width, (v - 0.5) * con.mesh.geometry.parameters.height, 0);
      const world = local.applyMatrix4(con.mesh.matrixWorld);
      const eye = new THREE.Vector3();
      camera.getWorldPosition(eye);
      return {
        origin: eye.toArray(),
        target: world.toArray(),
        dir: world.clone().sub(eye).normalize().toArray(),
      };
    },
    getWorldBounds: () => {
      const boxOf = (obj) => {
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj);
        return { minX: box.min.x, minY: box.min.y, minZ: box.min.z, maxX: box.max.x, maxY: box.max.y, maxZ: box.max.z };
      };
      const stage = bits.root.getObjectByName("star") || bits.root;
      const subject = boxOf(stage);
      subject.minX -= 0.55;
      subject.maxX += 0.55;
      subject.minZ -= 0.55;
      subject.maxZ += 0.55;
      subject.minY -= 0.20;
      subject.maxY += 0.20;
      return { console: boxOf(con.mesh), board: boxOf(board.mesh), subject };
    },
    getTextDraws: () => ({
      console: (con.ctx.__textMeter && con.ctx.__textMeter.draws) || [],
      board: (board.ctx.__textMeter && board.ctx.__textMeter.draws) || [],
    }),
    getCanvasSize: () => ({
      console: { width: con.canvas.width, height: con.canvas.height },
      board: { width: board.canvas.width, height: board.canvas.height },
    }),
    session,
    setViewpoint: (i) => setView(i),
    budget: { drawCalls: DRAW_CALL_BUDGET, triangles: TRIANGLE_BUDGET },
    allowSmoothYaw: ALLOW_SMOOTH_YAW,
  };

  return { session, state };
}

if (typeof window !== "undefined" && new URLSearchParams(location.search).get("xrsim") === "1") {
  startExoplanetsVR();
}
