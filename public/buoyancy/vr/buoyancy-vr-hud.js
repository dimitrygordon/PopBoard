// World-space CanvasTexture HUD panels for PopBoard Sim 3 Quest 3S VR lab.
// Enforces >= 72 px titles, >= 56 px body/buttons, >= 112 px hit targets, 1024-wide density, and dirty-flag redraw caching.

import { createVRPanel, VR_HUD_PALETTE, OKABE_ITO } from "../../shared/vr-kit/index.js";

export const CONSOLE_WIDTH = 1024;
export const CONSOLE_HEIGHT = 960;
export const TELEMETRY_WIDTH = 1024;
export const TELEMETRY_HEIGHT = 960;
export const CONSOLE_TITLE_PX = 72;
export const TELEMETRY_TITLE_PX = 72;
export const VR_DISCLAIMER =
  "INCOMPRESSIBLE FLUID & TABLETOP TANK MODEL | PRESSURE ARROWS SCALED FOR VISIBILITY";
const VR_DISCLAIMER_LINES = Object.freeze([
  "INCOMPRESSIBLE FLUID & TABLETOP TANK",
  "MODEL | PRESSURE ARROWS SCALED",
  "FOR VISIBILITY",
]);

export function buildConsoleButtons(vrState) {
  const isSub = vrState.mode === "submersible";
  const hullLabel = vrState.subId === "titan_sub" ? "Hull: Titan" : "Hull: Earth";
  return [
    { id: "mode_blocks", label: "Blocks", active: !isSub },
    { id: "mode_sub", label: "Submersible", active: isSub },
    { id: "fluid_water", label: "Water", active: vrState.fluidId === "water" },
    { id: "fluid_brine", label: "Brine", active: vrState.fluidId === "brine" },
    { id: "fluid_methane", label: "Titan CH4", active: vrState.fluidId === "methane" },
    { id: "toggle_grav", label: vrState.gravityId === "earth" ? "g: Earth" : "g: Titan", active: vrState.gravityId === "titan" },
    isSub
      ? { id: "sub_flood", label: "FLOOD +10%", active: false }
      : { id: "next_mat", label: "Mat: " + vrState.materialShort, active: false },
    isSub
      ? { id: "sub_blow", label: "BLOW -10%", active: false }
      : { id: "toggle_scale", label: vrState.heldOnScale ? "Scale: ON" : "Scale: OFF", active: vrState.heldOnScale },
    { id: "toggle_pressure", label: vrState.showPressure ? "P(h): ON" : "P(h): OFF", active: vrState.showPressure },
    { id: "toggle_view", label: vrState.viewpoint === "front" ? "View: Front" : "View: Sub", active: vrState.viewpoint !== "front" },
    isSub
      ? { id: "sub_hull", label: hullLabel, active: vrState.subId === "titan_sub" }
      : { id: "action_primary", label: "Drop Block", active: false, colSpan: 2 },
    ...(isSub ? [{ id: "action_primary", label: "Trim Neutral", active: false }] : []),
  ];
}

export function buildTelemetryReadouts(vrState, evalData, subInfo) {
  const isSub = vrState.mode === "submersible";
  return [
    {
      id: "fb",
      label: "F_b (= W_disp)",
      value: evalData.Fb.toFixed(2) + " N (" + evalData.VDispL.toFixed(2) + " L)",
      color: OKABE_ITO.skyBlue,
    },
    {
      id: "fg",
      label: "F_g / W_app",
      value: evalData.Fg.toFixed(2) + " / " + evalData.WApp.toFixed(2) + " N",
      color: OKABE_ITO.vermillion,
    },
    {
      id: "fsub",
      label: isSub ? "Sub rho / Ballast" : "Submerged f_sub",
      value: isSub && subInfo
        ? subInfo.rhoSub.toFixed(0) + " kg/m^3 (" + (subInfo.fBallast * 100).toFixed(0) + "%)"
        : (evalData.fSub * 100).toFixed(1) + "% (" + vrState.stateLabel + ")",
      color: OKABE_ITO.yellow,
    },
    {
      id: "press",
      label: "P_top -> P_bot",
      value: (evalData.PTop / 1000).toFixed(1) + " -> " + (evalData.PBot / 1000).toFixed(1) + " kPa",
      color: OKABE_ITO.orange,
    },
    {
      id: "pnet",
      label: "Delta P * A",
      value: evalData.FPressureNet.toFixed(2) + " N",
      color: OKABE_ITO.skyBlue,
    },
    {
      id: "fluid",
      label: "Fluid & Gravity",
      value: vrState.fluidLabel + " | " + vrState.gravityLabel,
      color: VR_HUD_PALETTE.textPrimary,
    },
  ];
}

function drawDisclaimerFooter(panel) {
  if (!panel || !panel.canvas || typeof panel.canvas.getContext !== "function") return;
  const ctx = panel.canvas.getContext("2d");
  if (!ctx) return;
  const w = panel.canvas.width;
  const h = panel.canvas.height;
  ctx.save();
  ctx.strokeStyle = "rgba(148, 163, 184, 0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(36, h - 178);
  ctx.lineTo(w - 36, h - 178);
  ctx.stroke();

  ctx.fillStyle = VR_HUD_PALETTE.textMuted;
  ctx.font = "600 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(VR_DISCLAIMER_LINES[0], w / 2, h - 140);
  ctx.fillText(VR_DISCLAIMER_LINES[1], w / 2, h - 88);
  ctx.fillText(VR_DISCLAIMER_LINES[2], w / 2, h - 38);
  ctx.restore();
  if (panel.texture) panel.texture.needsUpdate = true;
}

export function createBuoyancyVRHud({ THREE, vrState, evalData, subInfo, O_y = 1.05 } = {}) {
  const consolePanel = createVRPanel({
    title: "Buoyancy Lab Console",
    width: CONSOLE_WIDTH,
    height: CONSOLE_HEIGHT,
    worldWidth: 0.72,
    padding: 32,
    gap: 16,
    fontPx: 56,
    titleFontPx: CONSOLE_TITLE_PX,
    buttonHeight: 112,
    columns: 2,
    buttons: buildConsoleButtons(vrState),
    THREE,
  });

  const telemetryPanel = createVRPanel({
    title: "Archimedes Telemetry",
    width: TELEMETRY_WIDTH,
    height: TELEMETRY_HEIGHT,
    worldWidth: 0.86,
    padding: 36,
    gap: 20,
    fontPx: 56,
    titleFontPx: TELEMETRY_TITLE_PX,
    columns: 1,
    readouts: buildTelemetryReadouts(vrState, evalData, subInfo),
    THREE,
  });

  if (consolePanel.mesh) {
    consolePanel.mesh.position.set(0.92, O_y + 0.04, -0.78);
    consolePanel.mesh.rotation.y = -0.42;
    consolePanel.mesh.name = "buoyancy-vr-console";
  }

  if (telemetryPanel.mesh) {
    telemetryPanel.mesh.position.set(-0.96, O_y + 0.06, -0.82);
    telemetryPanel.mesh.rotation.y = 0.42;
    telemetryPanel.mesh.name = "buoyancy-vr-telemetry";
  }

  consolePanel.render();
  telemetryPanel.render();
  drawDisclaimerFooter(telemetryPanel);

  let lastTelemetryMs = 0;
  let lastTelemetryKey = JSON.stringify(buildTelemetryReadouts(vrState, evalData, subInfo));
  let telemetryRenderCount = 1;

  function updateConsole(nextState) {
    consolePanel.setButtons(buildConsoleButtons(nextState));
    consolePanel.render();
  }

  function updateTelemetry(nextState, nextEval, nextSubInfo, nowMs = 0, force = false) {
    if (!force && nowMs - lastTelemetryMs < 110) return false;
    const rows = buildTelemetryReadouts(nextState, nextEval, nextSubInfo);
    const key = JSON.stringify(rows);
    if (!force && key === lastTelemetryKey) return false; // dirty-flag skip when unchanged
    lastTelemetryMs = nowMs;
    lastTelemetryKey = key;
    telemetryPanel.setReadouts(rows);
    telemetryPanel.render();
    drawDisclaimerFooter(telemetryPanel);
    telemetryRenderCount += 1;
    return true;
  }

  function dispose() {
    consolePanel.dispose();
    telemetryPanel.dispose();
  }

  return {
    consolePanel,
    telemetryPanel,
    disclaimer: VR_DISCLAIMER,
    updateConsole,
    updateTelemetry,
    getTelemetryRenderCount: () => telemetryRenderCount,
    dispose,
  };
}
