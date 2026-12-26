// Harmonics VR CanvasTexture painters.
import { MIN_TEXT, TITLE_PX, READOUT_PX, DISCLAIMER_PX } from "./hm-vr-panel-layout.js";

const PAL = {
  bg: "#131B26", surface: "#1C2736", text: "#F4EFE6", muted: "#B9C4D4",
  gold: "#E6A82E", cyan: "#56B4E9", border: "#33465E", activeText: "#0B1018",
  danger: "#D55E00"
};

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

function panelFontPx(ctx, layout) {
  const buttons = layout.items.filter((it) => it.kind === "button" || it.kind === "slider");
  let px = 64;
  for (const it of buttons) {
    const maxW = Math.max(40, it.rect.w - 28);
    ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
    while (px > MIN_TEXT && ctx.measureText(String(it.label || "")).width > maxW) {
      px -= 1;
      ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
    }
  }
  return Math.max(MIN_TEXT, px);
}

export function paintLayout(canvas, layout, extras = {}) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  roundRect(ctx, 4, 4, canvas.width - 8, canvas.height - 8, 44);
  ctx.fillStyle = PAL.bg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PAL.border;
  ctx.stroke();
  const labelPx = panelFontPx(ctx, layout);
  for (const it of layout.items) {
    const r = it.rect;
    if (it.kind === "title") {
      ctx.font = "700 " + TITLE_PX + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, r.x, r.y + r.h / 2, r.w);
    } else if (it.kind === "button") {
      roundRect(ctx, r.x, r.y, r.w, r.h, 24);
      ctx.fillStyle = it.on ? PAL.gold : PAL.surface;
      ctx.fill();
      ctx.strokeStyle = it.danger ? PAL.danger : it.on ? PAL.gold : PAL.border;
      ctx.lineWidth = it.danger || it.on ? 5 : 3;
      ctx.stroke();
      ctx.font = "700 " + labelPx + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = it.on ? PAL.activeText : PAL.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, r.x + r.w / 2, r.y + r.h / 2, r.w - 24);
    } else if (it.kind === "slider") {
      roundRect(ctx, r.x, r.y, r.w, r.h, 24);
      ctx.fillStyle = PAL.surface;
      ctx.fill();
      ctx.strokeStyle = PAL.border;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = "700 " + labelPx + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, r.x + r.w / 2, r.y + 32, r.w - 16);
      const u = (it.value - it.min) / Math.max(1e-9, it.max - it.min);
      ctx.fillStyle = PAL.cyan;
      ctx.fillRect(r.x + 10, r.y + 72, Math.max(8, (r.w - 20) * u), 20);
    } else if (it.kind === "readout") {
      const rows = extras.rows || [];
      ctx.font = "700 " + READOUT_PX + "px ui-monospace, monospace";
      ctx.textBaseline = "middle";
      rows.slice(0, 4).forEach((row, i) => {
        const y = r.y + 28 + i * 64;
        const valueW = r.w * 0.48;
        const labelW = r.w - valueW - 24;
        ctx.fillStyle = PAL.muted;
        ctx.textAlign = "left";
        ctx.fillText(row.label, r.x, y, labelW);
        ctx.fillStyle = PAL.text;
        ctx.textAlign = "right";
        ctx.fillText(row.value, r.x + r.w, y, valueW);
      });
    } else if (it.kind === "note") {
      const px = Math.max(MIN_TEXT, it.fontPx || DISCLAIMER_PX);
      ctx.font = "600 " + px + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.muted;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const raw = extras[it.id] || [it.label];
      ctx.fillText(String(raw[0] || it.label), r.x, r.y, r.w);
    }
  }
}

export function configureTexture(THREE, tex) {
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
