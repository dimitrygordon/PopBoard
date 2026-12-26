// Plate Tectonics VR: paints the console and board items (pv-panel-layout.js) onto 2D canvases for CanvasTextures.
// Text is measured with ctx.measureText and wrapped, never clipped. Brass and slate, 56 px minimum on the console.
import { PANEL, BOARD, RES, wrapLines } from "./pv-panel-layout.js";
import { DEPTH_STOPS } from "./pv-geom.js";

export const INK = { slate: "#131B26", slate2: "#1C2736", line: "#33465E", border: "#56B4E9", brass: "#E6A82E", brassHi: "#F0E442", ink: "#F4EFE6", dim: "#B9C4D4", on: "#0B1018", hover: "#253447", exitBg: "#2A1B18", exitBorder: "#D55E00" };
const FONT = (px, w = 700) => w + " " + px + "px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
/** Draw a centered label that always fits: wraps to two lines if needed, never shrinks under minPx. */
function label(g, text, r, px, color, minPx = px) {
  g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
  let size = px; g.font = FONT(size);
  let lines = wrapLines((s) => g.measureText(s).width, text, r.w - 32);
  const split = String(text).split(/\s+/).some((w) => g.measureText(w).width > r.w - 32);
  while (lines.length > 2 && size > minPx) { size -= 2; g.font = FONT(size); lines = wrapLines((s) => g.measureText(s).width, text, r.w - 32); }
  const lh = size * 1.1, y0 = r.y + r.h / 2 - (lines.length - 1) * lh / 2;
  lines.forEach((l, i) => g.fillText(l, r.x + r.w / 2, y0 + i * lh));
  if (split) lines.split = true;
  return lines;
}
export function paintConsole(g, items, hoverId, h) {
  const W = PANEL.W;
  g.setTransform(RES, 0, 0, RES, 0, 0);                 // layout units in, RES-scaled texture pixels out
  g.clearRect(0, 0, W, PANEL.H);
  g.fillStyle = INK.slate; rr(g, 0, 0, W, h, 40); g.fill();
  g.strokeStyle = INK.border; g.lineWidth = 6; rr(g, 3, 3, W - 6, h - 6, 38); g.stroke();
  const report = { clipped: [] };
  for (const it of items) {
    const r = it.rect, hov = hoverId === it.id;
    if (it.kind === "handle") {
      g.fillStyle = hov ? INK.hover : INK.slate2; rr(g, 12, 12, W - 24, r.h - 18, 30); g.fill();
      g.fillStyle = INK.brass; rr(g, PANEL.PAD + 104, 50, 140, 10, 5); g.fill();
      for (let k = 0; k < 3; k++) { g.fillStyle = INK.dim; g.fillRect(PANEL.PAD, 40 + k * 16, 72, 6); }
    } else if (it.kind === "button") {
      const on = !!it.on || !!it.primary;
      const isExit = it.id === "exit" || /^exit/i.test(String(it.label || ""));
      g.fillStyle = isExit ? INK.exitBg : on ? (hov ? INK.brassHi : INK.brass) : hov ? INK.hover : INK.slate2; rr(g, r.x, r.y, r.w, r.h, 24); g.fill();
      g.lineWidth = isExit ? 4 : (hov ? 4 : 2); g.strokeStyle = isExit ? INK.exitBorder : (hov ? INK.brassHi : INK.line); rr(g, r.x, r.y, r.w, r.h, 24); g.stroke();
      const lines = label(g, it.label, r, 56, isExit ? INK.ink : on ? INK.on : INK.ink);
      if (lines.split || lines.length > (r.h >= 112 ? 2 : 1)) report.clipped.push(it.id);
    } else if (it.kind === "slider") {
      const ty = r.y + r.h / 2, tw = r.w - it.thumb, tx = r.x + it.thumb / 2;
      g.fillStyle = INK.line; rr(g, tx, ty - 8, tw, 16, 8); g.fill();
      g.fillStyle = INK.brass; rr(g, tx, ty - 8, tw * it.value, 16, 8); g.fill();
      for (let k = 0; k <= 6; k++) { g.fillStyle = INK.dim; g.fillRect(tx + tw * k / 6 - 2, ty + 18, 4, 18); }
      const cx = tx + tw * it.value;
      g.fillStyle = hov ? INK.brassHi : INK.brass; g.beginPath(); g.arc(cx, ty, it.thumb / 2 - 8, 0, Math.PI * 2); g.fill();
      g.strokeStyle = INK.slate; g.lineWidth = 4; g.stroke();
    } else if (it.kind === "value") {
      g.textAlign = "right"; g.textBaseline = "middle"; g.fillStyle = INK.ink; g.font = FONT(64, 800);
      const uw = (g.font = FONT(56, 600), g.measureText(" " + it.unit).width);
      g.font = FONT(64, 800); const vw = g.measureText(it.text).width;
      if (vw + uw > r.w) report.clipped.push(it.id);
      g.fillText(it.text, r.x + r.w - uw, r.y + r.h / 2); g.font = FONT(56, 600); g.fillStyle = INK.dim; g.fillText(" " + it.unit, r.x + r.w, r.y + r.h / 2 + 2);
    } else if (it.kind === "label" || it.kind === "text") {
      g.textAlign = "left"; g.textBaseline = "top"; g.fillStyle = it.dim ? INK.dim : INK.ink; g.font = FONT(56, it.kind === "label" ? 700 : 600);
      const lines = wrapLines((s) => g.measureText(s).width, it.text, r.w);
      if (lines.length > (it.maxLines || 1) || String(it.text).split(/\s+/).some((w) => g.measureText(w).width > r.w)) report.clipped.push(it.id);
      const ly = it.kind === "label" && r.h > 64 ? r.y + (r.h - 64) / 2 : r.y;
      lines.slice(0, it.maxLines || 1).forEach((l, i) => g.fillText(l, r.x, ly + i * 64));
    }
  }
  return report;
}
export function paintBoard(g, items) {
  const { W, H } = BOARD, report = { clipped: [] };
  g.setTransform(RES, 0, 0, RES, 0, 0);
  g.fillStyle = INK.slate; g.fillRect(0, 0, W, H);
  g.strokeStyle = INK.border; g.lineWidth = 10; g.strokeRect(5, 5, W - 10, H - 10);
  for (const it of items) {
    const r = it.rect;
    if (it.kind === "title") { g.fillStyle = INK.ink; g.font = FONT(64, 800); g.textAlign = "left"; g.textBaseline = "top"; g.fillText(it.text, r.x, r.y); if (g.measureText(it.text).width > r.w) report.clipped.push(it.id); }
    else if (it.kind === "text") {
      g.fillStyle = it.dim ? INK.dim : INK.ink; g.font = FONT(it.size || 48, 600); g.textAlign = "left"; g.textBaseline = "top";
      const lines = wrapLines((s) => g.measureText(s).width, it.text, r.w);
      if (lines.length > (it.maxLines || 1)) report.clipped.push(it.id);
      lines.slice(0, it.maxLines || 1).forEach((l, i) => g.fillText(l, r.x, r.y + i * (it.size || 48) * 1.25));
    } else if (it.kind === "gauge") {
      g.fillStyle = INK.dim; g.font = FONT(52, 700); g.textAlign = "left"; g.textBaseline = "middle"; g.fillText(it.label, r.x, r.y + r.h / 2);
      const gx = r.x + 160, gw = r.w - 160 - 290;
      g.fillStyle = INK.line; rr(g, gx, r.y + 14, gw, r.h - 28, 14); g.fill();
      g.fillStyle = "#D55E00"; rr(g, gx, r.y + 14, Math.max(0.001, gw * Math.min(1, it.value)), r.h - 28, 14); g.fill();
      g.fillStyle = INK.ink; g.textAlign = "right"; g.fillText(it.count + (it.count === 1 ? " quake" : " quakes"), r.x + r.w, r.y + r.h / 2);
    } else if (it.kind === "legend") {
      g.fillStyle = INK.ink; g.font = FONT(56, 800); g.textAlign = "left"; g.textBaseline = "top"; g.fillText(it.title, r.x, r.y);
      const by = r.y + 76, bh = 40, grad = g.createLinearGradient(r.x, 0, r.x + r.w, 0);
      for (const [k, c] of DEPTH_STOPS) grad.addColorStop(k / 700, c);
      g.fillStyle = grad; rr(g, r.x, by, r.w, bh, 10); g.fill();
      g.font = FONT(36, 600); g.fillStyle = INK.dim; g.textBaseline = "top";
      it.classes.forEach((c, i) => {
        const tx = r.x + r.w * c.km0 / 700; if (i) { g.fillStyle = INK.ink; g.fillRect(tx - 1, by - 6, 3, bh + 12); }
        const cx = r.x + r.w * [0, 0.3, 0.66][i], mid = (c.km0 + c.km1) / 2;   // the middle column is widest for "Intermediate"
        g.fillStyle = DEPTH_STOPS.reduce((best, s) => (Math.abs(s[0] - mid) < Math.abs(best[0] - mid) ? s : best))[1];
        g.beginPath(); g.arc(cx + 14, by + bh + 42, 13, 0, Math.PI * 2); g.fill();
        g.textAlign = "left"; g.fillStyle = INK.ink; g.font = FONT(40, 800); g.fillText(c.name, cx + 32, by + bh + 16);
        if (g.measureText(c.name).width > r.w * [0.3, 0.36, 0.34][i] - 56) report.clipped.push("legend:" + c.id);
        g.fillStyle = INK.dim; g.font = FONT(38, 600); const rt = c.km0 + " to " + c.km1 + " km"; g.fillText(rt, cx + 32, by + bh + 74); if (cx + 32 + g.measureText(rt).width > r.x + r.w) report.clipped.push("legendRange:" + c.id);
      });
    }
  }
  return report;
}
