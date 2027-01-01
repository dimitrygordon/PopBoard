// Module #37: Powers of Ten Quest 3S WebXR experience & ?xrsim=1 desktop preview.
// Vendored Three.js r170 + public/shared/vr-kit/. Discrete fade-blink swaps (zero continuous zoom).
// 512 px downscaled plate textures, Okabe-Ito colorblind-safe palette, zero em dashes.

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
  PLATES,
  POWERS,
  Z_MIN,
  Z_MAX,
  PLATE_SIDE_M,
  NESTED_SIDE_M,
  PLATE_TEX_SIZE,
  DIORAMA_HEIGHTS,
  P10_VIEWPOINTS,
  SCALE_NOTE,
  SELF_CHECK_OPTIONS,
  CONFUSING_PROMPT,
  PREDICTIONS,
  formatPower,
  plainSize,
  byId,
  plateStopFor,
  plateForPower,
  nestedFrameLabel,
  isAstronomicalPower,
  formatSizeHuntPrompt,
  neighborPlateStop,
  formatSandboxComparison,
  createPowersOfTenVRState,
  requestPowerTransition,
  tickPowersOfTenVR,
  submitPredictionGuess,
  nextPredictionQuestion,
  pickNewHuntCard,
  getP10ConsoleButtons,
  getP10BoardButtons,
  getP10ExitButton,
} from "./p10v-model.js";
import { installFillTextProbe, meshWorldWidth } from "./p10v-text-metrics.js";

const FONT_STACK = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const textProbe = installFillTextProbe();

function isSimFlag() {
  return new URLSearchParams(window.location.search).get("xrsim") === "1";
}

function isCalmFlag() {
  return new URLSearchParams(window.location.search).get("calm") === "1" || isReducedMotion(window);
}

function createOverlay() {
  const overlay = document.createElement("div");
  overlay.id = "p10VrOverlay";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-label", "Powers of Ten VR View");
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
  badge.textContent = "Powers of Ten VR (Quest 3S | Discrete 10x Steps | 44 Stops)";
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
  exitBtn.id = "p10VrExitBtn";
  exitBtn.textContent = "Exit VR Preview";
  Object.assign(exitBtn.style, {
    background: "#1D2432",
    color: "#F3EAD6",
    border: "2px solid #E6B84C",
    borderRadius: "8px",
    padding: "8px 14px",
    minHeight: "44px",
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

function createPlateTextureCache(onLoaded) {
  const cache = new Map();
  const fallbackCanvas = document.createElement("canvas");
  fallbackCanvas.width = PLATE_TEX_SIZE;
  fallbackCanvas.height = PLATE_TEX_SIZE;
  const fctx = fallbackCanvas.getContext("2d");
  fctx.fillStyle = "#111827";
  fctx.fillRect(0, 0, PLATE_TEX_SIZE, PLATE_TEX_SIZE);
  fctx.strokeStyle = "#56B4E9";
  fctx.lineWidth = 6;
  fctx.strokeRect(14, 14, PLATE_TEX_SIZE - 28, PLATE_TEX_SIZE - 28);
  fctx.fillStyle = "#F3EAD6";
  fctx.font = "700 60px " + FONT_STACK;
  fctx.textAlign = "center";
  fctx.textBaseline = "middle";
  fctx.fillText("Loading plate...", PLATE_TEX_SIZE / 2, PLATE_TEX_SIZE / 2);

  const fallbackTex = new THREE.CanvasTexture(fallbackCanvas);
  fallbackTex.colorSpace = THREE.SRGBColorSpace;

  function getTexture(plate) {
    if (cache.has(plate.id)) return cache.get(plate.id);
    cache.set(plate.id, fallbackTex);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = PLATE_TEX_SIZE;
      c.height = PLATE_TEX_SIZE;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#0B1120";
      ctx.fillRect(0, 0, PLATE_TEX_SIZE, PLATE_TEX_SIZE);
      ctx.drawImage(img, 0, 0, PLATE_TEX_SIZE, PLATE_TEX_SIZE);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = true;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      cache.set(plate.id, tex);
      if (typeof onLoaded === "function") onLoaded(plate.id, tex);
    };
    img.src = new URL("../plates/" + plate.file, import.meta.url).href;
    return fallbackTex;
  }

  return { getTexture, cache, fallbackCanvas };
}

function wrapFill(ctx, text, x, y, maxW, lineH) {
  const words = String(text).split(" ");
  let line = "";
  let yy = y;
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (line && ctx.measureText(test).width > maxW) {
      ctx.fillText(line, x, yy);
      line = w;
      yy += lineH;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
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

function measureLabel(ctx, text, px) {
  ctx.font = "700 " + px + "px " + FONT_STACK;
  return ctx.measureText(text).width;
}

function fitPanelFont(ctx, buttons) {
  const px = 56;
  const ok = buttons.every((b) => measureLabel(ctx, b.label, px) <= b.w - 40);
  return ok ? px : 56;
}

function drawButton(ctx, b, hovered, fontPx) {
  const exit = b.id === "exit-vr";
  drawRoundedRect(ctx, b.x, b.y, b.w, b.h, 14);
  ctx.fillStyle = exit ? "#2A1B18" : b.active ? "#E6B84C" : hovered ? "#243447" : "#1D2432";
  ctx.fill();
  ctx.lineWidth = exit ? 3 : hovered ? 5 : 3;
  ctx.strokeStyle = exit ? "#D55E00" : b.id === "reset:power" ? "#D55E00" : hovered ? "#56B4E9" : b.active ? "#F3EAD6" : "#94A3B8";
  ctx.stroke();

  ctx.fillStyle = exit ? "#F4EFE6" : b.active ? "#0B1130" : "#F3EAD6";
  ctx.font = "700 " + fontPx + "px " + FONT_STACK;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 2);
}

export async function initPowersOfTenVR() {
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

  let renderer, scene, camera, rig, dioramaGroup;
  let plateMat, fadeMat, nestedGroup, nestedLabelTex, nestedLabelCanvas;
  let captionTex, captionCanvas, captionMesh, plateMesh, nestedLabelMesh, starfield, railMarker, stampMesh, tickMesh;
  let consolePanel, boardPanel, vrInput, comfort, sessionCtrl;
  let state, texCache;
  let hoveredConsoleId = null;
  let hoveredBoardId = null;
  let consoleDirty = true;
  let boardDirty = true;
  let lastHudDrawMs = 0;
  let lastTickMs = performance.now();

  const BOARD_BUTTONS = getP10BoardButtons();
  const EXIT_BUTTON = getP10ExitButton();

  function getStorage() {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  }

  function applyViewpoint(index) {
    state.viewpointIndex = ((index % P10_VIEWPOINTS.length) + P10_VIEWPOINTS.length) % P10_VIEWPOINTS.length;
    const vp = P10_VIEWPOINTS[state.viewpointIndex];
    const hOffset = state.heightMode === "standing" ? 0.30 : 0.0;
    camera.position.set(vp.pos[0], vp.pos[1] + hOffset, vp.pos[2]);
    camera.lookAt(vp.lookAt[0], vp.lookAt[1] + hOffset, vp.lookAt[2]);
  }

  function applyHeightMode() {
    const tableY = DIORAMA_HEIGHTS[state.heightMode];
    dioramaGroup.position.y = tableY;
    dioramaGroup.position.z = -0.72;
    const hOffset = state.heightMode === "standing" ? 0.30 : 0.0;
    const eyeY = 1.20 + hOffset;
    const az = 34 * Math.PI / 180;
    const radius = 1.20;
    const y = eyeY - 0.15;
    const place = (mesh) => {
      mesh.position.set(radius * Math.sin(mesh === consolePanel.mesh ? az : -az), y, -radius * Math.cos(az));
      mesh.lookAt(0, y, 0);
    };
    place(consolePanel.mesh);
    place(boardPanel.mesh);
    applyViewpoint(state.viewpointIndex);
  }

  function updateCaptionStrip() {
    const { plate } = plateForPower(state.power);
    const ctx = captionCanvas.getContext("2d");
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, captionCanvas.width, captionCanvas.height);
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, captionCanvas.width - 8, captionCanvas.height - 8);

    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const maxW = captionCanvas.width - 56;
    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 56px " + FONT_STACK;
    let y = wrapFill(ctx, plate.name, 28, 28, maxW, 58) + 58;
    ctx.font = "600 56px " + FONT_STACK;
    y = wrapFill(ctx, "About " + plainSize(plate.size), 28, y, maxW, 58) + 58;
    ctx.fillStyle = "#B8B2A6";
    wrapFill(ctx, plate.caption, 28, y, maxW, 58);
    captionTex.needsUpdate = true;
  }

  function updateNestedLabel() {
    const ctx = nestedLabelCanvas.getContext("2d");
    ctx.fillStyle = "#111827";
    ctx.fillRect(0, 0, nestedLabelCanvas.width, nestedLabelCanvas.height);
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, nestedLabelCanvas.width - 6, nestedLabelCanvas.height - 6);
    ctx.fillStyle = "#E6B84C";
    ctx.font = "700 56px " + FONT_STACK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(nestedFrameLabel(state.power), nestedLabelCanvas.width / 2, nestedLabelCanvas.height / 2);
    nestedLabelTex.needsUpdate = true;
  }

  function updateRailAndPlate() {
    const { plate } = plateForPower(state.power);
    const tex = texCache.getTexture(plate);
    if (plateMat.map !== tex) {
      plateMat.map = tex;
      plateMat.needsUpdate = true;
    }

    nestedGroup.visible = state.showNestedFrame;
    starfield.visible = isAstronomicalPower(state.power);

    // Rail marker X position across 1.10 m rail (-0.55 .. +0.55)
    const frac = (state.power - Z_MIN) / (Z_MAX - Z_MIN);
    railMarker.position.x = -0.55 + frac * 1.10;
    railMarker.position.z = -0.54;
    railMarker.position.y = 0.046;

    // Update instanced stamp marks
    const dummy = new THREE.Object3D();
    const stampedSet = new Set(state.stamps);
    for (let i = 0; i < POWERS.length; i++) {
      const n = POWERS[i];
      const f = i / (POWERS.length - 1);
      const x = -0.55 + f * 1.10;
      const stamped = stampedSet.has(n);
      dummy.position.set(x, 0.018, -0.40);
      dummy.scale.set(stamped ? 1 : 0.001, stamped ? 1 : 0.001, stamped ? 1 : 0.001);
      dummy.updateMatrix();
      stampMesh.setMatrixAt(i, dummy.matrix);
    }
    stampMesh.instanceMatrix.needsUpdate = true;

    updateCaptionStrip();
    updateNestedLabel();
    consoleDirty = true;
    boardDirty = true;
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

    drawRoundedRect(ctx, 286, 16, 452, 92, 14);
    ctx.fillStyle = "#0B1120";
    ctx.fill();
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 56px " + FONT_STACK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(formatPower(state.power), 512, 62);

    const buttons = getP10ConsoleButtons(state);
    const fontPx = fitPanelFont(ctx, buttons);
    for (const b of buttons) {
      drawButton(ctx, b, b.id === hoveredConsoleId, fontPx);
    }

    const hintY = Math.max(...buttons.map((b) => b.y + b.h)) + 48;
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.font = "600 56px " + FONT_STACK;
    if (state.mode === "zoom") {
      ctx.fillStyle = "#F3EAD6";
      ctx.fillText("Each whole power of ten is a stop.", 36, hintY);
    } else if (state.mode === "hunt") {
      const targetName = state.hunt.target ? state.hunt.target.name : "";
      ctx.fillStyle = "#E6B84C";
      ctx.fillText("Find: " + targetName, 36, hintY);
      ctx.fillStyle = state.hunt.foundThisCard ? "#009E73" : "#F3EAD6";
      ctx.fillText(formatSizeHuntPrompt(state.hunt.finds), 36, hintY + 64);
    } else if (state.mode === "predict") {
      const pred = PREDICTIONS[state.predict.index];
      ctx.fillStyle = "#F3EAD6";
      wrapFill(ctx, pred.q, 36, hintY, W - 72, 62);
    } else if (state.mode === "sandbox") {
      const pA = byId(state.sandbox.aId);
      const pB = byId(state.sandbox.bId);
      ctx.fillStyle = "#56B4E9";
      wrapFill(ctx, formatSandboxComparison(pA, pB), 36, hintY, W - 72, 62);
    }

    ctx.fillStyle = "#B8B2A6";
    ctx.font = "600 56px " + FONT_STACK;
    ctx.fillText(
      state.mode === "sandbox"
        ? "A: " + byId(state.sandbox.aId).name + "  |  B: " + byId(state.sandbox.bId).name
        : "Stamps: " + state.stampCount + " of " + POWERS.length + " powers visited",
      36,
      hintY + 128
    );

    consolePanel.texture.needsUpdate = true;
    consoleDirty = false;
  }

  function drawBoardHUD() {
    const ctx = boardPanel.canvas.getContext("2d");
    const W = boardPanel.canvas.width;
    const H = boardPanel.canvas.height;
    const { plate } = plateForPower(state.power);

    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = "rgba(17, 24, 39, 0.96)";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#E6B84C";
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, W - 8, H - 8);

    // Header
    ctx.fillStyle = "#F3EAD6";
    ctx.font = "700 56px " + FONT_STACK;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(plate.name + " (" + formatPower(state.power) + ")", 32, 28);

    // Right badge: step ratio
    drawRoundedRect(ctx, 640, 20, 352, 86, 12);
    ctx.fillStyle = "#1D2432";
    ctx.fill();
    ctx.strokeStyle = "#56B4E9";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#56B4E9";
    ctx.font = "700 56px " + FONT_STACK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("1 step = x10", 816, 63);

    // Middle lines: view height, plate size & caption, honesty note
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    const viewMeters = Math.pow(10, state.power);
    ctx.fillStyle = "#E6B84C";
    ctx.font = "600 56px " + FONT_STACK;
    const row = (label, value, y) => {
      const valueW = (W - 64) * 0.48;
      ctx.textAlign = "left";
      ctx.fillText(label, 32, y);
      ctx.textAlign = "right";
      ctx.fillText(value, W - 32, y);
      ctx.textAlign = "left";
    };
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "600 56px " + FONT_STACK;
    row("View height", plainSize(viewMeters), 140);
    row("Nested frame", nestedFrameLabel(state.power), 204);
    row("Object size", plainSize(plate.size), 268);

    ctx.fillStyle = "#B8B2A6";
    ctx.font = "600 56px " + FONT_STACK;
    const noteLine = state.transition.jumpNote
      ? state.transition.jumpNote
      : "Pictures resized between stops. Ruler is exact.";
    wrapFill(ctx, noteLine, 32, 340, W - 64, 62);

    // Lab prompt / What's confusing?
    ctx.fillStyle = "#56B4E9";
    ctx.font = "600 56px " + FONT_STACK;
    wrapFill(ctx, "Exit check: " + CONFUSING_PROMPT, 32, 500, W - 64, 62);

    // Self-check buttons (Got It / Getting There / Got Stuck)
    const boardFontPx = fitPanelFont(ctx, BOARD_BUTTONS.concat(EXIT_BUTTON));
    for (const b of BOARD_BUTTONS) {
      drawButton(
        ctx,
        { ...b, active: state.selfCheck === b.id },
        b.id === hoveredBoardId,
        boardFontPx
      );
    }
    drawButton(ctx, EXIT_BUTTON, EXIT_BUTTON.id === hoveredBoardId, boardFontPx);

    boardPanel.texture.needsUpdate = true;
    boardDirty = false;
  }

  function handleAction(id) {
    const now = performance.now();
    const store = getStorage();

    if (id.startsWith("mode:")) {
      state.mode = id.slice(5);
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "step:up") {
      requestPowerTransition(state, state.power + 1, now, store);
      return;
    }
    if (id === "step:down") {
      requestPowerTransition(state, state.power - 1, now, store);
      return;
    }
    if (id === "obj:up") {
      requestPowerTransition(state, neighborPlateStop(state.power, 1), now, store);
      return;
    }
    if (id === "obj:down") {
      requestPowerTransition(state, neighborPlateStop(state.power, -1), now, store);
      return;
    }
    if (id === "toggle:nested") {
      state.showNestedFrame = !state.showNestedFrame;
      nestedGroup.visible = state.showNestedFrame;
      consoleDirty = true;
      return;
    }
    if (id === "view:next") {
      applyViewpoint(state.viewpointIndex + 1);
      consoleDirty = true;
      return;
    }
    if (id === "reset:power") {
      requestPowerTransition(state, 0, now, store);
      state.mode = "zoom";
      consoleDirty = true;
      boardDirty = true;
      return;
    }
    if (id === "height:toggle") {
      state.heightMode = state.heightMode === "seated" ? "standing" : "seated";
      applyHeightMode();
      consoleDirty = true;
      return;
    }
    if (id === "hunt:new") {
      pickNewHuntCard(state);
      consoleDirty = true;
      return;
    }
    if (id.startsWith("predict:choice:")) {
      const val = Number(id.slice("predict:choice:".length));
      submitPredictionGuess(state, val, now, store);
      updateRailAndPlate();
      return;
    }
    if (id === "predict:next") {
      nextPredictionQuestion(state);
      consoleDirty = true;
      return;
    }
    if (id === "sandbox:prevA" || id === "sandbox:nextA") {
      const idx = PLATES.findIndex((p) => p.id === state.sandbox.aId);
      const next = (idx + (id === "sandbox:nextA" ? 1 : -1) + PLATES.length) % PLATES.length;
      state.sandbox.aId = PLATES[next].id;
      consoleDirty = true;
      return;
    }
    if (id === "sandbox:prevB" || id === "sandbox:nextB") {
      const idx = PLATES.findIndex((p) => p.id === state.sandbox.bId);
      const next = (idx + (id === "sandbox:nextB" ? 1 : -1) + PLATES.length) % PLATES.length;
      state.sandbox.bId = PLATES[next].id;
      consoleDirty = true;
      return;
    }
    if (id === "sandbox:goA") {
      requestPowerTransition(state, plateStopFor(byId(state.sandbox.aId)), now, store);
      return;
    }
    if (id === "sandbox:goB") {
      requestPowerTransition(state, plateStopFor(byId(state.sandbox.bId)), now, store);
      return;
    }
    if (id.startsWith("self:")) {
      state.selfCheck = id;
      boardDirty = true;
      return;
    }
    if (id === "exit-vr") {
      if (sessionCtrl && sessionCtrl.isActive()) sessionCtrl.exitVR();
      else stopPreview();
    }
  }

  function buildScene() {
    if (mounted) return;
    mounted = true;

    state = createPowersOfTenVRState({
      calm: isCalmFlag(),
      hash: window.location.hash,
      storage: getStorage(),
    });

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x060a14);

    camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.05, 80);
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

    // Lighting (at most 1 ambient + 1 directional per Quest 3S budget)
    scene.add(new THREE.AmbientLight(0xdbeafe, 0.72));
    const dirLight = new THREE.DirectionalLight(0xfff7ed, 0.95);
    dirLight.position.set(1.2, 2.8, 1.4);
    scene.add(dirLight);

    // Starfield (visible on Earth and beyond)
    const starCount = 900;
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const th = (i * 2.399963) % (Math.PI * 2);
      const ph = Math.acos(1 - 2 * ((i + 0.5) / starCount));
      const r = 18 + (i % 7) * 1.5;
      starPos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      starPos[i * 3 + 1] = Math.abs(r * Math.cos(ph)) + 1.0;
      starPos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    starfield = new THREE.Points(
      starGeo,
      new THREE.PointsMaterial({ color: 0xf3ead6, size: 0.08, sizeAttenuation: true })
    );
    scene.add(starfield);

    // Stationary tabletop diorama group
    dioramaGroup = new THREE.Group();
    dioramaGroup.position.set(0, DIORAMA_HEIGHTS.seated, -0.72);
    scene.add(dioramaGroup);

    // Lab table (1.30 x 0.72 m)
    const tableMesh = new THREE.Mesh(
      new THREE.BoxGeometry(1.30, 0.04, 0.72),
      new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.9, metalness: 0.05 })
    );
    tableMesh.position.set(0, -0.02, -0.68);
    dioramaGroup.add(tableMesh);

    // Scale Plate Assembly (0.40 x 0.40 m, tilted 20 deg up toward student)
    const plateAssembly = new THREE.Group();
    plateAssembly.position.set(0, 0.10, -0.74);
    plateAssembly.rotation.x = -Math.PI / 2 + (20 * Math.PI) / 180;
    dioramaGroup.add(plateAssembly);

    // Thin matte plate backing frame
    const frameMesh = new THREE.Mesh(
      new THREE.BoxGeometry(PLATE_SIDE_M + 0.024, PLATE_SIDE_M + 0.024, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x1d2432, roughness: 0.85 })
    );
    frameMesh.position.z = -0.008;
    plateAssembly.add(frameMesh);

    texCache = createPlateTextureCache((plateId, tex) => {
      const cur = plateForPower(state.power).plate;
      if (cur.id === plateId) {
        plateMat.map = tex;
        plateMat.needsUpdate = true;
      }
    });

    plateMat = new THREE.MeshBasicMaterial({ map: texCache.getTexture(plateForPower(state.power).plate) });
    plateMesh = new THREE.Mesh(new THREE.PlaneGeometry(PLATE_SIDE_M, PLATE_SIDE_M), plateMat);
    plateAssembly.add(plateMesh);

    // Discrete fade-blink overlay quad over plate only
    fadeMat = new THREE.MeshBasicMaterial({
      color: 0x060a14,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const fadeMesh = new THREE.Mesh(new THREE.PlaneGeometry(PLATE_SIDE_M + 0.004, PLATE_SIDE_M + 0.004), fadeMat);
    fadeMesh.position.z = 0.004;
    plateAssembly.add(fadeMesh);

    // Nested 10x Frame (exact 0.040 x 0.040 m in lower-left corner + 10 tenth ticks)
    nestedGroup = new THREE.Group();
    nestedGroup.position.z = 0.006;
    plateAssembly.add(nestedGroup);

    const goldMat = new THREE.MeshBasicMaterial({ color: 0xe6b84c });
    const barT = 0.0035;
    const nx = -PLATE_SIDE_M / 2 + NESTED_SIDE_M / 2 + 0.008;
    const ny = -PLATE_SIDE_M / 2 + NESTED_SIDE_M / 2 + 0.008;
    const edges = [
      [NESTED_SIDE_M, barT, nx, ny - NESTED_SIDE_M / 2],
      [NESTED_SIDE_M, barT, nx, ny + NESTED_SIDE_M / 2],
      [barT, NESTED_SIDE_M, nx - NESTED_SIDE_M / 2, ny],
      [barT, NESTED_SIDE_M, nx + NESTED_SIDE_M / 2, ny],
    ];
    for (const [ew, eh, ex, ey] of edges) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(ew, eh), goldMat);
      m.position.set(ex, ey, 0);
      nestedGroup.add(m);
    }

    // Ten tenth-ticks along bottom edge of plate (InstancedMesh)
    const tenthTicks = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.003, 0.014), goldMat, 11);
    const td = new THREE.Object3D();
    for (let i = 0; i <= 10; i++) {
      td.position.set(-PLATE_SIDE_M / 2 + (i / 10) * PLATE_SIDE_M, -PLATE_SIDE_M / 2 + 0.007, 0);
      td.updateMatrix();
      tenthTicks.setMatrixAt(i, td.matrix);
    }
    tenthTicks.instanceMatrix.needsUpdate = true;
    nestedGroup.add(tenthTicks);

    // Nested frame label strip
    nestedLabelCanvas = document.createElement("canvas");
    nestedLabelCanvas.width = 512;
    nestedLabelCanvas.height = 112;
    nestedLabelTex = new THREE.CanvasTexture(nestedLabelCanvas);
    nestedLabelTex.colorSpace = THREE.SRGBColorSpace;
    nestedLabelMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.10),
      new THREE.MeshBasicMaterial({ map: nestedLabelTex })
    );
    nestedLabelMesh.position.set(nx + 0.085, ny, 0.001);
    nestedGroup.add(nestedLabelMesh);

    // Caption strip on table in front of plate
    captionCanvas = document.createElement("canvas");
    captionCanvas.width = 1024;
    captionCanvas.height = 284;
    captionTex = new THREE.CanvasTexture(captionCanvas);
    captionTex.colorSpace = THREE.SRGBColorSpace;
    captionMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.96, 0.26625),
      new THREE.MeshBasicMaterial({ map: captionTex })
    );
    // Below both side panels, the figure, and the nested label.
    captionMesh.position.set(0, -0.16, 0.28);
    captionMesh.rotation.x = -0.55;
    dioramaGroup.add(captionMesh);

    // Log Rail (1.10 m, 44 ticks -16..27)
    const railBase = new THREE.Mesh(
      new THREE.BoxGeometry(1.14, 0.012, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x1d2432, roughness: 0.8 })
    );
    railBase.position.set(0, 0.006, -0.40);
    dioramaGroup.add(railBase);

    tickMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.005, 0.016, 0.022),
      new THREE.MeshBasicMaterial({ color: 0x56b4e9 }),
      POWERS.length
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < POWERS.length; i++) {
      const f = i / (POWERS.length - 1);
      const major = POWERS[i] % 5 === 0 || POWERS[i] === 0;
      dummy.position.set(-0.55 + f * 1.10, 0.014, -0.40);
      dummy.scale.set(major ? 1.6 : 1.0, major ? 1.5 : 1.0, major ? 1.3 : 1.0);
      dummy.updateMatrix();
      tickMesh.setMatrixAt(i, dummy.matrix);
    }
    tickMesh.instanceMatrix.needsUpdate = true;
    dioramaGroup.add(tickMesh);

    stampMesh = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.009, 0.006, 0.009),
      new THREE.MeshBasicMaterial({ color: 0x009e73 }),
      POWERS.length
    );
    dioramaGroup.add(stampMesh);

    // Brass Gold current-power marker
    railMarker = new THREE.Mesh(
      new THREE.ConeGeometry(0.014, 0.032, 3),
      new THREE.MeshBasicMaterial({ color: 0xe6b84c })
    );
    railMarker.position.set(0, 0.046, -0.54);
    railMarker.rotation.x = Math.PI;
    dioramaGroup.add(railMarker);

    // Console Panel (1024 x 768) & Telemetry Board (1024 x 512) via vr-kit createVRPanel
    consolePanel = createVRPanel({
      THREE,
      width: 1024,
      height: 1344,
      worldWidth: 0.90,
      worldHeight: 0.90 * 1344 / 1024,
    });
    consolePanel.mesh.position.set(1.20 * Math.sin(34 * Math.PI / 180), 1.05, -1.20 * Math.cos(34 * Math.PI / 180));
    consolePanel.mesh.lookAt(0, 1.05, 0);
    scene.add(consolePanel.mesh);

    boardPanel = createVRPanel({
      THREE,
      width: 1024,
      height: 1344,
      worldWidth: 0.90,
      worldHeight: 0.90 * 1344 / 1024,
    });
    boardPanel.mesh.position.set(1.20 * Math.sin(-34 * Math.PI / 180), 1.05, -1.20 * Math.cos(-34 * Math.PI / 180));
    boardPanel.mesh.lookAt(0, 1.05, 0);
    scene.add(boardPanel.mesh);

    // Comfort (30-deg snap turn only) & VRInput built strictly before setSession
    comfort = createVRComfort({ rig, snapTurnDeg: 30 });
    const xrRaycaster = new THREE.Raycaster();

    function pickPanelFromRay(ray) {
      if (!ray || !ray.origin || !ray.dir) return null;
      xrRaycaster.set(ray.origin, ray.dir);
      const hits = xrRaycaster.intersectObjects([consolePanel.mesh, boardPanel.mesh], false);
      return hits.length > 0 ? hits[0] : null;
    }

    sessionCtrl = createVRSession({
      renderer,
      onBuildRig: () => {
        if (!vrInput) {
          vrInput = new VRInput(THREE, renderer, rig, {
            onSelectStart: (i, ray) => {
              const hit = pickPanelFromRay(ray);
              if (!hit || !hit.uv) return;
              if (hit.object === consolePanel.mesh) {
                const px = hit.uv.x * 1024;
                const py = (1 - hit.uv.y) * consolePanel.canvas.height;
                for (const b of getP10ConsoleButtons(state)) {
                  if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
                    handleAction(b.id);
                    break;
                  }
                }
              } else if (hit.object === boardPanel.mesh) {
                const px = hit.uv.x * 1024;
                const py = (1 - hit.uv.y) * boardPanel.canvas.height;
                for (const b of BOARD_BUTTONS.concat(EXIT_BUTTON)) {
                  if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
                    handleAction(b.id);
                    break;
                  }
                }
              }
            },
            onThumbstick: (i, axes) => {
              if (i === 1) comfort.processThumbstick((axes && axes.x) || 0, performance.now());
            },
          });
        }
      },
      onSessionStart: () => {
        overlay.style.display = "flex";
        running = true;
        renderer.setAnimationLoop(renderFrame);
      },
      onSessionEnd: () => {
        renderer.setAnimationLoop(null);
        running = false;
        overlay.style.display = "none";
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
          const px = hit.uv.x * 1024;
          const py = (1 - hit.uv.y) * consolePanel.canvas.height;
          for (const b of getP10ConsoleButtons(state)) {
            if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) {
              handleAction(b.id);
              break;
            }
          }
        } else if (hit.object === boardPanel.mesh) {
          const px = hit.uv.x * 1024;
          const py = (1 - hit.uv.y) * boardPanel.canvas.height;
          for (const b of BOARD_BUTTONS.concat(EXIT_BUTTON)) {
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
    updateRailAndPlate();
    drawConsoleHUD();
    drawBoardHUD();

    // Test hook
    window.__powersOfTenVR = {
      getState: () => ({
        mode: state.mode,
        power: state.power,
        plateId: plateForPower(state.power).plate.id,
        stampCount: state.stampCount,
        calm: state.calm,
        showNestedFrame: state.showNestedFrame,
        huntPrompt: formatSizeHuntPrompt(state.hunt.finds),
        transitionPhase: state.transition.phase,
        overlayAlpha: state.transition.overlayAlpha,
      }),
      getBudget: () => ({
        calls: renderer.info.render.calls,
        triangles: renderer.info.render.triangles,
      }),
      textReport: () => textProbe.report([
        { id: "console", canvas: consolePanel.canvas, mesh: consolePanel.mesh },
        { id: "board", canvas: boardPanel.canvas, mesh: boardPanel.mesh },
        { id: "caption", canvas: captionCanvas, worldWidth: meshWorldWidth(captionMesh) || 0.96 },
        { id: "nested", canvas: nestedLabelCanvas, worldWidth: 0.46 },
        { id: "plate", canvas: texCache.fallbackCanvas, worldWidth: PLATE_SIDE_M },
      ]),
      getRigPose: () => ({
        x: rig.position.x,
        y: rig.position.y,
        z: rig.position.z,
        rotY: rig.rotation.y,
      }),
      pressButton: (id) => handleAction(id),
      setHeightMode: (mode) => {
        state.heightMode = mode === "standing" ? "standing" : "seated";
        applyHeightMode();
      },
      getWorldBounds: () => {
        const boxOf = (mesh) => {
          if (!mesh) return null;
          mesh.updateWorldMatrix(true, false);
          const box = new THREE.Box3().setFromObject(mesh);
          return { min: box.min.toArray(), max: box.max.toArray() };
        };
        return {
          card: boxOf(captionMesh),
          console: boxOf(consolePanel && consolePanel.mesh),
          board: boxOf(boardPanel && boardPanel.mesh),
          figure: boxOf(plateMesh),
          nested: boxOf(nestedLabelMesh),
          heightMode: state.heightMode,
        };
      },
      jumpTo: (n) => {
        requestPowerTransition(state, n, performance.now(), getStorage());
      },
      setMode: (m) => handleAction("mode:" + m),
      getInputController: (i) => (vrInput && vrInput.ctrl[i] ? vrInput.ctrl[i].c : null),
      getButtonPoint: (id) => {
        const buttons = id === "exit-vr" || String(id).startsWith("self:")
          ? BOARD_BUTTONS.concat(EXIT_BUTTON)
          : getP10ConsoleButtons(state);
        const button = buttons.find((b) => b.id === id);
        const panel = id === "exit-vr" || String(id).startsWith("self:") ? boardPanel : consolePanel;
        if (!button || !panel) return null;
        const uvx = (button.x + button.w / 2) / panel.canvas.width;
        const uvy = 1 - (button.y + button.h / 2) / panel.canvas.height;
        const geo = panel.mesh.geometry.parameters;
        const local = new THREE.Vector3((uvx - 0.5) * geo.width, (uvy - 0.5) * geo.height, 0);
        panel.mesh.updateWorldMatrix(true, false);
        return panel.mesh.localToWorld(local).toArray();
      },
    };
  }

  function renderFrame() {
    const now = performance.now();
    const dtMs = Math.min(50, Math.max(0, now - lastTickMs));
    lastTickMs = now;

    const prevPower = state.power;
    tickPowersOfTenVR(state, dtMs, now, getStorage());
    fadeMat.opacity = state.transition.overlayAlpha;
    if (state.power !== prevPower) {
      updateRailAndPlate();
    }

    if (renderer.xr.isPresenting && vrInput) {
      vrInput.update(dtMs / 1000);
    }

    if ((consoleDirty || boardDirty) && now - lastHudDrawMs >= 100) {
      if (consoleDirty) drawConsoleHUD();
      if (boardDirty) drawBoardHUD();
      lastHudDrawMs = now;
    }

    renderer.render(scene, camera);
  }

  function startPreview() {
    buildScene();
    overlay.style.display = "flex";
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
    overlay.style.display = "none";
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

initPowersOfTenVR();
