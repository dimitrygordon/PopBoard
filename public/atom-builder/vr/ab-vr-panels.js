// World-space CanvasTexture console and valley-of-stability board for Atom Builder VR.
import {
  PALETTE, consoleLayout, boardLayout, UNBOUND_TEXT, SCALE_CALLOUT, SHELL_CALLOUT, CAPTION_FONT_PX,
  BUTTON_PAD_X, fitTextLines,
} from "./ab-vr-panel-layout.js";

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function paintChrome(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  roundRect(ctx, 4, 4, w - 8, h - 8, 24);
  ctx.fillStyle = "rgba(17,24,39,0.94)";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PALETTE.slate;
  ctx.stroke();
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(24, 12, w - 48, 6);
}

const DANGER_IDS = new Set(["exit-vr", "clear", "reset"]);

function canvasMeasure(ctx) {
  return (text, px) => {
    ctx.font = "700 " + px + "px system-ui, sans-serif";
    return ctx.measureText(text).width;
  };
}

function fitPanelFont(ctx, buttons) {
  const measure = canvasMeasure(ctx);
  const px = 56;
  const ok = buttons.every((b) => {
    const fit = fitTextLines(b.label, b.w - BUTTON_PAD_X * 2, px, measure, { allowWrap: b.h >= px * 2.2, maxLines: 2 });
    return !fit.clipped;
  });
  return ok ? px : 56;
}

function paintButton(ctx, b, active, hover, fontPx) {
  const exit = b.id === "exit-vr";
  roundRect(ctx, b.x, b.y, b.w, b.h, 22);
  ctx.fillStyle = exit ? "#2A1B18" : active ? PALETTE.gold : hover ? "#243447" : "#1C2736";
  ctx.fill();
  ctx.lineWidth = exit ? 3 : hover || active || DANGER_IDS.has(b.id) ? 4 : 3;
  ctx.strokeStyle = exit || DANGER_IDS.has(b.id) ? "#D55E00" : hover ? "#56B4E9" : active ? "#F0E442" : "#33465E";
  ctx.stroke();
  ctx.fillStyle = exit ? "#F4EFE6" : active ? "#0B1018" : "#F4EFE6";
  const measure = canvasMeasure(ctx);
  const fit = fitTextLines(b.label, b.w - BUTTON_PAD_X * 2, fontPx, measure, { allowWrap: b.h >= fontPx * 2.2, maxLines: 2 });
  ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lineH = fit.fontPx * 1.12;
  fit.lines.forEach((line, i) => {
    const y = b.y + b.h / 2 + (i - (fit.lines.length - 1) / 2) * lineH;
    ctx.fillText(line, b.x + b.w / 2, y);
  });
}

function drawTelemetryRow(ctx, label, value, x, y, w) {
  const valueText = String(value);
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(label, x, y);
  ctx.fillText(valueText, x + ctx.measureText(label).width + 24, y);
  return ctx.measureText(label).width + 24 + ctx.measureText(valueText).width <= w;
}

function wrapLines(ctx, text, maxW) {
  const words = String(text).split(" ");
  const lines = [];
  let line = "";
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (line && ctx.measureText(test).width > maxW) {
      lines.push(line);
      line = w;
    } else line = test;
  }
  if (line) lines.push(line);
  return lines;
}

function fillWrapped(ctx, text, x, y, maxW, lineH) {
  const lines = wrapLines(ctx, text, maxW);
  lines.forEach((ln, i) => ctx.fillText(ln, x, y + i * lineH));
  return lines.length;
}

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function drawConsole(canvas, state, hoverId) {
  const layout = consoleLayout();
  const ctx = canvas.getContext("2d");
  paintChrome(ctx, layout.width, layout.height);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 56px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Atom Builder", 28, 60);
  const fontPx = fitPanelFont(ctx, layout.buttons);
  for (const b of layout.buttons) paintButton(ctx, b, b.id === "equations" && state.eqOpen, hoverId === b.id, fontPx);
  return layout;
}

export function drawBoard(canvas, state) {
  const layout = boardLayout();
  const ctx = canvas.getContext("2d");
  paintChrome(ctx, layout.width, layout.height);
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 56px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(state.header || "Hydrogen-1", 28, 58);
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.fillStyle = "#F4EFE6";
  drawTelemetryRow(ctx, "Charge", state.chargeLine || "0 H", 28, 140, 968);
  drawTelemetryRow(ctx, "Mass number", String(state.A || 0), 28, 204, 968);
  drawTelemetryRow(ctx, "Protons", String(state.p || 0), 28, 268, 968);
  drawTelemetryRow(ctx, "Neutrons", String(state.n || 0), 28, 332, 968);
  drawTelemetryRow(ctx, "Electrons", String(state.e || 0), 28, 396, 968);
  ctx.fillStyle = state.stable ? PALETTE.cyan : PALETTE.amber;
  if (!state.unbound) ctx.fillText(state.stabilityLine || "Add a proton to start", 28, 460);

  // Valley mini-plot: Z 1..20, N 0..30
  const ox = 48, oy = 500, cw = 28, ch = 6;
  ctx.strokeStyle = PALETTE.slate;
  ctx.setLineDash([8, 8]);
  ctx.beginPath();
  ctx.moveTo(ox, oy + 20 * ch);
  ctx.lineTo(ox + 20 * cw, oy);
  ctx.stroke();
  ctx.setLineDash([]);
  for (const cell of state.stableCells || []) {
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillRect(ox + (cell.n) * cw, oy + (20 - cell.z) * ch, cw - 3, ch - 1);
  }
  if (state.p >= 1) {
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 4;
    ctx.strokeRect(ox + state.n * cw - 2, oy + (20 - state.p) * ch - 2, cw + 2, ch + 3);
  }

  ctx.fillStyle = PALETTE.muted;
  ctx.font = "600 " + CAPTION_FONT_PX + "px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  let captionY = 628;
  if (state.unbound) {
    ctx.fillStyle = PALETTE.amber;
    ctx.font = "600 56px system-ui, sans-serif";
    const unboundLines = fillWrapped(ctx, UNBOUND_TEXT, 28, captionY, 968, 62);
    captionY += unboundLines * 62 + 16;
    ctx.fillStyle = PALETTE.muted;
    ctx.font = "600 " + CAPTION_FONT_PX + "px system-ui, sans-serif";
  }
  fillWrapped(ctx, SCALE_CALLOUT, 28, captionY, 968, 62);
  fillWrapped(ctx, SHELL_CALLOUT, 28, captionY + 128, 968, 62);
  return layout;
}

export function applyCanvasTexture(THREE, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
