// Orbit Lab Meta Quest 3S WebXR layer.
// Uses vendored Three.js r170 and public/shared/vr-kit/.
// Leaves the flat desktop Orbit Lab page behavior untouched.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  createVRButton,
  VRInput,
  createVRPanel,
  createVRComfort,
  isReducedMotion,
  OKABE_ITO,
  OKABE_ITO_HEX,
  hexToInt,
} from "../../shared/vr-kit/index.js";
import { loadOrbitData } from "../ol-model.js";
import {
  ORBIT_LAB_DIORAMA,
  ORBIT_LAB_DISCLAIMERS,
  ORBIT_LAB_VIEWPOINTS,
  ORBIT_LAB_COLORS,
  createOrbitLabVRState,
} from "./ol-vr-state.js";

function formatPeriod(row) {
  if (!row) return "-";
  if (row.periodDays >= 2) return row.periodDays.toFixed(2) + " d";
  if (row.periodHours >= 2) return row.periodHours.toFixed(2) + " h";
  return row.periodMin.toFixed(2) + " min";
}

function makeArrowGroup(colorHex, length = 0.14) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, length * 0.72, 10), mat);
  shaft.position.y = length * 0.36;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.014, length * 0.28, 12), mat);
  head.position.y = length * 0.86;
  group.add(shaft, head);
  return group;
}

async function initOrbitLabVR() {
  const searchParams = new URLSearchParams(globalThis.location ? globalThis.location.search : "");
  const xrSim = searchParams.get("xrsim") === "1";
  const calmMode = searchParams.get("calm") === "1" || isReducedMotion();
  const presetParam = searchParams.get("preset") || "l5-s8";

  const { orbits, lessons } = await loadOrbitData();
  const ctrl = createOrbitLabVRState(orbits, lessons, presetParam);
  if (calmMode) ctrl.state.paused = true;

  // Dedicated WebXR canvas and renderer (created lazily on XR enter or xrsim).
  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let diorama = null;
  let vrInput = null;
  let comfort = null;
  let consolePanel = null;
  let boardPanel = null;
  let sessionCtrl = null;
  let earthMesh = null;
  let cannonMesh = null;
  let projectileMesh = null;
  let pathLine = null;
  let gArrow = null;
  let vArrow = null;
  let scaleGroup = null;
  let moonRulerGroup = null;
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

  function updateHUD() {
    if (!consolePanel || !boardPanel) return;
    const snap = ctrl.snapshot();
    const cfg = ctrl.config;
    const spdStr = Math.round(snap.launchSpeedMs).toLocaleString() + " m/s";

    consolePanel.setReadouts([
      { label: "Launch speed", value: spdStr },
      { label: "Result", value: snap.resultBadge.label },
      { label: "Scale note", value: snap.mode === "cannon" ? ORBIT_LAB_DISCLAIMERS.mountain : ORBIT_LAB_DISCLAIMERS.scale },
    ]);

    const shotBtns = cfg.shots.slice(0, 4).map((s) => ({
      id: s.id,
      label: s.label,
      active: Math.abs(snap.launchSpeedMs - s.speedMs) < 5,
    }));
    if (cfg.shots.length >= 5) {
      shotBtns.push({
        id: cfg.shots[4].id,
        label: cfg.hideCircularSpeedLabel ? "Shot 5" : cfg.shots[4].label,
        active: Math.abs(snap.launchSpeedMs - cfg.shots[4].speedMs) < 5,
      });
    }

    consolePanel.setButtons([
      { id: "fire", label: "Fire Cannon", active: true },
      { id: "speed-down", label: "Speed -" },
      { id: "speed-up", label: "Speed +" },
      { id: "cycle-view", label: "View: " + snap.viewpointId },
      ...shotBtns,
      { id: "toggle-seated", label: snap.seated ? "Height: Seated" : "Height: Standing" },
      { id: "toggle-pause", label: snap.paused ? "Play" : "Pause" },
    ]);

    const row = snap.bodyTelemetry;
    const showNums = snap.showReadouts;
    boardPanel.setReadouts([
      { label: "Body", value: row.label + " (" + Math.round(row.altKm).toLocaleString() + " km)" },
      { label: "Gravity g", value: showNums ? row.gNkg.toFixed(3) + " N/kg" : "Hidden (toggle below)" },
      { label: "Period T", value: showNums ? formatPeriod(row) : "Hidden (toggle below)" },
      { label: "Prompt", value: "Which shot never lands? What keeps it from landing?" },
    ]);

    boardPanel.setButtons([
      { id: "body-ISS", label: "ISS (400 km)", active: snap.selectedBody === "ISS" },
      { id: "body-GPS", label: "GPS (typical)", active: snap.selectedBody === "GPS" },
      { id: "body-GEO", label: "GEO (35,765 km)", active: snap.selectedBody === "GEO" },
      { id: "toggle-readouts", label: showNums ? "Hide g and T" : "Show g and T" },
      { id: "check-got-it", label: "Got It", active: snap.selfCheck === "got-it" },
      { id: "check-getting", label: "Getting There", active: snap.selfCheck === "getting-there" },
      { id: "check-stuck", label: "Got Stuck", active: snap.selfCheck === "got-stuck" },
    ]);

    consolePanel.render();
    boardPanel.render();
    hudDirty = false;
  }

  function rebuildTrajectoryMesh() {
    if (!diorama) return;
    if (pathLine) {
      diorama.remove(pathLine);
      pathLine.geometry.dispose();
      pathLine.material.dispose();
      pathLine = null;
    }
    const fly = ctrl.state.lastFlight;
    if (!fly || !fly.points || fly.points.length < 2) return;

    const rVis = ORBIT_LAB_DIORAMA.cannonEarthRadiusM;
    const scale = rVis / ctrl.config.R;
    const pts = fly.points.map((p) => new THREE.Vector3(p.x * scale, p.y * scale, p.z * scale));
    const geom = new THREE.BufferGeometry().setFromPoints(pts);

    const isEscape = fly.kind === "escape";
    const isClosed = fly.kind === "circular" || fly.kind === "orbit";
    const color = isEscape
      ? hexToInt(ORBIT_LAB_COLORS.escapeOrbit)
      : isClosed
        ? hexToInt(ORBIT_LAB_COLORS.closedOrbit)
        : hexToInt(ORBIT_LAB_COLORS.suborbitalLob);

    if (isEscape) {
      const mat = new THREE.LineDashedMaterial({ color, dashSize: 0.03, gapSize: 0.02 });
      pathLine = new THREE.Line(geom, mat);
      pathLine.computeLineDistances();
    } else {
      const mat = new THREE.LineBasicMaterial({ color });
      pathLine = new THREE.Line(geom, mat);
    }
    diorama.add(pathLine);
  }

  function applyDioramaPose() {
    if (!diorama) return;
    const center = ctrl.getDioramaCenter();
    diorama.position.set(center[0], center[1], center[2]);
    const vp = ORBIT_LAB_VIEWPOINTS.find((v) => v.id === ctrl.state.viewpointId);
    diorama.rotation.x = vp ? vp.dioramaTiltRad : 0;

    const isScale = ctrl.state.mode === "scale";
    if (cannonMesh) cannonMesh.visible = !isScale;
    if (projectileMesh) projectileMesh.visible = !isScale;
    if (pathLine) pathLine.visible = !isScale;
    if (scaleGroup) scaleGroup.visible = isScale;
    if (moonRulerGroup) moonRulerGroup.visible = isScale && ctrl.state.viewpointId === "scale-far";

    if (earthMesh) {
      const targetR = !isScale
        ? ORBIT_LAB_DIORAMA.cannonEarthRadiusM
        : ctrl.state.viewpointId === "scale-far"
          ? ORBIT_LAB_DIORAMA.scaleFarEarthRadiusM
          : ORBIT_LAB_DIORAMA.scaleNearEarthRadiusM;
      const ratio = targetR / ORBIT_LAB_DIORAMA.cannonEarthRadiusM;
      earthMesh.scale.setScalar(ratio);
    }
  }

  function handlePanelAction(id) {
    if (id === "fire") {
      ctrl.fire();
      rebuildTrajectoryMesh();
    } else if (id === "speed-up") {
      ctrl.stepSpeed(1);
    } else if (id === "speed-down") {
      ctrl.stepSpeed(-1);
    } else if (id === "cycle-view") {
      ctrl.cycleViewpoint();
      triggerFade(ORBIT_LAB_DIORAMA.fadeBlinkMs);
      applyDioramaPose();
    } else if (id === "toggle-seated") {
      ctrl.toggleSeated();
      applyDioramaPose();
    } else if (id === "toggle-pause") {
      ctrl.state.paused = !ctrl.state.paused;
    } else if (id === "toggle-readouts") {
      ctrl.toggleReadouts();
    } else if (id.startsWith("body-")) {
      ctrl.selectBody(id.slice(5));
    } else if (id === "check-got-it") {
      ctrl.setSelfCheck("got-it");
    } else if (id === "check-getting") {
      ctrl.setSelfCheck("getting-there");
    } else if (id === "check-stuck") {
      ctrl.setSelfCheck("got-stuck");
    } else {
      const shot = ctrl.config.shots.find((s) => s.id === id);
      if (shot) {
        ctrl.fire(shot.speedMs);
        rebuildTrajectoryMesh();
      }
    }
    hudDirty = true;
  }

  function buildScene() {
    if (renderer) return;
    const canvas = document.createElement("canvas");
    canvas.id = "ol-vr-canvas";
    canvas.style.display = "none";
    document.body.appendChild(canvas);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = false;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(hexToInt(ORBIT_LAB_COLORS.spaceBg));

    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 50);
    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    // Three-point quest lighting rig (no shadows for 72 Hz budget).
    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0b1220, 0.65));
    const keyLight = new THREE.DirectionalLight(0xfff3d6, 1.35);
    keyLight.position.set(2.2, 2.6, 1.5);
    scene.add(keyLight);

    // Comfort fade overlay sphere attached to camera.
    const fadeMat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0,
      side: THREE.BackSide,
      depthTest: false,
    });
    fadeOverlay = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8), fadeMat);
    fadeOverlay.renderOrder = 999;
    camera.add(fadeOverlay);

    // Tabletop diorama centered within 1.4 m bubble.
    diorama = new THREE.Group();
    scene.add(diorama);

    // Matte Earth + subtle Fresnel atmosphere rim.
    const earthGeom = new THREE.SphereGeometry(ORBIT_LAB_DIORAMA.cannonEarthRadiusM, 36, 24);
    const earthMat = new THREE.MeshStandardMaterial({
      color: 0x2563eb,
      roughness: 0.88,
      metalness: 0.04,
    });
    earthMesh = new THREE.Mesh(earthGeom, earthMat);
    const atmoMesh = new THREE.Mesh(
      new THREE.SphereGeometry(ORBIT_LAB_DIORAMA.cannonEarthRadiusM * 1.03, 32, 20),
      new THREE.MeshBasicMaterial({
        color: hexToInt(ORBIT_LAB_COLORS.atmosphereRim),
        transparent: true,
        opacity: 0.22,
        side: THREE.BackSide,
      })
    );
    earthMesh.add(atmoMesh);
    diorama.add(earthMesh);

    // Schematic mountain + cannon on +X edge.
    cannonMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.025, 0.05, 12),
      new THREE.MeshStandardMaterial({ color: hexToInt("#E6B84C"), roughness: 0.6 })
    );
    cannonMesh.position.set(ORBIT_LAB_DIORAMA.cannonEarthRadiusM + 0.015, 0, 0);
    cannonMesh.rotation.z = -Math.PI / 2;
    diorama.add(cannonMesh);

    // Projectile + gravity (amber, inward) + velocity (cyan, tangent) arrows.
    projectileMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.016, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, emissive: 0x38bdf8, emissiveIntensity: 0.35 })
    );
    projectileMesh.position.set(ORBIT_LAB_DIORAMA.cannonEarthRadiusM + 0.02, 0, 0);
    gArrow = makeArrowGroup(hexToInt(ORBIT_LAB_COLORS.gravityVector), 0.11);
    vArrow = makeArrowGroup(hexToInt(ORBIT_LAB_COLORS.velocityVector), 0.12);
    projectileMesh.add(gArrow, vArrow);
    diorama.add(projectileMesh);

    // Altitude reference rings (ISS, Hubble, GPS, GEO) in Brass Gold.
    scaleGroup = new THREE.Group();
    const ringMat = new THREE.MeshBasicMaterial({
      color: hexToInt(ORBIT_LAB_COLORS.altitudeRing),
      side: THREE.DoubleSide,
    });
    for (const r of [0.319, 0.323, 0.375, 0.595]) {
      const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.003, r + 0.003, 64), ringMat);
      ring.rotation.x = Math.PI / 2;
      scaleGroup.add(ring);
    }
    scaleGroup.visible = false;
    diorama.add(scaleGroup);

    // Compressed Moon distance ruler within 1.4 m bubble.
    moonRulerGroup = new THREE.Group();
    const rulerBar = new THREE.Mesh(
      new THREE.BoxGeometry(0.95, 0.008, 0.02),
      new THREE.MeshBasicMaterial({ color: OKABE_ITO_HEX.skyBlue })
    );
    rulerBar.position.set(0, -0.18, -0.35);
    const moonDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 16, 12),
      new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.9 })
    );
    moonDot.position.set(0.46, -0.18, -0.35);
    moonRulerGroup.add(rulerBar, moonDot);
    moonRulerGroup.visible = false;
    diorama.add(moonRulerGroup);

    // World-space CanvasTexture panels (>= 56 px text, >= 112 px buttons).
    consolePanel = createVRPanel({
      title: "Orbit Lab: Newton's Cannon",
      width: 1024,
      height: 768,
      worldWidth: 0.62,
      fontPx: 56,
      titleFontPx: 72,
      buttonHeight: 112,
      columns: 2,
      THREE,
    });
    consolePanel.mesh.position.set(0.48, 0.92, -0.78);
    consolePanel.mesh.rotation.set(-0.35, -0.35, 0);
    scene.add(consolePanel.mesh);

    boardPanel = createVRPanel({
      title: "Telemetry & Lab Prompt",
      width: 1024,
      height: 768,
      worldWidth: 0.78,
      fontPx: 56,
      titleFontPx: 68,
      buttonHeight: 112,
      columns: 2,
      THREE,
    });
    boardPanel.mesh.position.set(0, 1.45, -1.35);
    scene.add(boardPanel.mesh);

    comfort = createVRComfort({
      snapAngleDeg: ORBIT_LAB_DIORAMA.snapTurnDeg,
      viewpoints: ORBIT_LAB_VIEWPOINTS,
      initialViewpointId: ctrl.state.viewpointId,
      rig,
      onSnapTurn: () => triggerFade(ORBIT_LAB_DIORAMA.snapVignetteMs),
      onViewpointChange: () => triggerFade(ORBIT_LAB_DIORAMA.fadeBlinkMs),
    });

    applyDioramaPose();
    updateHUD();
  }

  function buildControllerRig() {
    if (!renderer || !scene) return;
    if (vrInput) return;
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
    if (vrInput) {
      vrInput.update(1 / 72);
      if (comfort && vrInput.getAxes) {
        const rightAxes = vrInput.getAxes(1);
        if (rightAxes && Number.isFinite(rightAxes.x)) {
          comfort.processThumbstick(rightAxes.x, timeMs);
        }
      }
    }

    // Comfort vignette / blink fade update.
    if (fadeOverlay && fadeAlpha > 0) {
      const elapsed = timeMs - fadeStartMs;
      const t = Math.min(1, elapsed / Math.max(1, fadeDurationMs));
      fadeAlpha = 0.85 * (1 - t);
      fadeOverlay.material.opacity = fadeAlpha;
    }

    // Animate projectile along sampled path.
    const fly = ctrl.state.lastFlight;
    if (fly && fly.points && fly.points.length > 1 && !ctrl.state.paused && projectileMesh) {
      ctrl.state.progress = (ctrl.state.progress + 0.004) % 1;
      const idx = Math.floor(ctrl.state.progress * (fly.points.length - 1));
      const p = fly.points[idx];
      const nextP = fly.points[Math.min(idx + 1, fly.points.length - 1)];
      const scale = ORBIT_LAB_DIORAMA.cannonEarthRadiusM / ctrl.config.R;
      projectileMesh.position.set(p.x * scale, p.y * scale, p.z * scale);

      // Inward gravity arrow pointing toward Earth center (0,0,0).
      if (gArrow) {
        const toCenter = new THREE.Vector3(-p.x, -p.y, -p.z).normalize();
        gArrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toCenter);
      }
      // Tangent velocity arrow.
      if (vArrow) {
        const vel = new THREE.Vector3(nextP.x - p.x, nextP.y - p.y, nextP.z - p.z);
        if (vel.lengthSq() > 1e-12) {
          vel.normalize();
          vArrow.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), vel);
        }
      }
    }

    if (hudDirty) updateHUD();
    renderer.render(scene, camera);
  }

  // Create session controller using vr-kit (builds controller rig strictly BEFORE setSession).
  const host = document.querySelector(".hud-extra") || document.querySelector("header.hud") || document.body;
  const dummyRenderer = { xr: { enabled: false } };
  sessionCtrl = {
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

  // Expose QA test hook mirroring PopBoard Seasons VR conventions.
  globalThis.__olVR = {
    controller: ctrl,
    snapshot: () => ctrl.snapshot(),
    press: (id) => handlePanelAction(id),
    budget: () => ({
      drawCalls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      maxDrawCallsPerEye: ORBIT_LAB_DIORAMA.maxDrawCallsPerEye,
      shadowMapEnabled: renderer ? renderer.shadowMap.enabled : false,
    }),
    ready: vrBtn.ready,
  };
}

if (typeof document !== "undefined") {
  initOrbitLabVR().catch((err) => {
    console.warn("Orbit Lab VR init skipped:", err);
  });
}
