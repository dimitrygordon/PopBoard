// Exoplanet VR console and dual-channel photometry / RV board painters.

import { layoutConsole, layoutBoard, CONSOLE_FONT, BOARD_FONT } from "./exo-vr-panel-layout.js";
import { registerCell } from "./exo-vr-text-meter.js";

const PAL = {
  bg: "#111827",
  surface: "#1D2432",
  text: "#F3EAD6",
  muted: "#B8B2A6",
  brass: "#E6B84C",
  cyan: "#56B4E9",
  ice: "#7CE8E0",
  amber: "#E69F00",
  slate: "#94A3B8",
  orchid: "#CC79A7",
};

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawButton(ctx, b, active, hover) {
  const isExit = b.id === "exit-vr";
  const isReset = b.id === "reset";
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = isExit ? "#2A1B18" : active ? PAL.brass : hover ? "#24344D" : PAL.surface;
  ctx.fill();
  ctx.lineWidth = isExit || isReset ? 3 : hover || active ? 5 : 3;
  ctx.strokeStyle = isExit || isReset ? "#D55E00" : active ? PAL.text : hover ? PAL.ice : PAL.slate;
  ctx.stroke();
  ctx.fillStyle = isExit ? "#F4EFE6" : active ? "#0B1130" : PAL.text;
  ctx.font = "700 " + CONSOLE_FONT + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  registerCell(ctx, { id: b.id, x: b.x + 6, y: b.y + 8, w: b.w - 12, h: b.h - 16, role: "button" });
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
}

function drawPair(ctx, cells, labelKey, valueKey, label, value) {
  const labelCell = cells[labelKey];
  const valueCell = cells[valueKey];
  const y = labelCell.y + labelCell.h / 2;
  registerCell(ctx, labelCell);
  registerCell(ctx, valueCell);
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = PAL.muted;
  ctx.fillText(label, labelCell.x, y);
  ctx.textAlign = "right";
  ctx.fillStyle = PAL.text;
  ctx.fillText(value, valueCell.x + valueCell.w, y);
}

export function paintConsole(ctx, state, hoverId) {
  const layout = layoutConsole(state);
  if (ctx.canvas && ctx.canvas.height !== layout.height) ctx.canvas.height = layout.height;
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 " + CONSOLE_FONT + "px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  registerCell(ctx, layout.titleCell);
  ctx.fillText("Exoplanet Console", 24, layout.titleCell.y + layout.titleCell.h / 2);
  const active = {
    "mode-sandbox": state.mode !== "mystery",
    "mode-mystery": state.mode === "mystery",
    "eq-toggle": !!state.equationsOpen,
    "toggle-k": !!state.trueK,
    play: !!state.playing,
  };
  for (const b of layout.buttons) {
    if (b.id === "exit-vr") {
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
    }
    drawButton(ctx, b, !!active[b.id] || state.presetId === b.id.replace("preset-", ""), hoverId === b.id);
  }
  return layout;
}

export function paintBoard(ctx, state, derived, samples) {
  const layout = layoutBoard();
  const cells = layout.cells;
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.cyan;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 " + BOARD_FONT + "px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  registerCell(ctx, cells.title);
  ctx.fillText("Light curve + RV", 28, cells.title.y + cells.title.h / 2);

  ctx.font = "700 " + BOARD_FONT + "px system-ui, sans-serif";
  drawPair(ctx, cells, "depthLabel", "depthValue", "depth", derived.depthPpm.toFixed(0) + " ppm");
  drawPair(ctx, cells, "kLabel", "kValue", "k", derived.k.toFixed(3));
  drawPair(ctx, cells, "speedLabel", "speedValue", "K", derived.K.toFixed(1) + " m/s");
  drawPair(ctx, cells, "bLabel", "bValue", "b", derived.b.toFixed(3));
  drawPair(ctx, cells, "rhoLabel", "rhoValue", "rho", derived.densityGcm3.toFixed(2));
  drawPair(ctx, cells, "t14Label", "t14Value", "T14", derived.T14Hours.toFixed(2) + " h");
  drawPair(ctx, cells, "iLabel", "iValue", "i", state.incDeg.toFixed(1) + " deg");

  const approaching = derived.rv < 0;
  const legendY = cells.legendBlue.y + cells.legendBlue.h / 2;
  registerCell(ctx, cells.legendBlue);
  ctx.fillStyle = approaching ? PAL.cyan : PAL.muted;
  ctx.textAlign = "left";
  ctx.fillText("<< BLUE", cells.legendBlue.x, legendY);
  registerCell(ctx, cells.legendRed);
  ctx.fillStyle = approaching ? PAL.muted : PAL.amber;
  ctx.textAlign = "right";
  ctx.fillText("RED >>", cells.legendRed.x + cells.legendRed.w, legendY);
  ctx.textAlign = "left";

  ctx.fillStyle = PAL.muted;
  registerCell(ctx, cells.caption);
  ctx.fillText("Stretched Y: flux vs phase", cells.caption.x, cells.caption.y + cells.caption.h / 2);
  drawLc(ctx, samples, cells.lcPlot.x, cells.lcPlot.y, cells.lcPlot.w, cells.lcPlot.h);
  drawRv(ctx, samples, cells.rvPlot.x, cells.rvPlot.y, cells.rvPlot.w, cells.rvPlot.h);
  return layout;
}

function drawLc(ctx, samples, x, y, w, h) {
  ctx.strokeStyle = PAL.slate;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  if (!samples || !samples.flux) return;
  ctx.strokeStyle = PAL.text;
  ctx.lineWidth = 4;
  ctx.beginPath();
  const n = samples.flux.length;
  let minF = 1, maxF = 1;
  for (let i = 0; i < n; i++) { minF = Math.min(minF, samples.flux[i]); maxF = Math.max(maxF, samples.flux[i]); }
  const span = Math.max(1e-6, maxF - minF);
  for (let i = 0; i < n; i++) {
    const px = x + 16 + (i / (n - 1)) * (w - 32);
    const py = y + h - 16 - ((samples.flux[i] - minF) / span) * (h - 32);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function drawRv(ctx, samples, x, y, w, h) {
  ctx.strokeStyle = PAL.slate;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  if (!samples || !samples.rv) return;
  ctx.lineWidth = 4;
  ctx.beginPath();
  const n = samples.rv.length;
  let maxA = 1;
  for (let i = 0; i < n; i++) maxA = Math.max(maxA, Math.abs(samples.rv[i]));
  for (let i = 0; i < n; i++) {
    const px = x + 16 + (i / (n - 1)) * (w - 32);
    const py = y + h / 2 - (samples.rv[i] / maxA) * (h * 0.38);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = PAL.text;
  ctx.stroke();
}
