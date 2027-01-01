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

export function textBoxFromDraw(ctx, text, x, y, maxWidth) {
  const raw = String(text);
  const measured = ctx.measureText(raw).width;
  const width = maxWidth != null && Number.isFinite(maxWidth) && maxWidth > 0
    ? Math.min(measured, maxWidth)
    : measured;
  const fontPx = fontPxFromCss(ctx.font) * contextScale(ctx);
  const align = ctx.textAlign || "left";
  const baseline = ctx.textBaseline || "alphabetic";
  let left = x;
  if (align === "center") left = x - width / 2;
  else if (align === "right" || align === "end") left = x - width;
  let top = y - fontPx;
  if (baseline === "middle") top = y - fontPx / 2;
  else if (baseline === "top" || baseline === "hanging") top = y;
  else if (baseline === "bottom" || baseline === "ideographic") top = y - fontPx;
  return {
    text: raw,
    x,
    y,
    width,
    measured,
    height: fontPx,
    left,
    top,
    right: left + width,
    bottom: top + fontPx,
    align,
    baseline,
  };
}

export function boxesOverlap(a, b, pad = 0.5) {
  return a.left < b.right - pad && a.right > b.left + pad && a.top < b.bottom - pad && a.bottom > b.top + pad;
}

export function boxFitsCell(box, cell, pad = 1) {
  return box.left >= cell.x - pad
    && box.top >= cell.y - pad
    && box.right <= cell.x + cell.w + pad
    && box.bottom <= cell.y + cell.h + pad
    && box.measured <= cell.w + pad;
}

export function registerCell(ctx, cell) {
  const meter = ctx.__textMeter || instrumentFillText(ctx);
  meter.cells.push({
    id: cell.id || "",
    x: cell.x,
    y: cell.y,
    w: cell.w,
    h: cell.h,
    role: cell.role || "cell",
  });
  return meter;
}

export function instrumentFillText(ctx) {
  if (ctx.__fillTextInstrumented) return ctx.__textMeter;
  const meter = { minDrawnPx: Infinity, draws: [], cells: [] };
  const orig = ctx.fillText.bind(ctx);
  ctx.fillText = function fillTextMeasured(text, x, y, maxWidth) {
    const squeezed = arguments.length > 3 ? maxWidth : undefined;
    const drawn = drawnCanvasPx(ctx, text, squeezed);
    const box = textBoxFromDraw(ctx, text, x, y, squeezed);
    meter.minDrawnPx = Math.min(meter.minDrawnPx, drawn);
    meter.draws.push({
      text: String(text),
      drawnPx: drawn,
      font: ctx.font,
      maxWidth: squeezed == null ? null : squeezed,
      ...box,
    });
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
  meter.cells = [];
  return meter;
}

export function panelTextLayoutReport(ctx) {
  const meter = ctx.__textMeter || { draws: [], cells: [] };
  const draws = meter.draws || [];
  const cells = meter.cells || [];
  const overflow = [];
  const missingCell = [];
  for (const draw of draws) {
    const cell = cells.find((c) => boxFitsCell(draw, c, 2));
    if (!cell) missingCell.push(draw.text);
    else if (draw.measured > cell.w + 1) overflow.push(draw.text);
  }
  const overlaps = [];
  for (let i = 0; i < draws.length; i++) {
    for (let j = i + 1; j < draws.length; j++) {
      if (boxesOverlap(draws[i], draws[j])) overlaps.push([draws[i].text, draws[j].text]);
    }
  }
  return { draws: draws.length, cells: cells.length, overflow, missingCell, overlaps };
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
