// Owned Rocket Mission VR panels: labels and values share one font and one baseline.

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
export const VALUE_CAP = 0.42;
export const TELEMETRY_FONT = 80;
export const CONSOLE_FONT = 76;
export const TELEMETRY_W = 1400;
export const TELEMETRY_H = 720;
export const CONSOLE_W = 1200;
export const CONSOLE_H = 800;
export const CONSOLE_WORLD_W = 0.94;
export const TELEMETRY_WORLD_W = 0.94;
export const STD_PANEL_PX = 1024;
export const STD_PANEL_M = 0.80;
export const PANEL_RADIUS = 1.36;
export const PANEL_AZ_DEG = 28;
export const ROW_GAP = 24;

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

function wrapLines(ctx, text, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines = [];
  let cur = "";
  for (const word of words) {
    const next = cur ? cur + " " + word : word;
    if (!cur || ctx.measureText(next).width <= maxW) cur = next;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function createRocketTelemetryPanel(THREE) {
  const canvas = document.createElement("canvas");
  canvas.width = TELEMETRY_W;
  canvas.height = TELEMETRY_H;
  const ctx = canvas.getContext("2d");
  instrumentFillText(ctx);
  const made = makeMesh(THREE, canvas, TELEMETRY_WORLD_W);
  let tex = made.tex;
  const mesh = made.mesh;
  let title = "Mission Telemetry";
  let readouts = [];

  function setTitle(next) { title = String(next || ""); }
  function setReadouts(next) { readouts = (next || []).map((r) => ({ ...r })); }

  function render() {
    const width = TELEMETRY_W;
    const fontPx = TELEMETRY_FONT;
    const pad = 32;
    const footerRows = readouts.filter(isFooterRow);
    const rows = readouts.filter((row) => !isFooterRow(row));
    const lineH = fontPx + 16;
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    const labelColW = Math.ceil(rows.reduce((max, row) => Math.max(max, ctx.measureText(String(row.label)).width), 0));
    const valueX = pad + labelColW + ROW_GAP;
    const valueW = width - pad - valueX;
    const titleLines = wrapLines(ctx, title, width - pad * 2);
    const rowLines = rows.map((row) => ({
      label: String(row.label),
      lines: wrapLines(ctx, String(row.value), valueW),
    }));
    const footer = footerRows[0] ? String(footerRows[0].value) : "";
    const footerLines = footer ? wrapLines(ctx, footer, width - pad * 2) : [];
    const needed = 16 + titleLines.length * lineH + 12
      + rowLines.reduce((sum, row) => sum + Math.max(1, row.lines.length) * lineH + 16, 0)
      + (footerLines.length ? 16 + footerLines.length * lineH : 0)
      + 28;
    const height = Math.max(TELEMETRY_H, needed);
    if (canvas.height !== height) {
      canvas.height = height;
      mesh.geometry.dispose();
      mesh.geometry = new THREE.PlaneGeometry(TELEMETRY_WORLD_W, TELEMETRY_WORLD_W * (height / width));
      tex.dispose();
      tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      mesh.material.map = tex;
      mesh.material.needsUpdate = true;
      instrumentFillText(ctx);
    }
    resetTextMeter(ctx);
    ctx.fillStyle = PAL.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = PAL.border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    let y = 16;
    for (const line of titleLines) {
      registerCell(ctx, { id: "title", x: pad, y, w: width - pad * 2, h: lineH, role: "title" });
      ctx.fillStyle = PAL.text;
      ctx.fillText(line, pad, y + lineH / 2);
      y += lineH;
    }
    y += 12;
    for (const row of rowLines) {
      const rowH = Math.max(1, row.lines.length) * lineH;
      registerCell(ctx, { id: "label-" + row.label, x: pad, y, w: labelColW, h: rowH, role: "label" });
      registerCell(ctx, { id: "value-" + row.label, x: valueX, y, w: valueW, h: rowH, role: "value" });
      ctx.fillStyle = PAL.muted;
      ctx.textAlign = "left";
      ctx.fillText(row.label, pad, y + lineH / 2);
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "right";
      row.lines.forEach((line, i) => {
        ctx.fillText(line, width - pad, y + lineH / 2 + i * lineH);
      });
      ctx.textAlign = "left";
      y += rowH + 16;
    }
    if (footerLines.length) {
      y += 8;
      for (const line of footerLines) {
        registerCell(ctx, { id: "footer", x: pad, y, w: width - pad * 2, h: lineH, role: "footer" });
        ctx.fillStyle = PAL.muted;
        ctx.fillText(line, pad, y + lineH / 2);
        y += lineH;
      }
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
    const titleH = CONSOLE_FONT + 28;
    const cols = 2;
    const innerW = width - pad * 2;
    const colW = Math.floor((innerW - gap) / cols);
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
    registerCell(ctx, { id: "title", x: pad, y: 16, w: width - pad * 2, h: titleH, role: "title" });
    ctx.fillText("Rocket Mission", pad, 16 + titleH / 2);

    const fontPx = CONSOLE_FONT;
    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const gridButtons = currentButtons.filter((btn) => btn.id !== "exit_vr");
    const exitButton = currentButtons.find((btn) => btn.id === "exit_vr");
    layoutButtons = gridButtons.map((btn, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return {
        ...btn,
        x: pad + col * (colW + gap),
        y: 16 + titleH + row * (btnH + gap),
        w: colW,
        h: btnH,
      };
    });
    if (exitButton) {
      const rows = Math.ceil(gridButtons.length / cols);
      layoutButtons.push({
        ...exitButton,
        x: pad,
        y: 16 + titleH + rows * (btnH + gap),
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

  function buttonUV(id) {
    const btn = layoutButtons.find((b) => b.id === id);
    if (!btn) return null;
    return { u: (btn.x + btn.w / 2) / canvas.width, v: 1 - (btn.y + btn.h / 2) / canvas.height };
  }

  render();
  return { canvas, ctx, mesh, setButtons, render, hitTestUV, buttonUV };
}
