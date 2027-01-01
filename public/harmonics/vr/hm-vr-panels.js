// Harmonics VR CanvasTexture painters.
import {
  MIN_TEXT, TITLE_PX, READOUT_PX, DISCLAIMER_PX, BOARD_TEXT, LABEL_PAD,
  wrapLabelWords, measureLabelWidth, panelLabelPx, buttonTextWidth, telemetryRowFit
} from "./hm-vr-panel-layout.js";
import { createFillTextProbe } from "./hm-vr-text.js";

const probes = new WeakMap();

export function canvasTextDraws(canvas) {
  const probe = probes.get(canvas);
  return probe ? probe.draws.slice() : [];
}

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

function drawWrapped(ctx, lines, cx, cy, lineH) {
  const total = lines.length * lineH;
  let y = cy - total / 2 + lineH / 2;
  for (const line of lines) {
    ctx.fillText(line, cx, y);
    y += lineH;
  }
}

export function paintLayout(canvas, layout, extras = {}) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  let probe = probes.get(canvas);
  if (!probe) {
    probe = createFillTextProbe();
    probes.set(canvas, probe);
  }
  probe.wrap(ctx);
  probe.reset();
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  roundRect(ctx, 4, 4, canvas.width - 8, canvas.height - 8, 44);
  ctx.fillStyle = PAL.bg;
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = PAL.border;
  ctx.stroke();
  const labelPx = panelLabelPx(layout);
  for (const it of layout.items) {
    const r = it.rect;
    if (it.kind === "title") {
      const titlePx = it.fontPx || TITLE_PX;
      ctx.font = "700 " + titlePx + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const wrapped = wrapWithCanvas(ctx, it.label, r.w, titlePx);
      wrapped.lines.forEach((line, i) => ctx.fillText(line, r.x, r.y + r.h / 2 + i * (titlePx + 6)));
    } else if (it.kind === "button") {
      roundRect(ctx, r.x, r.y, r.w, r.h, 24);
      ctx.fillStyle = it.exit ? "#2A1B18" : it.on ? PAL.gold : PAL.surface;
      ctx.fill();
      ctx.strokeStyle = it.exit ? "#D55E00" : it.danger ? PAL.danger : it.on ? PAL.gold : PAL.border;
      ctx.lineWidth = it.exit ? 3 : it.danger || it.on ? 5 : 3;
      ctx.stroke();
      ctx.font = "700 " + labelPx + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = it.exit ? "#F4EFE6" : it.on ? PAL.activeText : PAL.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const wrapped = wrapWithCanvas(ctx, it.label, buttonTextWidth(r), labelPx);
      drawWrapped(ctx, wrapped.lines, r.x + r.w / 2, r.y + r.h / 2, labelPx + 6);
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
      const wrapped = wrapWithCanvas(ctx, it.label, buttonTextWidth(r), labelPx);
      ctx.fillText(wrapped.lines[0], r.x + r.w / 2, r.y + 32);
      const u = (it.value - it.min) / Math.max(1e-9, it.max - it.min);
      ctx.fillStyle = PAL.cyan;
      ctx.fillRect(r.x + 10, r.y + 72, Math.max(8, (r.w - 20) * u), 20);
    } else if (it.kind === "readout") {
      const rows = extras.rows || [];
      const px = Math.max(READOUT_PX, BOARD_TEXT);
      ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      rows.forEach((row, i) => {
        const y = r.y + 48 + i * 108;
        const fit = telemetryRowFit(row.label, row.value, r.w, px);
        ctx.font = "700 " + fit.labelPx + "px Inter, system-ui, sans-serif";
        ctx.fillStyle = PAL.muted;
        ctx.textAlign = "left";
        ctx.fillText(fit.labelWrap.lines[0] || row.label, r.x, y);
        ctx.font = "700 " + fit.valuePx + "px Inter, system-ui, sans-serif";
        ctx.fillStyle = PAL.text;
        ctx.textAlign = "right";
        ctx.fillText(fit.valueWrap.lines[0] || row.value, r.x + r.w, y);
      });
    } else if (it.kind === "note") {
      const px = Math.max(DISCLAIMER_PX, it.fontPx || DISCLAIMER_PX);
      ctx.font = "600 " + px + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.muted;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const raw = extras[it.id] || [it.label];
      const lines = [];
      for (const line of raw) lines.push(...wrapWithCanvas(ctx, line, r.w, px).lines);
      lines.forEach((line, i) => ctx.fillText(line, r.x, r.y + i * (px + 8)));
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
