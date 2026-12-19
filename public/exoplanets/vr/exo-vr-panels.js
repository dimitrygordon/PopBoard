// Exoplanet VR console and dual-channel photometry / RV board painters.

import { layoutConsole, layoutBoard, MIN_TEXT } from "./exo-vr-panel-layout.js";
import { BINARY_CAPTION } from "../../exoplanets-physics.js";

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
  ctx.fillText("Exoplanet Console", 24, 48);
  const active = {
    "mode-sandbox": state.mode !== "mystery",
    "mode-mystery": state.mode === "mystery",
    "eq-toggle": !!state.equationsOpen,
    "toggle-k": !!state.trueK,
    play: !!state.playing,
  };
  for (const b of layout.buttons) drawButton(ctx, b, !!active[b.id] || state.presetId === b.id.replace("preset-", ""), hoverId === b.id);
  if (state.equationsOpen) {
    ctx.fillStyle = PAL.muted;
    ctx.font = "44px system-ui, sans-serif";
    ctx.fillText("b = a cos i / R*    transit if b < 1 + k    K sin i from RV", 24, 740);
  }
  return layout;
}

export function paintBoard(ctx, state, derived, samples) {
  const layout = layoutBoard();
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.cyan;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 64px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("Light curve + RV", 28, 50);
  ctx.font = "600 56px ui-monospace, monospace";
  ctx.fillText("depth " + derived.depthPpm.toFixed(1) + " ppm   k " + derived.k.toFixed(4), 28, 118);
  ctx.fillText("K " + derived.K.toFixed(1) + " m/s   b " + derived.b.toFixed(3) + "   T14 " + derived.T14Hours.toFixed(2) + " h", 28, 176);
  ctx.fillText("rho " + derived.densityGcm3.toFixed(2) + " g/cm3   i " + state.incDeg.toFixed(1) + " deg", 28, 234);

  const approaching = derived.rv < 0;
  ctx.fillStyle = approaching ? PAL.cyan : PAL.amber;
  ctx.fillText(approaching ? "<< BLUE (v < 0)" : "RED >> (v > 0)", 28, 292);

  drawLc(ctx, samples, 28, 330, 1220, 180);
  drawRv(ctx, samples, 28, 530, 1220, 160);

  ctx.fillStyle = PAL.muted;
  ctx.font = "44px system-ui, sans-serif";
  ctx.fillText("Orbit radius and stellar wobble (xN) are exaggerated for tabletop visibility; light curve and RV use exact SI physics.", 28, 720);
  if (state.kind === "binary") ctx.fillText(BINARY_CAPTION, 28, 764);
  return layout;
}

function drawLc(ctx, samples, x, y, w, h) {
  ctx.strokeStyle = PAL.slate;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = PAL.muted;
  ctx.font = "44px system-ui, sans-serif";
  ctx.fillText("STRETCHED Y   Flux vs phase", x + 8, y + 32);
  if (!samples || !samples.flux) return;
  ctx.strokeStyle = PAL.text;
  ctx.lineWidth = 3;
  ctx.beginPath();
  const n = samples.flux.length;
  let minF = 1, maxF = 1;
  for (let i = 0; i < n; i++) { minF = Math.min(minF, samples.flux[i]); maxF = Math.max(maxF, samples.flux[i]); }
  const span = Math.max(1e-6, maxF - minF);
  for (let i = 0; i < n; i++) {
    const px = x + 12 + (i / (n - 1)) * (w - 24);
    const py = y + h - 12 - ((samples.flux[i] - minF) / span) * (h - 48);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
}

function drawRv(ctx, samples, x, y, w, h) {
  ctx.strokeStyle = PAL.slate;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = PAL.cyan;
  ctx.font = "44px system-ui, sans-serif";
  ctx.fillText("<< BLUE", x + 8, y + 32);
  ctx.fillStyle = PAL.amber;
  ctx.fillText("RED >>", x + w - 140, y + 32);
  if (!samples || !samples.rv) return;
  ctx.lineWidth = 3;
  ctx.beginPath();
  const n = samples.rv.length;
  let maxA = 1;
  for (let i = 0; i < n; i++) maxA = Math.max(maxA, Math.abs(samples.rv[i]));
  for (let i = 0; i < n; i++) {
    const px = x + 12 + (i / (n - 1)) * (w - 24);
    const py = y + h / 2 - (samples.rv[i] / maxA) * (h * 0.35);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = PAL.text;
  ctx.stroke();
}
