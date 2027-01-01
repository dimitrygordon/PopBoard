// Seasons & Eclipses VR: draws the console, the readout board and the diagram card onto canvases (CanvasTexture sources).
// Layout and hit testing are pure (sv-panel-layout.js); this file only paints. Brass and indigo cockpit look:
// airy spacing, short labels, big brass key numbers, 56 px minimum text.
import * as L from "./sv-panel-layout.js?v=20261212e";

export const COL = {
  fill: "#131b26", fill2: "#1c2736", line: "#33465e", brass: "#e6a82e", glow: "#f0e442", text: "#f4efe6", dim: "#b9c4d4",
  coral: "#d55e00", dark: "#0b1018"
};
/** Dark theme tokens for the shared desktop drawDiagram (VR is always the dark dome; the desktop theme is untouched). */
export const DARK_TOKENS = {
  space: "#0f1638", paper: "#f1f1ec", sky: "#78acd9", night: "#121a44", ink: "#1a1a1a", inkSoft: "#6b6b6b", line: "#2b376e",
  light: "#efe3c2", gold: "#e2b23f", dim: "#c8bfa2", panel: "#0f1638", grid: "rgba(239,227,194,0.4)", rim: "rgba(255,255,255,0.6)", dark: true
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
      if (diagramCanvas) ctx.drawImage(diagramCanvas, r.x, r.y, r.w, r.h); // the card is painted at its rect size, inside the brass border
    } else {
      const on = !!it.on;
      if (it.id === "exit") {
        ctx.fillStyle = "#2A1B18"; rr(ctx, r); ctx.fill();
        ctx.lineWidth = 3; ctx.strokeStyle = "#D55E00"; ctx.stroke();
        label(ctx, it.label, r, "#F4EFE6");
      } else {
        ctx.fillStyle = on ? COL.brass : hot ? COL.fill2 : "#0f1638"; rr(ctx, r); ctx.fill();
        ctx.lineWidth = hot ? 6 : 3; ctx.strokeStyle = hot ? COL.glow : on ? COL.glow : COL.line; ctx.stroke();
        label(ctx, it.label, r, it.disabled ? "#59607e" : on ? COL.dark : COL.text);
      }
    }
  }
}

export function drawBoard(ctx, st, pages, pageIdx, hoverId, modeLabel) {
  const W = L.BOARD_W, H = L.BOARD_H, p = pages[Math.min(pageIdx, pages.length - 1)], m = measurer(ctx);
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = COL.fill; rr(ctx, { x: 4, y: 4, w: W - 8, h: H - 8 }, 32); ctx.fill(); ctx.strokeStyle = COL.brass; ctx.lineWidth = 6; ctx.stroke();
  const more = boardMoreRect(), count = (pageIdx + 1) + "/" + pages.length;
  ctx.font = font(L.MIN_TEXT, 600); const cw = m(count, L.MIN_TEXT, 600);
  const titleW = more.x - 20 - cw - 16 - L.PAD, tpx = m(modeLabel, 64) <= titleW ? 64 : L.MIN_TEXT;
  ctx.font = font(tpx); ctx.textAlign = "left"; ctx.textBaseline = "middle"; ctx.fillStyle = COL.glow;
  ctx.fillText(modeLabel, L.PAD, more.y + more.h / 2);
  ctx.font = font(L.MIN_TEXT, 600); ctx.textAlign = "right"; ctx.fillStyle = COL.dim; ctx.fillText(count, more.x - 20, more.y + more.h / 2);
  ctx.fillStyle = hoverId === "more" ? COL.fill2 : "#0f1638"; rr(ctx, more); ctx.fill(); ctx.lineWidth = hoverId === "more" ? 6 : 3; ctx.strokeStyle = hoverId === "more" ? COL.glow : COL.line; ctx.stroke();
  label(ctx, "More", more, COL.text);
  ctx.textAlign = "left";
  let y = L.BOARD_TAKE_Y;
  if (p.kind === "rows") {
    ctx.font = font(L.MIN_TEXT, 600); ctx.fillStyle = COL.text; ctx.fillText(L.TAKEAWAY[st.mode], L.PAD, y + 32);
    y = L.BOARD_ROWS_Y;
    ctx.strokeStyle = COL.line; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(L.PAD, y - 12); ctx.lineTo(W - L.PAD, y - 12); ctx.stroke();
    for (const row of p.rows) {
      ctx.font = font(L.MIN_TEXT, 600); ctx.fillStyle = COL.dim;
      row.label.forEach((ln) => { ctx.fillText(ln, L.PAD, y + 32); y += 64; });
      ctx.font = font(64, 800); ctx.fillStyle = row.alert ? COL.coral : COL.glow;
      row.value.forEach((ln) => { ctx.fillText(ln, L.PAD, y + 38); y += 76; });
      y += 20;
    }
  } else {
    ctx.font = font(L.MIN_TEXT, 600); ctx.fillStyle = COL.text;
    for (const ln of p.lines) { ctx.fillText(ln, L.PAD, y + 32); y += 66; }
  }
}
export function boardMoreRect() { return { x: L.BOARD_W - L.PAD - 170, y: L.BOARD_HEAD, w: 170, h: L.MIN_HIT }; }

/** Short card titles and legends for the headset (the desktop strings are 12 px prose; the console wants one 56 px line). */
const CARD_TITLE = {
  seasons: "Noon side view", sunlight: "Daily sunlight, W/m\u00b2", daylight: "Hours of daylight", nodes: "Sun's distance from a node",
  precession: "The axis sweeps a cone", sky: "Height over the day", sandbox: "Sky from your latitude"
};
const CARD_LEGEND = { seasons: "Gold: tropics. Gray: polar circles.", nodes: "Band: eclipse possible. Big dot: eclipse.", sky: "Gold: Sun. White: Moon." };
const K = 4.2, BOXED = new Set(["sunlight", "daylight", "nodes", "sky"]); // diagram scale (its 10 to 12 px labels land at 42 to 50 px); modes whose desktop plot reserves a 30 px title strip
/** The desktop drawDiagram, framed for the console: our own 56 px title and legend, the desktop title and caption held back,
 *  every desktop label kept inside the card (shifted, never clipped), painted on the console's indigo. */
export function drawDiagramCard(cv, api, st, snap, cache) {
  const ctx = cv.getContext("2d"), W = cv.width, H = cv.height, m = measurer(ctx), BAND = BOXED.has(st.mode) ? 18 : 0, solar = snap.theta < 90 || snap.theta > 270;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = DARK_TOKENS.panel; rr(ctx, { x: 0, y: 0, w: W, h: H }, 24); ctx.fill();
  const title = st.mode === "eclipses" ? (solar ? "Sun and Moon from Earth" : "Earth's shadow at the Moon") : CARD_TITLE[st.mode];
  let legend = st.mode === "eclipses" ? (solar ? null : "Dark: umbra. Gray: penumbra. To scale.") : CARD_LEGEND[st.mode] || "";
  const inner = W - 56, tl = L.wrap(title, inner, L.MIN_TEXT, m);
  // first pass on a throwaway frame to read the eclipse caption (it changes with the Sun and Moon sizes)
  let captured = null;
  const area = (top, bottom) => ({ x: 20, y: top, w: W - 40, h: Math.max(60, bottom - top) });
  const run = (a, keep) => {
    const WL = a.w / K, HL = a.h / K + BAND;
    const proxy = new Proxy(ctx, {
      get(t, k) {
        if (k === "fillText") return (s, x, y, mw) => {
          if (Math.abs(x - 12) < 0.01 && Math.abs(y - 14) < 0.01) return;               // desktop title
          if (Math.abs(x - 12) < 0.01 && y >= HL - 12.5) { captured = s; return; }      // desktop caption
          if (!keep) return;
          const w = t.measureText(s).width, al = t.textAlign;
          const left = al === "center" ? x - w / 2 : al === "right" || al === "end" ? x - w : x;
          const dx = Math.max(2 - left, Math.min(0, WL - 2 - (left + w)));
          t.fillText(s, x + dx, y);
        };
        const v = t[k]; return typeof v === "function" ? v.bind(t) : v;
      },
      set(t, k, v) { t[k] = v; return true; }
    });
    ctx.save(); ctx.beginPath(); ctx.rect(a.x, a.y, a.w, a.h); ctx.clip();
    if (!keep) ctx.globalAlpha = 0;
    ctx.translate(a.x, a.y - BAND * K); ctx.scale(K, K);
    try { api.drawDiagram(proxy, WL, HL, api.art, DARK_TOKENS, st, snap, cache); } catch (e) { /* the card keeps its title rather than breaking the session */ }
    ctx.restore();
  };
  const titleBottom = 24 + tl.length * 64;
  if (legend === null) { run(area(titleBottom + 12, H - 140), false); legend = captured || ""; }
  const ll = legend ? L.wrap(legend, inner, L.MIN_TEXT, m) : [];
  const legendTop = H - 20 - ll.length * 64;
  run(area(titleBottom + 12, legendTop - 12), true);
  ctx.textAlign = "left"; ctx.textBaseline = "middle";
  ctx.font = font(L.MIN_TEXT); ctx.fillStyle = COL.glow; tl.forEach((ln, i) => ctx.fillText(ln, 28, 24 + 32 + i * 64));
  ctx.font = font(L.MIN_TEXT, 600); ctx.fillStyle = COL.dim; ll.forEach((ln, i) => ctx.fillText(ln, 28, legendTop + 32 + i * 64));
  ctx.strokeStyle = COL.line; ctx.lineWidth = 3; rr(ctx, { x: 1.5, y: 1.5, w: W - 3, h: H - 3 }, 24); ctx.stroke();
}
