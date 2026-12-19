// Optics VR CanvasTexture painters. Dirty-flag redraw only.
import { MIN_TEXT, TITLE_PX, READOUT_PX, DISCLAIMER_PX } from "./op-vr-panel-layout.js";

const PAL = {
  bg: "#111827",
  surface: "#1D2432",
  text: "#F3EAD6",
  muted: "#B8B2A6",
  gold: "#E6B84C",
  cyan: "#56B4E9",
  border: "#94A3B8",
  activeText: "#0B1130"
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

export function paintLayout(canvas, layout, extras = {}) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  roundRect(ctx, 4, 4, canvas.width - 8, canvas.height - 8, 24);
  ctx.fillStyle = PAL.bg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PAL.border;
  ctx.stroke();

  for (const it of layout.items) {
    const r = it.rect;
    if (it.kind === "title") {
      ctx.font = "700 " + TITLE_PX + "px system-ui, sans-serif";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, r.x, r.y + r.h / 2);
      ctx.fillStyle = PAL.gold;
      ctx.fillRect(r.x, r.y + r.h - 6, 180, 6);
    } else if (it.kind === "button") {
      roundRect(ctx, r.x, r.y, r.w, r.h, 18);
      ctx.fillStyle = it.on ? PAL.gold : PAL.surface;
      ctx.fill();
      ctx.lineWidth = it.on ? 5 : 3;
      ctx.strokeStyle = it.on ? PAL.text : PAL.border;
      ctx.stroke();
      ctx.font = "700 " + MIN_TEXT + "px system-ui, sans-serif";
      ctx.fillStyle = it.on ? PAL.activeText : PAL.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, r.x + r.w / 2, r.y + r.h / 2);
    } else if (it.kind === "slider") {
      roundRect(ctx, r.x, r.y, r.w, r.h, 18);
      ctx.fillStyle = PAL.surface;
      ctx.fill();
      ctx.strokeStyle = PAL.border;
      ctx.lineWidth = 3;
      ctx.stroke();
      const u = (it.value - it.min) / (it.max - it.min);
      ctx.fillStyle = PAL.cyan;
      ctx.fillRect(r.x + 12, r.y + r.h / 2 - 8, Math.max(8, (r.w - 24) * u), 16);
      ctx.font = "700 " + MIN_TEXT + "px system-ui, sans-serif";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.fillText(it.label + " " + Number(it.value).toFixed(1), r.x + 20, r.y + r.h / 2);
    } else if (it.kind === "readout") {
      ctx.font = "700 " + READOUT_PX + "px ui-monospace, monospace";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const lines = extras.lines || [];
      lines.slice(0, 3).forEach((line, i) => ctx.fillText(line, r.x, r.y + i * 74));
    } else if (it.kind === "note") {
      ctx.font = "400 " + (it.fontPx || DISCLAIMER_PX) + "px system-ui, sans-serif";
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
          if (next.length > 46 && cur) { lines.push(cur); cur = w; }
          else cur = next;
        }
        if (cur) lines.push(cur);
      }
      lines.slice(0, 3).forEach((line, i) => ctx.fillText(line, r.x, r.y + i * 40));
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
