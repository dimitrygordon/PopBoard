// Seasons & Eclipses VR: draws the console, the readout board and the diagram card onto canvases (CanvasTexture sources).
// Layout and hit testing are pure (sv-panel-layout.js); this file only paints. Brass and indigo cockpit look:
// airy spacing, short labels, big brass key numbers, 56 px minimum text.
import * as L from "./sv-panel-layout.js?v=20261212a";

export const COL = {
  fill: "#0b1130", fill2: "#121a44", line: "#2b376e", brass: "#c9a24a", glow: "#ffd36e", text: "#efe3c2", dim: "#c8bfa2",
  coral: "#ff6b57", dark: "#0a0f2a"
};
/** Dark theme tokens for the shared desktop drawDiagram (VR is always the dark dome; the desktop theme is untouched). */
export const DARK_TOKENS = {
  space: "#151923", paper: "#f1f1ec", sky: "#78acd9", night: "#1b2333", ink: "#1a1a1a", inkSoft: "#6b6b6b", line: "#2e3444",
  light: "#e8e8e8", gold: "#e2b23f", dim: "#9aa1ad", panel: "#1c2130", grid: "rgba(220,224,232,0.45)", rim: "rgba(255,255,255,0.6)", dark: true
};
const font = (px, w = 700) => w + " " + px + "px " + L.FONT;
export function measurer(ctx) { return (t, px, w = 700) => { ctx.font = font(px, w); return ctx.measureText(t).width; }; }

function rr(ctx, r, rad = L.RADIUS) { ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, rad); }
/** Fits a label inside a box at 56 px or more. Wide labels drop to the next line only if the box is tall enough; never truncated. */
function label(ctx, text, r, color, px = L.MIN_TEXT, align = "center", weight = 700) {
  ctx.fillStyle = color; ctx.font = font(px, weight); ctx.textBaseline = "middle"; ctx.textAlign = align;
  const lines = L.wrap(text, r.w - 24, px, measurer(ctx));
  const lh = px * 1.12, y0 = r.y + r.h / 2 - (lines.length - 1) * lh / 2;
  const x = align === "center" ? r.x + r.w / 2 : align === "left" ? r.x + 20 : r.x + r.w - 20;
  lines.forEach((ln, i) => ctx.fillText(ln, x, y0 + i * lh));
  return lines.length;
}

export function drawConsole(ctx, lay, hoverId, diagramCanvas) {
  const W = lay.w, H = lay.h;
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = COL.fill; rr(ctx, { x: 4, y: 4, w: W - 8, h: H - 8 }, 36); ctx.fill();
  ctx.strokeStyle = COL.brass; ctx.lineWidth = 6; ctx.stroke();
  for (const it of lay.items) {
    const r = it.rect, hot = it.id === hoverId;
    if (it.kind === "grip") {
      ctx.fillStyle = hot ? COL.fill2 : COL.fill; rr(ctx, r); ctx.fill(); ctx.strokeStyle = COL.line; ctx.lineWidth = 3; ctx.stroke();
      ctx.fillStyle = COL.brass; for (let k = 0; k < 3; k++) ctx.fillRect(r.x + 28, r.y + 34 + k * 20, r.w - 56, 8);
    } else if (it.kind === "title") {
      label(ctx, it.label, r, COL.glow, 64, "left");
    } else if (it.kind === "label") {
      ctx.font = font(L.MIN_TEXT, 600); ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = COL.dim; ctx.fillText(it.label, r.x + 4, r.y + 30);
      ctx.font = font(64, 800); ctx.textAlign = "right"; ctx.fillStyle = COL.glow; ctx.fillText(it.value, r.x + r.w - 4, r.y + 30);
    } else if (it.kind === "slider") {
      const tr = { x: r.x, y: r.y + r.h / 2 - 10, w: r.w, h: 20 };
      ctx.fillStyle = COL.line; rr(ctx, tr, 10); ctx.fill();
      const tx = r.x + L.MIN_HIT / 2 + it.frac * (r.w - L.MIN_HIT);
      ctx.fillStyle = COL.brass; rr(ctx, { x: r.x, y: tr.y, w: tx - r.x, h: 20 }, 10); ctx.fill();
      ctx.beginPath(); ctx.arc(tx, r.y + r.h / 2, L.MIN_HIT / 2 - 6, 0, 7); ctx.fillStyle = hot ? COL.glow : COL.brass; ctx.fill();
      ctx.lineWidth = 6; ctx.strokeStyle = COL.dark; ctx.stroke();
    } else if (it.kind === "note") {
      label(ctx, it.label, r, COL.dim, L.MIN_TEXT, "center", 600);
    } else if (it.kind === "diagram") {
      if (diagramCanvas) ctx.drawImage(diagramCanvas, r.x + 4, r.y, r.w - 8, r.h);
    } else {
      const on = !!it.on;
      ctx.fillStyle = on ? COL.brass : hot ? COL.fill2 : "#0f1638"; rr(ctx, r); ctx.fill();
      ctx.lineWidth = hot ? 6 : 3; ctx.strokeStyle = hot ? COL.glow : on ? COL.glow : COL.line; ctx.stroke();
      label(ctx, it.label, r, it.disabled ? "#59607e" : on ? COL.dark : COL.text);
    }
  }
}

export function drawBoard(ctx, st, pages, pageIdx, hoverId, modeLabel) {
  const W = L.BOARD_W, H = L.BOARD_H, p = pages[Math.min(pageIdx, pages.length - 1)];
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = COL.fill; rr(ctx, { x: 4, y: 4, w: W - 8, h: H - 8 }, 36); ctx.fill(); ctx.strokeStyle = COL.brass; ctx.lineWidth = 6; ctx.stroke();
  label(ctx, modeLabel, { x: L.PAD - 20, y: 24, w: 600, h: L.MIN_HIT }, COL.glow, 64, "left");
  const more = boardMoreRect();
  ctx.fillStyle = hoverId === "more" ? COL.fill2 : "#0f1638"; rr(ctx, more); ctx.fill(); ctx.lineWidth = hoverId === "more" ? 6 : 3; ctx.strokeStyle = hoverId === "more" ? COL.glow : COL.line; ctx.stroke();
  label(ctx, "More", more, COL.text);
  ctx.font = font(L.MIN_TEXT, 600); ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillStyle = COL.dim;
  ctx.fillText((pageIdx + 1) + " / " + pages.length, more.x - 24, 24 + L.MIN_HIT / 2);
  let y = 24 + L.MIN_HIT + 12;
  ctx.textAlign = "left";
  if (p.kind === "rows") {
    ctx.font = font(L.MIN_TEXT, 600); ctx.fillStyle = COL.text; ctx.fillText(L.TAKEAWAY[st.mode], L.PAD, y + 32);
    y += 64 + 24;
    ctx.strokeStyle = COL.line; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L.PAD, y - 12); ctx.lineTo(W - L.PAD, y - 12); ctx.stroke();
    for (const row of p.rows) {
      ctx.font = font(L.MIN_TEXT, 600); ctx.fillStyle = COL.dim;
      row.label.forEach((ln) => { ctx.fillText(ln, L.PAD, y + 32); y += 64; });
      ctx.font = font(64, 800); ctx.fillStyle = row.alert ? COL.coral : COL.glow;
      row.value.forEach((ln) => { ctx.fillText(ln, L.PAD, y + 38); y += 76; });
      y += 28;
    }
  } else {
    ctx.font = font(L.MIN_TEXT, 600); ctx.fillStyle = COL.text;
    y += 12;
    for (const ln of p.lines) { ctx.fillText(ln, L.PAD, y + 32); y += 66; }
  }
}
export function boardMoreRect() { return { x: L.BOARD_W - L.PAD - 220, y: 24, w: 220, h: L.MIN_HIT }; }

/** Desktop drawDiagram at a 219 x 123 logical size scaled 4.67x, so its 12 px labels land at 56 px on the 1024 px card. */
export function drawDiagramCard(cv, api, st, snap, cache) {
  const ctx = cv.getContext("2d"), k = L.CON_W / 219;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
  ctx.setTransform(k, 0, 0, k, 0, 0);
  try { api.drawDiagram(ctx, 219, 123, api.art, DARK_TOKENS, st, snap, cache); } catch (e) { /* the card stays blank rather than breaking the session */ }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
