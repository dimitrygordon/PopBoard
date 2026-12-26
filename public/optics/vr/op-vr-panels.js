// Optics VR CanvasTexture painters. Dirty-flag redraw only.
import { MIN_TEXT, TITLE_PX, READOUT_PX, DISCLAIMER_PX } from "./op-vr-panel-layout.js";

const PAL = {
  bg: "#131B26",
  surface: "#1C2736",
  text: "#F4EFE6",
  muted: "#B9C4D4",
  gold: "#E6A82E",
  cyan: "#56B4E9",
  border: "#33465E",
  activeText: "#0B1018"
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

function fitLabel(ctx, text, maxW) {
  const raw = String(text || "");
  if (ctx.measureText(raw).width <= maxW) return raw;
  let out = raw;
  while (out.length > 1 && ctx.measureText(out).width > maxW) out = out.slice(0, -1);
  return out;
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

  for (const it of layout.items) {
    const r = it.rect;
    if (it.kind === "title") {
      ctx.font = "700 " + TITLE_PX + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(fitLabel(ctx, it.label, r.w), r.x, r.y + r.h / 2);
      ctx.fillStyle = PAL.gold;
      ctx.fillRect(r.x, r.y + r.h - 6, 180, 6);
    } else if (it.kind === "button") {
      roundRect(ctx, r.x, r.y, r.w, r.h, 24);
      ctx.fillStyle = it.on ? PAL.gold : PAL.surface;
      ctx.fill();
      ctx.lineWidth = it.on ? 5 : 3;
      ctx.strokeStyle = it.on ? PAL.gold : PAL.border;
      ctx.stroke();
      ctx.font = "700 " + MIN_TEXT + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = it.on ? PAL.activeText : PAL.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(fitLabel(ctx, it.label, r.w - 24), r.x + r.w / 2, r.y + r.h / 2);
    } else if (it.kind === "slider") {
      roundRect(ctx, r.x, r.y, r.w, r.h, 24);
      ctx.fillStyle = PAL.surface;
      ctx.fill();
      ctx.strokeStyle = PAL.border;
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.font = "700 " + MIN_TEXT + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label + " " + Number(it.value).toFixed(1), r.x + 20, r.y + 32);
      const u = (it.value - it.min) / (it.max - it.min);
      ctx.fillStyle = PAL.cyan;
      ctx.fillRect(r.x + 20, r.y + 72, Math.max(8, (r.w - 40) * u), 20);
    } else if (it.kind === "readout") {
      ctx.font = "700 " + READOUT_PX + "px ui-monospace, monospace";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const lines = extras.lines || [];
      lines.slice(0, 3).forEach((line, i) => ctx.fillText(fitLabel(ctx, line, r.w), r.x, r.y + i * 74));
    } else if (it.kind === "note") {
      const px = Math.max(MIN_TEXT, it.fontPx || DISCLAIMER_PX);
      ctx.font = "600 " + px + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.muted;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const raw = extras[it.id] || [it.label];
      const lines = [];
      for (const line of raw) {
        const words = String(line).split(" ");
        let cur = "";
        for (const w of words) {
          const next = cur ? cur + " " + w : w;
          if (ctx.measureText(next).width > r.w && cur) { lines.push(cur); cur = w; }
          else cur = next;
        }
        if (cur) lines.push(cur);
      }
      lines.slice(0, 2).forEach((line, i) => ctx.fillText(line, r.x, r.y + i * (px + 8)));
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
