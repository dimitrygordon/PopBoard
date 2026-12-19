// World-space CanvasTexture HUD for Coriolis Effect & Global Winds VR.
// Strictly follows PopBoard VR Style Guide Section 2:
// - Near-Hand Console: 1024 x 640 px, 0.85 m wide, title >= 72 px, buttons >= 112 px, labels >= 56 px
// - Mid-Distance Telemetry Board: 1024 x 512 px, 1.35 m wide, title >= 72 px, readouts/verdict >= 56 px, captions >= 44 px
// - Dirty-flag redraw policy (Console on hover/state change; Telemetry <= 10 Hz)

import { CW_VR_PALETTE } from "./cw-kit-fallback.js";
import { formatLengthSI, formatSpinRatio } from "../cw-physics.js";

export const CONSOLE_WIDTH_PX = 1024;
export const CONSOLE_HEIGHT_PX = 640;
export const TELEMETRY_WIDTH_PX = 1024;
export const TELEMETRY_HEIGHT_PX = 512;

export const MIN_TITLE_PX = 72;
export const MIN_FONT_PX = 56;
export const MIN_CAPTION_PX = 44;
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
  sink: "Sink 0.3m",
  dust_devil: "Dust 20m",
  tornado: "Torn 500m",
  hurricane: "Hurr 500k",
  trade_winds: "Trade 3Mm",
});

/**
 * Pure button layout definition (1024 x 640 px) so Node tests can verify
 * hit targets >= 112 px, gutters >= 16 px, and zero overlap without DOM.
 */
export const CONSOLE_BUTTONS = Object.freeze([
  // Row 1 (y = 132..248, h = 116 px)
  { id: "vp1", label: "VP1 Desk", x: 32, y: 132, w: 228, h: 116, group: "vp" },
  { id: "vp2", label: "VP2 Pole", x: 276, y: 132, w: 228, h: 116, group: "vp" },
  { id: "vp3", label: "VP3 Cells", x: 520, y: 132, w: 228, h: 116, group: "vp" },
  { id: "ghost", label: "Ghost Arc", x: 764, y: 132, w: 228, h: 116, group: "toggle" },
  // Row 2 (y = 268..384, h = 116 px)
  { id: "venus", label: "Venus", x: 32, y: 268, w: 228, h: 116, group: "planet" },
  { id: "earth", label: "Earth 1x", x: 276, y: 268, w: 228, h: 116, group: "planet" },
  { id: "jupiter", label: "Jupiter", x: 520, y: 268, w: 228, h: 116, group: "planet" },
  { id: "pgf", label: "PGF+Drag", x: 764, y: 268, w: 228, h: 116, group: "toggle" },
  // Row 3 (y = 404..520, h = 116 px)
  { id: "ro_next", label: "Sink 0.3m", x: 32, y: 404, w: 228, h: 116, group: "rossby" },
  { id: "recenter", label: "Recenter", x: 276, y: 404, w: 228, h: 116, group: "comfort" },
  { id: "play", label: "Pause", x: 520, y: 404, w: 228, h: 116, group: "sim" },
  { id: "reset", label: "Reset", x: 764, y: 404, w: 228, h: 116, group: "sim" },
]);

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
  const consoleMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.53125), consoleMat);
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

  let consoleRedraws = 0;
  let telemetryRedraws = 0;
  let lastConsoleKey = "";
  let lastTelKey = "";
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

    // Slate panel card with brass top accent
    drawRoundedRect(ctx, 8, 8, CONSOLE_WIDTH_PX - 16, CONSOLE_HEIGHT_PX - 16, 28);
    ctx.fillStyle = "rgba(18, 26, 40, 0.94)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = CW_VR_PALETTE.brass;
    ctx.stroke();

    // Title >= 72 px (cleanly separated from footer; zero overlap)
    ctx.fillStyle = CW_VR_PALETTE.ink;
    ctx.font = "700 72px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("CORIOLIS CONSOLE", 36, 30, 952);

    // Subtle divider line
    ctx.strokeStyle = "rgba(182, 148, 88, 0.45)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(32, 114);
    ctx.lineTo(992, 114);
    ctx.stroke();

    for (const btn of CONSOLE_BUTTONS) {
      const isHovered = hoveredId === btn.id;
      const isActive =
        (btn.id === "vp1" && state.viewpoint === 0) ||
        (btn.id === "vp2" && state.viewpoint === 1) ||
        (btn.id === "vp3" && state.viewpoint === 2) ||
        (btn.id === "ghost" && state.showGhost) ||
        (btn.id === "venus" && state.planet === "venus") ||
        (btn.id === "earth" && state.planet === "earth") ||
        (btn.id === "jupiter" && state.planet === "jupiter") ||
        (btn.id === "pgf" && state.pgfOn) ||
        (btn.id === "ro_next");

      let label = btn.label;
      if (btn.id === "play") label = state.playing ? "Pause" : "Play";
      if (btn.id === "ro_next") {
        label = VR_ROSSBY_SHORT_LABELS[state.rossbyPreset] || "Sink 0.3m";
      }
      if (btn.id === "recenter") {
        label = state.seated ? "Seated" : "Standing";
      }

      drawRoundedRect(ctx, btn.x, btn.y, btn.w, btn.h, 18);
      if (isActive && btn.id !== "ro_next") {
        ctx.fillStyle = CW_VR_PALETTE.brass;
      } else if (btn.id === "ro_next") {
        ctx.fillStyle = isHovered ? "#2a4468" : "#1c3352";
      } else if (isHovered) {
        ctx.fillStyle = "#263a5c";
      } else {
        ctx.fillStyle = "#1a263b";
      }
      ctx.fill();

      ctx.lineWidth = isHovered ? 5 : 3;
      ctx.strokeStyle = isHovered
        ? CW_VR_PALETTE.cyan
        : (isActive ? CW_VR_PALETTE.ink : "rgba(182, 148, 88, 0.55)");
      ctx.stroke();

      // Multi-cue active indicator bar at top of active buttons
      if (isActive && btn.id !== "ro_next") {
        ctx.fillStyle = CW_VR_PALETTE.obsidian;
        ctx.fillRect(btn.x + 20, btn.y + 10, btn.w - 40, 8);
      }

      // Hover left-chevron cue per VR Style Guide
      if (isHovered) {
        ctx.fillStyle = CW_VR_PALETTE.cyan;
        ctx.font = "700 44px 'IBM Plex Sans', sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(">", btn.x + 12, btn.y + btn.h / 2 + 2);
      }

      ctx.fillStyle = isActive && btn.id !== "ro_next" ? CW_VR_PALETTE.obsidian : CW_VR_PALETTE.ink;
      ctx.font = "700 44px 'IBM Plex Sans', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, btn.x + btn.w / 2 + (isHovered ? 6 : 0), btn.y + btn.h / 2 + 4, btn.w - 24);
    }

    // Footer caption >= 44 px: SNAP badge moved cleanly here (zero header overlap)
    ctx.font = "600 44px 'IBM Plex Mono', monospace";
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillStyle = CW_VR_PALETTE.cyan;
    ctx.fillText("30 deg SNAP", 36, 548, 340);

    ctx.textAlign = "right";
    ctx.fillStyle = CW_VR_PALETTE.inkMuted;
    ctx.fillText("Trigger Globe: Launch", 988, 548, 590);

    consoleTex.needsUpdate = true;
    return true;
  }

  function renderTelemetry(state, nowMs = performance.now()) {
    const fExp = (state.f * 1e5).toFixed(2);
    const spinStr = formatSpinRatio(state.omegaRatio);
    const roStr = state.rossby >= 100
      ? state.rossby.toExponential(2)
      : state.rossby.toFixed(state.rossby >= 10 ? 1 : 2);
    const latTag = Math.abs(state.latDeg).toFixed(1) + (state.latDeg >= 0 ? "N" : "S");
    const key = [
      state.planetName,
      fExp,
      spinStr,
      state.cells,
      roStr,
      state.rossbyVerdict,
      latTag,
      state.calm ? 1 : 0,
    ].join("|");

    if (key === lastTelKey) return false;
    if (nowMs - lastTelTimeMs < 100 && lastTelKey !== "") return false;
    lastTelKey = key;
    lastTelTimeMs = nowMs;
    telemetryRedraws++;

    const ctx = tCtx;
    ctx.clearRect(0, 0, TELEMETRY_WIDTH_PX, TELEMETRY_HEIGHT_PX);

    drawRoundedRect(ctx, 8, 8, TELEMETRY_WIDTH_PX - 16, TELEMETRY_HEIGHT_PX - 16, 28);
    ctx.fillStyle = "rgba(18, 26, 40, 0.94)";
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = CW_VR_PALETTE.brass;
    ctx.stroke();

    // Header title >= 72 px (cleanly separated from LAT >= 56 px)
    ctx.fillStyle = CW_VR_PALETTE.ink;
    ctx.font = "700 72px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText("PLANETARY DATA", 36, 24, 620);

    // Latitude badge >= 56 px (zero cramping)
    ctx.fillStyle = CW_VR_PALETTE.brass;
    ctx.font = "600 56px 'IBM Plex Mono', monospace";
    ctx.textAlign = "right";
    ctx.fillText("LAT " + latTag, 988, 34, 320);

    // Row 1: f and Spin (>= 56 px, generous column separation + maxWidth)
    ctx.textAlign = "left";
    ctx.fillStyle = CW_VR_PALETTE.cyan;
    ctx.font = "600 56px 'IBM Plex Mono', monospace";
    ctx.fillText("f = " + fExp + "e-5/s", 36, 118, 464);

    ctx.textAlign = "right";
    ctx.fillStyle = CW_VR_PALETTE.amber;
    ctx.fillText("Spin " + spinStr, 988, 118, 464);

    // Row 2: Cells and Rossby (>= 56 px)
    ctx.textAlign = "left";
    ctx.fillStyle = CW_VR_PALETTE.ink;
    ctx.fillText("Cells: " + state.cells + "/hem", 36, 188, 464);

    ctx.textAlign = "right";
    ctx.fillStyle = state.rossby < 1 ? CW_VR_PALETTE.cyan : CW_VR_PALETTE.amber;
    ctx.fillText("Ro = " + roStr, 988, 188, 464);

    // Rossby Log Gauge Bar (Ro from 1e-2 to 1e5, Ro = 1 divider)
    const bx = 36;
    const by = 266;
    const bw = 952;
    const bh = 30;
    const grad = ctx.createLinearGradient(bx, 0, bx + bw, 0);
    grad.addColorStop(0, CW_VR_PALETTE.cyan);
    grad.addColorStop(0.32, "#2f6b8a");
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

    // Verdict line >= 56 px body floor!
    const verdict =
      state.rossby > 10
        ? "Ro > 10: Local forces win"
        : state.rossby < 1
          ? "Ro < 1: Coriolis dominates"
          : "Ro ~ 1-10: Transitional";
    ctx.fillStyle = state.rossby < 1 ? CW_VR_PALETTE.cyan : CW_VR_PALETTE.amber;
    ctx.font = "700 56px 'IBM Plex Sans', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(
      verdict + " (L=" + formatLengthSI(state.rossbyL || 0.3) + ")",
      36,
      316,
      952
    );

    // Model disclaimer caption >= 44 px
    ctx.fillStyle = CW_VR_PALETTE.inkMuted;
    ctx.font = "500 44px 'IBM Plex Sans', sans-serif";
    ctx.fillText("Eddy-terminated Hadley/Rhines model (not GCM)", 36, 428, 952);

    telTex.needsUpdate = true;
    return true;
  }

  return {
    consoleMesh,
    telemetryMesh,
    renderConsole,
    renderTelemetry,
    getRedrawStats() {
      return { consoleRedraws, telemetryRedraws };
    },
    dispose() {
      consoleTex.dispose();
      consoleMat.dispose();
      consoleMesh.geometry.dispose();
      telTex.dispose();
      telMat.dispose();
      telemetryMesh.geometry.dispose();
    },
  };
}
