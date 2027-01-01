// Gravity Well Golf Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Uses vendored Three.js r170 and public/shared/vr-kit/ helpers.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  isWebXRSupported,
  VRInput,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";
import {
  CAVEAT,
  EMBEDDING_CAVEAT,
  MODEL_LABEL,
  CUP_LABEL,
  SHEET_ANALOGY_LABEL,
  LAB_PROMPT_TEXT,
  W,
  H,
  COURSE,
  UNIT_TO_METERS,
  BALL_VISUAL_RADIUS_M,
  TABLE_Z,
  GWG_VIEWPOINTS,
  GWG_PALETTE,
  GWG_BUDGET,
  depth,
  fieldToTableMeters,
  massVisualRadiusMeters,
  createGwgVRState,
} from "./gwg-vr-model.js";
import { createGwgPanel, PANEL_W, PANEL_H, PANEL_WORLD_W, PANEL_WORLD_H, PANEL_RADIUS, PANEL_AZ_DEG } from "./gwg-vr-panels.js";
import { panelEffectiveReport, panelTextLayoutReport } from "./gwg-vr-text-meter.js";

function parseCalmFlag() {
  const params = new URLSearchParams(window.location.search);
  return params.get("calm") === "1" || isReducedMotion(window);
}

function isSimFlag() {
  const params = new URLSearchParams(window.location.search);
  return params.get("xrsim") === "1";
}

function createOverlayContainer() {
  const overlay = document.createElement("div");
  overlay.id = "gwgVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Gravity Well Golf VR View");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "9999",
    background: "#060A14",
    display: "none",
    flexDirection: "column",
  });

  const bar = document.createElement("div");
  Object.assign(bar.style, {
    position: "absolute",
    top: "12px",
    left: "12px",
    right: "12px",
    zIndex: "10",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: "12px",
    pointerEvents: "none",
  });

  const badge = document.createElement("div");
  badge.textContent = "Gravity Well Golf VR Preview (Quest 3S WebXR ready)";
  Object.assign(badge.style, {
    background: "rgba(11,18,32,0.92)",
    color: "#F3EAD6",
    border: "1px solid #56B4E9",
    borderRadius: "8px",
    padding: "8px 12px",
    font: "600 14px/1.3 system-ui, sans-serif",
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "gwgVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#1D2432",
    color: "#F3EAD6",
    border: "2px solid #E6B84C",
    borderRadius: "8px",
    padding: "8px 14px",
    minHeight: "44px",
    minWidth: "44px",
    font: "700 14px/1.2 system-ui, sans-serif",
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  return { overlay, exitBtn, badge };
}

export function initGwgVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  const model = createGwgVRState({ calm: parseCalmFlag() });
  const { overlay, exitBtn } = createOverlayContainer();

  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let tableGroup = null;
  let sheetMesh = null;
  let sheetWire = null;
  let ballMesh = null;
  let cupGroup = null;
  let massGroup = null;
  let aimGroup = null;
  let trailLine = null;
  let consolePanel = null;
  let infoPanel = null;
  let comfort = null;
  let vrInput = null;
  let placePanelsOnArc = () => {};
  let vrSession = null;
  let previewActive = false;
  let lastTs = 0;
  let hudAccum = 0;
  let xrSupported = false;

  function buildScene() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
    renderer.xr.enabled = true;
    overlay.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(GWG_PALETTE.voidHex);

    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera = new THREE.PerspectiveCamera(aspect < 1.05 ? 104 : 96, aspect, 0.05, 40);
    camera.position.set(0, 1.62, 0.78);
    camera.lookAt(0, 1.47, TABLE_Z);

    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    comfort = createVRComfort({
      rig,
      viewpoints: GWG_VIEWPOINTS,
      onSnapTurn: () => {},
    });

    scene.add(new THREE.HemisphereLight(0x88b4e6, 0x111827, 0.85));
    const keyLight = new THREE.DirectionalLight(0xfff3d6, 1.15);
    keyLight.position.set(1.5, 2.8, 1.2);
    scene.add(keyLight);

    tableGroup = new THREE.Group();
    tableGroup.position.set(0, model.getDioramaCenterY() - 0.28, TABLE_Z);
    scene.add(tableGroup);

    const sheetGeo = new THREE.PlaneGeometry(
      W * UNIT_TO_METERS,
      H * UNIT_TO_METERS,
      GWG_BUDGET.sheetSegX,
      GWG_BUDGET.sheetSegY
    );
    sheetGeo.rotateX(-Math.PI / 2);
    const vertCount = sheetGeo.attributes.position.count;
    sheetGeo.setAttribute("color", new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3));
    const sheetMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.12,
      side: THREE.DoubleSide,
    });
    sheetMesh = new THREE.Mesh(sheetGeo, sheetMat);
    tableGroup.add(sheetMesh);

    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x56b4e9,
      wireframe: true,
      transparent: true,
      opacity: 0.28,
    });
    sheetWire = new THREE.Mesh(sheetGeo, wireMat);
    sheetWire.position.y = 0.001;
    tableGroup.add(sheetWire);

    const ballGeo = new THREE.SphereGeometry(BALL_VISUAL_RADIUS_M, 20, 14);
    const ballMat = new THREE.MeshStandardMaterial({
      color: 0xf3ead6,
      emissive: 0x3a3222,
      roughness: 0.35,
      metalness: 0.2,
    });
    ballMesh = new THREE.Mesh(ballGeo, ballMat);
    tableGroup.add(ballMesh);

    cupGroup = new THREE.Group();
    const cupOuter = new THREE.Mesh(
      new THREE.TorusGeometry(0.028, 0.0035, 10, 28),
      new THREE.MeshBasicMaterial({ color: 0x7ce8e0 })
    );
    cupOuter.rotation.x = Math.PI / 2;
    const cupInner = new THREE.Mesh(
      new THREE.TorusGeometry(0.016, 0.0025, 8, 24),
      new THREE.MeshBasicMaterial({ color: 0x56b4e9 })
    );
    cupInner.rotation.x = Math.PI / 2;
    cupGroup.add(cupOuter, cupInner);
    tableGroup.add(cupGroup);

    massGroup = new THREE.Group();
    tableGroup.add(massGroup);

    aimGroup = new THREE.Group();
    tableGroup.add(aimGroup);

    const trailGeo = new THREE.BufferGeometry();
    const trailMat = new THREE.LineBasicMaterial({ color: 0x56b4e9 });
    trailLine = new THREE.Line(trailGeo, trailMat);
    tableGroup.add(trailLine);

    consolePanel = createGwgPanel({
      THREE,
      title: "Gravity Well Golf",
      width: PANEL_W,
      height: PANEL_H,
      worldWidth: PANEL_WORLD_W,
      worldHeight: PANEL_WORLD_H,
      buttons: [
        { id: "putt", label: "Putt" },
        { id: "restart", label: "Restart" },
        { id: "prev", label: "Prev Hole" },
        { id: "next", label: "Next Hole" },
        { id: "view", label: "Viewpoint" },
        { id: "mode", label: "Sandbox" },
        { id: "caveat", label: "? Model" },
        { id: "height", label: "Stand/Sit" },
        { id: "exit_vr", label: "Exit VR" },
      ],
    });
    rig.add(consolePanel.mesh);

    infoPanel = createGwgPanel({
      THREE,
      title: "Model Caveat & Lab",
      width: PANEL_W,
      height: PANEL_H,
      worldWidth: PANEL_WORLD_W,
      worldHeight: PANEL_WORLD_H,
      buttons: [
        { id: "predict_yes", label: "Sink: Yes" },
        { id: "predict_no", label: "Sink: No" },
        { id: "got_it", label: "Got It" },
        { id: "getting_there", label: "Getting There" },
      ],
    });
    rig.add(infoPanel.mesh);
    tableGroup.scale.setScalar(1.35);

    function facePanelToEye(mesh, eye) {
      const dx = eye.x - mesh.position.x;
      const dz = eye.z - mesh.position.z;
      mesh.rotation.set(0, Math.atan2(dx, dz), 0);
    }

    placePanelsOnArc = function placePanelsOnArc() {
      const eye = camera.position;
      const panelY = eye.y - 0.15;
      const radius = PANEL_RADIUS;
      const leftAz = (-PANEL_AZ_DEG * Math.PI) / 180;
      const rightAz = (PANEL_AZ_DEG * Math.PI) / 180;
      infoPanel.mesh.position.set(
        eye.x + radius * Math.sin(leftAz),
        panelY,
        eye.z - radius * Math.cos(leftAz)
      );
      consolePanel.mesh.position.set(
        eye.x + radius * Math.sin(rightAz),
        panelY,
        eye.z - radius * Math.cos(rightAz)
      );
      facePanelToEye(infoPanel.mesh, eye);
      facePanelToEye(consolePanel.mesh, eye);
    };
    placePanelsOnArc();

    vrSession = createVRSession({
      renderer,
      onBuildRig: () => {
        vrInput = new VRInput(THREE, renderer, rig, {
          onThumbstick: (handIndex, axes) => {
            if (handIndex === 1) {
              comfort.processThumbstick(axes.x);
            } else {
              if (Math.abs(axes.x) > 0.5) model.stepAimAngle(axes.x > 0 ? 1 : -1);
              if (Math.abs(axes.y) > 0.5) model.stepAimPower(axes.y < 0 ? 1 : -1);
              rebuildAimPreview();
            }
          },
          onSelectStart: (handIndex, ray) => { selectFromKit(handIndex, ray); },
          onSecondaryButton: (handIndex) => {
            if (handIndex === 1) {
              model.state.consoleVisible = !model.state.consoleVisible;
              consolePanel.mesh.visible = model.state.consoleVisible;
            } else {
              const y = model.toggleHeight();
              tableGroup.position.y = y;
              placePanelsOnArc();
            }
          },
        });
      },
      onSessionEnd: () => {
        if (vrInput) {
          vrInput.dispose();
          vrInput = null;
        }
        if (!previewActive) {
          overlay.style.display = "none";
        }
      },
    });

    syncVisuals();
    refreshPanels();
    window.addEventListener("resize", onResize);
  }

  function onResize() {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    camera.fov = camera.aspect < 1.05 ? 104 : 96;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  }

  function rebuildSheet() {
    const pos = sheetMesh.geometry.attributes.position;
    const col = sheetMesh.geometry.attributes.color;
    const cBase = new THREE.Color(GWG_PALETTE.sheetBase);
    const cMid = new THREE.Color(GWG_PALETTE.sheetContour);
    const cSteep = new THREE.Color(GWG_PALETTE.sheetSteep);
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const mx = pos.getX(i);
      const mz = pos.getZ(i);
      const gx = mx / UNIT_TO_METERS;
      const gy = -mz / UNIT_TO_METERS;
      const d = depth(gx, gy, model.state.masses);
      pos.setY(i, d * UNIT_TO_METERS);
      const t = Math.min(1, Math.abs(d) / 2.2);
      if (t < 0.5) tmp.copy(cBase).lerp(cMid, t * 2);
      else tmp.copy(cMid).lerp(cSteep, (t - 0.5) * 2);
      col.setXYZ(i, tmp.r, tmp.g, tmp.b);
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
    sheetMesh.geometry.computeVertexNormals();
  }

  function rebuildMasses() {
    while (massGroup.children.length) massGroup.remove(massGroup.children[0]);
    const mat = new THREE.MeshStandardMaterial({
      color: 0xe6b84c,
      emissive: 0x3b2c0a,
      roughness: 0.35,
      metalness: 0.4,
    });
    for (const m of model.state.masses) {
      const r = massVisualRadiusMeters(m.kind);
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat);
      const d = depth(m.x, m.y, model.state.masses);
      const p = fieldToTableMeters(m.x, m.y, d);
      mesh.position.set(p.x, p.y + r * 0.45, p.z);
      massGroup.add(mesh);
    }
  }

  function rebuildAimPreview() {
    while (aimGroup.children.length) aimGroup.remove(aimGroup.children[0]);
    if (model.state.moving) return;
    const pts = model.getAimPreviewPoints(14);
    const dotGeo = new THREE.SphereGeometry(0.0055, 8, 6);
    const cStart = new THREE.Color(0x56b4e9);
    const cEnd = new THREE.Color(0xe6b84c);
    for (let i = 1; i < pts.length; i++) {
      const t = i / (pts.length - 1);
      const p = fieldToTableMeters(pts[i].x, pts[i].y, pts[i].z);
      const dot = new THREE.Mesh(
        dotGeo,
        new THREE.MeshBasicMaterial({ color: cStart.clone().lerp(cEnd, t) })
      );
      dot.position.set(p.x, p.y + 0.012, p.z);
      aimGroup.add(dot);
    }
  }

  function syncVisuals() {
    rebuildSheet();
    rebuildMasses();
    const h = model.getActiveHole();
    const cupD = depth(h.cup.x, h.cup.y, model.state.masses);
    const cp = fieldToTableMeters(h.cup.x, h.cup.y, cupD);
    cupGroup.position.set(cp.x, cp.y + 0.004, cp.z);

    const ballD = depth(model.state.ball.x, model.state.ball.y, model.state.masses);
    const bp = fieldToTableMeters(model.state.ball.x, model.state.ball.y, ballD);
    ballMesh.position.set(bp.x, bp.y + BALL_VISUAL_RADIUS_M, bp.z);

    const vp = GWG_VIEWPOINTS[model.state.viewpointIndex];
    tableGroup.rotation.x = THREE.MathUtils.degToRad(vp.tableTiltDeg);
    rebuildAimPreview();
  }

  function updateTrailGeometry() {
    if (!model.state.showTrail || model.state.trail.length < 2) {
      trailLine.visible = false;
      return;
    }
    trailLine.visible = true;
    const verts = [];
    for (const pt of model.state.trail) {
      const d = depth(pt.x, pt.y, model.state.masses);
      const p = fieldToTableMeters(pt.x, pt.y, d);
      verts.push(p.x, p.y + 0.008, p.z);
    }
    trailLine.geometry.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  }

  function refreshPanels() {
    const snap = model.getSnapshot();
    consolePanel.setTitle("Hole " + (snap.holeNumber || "SB") + ": " + snap.holeName);
    consolePanel.setReadouts([
      { label: "Par / Shots", value: snap.par + " / " + snap.strokes },
      { label: "Aim / Power", value: snap.aimAngleDeg + " deg / " + snap.aimPowerPct + "%" },
      { label: "Pull", value: "Newtonian 1/r^2" },
      { label: "Friction", value: "Game friction" },
    ]);
    consolePanel.render();

    const statusLine = snap.sunk
      ? "Sunk, cyan ring"
      : snap.predictionResult
        ? snap.predictionResult.correct ? "Prediction matched" : "Missed, amber ring"
        : snap.caveatVisible ? "Tap Got It" : "Predict the putt";

    infoPanel.setTitle(snap.caveatVisible ? "About This Model" : "Lab Prompt & Self-Check");
    infoPanel.setReadouts([
      { label: "Status", value: statusLine },
      { label: "Analogy", value: "Curved model" },
      { label: "Self-Check", value: snap.selfCheck },
    ]);
    infoPanel.render();
  }

  function selectFromKit(handIndex, ray) {
    if (!ray || !ray.origin || !ray.dir || !consolePanel || !infoPanel) return null;
    const raycaster = new THREE.Raycaster();
    raycaster.set(ray.origin, ray.dir);
    const hits = raycaster.intersectObjects([consolePanel.mesh, infoPanel.mesh], false);
    if (hits.length && hits[0].uv) {
      const target = hits[0].object === consolePanel.mesh ? consolePanel : infoPanel;
      const btn = target.hitTestUV(hits[0].uv.x, hits[0].uv.y);
      if (btn) {
        handlePanelButton(btn.id);
        return btn.id;
      }
    }
    return null;
  }

  function handlePanelButton(id) {
    if (id === "putt") {
      model.puttFromAim();
      rebuildAimPreview();
    } else if (id === "restart") {
      model.resetBall();
      syncVisuals();
    } else if (id === "prev") {
      model.loadHole((model.state.holeIndex - 1 + COURSE.length) % COURSE.length);
      syncVisuals();
    } else if (id === "next") {
      model.loadHole((model.state.holeIndex + 1) % COURSE.length);
      syncVisuals();
    } else if (id === "view") {
      model.cycleViewpoint();
      syncVisuals();
    } else if (id === "mode") {
      model.setMode(model.state.mode === "course" ? "sandbox" : "course");
      syncVisuals();
    } else if (id === "caveat") {
      model.toggleCaveat();
    } else if (id === "height") {
      const y = model.toggleHeight();
      tableGroup.position.y = y;
      placePanelsOnArc();
    } else if (id === "exit_vr") {
      window.__VR_EXIT_COUNT__ = (window.__VR_EXIT_COUNT__ || 0) + 1;
      if (vrSession && typeof vrSession.exitVR === "function") vrSession.exitVR().catch(() => {});
      if (previewActive && !window.__POPBOARD_VR_TEST__) exitPreview();
      return;
    } else if (id === "predict_yes") {
      model.setPrediction(true);
    } else if (id === "predict_no") {
      model.setPrediction(false);
    } else if (id === "got_it") {
      model.dismissCaveat();
      model.state.selfCheck = "Got It";
    } else if (id === "getting_there") {
      model.dismissCaveat();
      model.state.selfCheck = "Getting There";
    }
    refreshPanels();
  }

  function tick(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    if (vrInput) vrInput.update();
    if (model.state.moving) {
      const res = model.advancePhysics(dt);
      const ballD = depth(model.state.ball.x, model.state.ball.y, model.state.masses);
      const bp = fieldToTableMeters(model.state.ball.x, model.state.ball.y, ballD);
      ballMesh.position.set(bp.x, bp.y + BALL_VISUAL_RADIUS_M, bp.z);
      updateTrailGeometry();
      if (res.finished) {
        rebuildAimPreview();
        refreshPanels();
      }
    }
    hudAccum += dt;
    if (hudAccum >= 0.12 && model.state.moving) {
      hudAccum = 0;
      refreshPanels();
    }
    placePanelsOnArc();
    renderer.render(scene, camera);
  }

  function enterPreview() {
    buildScene();
    previewActive = true;
    overlay.style.display = "flex";
    if (enterBtn) enterBtn.hidden = true;
    lastTs = 0;
    renderer.setAnimationLoop(tick);
  }

  function exitPreview() {
    previewActive = false;
    if (renderer) renderer.setAnimationLoop(null);
    if (vrSession && vrSession.isActive()) {
      vrSession.exitVR().catch(() => {});
    }
    overlay.style.display = "none";
    if (enterBtn) enterBtn.hidden = false;
  }

  async function handleEnterClick() {
    buildScene();
    if (xrSupported && vrSession) {
      try {
        overlay.style.display = "flex";
        await vrSession.enterVR();
        renderer.setAnimationLoop(tick);
        return;
      } catch (_err) {
        // Fall back cleanly to desktop 3D VR preview
      }
    }
    enterPreview();
  }

  exitBtn.addEventListener("click", exitPreview);

  if (enterBtn) {
    enterBtn.addEventListener("click", handleEnterClick);
    isWebXRSupported(navigator, "immersive-vr").then((res) => {
      xrSupported = Boolean(res && res.supported);
      enterBtn.dataset.xrSupported = xrSupported ? "true" : "false";
      enterBtn.title = xrSupported
        ? "Enter Meta Quest 3S WebXR session"
        : "Open 3D VR Preview (Quest 3S WebXR ready)";
    });
  }

  const api = {
    state: model.state,
    snapshot: () => model.getSnapshot(),
    pressButton: (id) => {
      buildScene();
      handlePanelButton(id);
      return model.getSnapshot();
    },
    selectFromKit: (i, ray) => selectFromKit(i, ray),
    getButtonAim: (id) => {
      if (!consolePanel || !infoPanel || !camera) return null;
      if (!consolePanel.buttonUV(id) && !infoPanel.buttonUV(id)) refreshPanels();
      const panel = consolePanel.buttonUV(id) ? consolePanel : infoPanel;
      const uv = panel && panel.buttonUV(id);
      if (!uv) return null;
      panel.mesh.updateMatrixWorld(true);
      const local = new THREE.Vector3((uv.u - 0.5) * panel.mesh.geometry.parameters.width, (uv.v - 0.5) * panel.mesh.geometry.parameters.height, 0);
      const world = local.applyMatrix4(panel.mesh.matrixWorld);
      const eye = new THREE.Vector3();
      camera.getWorldPosition(eye);
      return { origin: eye.toArray(), target: world.toArray(), dir: world.clone().sub(eye).normalize().toArray() };
    },
    getWorldBounds: () => {
      if (!consolePanel || !infoPanel || !tableGroup) return null;
      const boxOf = (obj) => {
        obj.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(obj);
        return { minX: box.min.x, minY: box.min.y, minZ: box.min.z, maxX: box.max.x, maxY: box.max.y, maxZ: box.max.z };
      };
      return { console: boxOf(consolePanel.mesh), info: boxOf(infoPanel.mesh), subject: boxOf(tableGroup) };
    },
    getTextDraws: () => ({
      console: (consolePanel && consolePanel.ctx.__textMeter && consolePanel.ctx.__textMeter.draws) || [],
      info: (infoPanel && infoPanel.ctx.__textMeter && infoPanel.ctx.__textMeter.draws) || [],
    }),
    getBudget: () => ({
      drawCalls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      limits: GWG_BUDGET,
    }),
    getEffectiveText: () => {
      if (!consolePanel || !infoPanel) return null;
      return {
        console: panelEffectiveReport(THREE, consolePanel),
        info: panelEffectiveReport(THREE, infoPanel),
      };
    },
    getTextLayout: () => {
      if (!consolePanel || !infoPanel) return null;
      return {
        console: panelTextLayoutReport(consolePanel.ctx),
        info: panelTextLayoutReport(infoPanel.ctx),
      };
    },
    getPanelFrame: () => {
      if (!camera || !consolePanel || !infoPanel) return null;
      camera.updateMatrixWorld(true);
      const measure = (mesh) => {
        mesh.updateMatrixWorld(true);
        const hw = mesh.geometry.parameters.width / 2;
        const hh = mesh.geometry.parameters.height / 2;
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const corners = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]].map(([x, y]) => {
          const v = new THREE.Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld).project(camera);
          return { x: (v.x * 0.5 + 0.5) * vw, y: (-v.y * 0.5 + 0.5) * vh };
        });
        const ys = corners.map((c) => c.y);
        const xs = corners.map((c) => c.x);
        return {
          heightPct: ((Math.max(...ys) - Math.min(...ys)) / vh) * 100,
          minX: Math.min(...xs),
          maxX: Math.max(...xs),
          minY: Math.min(...ys),
          maxY: Math.max(...ys),
        };
      };
      return { console: measure(consolePanel.mesh), info: measure(infoPanel.mesh), fov: camera.fov, cam: camera.position.toArray() };
    },
    getPanelFacing: () => {
      if (!camera || !consolePanel || !infoPanel) return null;
      camera.updateMatrixWorld(true);
      const eye = camera.getWorldPosition(new THREE.Vector3());
      const measure = (mesh) => {
        mesh.updateMatrixWorld(true);
        const pos = mesh.getWorldPosition(new THREE.Vector3());
        const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
        const toEye = new THREE.Vector3(eye.x - pos.x, 0, eye.z - pos.z).normalize();
        const flat = new THREE.Vector3(normal.x, 0, normal.z).normalize();
        const dot = Math.min(1, Math.max(-1, flat.dot(toEye)));
        return { angleDeg: Math.acos(dot) * 180 / Math.PI, y: pos.y };
      };
      return { console: measure(consolePanel.mesh), info: measure(infoPanel.mesh) };
    },
    enterPreview,
    exitPreview,
    caveat: CAVEAT,
    embeddingCaveat: EMBEDDING_CAVEAT,
  };
  window.__gwgVR = api;

  if (isSimFlag()) {
    enterPreview();
  }

  return api;
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initGwgVR(), { once: true });
  } else {
    initGwgVR();
  }
}
