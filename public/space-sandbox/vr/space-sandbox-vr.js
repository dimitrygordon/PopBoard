// Meta Quest 3S WebXR scene for #19 Space Sandbox (/study-sandbox).
// Uses InstancedMesh for <= 160 bodies so draw calls stay well under 80.
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  OKABE_ITO_HEX,
  VR_HUD_PALETTE,
  createVRSession,
  VRInput,
  createVRPanel,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";

import {
  MAX_BODIES,
  TABLE_RADIUS_M,
  SEATED_TABLE_Y,
  STANDING_TABLE_Y,
  SCALE_STEPS,
  SPEED_STEPS,
  ORBIT_ASSIST_MODES,
  PLACE_MODES,
  SELF_CHECK_LEVELS,
  SPACE_SANDBOX_VIEWPOINTS,
  MASS_MIN,
  MASS_MAX,
  RADIUS_MIN,
  RADIUS_MAX,
  HAS_CRAZY_ROTATION,
  AUTO_CENTER_MOVES_CAMERA,
  classify,
  pickFollowTarget,
  createSpaceSandboxState,
  spawnBody,
  spawnComet,
  spawnAsteroidCluster,
  stepSpaceSandbox,
  worldToTable,
  tableToWorld,
  getSpaceSandboxTelemetry,
  sliderToValue,
  valueToSlider,
} from "./space-sandbox-vr-core.js";

export function mountSpaceSandboxVR({ search = "", xrsim = false } = {}) {
  const params = new URLSearchParams(search);
  const calm = isReducedMotion() || params.get("calm") === "1";
  const state = createSpaceSandboxState({ calm });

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

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070b14);

  const rig = new THREE.Group();
  scene.add(rig);

  const camera = new THREE.PerspectiveCamera(
    60,
    (xrsim ? window.innerWidth : 640) / (xrsim ? window.innerHeight : 480),
    0.05,
    80
  );
  camera.position.set(0, 1.48, 0.35);
  camera.lookAt(0, SEATED_TABLE_Y + 0.14, -1.0);
  rig.add(camera);

  scene.add(new THREE.HemisphereLight(0xdbe8ff, 0x1e293b, 0.85));
  const dirLight = new THREE.DirectionalLight(0xfff3d6, 1.0);
  dirLight.position.set(1.5, 3.0, 2.0);
  scene.add(dirLight);

  // Starfield (1 draw call)
  const starPos = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) {
    const th = (i * 2.39996) % (Math.PI * 2);
    const ph = Math.acos(1 - 2 * ((i + 0.5) / 300));
    const r = 18;
    starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    starPos[i * 3 + 1] = r * Math.cos(ph);
    starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
  const starPoints = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xf3ead6, size: 0.08 }));
  scene.add(starPoints);

  // Stationary tabletop diorama
  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.set(0, SEATED_TABLE_Y, -1.0);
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

  // InstancedMesh for up to 160 bodies (1 draw call for all spheres)
  const bodyGeo = new THREE.SphereGeometry(1, 16, 12);
  const bodyMat = new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.1 });
  const bodyInstanced = new THREE.InstancedMesh(bodyGeo, bodyMat, MAX_BODIES);
  bodyInstanced.count = 0;
  bodyInstanced.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  dioramaRoot.add(bodyInstanced);

  // Stationary highlight ring for Auto-Center follow target (never moves diorama)
  const centerRing = new THREE.Mesh(
    new THREE.RingGeometry(0.022, 0.028, 32),
    new THREE.MeshBasicMaterial({ color: 0x7ce8e0, side: THREE.DoubleSide })
  );
  centerRing.rotation.x = -Math.PI / 2;
  centerRing.position.y = 0.004;
  centerRing.visible = false;
  dioramaRoot.add(centerRing);

  // Black hole rim ring (for selected or any black hole)
  const bhRing = new THREE.Mesh(
    new THREE.RingGeometry(0.018, 0.025, 32),
    new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.orange, side: THREE.DoubleSide })
  );
  bhRing.rotation.x = -Math.PI / 2;
  bhRing.position.y = 0.005;
  bhRing.visible = false;
  dioramaRoot.add(bhRing);

  // Single merged LineSegments for all trails + velocity + acceleration vectors (3 draw calls total)
  const MAX_TRAIL_SEGS = 2400;
  const trailPosArr = new Float32Array(MAX_TRAIL_SEGS * 6);
  const trailGeo = new THREE.BufferGeometry();
  trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPosArr, 3));
  trailGeo.setDrawRange(0, 0);
  const trailLines = new THREE.LineSegments(
    trailGeo,
    new THREE.LineBasicMaterial({ color: OKABE_ITO_HEX.skyBlue, transparent: true, opacity: 0.7 })
  );
  dioramaRoot.add(trailLines);

  const velPosArr = new Float32Array(MAX_BODIES * 6);
  const velGeo = new THREE.BufferGeometry();
  velGeo.setAttribute("position", new THREE.BufferAttribute(velPosArr, 3));
  velGeo.setDrawRange(0, 0);
  const velLines = new THREE.LineSegments(velGeo, new THREE.LineBasicMaterial({ color: 0x56b4e9 }));
  dioramaRoot.add(velLines);

  const accPosArr = new Float32Array(MAX_BODIES * 6);
  const accGeo = new THREE.BufferGeometry();
  accGeo.setAttribute("position", new THREE.BufferAttribute(accPosArr, 3));
  accGeo.setDrawRange(0, 0);
  const accLines = new THREE.LineSegments(accGeo, new THREE.LineBasicMaterial({ color: 0xe69f00 }));
  dioramaRoot.add(accLines);

  const comfort = createVRComfort({
    rig,
    viewpoints: SPACE_SANDBOX_VIEWPOINTS,
    initialViewpointId: "oblique",
  });

  function buildConsoleButtons() {
    if (state.consolePage === 1) {
      return [
        { id: "mass_down", label: "Mass -" },
        { id: "mass_up", label: "Mass +" },
        { id: "rad_down", label: "Radius -" },
        { id: "rad_up", label: "Radius +" },
        { id: "make_bh", label: "Dense BH" },
        { id: "reset_props", label: "Reset All" },
        { id: "page_main", label: "Back Main", active: true },
        { id: "page_extras", label: "Extras" },
      ];
    }
    if (state.consolePage === 2) {
      return [
        { id: "tog_trails", label: "Trails", active: state.extras.planetTrails },
        { id: "tog_vel", label: "Vel Vec", active: state.extras.velocityVectors },
        { id: "tog_acc", label: "Acc Vec", active: state.extras.accelerationVectors },
        { id: "tog_stats", label: "Dev Stats", active: state.extras.devStats },
        { id: "tog_autoring", label: "Center Ring", active: state.extras.autoCenterHighlight },
        { id: "cycle_assist", label: "Assist: " + state.extras.orbitAssist },
        { id: "bring_center", label: "Recenter" },
        { id: "page_main", label: "Back Main", active: true },
      ];
    }
    return [
      { id: "play_pause", label: state.paused ? "Play" : "Pause", active: !state.paused },
      { id: "clear", label: "Clear" },
      { id: "place_mode", label: "Mode: " + state.placeMode },
      { id: "spawn_now", label: "Spawn " + state.placeMode },
      { id: "scale_step", label: "Scale " + SCALE_STEPS[state.scaleIdx] + "x" },
      { id: "speed_step", label: "Speed " + SPEED_STEPS[state.speedIdx] + "x" },
      { id: "page_props", label: "Properties" },
      { id: "page_extras", label: "Extras" },
      { id: "viewpoint", label: "Viewpoint" },
      { id: "self_check", label: state.selfCheck },
      { id: "exit_vr", label: "Exit VR", danger: true },
    ];
  }

  // Console height = 1096 for up to 6 rows of 112px buttons (including Exit VR) -> zero clipping.
  const consolePanel = createVRPanel({
    THREE,
    title: "Space Sandbox",
    width: 1024,
    height: 1096,
    worldWidth: 0.85,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 2,
    buttons: buildConsoleButtons(),
    palette: VR_HUD_PALETTE,
  });
  consolePanel.mesh.position.set(0.84, SEATED_TABLE_Y + 0.14, -1.04);
  consolePanel.mesh.rotation.set(-0.16, -0.36, 0);
  function paintVermillionExit() {
    const lay = consolePanel.getLayout && consolePanel.getLayout();
    const exitBtn = lay && lay.buttons && lay.buttons.find((b) => b.id === "exit_vr");
    const ctx = consolePanel.canvas && consolePanel.canvas.getContext("2d");
    if (!exitBtn || !ctx) return;
    const r = 22;
    const { x, y, width: w, height: h } = exitBtn;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    ctx.fillStyle = "#2A1B18";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#D55E00";
    ctx.stroke();
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(exitBtn.label, x + w / 2, y + h / 2);
    ctx.restore();
    if (consolePanel.texture) consolePanel.texture.needsUpdate = true;
  }
  consolePanel.render();
  paintVermillionExit();
  scene.add(consolePanel.mesh);

  const telemetryPanel = createVRPanel({
    THREE,
    title: "Space Sandbox Telemetry",
    width: 1536,
    height: 680,
    worldWidth: 1.44,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 1,
    readouts: getSpaceSandboxTelemetry(state).readouts,
    palette: VR_HUD_PALETTE,
  });
  telemetryPanel.mesh.position.set(-0.22, 1.74, -1.78);
  telemetryPanel.render();
  scene.add(telemetryPanel.mesh);

  function refreshHUD() {
    const tel = getSpaceSandboxTelemetry(state);
    telemetryPanel.setTitle(tel.title);
    telemetryPanel.setReadouts(tel.readouts);
    telemetryPanel.render();
    const titles = ["Space Sandbox", "Properties", "Extras"];
    consolePanel.setTitle(titles[state.consolePage] || "Space Sandbox");
    consolePanel.setButtons(buildConsoleButtons());
    consolePanel.render();
    paintVermillionExit();
  }

  const previewCorner = new THREE.Vector3();
  const previewCamHome = camera.position.clone();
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

  function previewPanelsFit() {
    return previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh);
  }

  function setPreviewDolly(dist) {
    camera.position.copy(previewCamHome);
    camera.getWorldDirection(previewBack);
    camera.position.addScaledVector(previewBack, -dist);
    camera.updateWorldMatrix(true, false);
  }

  // ?xrsim=1 uses the window aspect. A tall or narrow preview clips the right console.
  // Pull the preview camera back until both panels are inside the frame. Headset pose stays put.
  function layoutXrsimPanels() {
    if (!xrsim) return;
    const w = window.innerWidth;
    const h = Math.max(1, window.innerHeight);
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();

    const y = state.standing ? STANDING_TABLE_Y : SEATED_TABLE_Y;
    consolePanel.mesh.scale.setScalar(1);
    consolePanel.mesh.position.set(0.84, y + 0.08, -1.04);
    consolePanel.mesh.rotation.set(-0.16, -0.36, 0);
    telemetryPanel.mesh.scale.setScalar(1);

    setPreviewDolly(0);
    if (consolePanel.mesh.material) {
      consolePanel.mesh.material.depthTest = true;
      consolePanel.mesh.renderOrder = 0;
    }
    if (previewPanelsFit()) return;

    // Narrow portrait: stacking keeps the panel larger than pulling the camera far back.
    if (camera.aspect < 0.75) {
      consolePanel.mesh.position.set(0, y - 0.45, -1.04);
      consolePanel.mesh.rotation.set(-0.16, 0, 0);
      if (consolePanel.mesh.material) {
        consolePanel.mesh.material.depthTest = false;
        consolePanel.mesh.renderOrder = 2;
      }
      if (previewPanelFits(consolePanel.mesh) && previewPanelFits(telemetryPanel.mesh, 0.98)) return;
      if (previewPanelFits(consolePanel.mesh)) {
        let lo = 0.35;
        let hi = 1;
        for (let i = 0; i < 12; i++) {
          const mid = (lo + hi) / 2;
          telemetryPanel.mesh.scale.setScalar(mid);
          if (previewPanelFits(telemetryPanel.mesh)) lo = mid;
          else hi = mid;
        }
        telemetryPanel.mesh.scale.setScalar(lo);
        if (previewPanelFits(consolePanel.mesh)) return;
      }
      consolePanel.mesh.position.set(0.84, y + 0.08, -1.04);
      consolePanel.mesh.rotation.set(-0.16, -0.36, 0);
      consolePanel.mesh.scale.setScalar(1);
      telemetryPanel.mesh.scale.setScalar(1);
      if (consolePanel.mesh.material) {
        consolePanel.mesh.material.depthTest = true;
        consolePanel.mesh.renderOrder = 0;
      }
    }
    let lo = 0;
    let hi = 0.5;
    while (hi < 8) {
      setPreviewDolly(hi);
      if (previewPanelsFit()) break;
      hi *= 1.6;
    }
    for (let i = 0; i < 14; i++) {
      const mid = (lo + hi) / 2;
      setPreviewDolly(mid);
      if (previewPanelsFit()) hi = mid;
      else lo = mid;
    }
    setPreviewDolly(hi);
  }

  function applyStandingPose() {
    const y = state.standing ? STANDING_TABLE_Y : SEATED_TABLE_Y;
    dioramaRoot.position.y = y;
    consolePanel.mesh.position.y = y + 0.08;
    telemetryPanel.mesh.position.y = state.standing ? 2.04 : 1.74;
    if (xrsim) layoutXrsimPanels();
  }

  function adjustSelectedOrTemplate(field, deltaPct) {
    const target = state.particles.find((p) => p.id === state.selectedId) || state.template;
    const min = field === "mass" ? MASS_MIN : RADIUS_MIN;
    const max = field === "mass" ? MASS_MAX : RADIUS_MAX;
    const pct = valueToSlider(target[field], min, max);
    target[field] = sliderToValue(pct + deltaPct, min, max);
  }

  function handleAction(id) {
    if (id === "play_pause") state.paused = !state.paused;
    else if (id === "clear") {
      state.particles = [];
      state.selectedId = null;
      state.centerOffset = { x: 0, y: 0 };
    } else if (id === "place_mode") {
      const idx = (PLACE_MODES.indexOf(state.placeMode) + 1) % PLACE_MODES.length;
      state.placeMode = PLACE_MODES[idx];
    } else if (id === "spawn_now") {
      if (state.placeMode === "cluster") spawnAsteroidCluster(state, 35, 0);
      else if (state.placeMode === "comet") spawnComet(state, 55, -25, -1.6, 2.2);
      else spawnBody(state, 52, 18, -1.2, 2.6);
    } else if (id === "scale_step") {
      state.scaleIdx = (state.scaleIdx + 1) % SCALE_STEPS.length;
    } else if (id === "speed_step") {
      state.speedIdx = (state.speedIdx + 1) % SPEED_STEPS.length;
      state.speedMultiplier = SPEED_STEPS[state.speedIdx];
    } else if (id === "page_props") state.consolePage = 1;
    else if (id === "page_extras") state.consolePage = 2;
    else if (id === "page_main") state.consolePage = 0;
    else if (id === "mass_down") adjustSelectedOrTemplate("mass", -10);
    else if (id === "mass_up") adjustSelectedOrTemplate("mass", 10);
    else if (id === "rad_down") adjustSelectedOrTemplate("radius", -10);
    else if (id === "rad_up") adjustSelectedOrTemplate("radius", 10);
    else if (id === "make_bh") {
      const target = state.particles.find((p) => p.id === state.selectedId);
      if (target) {
        target.mass = Math.max(target.mass, 80);
        target.radius = Math.min(target.radius, 1.5);
        target.wasBlackHole = true;
      }
    } else if (id === "reset_props") {
      state.template.mass = 1;
      state.template.radius = 1;
    } else if (id === "tog_trails") state.extras.planetTrails = !state.extras.planetTrails;
    else if (id === "tog_vel") state.extras.velocityVectors = !state.extras.velocityVectors;
    else if (id === "tog_acc") state.extras.accelerationVectors = !state.extras.accelerationVectors;
    else if (id === "tog_stats") state.extras.devStats = !state.extras.devStats;
    else if (id === "tog_autoring") state.extras.autoCenterHighlight = !state.extras.autoCenterHighlight;
    else if (id === "cycle_assist") {
      const idx = (ORBIT_ASSIST_MODES.indexOf(state.extras.orbitAssist) + 1) % ORBIT_ASSIST_MODES.length;
      state.extras.orbitAssist = ORBIT_ASSIST_MODES[idx];
    } else if (id === "bring_center") {
      const tgt = pickFollowTarget(state.particles, state.extras.orbitAssist, state.centerOffset.x, state.centerOffset.y);
      if (tgt) state.centerOffset = { x: tgt.x, y: tgt.y };
    } else if (id === "viewpoint") comfort.cycleViewpoint();
    else if (id === "self_check") {
      const idx = (SELF_CHECK_LEVELS.indexOf(state.selfCheck) + 1) % SELF_CHECK_LEVELS.length;
      state.selfCheck = SELF_CHECK_LEVELS[idx];
    } else if (id === "exit_vr") {
      exitVR();
      return;
    }
    refreshHUD();
  }

  const dummy = new THREE.Object3D();
  const tmpColor = new THREE.Color();

  function syncVisuals() {
    starPoints.visible = state.extras.starryBackground;
    const scale = 0.004 * SCALE_STEPS[state.scaleIdx];
    let count = 0;
    let bhShown = false;

    for (let i = 0; i < state.particles.length && count < MAX_BODIES; i++) {
      const p = state.particles[i];
      const pos = worldToTable(p.x, p.y, state);
      const rVis = Math.max(0.005, Math.min(0.09, p.radius * scale));
      dummy.position.set(pos.x, rVis + 0.006, pos.z);
      dummy.scale.setScalar(rVis);
      dummy.updateMatrix();
      bodyInstanced.setMatrixAt(count, dummy.matrix);

      const cls = classify(p.mass, p.radius, p.wasBlackHole);
      if (cls === "blackhole") {
        tmpColor.setHex(0x0b1120);
        if (!bhShown) {
          bhRing.position.set(pos.x, 0.005, pos.z);
          bhRing.scale.setScalar(Math.max(1, rVis / 0.015));
          bhRing.visible = true;
          bhShown = true;
        }
      } else if (cls === "star") {
        tmpColor.setHex(0xfff3d6);
      } else {
        tmpColor.setRGB(p.color.r / 255, p.color.g / 255, p.color.b / 255);
      }
      bodyInstanced.setColorAt(count, tmpColor);
      count++;
    }
    bodyInstanced.count = count;
    bodyInstanced.instanceMatrix.needsUpdate = true;
    if (bodyInstanced.instanceColor) bodyInstanced.instanceColor.needsUpdate = true;
    if (!bhShown) bhRing.visible = false;

    // Stationary highlight ring on follow target
    const follow = state.extras.autoCenterHighlight
      ? pickFollowTarget(state.particles, state.extras.orbitAssist, state.centerOffset.x, state.centerOffset.y)
      : null;
    if (follow) {
      const fp = worldToTable(follow.x, follow.y, state);
      centerRing.position.set(fp.x, 0.004, fp.z);
      centerRing.visible = true;
    } else {
      centerRing.visible = false;
    }

    // Trails
    let tIdx = 0;
    if (state.extras.planetTrails) {
      for (let i = 0; i < state.particles.length; i++) {
        const tr = state.particles[i].trail;
        for (let k = 1; k < tr.length && tIdx < MAX_TRAIL_SEGS; k++) {
          const p0 = worldToTable(tr[k - 1].x, tr[k - 1].y, state);
          const p1 = worldToTable(tr[k].x, tr[k].y, state);
          if (Math.hypot(p1.x, p1.z) > TABLE_RADIUS_M * 1.1) continue;
          const o = tIdx * 6;
          trailPosArr[o] = p0.x; trailPosArr[o + 1] = 0.012; trailPosArr[o + 2] = p0.z;
          trailPosArr[o + 3] = p1.x; trailPosArr[o + 4] = 0.012; trailPosArr[o + 5] = p1.z;
          tIdx++;
        }
      }
    }
    trailGeo.attributes.position.needsUpdate = true;
    trailGeo.setDrawRange(0, tIdx * 2);

    // Velocity & acceleration vectors
    let vIdx = 0;
    let aIdx = 0;
    for (let i = 0; i < state.particles.length; i++) {
      const p = state.particles[i];
      const base = worldToTable(p.x, p.y, state);
      if (Math.hypot(base.x, base.z) > TABLE_RADIUS_M) continue;
      if (state.extras.velocityVectors) {
        const o = vIdx * 6;
        velPosArr[o] = base.x; velPosArr[o + 1] = 0.024; velPosArr[o + 2] = base.z;
        velPosArr[o + 3] = base.x + p.vx * 0.018; velPosArr[o + 4] = 0.024; velPosArr[o + 5] = base.z + p.vy * 0.018;
        vIdx++;
      }
      if (state.extras.accelerationVectors) {
        const o = aIdx * 6;
        accPosArr[o] = base.x; accPosArr[o + 1] = 0.028; accPosArr[o + 2] = base.z;
        accPosArr[o + 3] = base.x + p.ax * 0.45; accPosArr[o + 4] = 0.028; accPosArr[o + 5] = base.z + p.ay * 0.45;
        aIdx++;
      }
    }
    velGeo.attributes.position.needsUpdate = true;
    velGeo.setDrawRange(0, vIdx * 2);
    accGeo.attributes.position.needsUpdate = true;
    accGeo.setDrawRange(0, aIdx * 2);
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
            const lp = dioramaRoot.worldToLocal(first.point.clone());
            const w = tableToWorld(lp.x, lp.z, state);
            if (state.placeMode === "cluster") spawnAsteroidCluster(state, w.x, w.y);
            else if (state.placeMode === "comet") spawnComet(state, w.x, w.y, 0, 1.5);
            else spawnBody(state, w.x, w.y, 0, 1.8);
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

  let lastTime = performance.now();
  let lastHudMs = 0;
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    if (vrInput) vrInput.update(now);
    stepSpaceSandbox(state, dt);
    syncVisuals();
    if (now - lastHudMs > 120) {
      lastHudMs = now;
      const tel = getSpaceSandboxTelemetry(state);
      telemetryPanel.setReadouts(tel.readouts);
      telemetryPanel.render();
    }
    renderer.render(scene, camera);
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

  // Step a few frames immediately in xrsim preview so trails & vectors are visible on screenshot
  if (xrsim) {
    exitStyle = document.createElement("style");
    exitStyle.textContent =
      ".sb-vr-exit-pill,.sb-vr-exit-pill:hover,.sb-vr-exit-pill:focus{" +
      "background:#2A1B18!important;color:#F4EFE6!important;border:3px solid #D55E00!important;outline:none;}";
    container.appendChild(exitStyle);
    exitPill = document.createElement("button");
    exitPill.type = "button";
    exitPill.className = "sb-vr-exit-pill";
    exitPill.textContent = "Exit VR Preview";
    exitPill.style.cssText =
      "position:fixed;top:12px;right:12px;z-index:9999;min-height:44px;padding:10px 18px;" +
      "border-radius:999px;background:#2A1B18;border:3px solid #D55E00;color:#F4EFE6;" +
      "font:600 14px/1.2 system-ui,sans-serif;cursor:pointer;";
    exitPill.addEventListener("click", () => exitVR());
    container.appendChild(exitPill);
    for (let i = 0; i < 40; i++) stepSpaceSandbox(state, 0.03);
    syncVisuals();
    refreshHUD();
    layoutXrsimPanels();
    renderer.render(scene, camera);
    window.addEventListener("resize", () => {
      layoutXrsimPanels();
      renderer.render(scene, camera);
    });
  }

  const hook = {
    module: "space-sandbox",
    ready: true,
    active: true,
    xrsim,
    state,
    hasCrazyRotation: HAS_CRAZY_ROTATION,
    autoCenterMovesCamera: AUTO_CENTER_MOVES_CAMERA,
    sessionController,
    pressButton: (id) => handleAction(id),
    getBudget: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      bodies: state.particles.length,
    }),
    snapshot: () => ({
      bodies: state.particles.length,
      paused: state.paused,
      placeMode: state.placeMode,
      consolePage: state.consolePage,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
  };
  window.__sbVR = hook;
  window.__spaceSandboxVR = hook;
  return hook;
}
