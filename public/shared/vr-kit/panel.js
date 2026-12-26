// World-space CanvasTexture HUD and console panel helper for Quest 3S.
// Enforces classroom legibility floors: text >= 56 px, interactive buttons >= 112 px.

import { VR_HUD_PALETTE, VR_BUTTON_STATES } from "./palette.js";

export const MIN_FONT_PX = 56;
export const MIN_BUTTON_PX = 112;
export const DEFAULT_PANEL_WIDTH = 1024;
export const DEFAULT_PANEL_HEIGHT = 768;
export const DEFAULT_PADDING = 48;
export const DEFAULT_GAP = 20;
export const BUTTON_PAD_X = 20;
export const PANEL_CORNER_PX = 44;
export const BUTTON_CORNER_PX = 24;

function fontString(weight, px, stack) {
  return weight + " " + clampFontPx(px) + "px " + stack;
}

/**
 * Lay out text inside maxW without ever drawing outside it.
 * Tries the base size, then a 2-line word wrap when allowWrap is true, then shrinks
 * down to MIN_FONT_PX, and finally hard-clips the glyphs to maxW. Never uses ellipsis.
 * Returns { lines, fontPx, clipped }.
 */
export function fitTextLines(ctx, text, maxW, baseFontPx, { weight = 600, stack = "sans-serif", allowWrap = true, maxLines = 2 } = {}) {
  const str = String(text === undefined || text === null ? "" : text);
  let px = clampFontPx(baseFontPx);
  const widthAt = (size, t) => {
    ctx.font = fontString(weight, size, stack);
    return ctx.measureText(t).width;
  };
  if (!(maxW > 0) || !str) return { lines: [str], fontPx: px, clipped: false };
  if (widthAt(px, str) <= maxW) return { lines: [str], fontPx: px, clipped: false };

  const wrap = (size) => {
    const words = str.split(/\s+/).filter(Boolean);
    if (words.length < 2) return null;
    const lines = [];
    let cur = "";
    for (const w of words) {
      const trial = cur ? cur + " " + w : w;
      if (!cur || widthAt(size, trial) <= maxW) cur = trial;
      else {
        lines.push(cur);
        cur = w;
      }
    }
    if (cur) lines.push(cur);
    if (lines.length > maxLines) return null;
    if (lines.some((l) => widthAt(size, l) > maxW)) return null;
    return lines;
  };

  if (allowWrap) {
    const lines = wrap(px);
    if (lines) return { lines, fontPx: px, clipped: false };
  }

  // Shrink toward the floor (never below MIN_FONT_PX).
  if (px > MIN_FONT_PX) {
    const full = widthAt(px, str);
    const shrunk = Math.max(MIN_FONT_PX, Math.floor((px * maxW) / full));
    if (widthAt(shrunk, str) <= maxW) return { lines: [str], fontPx: shrunk, clipped: false };
    if (allowWrap) {
      const lines = wrap(shrunk);
      if (lines) return { lines, fontPx: shrunk, clipped: false };
    }
    px = shrunk;
  }
  return { lines: [str], fontPx: px, clipped: true };
}

/**
 * Draw text fitted to maxW around anchor x, vertically centered on y.
 * align is left, center or right. Clamps the font to MIN_FONT_PX.
 */
export function drawFittedText(ctx, text, x, y, maxW, baseFontPx, opts = {}) {
  const { weight = 600, stack = "sans-serif", align = "left", allowWrap = true, lineHeight = 1.12 } = opts;
  const fit = fitTextLines(ctx, text, maxW, baseFontPx, { weight, stack, allowWrap });
  ctx.font = fontString(weight, fit.fontPx, stack);
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  const n = fit.lines.length;
  const lh = fit.fontPx * lineHeight;
  const left = align === "left" ? x : align === "right" ? x - maxW : x - maxW / 2;
  fit.lines.forEach((line, i) => {
    const ly = y + (i - (n - 1) / 2) * lh;
    if (fit.clipped && maxW > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(left, ly - fit.fontPx, Math.max(0, maxW), fit.fontPx * 2);
      ctx.clip();
      ctx.fillText(line, x, ly);
      ctx.restore();
    } else {
      ctx.fillText(line, x, ly);
    }
  });
  return fit;
}

/** Clamp any font size to the Quest 3S legibility floor (>= 56 px). */
export function clampFontPx(px) {
  const n = Number(px);
  return Math.max(MIN_FONT_PX, Number.isFinite(n) ? n : MIN_FONT_PX);
}

/** Clamp interactive button dimensions to the Quest 3S hit-target floor (>= 112 px). */
export function clampButtonSize(width, height) {
  const w = Number(width);
  const h = Number(height);
  return {
    width: Math.max(MIN_BUTTON_PX, Number.isFinite(w) ? w : MIN_BUTTON_PX),
    height: Math.max(MIN_BUTTON_PX, Number.isFinite(h) ? h : MIN_BUTTON_PX),
  };
}

/** Convert Three.js PlaneGeometry UV (u in [0,1], v=1 at top) to 2D canvas coordinates. */
export function uvToCanvasCoords(u, v, width, height) {
  return {
    x: u * width,
    y: (1 - v) * height,
  };
}

/** PopBoard squircle corner (superellipse) approximated with bezier curves. */
function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  const k = radius * 0.72;
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.bezierCurveTo(x + w - radius + k, y, x + w, y + radius - k, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.bezierCurveTo(x + w, y + h - radius + k, x + w - radius + k, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.bezierCurveTo(x + radius - k, y + h, x, y + h - radius + k, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.bezierCurveTo(x, y + radius - k, x + radius - k, y, x + radius, y);
  ctx.closePath();
}

/**
 * Create a world-space CanvasTexture panel with automatic layout, enforced Quest 3S
 * legibility floors, UV hit-testing, and clean disposal.
 */
export function createVRPanel({
  title = "",
  width = DEFAULT_PANEL_WIDTH,
  height = DEFAULT_PANEL_HEIGHT,
  worldWidth = 0.85,
  padding = DEFAULT_PADDING,
  gap = DEFAULT_GAP,
  fontPx = MIN_FONT_PX,
  titleFontPx = 68,
  buttonHeight = MIN_BUTTON_PX,
  columns = 2,
  readouts = [],
  buttons = [],
  palette = VR_HUD_PALETTE,
  canvas = null,
  THREE = null,
} = {}) {
  const safeFontPx = clampFontPx(fontPx);
  const safeTitleFontPx = clampFontPx(titleFontPx);
  const safeButtonHeight = Math.max(MIN_BUTTON_PX, Number(buttonHeight) || MIN_BUTTON_PX);
  const cols = Math.max(1, Math.floor(columns) || 1);

  let currentTitle = String(title);
  let currentReadouts = readouts.map((r) => ({ ...r }));
  let currentButtons = buttons.map((b) => ({ ...b }));
  let hoverId = null;
  let pressedId = null;
  let dirty = true;
  const baseHeight = height;
  let canvasHeight = height;

  let targetCanvas = canvas;
  if (!targetCanvas && THREE && typeof globalThis.document !== "undefined") {
    targetCanvas = globalThis.document.createElement("canvas");
  }
  if (targetCanvas) {
    targetCanvas.width = width;
    targetCanvas.height = height;
  }

  let texture = null;
  let mesh = null;
  if (THREE && targetCanvas) {
    texture = new THREE.CanvasTexture(targetCanvas);
    texture.generateMipmaps = false;
    texture.minFilter = THREE.LinearFilter;
    texture.magFilter = THREE.LinearFilter;
    if ("SRGBColorSpace" in THREE) {
      texture.colorSpace = THREE.SRGBColorSpace;
    }
    const worldHeight = worldWidth * (height / width);
    const geo = new THREE.PlaneGeometry(worldWidth, worldHeight);
    const mat = new THREE.MeshBasicMaterial({ map: texture, transparent: true });
    mesh = new THREE.Mesh(geo, mat);
  }

  function computeLayout() {
    const innerW = width - padding * 2;
    let cursorY = padding;

    const titleRect = currentTitle
      ? { x: padding, y: cursorY, width: innerW, height: Math.ceil(safeTitleFontPx * 1.25) }
      : null;
    if (titleRect) {
      cursorY += titleRect.height + gap;
    }

    const readoutRowH = Math.ceil(safeFontPx * 1.3);
    const readoutRects = currentReadouts.map((row) => {
      const rect = {
        id: row.id || row.label,
        label: String(row.label || ""),
        value: String(row.value !== undefined ? row.value : ""),
        color: row.color || palette.textPrimary,
        x: padding,
        y: cursorY,
        width: innerW,
        height: readoutRowH,
      };
      cursorY += readoutRowH + Math.floor(gap * 0.6);
      return rect;
    });

    if (readoutRects.length && currentButtons.length) {
      cursorY += Math.floor(gap * 0.5);
    }

    const colW = Math.max(MIN_BUTTON_PX, Math.floor((innerW - gap * (cols - 1)) / cols));
    const buttonRects = [];
    let col = 0;
    let rowY = cursorY;
    let rowMaxH = safeButtonHeight;

    for (const btn of currentButtons) {
      const span = Math.max(1, Math.min(cols, Math.floor(btn.colSpan || 1)));
      if (col + span > cols) {
        col = 0;
        rowY += rowMaxH + gap;
        rowMaxH = safeButtonHeight;
      }

      const defaultW = span * colW + (span - 1) * gap;
      const clamped = clampButtonSize(
        btn.width !== undefined ? btn.width : defaultW,
        btn.height !== undefined ? btn.height : safeButtonHeight
      );

      const x = btn.x !== undefined ? btn.x : padding + col * (colW + gap);
      const y = btn.y !== undefined ? btn.y : rowY;

      buttonRects.push({
        id: btn.id,
        label: String(btn.label || btn.id || ""),
        active: !!btn.active,
        disabled: !!btn.disabled,
        danger: !!(btn.danger || btn.destructive || btn.variant === "danger"),
        x,
        y,
        width: clamped.width,
        height: clamped.height,
      });

      rowMaxH = Math.max(rowMaxH, clamped.height);
      col += span;
      if (col >= cols) {
        col = 0;
        rowY += rowMaxH + gap;
        rowMaxH = safeButtonHeight;
      }
    }

    let contentBottom = cursorY;
    if (buttonRects.length) {
      for (const b of buttonRects) contentBottom = Math.max(contentBottom, b.y + b.height);
    }
    if (readoutRects.length) {
      const last = readoutRects[readoutRects.length - 1];
      contentBottom = Math.max(contentBottom, last.y + last.height);
    }
    if (titleRect) contentBottom = Math.max(contentBottom, titleRect.y + titleRect.height);

    return {
      width,
      height: canvasHeight,
      contentBottom,
      fontPx: safeFontPx,
      titleFontPx: safeTitleFontPx,
      minFontPx: MIN_FONT_PX,
      minButtonPx: MIN_BUTTON_PX,
      titleRect,
      readouts: readoutRects,
      buttons: buttonRects,
    };
  }

  let layout = computeLayout();
  fitCanvasHeight();

  /** Grow the canvas (never below the requested height) so bottom rows are not clipped. */
  function fitCanvasHeight() {
    const needed = Math.ceil(layout.contentBottom + padding);
    const next = Math.max(baseHeight, needed);
    if (next === canvasHeight) return;
    canvasHeight = next;
    if (targetCanvas) targetCanvas.height = canvasHeight;
    if (mesh && mesh.geometry && THREE && typeof THREE.PlaneGeometry === "function") {
      const params = mesh.geometry.parameters;
      const ww = params && params.width ? params.width : worldWidth;
      const oldGeo = mesh.geometry;
      mesh.geometry = new THREE.PlaneGeometry(ww, ww * (canvasHeight / width));
      if (oldGeo && typeof oldGeo.dispose === "function") oldGeo.dispose();
    }
    layout = computeLayout();
  }

  function refreshLayout() {
    layout = computeLayout();
    fitCanvasHeight();
    dirty = true;
  }

  function setTitle(nextTitle) {
    currentTitle = String(nextTitle || "");
    refreshLayout();
  }

  function setReadouts(nextReadouts) {
    currentReadouts = (nextReadouts || []).map((r) => ({ ...r }));
    refreshLayout();
  }

  function setButtons(nextButtons) {
    currentButtons = (nextButtons || []).map((b) => ({ ...b }));
    refreshLayout();
  }

  function setButtonState(id, patch = {}) {
    let changed = false;
    for (const btn of currentButtons) {
      if (btn.id === id) {
        if ("active" in patch) btn.active = !!patch.active;
        if ("disabled" in patch) btn.disabled = !!patch.disabled;
        if ("label" in patch) btn.label = String(patch.label);
        changed = true;
      }
    }
    if (changed) refreshLayout();
    return changed;
  }

  /** Mark a button as pressed (pressed style, scale 0.97). Pass null to clear. */
  function setPressed(id) {
    const next = id || null;
    if (next !== pressedId) {
      pressedId = next;
      dirty = true;
    }
  }

  function setHover(id) {
    const next = id || null;
    if (next !== hoverId) {
      hoverId = next;
      dirty = true;
    }
  }

  function hitTestCanvas(x, y) {
    for (const btn of layout.buttons) {
      if (btn.disabled) continue;
      if (x >= btn.x && x <= btn.x + btn.width && y >= btn.y && y <= btn.y + btn.height) {
        return { id: btn.id, label: btn.label, active: btn.active, rect: btn };
      }
    }
    return null;
  }

  function hitTestUV(u, v) {
    if (u < 0 || u > 1 || v < 0 || v > 1) return null;
    const { x, y } = uvToCanvasCoords(u, v, width, canvasHeight);
    return hitTestCanvas(x, y);
  }

  function render() {
    if (!targetCanvas || typeof targetCanvas.getContext !== "function") {
      dirty = false;
      return { rendered: false, dirty: false };
    }
    const ctx = targetCanvas.getContext("2d");
    if (!ctx) {
      dirty = false;
      return { rendered: false, dirty: false };
    }

    const fontStack = "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    const P = palette || VR_HUD_PALETTE;
    ctx.clearRect(0, 0, width, canvasHeight);

    // Panel backdrop and border
    drawRoundedRect(ctx, 4, 4, width - 8, canvasHeight - 8, PANEL_CORNER_PX);
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = P.panelBorder;
    ctx.stroke();

    // Title
    if (layout.titleRect) {
      ctx.fillStyle = P.textPrimary;
      drawFittedText(
        ctx,
        currentTitle,
        layout.titleRect.x,
        layout.titleRect.y + layout.titleRect.height / 2,
        layout.titleRect.width,
        layout.titleFontPx,
        { weight: 700, stack: fontStack, align: "left", allowWrap: false }
      );
    }

    // Readout rows: value measured first (capped at 48% of row width), label gets the rest.
    for (const row of layout.readouts) {
      const midY = row.y + row.height / 2;
      ctx.font = fontString(600, layout.fontPx, fontStack);
      const rawValW = ctx.measureText(row.value).width;
      const valW = Math.min(rawValW, row.width * 0.48);
      const labelW = Math.max(0, row.width - valW - 24);

      ctx.fillStyle = P.textMuted;
      drawFittedText(ctx, row.label, row.x, midY, labelW, layout.fontPx, {
        weight: 600,
        stack: fontStack,
        align: "left",
        allowWrap: false,
      });

      ctx.fillStyle = row.color;
      drawFittedText(ctx, row.value, row.x + row.width, midY, Math.max(valW, 1), layout.fontPx, {
        weight: 600,
        stack: fontStack,
        align: "right",
        allowWrap: false,
      });
    }

    // Buttons
    for (const btn of layout.buttons) {
      const isHover = hoverId === btn.id && !btn.disabled;
      const isPressed = pressedId === btn.id && !btn.disabled;
      let state = VR_BUTTON_STATES.off;
      if (btn.disabled) state = VR_BUTTON_STATES.disabled;
      else if (isPressed) state = VR_BUTTON_STATES.pressed;
      else if (btn.active) state = VR_BUTTON_STATES.active;
      else if (isHover) state = VR_BUTTON_STATES.hover;
      else if (btn.danger) state = VR_BUTTON_STATES.danger;

      let bg = state.fill;
      let fg = state.text;
      let border = state.border;
      // Custom palettes passed by callers still win for the keys they define.
      if (P !== VR_HUD_PALETTE) {
        if (btn.disabled) {
          bg = P.disabledBg || bg;
          fg = P.disabledText || fg;
          border = P.disabledBorder || P.disabledText || border;
        } else if (isPressed) {
          bg = P.pressed || bg;
        } else if (btn.active) {
          bg = P.active || bg;
          fg = P.activeText || fg;
          border = P.focus || border;
        } else if (isHover) {
          bg = P.hover || bg;
          border = P.panelBorder || border;
        } else if (!btn.danger) {
          bg = P.panelSurface || bg;
          fg = P.textPrimary || fg;
          border = P.borderSubtle || border;
        }
      }

      const scale = isPressed ? 0.97 : 1;
      const cx = btn.x + btn.width / 2;
      const cy = btn.y + btn.height / 2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);
      ctx.translate(-cx, -cy);

      drawRoundedRect(ctx, btn.x, btn.y, btn.width, btn.height, BUTTON_CORNER_PX);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = state.borderPx;
      ctx.strokeStyle = border;
      ctx.stroke();

      ctx.fillStyle = fg;
      const maxW = Math.max(1, btn.width - BUTTON_PAD_X * 2);
      const allowWrap = btn.height >= layout.fontPx * 2.15;
      const fit = drawFittedText(ctx, btn.label, cx, cy, maxW, layout.fontPx, {
        weight: state.weight,
        stack: fontStack,
        align: "center",
        allowWrap,
      });
      // Selected state also carries a shape cue (underline bar), not color alone.
      if (btn.active && !btn.disabled && fit.lines.length === 1) {
        const barW = Math.min(maxW, btn.width * 0.4);
        ctx.fillStyle = fg;
        ctx.fillRect(cx - barW / 2, btn.y + btn.height - 14, barW, 5);
      }
      ctx.restore();
    }

    if (texture) {
      texture.needsUpdate = true;
    }
    dirty = false;
    return { rendered: true, dirty: false };
  }

  function getLayout() {
    return layout;
  }

  function dispose() {
    if (mesh) {
      mesh.geometry && mesh.geometry.dispose && mesh.geometry.dispose();
      mesh.material && mesh.material.dispose && mesh.material.dispose();
    }
    if (texture) {
      texture.dispose && texture.dispose();
    }
  }

  return {
    canvas: targetCanvas,
    get height() {
      return canvasHeight;
    },
    texture,
    mesh,
    setTitle,
    setReadouts,
    setButtons,
    setButtonState,
    setHover,
    setPressed,
    getLayout,
    hitTestCanvas,
    hitTestUV,
    render,
    dispose,
    get dirty() {
      return dirty;
    },
  };
}
