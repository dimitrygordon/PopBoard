// Meta Quest 3S WebXR scene for #21 Newton's Cannonball Fire (/study-newtons-cannonball-fire).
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
  R_E,
  H_STEP,
  V_MAX,
  PRESETS,
  PRESET_STYLES,
  HEIGHT_PRESETS_M,
  EARTH_VIS_RADIUS_M,
  SEATED_CENTER_Y,
  STANDING_CENTER_Y,
  CENTER_Z,
  NCF_VIEWPOINTS,
  SELF_CHECK_LEVELS,
  MOTION,
  STRINGS,
  createNCFVRState,
  fireShot,
  setMountainHeight,
  clearShots,
  applyPracticeProblem,
  getNCFTelemetry,
} from "./ncf-vr-core.js";

export function mountNCFVR({ search = "", xrsim = false } = {}) {
  const params = new URLSearchParams(search);
  const calm = isReducedMotion() || params.get("calm") === "1";
  const state = createNCFVRState({ search, calm });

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
  camera.position.set(0, 1.38, 0.36);
  camera.lookAt(0, SEATED_CENTER_Y + 0.08, CENTER_Z);
  rig.add(camera);

  scene.add(new THREE.HemisphereLight(0xdbe8ff, 0x1e293b, 0.85));
  const dirLight = new THREE.DirectionalLight(0xfff3d6, 1.1);
  dirLight.position.set(2.0, 2.5, 2.2);
  scene.add(dirLight);

  // Diorama root: vertical orbital plane facing student, Earth center at (0, 1.05, -1.05)
  const dioramaRoot = new THREE.Group();
  dioramaRoot.position.set(0, SEATED_CENTER_Y, CENTER_Z);
  scene.add(dioramaRoot);

  // Earth sphere
  const earthMesh = new THREE.Mesh(
    new THREE.SphereGeometry(EARTH_VIS_RADIUS_M, 32, 24),
    new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.75, metalness: 0.08 })
  );
  dioramaRoot.add(earthMesh);

  // Mountain & cannon on +X side of Earth (mountainFrac = 0.11)
  const mtnH = EARTH_VIS_RADIUS_M * 0.11;
  const mountainMesh = new THREE.Mesh(
    new THREE.ConeGeometry(0.028, mtnH, 10),
    new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.85 })
  );
  mountainMesh.rotation.z = -Math.PI / 2;
  mountainMesh.position.set(EARTH_VIS_RADIUS_M + mtnH * 0.45, 0, 0);
  dioramaRoot.add(mountainMesh);

  const cannonMesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.011, 0.032, 12),
    new THREE.MeshStandardMaterial({ color: 0xe6b84c, roughness: 0.4, metalness: 0.5 })
  );
  cannonMesh.position.set(EARTH_VIS_RADIUS_M + mtnH, 0.016, 0);
  dioramaRoot.add(cannonMesh);

  // Cannonball mesh
  const ballMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.013, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0xf3ead6, emissive: 0x56b4e9, emissiveIntensity: 0.35 })
  );
  ballMesh.visible = false;
  dioramaRoot.add(ballMesh);

  // Gravity arrow (amber, toward Earth center) & Velocity arrow (cyan, tangent)
  const gArrow = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(), 0.08, 0xe69f00, 0.02, 0.014);
  const vArrow = new THREE.ArrowHelper(new THREE.Vector3(0, 1, 0), new THREE.Vector3(), 0.09, 0x56b4e9, 0.02, 0.014);
  gArrow.visible = false;
  vArrow.visible = false;
  dioramaRoot.add(gArrow, vArrow);

  // Stored trails group (up to 10 shots, each 1 Line with distinct dash pattern & color)
  const trailsGroup = new THREE.Group();
  dioramaRoot.add(trailsGroup);

  function metersToDiorama(x, y) {
    const scale = EARTH_VIS_RADIUS_M / R_E;
    return new THREE.Vector3(x * scale, y * scale, 0);
  }

  function rebuildTrails() {
    while (trailsGroup.children.length) {
      const ch = trailsGroup.children[0];
      ch.geometry.dispose();
      ch.material.dispose();
      trailsGroup.remove(ch);
    }
    for (let i = 0; i < state.shots.length; i++) {
      const shot = state.shots[i];
      if (!shot.points.length) continue;
      const pts = shot.points.map((pt) => metersToDiorama(pt.x, pt.y));
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      let mat;
      if (shot.style.dash === "solid") {
        mat = new THREE.LineBasicMaterial({ color: shot.style.hex });
      } else {
        mat = new THREE.LineDashedMaterial({
          color: shot.style.hex,
          dashSize: shot.style.dashSize,
          gapSize: shot.style.gapSize,
        });
      }
      const line = new THREE.Line(geo, mat);
      if (shot.style.dash !== "solid") line.computeLineDistances();
      trailsGroup.add(line);
    }
  }

  const comfort = createVRComfort({
    rig,
    viewpoints: NCF_VIEWPOINTS,
    initialViewpointId: "front",
  });

  function buildConsoleButtons() {
    if (state.consoleMode === "derive") {
      return [
        { id: "derive_prev", label: "< Prev Step" },
        { id: "derive_next", label: "Next Step >" },
        { id: "mode_sandbox", label: "Sandbox", active: true },
        { id: "mode_practice", label: "Practice" },
        { id: "viewpoint", label: "Viewpoint" },
        { id: "self_check", label: state.selfCheck },
      ];
    }
    if (state.consoleMode === "practice") {
      return [
        { id: "prac_prev", label: "< Prev Prob" },
        { id: "prac_next", label: "Next Prob >" },
        { id: "prac_step", label: "Next Step" },
        { id: "prac_apply", label: "Apply & Fire", active: true },
        { id: "mode_sandbox", label: "Sandbox" },
        { id: "mode_derive", label: "Derive It" },
        { id: "viewpoint", label: "Viewpoint" },
        { id: "self_check", label: state.selfCheck },
      ];
    }
    return [
      { id: "preset_blue", label: PRESET_STYLES.blue.buttonLabel },
      { id: "preset_green", label: PRESET_STYLES.green.buttonLabel },
      { id: "preset_red", label: PRESET_STYLES.red.buttonLabel },
      { id: "preset_yellow", label: PRESET_STYLES.yellow.buttonLabel },
      { id: "preset_escape", label: PRESET_STYLES.escape.buttonLabel },
      { id: "fire", label: "Fire Cannon", active: true },
      { id: "height_cycle", label: "h = " + (state.h / 1000).toFixed(0) + " km" },
      { id: "clear", label: "! Clear" },
      { id: "mode_derive", label: "Derive It" },
      { id: "mode_practice", label: "Practice" },
    ];
  }

  // Console height = 960 for 5 rows of 112px buttons -> generous bottom padding, zero clipping.
  const consolePanel = createVRPanel({
    THREE,
    title: "Newton's Cannonball",
    width: 1024,
    height: 960,
    worldWidth: 0.66,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 2,
    buttons: buildConsoleButtons(),
    palette: VR_HUD_PALETTE,
  });
  consolePanel.mesh.position.set(0.66, SEATED_CENTER_Y - 0.02, -0.98);
  consolePanel.mesh.rotation.set(-0.15, -0.38, 0);
  consolePanel.render();
  scene.add(consolePanel.mesh);

  const telemetryPanel = createVRPanel({
    THREE,
    title: "Newton's Cannonball Telemetry",
    width: 1536,
    height: 620,
    worldWidth: 1.44,
    fontPx: 56,
    titleFontPx: 72,
    buttonHeight: 112,
    columns: 1,
    readouts: getNCFTelemetry(state).readouts,
    palette: VR_HUD_PALETTE,
  });
  telemetryPanel.mesh.position.set(0, 1.66, -1.78);
  telemetryPanel.render();
  scene.add(telemetryPanel.mesh);

  function refreshHUD() {
    const tel = getNCFTelemetry(state);
    telemetryPanel.setTitle(tel.title);
    telemetryPanel.setReadouts(tel.readouts);
    telemetryPanel.render();
    const titles = { sandbox: "Newton's Cannonball", derive: "Derive It (8 Steps)", practice: "Practice (6 Items)" };
    consolePanel.setTitle(titles[state.consoleMode] || "Newton's Cannonball");
    consolePanel.setButtons(buildConsoleButtons());
    consolePanel.render();
  }

  function applyStandingPose() {
    const y = state.standing ? STANDING_CENTER_Y : SEATED_CENTER_Y;
    dioramaRoot.position.y = y;
    consolePanel.mesh.position.y = y - 0.02;
    telemetryPanel.mesh.position.y = state.standing ? 1.96 : 1.66;
  }

  function handleAction(id) {
    if (id.startsWith("preset_")) {
      const pid = id.slice(7);
      fireShot(state, pid);
      rebuildTrails();
    } else if (id === "fire") {
      fireShot(state, null);
      rebuildTrails();
    } else if (id === "clear") {
      clearShots(state);
      rebuildTrails();
    } else if (id === "height_cycle") {
      const idx = HEIGHT_PRESETS_M.findIndex((h) => Math.abs(h - state.h) < 1000);
      const nextH = HEIGHT_PRESETS_M[(idx + 1) % HEIGHT_PRESETS_M.length];
      setMountainHeight(state, nextH);
      rebuildTrails();
    } else if (id === "mode_derive") state.consoleMode = "derive";
    else if (id === "mode_practice") state.consoleMode = "practice";
    else if (id === "mode_sandbox") state.consoleMode = "sandbox";
    else if (id === "derive_next") state.deriveIdx = (state.deriveIdx + 1) % STRINGS.derive.steps.length;
    else if (id === "derive_prev") state.deriveIdx = (state.deriveIdx + STRINGS.derive.steps.length - 1) % STRINGS.derive.steps.length;
    else if (id === "prac_next") {
      state.practiceIdx = (state.practiceIdx + 1) % STRINGS.problems.length;
      state.practiceStepRevealed = 1;
      state.statusNote = "";
    } else if (id === "prac_prev") {
      state.practiceIdx = (state.practiceIdx + STRINGS.problems.length - 1) % STRINGS.problems.length;
      state.practiceStepRevealed = 1;
      state.statusNote = "";
    } else if (id === "prac_step") {
      const p = STRINGS.problems[state.practiceIdx];
      state.practiceStepRevealed = Math.min(p.steps.length, state.practiceStepRevealed + 1);
    } else if (id === "prac_apply") {
      const p = STRINGS.problems[state.practiceIdx];
      applyPracticeProblem(state, p.id);
      state.consoleMode = "sandbox";
      rebuildTrails();
    } else if (id === "viewpoint") comfort.cycleViewpoint();
    else if (id === "self_check") {
      const idx = (SELF_CHECK_LEVELS.indexOf(state.selfCheck) + 1) % SELF_CHECK_LEVELS.length;
      state.selfCheck = SELF_CHECK_LEVELS[idx];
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
              state.v = Math.max(0, Math.min(V_MAX, state.v + Math.sign(-axes.y) * 50));
              refreshHUD();
            }
          } else if (index === 0 && Math.abs(axes.y) > 0.6) {
            setMountainHeight(state, state.h + Math.sign(-axes.y) * H_STEP);
            rebuildTrails();
            refreshHUD();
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
          const hits = vrInput.hitTest(ray, [consolePanel.mesh, cannonMesh]);
          if (!hits.length) return;
          const first = hits[0];
          if (first.object === consolePanel.mesh && first.uv) {
            const btn = consolePanel.hitTestUV(first.uv.x, first.uv.y);
            if (btn) handleAction(btn.id);
          } else if (first.object === cannonMesh) {
            handleAction("fire");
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

  // Fire initial shots in xrsim preview so multiple colorblind-safe dash trails & vectors show immediately
  if (xrsim) {
    fireShot(state, "blue");
    fireShot(state, "green");
    fireShot(state, "red");
    state.animProgress = 0.25;
    rebuildTrails();
    refreshHUD();
  }

  let lastTime = performance.now();
  renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;
    if (vrInput) vrInput.update(now);

    const shot = state.activeShot;
    if (shot && shot.points.length >= 2) {
      const dur = shot.flight.bound ? MOTION.orbitDuration : shot.flight.kind === "escape" ? MOTION.escapeDuration : MOTION.lobDuration;
      if (!state.calm) {
        state.animProgress += dt / dur;
        if (shot.flight.bound) state.animProgress %= 1;
        else state.animProgress = Math.min(1, state.animProgress);
      }
      const idx = Math.min(shot.points.length - 1, Math.floor(state.animProgress * (shot.points.length - 1)));
      const nextIdx = Math.min(shot.points.length - 1, idx + 1);
      const pos = metersToDiorama(shot.points[idx].x, shot.points[idx].y);
      ballMesh.position.copy(pos);
      ballMesh.visible = true;

      // Gravity arrow toward Earth center (0,0,0)
      const gDir = pos.clone().negate().normalize();
      gArrow.position.copy(pos);
      gArrow.setDirection(gDir);
      gArrow.visible = true;

      // Velocity arrow tangent to path
      const nextPos = metersToDiorama(shot.points[nextIdx].x, shot.points[nextIdx].y);
      const vDir = nextPos.clone().sub(pos);
      if (vDir.lengthSq() > 1e-9) {
        vArrow.position.copy(pos);
        vArrow.setDirection(vDir.normalize());
        vArrow.visible = true;
      }
    } else {
      ballMesh.visible = false;
      gArrow.visible = false;
      vArrow.visible = false;
    }

    renderer.render(scene, camera);
  });

  if (xrsim) renderer.render(scene, camera);

  const hook = {
    module: "newtons-cannonball-fire",
    ready: true,
    active: true,
    xrsim,
    state,
    sessionController,
    pressButton: (id) => handleAction(id),
    getBudget: () => ({
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      shots: state.shots.length,
    }),
    snapshot: () => ({
      h: state.h,
      v: state.v,
      shots: state.shots.length,
      consoleMode: state.consoleMode,
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
    }),
  };
  window.__ncfVR = hook;
  window.__cannonFireVR = hook;
  return hook;
}
