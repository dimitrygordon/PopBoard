// Meta Quest 3S WebXR scene for #32 Electromagnetic Spectrum Explorer (/study-em-spectrum).
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  VR_HUD_PALETTE,
  createVRSession,
  VRInput,
  createVRPanel,
  createVRComfort,
} from "../../shared/vr-kit/index.js";
import {
  BANDS,
  BAND_IDS,
  LAYERS_KM,
  MODES,
  OBJECTS,
  VISUAL_WAVE_HZ,
  VISUAL_WAVELENGTH_M,
  SEATED_CENTER_Y,
  STANDING_CENTER_Y,
  CENTER_Z,
  SELF_CHECK_LEVELS,
  ES_VIEWPOINTS,
  BAND_SHORT_LABELS,
  sampleEMWave,
  wavelengthToRailPos,
  createEMSpectrumVRState,
  setBandCenter,
  stepWavelengthDecade,
  getAtmosphereInfo,
  getEMSpectrumTelemetry,
  bandOf,
} from "./es-vr-core.js";

export function mountEMSpectrumVR({ search = "", xrsim = false } = {}) {
  const state = createEMSpectrumVRState({ search });

  const container = document.createElement("div");
  container.className = "vr-preview-overlay";
  container.style.cssText = xrsim
    ? "position:fixed;inset:0;z-index:9990;background:#060A14;"
    : "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;";
  document.body.appendChild(container);

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(xrsim ? window.innerWidth : 640, xrsim ? window.innerHeight : 480);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  container.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x060a14);

  const rig = new THREE.Group();
  scene.add(rig);

  const camera = new THREE.PerspectiveCamera(
    60,
    (xrsim ? window.innerWidth : 640) / (xrsim ? window.innerHeight : 480),
    0.05,
    80
  );
  camera.position.set(0.08, 1.38, 0.68);
  camera.lookAt(0.14, SEATED_CENTER_Y + 0.16, CENTER_Z);
  rig.add(camera);

  scene.add(new THREE.AmbientLight(0xdbe8ff, 0.8));
  const dirLight = new THREE.DirectionalLight(0xfff4dc, 1.0);
  dirLight.position.set(1.6, 2.5, 2.0);
  scene.add(dirLight);

  // Subtle starfield (1000 points, 1 draw call)
  const starPos = new Float32Array(1000 * 3);
  for (let i = 0; i < 1000; i++) {
    const u = ((i * 73 + 17) % 1000) / 1000;
    const v = ((i * 137 + 41) % 1000) / 1000;
    const th = u * Math.PI * 2;
    const ph = Math.acos(2 * v - 1);
    const r = 18;
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.cos(ph);
    starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  scene.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdce7ff, size: 0.08 })));

  // Tabletop diorama root
  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.set(0, SEATED_CENTER_Y, CENTER_Z);
  scene.add(dioramaRoot);

  // Log spectrum rail (1.0 m wide: Radio left -0.50 m -> Gamma right +0.50 m)
  const railLength = 1.0;
  const railBase = new THREE.Mesh(
    new THREE.BoxGeometry(railLength + 0.04, 0.025, 0.14),
    new THREE.MeshStandardMaterial({ color: 0x162033, roughness: 0.85 })
  );
  railBase.position.set(0, -0.06, 0.18);
  dioramaRoot.add(railBase);

  // Band markers along rail (colorblind-safe alternating shades + pointer bracket)
  const bandColors = [0x56b4e9, 0xe69f00, 0xf3ead6, 0xcc79a7, 0x0072b2, 0x7ce8e0];
  const segW = railLength / BANDS.length;
  for (let i = 0; i < BANDS.length; i++) {
    const seg = new THREE.Mesh(
      new THREE.BoxGeometry(segW - 0.008, 0.012, 0.08),
      new THREE.MeshBasicMaterial({ color: bandColors[i % bandColors.length] })
    );
    seg.position.set(-railLength * 0.5 + (i + 0.5) * segW, -0.042, 0.18);
    dioramaRoot.add(seg);
  }

  // Sliding wavelength pointer ring on rail
  const pointerMesh = new THREE.Mesh(
    new THREE.TorusGeometry(0.026, 0.006, 10, 20),
    new THREE.MeshBasicMaterial({ color: 0xf0e442 })
  );
  pointerMesh.position.set(0, -0.025, 0.18);
  dioramaRoot.add(pointerMesh);

  // Perpendicular in-phase E (cyan, +y) and B (gold, +z) transverse plane wave along +x
  const WAVE_SAMPLES = 96;
  const WAVE_SPAN = 0.88;
  const WAVE_AMP = 0.12;
  const waveCenterY = 0.16;

  const axisLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-WAVE_SPAN * 0.5, waveCenterY, 0),
      new THREE.Vector3(WAVE_SPAN * 0.5, waveCenterY, 0),
    ]),
    new THREE.LineBasicMaterial({ color: 0x94a3b8 })
  );
  dioramaRoot.add(axisLine);

  const ePositions = new Float32Array(WAVE_SAMPLES * 3);
  const bPositions = new Float32Array(WAVE_SAMPLES * 3);
  const eGeo = new THREE.BufferGeometry();
  eGeo.setAttribute("position", new THREE.BufferAttribute(ePositions, 3));
  const bGeo = new THREE.BufferGeometry();
  bGeo.setAttribute("position", new THREE.BufferAttribute(bPositions, 3));

  const eCurve = new THREE.Line(eGeo, new THREE.LineBasicMaterial({ color: 0x56b4e9 })); // Observatory Cyan
  const bCurve = new THREE.Line(bGeo, new THREE.LineBasicMaterial({ color: 0xe6b84c })); // Brass Gold
  dioramaRoot.add(eCurve, bCurve);

  // Instanced E and B field vector rods (24 pairs -> 2 draw calls)
  const ROD_COUNT = 24;
  const rodGeo = new THREE.CylinderGeometry(0.003, 0.003, 1, 6);
  const eRods = new THREE.InstancedMesh(rodGeo, new THREE.MeshBasicMaterial({ color: 0x56b4e9 }), ROD_COUNT);
  const bRods = new THREE.InstancedMesh(rodGeo, new THREE.MeshBasicMaterial({ color: 0xe6b84c }), ROD_COUNT);
  dioramaRoot.add(eRods, bRods);

  // Atmosphere penetration column on the left side of the diorama (-0.64 m)
  const atmGroup = new THREE.Group();
  atmGroup.position.set(-0.62, 0.18, -0.05);
  dioramaRoot.add(atmGroup);

  const atmHeight = 0.48;
  const atmSlab = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, atmHeight, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x1e3a5f, transparent: true, opacity: 0.35 })
  );
  atmGroup.add(atmSlab);

  const groundPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.20, 0.015, 0.12),
    new THREE.MeshStandardMaterial({ color: 0x3b4859, roughness: 0.9 })
  );
  groundPlate.position.y = -atmHeight * 0.5;
  atmGroup.add(groundPlate);

  // Incoming EM beam inside the atmosphere column, stopping at ATMOSPHERE[band].stopKm
  const atmBeamMat = new THREE.MeshBasicMaterial({ color: 0x7ce8e0 });
  const atmBeam = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 8), atmBeamMat);
  atmGroup.add(atmBeam);

  // Gamma air-shower burst indicator (visible in gamma band)
  const showerMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.045, 0.09, 8, 1, true),
    new THREE.MeshBasicMaterial({ color: 0xcc79a7, wireframe: true })
  );
  atmGroup.add(showerMesh);

  const dummy = new THREE.Object3D();

  function updateWaveAndAtmosphere() {
    const railPos = wavelengthToRailPos(state.lambda);
    pointerMesh.position.x = -railLength * 0.5 + railPos * railLength;

    const effHz = VISUAL_WAVE_HZ * state.animRate;
    for (let i = 0; i < WAVE_SAMPLES; i++) {
      const frac = i / (WAVE_SAMPLES - 1);
      const x = -WAVE_SPAN * 0.5 + frac * WAVE_SPAN;
      const s = sampleEMWave(x, state.time, { visualLambda: VISUAL_WAVELENGTH_M, freqHz: effHz });
      ePositions[i * 3] = x;
      ePositions[i * 3 + 1] = waveCenterY + s.ey * WAVE_AMP;
      ePositions[i * 3 + 2] = 0;
      bPositions[i * 3] = x;
      bPositions[i * 3 + 1] = waveCenterY;
      bPositions[i * 3 + 2] = s.bz * WAVE_AMP;
    }
    eGeo.attributes.position.needsUpdate = true;
    bGeo.attributes.position.needsUpdate = true;
    bCurve.visible = state.showBField;
    bRods.visible = state.showBField;

    for (let i = 0; i < ROD_COUNT; i++) {
      const frac = (i + 0.5) / ROD_COUNT;
      const x = -WAVE_SPAN * 0.5 + frac * WAVE_SPAN;
      const s = sampleEMWave(x, state.time, { visualLambda: VISUAL_WAVELENGTH_M, freqHz: effHz });

      const eLen = Math.max(0.002, Math.abs(s.ey) * WAVE_AMP);
      dummy.position.set(x, waveCenterY + (s.ey * WAVE_AMP) * 0.5, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, eLen, 1);
      dummy.updateMatrix();
      eRods.setMatrixAt(i, dummy.matrix);

      const bLen = Math.max(0.002, Math.abs(s.bz) * WAVE_AMP);
      dummy.position.set(x, waveCenterY, (s.bz * WAVE_AMP) * 0.5);
      dummy.rotation.set(Math.PI / 2, 0, 0);
      dummy.scale.set(1, bLen, 1);
      dummy.updateMatrix();
      bRods.setMatrixAt(i, dummy.matrix);
    }
    eRods.instanceMatrix.needsUpdate = true;
    bRods.instanceMatrix.needsUpdate = true;

    // Update atmosphere beam stop altitude
    const atm = getAtmosphereInfo(state.lambda);
    const stopFrac = Math.max(0, Math.min(1, atm.stopKm / LAYERS_KM.top));
    const topY = atmHeight * 0.5;
    const stopY = -atmHeight * 0.5 + stopFrac * atmHeight;
    const beamLen = Math.max(0.03, topY - stopY);
    atmBeam.scale.set(1, beamLen, 1);
    atmBeam.position.set(0, stopY + beamLen * 0.5, 0);
    atmBeamMat.color.setHex(atm.reaches === true ? 0x56b4e9 : atm.reaches === "partly" ? 0xe69f00 : 0xcc79a7);

    showerMesh.visible = atm.isGammaShower;
    showerMesh.position.set(0, stopY + 0.02, 0);
  }

  const comfort = createVRComfort({
    rig,
    viewpoints: ES_VIEWPOINTS,
    initialViewpointId: "side",
  });

  function buildConsoleButtons() {
    const curBand = bandOf(state.lambda).id;
    return [
      { id: "mode_next", label: "Mode: " + state.mode, active: true },
      { id: "toggle_b", label: state.showBField ? "B Field: ON" : "B Field: OFF", active: state.showBField },
      { id: "band_radio", label: BAND_SHORT_LABELS.radio, active: curBand === "radio" },
      { id: "band_infrared", label: BAND_SHORT_LABELS.infrared, active: curBand === "infrared" },
      { id: "band_visible", label: BAND_SHORT_LABELS.visible, active: curBand === "visible" },
      { id: "band_ultraviolet", label: BAND_SHORT_LABELS.ultraviolet, active: curBand === "ultraviolet" },
      { id: "band_xray", label: BAND_SHORT_LABELS.xray, active: curBand === "xray" },
      { id: "band_gamma", label: BAND_SHORT_LABELS.gamma, active: curBand === "gamma" },
      { id: "viewpoint", label: "Viewpoint" },
      { id: "self_check", label: state.selfCheck },
      { id: "exit_vr", label: "Exit VR", danger: true },
    ];
  }

  // 1024 x 960 console: 5 rows of 112px buttons -> generous bottom margin, zero clipping.
  const consolePanel = createVRPanel({
    THREE,
    title: "EM Spectrum Explorer",
    width: 1024,
    height: 960,
    worldWidth: 0.85,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 2,
    buttons: buildConsoleButtons(),
    palette: VR_HUD_PALETTE,
  });
  consolePanel.mesh.position.set(0.88, SEATED_CENTER_Y + 0.08, -0.84);
  consolePanel.mesh.rotation.set(-0.08, -0.34, 0);
  consolePanel.render();
  scene.add(consolePanel.mesh);


  function toPanelReadouts(lines) {
    return lines.map((line, idx) => {
      const sep = line.indexOf(":");
      if (sep > 0 && sep < 28) {
        return { id: "r" + idx, label: line.slice(0, sep).trim(), value: line.slice(sep + 1).trim() };
      }
      return { id: "r" + idx, label: line, value: "" };
    });
  }

  const telemetryPanel = createVRPanel({
    THREE,
    title: "EM Spectrum Explorer Telemetry",
    width: 1024,
    height: 720,
    worldWidth: 0.96,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 1,
    readouts: toPanelReadouts(getEMSpectrumTelemetry(state).readouts),
    palette: VR_HUD_PALETTE,
  });
  telemetryPanel.mesh.position.set(-0.78, 1.98, -1.05);
  telemetryPanel.mesh.rotation.set(0, 0.50, 0);
  telemetryPanel.render();
  scene.add(telemetryPanel.mesh);

  function refreshHUD() {
    const tel = getEMSpectrumTelemetry(state);
    telemetryPanel.setTitle(tel.title);
    telemetryPanel.setReadouts(toPanelReadouts(tel.readouts));
    telemetryPanel.render();
    consolePanel.setButtons(buildConsoleButtons());
    consolePanel.render();
    updateWaveAndAtmosphere();
    // Taller modes grow the telemetry panel upward; re-fit the preview so its top stays in frame.
    frameXrsimPreview();
  }

  function applyStandingPose() {
    const y = state.standing ? STANDING_CENTER_Y : SEATED_CENTER_Y;
    dioramaRoot.position.y = y;
    consolePanel.mesh.position.y = y + 0.04;
    telemetryPanel.mesh.position.set(-0.78, state.standing ? 2.28 : 1.98, -1.05);
    telemetryPanel.mesh.rotation.set(0, 0.50, 0);
    frameXrsimPreview();
  }

  function handleAction(id) {
    if (id === "mode_next") {
      const idx = MODES.indexOf(state.mode);
      state.mode = MODES[(idx + 1) % MODES.length];
    } else if (id.startsWith("mode_")) {
      const m = id.slice(5);
      if (MODES.includes(m)) state.mode = m;
    } else if (id === "toggle_b") {
      state.showBField = !state.showBField;
    } else if (id.startsWith("band_")) {
      const bId = id.slice(5);
      if (BAND_IDS.includes(bId)) setBandCenter(state, bId);
    } else if (id === "obj_next") {
      const idx = OBJECTS.findIndex((o) => o.id === state.objectId);
      state.objectId = OBJECTS[(idx + 1) % OBJECTS.length].id;
    } else if (id === "viewpoint") {
      comfort.cycleViewpoint();
    } else if (id === "self_check") {
      const idx = (SELF_CHECK_LEVELS.indexOf(state.selfCheck) + 1) % SELF_CHECK_LEVELS.length;
      state.selfCheck = SELF_CHECK_LEVELS[idx];
    } else if (id === "exit_vr") {
      exitVR();
      return;
    }
    refreshHUD();
  }

  let vrInput = null;
  const sessionController = createVRSession({
    renderer,
    onBuildRig: () => {
      vrInput = new VRInput(THREE, renderer, rig, {
        onThumbstick: (index, axes) => {
          if (index === 1) {
            comfort.processThumbstick(axes.x);
            if (Math.abs(axes.y) > 0.5) {
              stepWavelengthDecade(state, Math.sign(axes.y) * 0.05);
              refreshHUD();
            }
          } else if (index === 0 && Math.abs(axes.y) > 0.5) {
            state.animRate = Math.max(0.25, Math.min(1.0, state.animRate + Math.sign(-axes.y) * 0.1));
          }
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
          const hits = vrInput.hitTest(ray, [consolePanel.mesh]);
          if (hits.length && hits[0].uv) {
            const btn = consolePanel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
            if (btn) handleAction(btn.id);
          }
        },
      });
    },
    onSessionStart: () => {
      container.style.cssText = "position:fixed;inset:0;z-index:9990;background:#060A14;";
      hook.active = true;
    },
    onSessionEnd: () => {
      hook.active = false;
      if (!xrsim) {
        container.style.cssText = "position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;overflow:hidden;";
      }
    },
  });

  let exitPill = null;
  let exitStyle = null;
  function exitVR() {
    if (sessionController && sessionController.isActive && sessionController.isActive()) {
      sessionController.exitVR();
      return;
    }
    renderer.setAnimationLoop(null);
    if (exitPill) exitPill.remove();
    if (exitStyle) exitStyle.remove();
    container.remove();
  }

  const previewCamHome = camera.position.clone();
  const previewCorner = new THREE.Vector3();
  const previewBack = new THREE.Vector3();
  function previewPanelFits(mesh, margin = 0.96) {
    mesh.updateWorldMatrix(true, false);
    camera.updateWorldMatrix(true, false);
    const pos = mesh.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      previewCorner.fromBufferAttribute(pos, i);
      mesh.localToWorld(previewCorner);
      previewCorner.project(camera);
      if (Math.abs(previewCorner.x) > margin || Math.abs(previewCorner.y) > margin) return false;
    }
    return true;
  }
  function setPreviewDolly(dist) {
    camera.position.copy(previewCamHome);
    camera.getWorldDirection(previewBack);
    camera.position.addScaledVector(previewBack, -dist);
    camera.updateWorldMatrix(true, false);
  }
  function frameXrsimPreview() {
    if (!xrsim) return;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    setPreviewDolly(0);
    if (previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh)) return;
    let lo = 0;
    let hi = 0.5;
    while (hi < 8) {
      setPreviewDolly(hi);
      if (previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh)) break;
      hi *= 1.6;
    }
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      setPreviewDolly(mid);
      if (previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh)) hi = mid;
      else lo = mid;
    }
    setPreviewDolly(hi);
  }

  if (xrsim) {
    exitStyle = document.createElement("style");
    exitStyle.textContent =
      ".vr-kit-exit-preview{display:none!important;}" +
      ".es-vr-exit-pill,.es-vr-exit-pill:hover,.es-vr-exit-pill:focus{" +
      "background:#2A1B18!important;color:#F4EFE6!important;border:3px solid #D55E00!important;outline:none;}";
    container.appendChild(exitStyle);
    exitPill = document.createElement("button");
    exitPill.type = "button";
    exitPill.className = "es-vr-exit-pill";
    exitPill.textContent = "Exit VR Preview";
    exitPill.style.cssText =
      "position:fixed;top:12px;right:12px;z-index:9999;min-height:44px;padding:10px 18px;" +
      "border-radius:999px;background:#2A1B18;border:3px solid #D55E00;color:#F4EFE6;" +
      "font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;";
    exitPill.addEventListener("click", () => exitVR());
    container.appendChild(exitPill);
    frameXrsimPreview();
    window.addEventListener("resize", () => frameXrsimPreview());
  }

  updateWaveAndAtmosphere();
  let lastT = performance.now();

  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (vrInput) vrInput.update(dt);
    if (!state.paused) state.time += dt;
    updateWaveAndAtmosphere();
    renderer.render(scene, camera);
  });

  const hook = {
    module: "em-spectrum",
    ready: true,
    active: xrsim,
    xrsim,
    state,
    pressButton: (id) => handleAction(id),
    snapshot: () => ({
      state: { ...state },
      telemetry: getEMSpectrumTelemetry(state),
      budget: {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      },
    }),
    getBudget: () => ({
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
    sessionController,
  };

  window.__emSpectrumVR = hook;
  window.__emspecVR = hook;

  return hook;
}
