// Vectors VR canvas painters for the world-space console and telemetry board.

import { derived, formatN, formatDeg } from "./vec-vr-model.js";
import { layoutConsole, layoutBoard, MIN_TEXT } from "./vec-vr-panel-layout.js";

const PAL = {
  bg: "#131B26",
  surface: "#1C2736",
  text: "#F4EFE6",
  muted: "#B9C4D4",
  sky: "#56B4E9",
  orange: "#E6A82E",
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

function drawButton(ctx, b, active, hover) {
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = active ? PAL.orange : hover ? "#243447" : PAL.surface;
  ctx.fill();
  ctx.lineWidth = hover || active ? 5 : 3;
  ctx.strokeStyle = active ? PAL.text : hover ? PAL.yellow : PAL.sky;
  ctx.stroke();
  ctx.fillStyle = active ? "#0E141B" : PAL.text;
  ctx.font = "700 " + MIN_TEXT + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2, b.w - 16);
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
  ctx.font = "700 64px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Vectors Console", 24, 48);
  const active = {
    "preset-345": state.preset === "right345",
    "preset-120": state.preset === "symmetric120",
    "preset-asym": state.preset === "asymmetric",
    "eq-toggle": !!state.equationsOpen,
    lock: !!state.extra,
  };
  for (const b of layout.buttons) drawButton(ctx, b, !!active[b.id], hoverId === b.id);
  ctx.fillStyle = PAL.muted;
  ctx.font = "56px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Point + trigger preset or Lock", 24, 372, layout.width - 48);
  ctx.fillText("Lock tol max(0.2 N, 0.005 max F)", 24, 432, layout.width - 48);
  if (state.equationsOpen) {
    ctx.fillText("|A x B| = |A||B|sin(phi)", 24, 492, layout.width - 48);
  }
  return layout;
}

export function paintBoard(ctx, state) {
  const layout = layoutBoard();
  const d = derived(state);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.purple;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 64px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Telemetry  " + state.preset, 28, 52);

  ctx.font = "600 56px ui-monospace, monospace";
  const lines = [
    "|R| " + formatN(d.sum.mag) + " N @ " + formatDeg(d.sum.deg) + " deg",
    "Equilibrant " + formatN(d.equilibrant.mag) + " N @ " + formatDeg(d.equilibrant.deg) + " deg",
    "A dot B = " + formatN(d.dot),
    "|A x B| = " + formatN(Math.abs(d.cross)) + "   area pedestal",
    "Lock tol " + formatN(d.tolerance, 3) + " N   " + (d.locked ? "LOCKED square" : "OPEN circle"),
    "Right-hand: A x B " + (d.cross >= 0 ? "UP +Y" : "DOWN -Y"),
  ];
  lines.forEach((t, i) => {
    ctx.fillStyle = i === 4 ? PAL.yellow : PAL.text;
    ctx.fillText(t, 28, 130 + i * 70, layout.width - 56);
  });
  return layout;
}
