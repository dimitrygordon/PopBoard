// Ripple Tank view, drawn in code (no art delivered): a grayscale water height map at grid
// resolution, scaled up with smoothing, then thin ink outlines for the tank, walls and dippers.
// One muted accent: on crests normally, on the nodal lines when that view is on.
// The per-cell painter lives in rt-paint.js (shared with the headset sheet).
import { palettes, paintField as paintPixels } from "./rt-paint.js?v=20261212b";
export const CAPTION_GAP = 12;
export const ASPECT = 0.7; // tank short side / long side

export { palettes };

export function createScene(canvas) {
  const ctx = canvas.getContext("2d");
  const off = document.createElement("canvas"), octx = off.getContext("2d");
  let img = null, dpr = 1, pal = palettes("dark");
  const view = { x: 0, y: 0, w: 100, h: 70, L: 40, H: 28, scale: 1 };
  function resize() { dpr = Math.min(2, devicePixelRatio || 1); canvas.width = Math.round(canvas.clientWidth * dpr); canvas.height = Math.round(canvas.clientHeight * dpr); }
  // Fit the tank in a box at a fixed shape, so the grid never has to be rebuilt when the
  // phone sheet moves; leave room for the caption underneath.
  function setBox(b, L, capH, topAlign = false) {
    const bh = b.h - CAPTION_GAP - capH, w = Math.max(80, Math.min(b.w, bh / ASPECT)), h = w * ASPECT;
    Object.assign(view, { x: Math.round(b.x + (b.w - w) / 2), y: Math.round(b.y + (topAlign ? 0 : Math.max(0, (bh - h) / 2))), w: Math.round(w), h: Math.round(h), L, H: L * ASPECT, scale: w / L });
    return view;
  }
  const toScreen = (X, Y) => ({ x: view.x + X * view.scale, y: view.y + Y * view.scale });
  const toSim = (x, y) => ({ X: (x - view.x) / view.scale, Y: (y - view.y) / view.scale });
  const rectScreen = (r) => { const a = toScreen(r.x0, r.y0), b = toScreen(r.x1, r.y1); return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y }; };

  let px = null;
  function paintField(g, gain, nodal, avgRef, behind) {
    const W = g.nx, Hh = g.ny;
    if (!img || img.width !== W || img.height !== Hh) { off.width = W; off.height = Hh; img = octx.createImageData(W, Hh); px = new Uint32Array(img.data.buffer); }
    paintPixels(px, g, pal, gain, nodal, avgRef, behind); // shared with the headset sheet (rt-paint.js)
    octx.putImageData(img, 0, 0);
  }

  function draw(g, st, { gain = 1.6, avgRef = 0, behind = null, walls = [], drag = null, lineX = 1.5 } = {}) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
    paintField(g, gain, st.nodal, avgRef, behind);
    const { x, y, w, h } = view;
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.clip();
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = "low"; ctx.drawImage(off, x, y, w, h);
    // Walls and blocks get crisp ink outlines over the pixel field.
    ctx.lineWidth = 1.5; ctx.strokeStyle = pal.ink; ctx.fillStyle = pal.paper;
    for (const r of walls) { const s = rectScreen(r); ctx.fillRect(s.x, s.y, s.w, s.h); ctx.strokeRect(s.x + 0.75, s.y + 0.75, s.w - 1.5, s.h - 1.5); }
    if (st.line) { // straight dipper: a bar along the near edge
      const a = toScreen(lineX - 0.4, 0.6), b = toScreen(lineX + 0.4, view.H - 0.6), r = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
      ctx.fillStyle = pal.paper; ctx.beginPath(); ctx.roundRect(r.x, r.y, r.w, r.h, 3); ctx.fill(); ctx.stroke();
    }
    st.sources.forEach((p, i) => {
      const s = toScreen(p.x, p.y), r = Math.max(7, 0.55 * view.scale);
      ctx.fillStyle = pal.paper; ctx.beginPath(); ctx.arc(s.x, s.y, r, 0, Math.PI * 2); ctx.fill(); ctx.lineWidth = drag === i ? 2.5 : 1.5; ctx.strokeStyle = drag === i ? pal.accent : pal.ink; ctx.stroke();
      ctx.fillStyle = pal.ink; ctx.beginPath(); ctx.arc(s.x, s.y, r * 0.3, 0, Math.PI * 2); ctx.fill();
    });
    ctx.restore();
    ctx.lineWidth = 1.5; ctx.strokeStyle = pal.ink; ctx.beginPath(); ctx.roundRect(x + 0.75, y + 0.75, w - 1.5, h - 1.5, 10); ctx.stroke();
  }
  return { resize, setBox, draw, toScreen, toSim, view, setTheme(t) { pal = palettes(t); }, get pal() { return pal; } };
}
