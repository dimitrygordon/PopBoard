// Optics VR CanvasTexture painters. Dirty-flag redraw only.
import {
  MIN_TEXT, TITLE_PX, DISCLAIMER_PX, READOUT_PX, LABEL_PAD, LABEL_GAP,
  wrapLabelWords, measureLabelWidth, panelLabelPx, buttonTextWidth, telemetryRowFit
} from "./op-vr-panel-layout.js";
import { createFillTextProbe } from "./op-vr-text.js";

const probes = new WeakMap();

export function canvasTextDraws(canvas) {
  const probe = probes.get(canvas);
  return probe ? probe.draws.slice() : [];
}

const PAL = {
  bg: "#131B26",
  surface: "#1C2736",
  text: "#F4EFE6",
  muted: "#B9C4D4",
  gold: "#E6A82E",
  cyan: "#56B4E9",
  border: "#33465E",
  activeText: "#0B1018",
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
      ctx.font = "700 " + TITLE_PX + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const wrapped = wrapWithCanvas(ctx, it.label, r.w, TITLE_PX);
      wrapped.lines.forEach((line, i) => ctx.fillText(line, r.x, r.y + r.h / 2 + i * (TITLE_PX + 6)));
      ctx.fillStyle = PAL.gold;
      ctx.fillRect(r.x, r.y + r.h - 6, 180, 6);
    } else if (it.kind === "button") {
      roundRect(ctx, r.x, r.y, r.w, r.h, 24);
      ctx.fillStyle = it.exit ? "#2A1B18" : it.on ? PAL.gold : PAL.surface;
      ctx.fill();
      ctx.lineWidth = it.exit ? 3 : it.danger || it.on ? 5 : 3;
      ctx.strokeStyle = it.exit ? "#D55E00" : it.danger ? PAL.danger : it.on ? PAL.gold : PAL.border;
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
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const sliderLabel = it.label + " " + Number(it.value).toFixed(1);
      const wrapped = wrapWithCanvas(ctx, sliderLabel, r.w - 2 * LABEL_PAD, labelPx);
      ctx.fillText(wrapped.lines[0], r.x + LABEL_PAD, r.y + 18 + labelPx / 2);
      const u = (it.value - it.min) / (it.max - it.min);
      ctx.fillStyle = PAL.cyan;
      ctx.fillRect(r.x + 20, r.y + r.h - 40, Math.max(8, (r.w - 40) * u), 20);
    } else if (it.kind === "readout") {
      const rows = extras.rows || [];
      const px = Math.max(MIN_TEXT, READOUT_PX);
      ctx.font = "700 " + px + "px Inter, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      let y = r.y + 8 + px / 2;
      rows.forEach((row) => {
        const fit = telemetryRowFit(row.label, row.value, r.w, px);
        const lineH = px + 8;
        fit.labelWrap.lines.forEach((line, i) => {
          ctx.fillStyle = PAL.muted;
          ctx.textAlign = "left";
          ctx.fillText(line, r.x, y + i * lineH);
        });
        fit.valueWrap.lines.forEach((line, i) => {
          ctx.fillStyle = PAL.text;
          ctx.textAlign = "right";
          ctx.fillText(line, r.x + r.w, y + i * lineH);
        });
        y += Math.max(fit.labelWrap.lines.length, fit.valueWrap.lines.length, 1) * lineH + 16;
      });
    } else if (it.kind === "note") {
      const px = Math.max(MIN_TEXT, it.fontPx || DISCLAIMER_PX);
      ctx.font = "600 " + px + "px Inter, system-ui, sans-serif";
      ctx.fillStyle = PAL.muted;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      const raw = extras[it.id] || [it.label];
      const lines = [];
      for (const line of raw) {
        const wrapped = wrapWithCanvas(ctx, line, r.w, px);
        lines.push(...wrapped.lines);
      }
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
