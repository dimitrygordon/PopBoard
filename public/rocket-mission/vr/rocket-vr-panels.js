// Owned Rocket Mission VR panels: labels and values share one font, never under 56 px.

import { instrumentFillText, resetTextMeter, registerCell } from "./rocket-vr-text-meter.js";

const PAL = {
  bg: "#0E141B",
  surface: "#18222E",
  text: "#F4EFE6",
  muted: "#C9D3DF",
  border: "#56B4E9",
  active: "#E6A82E",
  activeText: "#0B1130",
};

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const VALUE_CAP = 0.46;
export const TELEMETRY_FONT = 88;
export const CONSOLE_FONT = 76;
export const TELEMETRY_W = 1400;
export const TELEMETRY_H = 720;
export const CONSOLE_W = 1200;
export const CONSOLE_H = 768;
export const CONSOLE_WORLD_W = 0.94;
export const TELEMETRY_WORLD_W = 0.94;
export const STD_PANEL_PX = 1024;
export const STD_PANEL_M = 0.80;

export function buttonStdPx(canvasBtnH, worldWidthM = CONSOLE_WORLD_W, canvasWidthPx = CONSOLE_W) {
  return canvasBtnH * (worldWidthM / canvasWidthPx) * (STD_PANEL_PX / STD_PANEL_M);
}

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

export function wrapValueLines(ctx, text, maxW) {
  const raw = String(text);
  if (ctx.measureText(raw).width <= maxW) return [raw];
  const words = raw.split(/\s+/);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? cur + " " + word : word;
    if (ctx.measureText(next).width <= maxW) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 2);
}

function makeMesh(THREE, canvas, worldWidth) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, worldWidth * (canvas.height / canvas.width)),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );
  return { tex, mesh };
}

function isFooterRow(row) {
  const id = String(row.id || "");
  const label = String(row.label || "");
  return id === "scale" || id === "ring" || /^note$/i.test(label) || /scale note/i.test(label);
}

export function createRocketTelemetryPanel(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = TELEMETRY_W;
  canvas.height = TELEMETRY_H;
  const ctx = canvas.getContext("2d");
  instrumentFillText(ctx);
  const { tex, mesh } = makeMesh(THREE, canvas, TELEMETRY_WORLD_W);
  let title = "Mission Telemetry";
  let readouts = [];

  function setTitle(next) { title = String(next || ""); }
  function setReadouts(next) { readouts = (next || []).map((r) => ({ ...r })); }

  function render() {
    resetTextMeter(ctx);
    const width = canvas.width;
    const height = canvas.height;
    const fontPx = TELEMETRY_FONT;
    const pad = 32;
    const gap = 16;
    const labelW = Math.floor((width - pad * 2 - gap) * (1 - VALUE_CAP));
    const valueW = Math.floor((width - pad * 2 - gap) * VALUE_CAP);
    const footerRows = readouts.filter(isFooterRow);
    const rows = readouts.filter((row) => !isFooterRow(row));
    ctx.fillStyle = PAL.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = PAL.border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.fillStyle = PAL.text;
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    registerCell(ctx, { id: "title", x: pad, y: 12, w: width - pad * 2, h: 96, role: "title" });
    ctx.fillText(title, pad, 60);

    let y = 112;
    ctx.font = "600 " + fontPx + "px system-ui, sans-serif";
    for (const row of rows) {
      const labelLines = wrapValueLines(ctx, row.label, labelW);
      const valueLines = wrapValueLines(ctx, row.value, valueW);
      const lineCount = Math.max(labelLines.length, valueLines.length, 1);
      const rowH = Math.max(112, 20 + lineCount * (fontPx + 8));
      registerCell(ctx, { id: "label-" + row.label, x: pad, y, w: labelW, h: rowH, role: "label" });
      registerCell(ctx, { id: "value-" + row.label, x: width - pad - valueW, y, w: valueW, h: rowH, role: "value" });
      const blockH = lineCount * (fontPx + 8);
      const startY = y + (rowH - blockH) / 2 + (fontPx + 8) / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = PAL.muted;
      for (let i = 0; i < labelLines.length; i++) ctx.fillText(labelLines[i], pad, startY + i * (fontPx + 8));
      ctx.textAlign = "right";
      ctx.fillStyle = PAL.text;
      for (let i = 0; i < valueLines.length; i++) ctx.fillText(valueLines[i], width - pad, startY + i * (fontPx + 8));
      y += rowH + 10;
    }

    const footer = footerRows[0] ? String(footerRows[0].value) : "";
    if (footer) {
      registerCell(ctx, { id: "footer", x: pad, y: height - 108, w: width - pad * 2, h: 92, role: "footer" });
      ctx.textAlign = "left";
      ctx.fillStyle = PAL.muted;
      ctx.fillText(footer, pad, height - 62);
    }
    tex.needsUpdate = true;
    return { fontPx, valueMax: valueW };
  }

  return { canvas, ctx, mesh, setTitle, setReadouts, render };
}

export function createRocketConsolePanel(THREE, buttons) {
  const canvas = document.createElement("canvas");
  canvas.width = CONSOLE_W;
  canvas.height = CONSOLE_H;
  const ctx = canvas.getContext("2d");
  instrumentFillText(ctx);
  const { tex, mesh } = makeMesh(THREE, canvas, CONSOLE_WORLD_W);
  let currentButtons = (buttons || []).map((b) => ({ ...b }));
  let layoutButtons = [];

  function setButtons(next) {
    currentButtons = (next || []).map((b) => ({ ...b }));
  }

  function render() {
    resetTextMeter(ctx);
    const width = canvas.width;
    const height = canvas.height;
    const pad = 28;
    const gap = 16;
    const titleH = 88;
    const cols = 2;
    const innerW = width - pad * 2;
    const colW = Math.floor((innerW - gap) / cols);
    const rows = Math.ceil(currentButtons.length / cols);
    const availH = height - pad - titleH - pad;
    const btnH = MIN_HIT;
    ctx.fillStyle = PAL.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = PAL.border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.fillStyle = PAL.text;
    ctx.font = "700 " + CONSOLE_FONT + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    registerCell(ctx, { id: "title", x: pad, y: 12, w: width - pad * 2, h: 80, role: "title" });
    ctx.fillText("Rocket Mission", pad, 52);

    const fontPx = CONSOLE_FONT;
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    const gridButtons = currentButtons.filter((btn) => btn.id !== "exit_vr");
    const exitButton = currentButtons.find((btn) => btn.id === "exit_vr");
    layoutButtons = gridButtons.map((btn, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return {
        ...btn,
        x: pad + col * (colW + gap),
        y: pad + titleH + row * (btnH + gap),
        w: colW,
        h: btnH,
      };
    });
    if (exitButton) {
      const rows = Math.ceil(gridButtons.length / cols);
      layoutButtons.push({
        ...exitButton,
        x: pad,
        y: pad + titleH + rows * (btnH + gap),
        w: innerW,
        h: btnH,
      });
    }
    for (const btn of layoutButtons) {
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
      const isExit = btn.id === "exit_vr";
      ctx.fillStyle = isExit ? "#2A1B18" : btn.active ? PAL.active : PAL.surface;
      ctx.fill();
      ctx.lineWidth = isExit ? 3 : btn.active ? 5 : 3;
      ctx.strokeStyle = isExit ? "#D55E00" : btn.active ? PAL.text : PAL.border;
      ctx.stroke();
      ctx.fillStyle = isExit ? "#F4EFE6" : btn.active ? PAL.activeText : PAL.text;
      registerCell(ctx, { id: btn.id, x: btn.x + 10, y: btn.y + 8, w: btn.w - 20, h: btn.h - 16, role: "button" });
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2);
    }
    tex.needsUpdate = true;
    return { buttons: layoutButtons, fontPx };
  }

  function hitTestUV(u, v) {
    const x = u * canvas.width;
    const y = (1 - v) * canvas.height;
    for (const btn of layoutButtons) {
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) return btn;
    }
    return null;
  }

  render();
  return { canvas, ctx, mesh, setButtons, render, hitTestUV };
}
