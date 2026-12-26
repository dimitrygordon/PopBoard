// Meta Quest 3S WebXR scene for #31 Friction Lab (/study-friction).
import * as THREE from "../../vendor/three/three.module.min.js";
import {
  VR_HUD_PALETTE,
  createVRSession,
  VRInput,
  createVRPanel,
  createVRComfort,
} from "../../shared/vr-kit/index.js";
import {
  OBJECT_MATERIALS,
  SURFACE_MATERIALS,
  MATERIAL_LABELS,
  MATERIAL_COLORS_HEX,
  PAIR_PRESETS,
  BENCH_HALF_LENGTH_M,
  ARROW_SCALE_M_PER_N,
  ARROW_MAX_M,
  SEATED_CENTER_Y,
  STANDING_CENTER_Y,
  CENTER_Z,
  SELF_CHECK_LEVELS,
  FL_VIEWPOINTS,
  createFrictionVRState,
  resetCrate,
  stepFrictionVR,
  recordStaticTrial,
  recordKineticTrial,
  getFrictionTelemetry,
  currentPhys,
  resolveFriction,
} from "./fl-vr-core.js";

export function mountFrictionLabVR({ xrsim = false } = {}) {
  const state = createFrictionVRState();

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
    60
  );
  camera.position.set(0.08, 1.38, 0.68);
  camera.lookAt(0.14, SEATED_CENTER_Y + 0.16, CENTER_Z);
  rig.add(camera);

  scene.add(new THREE.AmbientLight(0xdce7f5, 0.75));
  const dirLight = new THREE.DirectionalLight(0xfff4dc, 1.05);
  dirLight.position.set(1.8, 2.6, 2.0);
  scene.add(dirLight);

  // Dark lab floor
  const floorMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 8),
    new THREE.MeshStandardMaterial({ color: 0x0d1322, roughness: 0.92 })
  );
  floorMesh.rotation.x = -Math.PI / 2;
  scene.add(floorMesh);

  // Stationary tabletop diorama root
  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.set(0, SEATED_CENTER_Y, CENTER_Z);
  scene.add(dioramaRoot);

  // Tiltable bench group (rotates around Z for incline; stays fixed in space, zero ground scrolling)
  const benchGroup = new THREE.Group();
  dioramaRoot.add(benchGroup);

  const benchBase = new THREE.Mesh(
    new THREE.BoxGeometry(1.12, 0.05, 0.42),
    new THREE.MeshStandardMaterial({ color: 0x1c2536, roughness: 0.85 })
  );
  benchBase.position.y = -0.03;
  benchGroup.add(benchBase);

  const surfaceMat = new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS_HEX[state.surfaceMaterial], roughness: 0.7 });
  const surfaceStrip = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.012, 0.36), surfaceMat);
  surfaceStrip.position.y = 0.001;
  benchGroup.add(surfaceStrip);

  // End stops at +/- 0.45 m
  const stopMat = new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.5 });
  const leftStop = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.06, 0.36), stopMat);
  leftStop.position.set(-(BENCH_HALF_LENGTH_M + 0.07), 0.03, 0);
  const rightStop = leftStop.clone();
  rightStop.position.x = BENCH_HALF_LENGTH_M + 0.07;
  benchGroup.add(leftStop, rightStop);

  // Crate
  const crateMat = new THREE.MeshStandardMaterial({ color: MATERIAL_COLORS_HEX[state.objectMaterial], roughness: 0.65 });
  const crateMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.14), crateMat);
  crateMesh.position.set(0, 0.067, 0);
  benchGroup.add(crateMesh);

  // Force arrow helper factory (thin cylinder shaft + distinct head shapes for colorblind safety)
  function makeForceArrow(colorHex, headKind) {
    const g = new THREE.Group();
    const mat = new THREE.MeshBasicMaterial({ color: colorHex });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1, 8), mat);
    shaft.rotation.z = -Math.PI / 2;
    shaft.position.x = 0.5;
    g.add(shaft);

    let headGeo;
    if (headKind === "diamond") headGeo = new THREE.OctahedronGeometry(0.018);
    else if (headKind === "chevron") headGeo = new THREE.ConeGeometry(0.02, 0.04, 4);
    else headGeo = new THREE.ConeGeometry(0.017, 0.042, 10);
    const head = new THREE.Mesh(headGeo, mat);
    head.rotation.z = -Math.PI / 2;
    head.position.x = 1.0;
    g.add(head);

    return { group: g, shaft, head };
  }

  const arrows = {
    gravity: makeForceArrow(0xe69f00, "cone"),      // Signal Amber
    normal: makeForceArrow(0x56b4e9, "diamond"),    // Observatory Cyan
    applied: makeForceArrow(0xf3ead6, "chevron"),   // Warm Cream Ivory
    friction: makeForceArrow(0xcc79a7, "cone"),     // Soft Orchid Violet
    net: makeForceArrow(0xe6b84c, "chevron"),       // Brass Gold
  };
  for (const k of Object.keys(arrows)) {
    dioramaRoot.add(arrows[k].group);
  }

  // Dashed static limit bracket along the bench showing mu_s * N
  const bracketPts = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.1, 0, 0)];
  const bracketGeo = new THREE.BufferGeometry().setFromPoints(bracketPts);
  const bracketMat = new THREE.LineDashedMaterial({ color: 0xcc79a7, dashSize: 0.02, gapSize: 0.015 });
  const maxStaticBracket = new THREE.Line(bracketGeo, bracketMat);
  benchGroup.add(maxStaticBracket);

  function setArrow(arrow, origin, dirVec, forceN, visible) {
    const mag = Math.abs(forceN);
    if (!visible || mag < 0.2) {
      arrow.group.visible = false;
      return;
    }
    const len = Math.min(ARROW_MAX_M, Math.max(0.05, mag * ARROW_SCALE_M_PER_N));
    const dir = dirVec.clone().normalize();
    arrow.group.visible = true;
    arrow.group.position.copy(origin);
    arrow.group.quaternion.setFromUnitVectors(new THREE.Vector3(1, 0, 0), dir);
    arrow.shaft.scale.set(1, len, 1);
    arrow.shaft.position.x = len * 0.5;
    arrow.head.position.x = len;
  }

  function updateDioramaVisuals() {
    const phys = currentPhys(state);
    const res = resolveFriction({
      regime: state.regime,
      velocity: state.velocity,
      appliedForce: phys.appliedForce,
      biasForce: phys.biasForce,
      normalForce: phys.normalForce,
      mus: phys.mus,
      muk: phys.muk,
      mass: phys.mass,
    });

    crateMat.color.setHex(MATERIAL_COLORS_HEX[state.objectMaterial] || 0xa67c52);
    surfaceMat.color.setHex(MATERIAL_COLORS_HEX[state.surfaceMaterial] || 0xa67c52);

    const tiltRad = state.scenario === "incline" ? (-state.angleDeg * Math.PI) / 180 : 0;
    benchGroup.rotation.z = tiltRad;
    crateMesh.position.x = state.position;

    // Crate center in dioramaRoot space
    const crateLocal = new THREE.Vector3(state.position, 0.067, 0);
    const crateWorld = crateLocal.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), tiltRad);

    const axisAlong = new THREE.Vector3(Math.cos(tiltRad), Math.sin(tiltRad), 0);
    const axisNormal = new THREE.Vector3(-Math.sin(tiltRad), Math.cos(tiltRad), 0);

    setArrow(arrows.gravity, crateWorld, new THREE.Vector3(0, -1, 0), state.mass * 9.81, state.vectors.gravity);
    setArrow(arrows.normal, crateWorld, axisNormal, phys.normalForce, state.vectors.normal);

    const pullRad = state.scenario === "flat" ? (state.pullAngleDeg * Math.PI) / 180 : 0;
    const appDir =
      state.scenario === "flat"
        ? new THREE.Vector3(Math.sign(state.appliedForce || 1) * Math.cos(pullRad), Math.sin(pullRad), 0)
        : axisAlong.clone().multiplyScalar(Math.sign(state.appliedForce || 1));
    setArrow(arrows.applied, crateWorld, appDir, state.appliedForce, state.vectors.applied);

    const fricDir = axisAlong.clone().multiplyScalar(Math.sign(res.frictionForce || -1));
    setArrow(arrows.friction, crateWorld, fricDir, res.frictionForce, state.vectors.friction);

    const netDir = axisAlong.clone().multiplyScalar(Math.sign(res.netForce || 1));
    setArrow(arrows.net, crateWorld, netDir, res.netForce, state.vectors.net);

    // Update dashed max static bracket along the bench surface
    const maxStaticLen = Math.min(ARROW_MAX_M, phys.mus * phys.normalForce * ARROW_SCALE_M_PER_N);
    const signFric = res.frictionForce <= 0 ? -1 : 1;
    const p0 = new THREE.Vector3(state.position, 0.145, 0.08);
    const p1 = new THREE.Vector3(state.position + signFric * maxStaticLen, 0.145, 0.08);
    maxStaticBracket.geometry.setFromPoints([p0, p1]);
    maxStaticBracket.computeLineDistances();
    maxStaticBracket.visible = state.vectors.friction && maxStaticLen > 0.01;
  }

  const comfort = createVRComfort({
    rig,
    viewpoints: FL_VIEWPOINTS,
    initialViewpointId: "oblique",
  });

  function buildConsoleButtons() {
    const objLabel = MATERIAL_LABELS[state.objectMaterial];
    const surfLabel = MATERIAL_LABELS[state.surfaceMaterial];
    if (state.consoleTab === "push") {
      return [
        { id: "tab_setup", label: "Tab: Setup" },
        { id: "tab_lab", label: "Tab: Lab" },
        { id: "force_minus", label: "Force -25 N" },
        { id: "force_plus", label: "Force +25 N" },
        { id: "auto_ramp", label: state.autoRamp ? "Ramp: ON" : "Auto-Ramp", active: state.autoRamp },
        { id: "force_zero", label: "Zero Force" },
        { id: "pull_angle", label: "Pull " + state.pullAngleDeg + " deg" },
        { id: "pause", label: state.paused ? "Resume" : "Pause" },
        { id: "reset", label: "Reset Crate" },
        { id: "self_check", label: state.selfCheck },
      { id: "exit_vr", label: "Exit VR", danger: true },
      ];
    }
    if (state.consoleTab === "lab") {
      return [
        { id: "tab_setup", label: "Tab: Setup" },
        { id: "tab_push", label: "Tab: Push" },
        { id: "rec_static", label: "Rec Static", active: true },
        { id: "rec_kinetic", label: "Rec Kinetic", active: true },
        { id: "clear_trials", label: "Clear Trials" },
        { id: "mass_plus", label: "Mass +5 kg" },
        { id: "mass_minus", label: "Mass -5 kg" },
        { id: "viewpoint", label: "Viewpoint" },
        { id: "reset", label: "Reset Crate" },
        { id: "self_check", label: state.selfCheck },
      { id: "exit_vr", label: "Exit VR", danger: true },
      ];
    }
    // Setup tab (default): separate Object and Surface pickers covering all 64 pairs + presets + Flat/Incline
    return [
      { id: "tab_push", label: "Tab: Push" },
      { id: "tab_lab", label: "Tab: Lab" },
      { id: "scenario_toggle", label: state.scenario === "flat" ? "Mode: Flat" : "Mode: Incline", active: true },
      { id: "angle_step", label: state.scenario === "flat" ? "Pull " + state.pullAngleDeg + " deg" : "Ramp " + state.angleDeg + " deg" },
      { id: "obj_next", label: "Obj: " + objLabel },
      { id: "surf_next", label: "Surf: " + surfLabel },
      { id: "preset_slick", label: "Slickest" },
      { id: "preset_grip", label: "Grippiest" },
      { id: "force_plus", label: "Push +25 N" },
      { id: "self_check", label: state.selfCheck },
      { id: "exit_vr", label: "Exit VR", danger: true },
    ];
  }

  // 1024 x 960 console: 5 rows of 112px buttons -> generous bottom padding, zero clipping.
  const consolePanel = createVRPanel({
    THREE,
    title: "Friction Lab",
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
  consolePanel.mesh.position.set(0.88, SEATED_CENTER_Y + 0.08, -0.62);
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
    title: "Friction Lab Telemetry",
    width: 1640,
    height: 640,
    worldWidth: 1.58,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 1,
    readouts: toPanelReadouts(getFrictionTelemetry(state).readouts),
    palette: VR_HUD_PALETTE,
  });
  telemetryPanel.mesh.position.set(-0.22, 1.72, -1.78);
  telemetryPanel.render();
  scene.add(telemetryPanel.mesh);

  function refreshHUD() {
    const tel = getFrictionTelemetry(state);
    telemetryPanel.setTitle(tel.title);
    telemetryPanel.setReadouts(toPanelReadouts(tel.readouts));
    telemetryPanel.render();
    consolePanel.setTitle(
      state.consoleTab === "push" ? "Friction: Push" : state.consoleTab === "lab" ? "Friction: Virtual Lab" : "Friction Lab"
    );
    consolePanel.setButtons(buildConsoleButtons());
    consolePanel.render();
    updateDioramaVisuals();
  }

  function applyStandingPose() {
    const y = state.standing ? STANDING_CENTER_Y : SEATED_CENTER_Y;
    dioramaRoot.position.y = y;
    consolePanel.mesh.position.y = y + 0.04;
    telemetryPanel.mesh.position.y = state.standing ? 2.14 : 1.84;
  }

  function handleAction(id) {
    if (id === "tab_setup") state.consoleTab = "setup";
    else if (id === "tab_push") state.consoleTab = "push";
    else if (id === "tab_lab") state.consoleTab = "lab";
    else if (id === "scenario_toggle") {
      state.scenario = state.scenario === "flat" ? "incline" : "flat";
      resetCrate(state);
    } else if (id === "angle_step") {
      if (state.scenario === "flat") {
        state.pullAngleDeg = (state.pullAngleDeg + 15) % 75; // 0, 15, 30, 45, 60
      } else {
        state.angleDeg = state.angleDeg >= 45 ? 0 : state.angleDeg + 5;
      }
    } else if (id === "pull_angle") {
      state.scenario = "flat";
      state.pullAngleDeg = (state.pullAngleDeg + 15) % 75;
    } else if (id === "obj_next") {
      const idx = OBJECT_MATERIALS.indexOf(state.objectMaterial);
      state.objectMaterial = OBJECT_MATERIALS[(idx + 1) % OBJECT_MATERIALS.length];
    } else if (id === "surf_next") {
      const idx = SURFACE_MATERIALS.indexOf(state.surfaceMaterial);
      state.surfaceMaterial = SURFACE_MATERIALS[(idx + 1) % SURFACE_MATERIALS.length];
    } else if (id === "preset_slick") {
      state.objectMaterial = PAIR_PRESETS.slickest.objectMaterial;
      state.surfaceMaterial = PAIR_PRESETS.slickest.surfaceMaterial;
      resetCrate(state);
    } else if (id === "preset_grip") {
      state.objectMaterial = PAIR_PRESETS.grippiest.objectMaterial;
      state.surfaceMaterial = PAIR_PRESETS.grippiest.surfaceMaterial;
      resetCrate(state);
    } else if (id === "force_plus") {
      state.appliedForce = Math.min(400, state.appliedForce + 25);
    } else if (id === "force_minus") {
      state.appliedForce = Math.max(-400, state.appliedForce - 25);
    } else if (id === "force_zero") {
      state.appliedForce = 0;
      state.autoRamp = false;
    } else if (id === "auto_ramp") {
      state.autoRamp = !state.autoRamp;
      if (state.autoRamp) state.paused = false;
    } else if (id === "mass_plus") {
      state.mass = Math.min(50, state.mass + 5);
    } else if (id === "mass_minus") {
      state.mass = Math.max(1, state.mass - 5);
    } else if (id === "rec_static") {
      recordStaticTrial(state);
    } else if (id === "rec_kinetic") {
      recordKineticTrial(state);
    } else if (id === "clear_trials") {
      state.staticTrials = [];
      state.kineticTrials = [];
    } else if (id === "pause") {
      state.paused = !state.paused;
    } else if (id === "reset") {
      resetCrate(state);
      state.appliedForce = 0;
      state.paused = false;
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
              state.appliedForce = Math.max(-400, Math.min(400, state.appliedForce + Math.sign(-axes.y) * 5));
              refreshHUD();
            }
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
            const btn = consolePanel.hitTest(hits[0].uv.x, hits[0].uv.y);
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
      ".fl-vr-exit-pill,.fl-vr-exit-pill:hover,.fl-vr-exit-pill:focus{" +
      "background:#2A1B18!important;color:#F4EFE6!important;border:3px solid #D55E00!important;outline:none;}";
    container.appendChild(exitStyle);
    exitPill = document.createElement("button");
    exitPill.type = "button";
    exitPill.className = "fl-vr-exit-pill";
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

  updateDioramaVisuals();
  let lastT = performance.now();
  let hudAccum = 0;

  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.1, Math.max(0, (now - lastT) / 1000));
    lastT = now;
    if (vrInput) vrInput.update(dt);
    stepFrictionVR(state, dt);
    updateDioramaVisuals();
    hudAccum += dt;
    if (hudAccum >= 0.12) {
      hudAccum = 0;
      const tel = getFrictionTelemetry(state);
      telemetryPanel.setReadouts(toPanelReadouts(tel.readouts));
      telemetryPanel.render();
    }
    renderer.render(scene, camera);
  });

  const hook = {
    module: "friction-lab",
    ready: true,
    active: xrsim,
    xrsim,
    state,
    pressButton: (id) => handleAction(id),
    snapshot: () => ({
      state: { ...state },
      telemetry: getFrictionTelemetry(state),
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

  window.__frictionLabVR = hook;
  window.__frictionVR = hook;

  return hook;
}
