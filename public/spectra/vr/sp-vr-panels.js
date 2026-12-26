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
import { layoutConsole, layoutBoard, MIN_TEXT } from "./sp-vr-panel-layout.js";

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
  ctx.font = "700 " + MIN_TEXT + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let label = b.label;
  const maxW = b.w - 24;
  if (ctx.measureText(label).width > maxW) {
    while (label.length > 1 && ctx.measureText(label).width > maxW) label = label.slice(0, -1);
  }
  ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2);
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
  ctx.fillText("Spectra Console", 36, 48);
  for (const b of layout.buttons) {
    const active =
      b.id === "mode-" + state.mode ||
      b.id === "optic-" + state.opticType ||
      b.id === "el-" + state.element1 ||
      (b.id === "eq-toggle" && state.equationsOpen);
    drawButton(ctx, b, active, hoverId === b.id);
  }
  if (state.equationsOpen) {
    ctx.fillStyle = PAL.muted;
    ctx.font = "600 56px Inter, system-ui, sans-serif";
    ctx.fillText("Bohr model rounded to 13.6 eV", 36, 740);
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
  ctx.font = "700 68px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillText("Spectrometer", 36, 56);

  const badge = dopplerBadge(state.z);
  ctx.fillStyle = badge.color;
  ctx.font = "600 56px ui-monospace, monospace";
  ctx.fillText(badge.label, 36, 120);
  ctx.fillText(state.z < 0 ? "<< BLUE" : state.z > 0 ? "RED >>" : "REST", 980, 120);
  ctx.fillStyle = PAL.text;
  ctx.fillText("T " + Math.round(state.T) + " K   peak " + wienPeakNm(state.T).toFixed(1) + " nm", 36, 178);
  ctx.fillText("v ~ zc  " + formatVelocityReadout(state.z), 36, 236);
  ctx.fillStyle = PAL.muted;
  ctx.font = "600 56px Inter, system-ui, sans-serif";
  const warn = lowZWarning(state.z);
  ctx.fillText(warn || ("cursor " + state.cursorNm.toFixed(1) + " nm"), 36, 294);

  drawSpectrum(ctx, state, 36, 470, 1208, 150);
  ctx.fillStyle = PAL.muted;
  ctx.font = "600 56px Inter, system-ui, sans-serif";
  ctx.fillText("Schematic strengths only.", 36, 690);
  ctx.fillText("Bohr model rounded to 13.6 eV.", 36, 748);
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
      ctx.font = "600 56px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      if (L[2] && X(obs) > x + 80 && X(obs) < x + w - 80) ctx.fillText(L[2], X(obs), y - 20);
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
  ctx.font = "600 56px ui-monospace, monospace";
  for (let nm = 400; nm <= 700; nm += 100) {
    const x = ((nm - 380) / 370) * w;
    ctx.fillRect(x, h * 0.62, 3, 24);
    ctx.fillText(String(nm), x - 40, h * 0.74);
  }
  const el = ELEMENTS[state.element1];
  if (!el) return;
  el.lines.forEach((L) => {
    const obs = L[0] * (1 + state.z);
    if (obs < 380 || obs > 750) return;
    const x = ((obs - 380) / 370) * w;
    ctx.fillStyle = "#F3EAD6";
    ctx.fillRect(x, h * 0.12, 4, 50 + 60 * L[1]);
    ctx.font = "600 56px ui-monospace, monospace";
    ctx.fillText(obs.toFixed(0), x - 48, h * 0.10);
    if (L[2]) ctx.fillText(L[2], x - 56, h * 0.90);
  });
  const badge = dopplerBadge(state.z);
  ctx.fillStyle = badge.color;
  ctx.font = "600 56px Inter, system-ui, sans-serif";
  ctx.fillText(badge.label, 24, h * 0.96);
}
