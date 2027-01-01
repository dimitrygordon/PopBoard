// Meta Quest 3S WebXR scene for #12 Projectile Motion (/study-projectile).
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  OKABE_ITO_HEX,
  createVRSession,
  VRInput,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";
import { installEffectiveTextProbe, publishEffectiveText } from "./effective-text.js";
import { createHudPanel, createTelemetryPanel } from "./hud-panel.js";

import {
  MODES,
  WORLDS,
  WORLD_IDS,
  BALLS,
  BALL_IDS,
  PROJECTILE_VIEWPOINTS,
  SELF_CHECK_LEVELS,
  sampleAt,
  createProjectileVRState,
  fireShot,
  setLaunchSite,
  setAngleDeg,
  setHeightM,
  stepProjectileVR,
  getProjectileTelemetry,
} from "./projectile-vr-core.js";

installEffectiveTextProbe();

function buildStarfield(count = 800) {
  const pos = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const a = (i * 2.399963) % (Math.PI * 2);
    const z = ((i / count) * 2) - 1;
    const r = 18;
    const s = Math.sqrt(Math.max(0, 1 - z * z));
    pos[i * 3] = r * s * Math.cos(a);
    pos[i * 3 + 1] = r * z;
    pos[i * 3 + 2] = r * s * Math.sin(a);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  return new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xf3ead6, size: 0.08 }));
}

export function mountProjectileVR({ container = document.body, search = window.location.search, xrsim = false, onPreviewEnd = null } = {}) {
  const params = new URLSearchParams(search);
  const calm = params.get("calm") === "1" || isReducedMotion(window);
  const state = createProjectileVRState(search, { calm });
  if (state.activePath && state.activePath.tFlight) {
    state.playbackT = state.activePath.tFlight * 0.42;
  }

  const overlay = document.createElement("div");
  overlay.className = "vr-track-d-overlay";
  overlay.style.cssText = "position:fixed;inset:0;z-index:9990;background:#060A14;";
  container.appendChild(overlay);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(window.innerWidth || 1280, window.innerHeight || 800);
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.shadowMap.enabled = false;
  overlay.appendChild(renderer.domElement);

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "pmVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  exitBtn.style.cssText =
    "position:absolute;top:12px;right:12px;z-index:2;min-height:44px;min-width:44px;padding:10px 16px;" +
    "border-radius:8px;border:2px solid #D55E00;background:#1C2736;color:#F4EFE6;" +
    "font:700 14px/1.2 system-ui,sans-serif;cursor:pointer;";
  overlay.appendChild(exitBtn);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a14);

  const camera = new THREE.PerspectiveCamera(82, (window.innerWidth || 1280) / (window.innerHeight || 800), 0.05, 60);
  camera.position.set(0.18, 1.50, 0.72);
  camera.lookAt(0.16, 1.15, -0.90);

  const rig = new THREE.Group();
  rig.name = "projectile-vr-rig";
  scene.add(rig);
  rig.add(camera);

  scene.add(new THREE.HemisphereLight(0xdce8ff, 0x1a2234, 0.85));
  const dirLight = new THREE.DirectionalLight(0xfff4dc, 0.9);
  dirLight.position.set(2, 4, 2);
  scene.add(dirLight);
  scene.add(buildStarfield(800));

  // Range tabletop sits in the open lower center so the shot is the hero of the xrsim view.
  const SEATED_DIORAMA_Y = 0.22;
  const STANDING_DIORAMA_Y = 0.24;
  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.set(0.08, SEATED_DIORAMA_Y, -0.62);
  dioramaRoot.scale.setScalar(1.12);
  scene.add(dioramaRoot);

  const groundMesh = new THREE.Mesh(
    new THREE.BoxGeometry(1.28, 0.04, 0.56),
    new THREE.MeshStandardMaterial({ color: 0x6b5a3e, roughness: 0.82 })
  );
  groundMesh.position.y = -0.02;
  dioramaRoot.add(groundMesh);

  const rangeRail = new THREE.Mesh(
    new THREE.BoxGeometry(1.22, 0.018, 0.04),
    new THREE.MeshBasicMaterial({ color: 0xf3ead6, toneMapped: false })
  );
  rangeRail.position.set(0, 0.012, 0.24);
  dioramaRoot.add(rangeRail);

  const launchX = -0.36;
  const pedestalMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 1, 0.18),
    new THREE.MeshStandardMaterial({ color: 0x8b9bb0, roughness: 0.7 })
  );
  dioramaRoot.add(pedestalMesh);

  const carriageMesh = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 0.07, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.55 })
  );
  dioramaRoot.add(carriageMesh);

  const barrelMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.040, 0.052, 0.26, 18),
    new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.32, metalness: 0.18 })
  );
  dioramaRoot.add(barrelMesh);

  const wheelGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.028, 16);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.6 });
  const leftWheel = new THREE.Mesh(wheelGeo, wheelMat);
  const rightWheel = new THREE.Mesh(wheelGeo, wheelMat);
  leftWheel.rotation.z = Math.PI / 2;
  rightWheel.rotation.z = Math.PI / 2;
  dioramaRoot.add(leftWheel, rightWheel);

  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.055, 20, 16),
    new THREE.MeshStandardMaterial({ color: OKABE_ITO_HEX.orange, roughness: 0.32, emissive: 0x5a2a00, emissiveIntensity: 0.25 })
  );
  dioramaRoot.add(ballMesh);

  // Velocity component arrows (vx in #56B4E9, vy in #E69F00).
  const vxArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.12, OKABE_ITO_HEX.skyBlue, 0.025, 0.015);
  const vyArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.12, OKABE_ITO_HEX.orange, 0.025, 0.015);
  dioramaRoot.add(vxArrow, vyArrow);

  // Pre-allocated trajectory line (isotropic scale applied uniformly to x and y!).
  const MAX_TRAJ_PTS = 160;
  const trajPositions = new Float32Array(MAX_TRAJ_PTS * 3);
  const trajGeo = new THREE.BufferGeometry();
  trajGeo.setAttribute("position", new THREE.BufferAttribute(trajPositions, 3));
  const trajLine = new THREE.Line(trajGeo, new THREE.LineBasicMaterial({ color: OKABE_ITO_HEX.skyBlue }));
  dioramaRoot.add(trajLine);
  const trajMarks = [];
  for (let i = 0; i < 18; i++) {
    const mark = new THREE.Mesh(
      new THREE.SphereGeometry(0.028, 12, 10),
      new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.skyBlue, toneMapped: false })
    );
    mark.visible = false;
    dioramaRoot.add(mark);
    trajMarks.push(mark);
  }
  for (let i = 0; i <= 5; i++) {
    const tick = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.07, 0.05),
      new THREE.MeshBasicMaterial({ color: 0xffd166, toneMapped: false })
    );
    tick.position.set(-0.50 + i * 0.22, 0.04, 0.24);
    dioramaRoot.add(tick);
  }

  const noAirPositions = new Float32Array(MAX_TRAJ_PTS * 3);
  const noAirGeo = new THREE.BufferGeometry();
  noAirGeo.setAttribute("position", new THREE.BufferAttribute(noAirPositions, 3));
  const noAirLine = new THREE.Line(noAirGeo, new THREE.LineBasicMaterial({ color: OKABE_ITO_HEX.yellow }));
  dioramaRoot.add(noAirLine);

  const comfort = createVRComfort({
    rig,
    viewpoints: PROJECTILE_VIEWPOINTS,
    initialViewpointId: "side",
  });

  function buildConsoleButtons() {
    return [
      { id: "fire", label: "Fire Shot", active: true },
      { id: "mode_next", label: state.mode === "components" ? "Vectors" : state.mode.charAt(0).toUpperCase() + state.mode.slice(1) },
      { id: "angle_down", label: "Angle -5" },
      { id: "angle_up", label: "Angle +5" },
      { id: "site_cycle", label: state.site.charAt(0).toUpperCase() + state.site.slice(1) },
      { id: "height_cycle", label: "h: " + (state.site === "ground" ? 0 : state.h) + " m" },
      { id: "world_next", label: (WORLDS[state.worldId] || WORLDS.earth).name },
      { id: "ball_next", label: (BALLS[state.ballId] || BALLS.cannonball).name },
      { id: "toggle_drag", label: state.dragOn ? "Drag ON" : "Drag OFF", active: state.dragOn },
      { id: "self_check", label: state.selfCheck === "Getting There" ? "Almost" : state.selfCheck === "Got Stuck" ? "Stuck" : (state.selfCheck || "Got It") },
      { id: "exit", label: "Exit VR" },
    ];
  }

  const consolePanel = createHudPanel({
    THREE,
    title: "Projectile Motion",
    width: 840,
    height: 860,
    worldWidth: 0.78,
    fontPx: 62,
    buttonHeight: 112,
    columns: 2,
    buttons: buildConsoleButtons(),
  });
  consolePanel.render();
  scene.add(consolePanel.mesh);

  const telemetryPanel = createTelemetryPanel({
    THREE,
    title: "Projectile Telemetry",
    width: 1600,
    height: 860,
    worldWidth: 1.12,
    fontPx: 68,
    readouts: getProjectileTelemetry(state).readouts,
  });
  telemetryPanel.render();
  scene.add(telemetryPanel.mesh);
  placeHudPanels();
  refreshHUD();

  function placeHudPanels() {
    const eye = new THREE.Vector3();
    camera.getWorldPosition(eye);
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const place = (mesh, azDeg) => {
      const az = (azDeg * Math.PI) / 180;
      mesh.position.copy(eye)
        .addScaledVector(forward, Math.cos(az) * 1.88)
        .addScaledVector(right, Math.sin(az) * 1.88);
      mesh.position.y = eye.y + 0.02;
      mesh.lookAt(eye.x, mesh.position.y, eye.z);
    };
    place(telemetryPanel.mesh, -18);
    place(consolePanel.mesh, 18);
  }

  function refreshHUD() {
    const tel = getProjectileTelemetry(state);
    const cut = tel.title.indexOf(" (");
    telemetryPanel.setTitle(cut > 0 ? tel.title.slice(0, cut) : tel.title);
    telemetryPanel.setSubtitle(cut > 0 ? tel.title.slice(cut + 2, tel.title.endsWith(")") ? -1 : undefined) : "");
    telemetryPanel.setReadouts(tel.readouts);
    telemetryPanel.render();
    consolePanel.setButtons(buildConsoleButtons());
    consolePanel.render();
    publishEffectiveText([
      { id: "telemetry", mesh: telemetryPanel.mesh, canvas: telemetryPanel.canvas },
      { id: "console", mesh: consolePanel.mesh, canvas: consolePanel.canvas },
    ]);
    const rects = consolePanel.getRects();
    const canvasW = consolePanel.canvas.width;
    const worldW = consolePanel.mesh.geometry.parameters.width;
    const minCanvasH = Math.min(...rects.map((rect) => rect.height));
    window.__vrButtons = {
      minCanvasH,
      canvasW,
      worldW,
      standardPx: minCanvasH * (worldW / canvasW) * (1024 / 0.80),
    };
    window.__vrPreview = {
      camera,
      panels: [telemetryPanel.mesh, consolePanel.mesh],
      subjectRoot: dioramaRoot,
      controlMesh: consolePanel.mesh,
      controlCanvas: consolePanel.canvas,
      telemetryCanvas: telemetryPanel.canvas,
      getControlButtons: () => consolePanel.getRects(),
      ballMesh,
      trajMarks,
    };
    window.__vrSessionApi = {
      get input() { return vrInput; },
      isSessionActive: () => !!(sessionController && sessionController.isActive()),
      getState: () => ({
        angle: state.angle,
        exited: !overlay.isConnected,
      }),
      rayForButton(id) {
        const button = consolePanel.getRects().find((rect) => rect.id === id);
        if (!button) return null;
        consolePanel.mesh.updateWorldMatrix(true, false);
        const u = (button.x + button.width / 2) / consolePanel.canvas.width;
        const v = 1 - (button.y + button.height / 2) / consolePanel.canvas.height;
        const local = new THREE.Vector3(
          (u - 0.5) * consolePanel.mesh.geometry.parameters.width,
          (v - 0.5) * consolePanel.mesh.geometry.parameters.height,
          0
        );
        const target = local.applyMatrix4(consolePanel.mesh.matrixWorld);
        const origin = new THREE.Vector3();
        camera.getWorldPosition(origin);
        return { origin, dir: target.clone().sub(origin).normalize() };
      },
    };
    window.__vrContrastPairs = [
      ["#F3EAD6", "#111827"],
      ["#B9C4D4", "#111827"],
      ["#0B1130", "#E6B84C"],
      ["#F4EFE6", "#2A1B18"],
      ["#F3EAD6", "#1D2432"],
    ];
  }

  function handleAction(id) {
    if (id === "exit") {
      if (sessionController && sessionController.isActive()) sessionController.exitVR();
      dispose();
      return;
    } else if (id === "fire") {
      fireShot(state);
    } else if (id === "mode_next") {
      state.mode = MODES[(MODES.indexOf(state.mode) + 1) % MODES.length];
      state.showComponents = state.mode === "components";
      state.dragOn = state.mode === "drag";
      state.showNoAir = state.mode === "drag";
      fireShot(state, { recordTry: false });
    } else if (id === "angle_up") {
      setAngleDeg(state, state.angle + 5);
    } else if (id === "angle_down") {
      setAngleDeg(state, state.angle - 5);
    } else if (id === "site_cycle") {
      const sites = ["ground", "cliff", "tower"];
      setLaunchSite(state, sites[(sites.indexOf(state.site) + 1) % sites.length]);
    } else if (id === "height_cycle") {
      const heights = [0, 20, 50, 100];
      const curH = state.site === "ground" ? 0 : state.h;
      const nextH = heights[(heights.indexOf(curH) + 1) % heights.length];
      setHeightM(state, nextH);
    } else if (id === "world_next") {
      state.worldId = WORLD_IDS[(WORLD_IDS.indexOf(state.worldId) + 1) % WORLD_IDS.length];
      fireShot(state, { recordTry: false });
    } else if (id === "ball_next") {
      state.ballId = BALL_IDS[(BALL_IDS.indexOf(state.ballId) + 1) % BALL_IDS.length];
      fireShot(state, { recordTry: false });
    } else if (id === "toggle_drag") {
      state.dragOn = !state.dragOn;
      fireShot(state, { recordTry: false });
    } else if (id === "self_check") {
      state.selfCheck = SELF_CHECK_LEVELS[(SELF_CHECK_LEVELS.indexOf(state.selfCheck) + 1) % SELF_CHECK_LEVELS.length];
    }
    refreshHUD();
  }

  let vrInput = null;
  const sessionController = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
        onThumbstick: (index, axes) => {
          if (index === 1) comfort.processThumbstick(axes.x);
        },
        onSecondaryButton: (index) => {
          if (index === 0) {
            state.standing = !state.standing;
            dioramaRoot.position.y = state.standing ? STANDING_DIORAMA_Y : SEATED_DIORAMA_Y;
          } else {
            comfort.cycleViewpoint();
          }
        },
        onSelectStart: (_index, ray) => {
          if (!vrInput) return;
          const hit = vrInput.hitTest(ray, [consolePanel.mesh])[0];
          if (hit && hit.uv) {
            const btn = consolePanel.hitTestUV(hit.uv.x, hit.uv.y);
            if (btn) handleAction(btn.id);
          }
        },
      });
    },
    onSessionEnd: () => {
      if (vrInput) {
        vrInput.dispose();
        vrInput = null;
      }
    },
  });

  function syncMeshes() {
    const tel = getProjectileTelemetry(state);
    const { scaleX, scaleY } = tel.scaleInfo; // Uniform isotropic: scaleX === scaleY
    const hReal = state.site === "ground" ? 0 : state.h;
    const hDisplay = Math.max(0.005, hReal * scaleY);

    pedestalMesh.visible = hReal > 0;
    pedestalMesh.scale.y = hDisplay;
    pedestalMesh.position.set(launchX, hDisplay / 2, 0);

    carriageMesh.position.set(launchX, hDisplay + 0.035, 0);
    barrelMesh.position.set(launchX, hDisplay + 0.09, 0);
    barrelMesh.rotation.z = -((90 - state.angle) * Math.PI) / 180;
    leftWheel.position.set(launchX, hDisplay + 0.055, 0.09);
    rightWheel.position.set(launchX, hDisplay + 0.055, -0.09);

    // Update trajectory line using uniform isotropic scale.
    const pts = state.activePath ? (state.activePath.path || state.activePath.pts || []) : [];
    const count = Math.min(pts.length, MAX_TRAJ_PTS);
    for (let i = 0; i < count; i++) {
      const idx = Math.min(pts.length - 1, Math.floor((i / Math.max(1, count - 1)) * (pts.length - 1)));
      trajPositions[i * 3] = launchX + pts[idx].x * scaleX;
      trajPositions[i * 3 + 1] = Math.max(0.005, pts[idx].y * scaleY);
      trajPositions[i * 3 + 2] = 0;
    }
    trajGeo.setDrawRange(0, count);
    trajGeo.attributes.position.needsUpdate = true;
    for (let i = 0; i < trajMarks.length; i++) {
      const mark = trajMarks[i];
      if (count < 2) {
        mark.visible = false;
        continue;
      }
      const idx = Math.round((i / (trajMarks.length - 1)) * (count - 1));
      mark.visible = true;
      mark.position.set(trajPositions[idx * 3], trajPositions[idx * 3 + 1], 0.01);
    }

    noAirLine.visible = Boolean(state.showNoAir && state.noAirPath && state.noAirPath.pts);
    if (noAirLine.visible) {
      const npts = state.noAirPath.pts;
      const nCount = Math.min(npts.length, MAX_TRAJ_PTS);
      for (let i = 0; i < nCount; i++) {
        noAirPositions[i * 3] = launchX + npts[i].x * scaleX;
        noAirPositions[i * 3 + 1] = Math.max(0.005, npts[i].y * scaleY);
        noAirPositions[i * 3 + 2] = 0.015;
      }
      noAirGeo.setDrawRange(0, nCount);
      noAirGeo.attributes.position.needsUpdate = true;
    }

    if (pts.length > 0) {
      const s = sampleAt(pts, Math.min(state.playbackT, state.activePath.tFlight));
      const bx = launchX + s.x * scaleX;
      const by = Math.max(0.055, s.y * scaleY);
      ballMesh.position.set(bx, by, 0.02);

      const showVec = state.showComponents;
      vxArrow.visible = showVec;
      vyArrow.visible = showVec && Math.abs(s.vy) > 0.2;
      if (showVec) {
        vxArrow.position.set(bx, by, 0);
        vxArrow.setLength(Math.min(0.22, Math.max(0.04, Math.abs(s.vx) * 0.008)), 0.025, 0.015);
        vyArrow.position.set(bx, by, 0);
        vyArrow.setDirection(new THREE.Vector3(0, s.vy >= 0 ? 1 : -1, 0));
        vyArrow.setLength(Math.min(0.22, Math.max(0.04, Math.abs(s.vy) * 0.008)), 0.025, 0.015);
      }
    }
  }

  let lastMs = performance.now();
  let lastHudMs = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastMs) / 1000));
    lastMs = now;
    if (vrInput) vrInput.update();
    stepProjectileVR(state, dt);
    syncMeshes();
    if (now - lastHudMs >= 120) {
      lastHudMs = now;
      const tel = getProjectileTelemetry(state);
      telemetryPanel.setReadouts(tel.readouts);
      telemetryPanel.render();
    }
    renderer.render(scene, camera);
  });

  function dispose() {
    renderer.setAnimationLoop(null);
    if (vrInput) vrInput.dispose();
    renderer.dispose();
    if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
    if (typeof onPreviewEnd === "function") onPreviewEnd();
  }

  exitBtn.addEventListener("click", () => {
    if (sessionController && sessionController.isActive()) {
      sessionController.exitVR();
    }
    dispose();
  });

  const api = {
    module: "projectile",
    ready: true,
    active: true,
    xrsim: Boolean(xrsim),
    sessionController,
    getState: () => state,
    getTelemetry: () => getProjectileTelemetry(state),
    getBudget: () => ({
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      maxDrawCalls: 80,
      maxTriangles: 50000,
    }),
    pressButton: handleAction,
    setFlight: (opts = {}) => {
      if (opts.mode) state.mode = opts.mode;
      if (opts.worldId) state.worldId = opts.worldId;
      if (opts.ballId) state.ballId = opts.ballId;
      if (opts.site) state.site = opts.site;
      if (opts.h != null) state.h = opts.h;
      if (opts.angle != null) state.angle = opts.angle;
      if (opts.speed != null) state.speed = opts.speed;
      state.standing = Boolean(opts.standing);
      dioramaRoot.position.y = state.standing ? STANDING_DIORAMA_Y : SEATED_DIORAMA_Y;
      state.dragOn = state.mode === "drag" || Boolean(opts.dragOn);
      state.showComponents = state.mode === "components";
      state.paused = true;
      fireShot(state, { recordTry: false });
      syncMeshes();
      refreshHUD();
    },
    sampleFlight: (steps = 24) => {
      const path = state.activePath;
      const samples = [];
      if (!path) return samples;
      for (let i = 0; i <= steps; i++) {
        state.playbackT = (path.tFlight || 0) * (i / steps);
        syncMeshes();
        const ball = new THREE.Vector3();
        ballMesh.getWorldPosition(ball);
        samples.push({
          ball: ball.toArray(),
          marks: trajMarks.filter((mark) => mark.visible).map((mark) => {
            const p = new THREE.Vector3();
            mark.getWorldPosition(p);
            return p.toArray();
          }),
        });
      }
      return samples;
    },
    setAngle: (deg) => { setAngleDeg(state, deg); refreshHUD(); },
    setHeight: (h) => { setHeightM(state, h); refreshHUD(); },
    setSite: (site) => { setLaunchSite(state, site); refreshHUD(); },
    fire: () => { fireShot(state); refreshHUD(); },
    step: (dt) => { stepProjectileVR(state, dt); syncMeshes(); refreshHUD(); },
    snapTurn: (dir) => comfort.snapTurn(dir),
    cycleViewpoint: () => comfort.cycleViewpoint(),
    dispose,
  };

  window.__pmVR = api;
  window.__projectileVR = api;
  return api;
}
