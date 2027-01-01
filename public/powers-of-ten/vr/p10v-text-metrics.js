// Runtime VR text metrics for Powers of Ten. Effective px uses 1204.7 px/m.

export const VR_PX_PER_M = 1204.7;

export function fontPxFromFont(font) {
  const m = String(font || "").match(/(\d+(?:\.\d+)?)px/);
  return m ? Number(m[1]) : 0;
}

export function contextScale(ctx) {
  if (!ctx || typeof ctx.getTransform !== "function") return 1;
  const t = ctx.getTransform();
  const sx = Math.hypot(t.a, t.b);
  const sy = Math.hypot(t.c, t.d);
  const scale = Math.min(sx || 1, sy || 1);
  return scale > 0 ? scale : 1;
}

export function drawnCanvasPx(ctx, text, maxWidth) {
  const fontPx = fontPxFromFont(ctx && ctx.font);
  let drawn = fontPx * contextScale(ctx);
  if (maxWidth != null && Number.isFinite(Number(maxWidth)) && Number(maxWidth) > 0 && ctx && typeof ctx.measureText === "function") {
    const measured = ctx.measureText(String(text)).width;
    if (measured > Number(maxWidth)) drawn *= Number(maxWidth) / measured;
  }
  return drawn;
}

export function effectivePx(drawnPx, worldWidthM, canvasWidthPx) {
  if (!(canvasWidthPx > 0) || !(worldWidthM > 0)) return 0;
  return drawnPx * (worldWidthM * VR_PX_PER_M) / canvasWidthPx;
}

export function meshWorldWidth(mesh) {
  if (!mesh) return 0;
  if (typeof mesh.updateWorldMatrix === "function") mesh.updateWorldMatrix(true, false);
  const els = mesh.matrixWorld && mesh.matrixWorld.elements;
  const scaleX = els ? Math.hypot(els[0], els[1], els[2]) : ((mesh.scale && mesh.scale.x) || 1);
  const geoW = mesh.geometry && mesh.geometry.parameters && mesh.geometry.parameters.width;
  return geoW ? geoW * scaleX : 0;
}

export function installFillTextProbe() {
  const g = globalThis;
  if (g.__popboardFillTextProbe) return g.__popboardFillTextProbe;
  const draws = [];
  const proto = g.CanvasRenderingContext2D && g.CanvasRenderingContext2D.prototype;
  if (proto && !proto.__popboardFillTextWrapped) {
    const orig = proto.fillText;
    proto.fillText = function fillTextProbe(text, x, y, maxWidth) {
      try {
        const canvas = this.canvas;
        draws.push({
          canvas,
          text: String(text),
          drawnPx: drawnCanvasPx(this, String(text), arguments.length >= 4 ? maxWidth : undefined),
          canvasWidth: canvas ? canvas.width : 0,
          canvasHeight: canvas ? canvas.height : 0,
        });
        if (draws.length > 4000) draws.splice(0, draws.length - 4000);
      } catch {
        /* Probe must never interrupt drawing. */
      }
      if (arguments.length >= 4) return orig.call(this, text, x, y, maxWidth);
      return orig.call(this, text, x, y);
    };
    proto.__popboardFillTextWrapped = true;
  }
  const probe = {
    draws,
    reset() { draws.length = 0; },
    report(panels) {
      return (panels || []).map((panel) => {
        const canvas = panel.canvas;
        const worldWidth = panel.worldWidth != null ? panel.worldWidth : meshWorldWidth(panel.mesh);
        const canvasWidth = canvas ? canvas.width : panel.canvasWidth;
        let min = Infinity;
        let minText = "";
        let count = 0;
        for (const d of draws) {
          if (canvas && d.canvas !== canvas) continue;
          if (!canvas && panel.canvasWidth && d.canvasWidth !== panel.canvasWidth) continue;
          if (!String(d.text).trim()) continue;
          count += 1;
          const eff = effectivePx(d.drawnPx, worldWidth, canvasWidth);
          if (eff < min) {
            min = eff;
            minText = d.text;
          }
        }
        return {
          id: panel.id,
          worldWidth,
          canvasWidth,
          draws: count,
          minEffectivePx: count ? min : null,
          minText,
        };
      });
    },
  };
  g.__popboardFillTextProbe = probe;
  return probe;
}
