// Ripple Tank VR: paints the console and the readout board onto canvases (CanvasTexture sources).
// Layout, wrapping and hit testing are pure (rv-panel-layout.js); this file only paints.
// Look: dark console #1d2126 with brass accents, airy rows, big brass key numbers, 56 px minimum text.
import * as L from "./rv-panel-layout.js?v=20261212c";

export const COL = {
  fill: "#131B26", fill2: "#253447", chip: "#1C2736", line: "#33465E", border: "#56B4E9", brass: "#E6A82E", glow: "#56B4E9", text: "#F4EFE6", dim: "#B9C4D4",
  dark: "#0B1018", coral: "#E6A82E", gold: "#E6A82E", off: "#6E7B8B", bronze: "#c98a4a", silver: "#c9cfd6", exitBg: "#2A1B18", exitBorder: "#D55E00"
};
const font = (px, w = 700) => w + " " + px + "px " + L.FONT;
export function measurer(ctx) { return (t, px, w = 700) => { ctx.font = font(px, w); return ctx.measureText(t).width; }; }
function rr(ctx, r, rad = L.RADIUS) { ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, rad); }
/** Pre-wrapped lines centred in a box (never shrunk below 56 px, never cut). */
function text(ctx, lines, r, color, px = L.MIN_TEXT, align = "center", weight = 700) {
  ctx.fillStyle = color; ctx.font = font(px, weight); ctx.textBaseline = "middle"; ctx.textAlign = align;
  const lh = px * 1.12, y0 = r.y + r.h / 2 - (lines.length - 1) * lh / 2;
  const x = align === "center" ? r.x + r.w / 2 : align === "left" ? r.x + 16 : r.x + r.w - 16;
  lines.forEach((ln, i) => ctx.fillText(ln, x, y0 + i * lh));
}

export function drawConsole(ctx, lay, hoverId) {
  const W = lay.w, H = lay.h, m = measurer(ctx);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = COL.fill; rr(ctx, { x: 4, y: 4, w: W - 8, h: H - 8 }, 40); ctx.fill();
  ctx.strokeStyle = COL.border; ctx.lineWidth = 6; ctx.stroke();
  for (const it of lay.items) {
    const r = it.rect, hot = it.id === hoverId, lines = it.lines || (it.label ? L.wrap(it.label, r.w - 32, L.MIN_TEXT, m) : [""]);
    if (it.kind === "grip") {
      ctx.fillStyle = hot ? COL.fill2 : COL.chip; rr(ctx, r); ctx.fill(); ctx.strokeStyle = hot ? COL.glow : COL.line; ctx.lineWidth = hot ? 6 : 3; ctx.stroke();
      ctx.fillStyle = COL.brass; for (let k = 0; k < 3; k++) ctx.fillRect(r.x + 28, r.y + 32 + k * 20, r.w - 56, 8);
    } else if (it.kind === "title") {
      text(ctx, [it.label], r, COL.glow, 64, "left", 800);
    } else if (it.kind === "label") {
      ctx.font = font(L.MIN_TEXT, 600); ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.fillStyle = COL.dim; ctx.fillText(it.label, r.x + 4, r.y + 32);
      ctx.font = font(64, 800); ctx.textAlign = "right"; ctx.fillStyle = COL.glow; ctx.fillText(it.value, r.x + r.w - 4, r.y + 32);
    } else if (it.kind === "slider") {
      const tr = { x: r.x, y: r.y + r.h / 2 - 10, w: r.w, h: 20 };
      ctx.fillStyle = COL.line; rr(ctx, tr, 10); ctx.fill();
      const tx = r.x + L.MIN_HIT / 2 + it.frac * (r.w - L.MIN_HIT);
      ctx.fillStyle = COL.brass; rr(ctx, { x: r.x, y: tr.y, w: Math.max(20, tx - r.x), h: 20 }, 10); ctx.fill();
      ctx.beginPath(); ctx.arc(tx, r.y + r.h / 2, L.MIN_HIT / 2 - 6, 0, 7); ctx.fillStyle = hot ? COL.glow : COL.brass; ctx.fill();
      ctx.lineWidth = 6; ctx.strokeStyle = COL.dark; ctx.stroke();
    } else if (it.kind === "note") {
      text(ctx, lines, r, COL.dim, L.MIN_TEXT, it.align || "center", 600);
    } else if (it.kind === "info") { // live value strip (Dials): big brass wavelength, speed beside it
      ctx.strokeStyle = COL.line; ctx.lineWidth = 3; rr(ctx, r); ctx.stroke();
      ctx.textBaseline = "middle"; ctx.textAlign = "left"; ctx.font = font(64, 800); ctx.fillStyle = COL.glow; ctx.fillText(it.label, r.x + 32, r.y + r.h / 2);
      if (it.sub) { ctx.textAlign = "right"; ctx.font = font(L.MIN_TEXT, 600); ctx.fillStyle = COL.dim; ctx.fillText(it.sub, r.x + r.w - 32, r.y + r.h / 2); }
    } else if (it.toggle) { // on: dark fill, thick brass border and a check; off: plain chip
      const on = !!it.on;
      ctx.fillStyle = hot ? COL.fill2 : on ? COL.dark : COL.chip; rr(ctx, r); ctx.fill();
      ctx.lineWidth = on ? 10 : hot ? 6 : 3; ctx.strokeStyle = on ? COL.brass : hot ? COL.glow : COL.line; ctx.stroke();
      let x0 = r.x;
      if (it.swatch) { ctx.beginPath(); ctx.arc(r.x + 44, r.y + r.h / 2, 18, 0, 7); ctx.fillStyle = it.swatch; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = COL.dark; ctx.stroke(); x0 += 44; }
      if (on) { // check mark at the right edge
        const cx = r.x + r.w - 44, cy = r.y + r.h / 2;
        ctx.beginPath(); ctx.moveTo(cx - 16, cy); ctx.lineTo(cx - 4, cy + 13); ctx.lineTo(cx + 18, cy - 14); ctx.lineWidth = 8; ctx.lineCap = "round"; ctx.strokeStyle = COL.glow; ctx.stroke(); ctx.lineCap = "butt";
      }
      text(ctx, lines, { x: x0, y: r.y, w: r.w - (x0 - r.x) - (on ? 40 : 0), h: r.h }, on ? COL.glow : COL.text);
    } else if (it.seg) { // segmented control half: square inner corners, brass fill when chosen
      const on = !!it.on, rad = it.seg === "first" ? [L.RADIUS, 6, 6, L.RADIUS] : [6, L.RADIUS, L.RADIUS, 6];
      ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, rad); ctx.fillStyle = on ? COL.brass : hot ? COL.fill2 : COL.chip; ctx.fill();
      ctx.lineWidth = hot ? 6 : 3; ctx.strokeStyle = hot || on ? COL.glow : COL.line; ctx.stroke();
      text(ctx, lines, r, on ? COL.dark : COL.text);
    } else {
      const on = !!it.on, dis = !!it.disabled, isExit = it.id === "exit";
      ctx.fillStyle = isExit ? COL.exitBg : on ? COL.brass : hot ? COL.fill2 : COL.chip; rr(ctx, r); ctx.fill();
      ctx.lineWidth = isExit ? 4 : (hot ? 6 : 3); ctx.strokeStyle = isExit ? COL.exitBorder : (hot || on ? COL.glow : COL.line); ctx.stroke();
      if (it.swatch) { // coral or gold dot for the overlay toggles
        ctx.beginPath(); ctx.arc(r.x + 40, r.y + r.h / 2, 16, 0, 7); ctx.fillStyle = it.swatch; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = COL.dark; ctx.stroke();
        text(ctx, lines, { x: r.x + 40, y: r.y, w: r.w - 40, h: r.h }, dis ? COL.off : on ? COL.dark : COL.text);
      } else text(ctx, lines, r, dis ? COL.off : on ? COL.dark : COL.text);
    }
  }
}

export function drawBoard(ctx, pages, pageIdx, hoverId, earned) {
  const W = L.BOARD_W, H = L.BOARD_H, p = pages[Math.min(pageIdx, pages.length - 1)];
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = COL.fill; rr(ctx, { x: 4, y: 4, w: W - 8, h: H - 8 }, 40); ctx.fill(); ctx.strokeStyle = COL.border; ctx.lineWidth = 6; ctx.stroke();
  const ty = L.BOARD_TITLE_Y;
  text(ctx, [p.title], { x: L.PAD - 16, y: ty, w: 520, h: L.MIN_HIT }, COL.glow, 64, "left", 800);
  const more = L.boardMoreRect();
  ctx.fillStyle = hoverId === "more" ? COL.fill2 : COL.chip; rr(ctx, more); ctx.fill(); ctx.lineWidth = hoverId === "more" ? 6 : 3; ctx.strokeStyle = hoverId === "more" ? COL.glow : COL.line; ctx.stroke();
  text(ctx, ["More"], more, COL.text);
  ctx.font = font(L.MIN_TEXT, 600); ctx.textAlign = "right"; ctx.textBaseline = "middle"; ctx.fillStyle = COL.dim;
  ctx.fillText((pageIdx + 1) + "/" + pages.length, more.x - 24, ty + L.MIN_HIT / 2);
  let y = L.BOARD_TOP;
  ctx.strokeStyle = COL.line; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L.PAD, y - 10); ctx.lineTo(W - L.PAD, y - 10); ctx.stroke();
  ctx.textAlign = "left";
  const tone = { big: COL.glow, value: COL.text, dim: COL.dim, alert: COL.coral, coral: COL.coral, gold: COL.gold, text: COL.text };
  for (const row of p.rows) {
    const lh = L.rowHeight(row);
    if (row.tone === "medals") { // the three desktop challenges, labelled, filled when earned
      ctx.font = font(L.MIN_TEXT, 600); ctx.textBaseline = "middle"; let x = L.PAD;
      for (const t of L.medalTiers()) {
        const on = earned && earned.includes(t);
        ctx.beginPath(); ctx.arc(x + 22, y + lh / 2, 22, 0, 7); ctx.fillStyle = on ? COL[t] : COL.chip; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = on ? COL.glow : COL[t]; ctx.stroke();
        const label = t[0].toUpperCase() + t.slice(1); ctx.fillStyle = on ? COL.text : COL.dim; ctx.textAlign = "left"; ctx.fillText(label, x + 56, y + lh / 2);
        x += 56 + ctx.measureText(label).width + 40;
      }
      y += lh; continue;
    }
    ctx.font = font(row.size, row.size >= 90 ? 800 : row.tone === "value" ? 700 : 600); ctx.fillStyle = tone[row.tone] || COL.text; ctx.textBaseline = "middle";
    ctx.fillText(row.text, L.PAD, y + lh / 2); y += lh;
  }
}

/** Small brass-framed plaque (frequency and wavelength by the knob, barrier plaques). */
export function drawPlaque(ctx, w, h, lines) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = COL.fill; rr(ctx, { x: 3, y: 3, w: w - 6, h: h - 6 }, Math.round(h / 10)); ctx.fill(); ctx.strokeStyle = COL.brass; ctx.lineWidth = Math.max(3, h / 50); ctx.stroke();
  const lh = h / (lines.length + 0.4);
  lines.forEach((l, i) => { ctx.font = font(l.size || 56, l.weight || 800); ctx.fillStyle = l.color || COL.glow; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(l.text, w / 2, lh * (i + 0.7)); });
}
