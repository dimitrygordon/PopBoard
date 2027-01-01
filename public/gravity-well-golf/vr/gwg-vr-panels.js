// Owned Gravity Well Golf VR panels: 56 px labels and values, 48 percent value cap.

import { instrumentFillText, resetTextMeter } from "./gwg-vr-text-meter.js";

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
export const PANEL_FONT = 126;
export const MIN_HIT = 112;
export const VALUE_CAP = 0.48;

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
  const parts = raw.split(/,\s*/);
  if (parts.length > 1) {
    const lines = [];
    let cur = "";
    for (const part of parts) {
      const next = cur ? cur + ", " + part : part;
      if (ctx.measureText(next).width <= maxW) cur = next;
      else {
        if (cur) lines.push(cur);
        cur = part;
      }
    }
    if (cur) lines.push(cur);
    if (lines.length <= 2 && lines.every((line) => ctx.measureText(line).width <= maxW)) return lines;
  }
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

export function createGwgPanel({ THREE, title, width, height, worldWidth, worldHeight, buttons }) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  instrumentFillText(ctx);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(worldWidth, worldHeight),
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

  function render() {
    resetTextMeter(ctx);
    const fontPx = PANEL_FONT;
    const pad = 28;
    const gap = 16;
    const titleH = 108;
    const rowH = 108;
    const valueMax = Math.floor((width - pad * 2 - gap) / 2);
    ctx.fillStyle = PAL.bg;
    ctx.fillRect(0, 0, width, height);
    ctx.strokeStyle = PAL.border;
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, width - 16, height - 16);
    ctx.fillStyle = PAL.text;
    ctx.font = "700 " + PANEL_FONT + "px system-ui, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillText(currentTitle, pad, pad + 28);

    let y = pad + titleH;
    ctx.font = "600 " + fontPx + "px system-ui, sans-serif";
    for (const row of currentReadouts) {
      const mid = y + rowH / 2;
      ctx.textAlign = "left";
      ctx.fillStyle = PAL.muted;
      ctx.fillText(String(row.label), pad, mid);
      ctx.textAlign = "right";
      ctx.fillStyle = PAL.text;
      const lines = wrapValueLines(ctx, row.value, Math.floor(width * VALUE_CAP));
      ctx.fillText(lines[0], width - pad, mid);
      y += rowH;
    }

    const cols = 2;
    const innerW = width - pad * 2;
    const colW = Math.floor((innerW - gap) / cols);
    const btnH = MIN_HIT;
    layoutButtons = currentButtons.map((btn, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      return {
        ...btn,
        x: pad + col * (colW + gap),
        y: y + 12 + row * (btnH + gap),
        w: colW,
        h: btnH,
      };
    });

    ctx.font = "700 " + fontPx + "px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const btn of layoutButtons) {
      roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 16);
      ctx.fillStyle = btn.active ? PAL.active : PAL.surface;
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = PAL.border;
      ctx.stroke();
      ctx.fillStyle = btn.active ? PAL.activeText : PAL.text;
      ctx.fillText(btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2);
    }
    tex.needsUpdate = true;
    return { fontPx, valueMax };
  }

  function hitTestUV(u, v) {
    const x = u * width;
    const y = (1 - v) * height;
    for (const btn of layoutButtons) {
      if (x >= btn.x && x <= btn.x + btn.w && y >= btn.y && y <= btn.y + btn.h) return btn;
    }
    return null;
  }

  return { canvas, ctx, mesh, setTitle, setReadouts, render, hitTestUV };
}
