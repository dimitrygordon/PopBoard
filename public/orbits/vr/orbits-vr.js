// Meta Quest 3S WebXR scene for #10 Orbital Mechanics & Gravity Playground (/study-orbits).
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  OKABE_ITO,
  OKABE_ITO_HEX,
  VR_HUD_PALETTE,
  createVRSession,
  VRInput,
  createVRPanel,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";

import {
  ORBITS_WARPS,
  PLAYGROUND_PRESET_IDS,
  ORBITS_VIEWPOINTS,
  SELF_CHECK_LEVELS,
  TABLE_RADIUS_M,
  SEATED_TABLE_Y,
  STANDING_TABLE_Y,
  SOLAR_ORDER,
  SOLAR_SPEEDS,
  clampDisplayRadius,
  worldToTablePos,
  tableToWorldPos,
  createOrbitsVRState,
  loadPlaygroundPreset,
  enterSolarMode,
  dropBodyInPlayground,
  deleteSelectedBody,
  stepOrbitsVR,
  getOrbitsTelemetry,
  verifySunEarthEnergyDrift,
  addPlanet,
  lagrangePoints,
} from "./orbits-vr-core.js";

const BODY_COLORS = [
  OKABE_ITO_HEX.orange,
  OKABE_ITO_HEX.skyBlue,
  OKABE_ITO_HEX.bluishGreen,
  OKABE_ITO_HEX.yellow,
  OKABE_ITO_HEX.reddishPurple,
  OKABE_ITO_HEX.blue,
  OKABE_ITO_HEX.vermillion,
];

function buildStarfield(count = 1000) {
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = Math.sin(i * 12.9898 + 1.23) * 43758.5453;
    const v = Math.sin(i * 78.233 + 4.56) * 43758.5453;
    const fracU = u - Math.floor(u);
    const fracV = v - Math.floor(v);
    const theta = fracU * Math.PI * 2;
    const phi = Math.acos(2 * fracV - 1);
    const r = 18 + (i % 7) * 1.5;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = r * Math.cos(phi);
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({ color: 0xf3ead6, size: 0.09, sizeAttenuation: true });
  return new THREE.Points(geo, mat);
}

export function mountOrbitsVR({ container = document.body, search = window.location.search, xrsim = false } = {}) {
  const params = new URLSearchParams(search);
  const calm = params.get("calm") === "1" || isReducedMotion(window);
  const state = createOrbitsVRState(search, { calm });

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

  if (xrsim) {
    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.id = "omVrExitBtn";
    exitBtn.textContent = "Exit VR Preview";
    exitBtn.style.cssText =
      "position:fixed;top:12px;right:12px;z-index:9995;min-height:44px;min-width:44px;padding:10px 16px;" +
      "border-radius:8px;border:2px solid #E6A82E;background:#1C2736;color:#F4EFE6;" +
      "font:700 14px/1.2 system-ui,sans-serif;cursor:pointer;";
    exitBtn.addEventListener("click", () => {
      const url = new URL(window.location.href);
      url.searchParams.delete("xrsim");
      window.location.href = url.pathname + url.search + url.hash;
    });
    document.body.appendChild(exitBtn);
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a14);

  const camera = new THREE.PerspectiveCamera(60, (window.innerWidth || 1280) / (window.innerHeight || 800), 0.05, 60);
  camera.position.set(0.18, 1.52, 0.72);
  camera.lookAt(0.16, 1.15, -0.95);

  const rig = new THREE.Group();
  rig.name = "orbits-vr-rig";
  scene.add(rig);
  rig.add(camera);

  // At most 2 scene lights (Quest 3S 72 Hz budget).
  const hemiLight = new THREE.HemisphereLight(0xdce8ff, 0x1a2234, 0.85);
  const dirLight = new THREE.DirectionalLight(0xfff4dc, 0.9);
  dirLight.position.set(2, 4, 2);
  scene.add(hemiLight);
  scene.add(dirLight);
  scene.add(buildStarfield(1000));

  // Stationary diorama root (seated 0.95 m / standing 1.25 m).
  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.set(0, SEATED_TABLE_Y, -0.85);
  scene.add(dioramaRoot);

  // Circular slate tabletop (radius 0.60 m).
  const tableGeo = new THREE.CylinderGeometry(TABLE_RADIUS_M, TABLE_RADIUS_M * 0.96, 0.03, 48);
  const tableMat = new THREE.MeshStandardMaterial({ color: 0x131b2b, roughness: 0.9, metalness: 0.08 });
  const tableMesh = new THREE.Mesh(tableGeo, tableMat);
  tableMesh.position.y = -0.015;
  dioramaRoot.add(tableMesh);

  const rimGeo = new THREE.TorusGeometry(TABLE_RADIUS_M, 0.006, 8, 64);
  const rimMat = new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.skyBlue });
  const rimMesh = new THREE.Mesh(rimGeo, rimMat);
  rimMesh.rotation.x = Math.PI / 2;
  dioramaRoot.add(rimMesh);

  // True-AU ruler rings (visible in Solar System mode when toggled).
  const rulerGroup = new THREE.Group();
  rulerGroup.visible = false;
  [1, 5, 10, 20, 30].forEach((au) => {
    const r = (au / 30.07) * 0.55;
    const g = new THREE.RingGeometry(Math.max(0.005, r - 0.002), r + 0.002, 48);
    const m = new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide, transparent: true, opacity: 0.45 });
    const ring = new THREE.Mesh(g, m);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.003;
    rulerGroup.add(ring);
  });
  dioramaRoot.add(rulerGroup);

  // Pooled body meshes (max 16 active rendered spheres to stay well under draw call cap).
  const MAX_RENDER_BODIES = 16;
  const sphereGeo = new THREE.SphereGeometry(1, 20, 14);
  const bodyMeshes = [];
  for (let i = 0; i < MAX_RENDER_BODIES; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: BODY_COLORS[i % BODY_COLORS.length],
      roughness: 0.55,
      metalness: 0.1,
    });
    const mesh = new THREE.Mesh(sphereGeo, mat);
    mesh.visible = false;
    dioramaRoot.add(mesh);
    bodyMeshes.push(mesh);
  }

  // Velocity (#56B4E9) and Gravity (#E69F00) arrows for selected body.
  const velArrow = new THREE.ArrowHelper(new THREE.Vector3(1, 0, 0), new THREE.Vector3(), 0.15, OKABE_ITO_HEX.skyBlue, 0.035, 0.02);
  const gravArrow = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(), 0.15, OKABE_ITO_HEX.orange, 0.04, 0.024);
  dioramaRoot.add(velArrow);
  dioramaRoot.add(gravArrow);

  // Lagrange L4/L5 markers (octahedron shapes for shape redundancy).
  const lagGeo = new THREE.OctahedronGeometry(0.016);
  const lagMat = new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.yellow });
  const lagL4 = new THREE.Mesh(lagGeo, lagMat);
  const lagL5 = new THREE.Mesh(lagGeo, lagMat);
  lagL4.visible = false;
  lagL5.visible = false;
  dioramaRoot.add(lagL4, lagL5);

  // Comfort helper (30-deg snap turn only, fixed viewpoints).
  const comfort = createVRComfort({
    rig,
    viewpoints: ORBITS_VIEWPOINTS,
    initialViewpointId: "tabletop",
  });

  function buildConsoleButtons() {
    if (state.solarMode) {
      return [
        { id: "mode_playground", label: "Playground" },
        { id: "solar_real", label: "Real Solar" },
        { id: "solar_speed", label: "Speed " + SOLAR_SPEEDS[state.solarSpeedIdx] + "y" },
        { id: "solar_ruler", label: state.trueAuRuler ? "Ruler ON" : "AU Ruler", active: state.trueAuRuler },
        { id: "play_pause", label: state.paused ? "Play" : "Pause", active: !state.paused },
        { id: "delete_body", label: "Remove" },
        { id: "viewpoint", label: "Viewpoint" },
        { id: "self_check", label: state.selfCheck || "Got It" },
      ];
    }
    const warp = ORBITS_WARPS[state.warpIdx];
    return [
      { id: "play_pause", label: state.paused ? "Play" : "Pause", active: !state.paused },
      { id: "warp", label: "Warp " + warp + "x" },
      { id: "tool_toggle", label: "Tool: " + state.tool },
      { id: "mass_cycle", label: "Mass: " + state.massSize },
      { id: "preset_next", label: "Next Scene" },
      { id: "mode_solar", label: "Solar Mode" },
      { id: "toggle_lagrange", label: "Lagrange", active: state.showLagrange },
      { id: "toggle_escape", label: "Escape v", active: state.showEscape },
      { id: "toggle_vectors", label: "Arrows", active: state.showVectors },
      { id: "reset", label: "Reset" },
    ];
  }

  const consolePanel = createVRPanel({
    THREE,
    title: "Orbital Mechanics",
    width: 1024,
    height: 912,
    worldWidth: 0.72,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 2,
    buttons: buildConsoleButtons(),
    palette: VR_HUD_PALETTE,
  });
  consolePanel.mesh.position.set(0.96, SEATED_TABLE_Y + 0.08, -0.55);
  consolePanel.mesh.rotation.set(-0.22, -0.42, 0);
  consolePanel.render();
  scene.add(consolePanel.mesh);

  const telemetryPanel = createVRPanel({
    THREE,
    title: "Telemetry",
    width: 1536,
    height: 580,
    worldWidth: 1.56,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 1,
    readouts: getOrbitsTelemetry(state).readouts,
    palette: VR_HUD_PALETTE,
  });
  telemetryPanel.mesh.position.set(0, 1.50, -1.52);
  telemetryPanel.mesh.lookAt(0.18, 1.52, 0.72);
  telemetryPanel.render();
  scene.add(telemetryPanel.mesh);

  function refreshHUD() {
    const tel = getOrbitsTelemetry(state);
    telemetryPanel.setTitle(tel.title);
    telemetryPanel.setReadouts(tel.readouts);
    telemetryPanel.render();
    consolePanel.setButtons(buildConsoleButtons());
    consolePanel.render();
  }

  function applyStandingPose() {
    const y = state.standing ? STANDING_TABLE_Y : SEATED_TABLE_Y;
    dioramaRoot.position.y = y;
    consolePanel.mesh.position.y = y + 0.08;
    telemetryPanel.mesh.position.y = state.standing ? 1.82 : 1.50;
    telemetryPanel.mesh.lookAt(0.18, state.standing ? 1.70 : 1.52, 0.72);
  }

  function handleAction(id) {
    if (id === "play_pause") {
      state.paused = !state.paused;
    } else if (id === "warp") {
      state.warpIdx = (state.warpIdx + 1) % ORBITS_WARPS.length;
    } else if (id === "tool_toggle") {
      state.tool = state.tool === "planet" ? "star" : "planet";
    } else if (id === "mass_cycle") {
      const order = ["S", "M", "L"];
      state.massSize = order[(order.indexOf(state.massSize) + 1) % order.length];
    } else if (id === "preset_next") {
      const idx = (PLAYGROUND_PRESET_IDS.indexOf(state.presetId) + 1) % PLAYGROUND_PRESET_IDS.length;
      loadPlaygroundPreset(state, PLAYGROUND_PRESET_IDS[idx]);
    } else if (id === "mode_solar") {
      enterSolarMode(state, "build");
    } else if (id === "mode_playground") {
      loadPlaygroundPreset(state, state.presetId);
    } else if (id === "solar_real") {
      state.solarSys = state.solarSys ? enterSolarMode(state, state.solarTab).solarSys : state.solarSys;
      loadPlaygroundPreset(state, state.presetId);
      enterSolarMode(state, "build");
    } else if (id === "solar_speed") {
      state.solarSpeedIdx = (state.solarSpeedIdx + 1) % SOLAR_SPEEDS.length;
    } else if (id === "solar_ruler") {
      state.trueAuRuler = !state.trueAuRuler;
    } else if (id === "toggle_lagrange") {
      state.showLagrange = !state.showLagrange;
    } else if (id === "toggle_escape") {
      state.showEscape = !state.showEscape;
    } else if (id === "toggle_vectors") {
      state.showVectors = !state.showVectors;
    } else if (id === "delete_body") {
      deleteSelectedBody(state);
    } else if (id === "reset") {
      if (state.solarMode) enterSolarMode(state, state.solarTab);
      else loadPlaygroundPreset(state, state.presetId);
    } else if (id === "viewpoint") {
      comfort.cycleViewpoint();
    } else if (id === "self_check") {
      const nextIdx = (SELF_CHECK_LEVELS.indexOf(state.selfCheck) + 1) % SELF_CHECK_LEVELS.length;
      state.selfCheck = SELF_CHECK_LEVELS[nextIdx];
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
            applyStandingPose();
          } else {
            comfort.cycleViewpoint();
          }
        },
        onSelectStart: (_index, ray) => {
          if (!vrInput) return;
          const hits = vrInput.hitTest(ray, [consolePanel.mesh, tableMesh]);
          if (!hits.length) return;
          const first = hits[0];
          if (first.object === consolePanel.mesh && first.uv) {
            const btn = consolePanel.hitTestUV(first.uv.x, first.uv.y);
            if (btn) handleAction(btn.id);
          } else if (first.object === tableMesh) {
            const localPt = dioramaRoot.worldToLocal(first.point.clone());
            const wPos = tableToWorldPos(localPt.x, localPt.z, state.solarMode);
            if (state.solarMode) {
              const key = SOLAR_ORDER[state.solarSys.bodies.length % SOLAR_ORDER.length];
              addPlanet(state.solarSys, key, wPos.x, wPos.y, 0, 0);
            } else {
              dropBodyInPlayground(state, wPos.x, wPos.y, 0, 0.85);
            }
            refreshHUD();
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

  function syncSceneMeshes() {
    rulerGroup.visible = state.solarMode && state.trueAuRuler;
    const bodies = state.solarMode ? state.solarSys.bodies : state.sys.bodies;
    let offset = 0;

    if (state.solarMode) {
      const sunMesh = bodyMeshes[0];
      sunMesh.visible = true;
      sunMesh.position.set(0, 0.045, 0);
      sunMesh.scale.setScalar(0.042);
      sunMesh.material.color.setHex(OKABE_ITO_HEX.yellow);
      offset = 1;
    }

    for (let i = offset; i < MAX_RENDER_BODIES; i++) {
      const body = bodies[i - offset];
      const mesh = bodyMeshes[i];
      if (!body) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;
      const p = worldToTablePos(body.x, body.y, state.solarMode, state.trueAuRuler);
      const r = state.solarMode ? 0.018 : clampDisplayRadius(body.m, body.kind);
      mesh.position.set(p.x, r + 0.008, p.z);
      mesh.scale.setScalar(r);
      mesh.material.color.setHex(
        body.kind === "star" ? OKABE_ITO_HEX.yellow : BODY_COLORS[(i - offset) % BODY_COLORS.length]
      );
    }

    // Velocity and Gravity arrows on selected body in playground mode.
    const sel = !state.solarMode
      ? (state.sys.bodies.find((b) => b.id === state.selectedBodyId) || state.sys.bodies[1] || null)
      : null;
    if (sel && state.showVectors && state.sys.bodies.length >= 2) {
      const p = worldToTablePos(sel.x, sel.y, false, false);
      const origin = new THREE.Vector3(p.x, 0.04, p.z);
      const vDir = new THREE.Vector3(sel.vx, 0, -sel.vy);
      if (vDir.lengthSq() > 1e-8) {
        velArrow.visible = true;
        velArrow.position.copy(origin);
        velArrow.setDirection(vDir.clone().normalize());
        velArrow.setLength(Math.min(0.22, Math.max(0.06, vDir.length() * 0.14)), 0.032, 0.02);
      } else {
        velArrow.visible = false;
      }
      const primary = state.sys.bodies[0];
      const gDir = new THREE.Vector3(primary.x - sel.x, 0, -(primary.y - sel.y));
      if (gDir.lengthSq() > 1e-8 && primary.id !== sel.id) {
        gravArrow.visible = true;
        gravArrow.position.copy(origin);
        gravArrow.setDirection(gDir.clone().normalize());
        gravArrow.setLength(0.14, 0.035, 0.022);
      } else {
        gravArrow.visible = false;
      }
    } else {
      velArrow.visible = false;
      gravArrow.visible = false;
    }

    if (!state.solarMode && state.showLagrange && state.sys.bodies.length >= 2) {
      const lp = lagrangePoints(state.sys.bodies[0], state.sys.bodies[1]);
      if (lp && lp.L4 && lp.L5) {
        const p4 = worldToTablePos(lp.L4.x, lp.L4.y, false, false);
        const p5 = worldToTablePos(lp.L5.x, lp.L5.y, false, false);
        lagL4.visible = true;
        lagL5.visible = true;
        lagL4.position.set(p4.x, 0.03, p4.z);
        lagL5.position.set(p5.x, 0.03, p5.z);
      } else {
        lagL4.visible = false;
        lagL5.visible = false;
      }
    } else {
      lagL4.visible = false;
      lagL5.visible = false;
    }
  }

  let lastFrameMs = performance.now();
  let lastHudMs = 0;

  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastFrameMs) / 1000));
    lastFrameMs = now;
    if (vrInput) vrInput.update();
    stepOrbitsVR(state, dt);
    syncSceneMeshes();
    if (now - lastHudMs >= 120) {
      lastHudMs = now;
      const tel = getOrbitsTelemetry(state);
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
  }

  const api = {
    module: "orbits",
    ready: true,
    active: true,
    xrsim: Boolean(xrsim),
    sessionController,
    getState: () => state,
    getTelemetry: () => getOrbitsTelemetry(state),
    getBudget: () => ({
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      maxDrawCalls: 80,
      maxTriangles: 50000,
    }),
    pressButton: handleAction,
    setPreset: (id) => { loadPlaygroundPreset(state, id); refreshHUD(); },
    enterSolarMode: (tab) => { enterSolarMode(state, tab); refreshHUD(); },
    step: (dt) => { stepOrbitsVR(state, dt); syncSceneMeshes(); refreshHUD(); },
    snapTurn: (dir) => comfort.snapTurn(dir),
    cycleViewpoint: () => comfort.cycleViewpoint(),
    toggleStanding: () => { state.standing = !state.standing; applyStandingPose(); },
    verifyEnergyDrift: (periods = 10) => verifySunEarthEnergyDrift(periods),
    dispose,
  };

  window.__omVR = api;
  window.__orbitsVR = api;
  return api;
}
