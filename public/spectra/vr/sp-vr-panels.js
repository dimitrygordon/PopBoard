// Spectra VR console and spectrometer graph painters. Colorblind-safe nm stems and Doppler chevrons.

import {
  ELEMENTS,
  continuumAt,
  planckRel,
  wienPeakNm,
  stefan,
  evFromNm,
  formatVelocityReadout,
  lowZWarning,
  dopplerBadge,
  zoomRange,
  BOHR_FOOTNOTE,
  wavelengthColor,
} from "./sp-vr-model.js";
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
} from "./sp-vr-panel-layout.js";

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

function panelLabelPx() {
  return PANEL_FONT;
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = String(text).split(" ");
  let line = "";
  let yy = y;
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (line && ctx.measureText(test).width > maxW) {
      ctx.fillText(line, x, yy);
      line = w;
      yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

function drawButton(ctx, b, active, hover, labelPx) {
  const exit = b.id === EXIT_VR_ID;
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = exit ? EXIT_VR_FILL : active ? PAL.brass : hover ? "#24344D" : PAL.surface;
  ctx.fill();
  ctx.lineWidth = exit ? 3 : hover || active || b.id === "reset" ? 5 : 3;
  ctx.strokeStyle = exit ? EXIT_VR_BORDER : b.id === "reset" ? "#D55E00" : active ? PAL.text : hover ? PAL.ice : PAL.slate;
  ctx.stroke();
  ctx.save();
  ctx.beginPath();
  ctx.rect(b.x + BTN_PAD, b.y + 8, b.w - BTN_PAD * 2, b.h - 16);
  ctx.clip();
  ctx.fillStyle = exit ? EXIT_VR_TEXT : active ? "#0B1130" : PAL.text;
  ctx.font = "700 " + labelPx + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = wrapLabelLines(b.label, b.w - BTN_PAD * 2, (text) => ctx.measureText(text).width);
  const lineH = labelPx + 8;
  const startY = b.y + b.h / 2 - ((lines.length - 1) * lineH) / 2;
  lines.forEach((line, i) => {
    ctx.fillText(line, b.x + b.w / 2, startY + i * lineH);
  });
  ctx.restore();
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
  ctx.fillText("Spectra Console", 20, 56);
  const labelPx = panelLabelPx();
  for (const b of layout.buttons) {
    const active =
      b.id === "mode-" + state.mode ||
      b.id === "optic-" + state.opticType ||
      b.id === "el-" + state.element1 ||
      (b.id === "eq-toggle" && state.equationsOpen) ||
      (b.id === "page-main" && (state.consolePage || "main") === "main") ||
      (b.id === "page-elem" && state.consolePage === "elem") ||
      (b.id === "page-tune" && state.consolePage === "tune");
    drawButton(ctx, b, active, hoverId === b.id, labelPx);
  }
  if (state.equationsOpen) {
    ctx.fillStyle = PAL.muted;
    ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
    wrapText(ctx, "Bohr model rounded to 13.6 eV", 20, layout.footerY, layout.width - 40, PANEL_FONT + 12);
  }
  return layout;
}

export function paintBoard(ctx, state) {
  const layout = layoutBoard();
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.cyan;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Spectrometer", 20, 72);

  const badge = dopplerBadge(state.z);
  const rows = [
    ["Shift", state.z < 0 ? "Blue" : state.z > 0 ? "Red" : "Rest"],
    ["T", Math.round(state.T) + " K"],
    ["Peak", wienPeakNm(state.T).toFixed(1) + " nm"],
    ["Speed", formatVelocityReadout(state.z).replace(" km/s", "")],
    ["Cursor", state.cursorNm.toFixed(1) + " nm"],
  ];
  const rowW = layout.rowW;
  const valueMax = rowW * layout.valueMaxFrac;
  rows.forEach((row, i) => {
    const y = 160 + i * 76;
    ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
    ctx.fillStyle = PAL.text;
    ctx.textAlign = "left";
    ctx.fillText(row[0], 20, y);
    ctx.fillStyle = i === 0 ? badge.color : PAL.text;
    ctx.textAlign = "right";
    const value = row[1];
    const lines = wrapLabelLines(value, valueMax, (text) => ctx.measureText(text).width);
    lines.forEach((line, li) => {
      ctx.fillText(line, 20 + rowW, y + li * PANEL_FONT);
    });
    ctx.textAlign = "left";
  });

  const plot = layout.plot;
  drawSpectrum(ctx, state, plot.x, plot.y, plot.w, plot.h);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(16, 860, layout.width - 32, layout.height - 876);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 " + PANEL_FONT + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  const warn = lowZWarning(state.z);
  let noteY = wrapText(ctx, warn ? "Low-z: v ~ z c differs from v_rel." : "Schematic strengths only.", 20, 940, layout.width - 40, PANEL_FONT + 12);
  noteY = wrapText(ctx, "Bohr model rounded to 13.6 eV.", 20, noteY + PANEL_FONT + 16, layout.width - 40, PANEL_FONT + 12);
  if (state.checkMsg) wrapText(ctx, state.checkMsg, 20, noteY + PANEL_FONT + 16, layout.width - 40, PANEL_FONT + 12);
  for (const b of layout.buttons) drawButton(ctx, b, false, false, panelLabelPx());
  return layout;
}

function drawSpectrum(ctx, state, x, y, w, h) {
  const [xMin, xMax] = zoomRange(state.zoom);
  ctx.strokeStyle = PAL.slate;
  ctx.strokeRect(x, y, w, h);
  const X = (nm) => x + 16 + ((nm - xMin) / (xMax - xMin)) * (w - 32);
  for (let px = 0; px < w - 32; px += 3) {
    const nm = xMin + (px / (w - 32)) * (xMax - xMin);
    const c = wavelengthColor(nm);
    ctx.fillStyle = "rgb(" + Math.round(c.r * 255) + "," + Math.round(c.g * 255) + "," + Math.round(c.b * 255) + ")";
    ctx.fillRect(x + 16 + px, y + h - 18, 3, 10);
  }
  const els = [];
  if (state.mode === "absorption" || state.mode === "workbench" || state.mode === "mystery" || state.chamberIn) {
    els.push(state.element1);
    if (state.mode === "workbench" && state.element2) els.push(state.element2);
  }
  let maxV = 0;
  for (let i = 0; i <= 120; i++) {
    const nm = xMin + ((xMax - xMin) * i) / 120;
    maxV = Math.max(maxV, planckRel(nm, state.T));
  }
  ctx.strokeStyle = PAL.text;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (let i = 0; i <= 120; i++) {
    const nm = xMin + ((xMax - xMin) * i) / 120;
    const v = state.mode === "emission" ? 0 : els.length ? continuumAt(nm, state.T, els, state.colDensity, state.gasTemp, state.z) : planckRel(nm, state.T);
    const py = y + h - 28 - (v / Math.max(maxV, 1e-12)) * (h - 70);
    if (i === 0) ctx.moveTo(X(nm), py);
    else ctx.lineTo(X(nm), py);
  }
  ctx.stroke();

  const el = ELEMENTS[state.element1];
  if (el) {
    el.lines.forEach((L) => {
      const rest = L[0];
      const obs = rest * (1 + state.z);
      if (obs < xMin || obs > xMax) return;
      ctx.strokeStyle = PAL.slate;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(X(rest), y + 20);
      ctx.lineTo(X(rest), y + h - 28);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = PAL.brass;
      ctx.lineWidth = 2 + 4 * L[1];
      ctx.beginPath();
      ctx.moveTo(X(obs), y + h - 28);
      ctx.lineTo(X(obs), y + h - 28 - L[1] * 90);
      ctx.stroke();
      ctx.fillStyle = PAL.text;
      ctx.font = "700 " + PANEL_FONT + "px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
    });
  }
  ctx.textAlign = "left";
}

export function paintSpectroscopeWall(ctx, state) {
  const w = ctx.canvas.width, h = ctx.canvas.height;
  ctx.fillStyle = "#060A14";
  ctx.fillRect(0, 0, w, h);
  for (let px = 0; px < w; px++) {
    const nm = 380 + (px / (w - 1)) * 370;
    const c = wavelengthColor(nm);
    ctx.fillStyle = "rgb(" + Math.round(c.r * 255) + "," + Math.round(c.g * 255) + "," + Math.round(c.b * 255) + ")";
    ctx.fillRect(px, h * 0.28, 1, h * 0.32);
  }
  ctx.fillStyle = "#F3EAD6";
  for (let nm = 400; nm <= 700; nm += 100) {
    const x = ((nm - 380) / 370) * w;
    ctx.fillRect(x, h * 0.62, 3, 24);
  }
  const el = ELEMENTS[state.element1];
  if (!el) return;
  el.lines.forEach((L) => {
    const obs = L[0] * (1 + state.z);
    if (obs < 380 || obs > 750) return;
    const x = ((obs - 380) / 370) * w;
    ctx.fillStyle = "#F3EAD6";
    ctx.fillRect(x, h * 0.12, 4, 50 + 60 * L[1]);
    if (L[2]) ctx.fillStyle = "#F3EAD6";
  });
}
