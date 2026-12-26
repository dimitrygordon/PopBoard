// Module #26: Hooke's Law & Springs Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Uses vendored Three.js r170, public/shared/vr-kit/, and RK4 dt = 1/240 s. Zero em dashes.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  isWebXRSupported,
  VRInput,
  createVRPanel,
  createVRComfort,
} from "../../shared/vr-kit/index.js";
import {
  G,
  RK4_DT,
  SV_VIEWPOINTS,
  ELASTIC_CAPTION,
  staticEquilibrium,
  naturalFrequency,
  harmonicPeriod,
  seriesStiffness,
  parallelStiffness,
  criticalDamping,
  dampingRatio,
  fitKThroughOrigin,
  evaluateMaterialForce,
  springEnergy,
  stepSpringRK4,
  createSpringsVRState,
  getSpringsPanelButtons,
} from "./sv-vr-model.js";


// Exit controls use the shared destructive tokens in idle and hover: fill #2A1B18, 3 px #D55E00 border, #F4EFE6 text.
const EXIT_STYLE = Object.freeze({ fill: "#2A1B18", border: "#D55E00", text: "#F4EFE6" });

function styleExitOverlayButton(btn) {
  if (!btn) return;
  const apply = () => {
    btn.style.background = EXIT_STYLE.fill;
    btn.style.border = "3px solid " + EXIT_STYLE.border;
    btn.style.color = EXIT_STYLE.text;
  };
  apply();
  for (const ev of ["mouseenter", "mouseleave", "focus", "blur", "pointerdown", "pointerup"]) btn.addEventListener(ev, apply);
}

function paintExitPanelButton(panel, id) {
  if (!panel || !panel.canvas || !panel.getLayout) return;
  const b = panel.getLayout().buttons.find((x) => x.id === id);
  if (!b) return;
  const ctx = panel.canvas.getContext("2d");
  const r = Math.min(22, b.width / 2, b.height / 2);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(b.x + r, b.y);
  ctx.arcTo(b.x + b.width, b.y, b.x + b.width, b.y + b.height, r);
  ctx.arcTo(b.x + b.width, b.y + b.height, b.x, b.y + b.height, r);
  ctx.arcTo(b.x, b.y + b.height, b.x, b.y, r);
  ctx.arcTo(b.x, b.y, b.x + b.width, b.y, r);
  ctx.closePath();
  ctx.fillStyle = EXIT_STYLE.fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = EXIT_STYLE.border;
  ctx.stroke();
  ctx.fillStyle = EXIT_STYLE.text;
  ctx.font = "700 62px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.width / 2, b.y + b.height / 2, b.width - 24);
  ctx.restore();
  const map = panel.mesh && panel.mesh.material && panel.mesh.material.map;
  if (map) map.needsUpdate = true;
}



const WRAP_IDS = new Set(["mode:playground", "mode:equilibrium", "mode:series", "orient", "cCrit", "recenter"]);

// Spelled-out console labels can be wider than one button column. Draw them at 56 px,
// wrapped onto two lines when a single line does not fit inside the button.
function paintWrappedConsoleLabels(panel, buttons) {
  if (!panel || !panel.canvas || !panel.getLayout) return;
  const ctx = panel.canvas.getContext("2d");
  const labels = new Map(buttons.map((b) => [b.id, String(b.label)]));
  for (const b of panel.getLayout().buttons) {
    if (!WRAP_IDS.has(b.id)) continue;
    const label = labels.get(b.id) || "";
    const words = label.split(" ");
    ctx.save();
    ctx.font = "700 62px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.fillStyle = b.active ? "#0E141B" : "#F4EFE6";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const cx = b.x + b.width / 2;
    const cy = b.y + b.height / 2;
    if (words.length > 1 && ctx.measureText(label).width > b.width - 20) {
      let best = 1;
      let bestW = Infinity;
      for (let i = 1; i < words.length; i++) {
        const w = Math.max(ctx.measureText(words.slice(0, i).join(" ")).width, ctx.measureText(words.slice(i).join(" ")).width);
        if (w < bestW) { bestW = w; best = i; }
      }
      ctx.fillText(words.slice(0, best).join(" "), cx, cy - 34, b.width - 16);
      ctx.fillText(words.slice(best).join(" "), cx, cy + 34, b.width - 16);
    } else {
      ctx.fillText(label, cx, cy, b.width - 16);
    }
    ctx.restore();
  }
  const map = panel.mesh && panel.mesh.material && panel.mesh.material.map;
  if (map) map.needsUpdate = true;
}

function isSimFlag() {
  return new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "svVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Hooke's Law and Springs VR View");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "9999",
    background: "#0B1018",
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
  badge.textContent = "Hooke's Law and Springs";
  Object.assign(badge.style, {
    background: "rgba(17,24,39,0.92)",
    color: "#F3EAD6",
    border: "1px solid #56B4E9",
    borderRadius: "8px",
    padding: "8px 12px",
    font: "600 13px/1.3 system-ui, sans-serif",
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "svVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#2A1B18",
    color: "#F4EFE6",
    border: "3px solid #D55E00",
    borderRadius: "8px",
    padding: "8px 14px",
    font: "700 16px/1.2 system-ui, sans-serif",
    minHeight: "44px",
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);

  document.body.appendChild(overlay);
  return { overlay, exitBtn };
}

function createTelemetryBoard() {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.92, 0.69),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );

  function draw(state) {
    ctx.fillStyle = "#131B26";
    ctx.fillRect(0, 0, 1024, 768);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, 1000, 744);

    const xEq = staticEquilibrium(state.m, state.k, G);
    const w0 = naturalFrequency(state.k, state.m);
    const T = harmonicPeriod(state.m, state.k);
    const zeta = dampingRatio(state.c, state.m, state.k);
    const en = springEnergy(state);
    const Fs = -state.k * state.x;

    ctx.fillStyle = "#E6B84C";
    ctx.font = "bold 56px system-ui, sans-serif";
    ctx.fillText("SPRINGS & SHM BOARD", 40, 80);

    if (state.mode === "elasticity") {
      const matRes = evaluateMaterialForce(state.materialId, state.appliedForce);
      ctx.fillStyle = "#7CE8E0";
      ctx.font = "bold 56px system-ui, sans-serif";
      ctx.fillText(ELASTIC_CAPTION, 40, 152);
      ctx.fillStyle = "#F3EAD6";
      ctx.font = "600 56px system-ui, sans-serif";
      ctx.fillText(matRes.material.name.slice(0, 24), 40, 226);
      ctx.fillStyle = "#56B4E9";
      ctx.fillText("F = " + matRes.F.toFixed(1) + " N   x = " + (matRes.x * 100).toFixed(1) + " cm", 40, 300);
      ctx.fillStyle = matRes.region.startsWith("PERM") ? "#E69F00" : "#E6B84C";
      ctx.fillText(matRes.region, 40, 376);
      ctx.fillStyle = "#B8B2A6";
      ctx.fillText("Fp " + matRes.material.Fp + "N | Fe " + matRes.material.Fe + "N", 40, 452);
    } else if (state.mode === "series") {
      const kSer = seriesStiffness(state.k1, state.k2);
      const kPar = parallelStiffness(state.k1, state.k2);
      ctx.fillStyle = "#56B4E9";
      ctx.font = "bold 56px system-ui, sans-serif";
      ctx.fillText("k1 = " + state.k1 + "   k2 = " + state.k2 + " N/m", 40, 156);
      ctx.fillStyle = "#E6B84C";
      ctx.fillText("Series k = " + kSer.toFixed(1) + " N/m", 40, 238);
      ctx.fillStyle = "#7CE8E0";
      ctx.fillText("Parallel k = " + kPar.toFixed(1) + " N/m", 40, 320);
      ctx.fillStyle = "#F3EAD6";
      ctx.fillText("Series x = " + staticEquilibrium(state.m, kSer).toFixed(3) + " m", 40, 402);
      ctx.fillText("Parallel x = " + staticEquilibrium(state.m, kPar).toFixed(3) + " m", 40, 480);
    } else {
      ctx.fillStyle = "#56B4E9";
      ctx.font = "bold 56px system-ui, sans-serif";
      ctx.fillText("x = " + state.x.toFixed(3) + " m   Fs = " + Fs.toFixed(1) + " N", 40, 156);
      ctx.fillStyle = "#F3EAD6";
      ctx.font = "600 56px system-ui, sans-serif";
      ctx.fillText("\u03c9\u2080 = " + w0.toFixed(2) + " rad/s    T = " + T.toFixed(3) + " s", 40, 232);
      ctx.fillStyle = "#E6B84C";
      ctx.fillText("x at balance = " + xEq.toFixed(3) + " m", 40, 308);
      ctx.fillText("damping ratio = " + zeta.toFixed(3), 40, 384);

      // Energy bars: K (Cyan), Us (Brass), E (Ivory outline)
      const maxE = Math.max(0.5, en.E * 1.15);
      const barW = 640;
      ctx.fillStyle = "#1D2432";
      ctx.fillRect(40, 430, barW, 40);
      ctx.fillStyle = "#56B4E9";
      ctx.fillRect(40, 430, Math.min(barW, (en.K / maxE) * barW), 40);

      ctx.fillStyle = "#1D2432";
      ctx.fillRect(40, 484, barW, 40);
      ctx.fillStyle = "#E6B84C";
      ctx.fillRect(40, 484, Math.min(barW, (en.Us / maxE) * barW), 40);

      // Bar labels beside each energy bar.
      ctx.save();
      ctx.fillStyle = "#F4EFE6";
      ctx.font = "600 56px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("KE", 40 + barW + 24, 450);
      ctx.fillText("Spring PE", 40 + barW + 24, 504);
      ctx.restore();

      ctx.fillStyle = "#F3EAD6";
      ctx.font = "600 56px system-ui, sans-serif";
      const kFit = fitKThroughOrigin(state.recordedPoints);
      ctx.fillText("KE " + en.K.toFixed(2) + " J, Spring PE " + en.Us.toFixed(2) + " J", 40, 580);
      ctx.fillText("Total E " + en.E.toFixed(2) + " J", 40, 650);
      ctx.fillStyle = "#B8B2A6";
      ctx.fillText("Fit k = " + kFit.toFixed(1) + " N/m" + (state.mode === "shm" ? " (from graph)" : ""), 40, 720);
    }

    // Disclaimer moved off the board into the preview overlay.

    tex.needsUpdate = true;
  }

  return { mesh, draw };
}

export function initSpringsVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  if (!enterBtn) return null;

  const state = createSpringsVRState();
  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let overlayRefs = null;
  let sessionCtrl = null;
  let vrInput = null;
  let comfort = null;
  let panel = null;
  let telemetry = null;
  let simActive = false;
  let dirtyHUD = true;
  let accum = 0;
  let hudTimer = 0;

  const originY = 1.05;
  const originZ = -0.95;
  const COIL_COUNT = 28;
  let coilInst = null;
  let massBlock = null;
  let anchorWall = null;
  let eqMarker = null;
  let forceArrow = null;
  const dummy = new THREE.Object3D();

  const matOrder = ["A", "B", "C"];

  function buildScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1018);

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.05, 40);
    camera.position.set(0, 1.42, 1.06);
    camera.lookAt(0, originY + 0.04, originZ);
    // The ?xrsim=1 preview can be a tall per-eye view (1832x1920). Pull the preview camera
    // back along its view axis so both side panels sit fully inside that view. Headset poses are unaffected.
    if (isSimFlag()) {
      const target = new THREE.Vector3(0, originY + 0.04, originZ);
      const dir = camera.position.clone().sub(target).normalize();
      const dist = camera.position.distanceTo(target);
      const aspect = window.innerWidth / Math.max(1, window.innerHeight);
      const back = aspect < 1.2 ? 1.35 : 0;
      camera.position.copy(target).addScaledVector(dir, dist + back);
      camera.lookAt(target);
    }

    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    scene.add(new THREE.HemisphereLight(0xf3ead6, 0x111827, 0.95));
    const keyLight = new THREE.DirectionalLight(0xfff3d6, 0.9);
    keyLight.position.set(2.0, 3.5, 2.0);
    scene.add(keyLight);

    // Tabletop test stand base
    const basePlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 0.05, 0.44),
      new THREE.MeshLambertMaterial({ color: 0x1d2432 })
    );
    basePlate.position.set(0, originY - 0.18, originZ);
    scene.add(basePlate);

    // Vertical brass gantry + horizontal air track rail
    const rail = new THREE.Mesh(
      new THREE.BoxGeometry(0.88, 0.024, 0.05),
      new THREE.MeshLambertMaterial({ color: 0x94a3b8 })
    );
    rail.position.set(0, originY - 0.13, originZ);
    scene.add(rail);

    anchorWall = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.48, 0.18),
      new THREE.MeshLambertMaterial({ color: 0x2b6cb0 })
    );
    anchorWall.position.set(-0.42, originY + 0.06, originZ);
    scene.add(anchorWall);

    // Equilibrium marker (Brass Gold)
    eqMarker = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, 0.28, 0.008),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, toneMapped: false })
    );
    eqMarker.position.set(0, originY + 0.04, originZ - 0.12);
    scene.add(eqMarker);

    // Procedural helical spring coil via InstancedMesh (1 draw call, <= 900 tris)
    const coilGeo = new THREE.TorusGeometry(0.036, 0.006, 6, 12);
    const coilMat = new THREE.MeshLambertMaterial({ color: 0x7ce8e0 });
    coilInst = new THREE.InstancedMesh(coilGeo, coilMat, COIL_COUNT);
    scene.add(coilInst);

    // Mass Block (Observatory Cyan)
    massBlock = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.11, 0.11),
      new THREE.MeshLambertMaterial({ color: 0x56b4e9 })
    );
    scene.add(massBlock);

    // Restoring Force Arrow
    forceArrow = new THREE.ArrowHelper(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(), 0.2, 0xe6b84c);
    scene.add(forceArrow);

    panel = createVRPanel({
      title: "Springs & SHM",
      width: 1024,
      height: 1180,
      worldWidth: 0.78,
      fontPx: 62,
      columns: 3,
      buttons: getSpringsPanelButtons(state),
      THREE,
    });
    panel.mesh.position.set(1.04, originY + 0.06, -0.88);
    panel.mesh.rotation.y = -28 * (Math.PI / 180);
    scene.add(panel.mesh);

    telemetry = createTelemetryBoard();
    telemetry.mesh.position.set(-1.06, originY + 0.08, -0.90);
    telemetry.mesh.rotation.y = 26 * (Math.PI / 180);
    scene.add(telemetry.mesh);

    comfort = createVRComfort({
      snapAngleDeg: 30,
      viewpoints: SV_VIEWPOINTS,
      initialViewpointId: "front",
      rig,
    });

    syncVisuals();
    refreshHUD();
  }

  function syncVisuals() {
    const xVis = Math.max(-0.32, Math.min(0.32, state.x));
    const massScale = Math.cbrt(state.m / 1.5);
    massBlock.scale.setScalar(massScale);

    if (!state.vertical) {
      const startX = -0.38;
      const endX = xVis;
      massBlock.position.set(endX + 0.06, originY + 0.04, originZ);
      eqMarker.position.set(0.06, originY + 0.04, originZ - 0.12);
      eqMarker.rotation.z = 0;

      for (let i = 0; i < COIL_COUNT; i++) {
        const u = (i + 0.5) / COIL_COUNT;
        const cx = startX + u * (endX - startX);
        dummy.position.set(cx, originY + 0.04, originZ);
        dummy.rotation.set(0, Math.PI / 2, u * Math.PI * 0.15);
        dummy.updateMatrix();
        coilInst.setMatrixAt(i, dummy.matrix);
      }
      coilInst.instanceMatrix.needsUpdate = true;

      const Fs = -state.k * state.x;
      forceArrow.position.copy(massBlock.position);
      forceArrow.setDirection(new THREE.Vector3(Fs >= 0 ? 1 : -1, 0, 0));
      forceArrow.setLength(Math.min(0.32, Math.max(0.04, Math.abs(Fs) * 0.008)));
    } else {
      const topY = originY + 0.42;
      const endY = topY - 0.24 - xVis * 0.65;
      massBlock.position.set(0, endY - 0.06, originZ);
      const xEqVis = staticEquilibrium(state.m, state.k, G);
      eqMarker.position.set(0, topY - 0.24 - xEqVis * 0.65 - 0.06, originZ - 0.12);
      eqMarker.rotation.z = Math.PI / 2;

      for (let i = 0; i < COIL_COUNT; i++) {
        const u = (i + 0.5) / COIL_COUNT;
        const cy = topY + u * (endY - topY);
        dummy.position.set(0, cy, originZ);
        dummy.rotation.set(Math.PI / 2, 0, 0);
        dummy.updateMatrix();
        coilInst.setMatrixAt(i, dummy.matrix);
      }
      coilInst.instanceMatrix.needsUpdate = true;

      const Fs = -state.k * state.x;
      forceArrow.position.copy(massBlock.position);
      forceArrow.setDirection(new THREE.Vector3(0, Fs <= 0 ? 1 : -1, 0));
      forceArrow.setLength(Math.min(0.32, Math.max(0.04, Math.abs(Fs) * 0.008)));
    }
  }

  function refreshHUD() {
    dirtyHUD = false;
    panel.mesh.visible = state.hudVisible;
    telemetry.mesh.visible = state.hudVisible;
    const buttons = getSpringsPanelButtons(state);
    // Blank the long labels so the kit does not draw them past the button edge;
    // paintWrappedConsoleLabels redraws them wrapped at 56 px.
    panel.setButtons(buttons.map((b) => (WRAP_IDS.has(b.id) ? { ...b, label: " " } : b)));
    panel.render();
    paintWrappedConsoleLabels(panel, buttons);
    paintExitPanelButton(panel, "exit");
    telemetry.draw(state);
  }

  function handleAction(id) {
    if (id.startsWith("mode:")) {
      state.mode = id.slice(5);
      if (state.mode === "equilibrium") {
        state.vertical = true;
        state.c = 0.8;
      } else if (state.mode === "shm") {
        state.c = 0.0;
        state.x = 0.20;
        state.v = 0.0;
      } else if (state.mode === "damping") {
        state.c = 0.4;
        state.x = 0.25;
        state.v = 0.0;
      }
    } else if (id === "orient") {
      state.vertical = !state.vertical;
    } else if (id === "play") {
      state.playing = !state.playing;
    } else if (id === "reset") {
      state.x = 0.20;
      state.v = 0.0;
      state.t = 0.0;
    } else if (id === "k+") {
      state.k = state.k >= 350 ? 50 : state.k + 50;
    } else if (id === "m+") {
      state.m = state.m >= 4.0 ? 0.5 : +(state.m + 0.5).toFixed(1);
    } else if (id === "cCrit") {
      if (state.mode === "elasticity") {
        const idx = (matOrder.indexOf(state.materialId) + 1) % matOrder.length;
        state.materialId = matOrder[idx];
      } else {
        state.c = state.c > 0 ? 0 : +criticalDamping(state.m, state.k).toFixed(2);
      }
    } else if (id === "slow") {
      state.timeScale = state.timeScale < 1 ? 1.0 : 0.25;
    } else if (id === "view") {
      state.viewpointId = state.viewpointId === "front" ? "graph" : "front";
      comfort.jumpToViewpoint(state.viewpointId);
    } else if (id === "recenter") {
      state.seated = !state.seated;
      comfort.setHeightOffset(state.seated ? -0.35 : 0);
    }
    syncVisuals();
    if (id === "exit") {
      simActive = false;
      setOverlayVisible(false);
      if (sessionCtrl && sessionCtrl.isActive()) sessionCtrl.exitVR();
      return;
    }
    dirtyHUD = true;
  }

  function setOverlayVisible(show) {
    if (!overlayRefs) return;
    overlayRefs.overlay.style.display = show ? "flex" : "none";
    for (const child of document.body.children) {
      if (child === overlayRefs.overlay) continue;
      if (show) {
        if (child.dataset.svPrevVis === undefined) child.dataset.svPrevVis = child.style.visibility || "";
        child.style.visibility = "hidden";
      } else if (child.dataset.svPrevVis !== undefined) {
        child.style.visibility = child.dataset.svPrevVis;
        delete child.dataset.svPrevVis;
      }
    }
  }

  function ensureRenderer() {
    if (renderer) return;
    overlayRefs = createOverlay();
    styleExitOverlayButton(overlayRefs.exitBtn);
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.xr.enabled = true;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    overlayRefs.overlay.appendChild(renderer.domElement);

    buildScene();

    vrInput = new VRInput(THREE, renderer, rig, {
      interactables: [panel.mesh],
      onSelect: (hit) => {
        if (hit && hit.object === panel.mesh && hit.uv) {
          const btn = panel.hitTestUV(hit.uv.x, hit.uv.y);
          if (btn) handleAction(btn.id);
        }
      },
      onSecondaryPress: () => {
        state.hudVisible = !state.hudVisible;
        dirtyHUD = true;
      },
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let dragging = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let dragStartDisp = 0;
    renderer.domElement.addEventListener("pointerdown", (ev) => {
      if (!simActive) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([panel.mesh], false);
      if (hits.length && hits[0].uv) {
        const btn = panel.hitTestUV(hits[0].uv.x, hits[0].uv.y);
        if (btn) { handleAction(btn.id); return; }
      }
      dragging = true;
      dragStartX = ev.clientX;
      dragStartY = ev.clientY;
      dragStartDisp = state.x;
    });
    window.addEventListener("pointermove", (ev) => {
      if (!dragging || !simActive) return;
      const dx = (ev.clientX - dragStartX) / Math.max(200, window.innerWidth);
      const dy = (ev.clientY - dragStartY) / Math.max(200, window.innerHeight);
      const delta = state.vertical ? dy * 0.6 : dx * 0.6;
      state.x = Math.max(-0.35, Math.min(0.35, dragStartDisp + delta));
      state.v = 0;
      syncVisuals();
      telemetry.draw(state);
    });
    window.addEventListener("pointerup", () => { dragging = false; });
    window.addEventListener("pointercancel", () => { dragging = false; });

    sessionCtrl = createVRSession({
      renderer,
      onBuildRig: () => { if (!rig.parent) scene.add(rig); },
      onSessionStart: () => { setOverlayVisible(true); },
      onSessionEnd: () => { if (!simActive) setOverlayVisible(false); },
    });

    overlayRefs.exitBtn.addEventListener("click", () => {
      simActive = false;
      setOverlayVisible(false);
      renderer.setAnimationLoop(null);
      if (sessionCtrl.isActive()) sessionCtrl.exitVR();
    });

    window.addEventListener("resize", () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    let lastTs = performance.now();
    renderer.setAnimationLoop((ts) => {
      const frameDt = Math.min(0.05, (ts - lastTs) / 1000);
      lastTs = ts;

      if (state.playing) {
        accum += frameDt * state.timeScale;
        let steps = 0;
        while (accum >= RK4_DT && steps < 24) {
          stepSpringRK4(state, RK4_DT);
          accum -= RK4_DT;
          steps++;
        }
        syncVisuals();
        hudTimer += frameDt;
        if (hudTimer >= 0.12) {
          hudTimer = 0;
          telemetry.draw(state);
        }
      }

      if (vrInput && sessionCtrl.isActive()) {
        const axes = vrInput.update();
        if (axes && Math.abs(axes.rightX || 0) > 0.01) {
          comfort.updateSnapTurn(axes.rightX, ts);
        }
      }

      if (dirtyHUD) refreshHUD();
      renderer.render(scene, camera);

      window.__springsVR = {
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
        state: { ...state },
      };
    });
  }

  enterBtn.addEventListener("click", async () => {
    ensureRenderer();
    if (await isWebXRSupported(navigator)) {
      await sessionCtrl.enterVR();
    } else {
      simActive = true;
      setOverlayVisible(true);
    }
  });

  if (isSimFlag()) {
    ensureRenderer();
    simActive = true;
    setOverlayVisible(true);
  }

  return { state };
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initSpringsVR(), { once: true });
  } else {
    initSpringsVR();
  }
}
