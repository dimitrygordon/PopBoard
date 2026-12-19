// Eclipses Meta Quest 3S WebXR layer.
// Uses vendored Three.js r170 and public/shared/vr-kit/.
// Replaces desktop camera fly-throughs with instant fade-blink snap viewpoints
// and a Sky Window panel on the telemetry board. Includes Jasper, IN April 8, 2024 totality preset.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  createVRButton,
  VRInput,
  createVRPanel,
  createVRComfort,
  isReducedMotion,
  hexToInt,
} from "../../shared/vr-kit/index.js";
import {
  ECLIPSE_DIORAMA,
  ECLIPSE_VIEWPOINTS,
  ECLIPSE_COLORS,
  ECLIPSE_DISCLAIMERS,
  JASPER_2024_TOTALITY_PRESET,
  degToRad,
  createEclipsesVRState,
} from "./ec-geom.js";

function initEclipsesVR() {
  const searchParams = new URLSearchParams(globalThis.location ? globalThis.location.search : "");
  const xrSim = searchParams.get("xrsim") === "1";
  const calmMode = searchParams.get("calm") === "1" || isReducedMotion();
  const presetParam = searchParams.get("preset") || "";

  const ctrl = createEclipsesVRState();
  if (calmMode) ctrl.state.paused = true;
  if (presetParam === "jasper-2024" || presetParam === "jasper-2024-totality") {
    ctrl.applyJasper2024();
  }

  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let diorama = null;
  let vrInput = null;
  let comfort = null;
  let consolePanel = null;
  let boardPanel = null;
  let skyCanvas = null;
  let skyCtx = null;
  let skyTexture = null;
  let skyMesh = null;
  let lastSkyRenderMs = 0;
  let earthMesh = null;
  let moonMesh = null;
  let sunMarker = null;
  let moonOrbitRing = null;
  let umbraCone = null;
  let penumbraCone = null;
  let fadeOverlay = null;
  let fadeAlpha = 0;
  let fadeStartMs = 0;
  let fadeDurationMs = 150;
  let active = false;
  let hudDirty = true;

  function triggerFade(ms) {
    fadeDurationMs = ms;
    fadeStartMs = performance.now();
    fadeAlpha = 0.85;
  }

  function applyDioramaPose() {
    if (!diorama) return;
    const c = ctrl.getDioramaCenter();
    diorama.position.set(c[0], c[1], c[2]);
    const vp = ECLIPSE_VIEWPOINTS.find((v) => v.id === ctrl.state.viewpointId);
    diorama.rotation.x = vp ? vp.dioramaTiltRad : 0;
    if (skyMesh) skyMesh.visible = ctrl.state.showSkyWindow;
    if (umbraCone) umbraCone.visible = ctrl.state.showCones;
    if (penumbraCone) penumbraCone.visible = ctrl.state.showCones;
  }

  function renderSkyWindow(nowMs, snap) {
    if (!skyCtx || !skyTexture || !ctrl.state.showSkyWindow) return;
    const minIntervalMs = 1000 / ECLIPSE_DIORAMA.skyWindowMaxHz;
    if (nowMs - lastSkyRenderMs < minIntervalMs) return;
    lastSkyRenderMs = nowMs;

    const w = ECLIPSE_DIORAMA.skyWindowSizePx;
    const h = ECLIPSE_DIORAMA.skyWindowSizePx;
    const isTotal = snap.status.kind === "solar" && snap.status.type === "total";
    const isAnnular = snap.status.kind === "solar" && snap.status.type === "annular";

    skyCtx.fillStyle = isTotal ? "#030712" : "#0B162C";
    skyCtx.fillRect(0, 0, w, h);

    const cx = w / 2;
    const cy = h / 2;
    const sunR = 84;

    // Corona glow during totality.
    if (isTotal) {
      const grad = skyCtx.createRadialGradient(cx, cy, sunR * 0.9, cx, cy, sunR * 2.3);
      grad.addColorStop(0, "rgba(255, 243, 214, 0.92)");
      grad.addColorStop(0.35, "rgba(86, 180, 233, 0.35)");
      grad.addColorStop(1, "rgba(3, 7, 18, 0)");
      skyCtx.fillStyle = grad;
      skyCtx.beginPath();
      skyCtx.arc(cx, cy, sunR * 2.3, 0, Math.PI * 2);
      skyCtx.fill();
    }

    // Sun disk.
    skyCtx.fillStyle = "#FFF3D6";
    skyCtx.beginPath();
    skyCtx.arc(cx, cy, sunR, 0, Math.PI * 2);
    skyCtx.fill();

    // Moon silhouette offset by solar deltaFromAxisDeg.
    const offsetPx = Math.min(220, (snap.solar.deltaFromAxisDeg / 5.0) * 180);
    const moonR = isAnnular ? sunR * 0.91 : sunR * 1.03;
    skyCtx.fillStyle = "#060A14";
    skyCtx.beginPath();
    skyCtx.arc(cx + offsetPx, cy, moonR, 0, Math.PI * 2);
    skyCtx.fill();

    // Header label.
    skyCtx.fillStyle = "#F8FAFC";
    skyCtx.font = "bold 28px system-ui, sans-serif";
    const title = snap.activePresetId === JASPER_2024_TOTALITY_PRESET.id
      ? "Sky Window: Jasper, IN (Apr 8, 2024)"
      : "Sky Window (from Earth)";
    skyCtx.fillText(title, 20, 42);
    skyCtx.font = "22px system-ui, sans-serif";
    skyCtx.fillStyle = "#CBD5E1";
    skyCtx.fillText(snap.status.label, 20, h - 22);

    skyTexture.needsUpdate = true;
  }

  function updateHUD() {
    if (!consolePanel || !boardPanel) return;
    const snap = ctrl.snapshot();
    const tiltStr = snap.params.inclinationDeg.toFixed(3) + " deg";

    consolePanel.setReadouts([
      { label: "Tilt", value: tiltStr + " (Day " + snap.simDays.toFixed(1) + ")" },
      { label: "Status", value: snap.status.label },
      { label: "Reason", value: snap.status.reason },
    ]);

    consolePanel.setButtons([
      { id: "jasper-2024", label: "Jasper IN 2024", active: snap.activePresetId === JASPER_2024_TOTALITY_PRESET.id },
      { id: "jump-solar-total", label: "Total Solar", active: snap.activePresetId === "solar-total" },
      { id: "jump-solar-annular", label: "Annular Solar", active: snap.activePresetId === "solar-annular" },
      { id: "jump-solar-hybrid", label: "Hybrid Solar", active: snap.activePresetId === "solar-hybrid" },
      { id: "jump-solar-partial", label: "Partial Solar", active: snap.activePresetId === "solar-partial" },
      { id: "jump-lunar-total", label: "Total Lunar", active: snap.activePresetId === "lunar-total" },
      { id: "jump-lunar-partial", label: "Partial Lunar", active: snap.activePresetId === "lunar-partial" },
      { id: "jump-lunar-penumbral", label: "Penumbral Lunar", active: snap.activePresetId === "lunar-penumbral" },
    ]);

    const umbraNote = snap.solar.umbraRadiusAtEarthKm > 0
      ? "Umbra ~" + Math.round(snap.solar.umbraRadiusAtEarthKm) + " km (center) / ~" + Math.round(snap.solar.umbraRadiusAtSurfaceKm) + " km (surface)"
      : "Antumbra (annular) ~" + Math.round(Math.abs(snap.solar.umbraRadiusAtEarthKm)) + " km";

    boardPanel.setReadouts([
      { label: "Eclipse Status", value: snap.status.label },
      { label: "Shadow Cone", value: umbraNote },
      { label: "Jasper 2024", value: JASPER_2024_TOTALITY_PRESET.note },
      { label: "Note", value: ECLIPSE_DISCLAIMERS.fixedNodes },
    ]);

    boardPanel.setButtons([
      { id: "tilt-real", label: "Real Tilt 5.145", active: Math.abs(snap.params.inclinationDeg - 5.145) < 0.05 },
      { id: "tilt-zero", label: "No Tilt 0 deg", active: snap.params.inclinationDeg < 0.05 },
      { id: "cycle-view", label: "View: " + snap.viewpointId },
      { id: "toggle-cones", label: snap.showCones ? "Cones: ON" : "Cones: OFF", active: snap.showCones },
      { id: "toggle-sky", label: snap.showSkyWindow ? "Sky Window: ON" : "Sky Window: OFF", active: snap.showSkyWindow },
      { id: "toggle-pause", label: snap.paused ? "Play" : "Pause" },
      { id: "toggle-seated", label: snap.seated ? "Height: Seated" : "Height: Standing" },
      { id: "reset", label: "Reset" },
    ]);

    consolePanel.render();
    boardPanel.render();
    hudDirty = false;
  }

  function handlePanelAction(id) {
    if (id === "jasper-2024") { ctrl.applyJasper2024(); }
    else if (id === "jump-solar-total") { ctrl.jumpToEclipse("solar", "total"); }
    else if (id === "jump-solar-annular") { ctrl.jumpToEclipse("solar", "annular"); }
    else if (id === "jump-solar-hybrid") { ctrl.jumpToEclipse("solar", "hybrid"); }
    else if (id === "jump-solar-partial") { ctrl.jumpToEclipse("solar", "partial"); }
    else if (id === "jump-lunar-total") { ctrl.jumpToEclipse("lunar", "total"); }
    else if (id === "jump-lunar-partial") { ctrl.jumpToEclipse("lunar", "partial"); }
    else if (id === "jump-lunar-penumbral") { ctrl.jumpToEclipse("lunar", "penumbral"); }
    else if (id === "tilt-real") { ctrl.setTiltDeg(5.145); }
    else if (id === "tilt-zero") { ctrl.setTiltDeg(0); }
    else if (id === "cycle-view") {
      ctrl.cycleViewpoint();
      triggerFade(ECLIPSE_DIORAMA.fadeBlinkMs);
      applyDioramaPose();
    }
    else if (id === "toggle-cones") { ctrl.toggleCones(); applyDioramaPose(); }
    else if (id === "toggle-sky") { ctrl.toggleSkyWindow(); applyDioramaPose(); }
    else if (id === "toggle-pause") { ctrl.state.paused = !ctrl.state.paused; }
    else if (id === "toggle-seated") { ctrl.toggleSeated(); applyDioramaPose(); }
    else if (id === "reset") { ctrl.reset(); }
    hudDirty = true;
  }

  function buildScene() {
    if (renderer) return;
    const canvas = document.createElement("canvas");
    canvas.id = "ec-vr-canvas";
    canvas.style.display = "none";
    document.body.appendChild(canvas);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = false;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(hexToInt(ECLIPSE_COLORS.spaceBg));

    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 50);
    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0b1220, 0.65));
    const key = new THREE.DirectionalLight(0xfff3d6, 1.4);
    key.position.set(2, 2, 1.5);
    scene.add(key);

    fadeOverlay = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false })
    );
    fadeOverlay.renderOrder = 999;
    camera.add(fadeOverlay);

    diorama = new THREE.Group();
    scene.add(diorama);

    // Earth fixed at diorama center.
    earthMesh = new THREE.Mesh(
      new THREE.SphereGeometry(ECLIPSE_DIORAMA.earthRadiusM, 32, 20),
      new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.85 })
    );
    diorama.add(earthMesh);

    // Ecliptic plane ring (Deep Sky Blue #2B6CB0).
    const eclipticRing = new THREE.Mesh(
      new THREE.RingGeometry(ECLIPSE_DIORAMA.moonOrbitRadiusM - 0.004, ECLIPSE_DIORAMA.moonOrbitRadiusM + 0.004, 64),
      new THREE.MeshBasicMaterial({ color: hexToInt(ECLIPSE_COLORS.eclipticRing), side: THREE.DoubleSide, transparent: true, opacity: 0.65 })
    );
    eclipticRing.rotation.x = Math.PI / 2;
    diorama.add(eclipticRing);

    // Tilted Moon orbit ring (Brass Gold #E6B84C).
    moonOrbitRing = new THREE.Mesh(
      new THREE.RingGeometry(ECLIPSE_DIORAMA.moonOrbitRadiusM - 0.004, ECLIPSE_DIORAMA.moonOrbitRadiusM + 0.004, 64),
      new THREE.MeshBasicMaterial({ color: hexToInt(ECLIPSE_COLORS.moonOrbitRing), side: THREE.DoubleSide })
    );
    moonOrbitRing.rotation.x = Math.PI / 2 + degToRad(ctrl.state.params.inclinationDeg);
    diorama.add(moonOrbitRing);

    // Ascending / descending node diamond beacons (#7CE8E0).
    const nodeMat = new THREE.MeshBasicMaterial({ color: hexToInt(ECLIPSE_COLORS.nodeBeacon) });
    for (const sign of [-1, 1]) {
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.015, 0), nodeMat);
      beacon.position.set(sign * ECLIPSE_DIORAMA.moonOrbitRadiusM, 0, 0);
      diorama.add(beacon);
    }

    // Moon sphere + toggleable umbra and penumbra cones.
    moonMesh = new THREE.Mesh(
      new THREE.SphereGeometry(ECLIPSE_DIORAMA.moonRadiusM, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.9 })
    );
    diorama.add(moonMesh);

    umbraCone = new THREE.Mesh(
      new THREE.ConeGeometry(ECLIPSE_DIORAMA.moonRadiusM, 0.32, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: hexToInt(ECLIPSE_COLORS.umbraCone),
        transparent: true,
        opacity: 0.42,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    diorama.add(umbraCone);

    penumbraCone = new THREE.Mesh(
      new THREE.ConeGeometry(ECLIPSE_DIORAMA.moonRadiusM * 2.2, 0.34, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: hexToInt(ECLIPSE_COLORS.penumbraCone),
        transparent: true,
        opacity: 0.14,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    diorama.add(penumbraCone);

    // Sun direction marker on outer bubble rim (0.85 m from Earth).
    sunMarker = new THREE.Mesh(
      new THREE.SphereGeometry(ECLIPSE_DIORAMA.sunMarkerRadiusM, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xfff3d6 })
    );
    diorama.add(sunMarker);

    // Sky Window panel (replaces Ground View fly-through).
    skyCanvas = document.createElement("canvas");
    skyCanvas.width = ECLIPSE_DIORAMA.skyWindowSizePx;
    skyCanvas.height = ECLIPSE_DIORAMA.skyWindowSizePx;
    skyCtx = skyCanvas.getContext("2d");
    skyTexture = new THREE.CanvasTexture(skyCanvas);
    skyMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.42, 0.42),
      new THREE.MeshBasicMaterial({ map: skyTexture })
    );
    skyMesh.position.set(-0.56, 1.38, -1.25);
    skyMesh.rotation.y = 0.25;
    scene.add(skyMesh);

    // World-space HUD panels (>= 56 px text, >= 112 px buttons).
    consolePanel = createVRPanel({
      title: "Eclipses VR Controls",
      width: 1024,
      height: 768,
      worldWidth: 0.64,
      fontPx: 56,
      titleFontPx: 72,
      buttonHeight: 112,
      columns: 2,
      THREE,
    });
    consolePanel.mesh.position.set(0.50, 0.92, -0.78);
    consolePanel.mesh.rotation.set(-0.35, -0.35, 0);
    scene.add(consolePanel.mesh);

    boardPanel = createVRPanel({
      title: "Eclipse Telemetry",
      width: 1024,
      height: 768,
      worldWidth: 0.78,
      fontPx: 56,
      titleFontPx: 68,
      buttonHeight: 112,
      columns: 2,
      THREE,
    });
    boardPanel.mesh.position.set(0.05, 1.45, -1.35);
    scene.add(boardPanel.mesh);

    comfort = createVRComfort({
      snapAngleDeg: ECLIPSE_DIORAMA.snapTurnDeg,
      viewpoints: ECLIPSE_VIEWPOINTS,
      initialViewpointId: ctrl.state.viewpointId,
      rig,
      onSnapTurn: () => triggerFade(ECLIPSE_DIORAMA.snapVignetteMs),
      onViewpointChange: () => triggerFade(ECLIPSE_DIORAMA.fadeBlinkMs),
    });

    applyDioramaPose();
    updateHUD();
  }

  function buildControllerRig() {
    if (!renderer || !scene || vrInput) return;
    vrInput = new VRInput(THREE, renderer, scene, {
      onSelectStart: (handIdx) => {
        const hit = raycastPanels(handIdx);
        if (hit) handlePanelAction(hit);
      },
      onSecondaryButton: () => {
        ctrl.toggleSeated();
        applyDioramaPose();
        hudDirty = true;
      },
    });
  }

  const raycaster = new THREE.Raycaster();
  function raycastPanels(handIdx) {
    if (!vrInput || !consolePanel || !boardPanel) return null;
    const ray = vrInput.getRay ? vrInput.getRay(handIdx) : null;
    if (!ray) return null;
    raycaster.set(ray.origin, ray.direction);
    const hits = raycaster.intersectObjects([consolePanel.mesh, boardPanel.mesh], false);
    if (!hits.length || !hits[0].uv) return null;
    const panel = hits[0].object === consolePanel.mesh ? consolePanel : boardPanel;
    const btn = panel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
    return btn ? btn.id : null;
  }

  function onFrame(timeMs) {
    if (!renderer || !scene || !camera) return;
    const dt = 1 / 72;
    if (vrInput) {
      vrInput.update(dt);
      if (comfort && vrInput.getAxes) {
        const rightAxes = vrInput.getAxes(1);
        if (rightAxes && Number.isFinite(rightAxes.x)) {
          comfort.processThumbstick(rightAxes.x, timeMs);
        }
      }
    }

    if (fadeOverlay && fadeAlpha > 0) {
      const t = Math.min(1, (timeMs - fadeStartMs) / Math.max(1, fadeDurationMs));
      fadeAlpha = 0.85 * (1 - t);
      fadeOverlay.material.opacity = fadeAlpha;
    }

    if (!ctrl.state.paused) {
      ctrl.scrubDays(ctrl.state.timeScale * dt);
    }

    const snap = ctrl.snapshot();
    const g = snap.geom;
    // Place Sun direction marker relative to fixed Earth at origin.
    const sunDir = new THREE.Vector3(-g.earthPos.x, 0, -g.earthPos.z).normalize();
    if (sunMarker) {
      sunMarker.position.copy(sunDir).multiplyScalar(ECLIPSE_DIORAMA.sunMarkerDistM);
    }
    // Place Moon relative to Earth on the tilted 0.28 m orbit ring.
    const moonRel = new THREE.Vector3(
      g.moonPos.x - g.earthPos.x,
      g.moonPos.y - g.earthPos.y,
      g.moonPos.z - g.earthPos.z
    ).normalize();
    if (moonMesh) {
      moonMesh.position.copy(moonRel).multiplyScalar(ECLIPSE_DIORAMA.moonOrbitRadiusM);
    }
    if (moonOrbitRing) {
      moonOrbitRing.rotation.x = Math.PI / 2 + degToRad(ctrl.state.params.inclinationDeg);
    }
    // Align shadow cones away from Sun behind Moon.
    const antiSun = sunDir.clone().negate();
    if (umbraCone && moonMesh) {
      umbraCone.position.copy(moonMesh.position).addScaledVector(antiSun, 0.16);
      umbraCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), antiSun);
    }
    if (penumbraCone && moonMesh) {
      penumbraCone.position.copy(moonMesh.position).addScaledVector(antiSun, 0.17);
      penumbraCone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), antiSun);
    }

    renderSkyWindow(timeMs, snap);
    if (hudDirty) updateHUD();
    renderer.render(scene, camera);
  }

  const host = document.querySelector(".bar-top") || document.body;
  const sessionCtrl = {
    isActive: () => active,
    async enterVR() {
      buildScene();
      const realSession = createVRSession({
        renderer,
        referenceSpaceType: "local-floor",
        foveation: 1,
        optionalFeatures: ["local-floor", "hand-tracking"],
        onBuildRig: buildControllerRig,
        onSessionStart: () => {
          active = true;
          renderer.domElement.style.display = "block";
          renderer.setAnimationLoop(onFrame);
        },
        onSessionEnd: () => {
          active = false;
          renderer.setAnimationLoop(null);
          renderer.domElement.style.display = "none";
        },
      });
      this._real = realSession;
      return realSession.enterVR();
    },
    async exitVR() {
      if (this._real) return this._real.exitVR();
    },
  };

  const vrBtn = createVRButton({
    sessionController: sessionCtrl,
    hideWhenUnsupported: !xrSim,
    labelEnter: "Enter VR",
    labelExit: "Exit VR",
    className: "vr-kit-btn",
  });
  if (xrSim) {
    vrBtn.button.hidden = false;
    vrBtn.button.disabled = false;
    vrBtn.button.textContent = "VR Preview (xrsim)";
    vrBtn.button.onclick = () => {
      buildScene();
      renderer.domElement.style.display = "block";
      onFrame(performance.now());
    };
  }
  host.appendChild(vrBtn.button);

  globalThis.__ecVR = {
    controller: ctrl,
    snapshot: () => ctrl.snapshot(),
    press: (id) => handlePanelAction(id),
    budget: () => ({
      drawCalls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      maxDrawCallsPerEye: ECLIPSE_DIORAMA.maxDrawCallsPerEye,
      shadowMapEnabled: renderer ? renderer.shadowMap.enabled : false,
    }),
    ready: vrBtn.ready,
  };
}

if (typeof document !== "undefined") {
  initEclipsesVR();
}
