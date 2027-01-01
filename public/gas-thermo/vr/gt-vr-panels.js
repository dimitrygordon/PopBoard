// World-space CanvasTexture console and telemetry board for Gas Lab VR.
import {
  PALETTE, consoleLayout, boardLayout, DISCLAIMER_IDEAL, QUASI_STATIC_CAPTION,
  CONSOLE_TITLE, BOARD_TITLE, MIN_FONT_PX, TITLE_FONT_PX,
  wrapLabelWords, measureLabelWidth, panelLabelPx, buttonTextWidth, telemetryRowFit
} from "./gt-vr-panel-layout.js";
import { createFillTextProbe } from "./gt-vr-text.js";

const consoleProbe = createFillTextProbe();
const boardProbe = createFillTextProbe();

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
  ctx.fillStyle = "rgba(19,27,38,0.94)";
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PALETTE.slate;
  ctx.stroke();
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(24, 12, w - 48, 6);
}

function wrapWithCanvas(ctx, text, maxW, px) {
  const prev = ctx.font;
  ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const wordW = Math.max(ctx.measureText(word).width, measureLabelWidth(word, px));
    if (wordW > maxW) {
      ctx.font = prev;
      return wrapLabelWords(text, maxW, px);
    }
    const next = cur ? cur + " " + word : word;
    const nextW = Math.max(ctx.measureText(next).width, measureLabelWidth(next, px));
    if (!cur || nextW <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  ctx.font = prev;
  return { ok: lines.join(" ") === words.join(" "), lines };
}

function paintButton(ctx, b, active, hover, labelPx) {
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = b.exit ? "#2A1B18" : active ? PALETTE.gold : hover ? "#24344D" : PALETTE.raised;
  ctx.fill();
  ctx.lineWidth = b.exit ? 3 : hover || active || b.danger ? 5 : 3;
  ctx.strokeStyle = b.exit ? "#D55E00" : b.danger ? PALETTE.danger : hover ? PALETTE.cyan : active ? PALETTE.text : PALETTE.slate;
  ctx.stroke();
  ctx.fillStyle = b.exit ? "#F4EFE6" : active ? "#0B1130" : PALETTE.text;
  ctx.font = "700 " + labelPx + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const wrapped = wrapWithCanvas(ctx, b.label, buttonTextWidth(b), labelPx);
  const lineH = labelPx + 6;
  let y = b.y + b.h / 2 - ((wrapped.lines.length - 1) * lineH) / 2;
  for (const line of wrapped.lines) {
    ctx.fillText(line, b.x + b.w / 2, y);
    y += lineH;
  }
}

function paintTitle(ctx, text, x, y, maxW) {
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 " + TITLE_FONT_PX + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const wrapped = wrapWithCanvas(ctx, text, maxW, TITLE_FONT_PX);
  wrapped.lines.forEach((line, i) => ctx.fillText(line, x, y + i * (TITLE_FONT_PX + 6)));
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
  consoleProbe.wrap(ctx);
  consoleProbe.reset();
  paintChrome(ctx, layout.width, layout.height);
  paintTitle(ctx, CONSOLE_TITLE, 28, 84, layout.width - 56);
  const labelPx = panelLabelPx(layout);
  const active = {
    ["gas-" + state.gasId]: true,
    "mode-iso": state.piston === "isothermal",
    "mode-adia": state.piston === "adiabatic",
    "mode-lock": state.piston === "lock",
    "mode-free": state.piston === "free",
    ["bath-" + state.source]: true,
    equations: !!state.eqOpen,
    "high-n": !!state.highN,
  };
  for (const b of layout.buttons) paintButton(ctx, b, !!active[b.id], hoverId === b.id, labelPx);
  return layout;
}

function paintHistogram(ctx, layout, state) {
  const plot = layout.histogram;
  const bins = state.bins || [];
  const maxB = Math.max(1, ...bins);
  ctx.strokeStyle = PALETTE.muted;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(plot.x, plot.y);
  ctx.lineTo(plot.x, plot.y + plot.h);
  ctx.lineTo(plot.x + plot.w, plot.y + plot.h);
  ctx.stroke();
  const barW = Math.max(8, (plot.w - 16) / Math.max(1, bins.length) - 6);
  bins.forEach((c, i) => {
    const h = (c / maxB) * (plot.h - 12);
    ctx.fillStyle = PALETTE.cyan;
    ctx.fillRect(plot.x + 10 + i * (barW + 6), plot.y + plot.h - h, barW, h);
  });
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 " + MIN_FONT_PX + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Count", plot.x, plot.y - 58);
  ctx.textAlign = "right";
  ctx.fillText("Speed m/s", layout.width - 36, plot.y - 58);
}

export function drawBoard(canvas, state) {
  const layout = boardLayout();
  const ctx = canvas.getContext("2d");
  boardProbe.wrap(ctx);
  boardProbe.reset();
  paintChrome(ctx, layout.width, layout.height);
  paintTitle(ctx, BOARD_TITLE, 28, 84, layout.width - 56);
  const px = MIN_FONT_PX;
  const rows = state.rows || [];
  const rowW = layout.width - 56;
  rows.forEach((row, i) => {
    const y = layout.rowsTop + i * layout.rowH;
    const label = typeof row === "string" ? row : row.label;
    const value = typeof row === "string" ? "" : row.value;
    const fit = telemetryRowFit(label, value, rowW, px);
    ctx.font = "700 " + fit.labelPx + "px Inter, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    ctx.fillStyle = PALETTE.muted;
    ctx.textAlign = "left";
    ctx.fillText(fit.labelWrap.lines[0] || label, 28, y);
    ctx.font = "700 " + fit.valuePx + "px Inter, system-ui, sans-serif";
    ctx.fillStyle = PALETTE.text;
    ctx.textAlign = "right";
    ctx.fillText(fit.valueWrap.lines[0] || value, layout.width - 28, y);
  });
  ctx.font = "700 " + MIN_FONT_PX + "px Inter, system-ui, sans-serif";
  ctx.fillStyle = PALETTE.muted;
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const caption = state.diatomic ? "Diatomic f = 5" : state.quasi ? QUASI_STATIC_CAPTION : DISCLAIMER_IDEAL;
  ctx.fillText(caption, 28, layout.captions[0].y + 40);
  paintHistogram(ctx, layout, state);
  const labelPx = panelLabelPx(layout);
  for (const b of layout.buttons) paintButton(ctx, b, (b.id === "plot-mb") === (state.plot !== "pv"), false, labelPx);
  return layout;
}

export function panelTextDraws() {
  return { console: consoleProbe.draws.slice(), board: boardProbe.draws.slice() };
}

export function applyCanvasTexture(THREE, canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
