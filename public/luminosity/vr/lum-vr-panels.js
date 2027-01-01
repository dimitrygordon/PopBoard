// Luminosity VR canvas painters for the world-space console and telemetry board.
// Own layout, no dependency on #295.

import { derivedStar, BOLOMETRIC_CAPTION, CATALOG_MV_CAPTION } from "./lum-vr-model.js";
import {
  layoutConsole,
  layoutBoard,
  wrapLabelLines,
  PANEL_FONT,
  BTN_PAD,
  EXIT_VR_ID,
  EXIT_VR_FILL,
  EXIT_VR_BORDER,
  EXIT_VR_TEXT,
} from "./lum-vr-panel-layout.js";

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

function measureLabel(ctx, text) {
  return ctx.measureText(text).width;
}

function panelLabelPx() {
  return PANEL_FONT;
}

function drawButton(ctx, b, active, hover, labelPx) {
  const exit = b.id === EXIT_VR_ID;
  roundRect(ctx, b.x, b.y, b.w, b.h, 24);
  ctx.fillStyle = exit ? EXIT_VR_FILL : active ? PAL.brass : hover ? "#243447" : PAL.surface;
  ctx.fill();
  ctx.lineWidth = exit ? 3 : hover || active || b.id === "reset" ? 4 : 2;
  ctx.strokeStyle = exit ? EXIT_VR_BORDER : b.id === "reset" ? "#D55E00" : active ? "#F0E442" : hover ? PAL.cyan : PAL.slate;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.rect(b.x + BTN_PAD, b.y + 8, b.w - BTN_PAD * 2, b.h - 16);
  ctx.clip();
  ctx.fillStyle = exit ? EXIT_VR_TEXT : active ? "#0B1018" : PAL.text;
  ctx.font = "700 " + labelPx + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = wrapLabelLines(b.label, b.w - BTN_PAD * 2, (text) => measureLabel(ctx, text));
  const lineH = labelPx + 8;
  const startY = b.y + b.h / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, b.x + b.w / 2, startY + i * lineH);
  });
  ctx.restore();
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = text.split(" ");
  let line = "";
  let yy = y;
  let lines = 0;
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (line && ctx.measureText(test).width > maxW) {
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
  ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Luminosity Console", 20, 58);
  const page = state.consolePage || "main";
  const active = {
    "page-main": page === "main",
    "page-stars": page === "stars",
    "page-adjust": page === "adjust",
    "page-distance": page === "distance",
    "mode-shell": state.mode === "shell",
    "mode-builder": state.mode === "builder",
    "mode-compare": state.mode === "compare",
    "eq-toggle": !!state.equationsOpen,
    "caption-toggle": !!state.captionOpen,
  };
  const labelPx = panelLabelPx();
  for (const b of layout.buttons) drawButton(ctx, b, !!active[b.id], hoverId === b.id, labelPx);
  if (state.equationsOpen) {
    ctx.fillStyle = PAL.muted;
    ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    wrapText(ctx, "F = L/(4 pi d^2)   M from total light = 4.83 - 2.5 log10(L)", 20, layout.footerY, layout.width - 40, PANEL_FONT + 12);
  }
  return layout;
}

export function paintBoard(ctx, state) {
  const layout = layoutBoard();
  const A = derivedStar(state.starA);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.cyan;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  if (state.captionOpen) {
    ctx.fillStyle = PAL.text;
    ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    wrapText(ctx, A.catalog ? CATALOG_MV_CAPTION : BOLOMETRIC_CAPTION, 20, layout.captionY, layout.textMaxW, layout.captionLineH);
    for (const b of layout.buttons) drawButton(ctx, b, false, false, panelLabelPx());
    return layout;
  }
  ctx.fillStyle = PAL.text;
  ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Telemetry  " + state.starA.name, 20, 88);

  const rows = [
    ["L", state.starA.L.toPrecision(4) + " Lsun"],
    ["R", state.starA.R.toPrecision(3) + " Rsun"],
    ["T", Math.round(state.starA.T) + " K"],
    ["d", state.starA.d.toPrecision(3) + " pc"],
    ["F_rel", A.Frel.toPrecision(4)],
    ["Flux", A.FsiLabel.replace(" W/m^2", "")],
    ["m", A.m.toFixed(2)],
    [A.catalog ? "M_V" : "Magnitude from total light", A.M.toFixed(2)],
  ];
  const rowW = layout.rowW;
  const valueMax = rowW * layout.valueMaxFrac;
  let y = 168;
  rows.forEach((row) => {
    ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.fillStyle = PAL.text;
    ctx.textAlign = "left";
    const labelLines = wrapLabelLines(row[0], rowW * 0.52, (text) => measureLabel(ctx, text));
    labelLines.forEach((line, li) => {
      ctx.fillText(line, 20, y + li * PANEL_FONT);
    });
    ctx.fillStyle = PAL.text;
    ctx.textAlign = "right";
    const value = row[1];
    const lines = wrapLabelLines(value, valueMax, (text) => measureLabel(ctx, text));
    lines.forEach((line, li) => {
      ctx.fillText(line, 20 + rowW, y + li * PANEL_FONT);
    });
    ctx.textAlign = "left";
    y += Math.max(88, Math.max(labelLines.length, lines.length) * PANEL_FONT + 16);
  });

  const plot = layout.plot;
  drawFluxPlot(ctx, state, plot.x, plot.y, plot.w, plot.h);

  if (state.compare) {
    ctx.fillStyle = PAL.orchid;
    ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.fillText("Star B " + state.starB.name, 20, 128);
  }
  for (const b of layout.buttons) drawButton(ctx, b, false, false, panelLabelPx());
  return layout;
}

function drawFluxPlot(ctx, state, x, y, w, h) {
  ctx.fillStyle = "#0B1018";
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PAL.slate;
  ctx.lineWidth = 3;
  ctx.strokeRect(x, y, w, h);
  const left = x + 140;
  const right = x + w - 28;
  const top = y + 28;
  const bottom = y + h - 88;
  const samples = [];
  const stars = state.compare ? [state.starA, state.starB] : [state.starA];
  for (const star of stars) {
    for (let i = 0; i <= 40; i++) {
      const d = 0.2 + (i / 40) * 19.8;
      samples.push(Math.log10(star.L / Math.pow(d / 10, 2) + 1e-9));
    }
  }
  const lo = Math.min(...samples);
  const hi = Math.max(...samples);
  const span = Math.max(0.4, hi - lo);
  const plot = (star, color, dashed) => {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 7;
    if (dashed) ctx.setLineDash([10, 8]);
    ctx.beginPath();
    for (let i = 0; i <= 40; i++) {
      const d = 0.2 + (i / 40) * 19.8;
      const F = Math.log10(star.L / Math.pow(d / 10, 2) + 1e-9);
      const px = left + (i / 40) * (right - left);
      const py = bottom - ((F - lo) / span) * (bottom - top);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  };
  plot(state.starA, PAL.brass, false);
  if (state.compare) plot(state.starB, PAL.orchid, true);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("F", x + 16, y + 64);
  ctx.fillText("0.2 pc", left, y + h - 20);
  ctx.textAlign = "right";
  ctx.fillText("20 pc", right, y + h - 20);
  ctx.textAlign = "left";
}
