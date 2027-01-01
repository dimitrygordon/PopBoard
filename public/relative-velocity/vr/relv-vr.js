// Module #38: Relative Velocity Exploration Quest 3S WebXR experience & ?xrsim=1 preview.
// Vendored Three.js r170 + public/shared/vr-kit/. Strictly 1D Galilean kinematics on a stationary table.
// 3 stationary-camera inertial frames per scene, Okabe-Ito colorblind-safe palette, zero em dashes.
// Uses relv- prefix to avoid collision with Ripple Tank VR's rv- files.

import * as THREE from "../../vendor/three/three.module.min.js";
import {
  createVRSession,
  isWebXRSupported,
  VRInput,
  createVRPanel,
  createVRComfort,
  isReducedMotion,
} from "../../shared/vr-kit/index.js";
import {
  CONFIG,
  FRAMES,
  SCENE_LABELS,
  FRAME_LABELS,
  SCENE_WORLD_SPAN,
  LANE_WIDTH_M,
  DIORAMA_HEIGHTS,
  RELV_VIEWPOINTS,
  CALM_CAPTION,
  CONFUSING_PROMPT,
  STRINGS,
  readout,
  displayX,
  wrapWorldX,
  formatVelocityValue,
  formatVelocityShort,
  computeVectorStack,
  canAdvanceRiverLab,
  undoLastRiverTrial,
  clearRiverData,
  computeRiverSummary,
  createRelativeVelocityVRState,
  currentFrame,
  setScene,
  setFrame,
  toggleRiverValve,
  startBoatRun,
  resetTruckThrow,
  stepRelativeVelocityVR,
  stepCalmOnce,
  getRelvConsoleButtons,
  RELV_CONSOLE_WIDTH,
  RELV_CONSOLE_HEIGHT,
  RELV_BOARD_WIDTH,
  RELV_BOARD_HEIGHT,
} from "./relv-model.js";

import { installEffectiveTextProbe, publishEffectiveText } from "./effective-text.js";

const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';

installEffectiveTextProbe();

function isSimFlag() {
  return new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function isCalmFlag() {
  return new URLSearchParams(window.location.search).get("calm") === "1" || isReducedMotion(window);
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "relvVrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Relative Velocity VR View");
  Object.assign(overlay.style, {
    position: "fixed",
    inset: "0",
    zIndex: "9999",
    background: "#060A14",
    display: "none",
    flexDirection: "column",
    overflow: "hidden",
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
  badge.textContent = "Relative Velocity VR (Quest 3S | Stationary-Table 1D Frames)";
  Object.assign(badge.style, {
    background: "rgba(17,24,39,0.92)",
    color: "#F3EAD6",
    border: "1px solid #56B4E9",
    borderRadius: "8px",
    padding: "8px 12px",
    font: "600 14px/1.3 " + FONT_STACK,
    pointerEvents: "auto",
  });

  const exitBtn = document.createElement("button");
  exitBtn.type = "button";
  exitBtn.id = "relvVrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#1D2432",
    color: "#F3EAD6",
    border: "2px solid #E6B84C",
    borderRadius: "8px",
    padding: "10px 16px",
    minHeight: "44px",
    minWidth: "44px",
    font: "700 14px/1.2 " + FONT_STACK,
    cursor: "pointer",
    pointerEvents: "auto",
  });

  bar.appendChild(badge);
  bar.appendChild(exitBtn);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  return { overlay, exitBtn };
}

function drawRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawButton(ctx, b, hovered) {
  drawRoundedRect(ctx, b.x, b.y, b.w, b.h, 14);
  if (b.disabled) {
    ctx.fillStyle = "#141B26";
  } else {
    ctx.fillStyle = b.active ? "#E6B84C" : hovered ? "#243447" : "#1D2432";
  }
  ctx.fill();
  ctx.lineWidth = hovered && !b.disabled ? 5 : 3;
  const destructive = /clear|undo|reset|exit/i.test(b.id + " " + b.label);
  ctx.strokeStyle = b.disabled
    ? "#475569"
    : destructive
      ? "#D55E00"
      : hovered
        ? "#56B4E9"
        : b.active
          ? "#F3EAD6"
          : "#94A3B8";
  ctx.stroke();

  if (b.exit) {
    ctx.fillStyle = "#2A1B18";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = "#D55E00";
    ctx.stroke();
    ctx.fillStyle = "#F4EFE6";
  } else {
    ctx.fillStyle = b.disabled ? "#F3EAD6" : b.active ? "#0B1130" : "#F3EAD6";
  }
  ctx.font = "700 " + (b.fontPx || 72) + "px " + FONT_STACK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const label = b.label;
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
}

function fillClampedLabel(ctx, text, x, y, canvasW) {
  const margin = 16;
  const maxW = canvasW - margin * 2;
  const raw = String(text);
  const width = ctx.measureText(raw).width;
  if (width <= maxW) {
    const half = width / 2;
    const clamped = Math.min(canvasW - margin - half, Math.max(margin + half, x));
    ctx.fillText(raw, clamped, y);
    return;
  }
  const open = raw.lastIndexOf(" (");
  const line1 = open > 0 ? raw.slice(0, open) : raw;
  const line2 = open > 0 ? raw.slice(open + 1) : "";
  ctx.fillText(line1, canvasW / 2, y - 36);
  if (line2) ctx.fillText(line2, canvasW / 2, y);
}

function wrapFillText(ctx, text, x, y, maxW, lineH) {
  ctx.textBaseline = "top";
  ctx.textAlign = "left";
  const words = String(text).split(/\s+/);
  let line = "";
  let yy = y;
  for (const word of words) {
    const trial = line ? line + " " + word : word;
    if (ctx.measureText(trial).width <= maxW) {
      line = trial;
    } else {
      if (line) ctx.fillText(line, x, yy);
      line = word;
      yy += lineH;
    }
  }
  if (line) ctx.fillText(line, x, yy);
  return yy + lineH;
}

function makeLabelSprite(text, bgHex, borderHex, textHex, widthM = 0.22, heightM = 0.062, canvasW = 240, canvasH = 72, fontPx = 74) {
  const c = document.createElement("canvas");
  c.width = canvasW;
  c.height = canvasH;
  const ctx = c.getContext("2d");
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, c.width - 6, c.height - 6);
  ctx.fillStyle = textHex;
  ctx.font = "700 " + fontPx + "px " + FONT_STACK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, c.width / 2, c.height / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(widthM, heightM),
    new THREE.MeshBasicMaterial({ map: tex })
  );
  return { mesh, canvas: c, texture: tex };
}

export async function initRelativeVelocityVR() {
  const enterBtn = document.getElementById("vrEnterBtn");
  const simMode = isSimFlag();
  const support = await isWebXRSupported(navigator, "immersive-vr");

  if (enterBtn) {
    enterBtn.hidden = false;
    enterBtn.style.display = "inline-flex";
  }

  let mounted = false;
  let running = false;
  let rafId = 0;

  const { overlay, exitBtn } = createOverlay();

  let renderer, scene, camera, rig, dioramaGroup, subjectGroup;
  let laneFadeMat, viewerRing, viewerBadge;
  let riverGroup, truckGroup, walkwayGroup, kartGroup;
  let boatMesh, beadMeshes, leafRing, startGateMesh, finishGateMesh, valveMesh;
  let truckMesh, ballMesh, flagMesh, trailInstanced;
  let walkerMesh, beltTreads, beltMarkerMesh;
  let kartMesh, rivalMesh, boostPads;
  let vectorCanvas, vectorTex, vectorMesh = null;
  let kartLblMesh = null, kartLblCanvas = null, rivalLblMesh = null, rivalLblCanvas = null;
  let consolePanel, boardPanel, vrInput, comfort, sessionCtrl;
  let state;
  let hoveredConsoleId = null;
  let hoveredBoardId = null;
  let consoleDirty = true;
  let boardDirty = true;
  let lastHudDrawMs = 0;
  let lastTickMs = performance.now();

  const BOARD_PAD = 16;
  const BOARD_GAP = 16;
  const boardBtnW = Math.floor((RELV_BOARD_WIDTH - BOARD_PAD * 2 - BOARD_GAP * 2) / 3);
  const boardRowW = boardBtnW * 3 + BOARD_GAP * 2;
  const boardStartX = Math.floor((RELV_BOARD_WIDTH - boardRowW) / 2);
  const boardBtnH = 136;
  const boardBtnY = RELV_BOARD_HEIGHT - BOARD_PAD - boardBtnH;
  const BOARD_BUTTONS = [
    { id: "self:got-it", label: "Got It", x: boardStartX, y: boardBtnY, w: boardBtnW, h: boardBtnH },
    { id: "self:getting-there", label: "Almost", x: boardStartX + boardBtnW + BOARD_GAP, y: boardBtnY, w: boardBtnW, h: boardBtnH },
    { id: "self:got-stuck", label: "Stuck", x: boardStartX + (boardBtnW + BOARD_GAP) * 2, y: boardBtnY, w: boardBtnW, h: boardBtnH },
  ];

  function worldToTableX(worldX, sceneName) {
    const span = SCENE_WORLD_SPAN[sceneName];
    return (worldX / span) * LANE_WIDTH_M;
  }

  function applyViewpoint(index) {
    state.viewpointIndex = ((index % RELV_VIEWPOINTS.length) + RELV_VIEWPOINTS.length) % RELV_VIEWPOINTS.length;
    const vp = RELV_VIEWPOINTS[state.viewpointIndex];
    const hOffset = state.heightMode === "standing" ? 0.30 : 0.0;
    camera.position.set(vp.pos[0], vp.pos[1] + hOffset, vp.pos[2]);
    camera.lookAt(vp.lookAt[0], vp.lookAt[1] + hOffset, vp.lookAt[2]);
    placeHudPanels();
  }

  function placeHudPanels() {
    if (!consolePanel || !boardPanel || !camera) return;
    const eye = new THREE.Vector3();
    camera.getWorldPosition(eye);
    const forward = new THREE.Vector3();
    camera.getWorldDirection(forward);
    const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
    const place = (mesh, azDeg) => {
      const az = (azDeg * Math.PI) / 180;
      mesh.position.copy(eye)
        .addScaledVector(forward, Math.cos(az) * 1.78)
        .addScaledVector(right, Math.sin(az) * 1.78);
      mesh.position.y = eye.y + 0.22;
      mesh.lookAt(eye.x, mesh.position.y, eye.z);
    };
    place(boardPanel.mesh, -18);
    place(consolePanel.mesh, 18);
  }

  function updateViewerBadge() {
    const frameName = FRAME_LABELS[currentFrame(state)] || currentFrame(state);
    const ctx = viewerBadge.canvas.getContext("2d");
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, 640, 112);
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, 634, 106);
    ctx.fillStyle = "#E6B84C";
    ctx.font = "700 72px " + FONT_STACK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Watching: " + frameName, 320, 58);
    viewerBadge.texture.needsUpdate = true;
  }

  function drawVectorStackCanvas() {
    const ctx = vectorCanvas.getContext("2d");
    const W = vectorCanvas.width;
    const H = vectorCanvas.height;
    ctx.fillStyle = "rgba(17, 24, 39, 0.94)";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 5;
    ctx.strokeRect(3, 3, W - 6, H - 6);

    const f = currentFrame(state);
    const stack = computeVectorStack(state.scene, state.params[state.scene], f);
    const originX = W / 2;
    const pxPerM = (W * 0.42) / 0.40;

    function draw1DArrow(xStart, y, entry, dashed, lineW) {
      const lenPx = entry.lengthM * pxPerM;
      ctx.save();
      ctx.strokeStyle = entry.style.color;
      ctx.fillStyle = entry.style.color;
      ctx.lineWidth = lineW;
      if (entry.isZero) {
        ctx.beginPath();
        ctx.arc(xStart, y, 10, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = "700 68px " + FONT_STACK;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        fillClampedLabel(ctx, entry.label + ": 0", xStart, y - 18, W);
      } else {
        const xEnd = xStart + lenPx;
        if (dashed) ctx.setLineDash([14, 8]);
        ctx.beginPath();
        ctx.moveTo(xStart, y);
        ctx.lineTo(xEnd, y);
        ctx.stroke();
        ctx.setLineDash([]);
        const dir = lenPx >= 0 ? 1 : -1;
        ctx.beginPath();
        ctx.moveTo(xEnd, y);
        ctx.lineTo(xEnd - dir * 18, y - 10);
        ctx.lineTo(xEnd - dir * 18, y + 10);
        ctx.closePath();
        ctx.fill();
        ctx.font = "700 68px " + FONT_STACK;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        fillClampedLabel(ctx, entry.label + " (" + entry.valueText + ")", (xStart + xEnd) / 2, y - 16, W);
      }
      ctx.restore();
      return xStart + lenPx;
    }

    const tip1 = draw1DArrow(originX, 120, stack.object, false, 7);
    draw1DArrow(tip1, 260, stack.medium, true, 7);
    draw1DArrow(originX, 420, stack.sum, false, 11);

    vectorTex.needsUpdate = true;
  }

  function updateSceneMeshes() {
    riverGroup.visible = state.scene === "river";
    truckGroup.visible = state.scene === "truck";
    walkwayGroup.visible = state.scene === "walkway";
    kartGroup.visible = state.scene === "kart";

    const f = currentFrame(state);
    const span = SCENE_WORLD_SPAN[state.scene];

    if (state.scene === "river") {
      const p = state.params.river;
      const w = state.world.river;
      const viewerX = f === "shore" ? 0 : f === "leaf" ? w.beadsX[1] : w.boatX;
      const halfL = p.length / 2;

      const gxStart = displayX(-halfL, state.calm ? 0 : viewerX, 0);
      const gxFin = displayX(halfL, state.calm ? 0 : viewerX, 0);
      startGateMesh.position.x = worldToTableX(wrapWorldX(gxStart, span), "river");
      finishGateMesh.position.x = worldToTableX(wrapWorldX(gxFin, span), "river");

      const bx = displayX(w.boatX, viewerX, 0);
      boatMesh.position.x = THREE.MathUtils.clamp(worldToTableX(bx, "river"), -0.48, 0.48);
      boatMesh.rotation.y = p.heading > 0 ? 0 : Math.PI;

      for (let i = 0; i < beadMeshes.length; i++) {
        const dx = wrapWorldX(displayX(w.beadsX[i], viewerX, 0), span);
        beadMeshes[i].position.x = worldToTableX(dx, "river");
      }
      leafRing.position.x = beadMeshes[1].position.x;
      valveMesh.material.color.setHex(p.valveOn ? 0xe69f00 : 0x64748b);
    } else if (state.scene === "truck") {
      const w = state.world.truck;
      const viewerX = f === "ground" ? 0 : f === "truck" ? w.truckX : w.ballX;
      const tx = wrapWorldX(displayX(w.truckX, viewerX, 0), span);
      const bx = wrapWorldX(displayX(w.ballX, viewerX, 0), span);
      const fx = wrapWorldX(displayX(w.flagX, state.calm ? 0 : viewerX, 0), span);

      truckMesh.position.x = worldToTableX(tx, "truck");
      ballMesh.position.x = worldToTableX(bx, "truck");
      ballMesh.position.y = 0.03 + (w.ballY / 1.5) * 0.14;
      flagMesh.position.x = worldToTableX(fx, "truck");

      const dummy = new THREE.Object3D();
      for (let i = 0; i < 24; i++) {
        if (i < w.trail.length) {
          const pt = w.trail[i];
          const px = wrapWorldX(displayX(pt.x, viewerX, 0), span);
          dummy.position.set(worldToTableX(px, "truck"), 0.03 + (pt.y / 1.5) * 0.14, -0.75);
          dummy.scale.set(1, 1, 1);
        } else {
          dummy.position.set(0, -10, 0);
          dummy.scale.set(0.001, 0.001, 0.001);
        }
        dummy.updateMatrix();
        trailInstanced.setMatrixAt(i, dummy.matrix);
      }
      trailInstanced.instanceMatrix.needsUpdate = true;
    } else if (state.scene === "walkway") {
      const w = state.world.walkway;
      const viewerX = f === "floor" ? 0 : f === "belt" ? w.beltX : w.walkerX;
      const wx = wrapWorldX(displayX(w.walkerX, viewerX, 0), span);
      const mx = wrapWorldX(displayX(w.beltX, viewerX, 0), span);
      walkerMesh.position.x = worldToTableX(wx, "walkway");
      beltMarkerMesh.position.x = worldToTableX(mx, "walkway");

      const dummy = new THREE.Object3D();
      for (let i = 0; i < 16; i++) {
        const baseWorld = -span / 2 + (i / 16) * span + w.beltX;
        const dx = wrapWorldX(displayX(baseWorld, state.calm ? 0 : viewerX, 0), span);
        dummy.position.set(worldToTableX(dx, "walkway"), 0.015, -0.75);
        dummy.updateMatrix();
        beltTreads.setMatrixAt(i, dummy.matrix);
      }
      beltTreads.instanceMatrix.needsUpdate = true;
    } else if (state.scene === "kart") {
      const p = state.params.kart;
      const w = state.world.kart;
      const viewerX = f === "track" ? 0 : f === "rival" ? w.rivalX : w.kartX;
      const kx = wrapWorldX(displayX(w.kartX, viewerX, 0), span);
      const rx = wrapWorldX(displayX(w.rivalX, viewerX, 0), span);
      kartMesh.position.x = worldToTableX(kx, "kart");
      rivalMesh.position.x = worldToTableX(rx, "kart");
      boostPads.material.opacity = p.boostOn ? 0.92 : 0.35;

      const dummy = new THREE.Object3D();
      for (let i = 0; i < 10; i++) {
        const baseWorld = -span / 2 + (i / 10) * span + w.boostX;
        const dx = wrapWorldX(displayX(baseWorld, state.calm ? 0 : viewerX, 0), span);
        dummy.position.set(worldToTableX(dx, "kart"), 0.012, -0.70);
        dummy.updateMatrix();
        boostPads.setMatrixAt(i, dummy.matrix);
      }
      boostPads.instanceMatrix.needsUpdate = true;
    }

    // Viewer ring sits at table anchor X = 0 for moving viewers
    const isGroundFrame = f === FRAMES[state.scene][0];
    viewerRing.position.x = isGroundFrame ? -0.44 : 0.0;
    viewerBadge.mesh.position.x = viewerRing.position.x;

    // Lane fade overlay
    laneFadeMat.opacity = state.laneDimMs > 0 ? 0.72 * (state.laneDimMs / state.laneDimDurationMs) : 0;

    drawVectorStackCanvas();
  }

  function drawConsoleHUD() {
    const ctx = consolePanel.canvas.getContext("2d");
    const W = consolePanel.canvas.width;
    const H = consolePanel.canvas.height;

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(17, 24, 39, 0.96)";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    const buttons = getRelvConsoleButtons(state);
    for (const b of buttons) {
      drawButton(ctx, b, b.id === hoveredConsoleId);
    }

    // Bottom status bar (y = 674..748)
    ctx.fillStyle = "#E6B84C";
    ctx.font = "600 110px " + FONT_STACK;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    let statusLine = "";
    if (state.scene === "river") {
      const r = state.params.river;
      statusLine =
        "L " + r.length.toFixed(1) + " m, flow " + r.flow.toFixed(2);
    } else if (state.scene === "truck") {
      const t = state.params.truck;
      statusLine = "Truck " + t.truckSpeedMph + " mph | Throw " + t.throwSpeedMph + " mph";
    } else if (state.scene === "walkway") {
      const w = state.params.walkway;
      statusLine = "Belt " + w.beltSpeed.toFixed(2) + " m/s | Walk " + w.walkSpeed.toFixed(2) + " m/s";
    } else {
      const k = state.params.kart;
      statusLine = "Kart " + k.kartSpeedMph + " | Boost " + (k.boostOn ? k.boostSpeedMph : 0) + " | Rival " + k.rivalSpeedMph + " mph";
    }
    if (state.calm) statusLine = CALM_CAPTION + " | " + statusLine;
    ctx.fillText(statusLine, 34, 64);

    consolePanel.texture.needsUpdate = true;
    consoleDirty = false;
    publishRelvText();
  }

  function publishRelvText() {
    if (!consolePanel || !boardPanel) return;
    const panels = [
      { id: "console", mesh: consolePanel.mesh, canvas: consolePanel.mesh.material.map.image },
      { id: "board", mesh: boardPanel.mesh, canvas: boardPanel.mesh.material.map.image },
    ];
    if (viewerBadge) panels.push({ id: "badge", mesh: viewerBadge.mesh, canvas: viewerBadge.canvas });
    if (vectorMesh) panels.push({ id: "vectors", mesh: vectorMesh, canvas: vectorCanvas });
    if (kartLblMesh) panels.push({ id: "kart", mesh: kartLblMesh, canvas: kartLblCanvas });
    if (rivalLblMesh) panels.push({ id: "rival", mesh: rivalLblMesh, canvas: rivalLblCanvas });
    publishEffectiveText(panels);
    const buttons = [...getRelvConsoleButtons(state), ...BOARD_BUTTONS];
    const consoleStd = Math.min(...getRelvConsoleButtons(state).map((b) => b.h)) * (consolePanel.mesh.geometry.parameters.width / consolePanel.canvas.width) * (1024 / 0.80);
    const boardStd = Math.min(...BOARD_BUTTONS.map((b) => b.h)) * (boardPanel.mesh.geometry.parameters.width / boardPanel.canvas.width) * (1024 / 0.80);
    window.__vrButtons = {
      minCanvasH: Math.min(...buttons.map((b) => b.h)),
      standardPx: Math.min(consoleStd, boardStd),
    };
    window.__vrPreview = {
      camera,
      panels: [consolePanel.mesh, boardPanel.mesh, vectorMesh].filter(Boolean),
      subjectRoot: subjectGroup,
      controlMesh: consolePanel.mesh,
      controlCanvas: consolePanel.canvas,
      telemetryCanvas: boardPanel.canvas,
      getControlButtons: () => getRelvConsoleButtons(state).map((b) => ({
        id: b.id,
        label: b.label,
        x: b.x,
        y: b.y,
        width: b.w,
        height: b.h,
      })),
    };
    window.__vrSessionApi = {
      get input() { return vrInput; },
      isSessionActive: () => !!(sessionCtrl && sessionCtrl.isActive()),
      getState: () => ({
        scene: state.scene,
        paused: state.paused,
        exited: !running,
      }),
      rayForButton(id) {
        const buttons = id === "exit" || getRelvConsoleButtons(state).some((b) => b.id === id)
          ? getRelvConsoleButtons(state)
          : BOARD_BUTTONS;
        const button = buttons.find((b) => b.id === id);
        const mesh = buttons === BOARD_BUTTONS ? boardPanel.mesh : consolePanel.mesh;
        const canvas = buttons === BOARD_BUTTONS ? boardPanel.canvas : consolePanel.canvas;
        if (!button || !mesh) return null;
        mesh.updateWorldMatrix(true, false);
        const u = (button.x + button.w / 2) / canvas.width;
        const v = 1 - (button.y + button.h / 2) / canvas.height;
        const local = new THREE.Vector3((u - 0.5) * mesh.geometry.parameters.width, (v - 0.5) * mesh.geometry.parameters.height, 0);
        const target = local.applyMatrix4(mesh.matrixWorld);
        const origin = new THREE.Vector3();
        camera.getWorldPosition(origin);
        const dir = target.clone().sub(origin).normalize();
        return { origin, dir };
      },
    };
    window.__vrContrastPairs = [
      ["#F3EAD6", "#141B26"],
      ["#F3EAD6", "#111827"],
      ["#B9C4D4", "#111827"],
      ["#E6B84C", "#111827"],
      ["#56B4E9", "#111827"],
      ["#0B1130", "#E6B84C"],
      ["#F4EFE6", "#2A1B18"],
      ["#F3EAD6", "#1D2432"],
    ];
  }

  function drawBoardHUD() {
    const ctx = boardPanel.canvas.getContext("2d");
    const W = boardPanel.canvas.width;
    const H = boardPanel.canvas.height;
    const f = currentFrame(state);
    const r = readout(state.scene, state.params[state.scene], f);

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(17, 24, 39, 0.96)";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 112px " + FONT_STACK;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(SCENE_LABELS[state.scene], 28, 70);

    const rows = [
      ["Frame", FRAME_LABELS[f], "#F3EAD6"],
      ["In flow", formatVelocityShort(r.objMedium, r.unit), "#56B4E9"],
      ["Flow vs you", formatVelocityShort(r.mediumViewer, r.unit), "#56B4E9"],
      ["Vs you", formatVelocityShort(r.objViewer, r.unit), "#56B4E9"],
    ];
    if (state.scene === "river") {
      rows.push(["Step", String(state.lab.step), "#F3EAD6"]);
      // caption sits below the last row and above the self-check buttons
    }

    rows.forEach((row, i) => {
      const y = 180 + i * 108;
      ctx.font = "600 112px " + FONT_STACK;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillStyle = "#B9C4D4";
      ctx.fillText(row[0], 36, y);
      ctx.textAlign = "right";
      ctx.fillStyle = row[2];
      ctx.fillText(row[1], W - 48, y);
    });

    ctx.textAlign = "left";
    ctx.fillStyle = "#B9C4D4";
    ctx.font = "600 78px " + FONT_STACK;
    ctx.textBaseline = "middle";
    ctx.font = "600 112px " + FONT_STACK;
    ctx.fillText("Speeds add.", 28, 760);

    // Self-check buttons
    for (const b of BOARD_BUTTONS) {
      drawButton(
        ctx,
        { ...b, fontPx: 112, active: state.selfCheck === b.id },
        b.id === hoveredBoardId
      );
    }

    boardPanel.texture.needsUpdate = true;
    boardDirty = false;
    publishRelvText();
  }

  function handleAction(id) {
    if (id === "exit") {
      stopPreview();
      return;
    }
    if (id.startsWith("scene:")) {
      setScene(state, id.slice(6));
      updateViewerBadge();
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id.startsWith("frame:")) {
      setFrame(state, id.slice(6));
      updateViewerBadge();
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "action:playPause") {
      state.paused = !state.paused;
      consoleDirty = true;
      return;
    }
    if (id === "action:runBoat") {
      startBoatRun(state);
      consoleDirty = true;
      return;
    }
    if (id === "action:throwAgain") {
      resetTruckThrow(state);
      consoleDirty = true;
      return;
    }
    if (id === "action:calmStep") {
      stepCalmOnce(state);
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "action:reset") {
      if (state.scene === "truck") resetTruckThrow(state);
      state.world.walkway.walkerX = -2.0;
      state.world.kart.kartX = -8.0;
      state.world.kart.rivalX = -8.0;
      consoleDirty = true;
      return;
    }
    if (id === "view:next") {
      applyViewpoint(state.viewpointIndex + 1);
      consoleDirty = true;
      return;
    }
    if (id === "view:height") {
      state.heightMode = state.heightMode === "standing" ? "seated" : "standing";
      applyViewpoint(state.viewpointIndex);
      consoleDirty = true;
      return;
    }
    if (id === "river:headingDown") {
      state.params.river.heading = 1;
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "river:headingUp") {
      state.params.river.heading = -1;
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "river:valve") {
      toggleRiverValve(state);
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "river:nextStep") {
      const next = Math.min(4, state.lab.step + 1);
      if (state.lab.step === 2 && !state.lab.predictionsLocked) {
        state.lab.predictionsLocked = true;
      }
      if (canAdvanceRiverLab(state.lab, next)) {
        state.lab.step = next;
        if (next === 4) state.lab.freeRunUnlocked = true;
      }
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "river:undo") {
      undoLastRiverTrial(state);
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "river:clear") {
      clearRiverData(state);
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "truck:dirBack") {
      state.params.truck.throwDir = -1;
      resetTruckThrow(state);
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "truck:dirDrop") {
      state.params.truck.throwDir = 0;
      resetTruckThrow(state);
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "truck:dirFwd") {
      state.params.truck.throwDir = 1;
      resetTruckThrow(state);
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "truck:speedDown" || id === "truck:speedUp") {
      const d = id === "truck:speedUp" ? 5 : -5;
      state.params.truck.truckSpeedMph = Math.max(0, Math.min(40, state.params.truck.truckSpeedMph + d));
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "truck:throwDown" || id === "truck:throwUp") {
      const d = id === "truck:throwUp" ? 5 : -5;
      state.params.truck.throwSpeedMph = Math.max(0, Math.min(40, state.params.truck.throwSpeedMph + d));
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "walk:with") {
      state.params.walkway.walkDir = 1;
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "walk:still") {
      state.params.walkway.walkDir = 0;
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "walk:against") {
      state.params.walkway.walkDir = -1;
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "walk:beltDown" || id === "walk:beltUp") {
      const d = id === "walk:beltUp" ? 0.15 : -0.15;
      state.params.walkway.beltSpeed = Math.round(Math.max(0, Math.min(2.0, state.params.walkway.beltSpeed + d)) * 100) / 100;
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "walk:speedDown" || id === "walk:speedUp") {
      const d = id === "walk:speedUp" ? 0.2 : -0.2;
      state.params.walkway.walkSpeed = Math.round(Math.max(0, Math.min(2.0, state.params.walkway.walkSpeed + d)) * 100) / 100;
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "kart:boostToggle") {
      state.params.kart.boostOn = !state.params.kart.boostOn;
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "kart:kartDown" || id === "kart:kartUp") {
      const d = id === "kart:kartUp" ? 5 : -5;
      state.params.kart.kartSpeedMph = Math.max(0, Math.min(80, state.params.kart.kartSpeedMph + d));
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "kart:boostDown" || id === "kart:boostUp") {
      const d = id === "kart:boostUp" ? 5 : -5;
      state.params.kart.boostSpeedMph = Math.max(0, Math.min(80, state.params.kart.boostSpeedMph + d));
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "kart:rivalDown" || id === "kart:rivalUp") {
      const d = id === "kart:rivalUp" ? 5 : -5;
      state.params.kart.rivalSpeedMph = Math.max(0, Math.min(80, state.params.kart.rivalSpeedMph + d));
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id.startsWith("self:")) {
      state.selfCheck = id;
      boardDirty = true;
    }
  }

  function buildScene() {
    if (mounted) return;
    mounted = true;

    state = createRelativeVelocityVRState({
      search: window.location.search,
      calm: isCalmFlag(),
    });

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060a14);

    camera = new THREE.PerspectiveCamera(82, window.innerWidth / window.innerHeight, 0.05, 80);
    rig = new THREE.Group();
    rig.add(camera);
    scene.add(rig);

    renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.shadowMap.enabled = false;
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    overlay.appendChild(renderer.domElement);

    // 1 ambient + 1 directional light
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.72));
    const dirLight = new THREE.DirectionalLight(0xfff7ed, 0.95);
    dirLight.position.set(1.2, 2.8, 1.4);
    scene.add(dirLight);

    // Stationary tabletop diorama
    dioramaGroup = new THREE.Group();
    dioramaGroup.position.set(0, DIORAMA_HEIGHTS.seated, 0);
    scene.add(dioramaGroup);
    subjectGroup = new THREE.Group();
    subjectGroup.position.set(0, -0.78, 0.02);
    subjectGroup.scale.setScalar(1.28);
    dioramaGroup.add(subjectGroup);

    // Fixed table (1.20 x 0.70 m, centered at z = -0.75)
    const tableMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.20, 0.04, 0.70),
      new THREE.MeshStandardMaterial({ color: 0x3d4a5c, roughness: 0.9, metalness: 0.05 })
    );
    tableMesh.position.set(0, -0.02, -0.75);
    subjectGroup.add(tableMesh);

    // Brass Gold viewer anchor ring + badge
    viewerRing = new THREE.Mesh(
      new THREE.RingGeometry(0.032, 0.044, 24),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, side: THREE.DoubleSide })
    );
    viewerRing.rotation.x = -Math.PI / 2;
    viewerRing.position.set(0, 0.008, -0.56);
    dioramaGroup.add(viewerRing);

    viewerBadge = makeLabelSprite("Watching: Shore", "#111827", "#E6B84C", "#E6B84C", 0.42, 0.074, 640, 112, 72);
    viewerBadge.mesh.position.set(-0.42, 0.048, -0.48);
    dioramaGroup.add(viewerBadge.mesh);

    // Floating 1D vector stack canvas above the scene lane
    vectorCanvas = document.createElement("canvas");
    vectorCanvas.width = 1536;
    vectorCanvas.height = 640;
    vectorTex = new THREE.CanvasTexture(vectorCanvas);
    vectorTex.colorSpace = THREE.SRGBColorSpace;
    vectorMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1.16, 0.42),
      new THREE.MeshBasicMaterial({ map: vectorTex })
    );
    vectorMesh.position.set(-0.08, 0.16, -0.50);
    dioramaGroup.add(vectorMesh);

    // Lane fade overlay for frame/scene switch (100 ms / 200 ms)
    laneFadeMat = new THREE.MeshBasicMaterial({
      color: 0x060a14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const laneFadeMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.42), laneFadeMat);
    laneFadeMesh.rotation.x = -Math.PI / 2;
    laneFadeMesh.position.set(0, 0.20, -0.75);
    dioramaGroup.add(laneFadeMesh);

    // ---- 1. RIVER GROUP ----
    riverGroup = new THREE.Group();
    subjectGroup.add(riverGroup);

    const channelWater = new THREE.Mesh(
      new THREE.BoxGeometry(1.00, 0.016, 0.16),
      new THREE.MeshStandardMaterial({ color: 0x0c4a6e, roughness: 0.45 })
    );
    channelWater.position.set(0, 0.008, -0.75);
    riverGroup.add(channelWater);

    // Ruler ticks (0..5 m every 0.5 m)
    const rulerTicks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.005, 0.012, 0.022),
      new THREE.MeshBasicMaterial({ color: 0x94a3b8 }),
      11
    );
    const rd = new THREE.Object3D();
    for (let i = 0; i <= 10; i++) {
      rd.position.set(-0.50 + (i / 10) * 1.00, 0.012, -0.64);
      rd.updateMatrix();
      rulerTicks.setMatrixAt(i, rd.matrix);
    }
    rulerTicks.instanceMatrix.needsUpdate = true;
    riverGroup.add(rulerTicks);

    // Start & Finish gates
    const gateGeo = new THREE.BoxGeometry(0.01, 0.12, 0.01);
    startGateMesh = new THREE.Mesh(gateGeo, new THREE.MeshBasicMaterial({ color: 0x56b4e9 }));
    startGateMesh.position.set(-0.20, 0.06, -0.66);
    riverGroup.add(startGateMesh);

    finishGateMesh = new THREE.Mesh(gateGeo, new THREE.MeshBasicMaterial({ color: 0xe69f00 }));
    finishGateMesh.position.set(0.20, 0.06, -0.66);
    riverGroup.add(finishGateMesh);

    // Toy boat (hull + bow indicator)
    boatMesh = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(0.14, 0.036, 0.068),
      new THREE.MeshStandardMaterial({ color: 0x56b4e9, roughness: 0.5 })
    );
    hull.position.y = 0.032;
    boatMesh.add(hull);
    const bow = new THREE.Mesh(
      new THREE.ConeGeometry(0.034, 0.05, 4),
      new THREE.MeshStandardMaterial({ color: 0xf3ead6, roughness: 0.5 })
    );
    bow.rotation.z = -Math.PI / 2;
    bow.position.set(0.095, 0.032, 0);
    boatMesh.add(bow);
    boatMesh.position.set(-0.2, 0, -0.75);
    riverGroup.add(boatMesh);

    // 4 floating beads (index 1 is yellow ringed "leaf")
    const beadColors = [0x009e73, 0xf0e442, 0xcc79a7, 0xd55e00];
    beadMeshes = beadColors.map((col, idx) => {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.015, 12, 10),
        new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })
      );
      m.position.set(-0.3 + idx * 0.2, 0.022, -0.79 + (idx % 2) * 0.08);
      riverGroup.add(m);
      return m;
    });
    leafRing = new THREE.Mesh(
      new THREE.RingGeometry(0.020, 0.028, 20),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c, side: THREE.DoubleSide })
    );
    leafRing.rotation.x = -Math.PI / 2;
    leafRing.position.set(0, 0.024, beadMeshes[1].position.z);
    riverGroup.add(leafRing);

    // Valve knob at left end
    valveMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.032, 0.032, 0.03, 16),
      new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5 })
    );
    valveMesh.position.set(-0.54, 0.03, -0.75);
    riverGroup.add(valveMesh);

    // ---- 2. TRUCK GROUP ----
    truckGroup = new THREE.Group();
    subjectGroup.add(truckGroup);

    const road = new THREE.Mesh(
      new THREE.BoxGeometry(1.00, 0.012, 0.20),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })
    );
    road.position.set(0, 0.006, -0.75);
    truckGroup.add(road);

    truckMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.16, 0.07, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x56b4e9, roughness: 0.5 })
    );
    truckMesh.position.set(-0.2, 0.048, -0.75);
    truckGroup.add(truckMesh);

    ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(0.022, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0xe69f00, roughness: 0.5 })
    );
    ballMesh.position.set(-0.2, 0.16, -0.75);
    truckGroup.add(ballMesh);

    flagMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.008, 0.16, 0.008),
      new THREE.MeshBasicMaterial({ color: 0xf0e442 })
    );
    flagMesh.position.set(-0.06, 0.08, -0.66);
    truckGroup.add(flagMesh);

    trailInstanced = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.008, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xf3ead6 }),
      24
    );
    truckGroup.add(trailInstanced);

    // ---- 3. WALKWAY GROUP ----
    walkwayGroup = new THREE.Group();
    subjectGroup.add(walkwayGroup);

    const beltMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.00, 0.014, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.85 })
    );
    beltMesh.position.set(0, 0.007, -0.75);
    walkwayGroup.add(beltMesh);

    beltTreads = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.012, 0.006, 0.16),
      new THREE.MeshBasicMaterial({ color: 0x475569 }),
      16
    );
    walkwayGroup.add(beltTreads);

    walkerMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.022, 0.026, 0.11, 12),
      new THREE.MeshStandardMaterial({ color: 0x56b4e9, roughness: 0.5 })
    );
    walkerMesh.position.set(-0.2, 0.07, -0.75);
    walkwayGroup.add(walkerMesh);

    beltMarkerMesh = new THREE.Mesh(
      new THREE.ConeGeometry(0.02, 0.04, 3),
      new THREE.MeshBasicMaterial({ color: 0xe69f00 })
    );
    beltMarkerMesh.position.set(0, 0.03, -0.64);
    walkwayGroup.add(beltMarkerMesh);

    // ---- 4. KART GROUP ----
    kartGroup = new THREE.Group();
    subjectGroup.add(kartGroup);

    const trackMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.00, 0.012, 0.24),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.9 })
    );
    trackMesh.position.set(0, 0.006, -0.75);
    kartGroup.add(trackMesh);

    boostPads = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.04, 0.006, 0.08),
      new THREE.MeshBasicMaterial({ color: 0xe69f00, transparent: true, opacity: 0.92 }),
      10
    );
    kartGroup.add(boostPads);

    kartMesh = new THREE.Group();
    const kartBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.04, 0.06),
      new THREE.MeshStandardMaterial({ color: 0x56b4e9, roughness: 0.45 })
    );
    kartBody.position.y = 0.03;
    kartMesh.add(kartBody);
    const kartLbl = makeLabelSprite("kart", "#111827", "#56B4E9", "#F3EAD6", 0.18, 0.050);
    kartLblMesh = kartLbl.mesh;
    kartLblCanvas = kartLbl.canvas;
    kartLbl.mesh.position.set(0, 0.08, 0);
    kartMesh.add(kartLbl.mesh);
    kartMesh.position.set(-0.2, 0, -0.70);
    kartGroup.add(kartMesh);

    rivalMesh = new THREE.Group();
    const rivalBody = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.04, 0.06),
      new THREE.MeshStandardMaterial({ color: 0xd55e00, roughness: 0.45 })
    );
    rivalBody.position.y = 0.03;
    rivalMesh.add(rivalBody);
    const rivalLbl = makeLabelSprite("rival", "#111827", "#E69F00", "#F3EAD6", 0.18, 0.050);
    rivalLblMesh = rivalLbl.mesh;
    rivalLblCanvas = rivalLbl.canvas;
    rivalLbl.mesh.position.set(0, 0.08, 0);
    rivalMesh.add(rivalLbl.mesh);
    rivalMesh.position.set(-0.2, 0, -0.80);
    kartGroup.add(rivalMesh);

    consolePanel = createVRPanel({
      THREE,
      width: RELV_CONSOLE_WIDTH,
      height: RELV_CONSOLE_HEIGHT,
      worldWidth: 0.88,
      fontPx: 56,
    });
    scene.add(consolePanel.mesh);

    boardPanel = createVRPanel({
      THREE,
      width: RELV_BOARD_WIDTH,
      height: RELV_BOARD_HEIGHT,
      worldWidth: 1.02,
      fontPx: 56,
    });
    scene.add(boardPanel.mesh);
    placeHudPanels();

    // Comfort (30-deg snap turn only) & VRInput built strictly before setSession
    comfort = createVRComfort({ rig, snapTurnDeg: 30 });

    sessionCtrl = createVRSession({
      renderer,
      onBuildRig: () => {
        if (!vrInput) {
          vrInput = new VRInput(THREE, renderer, rig, {
            onSelectStart: (_index, ray) => {
              if (!vrInput || !ray) return;
              const hit = vrInput.hitTest(ray, [consolePanel.mesh, boardPanel.mesh])[0];
              if (!hit || !hit.uv) return;
              if (hit.object === consolePanel.mesh) {
                const px = hit.uv.x * consolePanel.canvas.width;
                const py = (1 - hit.uv.y) * consolePanel.canvas.height;
                for (const b of getRelvConsoleButtons(state)) {
                  if (!b.disabled && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
                    handleAction(b.id);
                    break;
                  }
                }
              } else if (hit.object === boardPanel.mesh) {
                const px = hit.uv.x * boardPanel.canvas.width;
                const py = (1 - hit.uv.y) * boardPanel.canvas.height;
                for (const b of BOARD_BUTTONS) {
                  if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
                    handleAction(b.id);
                    break;
                  }
                }
              }
            },
            onThumbstick: (index, axes) => {
              if (index === 1 && axes) comfort.processThumbstick(axes.x, performance.now());
            },
          });
        }
      },
      onSessionStart: () => {
        overlay.style.display = "flex";
        if (enterBtn) {
          enterBtn.hidden = true;
          enterBtn.style.display = "none";
        }
        running = true;
        renderer.setAnimationLoop(renderFrame);
      },
      onSessionEnd: () => {
        renderer.setAnimationLoop(null);
        running = false;
        overlay.style.display = "none";
        if (enterBtn) {
          enterBtn.hidden = false;
          enterBtn.style.display = "inline-flex";
        }
      },
    });

    // Desktop click raycasting for ?xrsim=1 preview
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    renderer.domElement.addEventListener("pointerdown", (ev) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects([consolePanel.mesh, boardPanel.mesh], false);
      if (hits.length > 0 && hits[0].uv) {
        const hit = hits[0];
        if (hit.object === consolePanel.mesh) {
          const px = hit.uv.x * consolePanel.canvas.width;
          const py = (1 - hit.uv.y) * consolePanel.canvas.height;
          for (const b of getRelvConsoleButtons(state)) {
            if (!b.disabled && px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
              handleAction(b.id);
              break;
            }
          }
        } else if (hit.object === boardPanel.mesh) {
          const px = hit.uv.x * boardPanel.canvas.width;
          const py = (1 - hit.uv.y) * boardPanel.canvas.height;
          for (const b of BOARD_BUTTONS) {
            if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
              handleAction(b.id);
              break;
            }
          }
        }
      }
    });

    window.addEventListener("resize", () => {
      if (!renderer || renderer.xr.isPresenting) return;
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    });

    applyViewpoint(0);
    updateViewerBadge();
    updateSceneMeshes();
    drawConsoleHUD();
    drawBoardHUD();

    // Test hook
    window.__relativeVelocityVR = {
      getState: () => ({
        scene: state.scene,
        frame: currentFrame(state),
        paused: state.paused,
        calm: state.calm,
        labStep: state.lab.step,
        readout: readout(state.scene, state.params[state.scene], currentFrame(state)),
      }),
      getBudget: () => ({
        calls: renderer.info.render.calls,
        drawCalls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      }),
      getRigPose: () => ({
        x: rig.position.x,
        y: rig.position.y,
        z: rig.position.z,
        rotY: rig.rotation.y,
      }),
      setScene: (s) => handleAction("scene:" + s),
      setFrame: (f) => handleAction("frame:" + f),
      pressButton: (id) => handleAction(id),
    };
  }

  function renderFrame() {
    const now = performance.now();
    const dtS = Math.min(0.05, Math.max(0, (now - lastTickMs) / 1000));
    lastTickMs = now;

    stepRelativeVelocityVR(state, dtS);
    updateSceneMeshes();

    if (renderer.xr.isPresenting && vrInput) {
      vrInput.update(dtS);
    }

    const hudInterval = state.scene === "river" && state.world.river.stopwatchRunning ? 50 : 100;
    if ((consoleDirty || boardDirty || state.world.river.stopwatchRunning) && now - lastHudDrawMs >= hudInterval) {
      drawConsoleHUD();
      if (boardDirty) drawBoardHUD();
      lastHudDrawMs = now;
    }

    renderer.render(scene, camera);
  }

  function startPreview() {
    buildScene();
    overlay.style.display = "flex";
    if (enterBtn) {
      enterBtn.hidden = true;
      enterBtn.style.display = "none";
    }
    running = true;
    lastTickMs = performance.now();
    const loop = () => {
      if (!running) return;
      renderFrame();
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
  }

  function stopPreview() {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (sessionCtrl && sessionCtrl.isActive()) sessionCtrl.exitVR();
    overlay.style.display = "none";
    if (enterBtn) {
      enterBtn.hidden = false;
      enterBtn.style.display = "inline-flex";
    }
  }

  exitBtn.addEventListener("click", stopPreview);

  if (enterBtn) {
    enterBtn.addEventListener("click", async () => {
      buildScene();
      if (support.supported) {
        await sessionCtrl.enterVR();
      } else {
        startPreview();
      }
    });
  }

  if (simMode) {
    startPreview();
  }

  return { startPreview, stopPreview };
}

initRelativeVelocityVR();
