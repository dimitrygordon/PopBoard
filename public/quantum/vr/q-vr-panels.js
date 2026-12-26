// Quantum VR canvas painters for the world-space console and telemetry board.

import { derived } from "./q-vr-model.js";
import { layoutConsole, layoutBoard, MIN_TEXT } from "./q-vr-panel-layout.js";

const PAL = {
  bg: "#0E141B",
  surface: "#18222E",
  text: "#F4EFE6",
  muted: "#C9D3DF",
  sky: "#56B4E9",
  orange: "#E69F00",
  green: "#009E73",
  yellow: "#F0E442",
  vermillion: "#D55E00",
  purple: "#CC79A7",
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

const DANGER_IDS = new Set(["reset", "exit-vr"]);

function fitPanelFont(ctx, labels, maxW) {
  for (let px = 64; px >= 56; px -= 2) {
    ctx.font = "700 " + px + "px system-ui, sans-serif";
    if (labels.every((label) => ctx.measureText(label).width <= maxW)) return px;
  }
  return 56;
}

function drawButton(ctx, b, active, hover, fontPx) {
  roundRect(ctx, b.x, b.y, b.w, b.h, 22);
  ctx.fillStyle = active ? PAL.orange : hover ? "#243447" : "#1C2736";
  ctx.fill();
  ctx.lineWidth = hover || active || DANGER_IDS.has(b.id) ? 4 : 3;
  ctx.strokeStyle = DANGER_IDS.has(b.id) ? "#D55E00" : hover ? "#56B4E9" : active ? "#F0E442" : "#33465E";
  ctx.stroke();
  ctx.fillStyle = active ? "#0B1018" : "#F4EFE6";
  ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2, b.w - 24);
}

function drawTelemetryRow(ctx, label, value, x, y, w) {
  const valueW = w * 0.48;
  const labelW = w - valueW - 24;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, x, y, labelW);
  ctx.textAlign = "right";
  ctx.fillText(String(value), x + w, y, valueW);
  ctx.textAlign = "left";
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = String(text).split(" ");
  let line = "";
  let yy = y;
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxW) {
      ctx.fillText(line, x, yy);
      line = w;
      yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

export function paintConsole(ctx, state, hoverId) {
  const layout = layoutConsole(state);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.sky;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 68px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Quantum Console", 36, 52);
  const active = {
    "bench-slit": state.bench === "slit",
    "bench-well": state.bench === "well",
    "bench-bar": state.bench === "barrier",
    "eq-toggle": !!state.equationsOpen,
    watch: !!state.watched,
    play: !!state.playing,
  };
  const fontPx = fitPanelFont(ctx, layout.buttons.map((b) => b.label), Math.min(...layout.buttons.map((b) => b.w)) - 24);
  for (const b of layout.buttons) drawButton(ctx, b, !!active[b.id], hoverId === b.id, fontPx);
  if (state.equationsOpen) {
    ctx.fillStyle = PAL.muted;
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("T + R = 1", 700, 52);
  }
  return layout;
}

export function paintBoard(ctx, state) {
  const layout = layoutBoard();
  const d = derived(state);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.green;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 68px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Telemetry  " + state.bench, 36, 56, 1208);

  ctx.font = "600 56px ui-monospace, monospace";
  ctx.fillStyle = "#F4EFE6";
  drawTelemetryRow(ctx, "h", "6.62607015e-34 J s", 36, 130, 1208);
  drawTelemetryRow(ctx, "q_e", "1.602176634e-19 C", 36, 194, 1208);
  drawTelemetryRow(ctx, "m_e", "9.1093837139e-31 kg", 36, 258, 1208);
  drawTelemetryRow(ctx, "Well n", String(state.wellN), 36, 322, 1208);
  drawTelemetryRow(ctx, "Well E", d.wellE.toFixed(4) + " eV", 36, 386, 1208);
  drawTelemetryRow(ctx, "T", d.barrier.T.toFixed(6), 36, 450, 1208);
  drawTelemetryRow(ctx, "R", d.barrier.R.toFixed(6), 36, 514, 1208);
  drawTelemetryRow(ctx, "T+R", d.barrier.unitarity.toFixed(6), 36, 578, 1208);
  drawTelemetryRow(ctx, "Path", state.watched ? "Watched" : "Open", 36, 642, 1208);
  drawTelemetryRow(ctx, "Barrier V0", state.V0_eV.toFixed(2) + " eV", 36, 706, 1208);
  drawTelemetryRow(ctx, "Energy E", state.E_eV.toFixed(4) + " eV", 36, 770, 1208);

  ctx.fillStyle = PAL.muted;
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.textBaseline = "top";
  wrapText(ctx, "E equals V0 gives T=0.108670. Ramsauer gives T=1.000000.", 36, 848, 1180, 60);
  return layout;
}
