// World-space CanvasTexture HUD panels for PopBoard Sim 3 Quest 3S VR lab.
// Uses shared vr-kit/panel.js to enforce >= 56 px text and >= 112 px button hit targets.

import { createVRPanel, VR_HUD_PALETTE, OKABE_ITO } from "../../shared/vr-kit/index.js";

export const CONSOLE_WIDTH = 1024;
export const CONSOLE_HEIGHT = 960;
export const TELEMETRY_WIDTH = 2048;
export const TELEMETRY_HEIGHT = 1024;
export const VR_DISCLAIMER = "INCOMPRESSIBLE FLUID & TABLETOP TANK | ARROWS SCALED";

export function buildConsoleButtons(vrState) {
  const isSub = vrState.mode === "submersible";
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
    { id: "action_primary", label: isSub ? "Trim Neutral" : "Drop Block", active: false, colSpan: 2 },
  ];
}

export function buildTelemetryReadouts(vrState, evalData, subInfo) {
  const isSub = vrState.mode === "submersible";
  const rows = [
    {
      id: "fb",
      label: "Buoyant Force F_b (= W_disp)",
      value: evalData.Fb.toFixed(2) + " N  (" + evalData.VDispL.toFixed(2) + " L)",
      color: OKABE_ITO.skyBlue,
    },
    {
      id: "fg",
      label: "Weight F_g  /  Apparent W_app",
      value: evalData.Fg.toFixed(2) + " N  /  " + evalData.WApp.toFixed(2) + " N",
      color: OKABE_ITO.vermillion,
    },
    {
      id: "fsub",
      label: isSub ? "Sub Avg Density / Ballast" : "Submerged Fraction f_sub",
      value: isSub && subInfo
        ? subInfo.rhoSub.toFixed(0) + " kg/m^3 (" + (subInfo.fBallast * 100).toFixed(0) + "%)"
        : (evalData.fSub * 100).toFixed(1) + "%  (" + vrState.stateLabel + ")",
      color: OKABE_ITO.yellow,
    },
    {
      id: "press",
      label: "Pressure P_top  ->  P_bot",
      value: (evalData.PTop / 1000).toFixed(2) + " -> " + (evalData.PBot / 1000).toFixed(2) + " kPa",
      color: OKABE_ITO.orange,
    },
    {
      id: "pnet",
      label: "Net Pressure Force (Delta P * A)",
      value: evalData.FPressureNet.toFixed(2) + " N",
      color: OKABE_ITO.skyBlue,
    },
    {
      id: "fluid",
      label: "Fluid & Gravity",
      value: vrState.fluidLabel + "  |  " + vrState.gravityLabel,
      color: VR_HUD_PALETTE.textPrimary,
    },
    {
      id: "disclaimer",
      label: VR_DISCLAIMER,
      value: "",
      color: VR_HUD_PALETTE.textMuted,
    },
  ];
  return rows;
}

export function createBuoyancyVRHud({ THREE, vrState, evalData, subInfo, O_y = 1.15 } = {}) {
  const consolePanel = createVRPanel({
    title: "Buoyancy Lab Console",
    width: CONSOLE_WIDTH,
    height: CONSOLE_HEIGHT,
    worldWidth: 0.72,
    padding: 36,
    gap: 18,
    fontPx: 56,
    titleFontPx: 64,
    buttonHeight: 112,
    columns: 2,
    buttons: buildConsoleButtons(vrState),
    THREE,
  });

  const telemetryPanel = createVRPanel({
    title: "Archimedes & Hydrostatic Telemetry",
    width: TELEMETRY_WIDTH,
    height: TELEMETRY_HEIGHT,
    worldWidth: 1.04,
    padding: 48,
    gap: 20,
    fontPx: 56,
    titleFontPx: 68,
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
    telemetryPanel.mesh.position.set(-1.04, O_y + 0.10, -0.84);
    telemetryPanel.mesh.rotation.y = 0.42;
    telemetryPanel.mesh.name = "buoyancy-vr-telemetry";
  }

  consolePanel.render();
  telemetryPanel.render();

  let lastTelemetryMs = 0;

  function updateConsole(nextState) {
    consolePanel.setButtons(buildConsoleButtons(nextState));
    consolePanel.render();
  }

  function updateTelemetry(nextState, nextEval, nextSubInfo, nowMs = 0, force = false) {
    if (!force && nowMs - lastTelemetryMs < 110) return; // <= 10 Hz throttle for Quest 3S
    lastTelemetryMs = nowMs;
    telemetryPanel.setReadouts(buildTelemetryReadouts(nextState, nextEval, nextSubInfo));
    telemetryPanel.render();
  }

  function dispose() {
    consolePanel.dispose();
    telemetryPanel.dispose();
  }

  return {
    consolePanel,
    telemetryPanel,
    updateConsole,
    updateTelemetry,
    dispose,
  };
}
