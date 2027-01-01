// Owned Gravity Well Golf VR panels: one font, shared baselines, content sized height.

import { instrumentFillText, resetTextMeter, registerCell } from "./gwg-vr-text-meter.js";

const PAL = {
  bg: "#0E141B",
  surface: "#18222E",
  text: "#F4EFE6",
  muted: "#C9D3DF",
  border: "#56B4E9",
  active: "#E69F00",
  activeText: "#0E141B",
};

export const MIN_TEXT = 56;
export const PANEL_FONT = 96;
export const MIN_HIT = 156;
export const VALUE_CAP = 0.52;
export const PANEL_W = 1680;
export const PANEL_H = 1480;
export const PANEL_WORLD_W = 0.96;
export const PANEL_WORLD_H = 0.80;
export const STD_PANEL_PX = 1024;
export const STD_PANEL_M = 0.80;
export const ROW_GAP = 24;
export const PANEL_RADIUS = 1.20;
export const PANEL_AZ_DEG = 26;

export function buttonStdPx(canvasBtnH, worldWidthM = PANEL_WORLD_W, canvasWidthPx = PANEL_W) {
  return canvasBtnH * (worldWidthM / canvasWidthPx) * (STD_PANEL_PX / STD_PANEL_M);
}

export function contentHeight(readoutCount, gridButtonCount, hasExit) {
  const pad = 28;
  const titleH = PANEL_FONT + 28;
  const rowH = PANEL_FONT + 36;
  const rows = Math.ceil(Math.max(0, gridButtonCount) / 2) + (hasExit ? 1 : 0);
  return pad + titleH + readoutCount * rowH + rows * (MIN_HIT + 16) + pad;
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
  return lines.slice(0, 1);
}

export function createGwgPanel({ THREE, title, width, height, worldWidth, worldHeight, buttons }) {
  const canvas = document.createElement("canvas");
  canvas.width = width || PANEL_W;
  canvas.height = height || PANEL_H;
  const ctx = canvas.getContext("2d");
  instrumentFillText(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const worldW = worldWidth || PANEL_WORLD_W;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldW, worldHeight || worldW * (canvas.height / canvas.width)),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false })
  );

  let currentTitle = String(title || "");
  let currentReadouts = [];
  let currentButtons = (buttons || []).map((b) => ({ ...b }));
  let layoutButtons = [];

  function setTitle(next) {
    currentTitle = String(next || "");
  }

  function setReadouts(next) {
    currentReadouts = (next || []).map((r) => ({ ...r }));
  }

  function syncSize() {
    const gridCount = currentButtons.filter((btn) => btn.id !== "exit_vr").length;
    const hasExit = currentButtons.some((btn) => btn.id === "exit_vr");
    const nextH = contentHeight(currentReadouts.length, gridCount, hasExit);
    if (canvas.height !== nextH) {
      canvas.height = nextH;
      const worldH = worldW * (canvas.height / canvas.width);
      mesh.geometry.dispose();
      mesh.geometry = new THREE.PlaneGeometry(worldW, worldH);
    }
  }

  function render() {
    syncSize();
    resetTextMeter(ctx);
    const fontPx = PANEL_FONT;
    const pad = 28;
    const gap = 16;
    const titleH = PANEL_FONT + 28;
    const rowH = PANEL_FONT + 36;
    const labelW = Math.floor((canvas.width - pad * 2 - ROW_GAP) * (1 - VALUE_CAP));
    const valueW = Math.floor((canvas.width - pad * 2 - ROW_GAP) * VALUE_CAP);
    ctx.fillStyle = PAL.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = PAL.border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, canvas.width - 16, canvas.height - 16);
    ctx.fillStyle = PAL.text;
    ctx.font = "700 " + PANEL_FONT + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    registerCell(ctx, { id: "title", x: pad, y: pad, w: canvas.width - pad * 2, h: titleH, role: "title" });
    ctx.fillText(currentTitle, pad, pad + titleH / 2);

    let y = pad + titleH;
    for (const row of currentReadouts) {
      const mid = y + rowH / 2;
      const label = String(row.label);
      const value = String(row.value);
      const labelWidth = ctx.measureText(label).width;
      const valueWidth = ctx.measureText(value).width;
      registerCell(ctx, { id: "label-" + row.label, x: pad, y: y, w: labelWidth + 4, h: rowH, role: "label" });
      registerCell(ctx, { id: "value-" + row.label, x: canvas.width - pad - valueWidth - 4, y: y, w: valueWidth + 8, h: rowH, role: "value" });
      ctx.textAlign = "left";
      ctx.fillStyle = PAL.muted;
      ctx.fillText(label, pad, mid);
      ctx.textAlign = "right";
      ctx.fillStyle = PAL.text;
      ctx.fillText(value, canvas.width - pad, mid);
      y += rowH;
    }

    const cols = 2;
    const innerW = canvas.width - pad * 2;
    const colW = Math.floor((innerW - gap) / cols);
    const btnH = MIN_HIT;
    const gridButtons = currentButtons.filter((btn) => btn.id !== "exit_vr");
    const exitButton = currentButtons.find((btn) => btn.id === "exit_vr");
    layoutButtons = gridButtons.map((btn, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return {
        ...btn,
        x: pad + col * (colW + gap),
        y: y + row * (btnH + gap),
        w: colW,
        h: btnH,
      };
    });
    if (exitButton) {
      const rows = Math.ceil(gridButtons.length / cols);
      layoutButtons.push({
        ...exitButton,
        x: pad,
        y: y + rows * (btnH + gap),
        w: innerW,
        h: btnH,
      });
    }

    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const btn of layoutButtons) {
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
      const isExit = btn.id === "exit_vr";
      ctx.fillStyle = isExit ? "#2A1B18" : btn.active ? PAL.active : PAL.surface;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = isExit ? "#D55E00" : PAL.border;
      ctx.stroke();
      ctx.fillStyle = isExit ? "#F4EFE6" : btn.active ? PAL.activeText : PAL.text;
      registerCell(ctx, { id: btn.id, x: btn.x + 4, y: btn.y, w: btn.w - 8, h: btn.h, role: "button" });
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2);
    }
    tex.needsUpdate = true;
    return { fontPx, valueMax: valueW };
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

  return { canvas, ctx, mesh, setTitle, setReadouts, render, hitTestUV, buttonUV };
}
