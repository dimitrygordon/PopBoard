// Build a Star Quest 3S WebXR experience & ?xrsim=1 desktop preview.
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
  DIORAMA_Z,
  STARS_MODES,
  STARS_VIEWPOINTS,
  STARS_PALETTE,
  STARS_BUDGET,
  LAB_PROMPT_TEXT,
  mainSequence,
  hrPlotCoords,
  formatSci,
  createStarsVRState,
  layoutStarsPanel,
  hitTestStarsPanel,
  STARS_PANEL_FONT,
  STARS_PANEL_W,
  EXIT_VR_ID,
  EXIT_VR_FILL,
  EXIT_VR_BORDER,
  EXIT_VR_TEXT,
  hitPxAtStandardScale,
} from "./stars-vr-model.js";
import { PX_PER_M, instrumentContext, summarizeSamples } from "./stars-vr-effective.js";

const TARGET_EFFECTIVE = 56.5;
const hudSamples = { console: [], telemetry: [], hr: [] };

function worldWidthForCanvas(canvasW) {
  return (TARGET_EFFECTIVE * canvasW) / (STARS_PANEL_FONT * PX_PER_M);
}

const CONSOLE_BUTTONS = [
  { id: "m_red", label: "0.2 Msun" },
  { id: "m_sun", label: "1.0 Msun" },
  { id: "m_mass", label: "10 Msun" },
  { id: "m_down", label: "Mass -" },
  { id: "m_up", label: "Mass +" },
  { id: "squeeze", label: "Squeeze" },
  { id: "cutaway", label: "Cutaway" },
  { id: "life", label: "Play Life" },
  { id: "view", label: "Viewpoint" },
  { id: "height", label: "Stand/Sit" },
];
const TELEMETRY_BUTTONS = [
  { id: "mode_next", label: "Next Mode" },
  { id: "explode", label: "Explode" },
  { id: "got_it", label: "Got It" },
  { id: "getting_there", label: "Getting There" },
];

function formatPanelLum(L) {
  const exponent = Math.floor(Math.log10(Math.max(L, 1e-12)));
  if (exponent === 0) return L.toFixed(2) + " Lsun";
  return formatSci(L) + " Lsun";
}

function createOwnedStarsPanel(name, buttons, readoutCount, withExit) {
  const layout0 = layoutStarsPanel(buttons, readoutCount, withExit);
  const canvas = document.createElement("canvas");
  canvas.width = layout0.width;
  canvas.height = layout0.height;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const worldW = worldWidthForCanvas(layout0.width);
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW, worldW * (layout0.height / layout0.width)),
    new THREE.MeshBasicMaterial({ map: tex, toneMapped: false })
  );
  instrumentContext(ctx, canvas, name, worldW, hudSamples[name]);
  let layout = layout0;
  let title = "";
  let readouts = [];
  let exitOn = withExit;

  function fitCanvas() {
    if (canvas.width === layout.width && canvas.height === layout.height) return;
    canvas.width = layout.width;
    canvas.height = layout.height;
    mesh.geometry.dispose();
    const worldW = worldWidthForCanvas(layout.width);
    mesh.geometry = new THREE.PlaneGeometry(worldW, worldW * (layout.height / layout.width));
    tex.needsUpdate = true;
  }

  function render() {
    layout = layoutStarsPanel(buttons, readouts.length, exitOn);
    fitCanvas();
    hudSamples[name].length = 0;
    ctx.fillStyle = "#131B26";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 " + STARS_PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(title, 28, 92);
    const rowPitch = STARS_PANEL_FONT + 24;
    readouts.forEach((row, i) => {
      const y = 156 + i * rowPitch;
      ctx.font = "700 " + STARS_PANEL_FONT + "px Inter, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#F4EFE6";
      ctx.textAlign = "left";
      ctx.fillText(row.label, 28, y);
      ctx.textAlign = "right";
      ctx.fillText(String(row.value), canvas.width - 28, y);
    });
    for (const b of layout.buttons) {
      const exit = b.id === EXIT_VR_ID;
      ctx.fillStyle = exit ? EXIT_VR_FILL : "#1C2736";
      ctx.fillRect(b.x, b.y, b.width, b.height);
      ctx.strokeStyle = exit ? EXIT_VR_BORDER : "#33465E";
      ctx.lineWidth = 3;
      ctx.strokeRect(b.x, b.y, b.width, b.height);
      ctx.fillStyle = exit ? EXIT_VR_TEXT : "#F4EFE6";
      ctx.font = "700 " + STARS_PANEL_FONT + "px Inter, system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.label, b.x + b.width / 2, b.y + b.height / 2);
    }
    tex.needsUpdate = true;
  }

  return {
    mesh,
    canvas,
    render,
    setTitle(next) { title = next; },
    setReadouts(next) { readouts = next; },
    setExit(next) { exitOn = !!next; },
    hitTestUV(u, v) {
      return hitTestStarsPanel(layout, u * canvas.width, (1 - v) * canvas.height);
    },
  };
}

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
  overlay.id = "starsVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Build a Star VR View");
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
  badge.textContent = "Build a Star VR Preview (Quest 3S WebXR ready)";
  Object.assign(badge.style, {
    background: "rgba(19,27,38,0.94)",
    color: "#F4EFE6",
    border: "1px solid #56B4E9",
    borderRadius: "12px",
    padding: "12px",
    font: "600 14px/1.3 system-ui, sans-serif",
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "starsVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#1C2736",
    color: "#F4EFE6",
    border: "2px solid #D55E00",
    borderRadius: "999px",
    padding: "8px 14px",
    font: "700 14px/1.2 system-ui, sans-serif",
    minHeight: "44px",
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  return { overlay, exitBtn, badge };
}

function createHRMiniPlotMesh() {
  const canvas = document.createElement("canvas");
  canvas.width = 800;
  canvas.height = 800;
  const ctx = canvas.getContext("2d");
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const hrWorldW = worldWidthForCanvas(800);
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(hrWorldW, hrWorldW), mat);
  instrumentContext(ctx, canvas, "hr", hrWorldW, hudSamples.hr);

  function redraw(snap) {
    ctx.fillStyle = "#0B1220";
    hudSamples.hr.length = 0;
    ctx.fillRect(0, 0, 800, 800);
    ctx.strokeStyle = "#94A3B8";
    ctx.lineWidth = 3;
    ctx.strokeRect(70, 100, 660, 600);

    // Spectral class letters O B A F G K M along the top
    const classes = ["O", "B", "A", "F", "G", "K", "M"];
    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 " + STARS_PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    classes.forEach((cls, i) => {
      const px = 110 + (i / (classes.length - 1)) * 580;
      ctx.fillText(cls, px, 72);
    });

    // Main sequence band
    ctx.strokeStyle = STARS_PALETTE.hrBand;
    ctx.lineWidth = 14;
    ctx.lineCap = "round";
    ctx.beginPath();
    const masses = [0.1, 0.3, 0.6, 1.0, 2.0, 5.0, 15.0, 40.0];
    masses.forEach((m, i) => {
      const ms = mainSequence(m);
      const pt = hrPlotCoords(ms.L, ms.teff);
      const px = 70 + pt.x * 660;
      const py = 700 - pt.y * 600;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();

    // Current star crosshair (Ice Cyan)
    const cx = 70 + snap.hr.x * 660;
    const cy = 700 - snap.hr.y * 600;
    ctx.strokeStyle = STARS_PALETTE.hrCrosshair;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(cx - 18, cy);
    ctx.lineTo(cx + 18, cy);
    ctx.moveTo(cx, cy - 18);
    ctx.lineTo(cx, cy + 18);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#B8B2A6";
    ctx.font = "700 " + STARS_PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("H-R: log L vs T", 70, 760);
    tex.needsUpdate = true;
  }

  return { mesh, redraw };
}

export function initStarsVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  const model = createStarsVRState({ search: window.location.search, calm: parseCalmFlag() });
  const { overlay, exitBtn } = createOverlayContainer();

  let renderer = null;
  let scene = null;
  let camera = null;
  let rig = null;
  let starGroup = null;
  let shellsGroup = null;
  let arrowsGroup = null;
  let hrPlot = null;
  let consolePanel = null;
  let telemetryPanel = null;
  let comfort = null;
  let vrInput = null;
  let vrSession = null;
  let previewActive = false;
  let telemetryShowsExit = false;
  let lastTs = 0;
  let hudAccum = 0;
  let xrSupported = false;

  function buildScene() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    renderer.shadowMap.enabled = false;
    renderer.xr.enabled = true;
    overlay.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    scene.background = new THREE.Color(STARS_PALETTE.voidHex);

    camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.05, 50);
    camera.position.set(0, 1.38, 0.82);
    camera.lookAt(0, model.getDioramaCenterY(), DIORAMA_Z);

    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    comfort = createVRComfort({
      rig,
      viewpoints: STARS_VIEWPOINTS,
      onSnapTurn: () => {},
    });

    scene.add(new THREE.HemisphereLight(0x9bc4f0, 0x111827, 0.9));
    const key = new THREE.DirectionalLight(0xfff3d6, 1.1);
    key.position.set(1.5, 2.5, 1.8);
    scene.add(key);

    starGroup = new THREE.Group();
    starGroup.position.set(0, model.getDioramaCenterY(), DIORAMA_Z);
    scene.add(starGroup);

    shellsGroup = new THREE.Group();
    starGroup.add(shellsGroup);

    arrowsGroup = new THREE.Group();
    starGroup.add(arrowsGroup);

    // World-space H-R Diagram mini-plot
    hrPlot = createHRMiniPlotMesh();
    hrPlot.mesh.position.set(0.18, model.getDioramaCenterY() - 0.72, DIORAMA_Z + 0.35);
    scene.add(hrPlot.mesh);

    // Console HUD
    consolePanel = createOwnedStarsPanel("console", CONSOLE_BUTTONS, 5, true);
    scene.add(consolePanel.mesh);

    // Telemetry Board
    telemetryPanel = createOwnedStarsPanel("telemetry", TELEMETRY_BUTTONS, 4, false);
    scene.add(telemetryPanel.mesh);
    if (isSimFlag() && !vrInput) {
      vrInput = new VRInput(THREE, renderer, rig, {
        onSelectStart: (handIndex, ray) => handleControllerSelect(handIndex, ray),
      });
      window.__vrKitTarget0 = renderer.xr.getController(0);
      window.__vrKitTarget1 = renderer.xr.getController(1);
    }
    placeSidePanels();
    fitPortraitPreview();

    const raycaster = new THREE.Raycaster();
    renderer.domElement.addEventListener("pointerdown", (ev) => {
      if (!previewActive) return;
      const rect = renderer.domElement.getBoundingClientRect();
      const pointer = new THREE.Vector2(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      const targets = [];
      if (consolePanel.mesh.visible) targets.push(consolePanel.mesh);
      if (telemetryPanel.mesh.visible) targets.push(telemetryPanel.mesh);
      const hits = raycaster.intersectObjects(targets, false);
      if (!hits.length || !hits[0].uv) return;
      const target = hits[0].object === consolePanel.mesh ? consolePanel : telemetryPanel;
      const btn = target.hitTestUV(hits[0].uv.x, hits[0].uv.y);
      if (btn) handlePanelButton(btn.id);
    });

    vrSession = createVRSession({
      renderer,
      onBuildRig: () => {
        vrInput = new VRInput(THREE, renderer, rig, {
          onThumbstick: (handIndex, axes) => {
            if (handIndex === 1) {
              comfort.processThumbstick(axes.x);
              if (Math.abs(axes.y) > 0.6) {
                model.stepMass(axes.y < 0 ? 1 : -1);
                rebuildStar();
                refreshPanels();
              }
            } else if (Math.abs(axes.x) > 0.5) {
              model.setAgeU(model.state.ageU + axes.x * 0.03);
              rebuildStar();
              refreshPanels();
            }
          },
          onSelectStart: (handIndex, ray) => handleControllerSelect(handIndex, ray),
          onSecondaryButton: (handIndex) => {
            if (handIndex === 1) {
              model.state.consoleVisible = !model.state.consoleVisible;
              consolePanel.mesh.visible = model.state.consoleVisible;
              telemetryShowsExit = !model.state.consoleVisible;
              refreshPanels();
            } else {
              const y = model.toggleHeight();
              starGroup.position.y = y;
              hrPlot.mesh.position.y = y - 0.62;
              placeSidePanels();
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

    rebuildStar();
    refreshPanels();
    window.addEventListener("resize", onResize);
  }

  function meshInFrame(mesh, margin) {
    mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld(true);
    const pos = mesh.geometry.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).project(camera);
      if (v.x < -1 + margin || v.x > 1 - margin || v.y < -1 + margin || v.y > 1 - margin) return false;
    }
    return true;
  }

  function framingReport() {
    const panels = [
      { name: "console", mesh: consolePanel.mesh },
      { name: "telemetry", mesh: telemetryPanel.mesh },
      { name: "hr", mesh: hrPlot.mesh },
    ];
    return {
      width: window.innerWidth,
      height: window.innerHeight,
      fov: camera.fov,
      aspect: camera.aspect,
      panels: panels.map((p) => ({ name: p.name, inFrame: meshInFrame(p.mesh, 0.02) })),
      allInFrame: panels.every((p) => meshInFrame(p.mesh, 0.02)),
    };
  }

  function fitPortraitPreview() {
    if (!camera) return;
    camera.fov = 72;
    camera.updateProjectionMatrix();
    if (camera.aspect >= 1) return;
    for (let fov = 72; fov <= 120; fov += 1) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
      if (meshInFrame(consolePanel.mesh, 0.02) && meshInFrame(telemetryPanel.mesh, 0.02) && meshInFrame(hrPlot.mesh, 0.02)) return;
    }
  }

  function onResize() {
    if (!renderer || !camera) return;
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    placeSidePanels();
    fitPortraitPreview();
  }

  function rebuildStar() {
    while (shellsGroup.children.length) shellsGroup.remove(shellsGroup.children[0]);
    const snap = model.getSnapshot();
    const R = snap.displayRadiusM * (1 + snap.xPerturb);
    const phiLen = snap.cutaway ? Math.PI * 1.5 : Math.PI * 2;
    const phiStart = snap.cutaway ? Math.PI : 0;

    // Outer photosphere colored by physical blackbody tintForTemperature
    const surfaceColor = new THREE.Color(snap.tint || "#FFF1D0");
    const outerMesh = new THREE.Mesh(
      new THREE.SphereGeometry(R, 32, 24, phiStart, phiLen),
      new THREE.MeshStandardMaterial({
        color: surfaceColor,
        emissive: surfaceColor,
        emissiveIntensity: 0.45,
        roughness: 0.5,
        side: THREE.DoubleSide,
      })
    );
    shellsGroup.add(outerMesh);

    // Nested interior cutaway shells (Tesla-verified boundaries)
    if (snap.cutaway) {
      snap.shells.shells.forEach((shell, idx) => {
        const rShell = Math.max(0.02, R * shell.outer * 0.985);
        const col = new THREE.Color(shell.color);
        const mat = new THREE.MeshStandardMaterial({
          color: col,
          emissive: col,
          emissiveIntensity: idx === 0 ? 0.75 : 0.35,
          roughness: 0.55,
          side: THREE.DoubleSide,
        });
        const shellPhiStart = idx === 0 ? 0 : phiStart;
        const shellPhiLen = idx === 0 ? Math.PI * 2 : phiLen;
        const mesh = new THREE.Mesh(new THREE.SphereGeometry(rShell, 28, 20, shellPhiStart, shellPhiLen), mat);
        if (snap.explodedOffsetM > 0 && idx > 0) {
          mesh.position.z = snap.explodedOffsetM * (idx / snap.shells.shells.length);
        }
        shellsGroup.add(mesh);
      });
    }

    const vp = STARS_VIEWPOINTS[model.state.viewpointIndex];
    starGroup.rotation.y = THREE.MathUtils.degToRad(vp.yawDeg);
    rebuildForceArrows(snap, R);
  }

  function rebuildForceArrows(snap, R) {
    while (arrowsGroup.children.length) arrowsGroup.remove(arrowsGroup.children[0]);
    const showArrows = snap.mode === "equilibrium" || snap.mode === "sandbox" || model.state.squeezing;
    if (!showArrows) return;

    const gLen = 0.08 * Math.min(2.2, snap.forces.gravity);
    const pLen = 0.08 * Math.min(2.2, snap.forces.pressure);

    // 4 radial directions around the equator: inward gravity (amber) & outward pressure (cyan)
    const dirs = [
      new THREE.Vector3(1, 0, 0),
      new THREE.Vector3(-1, 0, 0),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(0, -1, 0),
    ];
    for (const d of dirs) {
      const originOut = d.clone().multiplyScalar(R + 0.02);
      const pArrow = new THREE.ArrowHelper(d, originOut, pLen, 0x56b4e9, 0.025, 0.016);
      const originIn = d.clone().multiplyScalar(R + 0.02 + gLen);
      const gArrow = new THREE.ArrowHelper(d.clone().negate(), originIn, gLen, 0xe69f00, 0.025, 0.016);
      arrowsGroup.add(pArrow, gArrow);
    }
  }

  function refreshPanels() {
    const snap = model.getSnapshot();
    const ms = snap.mainSequence;
    consolePanel.setTitle(ms.mass.toFixed(2) + " Msun (" + ms.spectral + ")");
    consolePanel.setReadouts([
      { label: "T_eff", value: Math.round(ms.teff) + " K" },
      { label: "L", value: formatPanelLum(ms.L) },
      { label: "R", value: ms.R.toFixed(2) + " Rsun" },
      { label: "Lifetime", value: snap.lifetimeText === "about 1 trillion years or more" ? "> 1 trillion yr" : snap.lifetimeText },
      { label: "Scale", value: snap.sizeClampLabel === "none" ? "1:1 solar" : snap.sizeClampLabel },
    ]);
    consolePanel.render();

    telemetryPanel.setTitle("Interior: " + snap.shells.kind);
    telemetryPanel.setReadouts([
      { label: "Core T_c", value: (ms.Tc / 1e6).toFixed(1) + " MK" },
      { label: "CNO Mix", value: Math.round(ms.cno * 100) + "% CNO" },
      { label: "Remnant", value: snap.fate.remnant },
      { label: "Self-Check", value: snap.selfCheck },
    ]);
    telemetryPanel.setExit(telemetryShowsExit);
    telemetryPanel.render();

    hrPlot.redraw(snap);
  }

  function handleControllerSelect(i, ray) {
    if (!ray || !consolePanel || !telemetryPanel) return null;
    const targets = [];
    if (consolePanel.mesh.visible) targets.push(consolePanel.mesh);
    if (telemetryPanel.mesh.visible) targets.push(telemetryPanel.mesh);
    let hits = [];
    if (vrInput) {
      hits = vrInput.hitTest(ray, targets);
    } else {
      const raycaster = new THREE.Raycaster();
      raycaster.set(ray.origin, ray.dir);
      hits = raycaster.intersectObjects(targets, false);
    }
    if (!hits.length || !hits[0].uv) return null;
    const target = hits[0].object === consolePanel.mesh ? consolePanel : telemetryPanel;
    const btn = target.hitTestUV(hits[0].uv.x, hits[0].uv.y);
    if (btn) handlePanelButton(btn.id);
    return btn;
  }

  function rayAtButton(id) {
    if (!consolePanel || !camera) return null;
    const layout = layoutStarsPanel(CONSOLE_BUTTONS, 5, true);
    const b = layout.buttons.find((item) => item.id === id);
    if (!b) return null;
    consolePanel.mesh.updateWorldMatrix(true, false);
    camera.updateMatrixWorld(true);
    const u = (b.x + b.width / 2) / consolePanel.canvas.width;
    const v = 1 - (b.y + b.height / 2) / consolePanel.canvas.height;
    const local = new THREE.Vector3((u - 0.5) * consolePanel.mesh.geometry.parameters.width, (v - 0.5) * consolePanel.mesh.geometry.parameters.height, 0);
    const world = local.applyMatrix4(consolePanel.mesh.matrixWorld);
    const origin = new THREE.Vector3();
    camera.getWorldPosition(origin);
    return { origin, dir: world.sub(origin).normalize() };
  }

  function handlePanelButton(id) {
    if (id === EXIT_VR_ID) {
      exitPreview();
      return;
    }
    if (id === "m_red") model.setMass(0.2);
    else if (id === "m_sun") model.setMass(1.0);
    else if (id === "m_mass") model.setMass(10.0);
    else if (id === "m_down") model.stepMass(-2);
    else if (id === "m_up") model.stepMass(2);
    else if (id === "squeeze") {
      model.setMode("equilibrium");
      model.triggerSqueeze();
      if (model.state.calm) model.stepSqueeze(0.25);
    } else if (id === "cutaway") model.toggleCutaway();
    else if (id === "life") model.state.playingLife = !model.state.playingLife;
    else if (id === "explode") model.toggleExplode();
    else if (id === "mode_next") {
      const idx = (STARS_MODES.indexOf(model.state.mode) + 1) % STARS_MODES.length;
      model.setMode(STARS_MODES[idx]);
    } else if (id === "view") model.cycleViewpoint();
    else if (id === "height") {
      const y = model.toggleHeight();
      starGroup.position.y = y;
      hrPlot.mesh.position.y = y - 0.62;
      placeSidePanels();
    } else if (id === "got_it") model.state.selfCheck = "Got It";
    else if (id === "getting_there") model.state.selfCheck = "Getting There";
    rebuildStar();
    refreshPanels();
  }

  function placeSidePanels() {
    const eye = new THREE.Vector3();
    if (camera) {
      camera.updateMatrixWorld(true);
      camera.getWorldPosition(eye);
    }
    else eye.set(0, model.getDioramaCenterY() + 0.08, 0.82);
    const panelY = eye.y - 0.15;
    const arcR = 1.20;
    const yaw = 30 * Math.PI / 180;
    const forward = new THREE.Vector3(0, 0, -1);
    if (camera) {
      camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() < 1e-6) forward.set(0, 0, -1);
      forward.normalize();
    }
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const ahead = arcR * Math.cos(yaw);
    const side = arcR * Math.sin(yaw);
    telemetryPanel.mesh.position.set(
      eye.x + forward.x * ahead - right.x * side,
      panelY,
      eye.z + forward.z * ahead - right.z * side,
    );
    consolePanel.mesh.position.set(
      eye.x + forward.x * ahead + right.x * side,
      panelY,
      eye.z + forward.z * ahead + right.z * side,
    );
    telemetryPanel.mesh.lookAt(eye.x, panelY, eye.z);
    consolePanel.mesh.lookAt(eye.x, panelY, eye.z);
    telemetryPanel.mesh.rotation.set(0, telemetryPanel.mesh.rotation.y, 0);
    consolePanel.mesh.rotation.set(0, consolePanel.mesh.rotation.y, 0);
    if (isSimFlag() && camera) {
      const viewQ = new THREE.Quaternion();
      camera.getWorldQuaternion(viewQ);
      telemetryPanel.mesh.quaternion.copy(viewQ);
      consolePanel.mesh.quaternion.copy(viewQ);
    }
    telemetryPanel.mesh.scale.set(1, 1, 1);
    consolePanel.mesh.scale.set(1, 1, 1);
    if (hrPlot) {
      hrPlot.mesh.position.set(
        eye.x + forward.x * 1.15,
        eye.y - 0.62,
        eye.z + forward.z * 1.15,
      );
      hrPlot.mesh.lookAt(eye.x, eye.y - 0.62, eye.z);
    }
  }

  function tick(ts) {
    const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
    lastTs = ts;
    if (vrInput) vrInput.update();
    const animated = model.state.squeezing || model.state.playingLife;
    model.advance(dt);
    if (animated) {
      rebuildStar();
      hudAccum += dt;
      if (hudAccum >= 0.14) {
        hudAccum = 0;
        refreshPanels();
      }
    }
    renderer.render(scene, camera);
  }

  function enterPreview() {
    buildScene();
    previewActive = true;
    if (enterBtn) enterBtn.hidden = true;
    const bar = document.querySelector(".bar");
    if (bar) bar.style.display = "none";
    overlay.style.display = "flex";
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
    const bar = document.querySelector(".bar");
    if (bar) bar.style.display = "";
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
    getBudget: () => ({
      drawCalls: renderer ? renderer.info.render.calls : 0,
      triangles: renderer ? renderer.info.render.triangles : 0,
      limits: STARS_BUDGET,
    }),
    effective: () => ({
      console: summarizeSamples(hudSamples.console, "console", worldWidthForCanvas(STARS_PANEL_W), consolePanel ? consolePanel.canvas : { width: STARS_PANEL_W, height: 1 }),
      telemetry: summarizeSamples(hudSamples.telemetry, "telemetry", worldWidthForCanvas(STARS_PANEL_W), telemetryPanel ? telemetryPanel.canvas : { width: STARS_PANEL_W, height: 1 }),
      hr: summarizeSamples(hudSamples.hr, "hr", worldWidthForCanvas(800), { width: 800, height: 800 }),
    }),
    framing: () => (consolePanel && telemetryPanel && hrPlot ? framingReport() : { allInFrame: false, panels: [] }),
    legibility: () => {
      if (!camera || !consolePanel || !telemetryPanel || !hrPlot) return [];
      const eye = new THREE.Vector3();
      camera.getWorldPosition(eye);
      const rows = [];
      const addPanel = (name, mesh, canvas, samples) => {
        if (!mesh.visible) return;
        mesh.updateWorldMatrix(true, false);
        const center = new THREE.Vector3();
        mesh.getWorldPosition(center);
        const dist = center.distanceTo(eye);
        const worldH = mesh.geometry.parameters.height;
        for (const sample of samples) {
          const glyphM = sample.drawn * worldH / canvas.height;
          rows.push({ kind: "panel", name, text: sample.text, dist, deg: Math.atan(glyphM / dist) * 180 / Math.PI });
        }
      };
      addPanel("console", consolePanel.mesh, consolePanel.canvas, hudSamples.console);
      addPanel("telemetry", telemetryPanel.mesh, telemetryPanel.canvas, hudSamples.telemetry);
      addPanel("hr", hrPlot.mesh, hrPlot.mesh.material.map.image, hudSamples.hr);
      return rows;
    },
    buttons: () => {
      if (!consolePanel || !telemetryPanel) return { minStandardPx: 0, rows: [] };
      const worldW = worldWidthForCanvas(STARS_PANEL_W);
      const rows = [];
      for (const panel of [consolePanel, telemetryPanel]) {
        const layout = layoutStarsPanel(panel === consolePanel ? CONSOLE_BUTTONS : TELEMETRY_BUTTONS, panel === consolePanel ? 5 : 4, panel === consolePanel);
        for (const b of layout.buttons) {
          rows.push({ panel: panel === consolePanel ? "console" : "telemetry", id: b.id, canvasH: b.height, standardPx: hitPxAtStandardScale(b.height, STARS_PANEL_W, worldW) });
        }
      }
      return { minStandardPx: Math.min(...rows.map((r) => r.standardPx)), rows };
    },
    enterPreview,
    exitPreview,
    selectRay: (i, ray) => handleControllerSelect(i, ray),
    rayAtButton: (id) => rayAtButton(id),
    aimKit: (i, id) => {
      buildScene();
      if (!vrInput) {
        vrInput = new VRInput(THREE, renderer, rig, {
          onSelectStart: (handIndex, ray) => handleControllerSelect(handIndex, ray),
        });
      }
      window.__vrKitTarget0 = renderer.xr.getController(0);
      window.__vrKitTarget1 = renderer.xr.getController(1);
      const ray = rayAtButton(id);
      const controller = renderer.xr.getController(i);
      const auto = controller.matrixAutoUpdate;
      controller.matrixAutoUpdate = true;
      controller.position.copy(ray.origin);
      const aim = new THREE.Matrix4().lookAt(ray.origin, ray.origin.clone().add(ray.dir), new THREE.Vector3(0, 1, 0));
      controller.quaternion.setFromRotationMatrix(aim);
      controller.updateMatrixWorld(true);
      controller.matrixAutoUpdate = auto;
    },
    panelClear: () => {
      const eye = new THREE.Vector3();
      camera.getWorldPosition(eye);
      const raycaster = new THREE.Raycaster();
      for (const mesh of [consolePanel.mesh, telemetryPanel.mesh]) {
        if (!mesh.visible) continue;
        mesh.updateWorldMatrix(true, false);
        const center = new THREE.Vector3();
        mesh.getWorldPosition(center);
        const dir = center.clone().sub(eye);
        const dist = dir.length();
        raycaster.set(eye, dir.normalize());
        const hits = raycaster.intersectObjects(scene.children, true);
        for (const hit of hits) {
          if (hit.object === mesh) break;
          if (hit.object === consolePanel.mesh || hit.object === telemetryPanel.mesh) continue;
          if (hit.point && hit.point.y < eye.y - 0.7) continue;
          if (hit.distance < dist - 0.02) return false;
        }
      }
      return true;
    },
    hideConsole: () => {
      model.state.consoleVisible = false;
      consolePanel.mesh.visible = false;
      telemetryShowsExit = true;
      refreshPanels();
    },
    exited: () => overlay.style.display === "none",
    labPrompt: LAB_PROMPT_TEXT,
  };
  window.__starsVR = api;

  if (isSimFlag()) {
    enterPreview();
  }

  return api;
}

if (typeof document !== "undefined") {
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => initStarsVR(), { once: true });
  } else {
    initStarsVR();
  }
}
