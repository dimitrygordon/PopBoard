// Meta Quest 3S WebXR scene for #20 Kepler's Laws Sandbox (/study-kepler).
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  OKABE_ITO_HEX,
  createVRSession,
  VRInput,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";
import {
  makeCanvasPanel,
  paintConsole,
  paintTelemetry,
  hitTestButtons,
} from "./kepler-laws-vr-panels.js";

import {
  TABLE_RADIUS_M,
  SEATED_TABLE_Y,
  STANDING_TABLE_Y,
  SCALE_STEPS,
  SPEED_STEPS,
  STAR_MASS_STEPS,
  PLANET_SERIES,
  KEPLER_VIEWPOINTS,
  SELF_CHECK_LEVELS,
  muOf,
  orbitalElementsFromState,
  sampleEllipsePoints,
  circularVelocity,
  createKeplerVRState,
  createDefaultPlanets,
  startSweep,
  stopSweep,
  resetSweep,
  recordSelectedPlanetLaw3,
  stepKeplerVR,
  auToTable,
  tableToAu,
  getKeplerTelemetry,
} from "./kepler-laws-vr-core.js";

export function mountKeplerLawsVR({ search = "", xrsim = false } = {}) {
  const params = new URLSearchParams(search);
  const calm = isReducedMotion() || params.get("calm") === "1";
  const state = createKeplerVRState({ calm });

  const container = document.createElement("div");
  container.className = "vr-preview-overlay";
  container.style.cssText = xrsim
    ? "position:fixed;inset:0;z-index:9990;background:#070B14;"
    : "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;";
  document.body.appendChild(container);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(xrsim ? window.innerWidth : 640, xrsim ? window.innerHeight : 480);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  container.appendChild(renderer.domElement);

  if (xrsim) {
    const exitBtn = document.createElement("button");
    exitBtn.type = "button";
    exitBtn.id = "klVrExitBtn";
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
  scene.background = new THREE.Color(0x070b14);

  const rig = new THREE.Group();
  scene.add(rig);

  const camera = new THREE.PerspectiveCamera(
    xrsim ? 84 : 60,
    (xrsim ? window.innerWidth : 640) / (xrsim ? window.innerHeight : 480),
    0.05,
    80
  );
  camera.position.set(0, 1.48, 0.42);
  camera.lookAt(0, 1.33, -0.70);
  rig.add(camera);

  scene.add(new THREE.HemisphereLight(0xdbe8ff, 0x1e293b, 0.85));
  const dirLight = new THREE.DirectionalLight(0xfff3d6, 1.0);
  dirLight.position.set(1.5, 3.0, 2.0);
  scene.add(dirLight);

  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.set(0, SEATED_TABLE_Y - 0.38, -1.22);
  dioramaRoot.scale.setScalar(1.72);
  scene.add(dioramaRoot);

  const tableMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(TABLE_RADIUS_M, TABLE_RADIUS_M + 0.02, 0.02, 48),
    new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9, metalness: 0.05 })
  );
  tableMesh.position.y = -0.01;
  dioramaRoot.add(tableMesh);

  const rimMesh = new THREE.Mesh(
    new THREE.RingGeometry(TABLE_RADIUS_M - 0.008, TABLE_RADIUS_M, 64),
    new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide })
  );
  rimMesh.rotation.x = -Math.PI / 2;
  rimMesh.position.y = 0.002;
  dioramaRoot.add(rimMesh);

  // Fixed star at center
  const starMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.018, 20, 14),
    new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
  );
  starMesh.position.y = 0.02;
  dioramaRoot.add(starMesh);

  // Empty focus hollow ring (#E6B84C)
  const focus2Ring = new THREE.Mesh(
    new THREE.RingGeometry(0.008, 0.013, 24),
    new THREE.MeshBasicMaterial({ color: 0xe6b84c, side: THREE.DoubleSide })
  );
  focus2Ring.rotation.x = -Math.PI / 2;
  focus2Ring.position.y = 0.005;
  dioramaRoot.add(focus2Ring);

  // Periapsis (triangle) & Apoapsis (hollow ring)
  const periMarker = new THREE.Mesh(
    new THREE.CircleGeometry(0.011, 3),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9, side: THREE.DoubleSide })
  );
  periMarker.rotation.x = -Math.PI / 2;
  periMarker.position.y = 0.006;
  dioramaRoot.add(periMarker);

  const apoMarker = new THREE.Mesh(
    new THREE.RingGeometry(0.007, 0.011, 20),
    new THREE.MeshBasicMaterial({ color: 0x56b4e9, side: THREE.DoubleSide })
  );
  apoMarker.rotation.x = -Math.PI / 2;
  apoMarker.position.y = 0.006;
  dioramaRoot.add(apoMarker);

  // Instanced planet spheres (up to 16 planets in 1 draw call)
  const MAX_PLANETS = 16;
  const planetInst = new THREE.InstancedMesh(
    new THREE.SphereGeometry(1, 16, 12),
    new THREE.MeshStandardMaterial({ roughness: 0.4, metalness: 0.1 }),
    MAX_PLANETS
  );
  planetInst.count = 0;
  dioramaRoot.add(planetInst);

  // Orbit lines (merged LineSegments, 1 draw call)
  const MAX_ORBIT_SEGS = 1600;
  const orbitPos = new Float32Array(MAX_ORBIT_SEGS * 6);
  const orbitGeo = new THREE.BufferGeometry();
  orbitGeo.setAttribute("position", new THREE.BufferAttribute(orbitPos, 3));
  orbitGeo.setDrawRange(0, 0);
  const orbitLines = new THREE.LineSegments(
    orbitGeo,
    new THREE.LineBasicMaterial({ color: 0x56b4e9, transparent: true, opacity: 0.6 })
  );
  dioramaRoot.add(orbitLines);

  // Axes & radius vector (1 draw call)
  const auxPos = new Float32Array(6 * 6);
  const auxGeo = new THREE.BufferGeometry();
  auxGeo.setAttribute("position", new THREE.BufferAttribute(auxPos, 3));
  auxGeo.setDrawRange(0, 0);
  const auxLines = new THREE.LineSegments(
    auxGeo,
    new THREE.LineBasicMaterial({ color: 0xe6b84c })
  );
  dioramaRoot.add(auxLines);

  // Velocity vector for selected planet (1 draw call)
  const velPos = new Float32Array(6);
  const velGeo = new THREE.BufferGeometry();
  velGeo.setAttribute("position", new THREE.BufferAttribute(velPos, 3));
  const velLine = new THREE.LineSegments(
    velGeo,
    new THREE.LineBasicMaterial({ color: OKABE_ITO_HEX.skyBlue })
  );
  dioramaRoot.add(velLine);

  // Two Law 2 sweep wedges (translucent triangle fans, raised 1 mm)
  function createWedgeMesh(colorHex) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(600 * 9), 3));
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(geo, mat);
    dioramaRoot.add(mesh);
    return mesh;
  }
  const wedge1 = createWedgeMesh(0x56b4e9);
  const wedge2 = createWedgeMesh(0xe6b84c);

  const comfort = createVRComfort({
    rig,
    viewpoints: KEPLER_VIEWPOINTS,
    initialViewpointId: "oblique",
  });

  function buildConsoleButtons() {
    if (state.consolePage === 1) {
      return [
        { id: "star_mass", label: "Star " + state.starMassSolar.toFixed(1) + "M" },
        { id: "set_circ", label: "Set Circ v" },
        { id: "speed_up", label: "v +0.5" },
        { id: "speed_dn", label: "v -0.5" },
        { id: "select_next", label: "Next Planet" },
        { id: "remove_sel", label: "Remove" },
        { id: "page_main", label: "Back Main", active: true },
        { id: "page_tools", label: "Law Tools" },
      ];
    }
    if (state.consolePage === 2) {
      return [
        { id: "law1", label: "Law 1 Orbits", active: state.activeLaw === "law1" },
        { id: "law2", label: "Law 2 Areas", active: state.activeLaw === "law2" },
        { id: "law3", label: "Law 3 Periods", active: state.activeLaw === "law3" },
        { id: "toggle_axes", label: "Axes", active: state.showAxesLaw1 },
        { id: "sweep_start", label: "Start Sweep", active: state.sweep.phase === "primary" },
        { id: "sweep_stop", label: "Stop Sweep", active: state.sweep.phase === "comparison" },
        { id: "sweep_reset", label: "Reset Sweep" },
        { id: "record_law3", label: "Record Law 3" },
        { id: "page_main", label: "Back Main", active: true },
        { id: "page_props", label: "Properties" },
      ];
    }
    return [
      { id: "law1", label: "Law 1 Orbits", active: state.activeLaw === "law1" },
      { id: "law2", label: "Law 2 Areas", active: state.activeLaw === "law2" },
      { id: "law3", label: "Law 3 Periods", active: state.activeLaw === "law3" },
      { id: "play_pause", label: state.paused ? "Play" : "Pause", active: !state.paused },
      { id: "speed_step", label: "Sim " + state.simTimeScale + "yr/s" },
      { id: "scale_step", label: "Scale " + SCALE_STEPS[state.scaleIdx] + "x" },
      { id: "page_props", label: "Properties" },
      { id: "page_tools", label: "Law Tools" },
      { id: "reset_sys", label: "Reset", danger: true },
      { id: "self_check", label: state.selfCheck },
    ];
  }

  const consolePanel = makeCanvasPanel(THREE, 1280, 1040, 0.62);
  const telemetryPanel = makeCanvasPanel(THREE, 1800, 960, 0.74);
  scene.add(consolePanel.mesh, telemetryPanel.mesh);
  let consoleButtons = [];
  let hoverId = null;

  function facePanelToEye(mesh, eye) {
    const dx = eye.x - mesh.position.x;
    const dz = eye.z - mesh.position.z;
    mesh.rotation.set(0, Math.atan2(dx, dz), 0);
  }

  function placePanelsOnArc() {
    const eyeY = camera.position.y;
    const panelY = eyeY - 0.15;
    const radius = 1.20;
    const leftAz = (-34 * Math.PI) / 180;
    const rightAz = (34 * Math.PI) / 180;
    telemetryPanel.mesh.position.set(
      camera.position.x + radius * Math.sin(leftAz),
      panelY,
      camera.position.z - radius * Math.cos(leftAz)
    );
    consolePanel.mesh.position.set(
      camera.position.x + radius * Math.sin(rightAz),
      panelY,
      camera.position.z - radius * Math.cos(rightAz)
    );
    facePanelToEye(telemetryPanel.mesh, camera.position);
    facePanelToEye(consolePanel.mesh, camera.position);
  }
  placePanelsOnArc();

  function refreshHUD() {
    const tel = getKeplerTelemetry(state);
    paintTelemetry(telemetryPanel.ctx, tel.title, tel.readouts);
    telemetryPanel.tex.needsUpdate = true;
    const titles = ["Kepler's Laws Sandbox", "Properties", "Law Tools"];
    const layout = paintConsole(consolePanel.ctx, titles[state.consolePage] || "Kepler's Laws Sandbox", buildConsoleButtons(), hoverId);
    consoleButtons = layout.buttons;
    consolePanel.tex.needsUpdate = true;
  }
  refreshHUD();

  function applyStandingPose() {
    const y = state.standing ? STANDING_TABLE_Y : SEATED_TABLE_Y;
    dioramaRoot.position.y = y - 0.38;
    placePanelsOnArc();
  }

  function handleAction(id) {
    if (id === "law1" || id === "law2" || id === "law3") state.activeLaw = id;
    else if (id === "play_pause") state.paused = !state.paused;
    else if (id === "speed_step") {
      state.speedIdx = (state.speedIdx + 1) % SPEED_STEPS.length;
      state.simTimeScale = SPEED_STEPS[state.speedIdx];
    } else if (id === "scale_step") {
      state.scaleIdx = (state.scaleIdx + 1) % SCALE_STEPS.length;
    } else if (id === "page_props") state.consolePage = 1;
    else if (id === "page_tools") state.consolePage = 2;
    else if (id === "page_main") state.consolePage = 0;
    else if (id === "star_mass") {
      const idx = (STAR_MASS_STEPS.indexOf(state.starMassSolar) + 1) % STAR_MASS_STEPS.length;
      state.starMassSolar = STAR_MASS_STEPS[idx];
    } else if (id === "set_circ") {
      const p = state.planets.find((x) => x.id === state.selectedId && !x.crashed);
      if (p) {
        const r = Math.hypot(p.x, p.y);
        if (r > 0.05) {
          const vc = circularVelocity(muOf(state.starMassSolar), r);
          p.vx = (-p.y / r) * vc;
          p.vy = (p.x / r) * vc;
        }
      }
    } else if (id === "speed_up" || id === "speed_dn") {
      const p = state.planets.find((x) => x.id === state.selectedId && !x.crashed);
      if (p) {
        const v = Math.hypot(p.vx, p.vy);
        const nv = Math.max(0.1, v + (id === "speed_up" ? 0.5 : -0.5));
        const sc = v > 1e-6 ? nv / v : 1;
        p.vx *= sc;
        p.vy *= sc;
      }
    } else if (id === "select_next") {
      if (state.planets.length) {
        const idx = state.planets.findIndex((x) => x.id === state.selectedId);
        state.selectedId = state.planets[(idx + 1) % state.planets.length].id;
      }
    } else if (id === "remove_sel") {
      state.planets = state.planets.filter((x) => x.id !== state.selectedId);
      state.selectedId = state.planets[0] ? state.planets[0].id : null;
    } else if (id === "toggle_axes") state.showAxesLaw1 = !state.showAxesLaw1;
    else if (id === "sweep_start") startSweep(state);
    else if (id === "sweep_stop") stopSweep(state);
    else if (id === "sweep_reset") resetSweep(state);
    else if (id === "record_law3") recordSelectedPlanetLaw3(state);
    else if (id === "reset_sys") {
      state.starMassSolar = 1.0;
      state.planets = createDefaultPlanets(1.0);
      state.selectedId = 2;
      state.law3Rows = [];
      resetSweep(state);
    } else if (id === "self_check") {
      const idx = (SELF_CHECK_LEVELS.indexOf(state.selfCheck) + 1) % SELF_CHECK_LEVELS.length;
      state.selfCheck = SELF_CHECK_LEVELS[idx];
    }
    refreshHUD();
  }

  function updateWedge(mesh, pts, yOffset) {
    const attr = mesh.geometry.attributes.position;
    let tri = 0;
    for (let i = 1; i < pts.length && tri < 590; i++) {
      const p0 = auToTable(pts[i - 1].x, pts[i - 1].y, state);
      const p1 = auToTable(pts[i].x, pts[i].y, state);
      const o = tri * 9;
      attr.array[o] = 0; attr.array[o + 1] = yOffset; attr.array[o + 2] = 0;
      attr.array[o + 3] = p0.x; attr.array[o + 4] = yOffset; attr.array[o + 5] = p0.z;
      attr.array[o + 6] = p1.x; attr.array[o + 7] = yOffset; attr.array[o + 8] = p1.z;
      tri++;
    }
    attr.needsUpdate = true;
    mesh.geometry.setDrawRange(0, tri * 3);
  }

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  function syncVisuals() {
    const mu = muOf(state.starMassSolar);
    let pCount = 0;
    let oSegs = 0;

    for (let i = 0; i < state.planets.length && pCount < MAX_PLANETS; i++) {
      const p = state.planets[i];
      if (p.crashed) continue;
      const series = PLANET_SERIES[i % PLANET_SERIES.length];
      const pos = auToTable(p.x, p.y, state);
      const rVis = 0.007 + Math.min(0.005, Math.log2(1 + p.massEarth) * 0.0014);
      dummy.position.set(pos.x, 0.02, pos.z);
      dummy.scale.setScalar(rVis);
      dummy.updateMatrix();
      planetInst.setMatrixAt(pCount, dummy.matrix);
      tmpColor.setHex(series.hex);
      planetInst.setColorAt(pCount, tmpColor);
      pCount++;

      if (state.extras.orbitPaths) {
        const el = orbitalElementsFromState(p.x, p.y, p.vx, p.vy, mu);
        const pts = sampleEllipsePoints(el, 84);
        for (let k = 1; k < pts.length && oSegs < MAX_ORBIT_SEGS; k++) {
          const a = auToTable(pts[k - 1].x, pts[k - 1].y, state);
          const b = auToTable(pts[k].x, pts[k].y, state);
          if (Math.hypot(a.x, a.z) > TABLE_RADIUS_M && Math.hypot(b.x, b.z) > TABLE_RADIUS_M) continue;
          const o = oSegs * 6;
          orbitPos[o] = a.x; orbitPos[o + 1] = 0.014; orbitPos[o + 2] = a.z;
          orbitPos[o + 3] = b.x; orbitPos[o + 4] = 0.014; orbitPos[o + 5] = b.z;
          oSegs++;
        }
      }
    }
    planetInst.count = pCount;
    planetInst.instanceMatrix.needsUpdate = true;
    if (planetInst.instanceColor) planetInst.instanceColor.needsUpdate = true;
    orbitGeo.attributes.position.needsUpdate = true;
    orbitGeo.setDrawRange(0, oSegs * 2);

    // Selected planet overlays (foci, apsides, axes, velocity vector)
    const sel = state.planets.find((x) => x.id === state.selectedId && !x.crashed);
    let aSegs = 0;
    if (sel) {
      const el = orbitalElementsFromState(sel.x, sel.y, sel.vx, sel.vy, mu);
      const sp = auToTable(sel.x, sel.y, state);
      if (state.extras.velocityVectors) {
        velPos[0] = sp.x; velPos[1] = 0.025; velPos[2] = sp.z;
        velPos[3] = sp.x + sel.vx * 0.012; velPos[4] = 0.025; velPos[5] = sp.z + sel.vy * 0.012;
        velGeo.attributes.position.needsUpdate = true;
        velLine.visible = true;
      } else {
        velLine.visible = false;
      }

      if (!el.isEscape && state.extras.fociApsides) {
        const f2 = auToTable(el.focus2.x, el.focus2.y, state);
        focus2Ring.position.set(f2.x, 0.005, f2.z);
        focus2Ring.visible = true;

        const peri = auToTable(el.periapsisDir.x * el.periapsisDistance, el.periapsisDir.y * el.periapsisDistance, state);
        periMarker.position.set(peri.x, 0.006, peri.z);
        periMarker.visible = true;

        const apo = auToTable(-el.periapsisDir.x * el.apoapsisDistance, -el.periapsisDir.y * el.apoapsisDistance, state);
        apoMarker.position.set(apo.x, 0.006, apo.z);
        apoMarker.visible = true;

        if (state.showAxesLaw1) {
          // Major axis
          auxPos[0] = peri.x; auxPos[1] = 0.007; auxPos[2] = peri.z;
          auxPos[3] = apo.x; auxPos[4] = 0.007; auxPos[5] = apo.z;
          aSegs = 1;
        }
      } else {
        focus2Ring.visible = false;
        periMarker.visible = false;
        apoMarker.visible = false;
      }

      if (state.activeLaw === "law2") {
        const o = aSegs * 6;
        auxPos[o] = 0; auxPos[o + 1] = 0.015; auxPos[o + 2] = 0;
        auxPos[o + 3] = sp.x; auxPos[o + 4] = 0.015; auxPos[o + 5] = sp.z;
        aSegs++;
      }
    } else {
      velLine.visible = false;
      focus2Ring.visible = false;
      periMarker.visible = false;
      apoMarker.visible = false;
    }
    auxGeo.attributes.position.needsUpdate = true;
    auxGeo.setDrawRange(0, aSegs * 2);

    updateWedge(wedge1, state.sweep.points1, 0.003);
    updateWedge(wedge2, state.sweep.points2, 0.004);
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
            const btn = hitTestButtons(consoleButtons, first.uv.x * consolePanel.canvas.width, (1 - first.uv.y) * consolePanel.canvas.height);
            if (btn) handleAction(btn.id);
          } else if (first.object === tableMesh && state.planets.length < MAX_PLANETS) {
            const lp = dioramaRoot.worldToLocal(first.point.clone());
            const au = tableToAu(lp.x, lp.z, state);
            const r = Math.hypot(au.x, au.y);
            if (r > 0.15) {
              const vc = circularVelocity(muOf(state.starMassSolar), r);
              const np = {
                id: state.nextPlanetId++,
                x: au.x,
                y: au.y,
                vx: (-au.y / r) * vc,
                vy: (au.x / r) * vc,
                massEarth: 1,
                crashed: false,
                trail: [{ x: au.x, y: au.y }],
              };
              state.planets.push(np);
              state.selectedId = np.id;
              refreshHUD();
            }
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

  let lastTime = performance.now();
  let lastHudMs = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    if (vrInput) vrInput.update(now);
    stepKeplerVR(state, dt);
    syncVisuals();
    if (now - lastHudMs > 120) {
      lastHudMs = now;
      const tel = getKeplerTelemetry(state);
      paintTelemetry(telemetryPanel.ctx, tel.title, tel.readouts);
      telemetryPanel.tex.needsUpdate = true;
    }
    renderer.render(scene, camera);
  });

  if (xrsim) {
    for (let i = 0; i < 20; i++) stepKeplerVR(state, 0.03);
    syncVisuals();
    refreshHUD();
    renderer.render(scene, camera);
  }

  const hook = {
    module: "kepler-laws",
    ready: true,
    active: true,
    xrsim,
    state,
    sessionController,
    pressButton: (id) => handleAction(id),
    getBudget: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      planets: state.planets.length,
    }),
    getPanelCanvases: () => ({
      console: consolePanel.canvas.toDataURL("image/png"),
      telemetry: telemetryPanel.canvas.toDataURL("image/png"),
    }),
    snapshot: () => ({
      planets: state.planets.length,
      activeLaw: state.activeLaw,
      selectedId: state.selectedId,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
  };
  window.__klVR = hook;
  window.__keplerLawsVR = hook;
  return hook;
}
