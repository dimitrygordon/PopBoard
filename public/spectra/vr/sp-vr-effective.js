// Runtime effective pixel meter for ?xrsim=1. Not shipped as UI.

export const PX_PER_M = 1204.7;
export const MIN_EFFECTIVE_PX = 56;

export function fontPxFromCss(font) {
  const match = String(font || "").match(/([0-9.]+)px/);
  return match ? Number(match[1]) : 0;
}

export function drawnFontPx(ctx, text, maxWidth) {
  const matrix = ctx.getTransform ? ctx.getTransform() : { a: 1, b: 0 };
  const scale = Math.hypot(matrix.a, matrix.b) || 1;
  let drawn = fontPxFromCss(ctx.font) * scale;
  if (maxWidth != null && Number(maxWidth) > 0) {
    const width = ctx.measureText(String(text)).width * scale;
    if (width > Number(maxWidth)) drawn *= Number(maxWidth) / width;
  }
  return drawn;
}

export function effectivePx(drawnPx, worldWidthM, canvasWidth) {
  if (!canvasWidth) return 0;
  return drawnPx * (worldWidthM * PX_PER_M) / canvasWidth;
}

export function panelWorldWidth(mesh) {
  const local = mesh.geometry && mesh.geometry.parameters ? mesh.geometry.parameters.width : 0;
  return local * (mesh.scale ? mesh.scale.x : 1);
}

export function instrumentPanel(panel, name, worldWidthM) {
  const ctx = panel.ctx;
  const original = ctx.fillText.bind(ctx);
  panel.samples = [];
  panel.worldWidthM = worldWidthM;
  ctx.fillText = (text, x, y, maxWidth) => {
    const label = String(text ?? "");
    if (label.trim()) {
      const drawn = drawnFontPx(ctx, label, maxWidth);
      const widthM = panel.worldWidthM != null ? panel.worldWidthM : panelWorldWidth(panel.mesh);
      panel.samples.push({
        panel: name,
        text: label,
        drawn,
        effective: effectivePx(drawn, widthM, panel.canvas.width),
      });
    }
    if (maxWidth == null) return original(text, x, y);
    return original(text, x, y, maxWidth);
  };
  return panel;
}

export function summarizePanel(panel, name) {
  const samples = panel.samples || [];
  let min = Infinity;
  let worst = null;
  for (const sample of samples) {
    if (sample.effective < min) {
      min = sample.effective;
      worst = sample;
    }
  }
  return {
    panel: name,
    minEffectivePx: samples.length ? min : 0,
    worstText: worst ? worst.text : "",
    samples: samples.length,
    worldWidthM: panel.worldWidthM != null ? panel.worldWidthM : panelWorldWidth(panel.mesh),
    canvasWidth: panel.canvas.width,
    canvasHeight: panel.canvas.height,
  };
}
