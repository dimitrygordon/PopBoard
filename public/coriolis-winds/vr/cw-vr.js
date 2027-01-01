// Meta Quest 3S WebXR controller + ?xrsim=1 preview harness for Coriolis Effect & Global Winds.
// Enforces PopBoard VR Comfort Rules:
// - Stationary user rig (never rotates with Earth/planet)
// - 30 deg snap turn, 1-based fixed viewpoints (VP1=1, VP2=2, VP3=3) with 180 ms fade-to-black blink
// - Auto seated/standing detection on first valid tracked XR pose + dedicated Recenter (Console & A/X)
// - B/Y button toggles Near-Hand Console; trigger/pinch via VRInput onSelectStart
// - Subtle 0.25 / 20 ms controller haptics + ?calm=1 / prefers-reduced-motion gate
// - Exact spec panel sizes (scale 1.0) and world-space placement clear of globe & turntable

import {
  createVRSession,
  VRInput,
  createVRComfort,
  isReducedMotion,
  CW_VR_PALETTE,
} from "./cw-kit-fallback.js";
import {
  JASPER_LAT_DEG,
  JASPER_LON_DEG,
  OMEGA_EARTH,
  PLANET_PRESETS,
  ROSSBY_PRESETS,
  coriolisParameter,
  computeCirculationRegime,
  analyzeRossbyScale,
  simulateSphereParcel,
} from "../cw-physics.js";
import { createCoriolisVRScene, localVec3ToLatLon, TURNTABLE_POS, TURNTABLE_SHIFT } from "./cw-vr-scene.js";
import { createCoriolisVRHud, hitTestConsoleUV, hitTestPromptUV, VR_ROSSBY_PRESET_IDS } from "./cw-vr-hud.js";

export const VIEWPOINTS = Object.freeze([
  { id: "vp1", number: 1, label: "VP1 Desk", position: [0.0, 0.0, 0.36], yawDeg: 0 },
  { id: "vp2", number: 2, label: "VP2 Pole", position: [0.48 + TURNTABLE_SHIFT[0], 0.14, -0.56 + TURNTABLE_SHIFT[1]], yawDeg: 0 },
  { id: "vp3", number: 3, label: "VP3 Cells", position: [0.06, 0.12, 0.14], yawDeg: 0 },
]);

/** Map 1-based viewpoint number (1 | 2 | 3) cleanly to { number: 1..3, index: 0..2 }. */
export function normalizeViewpointNumber(vpNum) {
  const n = Math.trunc(Number(vpNum));
  const clamped = Number.isFinite(n) && n >= 1 && n <= VIEWPOINTS.length ? n : 1;
  return { number: clamped, index: clamped - 1 };
}

/** Pure helper: Recenter NEVER toggles seated/standing state (2SOC-P1-1). */
export function applyRecenterState(st) {
  return { ...st, seated: Boolean(st && st.seated), recenterCount: ((st && st.recenterCount) || 0) + 1 };
}

/** Pure helper: compute VR lab step completion & quiz score for teacher completion card. */
export function evaluateVrLabProgress(st) {
  const launched = Boolean(st && st.launchedInVr);
  const predicted = st && st.predictAnswer != null;
  const sinkDone = st && st.sinkCerAnswer != null;
  const stepsDone = (launched ? 1 : 0) + (predicted ? 1 : 0) + (sinkDone ? 1 : 0);
  const quizScore = (st && st.predictAnswer === "right" ? 1 : 0) + (st && st.sinkCerAnswer === "no" ? 1 : 0);
  const vrCompleted = stepsDone >= 3;
  return { stepsDone, quizScore, vrCompleted };
}

/** Zero-dependency procedural RoomEnvironment for PBR metallic reflections (2ANG). */
function createProceduralRoomEnvironment(THREE) {
  const envScene = new THREE.Scene();
  const geometry = new THREE.BoxGeometry();
  geometry.deleteAttribute("uv");
  const roomMaterial = new THREE.MeshStandardMaterial({ side: THREE.BackSide });
  const boxMaterial = new THREE.MeshStandardMaterial();
  const mainLight = new THREE.PointLight(0xffffff, 5.0, 28, 2);
  mainLight.position.set(0.418, 16.199, 0.3);
  envScene.add(mainLight);
  const room = new THREE.Mesh(geometry, roomMaterial);
  room.position.set(-0.757, 13.219, 0.717);
  room.scale.set(31.713, 28.305, 28.591);
  envScene.add(room);
  const boxes = [
    { pos: [-10.906, 2.009, 1.846], rot: [0, -0.195, 0], scale: [2.328, 7.905, 4.651] },
    { pos: [6.167, 0.857, 7.803], rot: [0, 0.561, 0], scale: [3.927, 6.285, 3.687] },
    { pos: [-2.193, -0.369, -5.547], rot: [0, 0.516, 0], scale: [3.875, 3.487, 2.986] },
  ];
  for (const b of boxes) {
    const m = new THREE.Mesh(geometry, boxMaterial);
    m.position.set(b.pos[0], b.pos[1], b.pos[2]);
    m.rotation.set(b.rot[0], b.rot[1], b.rot[2]);
    m.scale.set(b.scale[0], b.scale[1], b.scale[2]);
    envScene.add(m);
  }
  const areaLights = [
    { color: 0xffffff, intensity: 17, pos: [-16.116, 14.37, 8.208], scale: [0.1, 2.428, 2.739] },
    { color: 0xffd2a1, intensity: 50, pos: [-16.109, 18.021, -8.207], scale: [0.1, 2.425, 2.751] },
    { color: 0xaad4ff, intensity: 17, pos: [14.904, 12.198, -1.832], scale: [0.15, 4.265, 6.331] },
    { color: 0xffffff, intensity: 100, pos: [0.0, 20.0, 0.0], scale: [1.0, 0.1, 1.0] },
  ];
  const createdMats = [roomMaterial, boxMaterial];
  for (const al of areaLights) {
    const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(al.color).multiplyScalar(al.intensity) });
    createdMats.push(mat);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(al.pos[0], al.pos[1], al.pos[2]);
    mesh.scale.set(al.scale[0], al.scale[1], al.scale[2]);
    envScene.add(mesh);
  }
  return {
    scene: envScene,
    dispose() {
      geometry.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

export function detectCalmMode(search = typeof window !== "undefined" ? window.location.search : "") {
  const qs = new URLSearchParams(search);
  return qs.get("calm") === "1" || isReducedMotion();
}

export function initCoriolisVR({ enterBtn, enterBtnEl, xrsimBtn, stageEl, containerEl, statusEl } = {}) {
  const _enterBtn = enterBtn || enterBtnEl || document.getElementById("vrEnterBtn");
  const _xrsimBtn = xrsimBtn || document.getElementById("xrsimBtn");
  const _stageEl = document.getElementById("xrsimStage") || stageEl || containerEl;
  const _statusEl = statusEl || document.getElementById("vrStatus");
  const _canvasHost = document.getElementById("xrsimCanvasHost") || containerEl || _stageEl;
  const qs = new URLSearchParams(window.location.search);
  const isXrSim = qs.get("xrsim") === "1";
  const calmMode = detectCalmMode(window.location.search);

  let THREE = null;
  let renderer = null;
  let scene = null;
  let camera = null;
  let playerRig = null;
  let comfort = null;
  let vrSession = null;
  let vrInput = null;
  let diorama = null;
  let hud = null;
  let blinkQuad = null;
  let blinkStartMs = -1;
  const BLINK_DURATION_MS = 180;

  let active = false;
  let animTime = 0;
  let lastFrameMs = 0;
  let hoveredBtnId = null;
  let hoveredPromptId = null;
  let xrHeightDetected = false;
  let blinkCount = 0;
  let hapticCount = 0;
  let primaryBtnWas = [false, false];

  const state = {
    viewpoint: 1, // 1-based: 1 = VP1, 2 = VP2, 3 = VP3
    planet: "earth",
    planetName: "Earth (1x)",
    omegaRatio: 1.0,
    latDeg: JASPER_LAT_DEG,
    lonDeg: JASPER_LON_DEG,
    showGhost: true,
    pgfOn: false,
    consoleVisible: true,
    rossbyPreset: "sink",
    rossbyL: 0.3,
    rossby: 18400,
    rossbyVerdict: "NEGLIGIBLE",
    f: coriolisParameter(JASPER_LAT_DEG, OMEGA_EARTH),
    cells: 3,
    playing: !calmMode,
    seated: false,
    calm: calmMode,
    samples: [],
    discAngleRad: 0,
  };

  function recomputePhysics() {
    const preset =
      (Array.isArray(PLANET_PRESETS)
        ? PLANET_PRESETS.find((p) => p.id === state.planet)
        : PLANET_PRESETS[state.planet]) ||
      (Array.isArray(PLANET_PRESETS) ? PLANET_PRESETS[1] : PLANET_PRESETS.earth);
    state.planetName = preset.name;
    state.omegaRatio = preset.omegaRatio;
    const omega = preset.omegaRatio * OMEGA_EARTH;
    state.f = coriolisParameter(state.latDeg, omega);
    const regime = computeCirculationRegime(preset.omegaRatio);
    state.cells = regime.nCells;

    // Evaluate Jasper Rossby presets at Earth's OMEGA_EARTH so Sink stays Ro = 1.84e4 across planet switches
    const roPreset = ROSSBY_PRESETS.find((p) => p.id === state.rossbyPreset) || ROSSBY_PRESETS[0];
    state.rossbyL = roPreset.L;
    const roRes = analyzeRossbyScale({
      U: roPreset.U,
      L: roPreset.L,
      latDeg: Math.abs(state.latDeg) < 5 ? JASPER_LAT_DEG : state.latDeg,
      omega: OMEGA_EARTH,
    });
    state.rossby = roRes.Ro;
    state.rossbyVerdict = roRes.regime.code;

    state.samples = simulateSphereParcel({
      latDeg: state.latDeg,
      lonDeg: state.lonDeg,
      headingDeg: 0,
      v0: state.pgfOn ? 0 : 100,
      omega,
      pgx: state.pgfOn ? 1.8e-3 : 0,
      pgy: 0,
      dragK: state.pgfOn ? 3.0e-5 : 0,
      duration: 6 * 3600,
      dt: 60,
    });
  }

  function triggerBlink() {
    if (state.calm || !blinkQuad) return;
    blinkStartMs = performance.now();
    blinkCount++;
  }

  function pulseHaptic(handIdx = 0, intensity = 0.25, durationMs = 20) {
    if (state.calm) return false;
    hapticCount++;
    try {
      const session = renderer?.xr?.getSession?.();
      if (!session || !session.inputSources) return false;
      const sources = Array.from(session.inputSources);
      const src = sources[handIdx] || sources[0];
      const act = src?.gamepad?.hapticActuators?.[0];
      if (act && typeof act.pulse === "function") {
        act.pulse(intensity, durationMs);
        return true;
      }
    } catch {
      // Ignore if controller does not support haptics
    }
    return false;
  }

  function setStatus(msg) {
    if (_statusEl) _statusEl.textContent = msg;
  }

  async function ensureThree() {
    if (THREE) return THREE;
    THREE = await import("../../vendor/three/three.module.min.js");
    return THREE;
  }

  function toggleConsole(forceVal = null) {
    state.consoleVisible = typeof forceVal === "boolean" ? forceVal : !state.consoleVisible;
    if (hud) hud.consoleMesh.visible = state.consoleVisible;
    return state.consoleVisible;
  }

  function buildSceneAndRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(1);
    renderer.setSize((_canvasHost && _canvasHost.clientWidth) || 1280, (_canvasHost && _canvasHost.clientHeight) || 800, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = false;
    renderer.xr.enabled = true;
    if (_canvasHost) {
      _canvasHost.innerHTML = "";
      _canvasHost.appendChild(renderer.domElement);
    }

    scene = new THREE.Scene();
    scene.background = new THREE.Color(CW_VR_PALETTE.obsidian);

    // RoomEnvironment IBL via PMREMGenerator for brushed brass & machined steel PBR assets (2ANG)
    try {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const roomEnv = createProceduralRoomEnvironment(THREE);
      scene.environment = pmrem.fromScene(roomEnv.scene, 0.04).texture;
      scene.environmentIntensity = 0.75;
      roomEnv.dispose();
      pmrem.dispose();
    } catch {
      // Fallback safely if PMREM unavailable in headless software context
    }

    camera = new THREE.PerspectiveCamera(
      56,
      ((_canvasHost && _canvasHost.clientWidth) || 1280) / ((_canvasHost && _canvasHost.clientHeight) || 800),
      0.05,
      30
    );
    camera.position.set(0.05, 1.62, 1.05);

    // 180 ms fade-to-black blink quad attached to camera (Spec 5.2)
    blinkQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        color: 0x000000,
        transparent: true,
        opacity: 0,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
      })
    );
    blinkQuad.position.set(0, 0, -0.18);
    blinkQuad.renderOrder = 999;
    blinkQuad.visible = false;
    camera.add(blinkQuad);

    playerRig = new THREE.Group();
    playerRig.name = "CW_Player_Rig";
    playerRig.add(camera);
    scene.add(playerRig);

    comfort = createVRComfort({
      rig: playerRig,
      viewpoints: VIEWPOINTS,
      snapAngleDeg: 30,
      onBlink: (ev) => {
        if (!ev || ev.phase === "start") triggerBlink();
      },
    });

    diorama = createCoriolisVRScene(THREE, { includeTurntable: true, includePedestalRoom: true });
    scene.add(diorama.root);

    hud = createCoriolisVRHud(THREE);
    // Expanded cockpit arc (CW-1): zero overlap with globe (-0.38, 1.18, -1.25) or turntable (0.48, 1.02, -1.18)
    hud.consoleMesh.position.set(-1.30, 1.00, -0.78);
    hud.consoleMesh.rotation.set(-0.18, 0.56, 0);
    hud.consoleMesh.scale.setScalar(1.0);
    scene.add(hud.consoleMesh);

    hud.telemetryMesh.position.set(1.30, 1.38, -1.36);
    hud.telemetryMesh.rotation.set(0, -0.48, 0);
    hud.telemetryMesh.scale.setScalar(1.0);
    scene.add(hud.telemetryMesh);

    hud.promptMesh.position.set(-0.24, 2.02, -1.48);
    hud.promptMesh.rotation.set(0.12, 0, 0);
    hud.promptMesh.scale.setScalar(1.0);
    scene.add(hud.promptMesh);

    // Wire real Quest 3S VRInput callbacks (onSelectStart, onTogglePanel for B/Y, onThumbstick)
    vrInput = new VRInput(THREE, renderer, playerRig, {
      onConnect: (handIdx) => {
        if (vrInput && vrInput.ctrl && vrInput.ctrl[handIdx] && vrInput.ctrl[handIdx].ray) {
          vrInput.ctrl[handIdx].ray.visible = true;
        }
      },
      onSelectStart: (handIdx) => handleXRSelect(handIdx),
      onTogglePanel: () => toggleConsole(),
      onThumbstick: (_handIdx, stick) => {
        if (comfort && renderer?.xr?.isPresenting) {
          comfort.processThumbstick(stick.x, performance.now());
        }
      },
    });

    // Wire real Quest 3S VRSession lifecycle callbacks (onSessionStart / onSessionEnd)
    vrSession = createVRSession({
      renderer,
      onSessionStart: () => {
        active = true;
        xrHeightDetected = false;
        if (_stageEl) _stageEl.hidden = false;
        setStatus("WebXR session active (Quest 3S stationary diorama)");
        renderer.setAnimationLoop(renderFrame);
      },
      onSessionEnd: () => {
        active = false;
        renderer.setAnimationLoop(null);
        if (!isXrSim && _stageEl) _stageEl.hidden = true;
        setStatus("Exited VR");
      },
    });

    // Desktop click fallback inside ?xrsim=1 preview
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    renderer.domElement.addEventListener("pointerdown", (ev) => {
      if (!active || renderer.xr.isPresenting) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      const hits = raycaster.intersectObjects([hud.consoleMesh, hud.promptMesh, diorama.globeMesh], false);
      if (hits.length > 0) handleHit(hits[0], 0);
    });
  }

  function syncLabProgress() {
    const p = evaluateVrLabProgress(state);
    state.stepsDone = p.stepsDone;
    state.quizScore = p.quizScore;
    state.vrCompleted = p.vrCompleted;
  }

  function recenter() {
    // 2SOC-P1-1: Recenter ONLY recenters position/yaw; NEVER toggles seated/standing
    const next = applyRecenterState(state);
    state.recenterCount = next.recenterCount;
    if (playerRig) {
      playerRig.position.x = 0;
      playerRig.position.z = 0;
      playerRig.rotation.y = 0;
    }
    if (comfort) {
      comfort.setHeightOffset(state.seated ? -0.15 : 0);
    }
    triggerBlink();
    if (hud) hud.renderConsole(state, hoveredBtnId);
  }

  function handlePromptButton(btnId, handIdx = 0) {
    pulseHaptic(handIdx, 0.25, 20);
    if (btnId === "start_lab") {
      state.vrStarted = true;
    } else if (btnId === "launch_now") {
      state.vrStarted = true;
      state.launchedInVr = true;
      animTime = 0;
      state.playing = true;
    } else if (btnId === "pred_right" || btnId === "pred_left" || btnId === "pred_none") {
      state.vrStarted = true;
      state.predictAnswer = btnId.replace("pred_", "");
      state.launchedInVr = true;
      animTime = 0;
      state.playing = true;
    } else if (btnId === "check_sink") {
      state.vrStarted = true;
      state.rossbyPreset = "sink";
      recomputePhysics();
    } else if (btnId === "cer_no" || btnId === "cer_yes") {
      state.vrStarted = true;
      state.sinkCerAnswer = btnId === "cer_no" ? "no" : "yes";
    } else if (btnId === "review_lab") {
      state.reviewingPrompt = true;
    } else if (btnId === "reset_lab") {
      state.predictAnswer = null;
      state.sinkCerAnswer = null;
      state.launchedInVr = false;
      state.reviewingPrompt = false;
    }
    syncLabProgress();
    if (hud) {
      hud.renderPrompt(state, hoveredPromptId);
      hud.renderConsole(state, hoveredBtnId);
      hud.renderTelemetry(state, performance.now() + 200);
    }
  }

  function handleConsoleButton(btnId, handIdx = 0) {
    pulseHaptic(handIdx, 0.25, 20);
    if (btnId === "vp1") setViewpoint(1);
    else if (btnId === "vp2") setViewpoint(2);
    else if (btnId === "vp3") setViewpoint(3);
    else if (btnId === "ghost") state.showGhost = !state.showGhost;
    else if (btnId === "venus") setPlanet("venus");
    else if (btnId === "earth") setPlanet("earth");
    else if (btnId === "jupiter") setPlanet("jupiter");
    else if (btnId === "pgf") {
      state.pgfOn = !state.pgfOn;
      recomputePhysics();
      animTime = 0;
    } else if (btnId === "ro_next") {
      const idx = VR_ROSSBY_PRESET_IDS.indexOf(state.rossbyPreset);
      const nextId = VR_ROSSBY_PRESET_IDS[(idx + 1) % VR_ROSSBY_PRESET_IDS.length];
      state.rossbyPreset = nextId;
      recomputePhysics();
    } else if (btnId === "recenter") {
      recenter();
    } else if (btnId === "play") {
      state.playing = !state.playing;
    } else if (btnId === "reset") {
      // Reset NEVER toggles state.seated!
      state.latDeg = JASPER_LAT_DEG;
      state.lonDeg = JASPER_LON_DEG;
      state.pgfOn = false;
      state.showGhost = true;
      setPlanet("earth");
      setViewpoint(1);
      animTime = 0;
    }
    if (hud) {
      hud.renderConsole(state, hoveredBtnId);
      hud.renderTelemetry(state, performance.now() + 200);
    }
  }

  function setPlanet(planetId) {
    state.planet = planetId;
    recomputePhysics();
    if (diorama) {
      diorama.setPlanet(planetId);
      diorama.updateCirculationVisuals(state.omegaRatio, animTime);
    }
  }

  /**
   * Switch to 1-based viewpoint number: 1 (VP1 Tabletop), 2 (VP2 Polar Turntable), 3 (VP3 Cells).
   */
  function setViewpoint(vpNum) {
    const { number, index } = normalizeViewpointNumber(vpNum);
    state.viewpoint = number;

    if (renderer && renderer.xr && renderer.xr.isPresenting) {
      if (comfort) comfort.setViewpoint(VIEWPOINTS[index].id, { blink: !state.calm });
      if (hud) {
        hud.telemetryMesh.visible = true;
        hud.consoleMesh.visible = state.consoleVisible;
      }
      return;
    }

    // In ?xrsim=1 desktop preview: reset playerRig to [0,0,0] BEFORE setting camera pose (no double-offset!)
    if (playerRig) {
      playerRig.position.set(0, 0, 0);
      playerRig.rotation.set(0, 0, 0);
    }
    triggerBlink();

    if (camera) {
      if (number === 1) {
        // VP1: Expanded cockpit arc (CW-1) - zero overlap between Console, Globe, Turntable, Telemetry, Prompt
        camera.position.set(0.04, 1.50, 1.42);
        camera.lookAt(0.04, 1.30, -1.25);
        if (hud) {
          hud.telemetryMesh.position.set(1.30, 1.38, -1.36);
          hud.telemetryMesh.rotation.set(0, -0.48, 0);
          hud.telemetryMesh.visible = true;
          hud.consoleMesh.visible = state.consoleVisible;
          hud.promptMesh.visible = true;
        }
      } else if (number === 2) {
        // VP2: Clean top-down view of Flat Polar Turntable showing full straight vs curved trails (NH right / SH left)
        camera.position.set(TURNTABLE_POS[0], 1.80, -0.78 + TURNTABLE_SHIFT[1]);
        camera.lookAt(TURNTABLE_POS[0], 1.02, TURNTABLE_POS[2]);
        if (animTime < 1.2) animTime = 2.4;
        if (hud) {
          hud.telemetryMesh.visible = false;
          hud.consoleMesh.visible = false;
          hud.promptMesh.visible = false;
        }
      } else {
        // VP3: 3D Meridional Cutaway Cells on left + full Telemetry Board clear to the right
        camera.position.set(0.24, 1.44, 0.48);
        camera.lookAt(0.18, 1.34, -1.35);
        if (hud) {
          hud.telemetryMesh.position.set(1.02, 1.62, -1.62);
          hud.telemetryMesh.rotation.set(0, -0.35, 0);
          hud.telemetryMesh.visible = true;
          hud.consoleMesh.visible = false;
          hud.promptMesh.visible = false;
        }
      }
    }
  }

  function handleHit(hit, handIdx = 0) {
    if (!hit) return;
    if (hit.object === hud.consoleMesh && hit.uv) {
      const btn = hitTestConsoleUV(hit.uv.x, hit.uv.y);
      if (btn) handleConsoleButton(btn.id, handIdx);
      return;
    }
    if (hit.object === hud.promptMesh && hit.uv) {
      const btn = hitTestPromptUV(hit.uv.x, hit.uv.y, state);
      if (btn) handlePromptButton(btn.id, handIdx);
      return;
    }
    if (hit.object === diorama.globeMesh) {
      const localPt = diorama.globeMesh.worldToLocal(hit.point.clone());
      const { latDeg, lonDeg } = localVec3ToLatLon(localPt);
      state.latDeg = Math.max(-85, Math.min(85, latDeg));
      state.lonDeg = lonDeg;
      state.vrStarted = true;
      state.launchedInVr = true;
      syncLabProgress();
      recomputePhysics();
      animTime = 0;
      pulseHaptic(handIdx, 0.25, 20);
      if (hud) {
        hud.renderPrompt(state, hoveredPromptId);
        hud.renderTelemetry(state, performance.now() + 200);
      }
    }
  }

  function handleXRSelect(handIndex = 0) {
    if (!vrInput || !hud || !diorama) return;
    const targets = [diorama.globeMesh];
    if (hud.consoleMesh.visible) targets.unshift(hud.consoleMesh);
    if (hud.promptMesh.visible) targets.unshift(hud.promptMesh);
    const ray = vrInput.rayOf(handIndex);
    const hits = ray ? vrInput.hitTest(ray, targets) : [];
    if (hits && hits.length > 0) handleHit(hits[0], handIndex);
  }

  function renderFrame(nowMs) {
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 1 / 72;
    lastFrameMs = nowMs;

    // Auto seated/standing detection on first valid tracked XR pose (Spec 5.2)
    if (renderer?.xr?.isPresenting && !xrHeightDetected) {
      const xrCam = renderer.xr.getCamera(camera);
      const camY = xrCam?.position?.y || 0;
      if (camY > 0.3) {
        xrHeightDetected = true;
        state.seated = camY < 1.32;
        if (comfort) comfort.setHeightOffset(state.seated ? -0.15 : 0);
        if (hud) hud.renderConsole(state, hoveredBtnId);
      }
    }

    // Update 180 ms fade-to-black blink quad
    if (blinkQuad && blinkStartMs >= 0) {
      const elapsed = nowMs - blinkStartMs;
      if (elapsed >= BLINK_DURATION_MS) {
        blinkQuad.visible = false;
        blinkQuad.material.opacity = 0;
        blinkStartMs = -1;
      } else {
        const half = BLINK_DURATION_MS * 0.5;
        const alpha = elapsed < half ? elapsed / half : 1 - (elapsed - half) / half;
        blinkQuad.visible = true;
        blinkQuad.material.opacity = Math.max(0, Math.min(0.92, alpha));
      }
    }

    if (state.playing) {
      const speedMul = state.calm ? 0.35 : 1.0;
      animTime += dt * speedMul;
    }

    // Update parcel trails in disc-fixed rotating frame (NH right / SH left, heads coincide)
    const progress = (animTime * 0.22) % 1;
    const sync = diorama.updateParcelTrails(state.samples, progress, {
      showGhost: state.showGhost,
      omegaRatio: state.omegaRatio,
      lat0Deg: state.latDeg,
    });
    state.discAngleRad = sync.discAngleRad;
    diorama.globeSpinGroup.rotation.y = sync.globeAngleRad;

    // Update shafted wind arrows & 3D meridional closed cell loops
    diorama.updateCirculationVisuals(state.omegaRatio, animTime * 0.5);

    // Poll VR input, hover, and A/X primary button (index 4) for Recenter
    if (vrInput && renderer.xr.isPresenting) {
      vrInput.update(dt);
      // Local CC-1 fix: keep hand-tracking aim ray visible whenever input source is connected
      if (vrInput.ctrl) {
        for (const st of vrInput.ctrl) {
          if (st && st.source && st.ray) st.ray.visible = true;
        }
      }
      let newHover = null;
      if (hud.consoleMesh.visible) {
        for (const hIdx of [0, 1]) {
          const ray = vrInput.rayOf(hIdx);
          const hits = ray ? vrInput.hitTest(ray, [hud.consoleMesh]) : [];
          if (hits && hits[0] && hits[0].uv) {
            const btn = hitTestConsoleUV(hits[0].uv.x, hits[0].uv.y);
            if (btn) {
              newHover = btn.id;
              break;
            }
          }
        }
      }
      if (newHover !== hoveredBtnId) {
        hoveredBtnId = newHover;
        hud.renderConsole(state, hoveredBtnId);
      }

      const session = renderer.xr.getSession();
      if (session && session.inputSources) {
        const srcs = Array.from(session.inputSources);
        for (let i = 0; i < Math.min(2, srcs.length); i++) {
          const gp = srcs[i]?.gamepad;
          const aPressed = !!(gp?.buttons?.[4]?.pressed);
          if (aPressed && !primaryBtnWas[i]) {
            recenter();
            pulseHaptic(i, 0.25, 20);
          }
          primaryBtnWas[i] = aPressed;
        }
      }
    }

    hud.renderConsole(state, hoveredBtnId);
    hud.renderPrompt(state, hoveredPromptId);
    hud.renderTelemetry(state, nowMs);
    renderer.render(scene, camera);
  }

  async function startPreviewMode() {
    await ensureThree();
    buildSceneAndRenderer();
    recomputePhysics();
    diorama.setPlanet(state.planet);
    diorama.updateCirculationVisuals(state.omegaRatio, 0);
    setViewpoint(1);
    active = true;
    if (typeof document !== "undefined" && document.body) document.body.classList.add("is-xrsim");
    if (_stageEl) _stageEl.hidden = false;
    setStatus("VR Preview (?xrsim=1) active - Stationary Quest 3S Diorama");
    renderFrame(performance.now());
    renderer.setAnimationLoop(renderFrame);
  }

  async function startWebXR() {
    await ensureThree();
    buildSceneAndRenderer();
    recomputePhysics();
    diorama.setPlanet(state.planet);
    diorama.updateCirculationVisuals(state.omegaRatio, 0);
    setViewpoint(1);
    await vrSession.enterVR();
  }

  function stopPreviewMode() {
    active = false;
    if (typeof document !== "undefined" && document.body) document.body.classList.remove("is-xrsim");
    if (renderer) renderer.setAnimationLoop(null);
    if (_stageEl) _stageEl.hidden = true;
    setStatus("Desktop Mode");
  }

  // Expose QA verification harness on window.__POPBOARD_XRSIM__ ONLY when ?xrsim=1 is active (Spec 5.6)
  if (isXrSim) {
    window.__POPBOARD_XRSIM__ = {
      isActive: () => active,
      startPreview: startPreviewMode,
      stopPreview: stopPreviewMode,
      toggleConsole,
      recenter,
      pressConsoleButton: (btnId) => {
        handleConsoleButton(btnId, 0);
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      pressPromptButton: (btnId) => {
        handlePromptButton(btnId, 0);
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      getAssetsLoaded: () => (diorama && diorama.getAssetsLoaded ? diorama.getAssetsLoaded() : null),
      setViewpoint: (vpNum) => {
        setViewpoint(vpNum);
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      setPlanetPreset: (p) => {
        setPlanet(p);
        if (hud) {
          hud.renderConsole(state, hoveredBtnId);
          hud.renderTelemetry(state, performance.now() + 200);
        }
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      setRossbyPreset: (id) => {
        state.rossbyPreset = id;
        recomputePhysics();
        if (hud) {
          hud.renderConsole(state, hoveredBtnId);
          hud.renderTelemetry(state, performance.now() + 200);
        }
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      pressConsoleButton: (btnId) => {
        handleConsoleButton(btnId, 0);
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      recenter: (toggle = true) => {
        recenter(toggle);
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      launchParcel: (latOrOpts = JASPER_LAT_DEG, lonArg = JASPER_LON_DEG) => {
        if (typeof latOrOpts === "object" && latOrOpts !== null) {
          state.latDeg = Number.isFinite(latOrOpts.latDeg) ? latOrOpts.latDeg : JASPER_LAT_DEG;
          state.lonDeg = Number.isFinite(latOrOpts.lonDeg) ? latOrOpts.lonDeg : JASPER_LON_DEG;
        } else {
          state.latDeg = latOrOpts;
          state.lonDeg = lonArg;
        }
        recomputePhysics();
        animTime = 2.4;
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      snapTurn: (dir = 1) => {
        if (comfort) comfort.snapTurn(dir);
        if (renderer && scene && camera) renderFrame(performance.now() + 200);
      },
      getState: () => {
        const calls = renderer ? renderer.info.render.calls : 0;
        const tris = renderer ? renderer.info.render.triangles : 0;
        return {
          ...state,
          drawCalls: calls,
          triangles: tris,
          samplesCount: state.samples.length,
          playerYawDeg: comfort ? comfort.yawDeg : 0,
          cameraRotatesWithPlanet: false,
          turntableRotationY: diorama ? diorama.turntableSpinGroup.rotation.y : 0,
          consoleScale: hud ? hud.consoleMesh.scale.x : 1,
          telemetryScale: hud ? hud.telemetryMesh.scale.x : 1,
          blinkCount,
          hapticCount,
          hudRedraws: hud ? hud.getRedrawStats() : null,
          renderInfo: renderer ? { calls, triangles: tris } : null,
        };
      },
    };
  }

  if (_enterBtn) {
    _enterBtn.addEventListener("click", () => {
      startWebXR().catch((err) => {
        setStatus("WebXR unavailable on this device (" + (err?.message || "no headset") + ") - opening VR Preview");
        startPreviewMode();
      });
    });
  }
  if (_xrsimBtn) {
    _xrsimBtn.addEventListener("click", () => {
      if (active) stopPreviewMode();
      else startPreviewMode();
    });
  }

  if (isXrSim) {
    startPreviewMode();
  }

  return { startWebXR, startPreviewMode, stopPreviewMode, toggleConsole };
}
