// Runtime fillText metrics for Quest 3S effective pixels.
// effective px = drawn canvas px x (panel world width m x 1204.7) / canvas width.

export const PX_PER_M = 1204.7;
export const MIN_EFFECTIVE_PX = 56;

export function parseFontPx(font) {
  const m = /(\d+(?:\.\d+)?)px/.exec(String(font || ""));
  return m ? Number(m[1]) : 0;
}

export function contextScale(ctx) {
  if (!ctx || typeof ctx.getTransform !== "function") return 1;
  const t = ctx.getTransform();
  if (!t) return 1;
  const sx = Math.hypot(Number(t.a) || 0, Number(t.b) || 0);
  const sy = Math.hypot(Number(t.c) || 0, Number(t.d) || 0);
  const s = Math.min(sx || 1, sy || 1);
  return s > 0 ? s : 1;
}

export function drawnCanvasPx(ctx, text, maxWidth) {
  const fontPx = parseFontPx(ctx && ctx.font);
  let drawn = fontPx * contextScale(ctx);
  if (maxWidth != null && Number.isFinite(Number(maxWidth)) && ctx && typeof ctx.measureText === "function") {
    const width = ctx.measureText(String(text == null ? "" : text)).width;
    const limit = Number(maxWidth);
    if (width > limit && width > 0) drawn *= limit / width;
  }
  return drawn;
}

export function effectivePx(drawnPx, worldWidthM, canvasWidth) {
  const w = Number(canvasWidth) || 1;
  return Number(drawnPx) * (Number(worldWidthM) * PX_PER_M) / w;
}

export function meshWorldWidth(mesh) {
  if (!mesh) return 0;
  if (typeof mesh.updateWorldMatrix === "function") mesh.updateWorldMatrix(true, false);
  const sx = mesh.scale ? Math.abs(mesh.scale.x) : 1;
  const geo = mesh.geometry;
  const params = geo && geo.parameters;
  if (params && Number.isFinite(params.width)) return params.width * sx;
  if (geo && typeof geo.computeBoundingBox === "function") {
    geo.computeBoundingBox();
    const box = geo.boundingBox;
    if (box) return (box.max.x - box.min.x) * sx;
  }
  return 0;
}

export function createFillTextProbe() {
  const draws = [];
  function wrap(ctx) {
    if (!ctx || ctx.__vrFillTextWrapped) return ctx;
    const orig = ctx.fillText.bind(ctx);
    ctx.fillText = function fillTextInstrumented(text, x, y, maxWidth) {
      const label = String(text == null ? "" : text);
      draws.push({
        text: label,
        drawnPx: drawnCanvasPx(ctx, text, arguments.length > 3 ? maxWidth : undefined),
        font: ctx.font,
        x, y,
        width: typeof ctx.measureText === "function" ? ctx.measureText(label).width : 0,
        textAlign: ctx.textAlign,
        textBaseline: ctx.textBaseline,
        squeezed: arguments.length > 3 && maxWidth != null,
      });
      if (arguments.length > 3) return orig(text, x, y, maxWidth);
      return orig(text, x, y);
    };
    ctx.__vrFillTextWrapped = true;
    return ctx;
  }
  function reset() {
    draws.length = 0;
  }
  function snapshot(worldWidthM, canvasWidth) {
    const rows = draws.map((d) => ({
      ...d,
      effectivePx: effectivePx(d.drawnPx, worldWidthM, canvasWidth),
    }));
    const minEffectivePx = rows.length ? Math.min(...rows.map((r) => r.effectivePx)) : 0;
    const minDraw = rows.reduce((best, row) => (!best || row.effectivePx < best.effectivePx ? row : best), null);
    return { draws: rows, minEffectivePx, minText: minDraw && minDraw.text, count: rows.length };
  }
  return { draws, wrap, reset, snapshot };
}

export function recordingCanvas(width, height) {
  const draws = [];
  const ctx = {
    font: "700 16px Inter, system-ui, sans-serif",
    textAlign: "left",
    textBaseline: "alphabetic",
    fillStyle: "#fff",
    strokeStyle: "#fff",
    lineWidth: 1,
    canvas: null,
    save() {},
    restore() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    arcTo() {},
    rect() {},
    clip() {},
    clearRect() {},
    fill() {},
    stroke() {},
    fillRect() {},
    strokeRect() {},
    translate() {},
    scale() {},
    setTransform() {},
    getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    measureText(text) {
      const px = parseFontPx(this.font) || 16;
      return { width: String(text || "").length * px * 0.56 };
    },
    fillText(text, x, y, maxWidth) {
      const label = String(text == null ? "" : text);
      draws.push({
        text: label,
        drawnPx: drawnCanvasPx(this, text, arguments.length > 3 ? maxWidth : undefined),
        font: this.font,
        x, y,
        width: this.measureText(label).width,
        textAlign: this.textAlign,
        textBaseline: this.textBaseline,
      });
    },
  };
  const canvas = {
    width,
    height,
    getContext() { return ctx; },
  };
  ctx.canvas = canvas;
  return { canvas, ctx, draws };
}
