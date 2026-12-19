// Kepler and Circles Meta Quest 3S WebXR layer.
// Uses vendored Three.js r170 and public/shared/vr-kit/.
// Implements Kepler's 2nd Law equal-area wedges (M = E - e sin E) around the occupied focus
// and strictly zero outward (centrifugal) force arrows.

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
import { loadKeplerData, ellipsePoints } from "../kc-model.js";
import {
  KEPLER_DIORAMA,
  KEPLER_VIEWPOINTS,
  KEPLER_DISCLAIMERS,
  KEPLER_COLORS,
  orbitalPositionAtMeanAnomaly,
  computeEqualAreaWedges,
  computeCircularMotionVectors,
  computeReleasedTrajectory,
  createKeplerVRState,
} from "./kc-vr-math.js";

function makeVectorArrow(colorHex, length = 0.14) {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.35,
    roughness: 0.5,
  });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, length * 0.7, 10), mat);
  shaft.position.y = length * 0.35;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.015, length * 0.3, 12), mat);
  head.position.y = length * 0.85;
  group.add(shaft, head);
  return group;
}

async function initKeplerVR() {
  const searchParams = new URLSearchParams(globalThis.location ? globalThis.location.search : "");
  const xrSim = searchParams.get("xrsim") === "1";
  const calmMode = searchParams.get("calm") === "1" || isReducedMotion();
  const presetParam = searchParams.get("preset") || "l2-s5";

  const { kepler, lessons } = await loadKeplerData();
  const ctrl = createKeplerVRState(kepler, lessons, presetParam);
  if (calmMode) ctrl.state.paused = true;

  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let diorama = null;
  let vrInput = null;
  let comfort = null;
  let consolePanel = null;
  let boardPanel = null;
  let circlesGroup = null;
  let ellipsesGroup = null;
  let moonsGroup = null;
  let wedgesGroup = null;
  let stopperMesh = null;
  let stringLine = null;
  let vArrow = null;
  let fInwardArrow = null;
  let planetMesh = null;
  let emptyFocusRing = null;
  let centerCross = null;
  let orbitLine = null;
  let moonMeshes = [];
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

  function currentScaleMPerAU() {
    return ctrl.state.scalePreset === "all-to-scale"
      ? KEPLER_DIORAMA.allToScaleMetersPerAU
      : KEPLER_DIORAMA.planetsCloseupMetersPerAU;
  }

  function rebuildEllipseVisuals() {
    if (!ellipsesGroup) return;
    if (orbitLine) {
      ellipsesGroup.remove(orbitLine);
      orbitLine.geometry.dispose();
      orbitLine.material.dispose();
      orbitLine = null;
    }
    if (wedgesGroup) {
      while (wedgesGroup.children.length) {
        const c = wedgesGroup.children.pop();
        if (c.geometry) c.geometry.dispose();
        if (c.material) c.material.dispose();
      }
    }

    const ell = ctrl.getActiveEllipse();
    const scale = currentScaleMPerAU();
    const pts = ellipsePoints(ell.a, ell.e, 192).map((p) => {
      const sx = p.x * scale;
      const sz = -p.y * scale;
      // Clip Halley far arc cleanly at 0.62 m bubble limit in Planets close-up mode.
      const len = Math.hypot(sx, sz);
      const maxR = 0.62;
      if (ctrl.state.scalePreset === "planets-closeup" && len > maxR) {
        return new THREE.Vector3((sx / len) * maxR, 0, (sz / len) * maxR);
      }
      return new THREE.Vector3(sx, 0, sz);
    });
    const geom = new THREE.BufferGeometry().setFromPoints(pts);
    orbitLine = new THREE.Line(geom, new THREE.LineBasicMaterial({ color: hexToInt(KEPLER_COLORS.velocityArrow) }));
    ellipsesGroup.add(orbitLine);

    if (emptyFocusRing) {
      emptyFocusRing.position.set(ell.emptyFocus.x * scale, 0.002, -ell.emptyFocus.y * scale);
    }
    if (centerCross) {
      centerCross.position.set(ell.center.x * scale, 0.002, -ell.center.y * scale);
    }

    // Build Kepler's 2nd Law equal-area wedges solved via M = E - e sin E around occupied focus (0,0).
    if (wedgesGroup && ctrl.state.showEqualAreaWedges) {
      const wedges = computeEqualAreaWedges(ell.a, ell.e, 12, 20);
      for (const w of wedges) {
        const positions = [];
        for (let i = 0; i < w.arcPoints.length - 1; i++) {
          const p0 = w.arcPoints[i];
          const p1 = w.arcPoints[i + 1];
          positions.push(
            0, 0.001, 0,
            p0.x * scale, 0.001, -p0.y * scale,
            p1.x * scale, 0.001, -p1.y * scale
          );
        }
        const wg = new THREE.BufferGeometry();
        wg.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
        const wm = new THREE.MeshBasicMaterial({
          color: hexToInt(w.color),
          transparent: true,
          opacity: w.opacity,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        wedgesGroup.add(new THREE.Mesh(wg, wm));
      }
    }
  }

  function applyDioramaPose() {
    if (!diorama) return;
    const c = ctrl.getDioramaCenter();
    diorama.position.set(c[0], c[1], c[2]);
    const vp = KEPLER_VIEWPOINTS.find((v) => v.id === ctrl.state.viewpointId);
    diorama.rotation.x = vp ? vp.dioramaTiltRad : 0;

    if (circlesGroup) circlesGroup.visible = ctrl.state.mode === "circles";
    if (ellipsesGroup) ellipsesGroup.visible = ctrl.state.mode === "ellipses";
    if (moonsGroup) moonsGroup.visible = ctrl.state.mode === "moons";
  }

  function updateHUD() {
    if (!consolePanel || !boardPanel) return;
    const snap = ctrl.snapshot();
    const ell = snap.activeEllipse;

    consolePanel.setReadouts([
      { label: "Mode", value: snap.mode.toUpperCase() },
      { label: "Focus note", value: snap.mode === "circles" ? KEPLER_DISCLAIMERS.noOutwardForce : KEPLER_DISCLAIMERS.emptyFocus },
      { label: "Scale", value: snap.scalePreset === "planets-closeup" ? "Planets close-up (" + KEPLER_DISCLAIMERS.halleyClipped + ")" : "All three to scale" },
    ]);

    const modeButtons = [
      { id: "mode-circles", label: "Circles", active: snap.mode === "circles" },
      { id: "mode-ellipses", label: "Ellipses", active: snap.mode === "ellipses" },
      { id: "mode-moons", label: "Moons", active: snap.mode === "moons" },
      { id: "cycle-view", label: "View: " + snap.viewpointId },
    ];

    const ctxButtons = snap.mode === "circles"
      ? [
          { id: "cut-pull", label: "Cut the inward pull", active: snap.pullCut },
          { id: "reset-circle", label: "Reset Circle" },
          { id: "toggle-seated", label: snap.seated ? "Height: Seated" : "Height: Standing" },
          { id: "toggle-pause", label: snap.paused ? "Play" : "Pause" },
        ]
      : snap.mode === "ellipses"
        ? [
            { id: "body-Earth", label: "Earth (e=0.017)", active: snap.highlightedBody === "Earth" },
            { id: "body-Mars", label: "Mars (e=0.093)", active: snap.highlightedBody === "Mars" },
            { id: "body-Halley", label: "Halley (e=0.967)", active: snap.highlightedBody === "Halley" },
            { id: "toggle-wedges", label: snap.showEqualAreaWedges ? "Wedges: ON" : "Wedges: OFF", active: snap.showEqualAreaWedges },
            { id: "toggle-scale", label: "Toggle Scale" },
            { id: "ecc-up", label: "e +0.05" },
          ]
        : [
            { id: "toggle-seated", label: snap.seated ? "Height: Seated" : "Height: Standing" },
            { id: "toggle-pause", label: snap.paused ? "Play" : "Pause" },
          ];

    consolePanel.setButtons([...modeButtons, ...ctxButtons]);

    if (snap.mode === "moons") {
      const mLines = snap.moonsTable.map(
        (m) => m.name + ": a=" + m.aRj.toFixed(2) + " Rj, T=" + m.periodDays.toFixed(2) + " d, T^2/a^3=" + m.t2OverA3.toFixed(5)
      );
      boardPanel.setReadouts([
        { label: "Io / Europa", value: mLines[0] },
        { label: "Ganymede", value: mLines[2] },
        { label: "Callisto", value: mLines[3] },
        { label: "Kepler 3rd Law", value: "T^2 / a^3 is constant (~0.0152) for Jupiter's moons" },
      ]);
    } else if (snap.mode === "ellipses") {
      boardPanel.setReadouts([
        { label: "Body", value: ell.name + " (a=" + ell.a.toFixed(3) + " AU, e=" + ell.e.toFixed(3) + ")" },
        { label: "Peri / Aph", value: "q=" + ell.perihelion.toFixed(3) + " AU, Q=" + ell.aphelion.toFixed(3) + " AU" },
        { label: "Kepler 2nd Law", value: KEPLER_DISCLAIMERS.equalAreas },
        { label: "Prompt", value: "Which orbit is closest to a circle? Where is the Sun?" },
      ]);
    } else {
      boardPanel.setReadouts([
        { label: "Vectors", value: "v (tangent, cyan) and F (inward, amber). Zero outward force." },
        { label: "Status", value: snap.pullCut ? "Pull cut: straight-line tangent motion!" : "Uniform circular motion" },
        { label: "Prompt", value: "Predict where the object goes when the pull is cut. Then cut it." },
      ]);
    }

    boardPanel.setButtons([
      { id: "check-got-it", label: "Got It", active: snap.selfCheck === "got-it" },
      { id: "check-getting", label: "Getting There", active: snap.selfCheck === "getting-there" },
      { id: "check-stuck", label: "Got Stuck", active: snap.selfCheck === "got-stuck" },
    ]);

    consolePanel.render();
    boardPanel.render();
    hudDirty = false;
  }

  function handlePanelAction(id) {
    if (id === "mode-circles") { ctrl.setMode("circles"); applyDioramaPose(); }
    else if (id === "mode-ellipses") { ctrl.setMode("ellipses"); applyDioramaPose(); rebuildEllipseVisuals(); }
    else if (id === "mode-moons") { ctrl.setMode("moons"); applyDioramaPose(); }
    else if (id === "cut-pull") { ctrl.cutPull(); }
    else if (id === "reset-circle") { ctrl.resetCircle(); }
    else if (id === "body-Earth") { ctrl.selectBody("Earth"); rebuildEllipseVisuals(); }
    else if (id === "body-Mars") { ctrl.selectBody("Mars"); rebuildEllipseVisuals(); }
    else if (id === "body-Halley") { ctrl.selectBody("Halley"); rebuildEllipseVisuals(); }
    else if (id === "toggle-wedges") { ctrl.toggleWedges(); rebuildEllipseVisuals(); }
    else if (id === "toggle-scale") { ctrl.toggleScalePreset(); rebuildEllipseVisuals(); }
    else if (id === "ecc-up") { ctrl.stepEccentricity(0.05); rebuildEllipseVisuals(); }
    else if (id === "cycle-view") {
      ctrl.cycleViewpoint();
      triggerFade(KEPLER_DIORAMA.fadeBlinkMs);
      applyDioramaPose();
    }
    else if (id === "toggle-seated") { ctrl.toggleSeated(); applyDioramaPose(); }
    else if (id === "toggle-pause") { ctrl.state.paused = !ctrl.state.paused; }
    else if (id === "check-got-it") { ctrl.setSelfCheck("got-it"); }
    else if (id === "check-getting") { ctrl.setSelfCheck("getting-there"); }
    else if (id === "check-stuck") { ctrl.setSelfCheck("got-stuck"); }
    hudDirty = true;
  }

  function buildScene() {
    if (renderer) return;
    const canvas = document.createElement("canvas");
    canvas.id = "kc-vr-canvas";
    canvas.style.display = "none";
    document.body.appendChild(canvas);

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = false;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(hexToInt(KEPLER_COLORS.spaceBg));

    camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 50);
    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x0b1220, 0.7));
    const key = new THREE.DirectionalLight(0xfff3d6, 1.3);
    key.position.set(1.8, 2.5, 1.2);
    scene.add(key);

    fadeOverlay = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 12, 8),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false })
    );
    fadeOverlay.renderOrder = 999;
    camera.add(fadeOverlay);

    diorama = new THREE.Group();
    scene.add(diorama);

    // Faint slate equatorial reference grid (#2B6CB0, opacity 0.25).
    const grid = new THREE.GridHelper(1.2, 12, hexToInt(KEPLER_COLORS.gridSlate), hexToInt(KEPLER_COLORS.gridSlate));
    grid.material.transparent = true;
    grid.material.opacity = 0.25;
    diorama.add(grid);

    // --- Circles Mode Group ---
    circlesGroup = new THREE.Group();
    const circleRing = new THREE.Mesh(
      new THREE.RingGeometry(KEPLER_DIORAMA.circleRadiusM - 0.003, KEPLER_DIORAMA.circleRadiusM + 0.003, 64),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8, side: THREE.DoubleSide })
    );
    circleRing.rotation.x = Math.PI / 2;
    const centerPin = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, 0.04, 12),
      new THREE.MeshStandardMaterial({ color: hexToInt(KEPLER_COLORS.emptyFocusRing), roughness: 0.4 })
    );
    stopperMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.032, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 })
    );
    vArrow = makeVectorArrow(hexToInt(KEPLER_COLORS.velocityArrow), 0.14);
    fInwardArrow = makeVectorArrow(hexToInt(KEPLER_COLORS.inwardForceArrow), 0.12);
    stopperMesh.add(vArrow, fInwardArrow);

    const strGeom = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(KEPLER_DIORAMA.circleRadiusM, 0, 0),
    ]);
    stringLine = new THREE.Line(strGeom, new THREE.LineBasicMaterial({ color: 0xf8fafc }));
    circlesGroup.add(circleRing, centerPin, stopperMesh, stringLine);
    diorama.add(circlesGroup);

    // --- Ellipses Mode Group ---
    ellipsesGroup = new THREE.Group();
    const sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 24, 16),
      new THREE.MeshBasicMaterial({ color: hexToInt(KEPLER_COLORS.sunCore) })
    );
    emptyFocusRing = new THREE.Mesh(
      new THREE.RingGeometry(0.014, 0.020, 24),
      new THREE.MeshBasicMaterial({ color: hexToInt(KEPLER_COLORS.emptyFocusRing), side: THREE.DoubleSide })
    );
    emptyFocusRing.rotation.x = Math.PI / 2;
    centerCross = new THREE.Mesh(
      new THREE.BoxGeometry(0.018, 0.004, 0.018),
      new THREE.MeshBasicMaterial({ color: hexToInt(KEPLER_COLORS.centerCross) })
    );
    planetMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.018, 16, 12),
      new THREE.MeshStandardMaterial({ color: hexToInt(KEPLER_COLORS.velocityArrow), roughness: 0.7 })
    );
    wedgesGroup = new THREE.Group();
    ellipsesGroup.add(sunMesh, emptyFocusRing, centerCross, planetMesh, wedgesGroup);
    diorama.add(ellipsesGroup);

    // --- Moons Mode Group ---
    moonsGroup = new THREE.Group();
    const jupMesh = new THREE.Mesh(
      new THREE.SphereGeometry(KEPLER_DIORAMA.jupiterRadiusM, 24, 16),
      new THREE.MeshStandardMaterial({ color: 0xd9a066, roughness: 0.85 })
    );
    moonsGroup.add(jupMesh);
    moonMeshes = ctrl.moonsTable.map((m, idx) => {
      const rVis = m.aRj * KEPLER_DIORAMA.metersPerRj;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(rVis - 0.002, rVis + 0.002, 48),
        new THREE.MeshBasicMaterial({ color: hexToInt(KEPLER_COLORS.emptyFocusRing), side: THREE.DoubleSide })
      );
      ring.rotation.x = Math.PI / 2;
      moonsGroup.add(ring);
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.012, 12, 10),
        new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0xf8fafc : hexToInt(KEPLER_COLORS.velocityArrow), roughness: 0.8 })
      );
      mesh.position.set(rVis, 0, 0);
      moonsGroup.add(mesh);
      return { mesh, rVis, periodDays: m.periodDays, angle: idx * 1.1 };
    });
    diorama.add(moonsGroup);

    // World-space HUD panels (>= 56 px text, >= 112 px buttons).
    consolePanel = createVRPanel({
      title: "Kepler & Circles",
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
      title: "Orbital Telemetry",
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
      snapAngleDeg: KEPLER_DIORAMA.snapTurnDeg,
      viewpoints: KEPLER_VIEWPOINTS,
      initialViewpointId: ctrl.state.viewpointId,
      rig,
      onSnapTurn: () => triggerFade(KEPLER_DIORAMA.snapVignetteMs),
      onViewpointChange: () => triggerFade(KEPLER_DIORAMA.fadeBlinkMs),
    });

    applyDioramaPose();
    rebuildEllipseVisuals();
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
      if (ctrl.state.mode === "circles" && stopperMesh) {
        if (!ctrl.state.pullCut) {
          ctrl.state.circleAngleRad = (ctrl.state.circleAngleRad + dt * 1.1) % (Math.PI * 2);
          const vecs = computeCircularMotionVectors(
            KEPLER_DIORAMA.circleRadiusM,
            ctrl.state.circleAngleRad,
            ctrl.state.circleSpeed
          );
          stopperMesh.position.set(vecs.position.x, 0, -vecs.position.y);
          stringLine.visible = true;
          fInwardArrow.visible = true;
          const posAttr = stringLine.geometry.attributes.position;
          posAttr.setXYZ(1, vecs.position.x, 0, -vecs.position.y);
          posAttr.needsUpdate = true;

          vArrow.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(vecs.tangentDir.x, 0, -vecs.tangentDir.y).normalize()
          );
          fInwardArrow.quaternion.setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            new THREE.Vector3(vecs.inwardDir.x, 0, -vecs.inwardDir.y).normalize()
          );
        } else {
          ctrl.state.dtAfterCut += dt;
          const pos = computeReleasedTrajectory(
            KEPLER_DIORAMA.circleRadiusM,
            ctrl.state.cutAngleRad,
            ctrl.state.circleSpeed,
            ctrl.state.dtAfterCut
          );
          stopperMesh.position.set(pos.x, 0, -pos.y);
          stringLine.visible = false;
          fInwardArrow.visible = false;
        }
      } else if (ctrl.state.mode === "ellipses" && planetMesh) {
        ctrl.state.meanAnomalyRad = (ctrl.state.meanAnomalyRad + dt * 0.45) % (Math.PI * 2);
        const ell = ctrl.getActiveEllipse();
        const pos = orbitalPositionAtMeanAnomaly(ell.a, ell.e, ctrl.state.meanAnomalyRad);
        const scale = currentScaleMPerAU();
        planetMesh.position.set(pos.x * scale, 0.008, -pos.y * scale);
      } else if (ctrl.state.mode === "moons") {
        for (const m of moonMeshes) {
          m.angle = (m.angle + (dt * 2.4) / m.periodDays) % (Math.PI * 2);
          m.mesh.position.set(Math.cos(m.angle) * m.rVis, 0, Math.sin(m.angle) * m.rVis);
        }
      }
    }

    if (hudDirty) updateHUD();
    renderer.render(scene, camera);
  }

  const host = document.querySelector("header.hud") || document.body;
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

  globalThis.__kcVR = {
    controller: ctrl,
    snapshot: () => ctrl.snapshot(),
    press: (id) => handlePanelAction(id),
    budget: () => ({
      drawCalls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      maxDrawCallsPerEye: KEPLER_DIORAMA.maxDrawCallsPerEye,
      shadowMapEnabled: renderer ? renderer.shadowMap.enabled : false,
    }),
    ready: vrBtn.ready,
  };
}

if (typeof document !== "undefined") {
  initKeplerVR().catch((err) => {
    console.warn("Kepler VR init skipped:", err);
  });
}
