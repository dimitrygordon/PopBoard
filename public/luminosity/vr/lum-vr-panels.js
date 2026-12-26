// Luminosity VR canvas painters for the world-space console and telemetry board.

import { derivedStar } from "./lum-vr-model.js";
import { layoutConsole, layoutBoard, MIN_TEXT } from "./lum-vr-panel-layout.js";

const PAL = {
  bg: "#131B26",
  surface: "#1C2736",
  text: "#F4EFE6",
  muted: "#B9C4D4",
  brass: "#E6A82E",
  cyan: "#56B4E9",
  ice: "#56B4E9",
  amber: "#E6A82E",
  slate: "#33465E",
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

function fitLabel(ctx, label, maxW) {
  if (ctx.measureText(label).width <= maxW) return label;
  const words = String(label).split(" ");
  if (words.length > 1 && ctx.measureText(words[0]).width <= maxW) {
    const mid = Math.ceil(words.length / 2);
    return [words.slice(0, mid).join(" "), words.slice(mid).join(" ")];
  }
  let s = String(label);
  while (s.length > 1 && ctx.measureText(s).width > maxW) s = s.slice(0, -1);
  return s;
}

function panelLabelPx(ctx, buttons) {
  let px = 64;
  ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
  const maxW = Math.min(...buttons.map((b) => b.w)) - 28;
  while (px > MIN_TEXT && buttons.some((b) => ctx.measureText(b.label).width > maxW)) {
    px -= 1;
    ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
  }
  return Math.max(MIN_TEXT, px);
}

function drawButton(ctx, b, active, hover, labelPx) {
  roundRect(ctx, b.x, b.y, b.w, b.h, 24);
  ctx.fillStyle = active ? PAL.brass : hover ? "#243447" : PAL.surface;
  ctx.fill();
  ctx.lineWidth = hover || active || b.id === "reset" ? 4 : 2;
  ctx.strokeStyle = b.id === "reset" ? "#D55E00" : active ? "#F0E442" : hover ? PAL.cyan : PAL.slate;
  ctx.stroke();
  ctx.fillStyle = active ? "#0B1018" : PAL.text;
  ctx.font = "700 " + labelPx + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(" ");
  let line = "";
  let yy = y;
  let lines = 0;
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxW) {
      ctx.fillText(line, x, yy);
      line = w;
      yy += lh;
      lines += 1;
    } else line = test;
  }
  if (line) {
    ctx.fillText(line, x, yy);
    lines += 1;
  }
  return { y: yy, lines };
}

export function paintConsole(ctx, state, hoverId) {
  const layout = layoutConsole(state);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.brass;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 68px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Luminosity Console", 36, 48);
  const active = {
    "page-main": (state.consolePage || "main") === "main",
    "page-stars": state.consolePage === "stars",
    "mode-shell": state.mode === "shell",
    "mode-builder": state.mode === "builder",
    "mode-compare": state.mode === "compare",
    "eq-toggle": !!state.equationsOpen,
  };
  const labelPx = panelLabelPx(ctx, layout.buttons);
  for (const b of layout.buttons) drawButton(ctx, b, !!active[b.id], hoverId === b.id, labelPx);
  if (state.equationsOpen) {
    ctx.fillStyle = PAL.muted;
    ctx.font = "600 56px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    wrapText(ctx, "F = L/(4 pi d^2)   M_V = 4.83 - 2.5 log10(L)", 36, 860, 952, 56);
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
  ctx.font = "700 68px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Telemetry  " + state.starA.name, 36, 64);

  const rows = [
    ["L", state.starA.L.toPrecision(4) + " Lsun"],
    ["R", state.starA.R.toPrecision(3) + " Rsun"],
    ["T", Math.round(state.starA.T) + " K"],
    ["d", state.starA.d.toPrecision(3) + " pc"],
    ["F_rel", A.Frel.toPrecision(4)],
    ["Flux", A.FsiLabel.replace(" W/m^2", "")],
    ["m", A.m.toFixed(2)],
    ["M_V", A.M.toFixed(2)],
  ];
  const rowW = layout.rowW;
  const valueMax = rowW * layout.valueMaxFrac;
  rows.forEach((row, i) => {
    const y = 128 + i * 64;
    ctx.font = "600 56px Inter, system-ui, sans-serif";
    ctx.fillStyle = PAL.muted;
    ctx.textAlign = "left";
    ctx.fillText(row[0], 36, y);
    ctx.fillStyle = PAL.text;
    ctx.textAlign = "right";
    let value = row[1];
    while (value.length > 1 && ctx.measureText(value).width > valueMax) value = value.slice(0, -1);
    ctx.fillText(value, 36 + rowW, y);
    ctx.textAlign = "left";
  });

  const plot = layout.plot;
  drawFluxPlot(ctx, state, plot.x, plot.y, plot.w, plot.h);

  ctx.fillStyle = PAL.muted;
  ctx.font = "600 56px Inter, system-ui, sans-serif";
  ctx.fillText("M_V Sun 4.83. M_bol,Sun 4.74.", 36, 1008);
  ctx.fillText("Tabletop sizes compressed.", 36, 1072);

  if (state.compare) {
    ctx.fillStyle = PAL.orchid;
    ctx.font = "600 56px Inter, system-ui, sans-serif";
    ctx.fillText("Star B " + state.starB.name, 700, 64);
  }
  return layout;
}

function drawFluxPlot(ctx, state, x, y, w, h) {
  ctx.fillStyle = "#0B1018";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PAL.slate;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = PAL.muted;
  ctx.font = "600 56px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("F(d)", x + 16, y + 60);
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
      const py = y + h - 20 - Math.min(1, Math.log10(F + 1e-6) / 6) * (h - 88);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  };
  plot(state.starA, PAL.brass, false);
  if (state.compare) plot(state.starB, PAL.orchid, true);
}
