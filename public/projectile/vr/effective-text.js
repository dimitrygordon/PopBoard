// Runtime fillText probe for the xrsim effective-pixel gate.
// effective px = drawn canvas px * (panel world width m * 1204.7) / canvas width px.

export const EFFECTIVE_PX_PER_M = 1204.7;

function parseFontPx(font) {
  const match = String(font || "").match(/([\d.]+)\s*px/i);
  return match ? Number(match[1]) : 0;
}

export function installEffectiveTextProbe() {
  if (globalThis.__vrEffectiveProbeInstalled) return;
  globalThis.__vrEffectiveProbeInstalled = true;
  const draws = [];
  globalThis.__vrFillDraws = draws;
  const proto = CanvasRenderingContext2D.prototype;
  const original = proto.fillText;
  proto.fillText = function fillText(text, x, y, maxWidth) {
    const raw = String(text ?? "");
    if (raw.trim() && this.canvas) {
      const fontPx = parseFontPx(this.font);
      const matrix = this.getTransform();
      const scaleX = Math.hypot(matrix.a, matrix.b) || 1;
      const scaleY = Math.hypot(matrix.c, matrix.d) || 1;
      let drawn = fontPx * Math.min(scaleX, scaleY);
      const width = this.measureText(raw).width;
      if (maxWidth != null && Number.isFinite(Number(maxWidth)) && width > Number(maxWidth) && width > 0) {
        drawn *= Number(maxWidth) / width;
      }
      const align = this.textAlign || "left";
      let left = Number(x) || 0;
      if (align === "center") left -= width / 2;
      else if (align === "right" || align === "end") left -= width;
      draws.push({
        canvas: this.canvas,
        text: raw,
        fontPx,
        drawn,
        maxWidth: maxWidth == null ? null : Number(maxWidth),
        x: Number(x) || 0,
        y: Number(y) || 0,
        width,
        left,
        right: left + width,
        align,
        fillStyle: String(this.fillStyle || ""),
        canvasWidth: this.canvas.width,
        canvasHeight: this.canvas.height,
      });
      if (draws.length > 6000) draws.splice(0, draws.length - 3000);
    }
    if (maxWidth == null) return original.call(this, text, x, y);
    return original.call(this, text, x, y, maxWidth);
  };
}

function worldWidthOf(mesh) {
  mesh.updateWorldMatrix(true, false);
  const e = mesh.matrixWorld.elements;
  const scaleX = Math.hypot(e[0], e[1], e[2]);
  const geoW = mesh.geometry && mesh.geometry.parameters ? mesh.geometry.parameters.width : 0;
  return geoW * scaleX;
}

export function publishEffectiveText(panels) {
  const draws = globalThis.__vrFillDraws || [];
  const report = [];
  for (const panel of panels) {
    const canvas = panel.canvas || panel.mesh?.material?.map?.image;
    if (!canvas || !panel.mesh) continue;
    const worldWidth = worldWidthOf(panel.mesh);
    const canvasWidth = canvas.width;
    const scale = canvasWidth > 0 ? (worldWidth * EFFECTIVE_PX_PER_M) / canvasWidth : 0;
    const panelDraws = draws.filter((draw) => draw.canvas === canvas);
    const latest = new Map();
    for (const draw of panelDraws) latest.set(draw.text, draw);
    const measured = [...latest.values()].map((draw) => ({
      text: draw.text,
      fontPx: draw.fontPx,
      drawn: draw.drawn,
      effective: draw.drawn * scale,
    }));
    const minEffective = measured.reduce((min, row) => Math.min(min, row.effective), Infinity);
    report.push({
      id: panel.id,
      canvasWidth,
      canvasHeight: canvas.height,
      worldWidth,
      scale,
      minEffective: Number.isFinite(minEffective) ? minEffective : 0,
      labels: measured,
    });
  }
  const snapshot = {
    pxPerM: EFFECTIVE_PX_PER_M,
    panels: report,
    minEffective: report.reduce((min, panel) => Math.min(min, panel.minEffective), Infinity),
  };
  globalThis.__vrEffectiveText = snapshot;
  return snapshot;
}
