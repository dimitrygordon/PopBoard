// World-space CanvasTexture HUD panels for PopBoard Sim 3 Quest 3S VR lab.
// Enforces >= 72 px titles, >= 56 px body/buttons/captions, >= 112 px hit targets, 1024-wide density, and dirty-flag redraw caching.

import { createVRPanel, VR_HUD_PALETTE, OKABE_ITO } from "../../shared/vr-kit/index.js";

export const CONSOLE_WIDTH = 1024;
export const CONSOLE_HEIGHT = 1280;
export const TELEMETRY_WIDTH = 1024;
export const TELEMETRY_HEIGHT = 1120;
export const CONSOLE_TITLE_PX = 72;
export const TELEMETRY_TITLE_PX = 72;
export const VR_DISCLAIMER =
  "INCOMPRESSIBLE FLUID & TABLETOP TANK MODEL | PRESSURE ARROWS SCALED FOR VISIBILITY";

export function buildConsoleButtons(vrState) {
  const isSub = vrState.mode === "submersible";
  const hullLabel = vrState.subId === "titan_sub" ? "Hull: Titan" : "Hull: Earth";
  const pred = vrState.prediction || "";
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
    { id: "recenter", label: "Recenter", active: false },
    { id: "toggle_seat", label: vrState.seated ? "Seat / Stand" : "Stand / Seat", active: !vrState.seated },
    { id: "predict_float", label: pred === "float" ? "Pred: Float*" : "Pred: Float", active: pred === "float" },
    { id: "next_step", label: "Step " + Math.min(4, (vrState.guidedStep || 0) + 1) + "/4 ->", active: false },
    isSub
      ? { id: "sub_hull", label: hullLabel, active: vrState.subId === "titan_sub" }
      : { id: "action_primary", label: "Drop Block", active: true, colSpan: 2 },
    ...(isSub ? [{ id: "action_primary", label: "Trim Neutral", active: true }] : []),
  ];
}

export function getGuidedPromptText(vrState) {
  const step = vrState.guidedStep || 0;
  const stepsDone = vrState.stepsDone || 0;
  if (step === 0) return "Step 1/4: Will this pine block float? Predict, then press Drop Block";
  if (step === 1) return "Step 2/4: Compare 5 kg at 10 L vs 2 L. Same mass, same fate?";
  if (step === 2) return "Step 3/4: Submerge Al deeper. Does buoyant force grow?";
  if (step === 3) return "Step 4/4: Switch Earth g to Titan g. Does ice float higher?";
  return "CER: Why does a steel ship float? Steps " + Math.min(4, Math.max(stepsDone, 4)) + "/4 - Show teacher";
}

export function buildTelemetryReadouts(vrState, evalData, subInfo) {
  const isSub = vrState.mode === "submersible";
  return [
    {
      id: "fb",
      label: "Buoyant force (up)",
      value: evalData.Fb.toFixed(2) + " N",
      color: OKABE_ITO.skyBlue,
    },
    {
      id: "fg",
      label: "Weight (down)",
      value: evalData.Fg.toFixed(2) + " N",
      color: "#E6A82E",
    },
    {
      id: "fsub",
      label: isSub ? "Sub density" : "Part underwater",
      value: isSub && subInfo
        ? subInfo.rhoSub.toFixed(0) + " kg/m^3"
        : (evalData.fSub * 100).toFixed(1) + "% (" + vrState.stateLabel + ")",
      color: OKABE_ITO.yellow,
    },
    {
      id: "press",
      label: "Pressure",
      value: (evalData.PTop / 1000).toFixed(1) + " -> " + (evalData.PBot / 1000).toFixed(1) + " kPa",
      color: OKABE_ITO.orange,
    },
    {
      id: "fluid",
      label: "Fluid & Gravity",
      value: vrState.fluidLabel + " | " + vrState.gravityLabel,
      color: "#F4EFE6",
    },
  ];
}

function drawGuidedBanner(panel, vrState) {
  if (!panel || !panel.canvas || typeof panel.canvas.getContext !== "function") return;
  const ctx = panel.canvas.getContext("2d");
  if (!ctx) return;
  const w = panel.canvas.width;
  const h = panel.canvas.height;
  const y0 = h - 388;
  ctx.save();
  ctx.fillStyle = "rgba(28, 39, 54, 0.96)";
  ctx.strokeStyle = "#E6A82E";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(36, y0, w - 72, 224, 20);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#E6A82E";
  ctx.font = "700 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  const step = vrState.guidedStep || 0;
  const head = step >= 4 ? "Exit Ticket CER & Completion" : "Guided Lab (" + (step + 1) + "/4)";
  ctx.fillText(head, 60, y0 + 20, w - 120);

  ctx.fillStyle = "#F4EFE6";
  ctx.font = "600 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  const words = getGuidedPromptText(vrState).split(" ");
  let line = "";
  let ly = y0 + 86;
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (ctx.measureText(test).width > w - 120 && line) {
      ctx.fillText(line, 60, ly, w - 120);
      line = word;
      ly += 56;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, 60, ly, w - 120);
  ctx.restore();
  if (panel.texture) panel.texture.needsUpdate = true;
}

function drawFooter(panel, line1, line2) {
  if (!panel || !panel.canvas || typeof panel.canvas.getContext !== "function") return;
  const ctx = panel.canvas.getContext("2d");
  if (!ctx) return;
  const w = panel.canvas.width;
  const h = panel.canvas.height;
  ctx.save();
  ctx.strokeStyle = "rgba(86, 180, 233, 0.45)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(36, h - 134);
  ctx.lineTo(w - 36, h - 134);
  ctx.stroke();

  ctx.fillStyle = "#B9C4D4";
  ctx.font = "600 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(line1, w / 2, h - 94, w - 72);
  if (line2) ctx.fillText(line2, w / 2, h - 38, w - 72);
  ctx.restore();
  if (panel.texture) panel.texture.needsUpdate = true;
}

export function createBuoyancyVRHud({ THREE, vrState, evalData, subInfo, O_y = 1.05 } = {}) {
  const consolePanel = createVRPanel({
    title: "Buoyancy Lab Console",
    width: CONSOLE_WIDTH,
    height: CONSOLE_HEIGHT,
    worldWidth: 0.76,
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
    worldWidth: 0.88,
    padding: 36,
    gap: 18,
    fontPx: 56,
    titleFontPx: TELEMETRY_TITLE_PX,
    columns: 1,
    readouts: buildTelemetryReadouts(vrState, evalData, subInfo),
    THREE,
  });

  if (consolePanel.mesh) {
    consolePanel.mesh.position.set(1.02, O_y + 0.14, -0.88);
    consolePanel.mesh.rotation.y = -0.46;
    consolePanel.mesh.name = "buoyancy-vr-console";
  }

  if (telemetryPanel.mesh) {
    telemetryPanel.mesh.position.set(-1.02, O_y + 0.14, -0.88);
    telemetryPanel.mesh.rotation.y = 0.46;
    telemetryPanel.mesh.name = "buoyancy-vr-telemetry";
  }

  consolePanel.render();
  drawFooter(
    consolePanel,
    "Trigger: Select | Grip: Move block | R-Stick: 30 deg turn",
    "A/X: Recenter | B/Y: Hide console"
  );
  telemetryPanel.render();
  drawGuidedBanner(telemetryPanel, vrState);
  drawFooter(
    telemetryPanel,
    "Grip block or press Drop Block to measure fluid",
    VR_DISCLAIMER
  );

  let lastTelemetryMs = 0;
  let lastTelemetryKey = JSON.stringify(buildTelemetryReadouts(vrState, evalData, subInfo)) + "|" + (vrState.guidedStep || 0) + "|" + (vrState.stepsDone || 0);
  let telemetryRenderCount = 1;

  function updateConsole(nextState) {
    consolePanel.setButtons(buildConsoleButtons(nextState));
    consolePanel.render();
    drawFooter(
      consolePanel,
      "Trigger: Select | Grip: Move block | R-Stick: 30 deg turn",
      "A/X: Recenter | B/Y: Hide console"
    );
  }

  function updateTelemetry(nextState, nextEval, nextSubInfo, nowMs = 0, force = false) {
    if (!force && nowMs - lastTelemetryMs < 110) return false;
    const rows = buildTelemetryReadouts(nextState, nextEval, nextSubInfo);
    const key = JSON.stringify(rows) + "|" + (nextState.guidedStep || 0) + "|" + (nextState.stepsDone || 0);
    if (!force && key === lastTelemetryKey) return false;
    lastTelemetryMs = nowMs;
    lastTelemetryKey = key;
    telemetryPanel.setReadouts(rows);
    telemetryPanel.render();
    drawGuidedBanner(telemetryPanel, nextState);
    drawFooter(
      telemetryPanel,
      "Grab the block or pull trigger on 'Drop Block' to measure displaced fluid",
      VR_DISCLAIMER
    );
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
