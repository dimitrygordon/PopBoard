// Luminosity VR canvas painters for the world-space console and telemetry board.

import { BOLOMETRIC_CAPTION, derivedStar, PC_LY } from "./lum-vr-model.js";
import { layoutConsole, layoutBoard, MIN_TEXT } from "./lum-vr-panel-layout.js";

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
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = active ? PAL.brass : hover ? "#24344D" : PAL.surface;
  ctx.fill();
  ctx.lineWidth = hover || active ? 5 : 3;
  ctx.strokeStyle = active ? PAL.text : hover ? PAL.ice : PAL.slate;
  ctx.stroke();
  ctx.fillStyle = active ? "#0B1130" : PAL.text;
  ctx.font = "700 " + MIN_TEXT + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
}

export function paintConsole(ctx, state, hoverId) {
  const layout = layoutConsole(state);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 64px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Luminosity Console", 24, 48);
  const active = {
    "page-main": (state.consolePage || "main") === "main",
    "page-stars": state.consolePage === "stars",
    "mode-shell": state.mode === "shell",
    "mode-builder": state.mode === "builder",
    "mode-compare": state.mode === "compare",
    "eq-toggle": !!state.equationsOpen,
  };
  for (const b of layout.buttons) drawButton(ctx, b, !!active[b.id], hoverId === b.id);
  if (state.equationsOpen) {
    ctx.fillStyle = PAL.muted;
    ctx.font = "44px system-ui, sans-serif";
    ctx.fillText("F = L / (4 pi d^2)    M = 4.83 - 2.5 log10(L)    m - M = 5 log10(d) - 5", 24, 740);
  }
  return layout;
}

export function paintBoard(ctx, state) {
  const layout = layoutBoard();
  const A = derivedStar(state.starA);
  const B = derivedStar(state.starB);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.cyan;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 64px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Telemetry  " + state.starA.name, 28, 52);

  ctx.font = "600 56px ui-monospace, monospace";
  const lines = [
    "L " + state.starA.L.toPrecision(4) + " Lsun   R " + state.starA.R.toPrecision(3) + " Rsun",
    "T " + Math.round(state.starA.T) + " K   d " + state.starA.d.toPrecision(4) + " pc",
    "F_rel  " + A.Frel.toPrecision(4),
    A.FsiLabel,
    "m " + A.m.toFixed(2) + "    M " + A.M.toFixed(2) + " [LOCKED]",
    "m-M " + (A.m - A.M).toFixed(2) + "    Flux vs 1d " + (A.Frel / derivedStar({ ...state.starA, d: state.d0 || 1 }).Frel).toPrecision(3),
    "BRIGHTER (-2)  |  FAINTER (+15)   5 mag = 100x",
  ];
  lines.forEach((t, i) => {
    ctx.fillStyle = i === 3 ? PAL.muted : PAL.text;
    ctx.font = i === 3 ? "44px ui-monospace, monospace" : "600 56px ui-monospace, monospace";
    ctx.fillText(t, 28, 120 + i * 58);
  });

  ctx.fillStyle = PAL.muted;
  ctx.font = "44px system-ui, sans-serif";
  wrapText(ctx, BOLOMETRIC_CAPTION, 28, 540, 1220, 48);
  ctx.fillText("Star radius and parsec distances are compressed for tabletop view; equations use exact physical values.", 28, 640);

  if (state.compare) {
    ctx.fillStyle = PAL.orchid;
    ctx.font = "600 56px ui-monospace, monospace";
    ctx.fillText("Star B  " + state.starB.name + "   m " + B.m.toFixed(2) + "   M " + B.M.toFixed(2) + "   L " + state.starB.L, 28, 700);
  }

  drawFluxPlot(ctx, state, 860, 470, 380, 200);
  return layout;
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(" ");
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
}

function drawFluxPlot(ctx, state, x, y, w, h) {
  ctx.strokeStyle = PAL.slate;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = PAL.muted;
  ctx.font = "44px system-ui, sans-serif";
  ctx.fillText("F(d)", x + 8, y + 36);
  const plot = (star, color, dash) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    if (dash) ctx.setLineDash([8, 6]);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const d = 0.2 + (i / 40) * 20;
      const F = star.L / Math.pow(d / 10, 2);
      const px = x + 16 + (i / 40) * (w - 32);
      const py = y + h - 16 - Math.min(1, Math.log10(F + 1e-6) / 6) * (h - 48);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  };
  plot(state.starA, PAL.brass, false);
  if (state.compare) plot(state.starB, PAL.orchid, true);
}
