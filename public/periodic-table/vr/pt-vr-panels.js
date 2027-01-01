// World-space CanvasTexture console and telemetry board for Periodic Table Studio VR.
import { PALETTE, consoleLayout, boardLayout, DISCLAIMER_QM, DISCLAIMER_ZEFF, DISCLAIMER_BOHR, BUTTON_PAD_X, fitTextLines } from "./pt-vr-panel-layout.js";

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

const DANGER_IDS = new Set(["exit-vr", "reset"]);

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

function formatConfig(config) {
  return String(config || "")
    .replace(/\](?=\d)/g, "] ")
    .replace(/([spdfg]\d+)(?=\d)/g, "$1 ")
    .replace(/\s+/g, " ")
    .trim();
}

function drawTelemetryRow(ctx, label, value, x, y, w) {
  const valueText = String(value);
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(label, x, y);
  const labelW = ctx.measureText(label).width;
  const fit = labelW + 24 + ctx.measureText(valueText).width <= w;
  if (fit) {
    ctx.fillText(valueText, x + labelW + 24, y);
    return y + 64;
  }
  ctx.textBaseline = "top";
  const lines = wrapLines(ctx, valueText, w);
  let yy = y + 36;
  for (const ln of lines) {
    ctx.fillText(ln, x, yy);
    yy += 64;
  }
  ctx.textBaseline = "middle";
  return yy;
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
  ctx.fillText("Periodic Table Studio", 28, 60);
  const active = {
    "mode-category": state.mode === "category",
    "mode-trends": state.mode === "trends",
    "mode-phase": state.mode === "phase",
    "mode-decay": state.mode === "decay",
    "insp-qm": state.inspector === "qm",
    "insp-bohr": state.inspector === "bohr",
    equations: !!state.eqOpen,
  };
  const fontPx = fitPanelFont(ctx, layout.buttons);
  for (const b of layout.buttons) paintButton(ctx, b, !!active[b.id], hoverId === b.id, fontPx);
  if (state.eqOpen) {
    ctx.fillStyle = PALETTE.muted;
    ctx.font = "600 56px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Equations on", 700, 60);
  }
  return layout;
}

export function drawBoard(canvas, state) {
  const layout = boardLayout();
  const ctx = canvas.getContext("2d");
  paintChrome(ctx, layout.width, layout.height);
  const e = state.element;
  ctx.fillStyle = PALETTE.text;
  ctx.font = "700 56px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(e ? (e.z + "  " + e.sym + "  " + e.name) : "Select an element", 36, 58);
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.fillStyle = "#F4EFE6";
  let rowY = 140;
  if (e) {
    rowY = drawTelemetryRow(ctx, "Mass", e.mass + " u", 36, rowY, 952);
    rowY = drawTelemetryRow(ctx, "Config", formatConfig(e.config), 36, rowY, 952);
    rowY = drawTelemetryRow(ctx, "Shells", (e.shells || []).join(", "), 36, rowY, 952);
    rowY = drawTelemetryRow(ctx, "Phase", state.phaseLabel + " at " + state.T + " K", 36, rowY, 952);
    rowY = drawTelemetryRow(ctx, "Trend", state.trendLabel, 36, rowY, 952);
    rowY = drawTelemetryRow(ctx, "Orbital", state.orbitalLabel, 36, rowY, 952);
  } else {
    ctx.fillText("Point at a tile on the curved wall.", 36, 140);
    rowY = 204;
  }
  ctx.fillStyle = PALETTE.muted;
  ctx.font = "600 56px system-ui, sans-serif";
  ctx.textBaseline = "top";
  let paraY = Math.max(540, rowY + 24);
  const paragraphs = [
    state.inspector === "qm" ? DISCLAIMER_QM : DISCLAIMER_BOHR,
    "Z_eff = Z - S: radius shrinks across a period.",
    "Phases at 1 atm. Missing EA is never shown as 0.",
  ];
  for (const para of paragraphs) {
    const lines = fillWrapped(ctx, para, 36, paraY, 952, 70);
    paraY += lines * 70;
  }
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
