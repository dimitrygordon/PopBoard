// Runtime fillText meter: drawn canvas px after ctx scale and maxWidth squeeze.

export const KIT_PX_PER_M = 1204.7;

export function fontPxFromCss(font) {
  const m = String(font || "").match(/(\d+(?:\.\d+)?)px/);
  return m ? Number(m[1]) : 0;
}

export function contextScale(ctx) {
  if (typeof ctx.getTransform === "function") {
    const t = ctx.getTransform();
    const sx = Math.hypot(t.a, t.b);
    const sy = Math.hypot(t.c, t.d);
    return Math.min(sx || 1, sy || 1);
  }
  return 1;
}

export function drawnCanvasPx(ctx, text, maxWidth) {
  let px = fontPxFromCss(ctx.font) * contextScale(ctx);
  if (maxWidth != null && Number.isFinite(maxWidth) && maxWidth > 0) {
    const width = ctx.measureText(String(text)).width;
    if (width > maxWidth) px *= maxWidth / width;
  }
  return px;
}

export function effectivePx(drawnPx, worldWidthM, canvasWidthPx) {
  if (!canvasWidthPx) return 0;
  return drawnPx * (worldWidthM * KIT_PX_PER_M) / canvasWidthPx;
}

export function instrumentFillText(ctx) {
  if (ctx.__fillTextInstrumented) return ctx.__textMeter;
  const meter = { minDrawnPx: Infinity, draws: [] };
  const orig = ctx.fillText.bind(ctx);
  ctx.fillText = function fillTextMeasured(text, x, y, maxWidth) {
    const squeezed = arguments.length > 3 ? maxWidth : undefined;
    const drawn = drawnCanvasPx(ctx, text, squeezed);
    meter.minDrawnPx = Math.min(meter.minDrawnPx, drawn);
    meter.draws.push({ text: String(text), drawnPx: drawn, font: ctx.font, maxWidth: squeezed == null ? null : squeezed });
    if (squeezed == null) return orig(text, x, y);
    return orig(text, x, y, squeezed);
  };
  ctx.__fillTextInstrumented = true;
  ctx.__textMeter = meter;
  return meter;
}

export function resetTextMeter(ctx) {
  const meter = ctx.__textMeter || instrumentFillText(ctx);
  meter.minDrawnPx = Infinity;
  meter.draws = [];
  return meter;
}

export function meshWorldWidthM(THREE, mesh) {
  mesh.updateMatrixWorld(true);
  const scale = new THREE.Vector3();
  mesh.getWorldScale(scale);
  const localW = mesh.geometry && mesh.geometry.parameters ? mesh.geometry.parameters.width : 0;
  return localW * scale.x;
}

export function panelEffectiveReport(THREE, panel) {
  const meter = panel.ctx.__textMeter;
  const minDrawnPx = meter && Number.isFinite(meter.minDrawnPx) ? meter.minDrawnPx : 0;
  const worldWidthM = meshWorldWidthM(THREE, panel.mesh);
  const canvasWidthPx = panel.canvas.width;
  return {
    minDrawnPx,
    worldWidthM,
    canvasWidthPx,
    minEffectivePx: effectivePx(minDrawnPx, worldWidthM, canvasWidthPx),
    draws: meter ? meter.draws.length : 0,
  };
}
