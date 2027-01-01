// World-space CanvasTexture HUD for Coriolis Effect & Global Winds VR.
// Strictly follows PopBoard VR Style Guide & shared_tokens.md:
// - Near-Hand Console: 1024 x 640 px, 0.85 m wide, title >= 72 px, buttons >= 112 px, labels >= 56 px
// - Mid-Distance Telemetry Board: 1024 x 512 px, 1.35 m wide, title >= 72 px, readouts/verdict >= 56 px
// - Guided Start / Predict / Sink CER / Teacher Completion Board: 1024 x 384 px, 1.24 m wide, >= 56 px text, >= 112 px buttons
// - Dirty-flag redraw policy (Console/Prompt on hover/state change; Telemetry <= 10 Hz)

import { CW_VR_PALETTE } from "./cw-kit-fallback.js";
import { formatSpinRatio } from "../cw-physics.js";

export const CONSOLE_WIDTH_PX = 1280;
export const CONSOLE_HEIGHT_PX = 800;
export const TELEMETRY_WIDTH_PX = 1024;
export const TELEMETRY_HEIGHT_PX = 512;
export const PROMPT_WIDTH_PX = 1024;
export const PROMPT_HEIGHT_PX = 560;

export const MIN_TITLE_PX = 72;
export const MIN_FONT_PX = 56;
export const MIN_CAPTION_PX = 56;
export const MIN_BUTTON_PX = 112;

/**
 * All 5 Spec 5.3 Rossby presets exposed in VR Console (cycled via ro_next).
 */
export const VR_ROSSBY_PRESET_IDS = Object.freeze([
  "sink",
  "dust_devil",
  "tornado",
  "hurricane",
  "trade_winds",
]);

export const VR_ROSSBY_SHORT_LABELS = Object.freeze({
  sink: "Rossby: Sink",
  dust_devil: "Rossby: Dust",
  tornado: "Rossby: Tornado",
  hurricane: "Rossby: Cyclone",
  trade_winds: "Rossby: Trades",
});

/**
 * Pure button layout definition (1024 x 640 px) so Node tests can verify
 * hit targets >= 112 px, gutters >= 16 px, and zero overlap without DOM.
 */
export const CONSOLE_BUTTONS = Object.freeze([
  // Row 1 (y = 132..248, h = 116 px)
  // Mode row, labeled "Mode"
  { id: "vp1", label: "Turntable", x: 32, y: 176, w: 292, h: 124, group: "mode" },
  { id: "vp2", label: "North Pole", x: 340, y: 176, w: 292, h: 124, group: "mode" },
  { id: "vp3", label: "Wind Cells", x: 648, y: 176, w: 292, h: 124, group: "mode" },
  { id: "ghost", label: "Space View", x: 956, y: 176, w: 292, h: 124, group: "mode" },
  // Planet row, labeled "Planet"
  { id: "venus", label: "Venus", x: 32, y: 372, w: 292, h: 124, group: "planet" },
  { id: "earth", label: "Earth", x: 340, y: 372, w: 292, h: 124, group: "planet" },
  { id: "jupiter", label: "Jupiter", x: 648, y: 372, w: 292, h: 124, group: "planet" },
  { id: "pgf", label: "Pressure", x: 956, y: 372, w: 292, h: 124, group: "toggle" },
  // Controls row
  { id: "ro_next", label: "Rossby: Sink", x: 32, y: 524, w: 292, h: 124, group: "rossby" },
  { id: "recenter", label: "Recenter", x: 340, y: 524, w: 292, h: 124, group: "comfort" },
  { id: "play", label: "Pause", x: 648, y: 524, w: 292, h: 124, group: "sim" },
  { id: "reset", label: "Reset", x: 956, y: 524, w: 292, h: 124, group: "sim" },
]);

/**
 * Pure button layouts for the Guided VR Prompt / Start / Predict / Sink CER / Completion card.
 */
export function getPromptButtons(state) {
  if (!state || !state.vrStarted) {
    return [
      { id: "start_lab", label: "Start Lab", x: 32, y: 412, w: 460, h: 116, primary: true },
      { id: "launch_now", label: "Launch Parcel", x: 532, y: 412, w: 460, h: 116, primary: false },
    ];
  }
  if (state.vrCompleted && !state.reviewingPrompt) {
    return [
      { id: "review_lab", label: "Keep Exploring", x: 32, y: 412, w: 460, h: 116, primary: false },
      { id: "reset_lab", label: "Restart Check", x: 532, y: 412, w: 460, h: 116, primary: true },
    ];
  }
  if (state.rossbyPreset === "sink" && state.sinkCerAnswer == null) {
    return [
      { id: "cer_no", label: "No: Local Flow", x: 32, y: 412, w: 460, h: 116, primary: true },
      { id: "cer_yes", label: "Yes: Earth Spin", x: 532, y: 412, w: 460, h: 116, primary: false },
    ];
  }
  if (state.viewpoint === 1 && state.predictAnswer == null) {
    return [
      { id: "pred_right", label: "Right (South)", x: 32, y: 412, w: 306, h: 116, primary: true },
      { id: "pred_left", label: "Left (North)", x: 359, y: 412, w: 306, h: 116, primary: false },
      { id: "pred_none", label: "No Curve", x: 686, y: 412, w: 306, h: 116, primary: false },
    ];
  }
  if (state.rossbyPreset === "sink") {
    return [
      { id: "cer_no", label: "No: Local Flow", x: 32, y: 412, w: 460, h: 116, primary: false },
      { id: "cer_yes", label: "Yes: Earth Spin", x: 532, y: 412, w: 460, h: 116, primary: false },
    ];
  }
  return [
    { id: "launch_now", label: "Launch Parcel", x: 32, y: 412, w: 460, h: 116, primary: true },
    { id: "check_sink", label: "Check Sink CER", x: 532, y: 412, w: 460, h: 116, primary: false },
  ];
}

/**
 * Hit-test UV coordinates (u in [0,1], v in [0,1] from Three.js PlaneGeometry) against CONSOLE_BUTTONS.
 */
export function hitTestConsoleUV(u, v) {
  const px = u * CONSOLE_WIDTH_PX;
  const py = (1 - v) * CONSOLE_HEIGHT_PX;
  for (const btn of CONSOLE_BUTTONS) {
    if (px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h) {
      return btn;
    }
  }
  return null;
}

/**
 * Hit-test UV coordinates against the active VR Prompt / Start / CER / Completion card buttons.
 */
export function hitTestPromptUV(u, v, state) {
  const px = u * PROMPT_WIDTH_PX;
  const py = (1 - v) * PROMPT_HEIGHT_PX;
  const buttons = getPromptButtons(state);
  for (const btn of buttons) {
    if (px >= btn.x && px <= btn.x + btn.w && py >= btn.y && py <= btn.y + btn.h) {
      return btn;
    }
  }
  return null;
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


// Round 2: one label size per panel, 56 px floor. Never pass maxWidth to fillText,
// because maxWidth squeezes glyphs below the nominal size. Wrap instead.
function wrapWords(ctx, text, maxW) {
  const words = String(text).split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawCheckIcon(ctx, x, y, color) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 7;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(x, y + 2);
  ctx.lineTo(x + 12, y + 14);
  ctx.lineTo(x + 34, y - 14);
  ctx.stroke();
  ctx.restore();
}

export function createCoriolisVRHud(THREE) {
  // 1. Near-Hand Console (1024 x 640, exact spec 0.85 m wide x 0.53125 m tall, scale 1.0)
  const consoleCanvas = document.createElement("canvas");
  consoleCanvas.width = CONSOLE_WIDTH_PX;
  consoleCanvas.height = CONSOLE_HEIGHT_PX;
  const cCtx = consoleCanvas.getContext("2d");

  const consoleTex = new THREE.CanvasTexture(consoleCanvas);
  consoleTex.colorSpace = THREE.SRGBColorSpace;
  consoleTex.generateMipmaps = false;
  consoleTex.minFilter = THREE.LinearFilter;
  consoleTex.magFilter = THREE.LinearFilter;

  const consoleMat = new THREE.MeshBasicMaterial({
    map: consoleTex,
    transparent: true,
    toneMapped: false,
  });
  const consoleMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.0625, 0.664), consoleMat);
  consoleMesh.name = "CW_VR_Console";

  // 2. Mid-Distance Telemetry Board (1024 x 512, exact spec 1.35 m wide x 0.675 m tall, scale 1.0)
  const telCanvas = document.createElement("canvas");
  telCanvas.width = TELEMETRY_WIDTH_PX;
  telCanvas.height = TELEMETRY_HEIGHT_PX;
  const tCtx = telCanvas.getContext("2d");

  const telTex = new THREE.CanvasTexture(telCanvas);
  telTex.colorSpace = THREE.SRGBColorSpace;
  telTex.generateMipmaps = false;
  telTex.minFilter = THREE.LinearFilter;
  telTex.magFilter = THREE.LinearFilter;

  const telMat = new THREE.MeshBasicMaterial({
    map: telTex,
    transparent: true,
    toneMapped: false,
  });
  const telemetryMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.675), telMat);
  telemetryMesh.name = "CW_VR_Telemetry";

  // 3. Guided Start / Predict / Sink CER / Teacher Completion Board (1024 x 384, 1.24 m x 0.465 m, scale 1.0)
  const promptCanvas = document.createElement("canvas");
  promptCanvas.width = PROMPT_WIDTH_PX;
  promptCanvas.height = PROMPT_HEIGHT_PX;
  const pCtx = promptCanvas.getContext("2d");

  const promptTex = new THREE.CanvasTexture(promptCanvas);
  promptTex.colorSpace = THREE.SRGBColorSpace;
  promptTex.generateMipmaps = false;
  promptTex.minFilter = THREE.LinearFilter;
  promptTex.magFilter = THREE.LinearFilter;

  const promptMat = new THREE.MeshBasicMaterial({
    map: promptTex,
    transparent: true,
    toneMapped: false,
  });
  const promptMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.24, 0.678), promptMat);
  promptMesh.name = "CW_VR_Prompt";

  let consoleRedraws = 0;
  let telemetryRedraws = 0;
  let promptRedraws = 0;
  let lastConsoleKey = "";
  let lastTelKey = "";
  let lastPromptKey = "";
  let lastTelTimeMs = -9999;

  function renderConsole(state, hoveredId = null) {
    const key = [
      state.viewpoint,
      state.planet,
      state.showGhost ? 1 : 0,
      state.pgfOn ? 1 : 0,
      state.rossbyPreset,
      state.playing ? 1 : 0,
      state.seated ? 1 : 0,
      hoveredId || "",
    ].join("|");
    if (key === lastConsoleKey) return false;
    lastConsoleKey = key;
    consoleRedraws++;

    const ctx = cCtx;
    ctx.clearRect(0, 0, CONSOLE_WIDTH_PX, CONSOLE_HEIGHT_PX);

    // shared_tokens.md dark glass panel card
    drawRoundedRect(ctx, 8, 8, CONSOLE_WIDTH_PX - 16, CONSOLE_HEIGHT_PX - 16, 28);
    ctx.fillStyle = "rgba(19, 27, 38, 0.94)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = CW_VR_PALETTE.panelBorder;
    ctx.stroke();

    // Title >= 72 px
    ctx.fillStyle = CW_VR_PALETTE.ink;
    ctx.font = "700 72px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("CORIOLIS CONSOLE", 36, 28);

    ctx.strokeStyle = "rgba(230, 168, 46, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(32, 104);
    ctx.lineTo(1248, 104);
    ctx.stroke();

    ctx.font = "600 56px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillStyle = CW_VR_PALETTE.inkMuted;
    ctx.textBaseline = "top";
    ctx.fillText("Mode", 36, 112);
    ctx.fillText("Planet", 36, 308);

    const ghostOn = !!state.showGhost;
    for (const btn of CONSOLE_BUTTONS) {
      const isHovered = hoveredId === btn.id;
      // Mode row: exactly one active. Space View wins while the ghost path is shown.
      const isActive =
        (btn.id === "vp1" && !ghostOn && state.viewpoint === 1) ||
        (btn.id === "vp2" && !ghostOn && state.viewpoint === 2) ||
        (btn.id === "vp3" && !ghostOn && state.viewpoint === 3) ||
        (btn.id === "ghost" && ghostOn) ||
        (btn.id === "venus" && state.planet === "venus") ||
        (btn.id === "earth" && state.planet === "earth") ||
        (btn.id === "jupiter" && state.planet === "jupiter");
      // Pressure is an independent toggle, so it gets a check and an outline, not the row's gold.
      const isToggleOn = btn.id === "pgf" && state.pgfOn;

      let label = btn.label;
      if (btn.id === "play") label = state.playing ? "Pause" : "Play";
      if (btn.id === "ro_next") {
        label = VR_ROSSBY_SHORT_LABELS[state.rossbyPreset] || "Rossby: Sink";
      }
      if (btn.id === "recenter") {
        label = "Recenter";
      }

      drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 18);
      if (isActive) {
        ctx.fillStyle = CW_VR_PALETTE.brass;
      } else if (isHovered) {
        ctx.fillStyle = CW_VR_PALETTE.btnHover;
      } else {
        ctx.fillStyle = CW_VR_PALETTE.btnIdle;
      }
      ctx.fill();

      ctx.lineWidth = isHovered || isActive || isToggleOn ? 4 : 2;
      ctx.strokeStyle = isHovered
        ? CW_VR_PALETTE.cyan
        : (isActive ? CW_VR_PALETTE.activeBorder : (isToggleOn ? CW_VR_PALETTE.cyan : CW_VR_PALETTE.panelBorder));
      ctx.stroke();

      const marked = isActive || isToggleOn;
      if (marked) {
        drawCheckIcon(ctx, btn.x + btn.w - 46, btn.y + 24, isActive ? CW_VR_PALETTE.obsidian : CW_VR_PALETTE.cyan);
      }

      ctx.fillStyle = isActive ? CW_VR_PALETTE.obsidian : CW_VR_PALETTE.ink;
      ctx.font = "700 56px 'IBM Plex Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lines = wrapWords(ctx, label, btn.w - 20);
      const lh = 58;
      const cy = btn.y + btn.h / 2 + 2;
      for (let i = 0; i < lines.length; i++) {
        ctx.fillText(lines[i], btn.x + btn.w / 2, cy + (i - (lines.length - 1) / 2) * lh);
      }
    }

    // Footer caption, 56 px, no squeeze
    ctx.font = "600 56px 'IBM Plex Sans', sans-serif";
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = CW_VR_PALETTE.cyan;
    ctx.fillText("B/Y: Console", 36, 664);

    ctx.textAlign = "left";
    ctx.fillStyle = CW_VR_PALETTE.inkMuted;
    ctx.fillText("A/X: Recenter | Trigger: Launch", 36, 728);

    consoleTex.needsUpdate = true;
    return true;
  }

  function renderTelemetry(state, nowMs = performance.now()) {
    const fExp = (state.f * 1e5).toFixed(2);
    const spinStr = formatSpinRatio(state.omegaRatio);
    const roStr = state.rossby >= 1000
      ? Math.round(state.rossby).toLocaleString("en-US")
      : state.rossby >= 100
        ? state.rossby.toFixed(0)
        : state.rossby.toFixed(state.rossby >= 10 ? 1 : 2);
    const latTag = Math.abs(state.latDeg).toFixed(1) + (state.latDeg >= 0 ? "N" : "S");
    const stepsDone = state.stepsDone || 0;
    const score = state.quizScore || 0;
    const key = [
      state.planetName,
      fExp,
      spinStr,
      state.cells,
      roStr,
      state.rossbyVerdict,
      latTag,
      state.calm ? 1 : 0,
      stepsDone,
      score,
      state.vrCompleted ? 1 : 0,
    ].join("|");

    if (key === lastTelKey) return false;
    if (nowMs - lastTelTimeMs < 100 && lastTelKey !== "") return false;
    lastTelKey = key;
    lastTelTimeMs = nowMs;
    telemetryRedraws++;

    const ctx = tCtx;
    ctx.clearRect(0, 0, TELEMETRY_WIDTH_PX, TELEMETRY_HEIGHT_PX);

    drawRoundedRect(ctx, 8, 8, TELEMETRY_WIDTH_PX - 16, TELEMETRY_HEIGHT_PX - 16, 28);
    ctx.fillStyle = "rgba(19, 27, 38, 0.94)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = CW_VR_PALETTE.panelBorder;
    ctx.stroke();

    // Header title >= 72 px
    ctx.fillStyle = CW_VR_PALETTE.ink;
    ctx.font = "700 72px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("PLANETARY DATA", 36, 24);

    // Latitude badge >= 56 px
    ctx.fillStyle = CW_VR_PALETTE.brass;
    ctx.font = "600 56px 'IBM Plex Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText("LAT " + latTag, 988, 34);

    // Row 1: Plain-English Coriolis strength f and Spin (>= 56 px)
    ctx.textAlign = "left";
    ctx.fillStyle = CW_VR_PALETTE.cyan;
    ctx.font = "600 56px 'IBM Plex Sans', sans-serif";
    const fPrefix = "Coriolis f: " + fExp + " x 10";
    ctx.fillText(fPrefix, 36, 112);
    const supX = 36 + ctx.measureText(fPrefix).width + 4;
    // Real superscript, same 56 px size, raised baseline.
    ctx.fillText("-5", supX, 112 - 24);
    const afterSup = supX + ctx.measureText("-5").width + 8;
    ctx.fillText("/s", afterSup, 112);

    ctx.textAlign = "right";
    ctx.fillStyle = CW_VR_PALETTE.brass;
    ctx.fillText("Spin " + spinStr, 988, 112);

    // Row 2: Wind cells
    ctx.textAlign = "left";
    ctx.fillStyle = CW_VR_PALETTE.ink;
    ctx.fillText("Wind cells: " + state.cells + " per hemisphere", 36, 176);

    // Row 3: Rossby number, plain thousands
    ctx.fillStyle = state.rossby < 1 ? CW_VR_PALETTE.cyan : CW_VR_PALETTE.amber;
    ctx.fillText("Rossby number: " + roStr, 36, 240);

    // Rossby Log Gauge Bar (Ro from 1e-2 to 1e5, Ro = 1 divider)
    const bx = 36;
    const by = 318;
    const bw = 952;
    const bh = 30;
    const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grad.addColorStop(0, CW_VR_PALETTE.cyan);
    grad.addColorStop(0.45, CW_VR_PALETTE.brass);
    grad.addColorStop(1, CW_VR_PALETTE.amber);
    drawRoundedRect(ctx, bx, by, bw, bh, 12);
    ctx.fillStyle = grad;
    ctx.fill();

    // Ro = 1 divider line
    const ro1Frac = (0 - -2) / (5 - -2);
    const ro1X = bx + ro1Frac * bw;
    ctx.strokeStyle = CW_VR_PALETTE.ink;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(ro1X, by - 6);
    ctx.lineTo(ro1X, by + bh + 6);
    ctx.stroke();

    // Active Ro marker
    const logRo = Math.max(-2, Math.min(5, Math.log10(Math.max(1e-3, state.rossby))));
    const markerX = bx + ((logRo - -2) / 7) * bw;
    ctx.fillStyle = CW_VR_PALETTE.ink;
    ctx.beginPath();
    ctx.arc(markerX, by + bh / 2, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = CW_VR_PALETTE.obsidian;
    ctx.stroke();

    // Plain-English one-line Ro verdict >= 56 px
    const verdict =
      state.rossby > 10
        ? "Ro > 10: Local flow beats spin"
        : state.rossby < 1
          ? "Ro < 1: Earth spin curves path"
          : "Ro 1-10: Both spin & flow matter";
    // Verdict sits below the bar, in Parchment. Length suffix dropped.
    ctx.fillStyle = "#F4EFE6";
    ctx.font = "700 56px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(verdict, 36, 362);

    // Bottom status / completion line >= 56 px (citation moved to Desktop Physics Details drawer)
    ctx.font = "600 56px 'IBM Plex Sans', sans-serif";
    if (state.vrCompleted) {
      ctx.fillStyle = CW_VR_PALETTE.brass;
      ctx.fillText("DONE " + stepsDone + "/3 | Score " + score + "/2 | Show teacher", 36, 432);
    } else {
      ctx.fillStyle = CW_VR_PALETTE.inkMuted;
      ctx.fillText("Lab Progress: " + stepsDone + "/3 steps | Score " + score + "/2", 36, 432);
    }

    telTex.needsUpdate = true;
    return true;
  }

  function renderPrompt(state, hoveredId = null) {
    const key = [
      state.vrStarted ? 1 : 0,
      state.vrCompleted ? 1 : 0,
      state.reviewingPrompt ? 1 : 0,
      state.viewpoint,
      state.rossbyPreset,
      state.predictAnswer || "",
      state.sinkCerAnswer || "",
      state.stepsDone || 0,
      state.quizScore || 0,
      hoveredId || "",
    ].join("|");
    if (key === lastPromptKey) return false;
    lastPromptKey = key;
    promptRedraws++;

    const ctx = pCtx;
    ctx.clearRect(0, 0, PROMPT_WIDTH_PX, PROMPT_HEIGHT_PX);

    drawRoundedRect(ctx, 8, 8, PROMPT_WIDTH_PX - 16, PROMPT_HEIGHT_PX - 16, 28);
    ctx.fillStyle = "rgba(19, 27, 38, 0.94)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = state.vrCompleted ? CW_VR_PALETTE.brass : CW_VR_PALETTE.panelBorder;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.textBaseline = "top";

    let title = "CORIOLIS LAB";
    let line1 = "";
    let line2 = "";
    let titleColor = CW_VR_PALETTE.brass;

    if (!state.vrStarted) {
      title = "GOAL: SEE WHY MOVING AIR CURVES";
      line1 = "Point at the globe and pull Trigger to launch a parcel.";
      line2 = "B/Y: show console | A/X: Recenter";
    } else if (state.vrCompleted && !state.reviewingPrompt) {
      title = "LAB COMPLETE: SHOW TEACHER";
      titleColor = CW_VR_PALETTE.brass;
      line1 = "Steps Done: " + (state.stepsDone || 3) + "/3  |  Check Score: " + (state.quizScore || 0) + "/2";
      line2 = "Great work! Show this card to your teacher.";
    } else if (state.rossbyPreset === "sink") {
      title = "SINK DRAIN CER (Ro ~ 18,400)";
      if (state.sinkCerAnswer === "no") {
        titleColor = CW_VR_PALETTE.cyan;
        line1 = "[OK] Correct! Ro >> 1 means basin shape & swirl win.";
        line2 = "Earth's spin is too weak at 0.3 m scale.";
      } else if (state.sinkCerAnswer === "yes") {
        titleColor = CW_VR_PALETTE.amber;
        line1 = "[!] Check Ro: 18,400 >> 1, so Coriolis is tiny here.";
        line2 = "Try again: local drain swirl beats Earth's spin.";
      } else {
        line1 = "Does Earth's rotation control your sink drain swirl?";
        line2 = "Use Ro = 18,400 as evidence. Pick a claim:";
      }
    } else if (state.viewpoint === 1 && state.predictAnswer == null) {
      title = "PREDICT THEN RUN (JASPER, 38.4N)";
      line1 = "Launch air due East. Which way does Earth curve it?";
      line2 = "Pick your prediction, then watch the gold trail:";
    } else if (state.predictAnswer === "right") {
      title = "PREDICT CHECK: RIGHT (SOUTH)";
      titleColor = CW_VR_PALETTE.cyan;
      line1 = "[OK] Correct! Moving air curves Right in the North.";
      line2 = "Next: press Rossby: Sink to test the drain myth.";
    } else if (state.predictAnswer != null) {
      title = "PREDICT CHECK: LOOK AT GOLD TRAIL";
      titleColor = CW_VR_PALETTE.amber;
      line1 = "[!] In the Northern Hemisphere, air curves Right (South).";
      line2 = "Next: press Rossby: Sink to test the drain myth.";
    } else {
      title = "EXPLORE GLOBAL WIND BELTS";
      line1 = "Pull Trigger on the globe to launch from any latitude.";
      line2 = "White dashed = straight space | Gold = curved Earth.";
    }

    // Wrap instead of squeezing. All prompt text stays >= 56 px.
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    let py = 22;
    ctx.fillStyle = titleColor;
    ctx.font = "700 60px 'IBM Plex Sans', sans-serif";
    for (const ln of wrapWords(ctx, title, PROMPT_WIDTH_PX - 72)) {
      ctx.fillText(ln, 36, py);
      py += 66;
    }
    py += 6;
    ctx.fillStyle = CW_VR_PALETTE.ink;
    ctx.font = "600 56px 'IBM Plex Sans', sans-serif";
    for (const ln of wrapWords(ctx, line1, PROMPT_WIDTH_PX - 72)) {
      ctx.fillText(ln, 36, py);
      py += 62;
    }
    ctx.fillStyle = CW_VR_PALETTE.inkMuted;
    ctx.font = "500 56px 'IBM Plex Sans', sans-serif";
    for (const ln of wrapWords(ctx, line2, PROMPT_WIDTH_PX - 72)) {
      ctx.fillText(ln, 36, py);
      py += 62;
    }

    const buttons = getPromptButtons(state);
    for (const btn of buttons) {
      const isHovered = hoveredId === btn.id;
      const isActive = !!btn.primary;

      drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 18);
      if (isActive) {
        ctx.fillStyle = CW_VR_PALETTE.brass;
      } else if (isHovered) {
        ctx.fillStyle = CW_VR_PALETTE.btnHover;
      } else {
        ctx.fillStyle = CW_VR_PALETTE.btnIdle;
      }
      ctx.fill();

      ctx.lineWidth = isHovered || isActive ? 4 : 2;
      ctx.strokeStyle = isHovered
        ? CW_VR_PALETTE.cyan
        : (isActive ? CW_VR_PALETTE.activeBorder : CW_VR_PALETTE.panelBorder);
      ctx.stroke();

      ctx.fillStyle = isActive ? CW_VR_PALETTE.obsidian : CW_VR_PALETTE.ink;
      ctx.font = "700 56px 'IBM Plex Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 4);
    }

    promptTex.needsUpdate = true;
    return true;
  }

  return {
    consoleMesh,
    telemetryMesh,
    promptMesh,
    renderConsole,
    renderTelemetry,
    renderPrompt,
    getRedrawStats() {
      return { consoleRedraws, telemetryRedraws, promptRedraws };
    },
    dispose() {
      consoleTex.dispose();
      consoleMat.dispose();
      consoleMesh.geometry.dispose();
      telTex.dispose();
      telMat.dispose();
      telemetryMesh.geometry.dispose();
      promptTex.dispose();
      promptMat.dispose();
      promptMesh.geometry.dispose();
    },
  };
}
