// E&M Fields VR: paints console and board items (ev-panel-layout.js) onto canvases for CanvasTextures.
// Dark-Lab Neon Vector Bench: matte black panels, copper accent, role-colored numbers. Text is measured with
// ctx.measureText and wrapped, never clipped; anything that would clip is reported (the browser check fails on it).
import { PANEL, BOARD, COLORS, wrapLines } from "./ev-panel-layout.js";

export const INK = { bg: "#131B26", bg2: "#1C2736", line: "#33465E", border: "#56B4E9", hover: "#253447", ink: COLORS.ink, dim: COLORS.dim, on: "#0B1018", copper: COLORS.copper, copperHi: COLORS.copperHi, exitBg: "#2A1B18", exitBorder: "#D55E00" };
export const FONT = (px, w = 700) => w + " " + px + "px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
const roleColor = (r) => (r && COLORS[r]) || (r === "dim" ? INK.dim : INK.ink);
export function rr(g, x, y, w, h, r) { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
export const measureWith = (g, px = 56, w = 700) => (s) => { g.font = FONT(px, w); return g.measureText(s).width; };

function centered(g, text, r, color, report, id) {
  g.font = FONT(56); g.fillStyle = color; g.textAlign = "center"; g.textBaseline = "middle";
  const lines = wrapLines((s) => g.measureText(s).width, text, r.w - 32);
  const tooWide = String(text).split(/\s+/).some((w) => g.measureText(w).width > r.w - 32);
  if (tooWide || lines.length > (r.h >= 112 ? 2 : 1)) report.clipped.push(id);
  const lh = 60, y0 = r.y + r.h / 2 - (lines.length - 1) * lh / 2;
  lines.slice(0, 2).forEach((l, i) => g.fillText(l, r.x + r.w / 2, y0 + i * lh));
}
export function paintConsole(g, items, hoverId, h) {
  const W = PANEL.W, report = { clipped: [], minFont: 56 };
  g.clearRect(0, 0, W, PANEL.HMAX);
  g.fillStyle = INK.bg; rr(g, 0, 0, W, h, 40); g.fill();
  g.strokeStyle = INK.border; g.lineWidth = 6; rr(g, 3, 3, W - 6, h - 6, 38); g.stroke();
  for (const it of items) {
    const r = it.rect, hov = hoverId === it.id && !it.disabled;
    if (it.kind === "handle") {
      g.fillStyle = hov ? INK.hover : INK.bg2; rr(g, 12, 12, W - 24, r.h - 18, 30); g.fill();
      for (let k = 0; k < 3; k++) { g.fillStyle = INK.dim; g.fillRect(PANEL.PAD, 38 + k * 16, 72, 6); }
    } else if (it.kind === "button") {
      const on = (!!it.on || !!it.primary) && !it.disabled;
      const isExit = it.id === "exit" || /^exit/i.test(String(it.label || ""));
      g.fillStyle = it.disabled ? INK.bg : isExit ? INK.exitBg : on ? (hov ? INK.copperHi : INK.copper) : hov ? INK.hover : INK.bg2; rr(g, r.x, r.y, r.w, r.h, 24); g.fill();
      g.lineWidth = isExit ? 4 : (hov ? 4 : 2); g.strokeStyle = isExit ? INK.exitBorder : (hov ? INK.copperHi : INK.line); rr(g, r.x, r.y, r.w, r.h, 24); g.stroke();
      centered(g, it.label, r, it.disabled ? "#6E7B8B" : (isExit ? INK.ink : on ? INK.on : INK.ink), report, it.id);
    } else if (it.kind === "slider") {
      const ty = r.y + r.h / 2, tw = r.w - it.thumb, tx = r.x + it.thumb / 2, col = it.disabled ? INK.line : roleColor(it.role === "ink" ? null : it.role);
      g.fillStyle = INK.line; rr(g, tx, ty - 8, tw, 16, 8); g.fill();
      g.fillStyle = it.disabled ? INK.line : col; g.globalAlpha = 0.85; rr(g, tx, ty - 8, Math.max(16, tw * it.value), 16, 8); g.fill(); g.globalAlpha = 1;
      const cx = tx + tw * it.value;
      g.fillStyle = it.disabled ? INK.bg2 : hov ? INK.copperHi : INK.copper; g.beginPath(); g.arc(cx, ty, it.thumb / 2 - 10, 0, Math.PI * 2); g.fill();
      g.strokeStyle = hov ? "#ffffff" : INK.bg; g.lineWidth = 4; g.stroke();
    } else if (it.kind === "label") {
      g.font = FONT(it.big ? 64 : 56, 800); g.fillStyle = roleColor(it.role); g.textAlign = "left"; g.textBaseline = "middle";
      if (g.measureText(it.text).width > r.w) report.clipped.push(it.id);
      g.fillText(it.text, r.x, r.y + r.h / 2);
    } else if (it.kind === "value") {
      g.font = FONT(56, 700); g.fillStyle = it.dim ? INK.dim : roleColor(it.role); g.textAlign = "right"; g.textBaseline = "middle";
      if (g.measureText(it.text).width > r.w) report.clipped.push(it.id);
      g.fillText(it.text, r.x + r.w, r.y + r.h / 2);
    }
  }
  return report;
}
export function paintBoard(g, items, hoverId) {
  const { W, H } = BOARD, report = { clipped: [] };
  g.fillStyle = INK.bg; g.fillRect(0, 0, W, H);
  g.strokeStyle = INK.border; g.lineWidth = 8; g.strokeRect(4, 4, W - 8, H - 8);
  for (const it of items) {
    const r = it.rect, hov = hoverId === it.id && !it.disabled;
    if (it.kind === "title") {
      g.font = FONT(64, 800); g.fillStyle = INK.ink; g.textAlign = "left"; g.textBaseline = "top"; g.fillText(it.text, r.x, r.y);
      if (g.measureText(it.text).width > r.w) report.clipped.push(it.id);
    } else if (it.kind === "line") {
      g.font = FONT(56, 600); g.fillStyle = roleColor(it.role); g.textAlign = "left"; g.textBaseline = "top";
      if (g.measureText(it.text).width > r.w) report.clipped.push(it.id);
      g.fillText(it.text, r.x, r.y);
    } else if (it.kind === "button") {
      const on = !!it.on && !it.disabled;
      g.fillStyle = it.disabled ? INK.bg : on ? (hov ? INK.copperHi : INK.copper) : hov ? INK.hover : INK.bg2; rr(g, r.x, r.y, r.w, r.h, 24); g.fill();
      g.lineWidth = hov ? 4 : 2; g.strokeStyle = hov ? INK.copperHi : INK.line; rr(g, r.x, r.y, r.w, r.h, 24); g.stroke();
      centered(g, it.label, r, it.disabled ? "#5b6472" : on ? INK.on : INK.ink, report, it.id);
    }
  }
  return report;
}
