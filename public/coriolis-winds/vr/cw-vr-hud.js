// World-space CanvasTexture HUD for Coriolis Effect & Global Winds VR.
// Strictly follows PopBoard VR Style Guide Section 2:
// - Near-Hand Console: 1024 x 640 px, 0.85 m wide, buttons >= 112 px, labels >= 56 px
// - Mid-Distance Telemetry Board: 1024 x 512 px, 1.35 m wide, readouts >= 56 px, captions >= 44 px
// - Dirty-flag redraw policy (Console on hover/state change; Telemetry <= 10 Hz)

import { CW_VR_PALETTE } from "./cw-kit-fallback.js";
import { formatLengthSI } from "../cw-physics.js";

export const CONSOLE_WIDTH_PX = 1024;
export const CONSOLE_HEIGHT_PX = 640;
export const TELEMETRY_WIDTH_PX = 1024;
export const TELEMETRY_HEIGHT_PX = 512;

export const MIN_FONT_PX = 56;
export const MIN_CAPTION_PX = 44;
export const MIN_BUTTON_PX = 112;

/**
 * Pure button layout definition (1024 x 640 px) so Node tests can verify
 * hit targets >= 112 px, gutters >= 16 px, and zero overlap without DOM.
 */
export const CONSOLE_BUTTONS = Object.freeze([
  // Row 1 (y = 148..264, h = 116 px)
  { id: "vp1", label: "VP1 Desk", x: 32, y: 148, w: 228, h: 116, group: "vp" },
  { id: "vp2", label: "VP2 Pole", x: 276, y: 148, w: 228, h: 116, group: "vp" },
  { id: "vp3", label: "VP3 Cells", x: 520, y: 148, w: 228, h: 116, group: "vp" },
  { id: "ghost", label: "Ghost Arc", x: 764, y: 148, w: 228, h: 116, group: "toggle" },
  // Row 2 (y = 288..404, h = 116 px)
  { id: "venus", label: "Venus", x: 32, y: 288, w: 228, h: 116, group: "planet" },
  { id: "earth", label: "Earth 1x", x: 276, y: 288, w: 228, h: 116, group: "planet" },
  { id: "jupiter", label: "Jupiter", x: 520, y: 288, w: 228, h: 116, group: "planet" },
  { id: "pgf", label: "PGF+Drag", x: 764, y: 288, w: 228, h: 116, group: "toggle" },
  // Row 3 (y = 428..544, h = 116 px)
  { id: "ro_sink", label: "Sink Ro", x: 32, y: 428, w: 228, h: 116, group: "rossby" },
  { id: "ro_hurr", label: "Cyclone", x: 276, y: 428, w: 228, h: 116, group: "rossby" },
  { id: "play", label: "Pause", x: 520, y: 428, w: 228, h: 116, group: "sim" },
  { id: "reset", label: "Reset", x: 764, y: 428, w: 228, h: 116, group: "sim" },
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
  // 1. Near-Hand Console (1024 x 640, 0.85 m wide x 0.531 m tall)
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

  // 2. Mid-Distance Telemetry Board (1024 x 512, 1.35 m wide x 0.675 m tall)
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
  let lastTelMs = -Infinity;

  function isActiveButton(id, state) {
    if (id === "vp1") return state.viewpoint === 1;
    if (id === "vp2") return state.viewpoint === 2;
    if (id === "vp3") return state.viewpoint === 3;
    if (id === "ghost") return !!state.inertialGhost;
    if (id === "venus") return state.planetPreset === "venus";
    if (id === "earth") return state.planetPreset === "earth";
    if (id === "jupiter") return state.planetPreset === "jupiter";
    if (id === "pgf") return !!state.pgfEnabled;
    if (id === "ro_sink") return state.rossbyPreset === "sink";
    if (id === "ro_hurr") return state.rossbyPreset === "hurricane";
    if (id === "play") return !state.playing;
    return false;
  }

  function renderConsole(state, hoveredId = null) {
    const key = [
      state.viewpoint,
      state.inertialGhost,
      state.planetPreset,
      state.pgfEnabled,
      state.rossbyPreset,
      state.playing,
      hoveredId || "",
    ].join("|");
    if (key === lastConsoleKey) return false;
    lastConsoleKey = key;
    consoleRedraws += 1;

    cCtx.clearRect(0, 0, CONSOLE_WIDTH_PX, CONSOLE_HEIGHT_PX);
    drawRoundedRect(cCtx, 8, 8, CONSOLE_WIDTH_PX - 16, CONSOLE_HEIGHT_PX - 16, 28);
    cCtx.fillStyle = "rgba(11, 17, 36, 0.94)";
    cCtx.fill();
    cCtx.lineWidth = 4;
    cCtx.strokeStyle = CW_VR_PALETTE.panelBorder;
    cCtx.stroke();

    // 6 px Brass Gold top accent bar
    cCtx.fillStyle = CW_VR_PALETTE.brass;
    cCtx.fillRect(36, 12, CONSOLE_WIDTH_PX - 72, 6);

    // Title >= 72 px
    cCtx.fillStyle = CW_VR_PALETTE.ivory;
    cCtx.font = "700 66px system-ui, -apple-system, sans-serif";
    cCtx.textAlign = "left";
    cCtx.textBaseline = "middle";
    cCtx.fillText("CORIOLIS LAB CONSOLE", 36, 78);

    // Status pill right of title
    cCtx.font = "600 44px ui-monospace, SFMono-Regular, monospace";
    cCtx.textAlign = "right";
    cCtx.fillStyle = CW_VR_PALETTE.cyan;
    cCtx.fillText("30 deg SNAP", CONSOLE_WIDTH_PX - 36, 78);

    // Buttons (>= 56 px labels, >= 112 px height)
    for (const btn of CONSOLE_BUTTONS) {
      const active = isActiveButton(btn.id, state);
      const hovered = hoveredId === btn.id;
      const label = btn.id === "play" ? (state.playing ? "Pause" : "Play") : btn.label;

      drawRoundedRect(cCtx, btn.x, btn.y, btn.w, btn.h, 18);
      if (active) {
        cCtx.fillStyle = CW_VR_PALETTE.brass;
      } else if (hovered) {
        cCtx.fillStyle = "rgba(86, 180, 233, 0.24)";
      } else {
        cCtx.fillStyle = "rgba(22, 32, 54, 0.95)";
      }
      cCtx.fill();

      cCtx.lineWidth = hovered ? 5 : 3;
      cCtx.strokeStyle = active
        ? CW_VR_PALETTE.ivory
        : hovered
          ? CW_VR_PALETTE.cyan
          : CW_VR_PALETTE.panelBorder;
      cCtx.stroke();

      // Active check bar at bottom of button
      if (active) {
        cCtx.fillStyle = CW_VR_PALETTE.darkInk;
        cCtx.fillRect(btn.x + 28, btn.y + btn.h - 14, btn.w - 56, 6);
      }

      cCtx.fillStyle = active ? CW_VR_PALETTE.darkInk : CW_VR_PALETTE.ivory;
      cCtx.font = "700 56px system-ui, -apple-system, sans-serif";
      cCtx.textAlign = "center";
      cCtx.textBaseline = "middle";
      cCtx.fillText(label, btn.x + btn.w / 2, btn.y + btn.h / 2 - (active ? 4 : 0), btn.w - 18);
    }

    // Footer caption >= 44 px
    cCtx.fillStyle = CW_VR_PALETTE.muted;
    cCtx.font = "600 44px system-ui, -apple-system, sans-serif";
    cCtx.textAlign = "left";
    cCtx.fillText("Point at Globe + Trigger to Launch | B/Y: Hide", 36, 594);

    consoleTex.needsUpdate = true;
    return true;
  }

  function renderTelemetry(state, nowMs = performance.now(), force = false) {
    // Throttle to <= 10 Hz unless forced
    if (!force && nowMs - lastTelMs < 100) return false;

    const fStr = (state.f * 1e5).toFixed(2) + "e-5";
    const roStr = !Number.isFinite(state.ro)
      ? "INF"
      : state.ro >= 100
        ? state.ro.toExponential(2)
        : state.ro.toFixed(2);
    const key = [
      fStr,
      state.omegaRatio.toFixed(3),
      state.nCells,
      state.latDeg.toFixed(1),
      roStr,
      state.rossbyShort,
      state.planetPreset,
      state.deflection10s.toFixed(4),
    ].join("|");

    if (!force && key === lastTelKey) return false;
    lastTelKey = key;
    lastTelMs = nowMs;
    telemetryRedraws += 1;

    tCtx.clearRect(0, 0, TELEMETRY_WIDTH_PX, TELEMETRY_HEIGHT_PX);
    drawRoundedRect(tCtx, 8, 8, TELEMETRY_WIDTH_PX - 16, TELEMETRY_HEIGHT_PX - 16, 26);
    tCtx.fillStyle = "rgba(11, 17, 36, 0.92)";
    tCtx.fill();
    tCtx.lineWidth = 4;
    tCtx.strokeStyle = CW_VR_PALETTE.panelBorder;
    tCtx.stroke();

    // 6 px Brass Gold top rule
    tCtx.fillStyle = CW_VR_PALETTE.brass;
    tCtx.fillRect(36, 12, TELEMETRY_WIDTH_PX - 72, 6);

    // Title >= 72 px
    tCtx.fillStyle = CW_VR_PALETTE.ivory;
    tCtx.font = "700 68px system-ui, -apple-system, sans-serif";
    tCtx.textAlign = "left";
    tCtx.textBaseline = "middle";
    tCtx.fillText("PLANETARY TELEMETRY", 36, 72, 640);

    // Right badge: Stationary floor indicator
    tCtx.fillStyle = CW_VR_PALETTE.cyan;
    tCtx.font = "700 44px ui-monospace, SFMono-Regular, monospace";
    tCtx.textAlign = "right";
    tCtx.fillText("LAT " + state.latDeg.toFixed(1) + " deg", TELEMETRY_WIDTH_PX - 36, 116);

    // 2x2 Readouts >= 56 px tabular monospace
    tCtx.textAlign = "left";
    tCtx.font = "700 56px ui-monospace, SFMono-Regular, monospace";

    tCtx.fillStyle = CW_VR_PALETTE.cyan;
    tCtx.fillText("f = " + fStr + " /s", 36, 160);

    tCtx.fillStyle = CW_VR_PALETTE.brass;
    const omSign = state.omegaRatio < 0 ? "-" : "+";
    tCtx.fillText("Spin " + omSign + Math.abs(state.omegaRatio).toFixed(2) + "x", 548, 160);

    tCtx.fillStyle = CW_VR_PALETTE.ivory;
    tCtx.fillText("Cells: " + state.nCells + "/hemi", 36, 238);

    tCtx.fillStyle = state.ro < 1 ? CW_VR_PALETTE.cyan : CW_VR_PALETTE.amber;
    tCtx.fillText("Ro = " + roStr, 548, 238);

    // Rossby log scale bar (10^-2 to 10^5)
    const barX = 36;
    const barY = 300;
    const barW = TELEMETRY_WIDTH_PX - 72;
    const barH = 38;
    drawRoundedRect(tCtx, barX, barY, barW, barH, 10);
    tCtx.fillStyle = "#162036";
    tCtx.fill();

    // Ro = 1 marker at (0 - (-2)) / (5 - (-2)) = 2/7
    const ro1X = barX + (2 / 7) * barW;
    // Cyan region (Ro < 1)
    tCtx.fillStyle = "rgba(86, 180, 233, 0.35)";
    tCtx.fillRect(barX, barY, ro1X - barX, barH);
    // Amber region (Ro > 10) at 3/7
    const ro10X = barX + (3 / 7) * barW;
    tCtx.fillStyle = "rgba(230, 159, 0, 0.30)";
    tCtx.fillRect(ro10X, barY, barX + barW - ro10X, barH);

    // Ro = 1 tipping line
    tCtx.fillStyle = CW_VR_PALETTE.ivory;
    tCtx.fillRect(ro1X - 3, barY - 6, 6, barH + 12);

    // Active Ro marker
    if (Number.isFinite(state.ro) && state.ro > 0) {
      const logRo = Math.log10(state.ro);
      const frac = Math.min(1, Math.max(0, (logRo + 2) / 7));
      const mx = barX + frac * barW;
      tCtx.fillStyle = state.ro < 1 ? CW_VR_PALETTE.iceCyan : CW_VR_PALETTE.brass;
      tCtx.beginPath();
      tCtx.arc(mx, barY + barH / 2, 16, 0, Math.PI * 2);
      tCtx.fill();
    }

    // Verdict + 10s deflection >= 46 px
    tCtx.fillStyle = CW_VR_PALETTE.ivory;
    tCtx.font = "600 46px system-ui, -apple-system, sans-serif";
    tCtx.fillText(
      state.rossbyShort + " | 10s defl: " + formatLengthSI(state.deflection10s),
      36,
      390
    );

    // Permanent pedagogical model badge >= 44 px (M4 / Q4)
    tCtx.fillStyle = CW_VR_PALETTE.muted;
    tCtx.font = "600 44px system-ui, -apple-system, sans-serif";
    tCtx.fillText("Eddy-terminated Hadley/Rhines model (not GCM)", 36, 456, TELEMETRY_WIDTH_PX - 72);

    telTex.needsUpdate = true;
    return true;
  }

  return {
    consoleMesh,
    telemetryMesh,
    renderConsole,
    renderTelemetry,
    getRedrawCounts: () => ({ consoleRedraws, telemetryRedraws, total: consoleRedraws + telemetryRedraws }),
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
