// World-space CanvasTexture HUD and console panel helper for Quest 3S.
// Enforces classroom legibility floors: text >= 56 px, interactive buttons >= 112 px.

import { VR_HUD_PALETTE, VR_BUTTON_STATES } from "./palette.js";

export const MIN_FONT_PX = 56;
export const MIN_BUTTON_PX = 112;
export const DEFAULT_PANEL_WIDTH = 1024;
export const DEFAULT_PANEL_HEIGHT = 768;
export const MAX_CANVAS_WIDTH = 2048;
export const MAX_CANVAS_HEIGHT = 2048;
export const DEFAULT_PADDING = 48;
export const DEFAULT_GAP = 20;
export const BUTTON_PAD_X = 20;
export const PANEL_CORNER_PX = 44;
export const BUTTON_CORNER_PX = 24;

function fontString(weight, px, stack) {
  return weight + " " + clampFontPx(px) + "px " + stack;
}

const FONT_STACK = "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
export const WRAP_BUTTON_MIN_PX = 140;

/**
 * Break text into lines that each fit maxW at the given font size. Never shrinks below
 * MIN_FONT_PX and never drops or cuts characters. Words wider than maxW stay whole on
 * their own line and are reported in tooWide so the caller can give them more room.
 * maxLines limits the line count; pass Infinity for unlimited wrapping.
 */
export function wrapWords(ctx, text, maxW, fontPx, { weight = 600, stack = FONT_STACK, maxLines = Infinity } = {}) {
  const str = String(text === undefined || text === null ? "" : text);
  const px = clampFontPx(fontPx);
  ctx.font = fontString(weight, px, stack);
  const w = (t) => ctx.measureText(t).width;
  const words = str.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const word of words) {
    const trial = cur ? cur + " " + word : word;
    if (!cur || w(trial) <= maxW) cur = trial;
    else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur) lines.push(cur);
  if (!lines.length) lines.push("");
  const tooWide = lines.some((l) => w(l) > maxW + 0.01);
  return { lines, fontPx: px, tooWide, overflowLines: lines.length > maxLines };
}

/**
 * Lay out text inside maxW. Kept for callers; it no longer shrinks below the floor and
 * no longer reports clipping as a drawing strategy. Text is wrapped instead.
 */
export function fitTextLines(ctx, text, maxW, baseFontPx, { weight = 600, stack = FONT_STACK, allowWrap = true, maxLines = 2 } = {}) {
  const px = clampFontPx(baseFontPx);
  const str = String(text === undefined || text === null ? "" : text);
  ctx.font = fontString(weight, px, stack);
  if (!(maxW > 0) || !str || ctx.measureText(str).width <= maxW) return { lines: [str], fontPx: px, clipped: false };
  const r = wrapWords(ctx, str, maxW, px, { weight, stack, maxLines: allowWrap ? maxLines : 1 });
  return { lines: r.lines, fontPx: px, clipped: false, tooWide: r.tooWide };
}

/**
 * Draw text fitted to maxW around anchor x, vertically centered on y.
 * align is left, center or right. Clamps the font to MIN_FONT_PX. Never clips glyphs:
 * text wraps onto more lines when needed. Returns the fit result.
 */
export function drawFittedText(ctx, text, x, y, maxW, baseFontPx, opts = {}) {
  const { weight = 600, stack = FONT_STACK, align = "left", allowWrap = true, lineHeight = 1.12, maxLines = Infinity } = opts;
  const px = clampFontPx(baseFontPx);
  const r = allowWrap
    ? wrapWords(ctx, text, maxW, px, { weight, stack, maxLines })
    : { lines: [String(text === undefined || text === null ? "" : text)], fontPx: px };
  ctx.font = fontString(weight, px, stack);
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  const n = r.lines.length;
  const lh = px * lineHeight;
  r.lines.forEach((line, i) => {
    ctx.fillText(line, x, y + (i - (n - 1) / 2) * lh);
  });
  return { lines: r.lines, fontPx: px, clipped: false };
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
  maxWidth = MAX_CANVAS_WIDTH,
  maxHeight = MAX_CANVAS_HEIGHT,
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
  let layoutDirty = true;
  let measuredWithCtx = false;
  const baseHeight = height;
  const safeMaxWidth = Math.max(width, Math.min(4096, Number(maxWidth) || MAX_CANVAS_WIDTH));
  const safeMaxHeight = Math.max(height, Math.min(4096, Number(maxHeight) || MAX_CANVAS_HEIGHT));
  let canvasHeight = height;
  let canvasWidth = width;

  let targetCanvas = canvas;
  let measureCtx = null;
  function getMeasureCtx() {
    if (measureCtx) return measureCtx;
    if (targetCanvas && typeof targetCanvas.getContext === "function") {
      try {
        measureCtx = targetCanvas.getContext("2d");
      } catch {
        measureCtx = null;
      }
    }
    return measureCtx;
  }
  function textWidth(text, weight, px) {
    const ctx = getMeasureCtx();
    if (!ctx || typeof ctx.measureText !== "function") return null;
    ctx.font = fontString(weight, px, FONT_STACK);
    return ctx.measureText(String(text)).width;
  }
  function wrapFor(text, maxW, weight, px) {
    const ctx = getMeasureCtx();
    if (!ctx || typeof ctx.measureText !== "function") return { lines: [String(text || "")], tooWide: false };
    return wrapWords(ctx, text, maxW, px, { weight, stack: FONT_STACK });
  }
  function longestWordWidth(text, weight, px) {
    const words = String(text || "").split(/\s+/).filter(Boolean);
    let m = 0;
    for (const wd of words) {
      const ww = textWidth(wd, weight, px);
      if (ww !== null) m = Math.max(m, ww);
    }
    return m;
  }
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
    const canMeasure = !!getMeasureCtx();

    // Title: wrap onto up to 2 lines (more if still needed), grow the title rect.
    let titleRect = null;
    if (currentTitle) {
      const maxW = innerW;
      const wr = wrapFor(currentTitle, maxW, 700, safeTitleFontPx);
      const n = Math.max(1, wr.lines.length);
      titleRect = {
        x: padding,
        y: cursorY,
        width: innerW,
        height: Math.ceil(safeTitleFontPx * 1.25 + (n - 1) * safeTitleFontPx * 1.12),
        lines: wr.lines,
      };
      cursorY += titleRect.height + gap;
    }

    const lineH = Math.ceil(safeFontPx * 1.3);
    const readoutRects = currentReadouts.map((row) => {
      const label = String(row.label || "");
      const value = String(row.value !== undefined ? row.value : "");
      const rect = {
        id: row.id || row.label,
        label,
        value,
        color: row.color || palette.textPrimary,
        x: padding,
        y: cursorY,
        width: innerW,
        stacked: false,
        labelLines: [label],
        valueLines: [value],
      };
      let rowsUsed = 1;
      if (canMeasure) {
        const lw = textWidth(label, 600, safeFontPx) || 0;
        const vw = textWidth(value, 600, safeFontPx) || 0;
        if (lw + vw + 24 <= innerW || !value || !label) {
          if (lw + vw + 24 > innerW) {
            // Only one of them is present: wrap it across the full row.
            const only = label ? "label" : "value";
            const wr = wrapFor(label || value, innerW, 600, safeFontPx);
            rect[only + "Lines"] = wr.lines;
            rowsUsed = wr.lines.length;
          }
        } else {
          // Stack the value under the label; wrap either if wider than the row.
          rect.stacked = true;
          rect.labelLines = wrapFor(label, innerW, 600, safeFontPx).lines;
          rect.valueLines = wrapFor(value, innerW, 600, safeFontPx).lines;
          rowsUsed = rect.labelLines.length + rect.valueLines.length;
        }
      }
      rect.height = lineH * rowsUsed;
      cursorY += rect.height + Math.floor(gap * 0.6);
      return rect;
    });

    if (readoutRects.length && currentButtons.length) {
      cursorY += Math.floor(gap * 0.5);
    }

    const colW = Math.max(MIN_BUTTON_PX, Math.floor((innerW - gap * (cols - 1)) / cols));
    const spanWidth = (span) => span * colW + (span - 1) * gap;
    const buttonRects = [];
    let col = 0;
    let rowY = cursorY;
    let rowMaxH = safeButtonHeight;
    const rowMembers = [];

    const finishRow = () => {
      // Buttons in one row share the tallest height so wrapped labels line up.
      for (const b of rowMembers) b.height = Math.max(b.height, rowMaxH);
      rowMembers.length = 0;
    };

    for (const btn of currentButtons) {
      const label = String(btn.label || btn.id || "");
      let span = Math.max(1, Math.min(cols, Math.floor(btn.colSpan || 1)));
      const explicitSpan = btn.colSpan !== undefined;
      const baseH = Math.max(MIN_BUTTON_PX, Number(btn.height !== undefined ? btn.height : safeButtonHeight) || MIN_BUTTON_PX);

      // Auto-span: if the longest word cannot fit the current span at 56 px, span more columns.
      if (canMeasure && !explicitSpan && btn.width === undefined && btn.x === undefined) {
        const wordW = longestWordWidth(label, 700, safeFontPx);
        while (span < cols && wordW > spanWidth(span) - BUTTON_PAD_X * 2) span++;
      }

      if (col + span > cols) {
        finishRow();
        col = 0;
        rowY += rowMaxH + gap;
        rowMaxH = safeButtonHeight;
      }

      const defaultW = spanWidth(span);
      let bw = Math.max(MIN_BUTTON_PX, Number(btn.width !== undefined ? btn.width : defaultW) || MIN_BUTTON_PX);
      if (canMeasure && btn.width === undefined) {
        const wordW = longestWordWidth(label, 700, safeFontPx);
        if (wordW > bw - BUTTON_PAD_X * 2) bw = Math.ceil(wordW + BUTTON_PAD_X * 2);
      }
      let bh = baseH;
      let lines = [label];
      if (canMeasure) {
        const maxW = Math.max(1, bw - BUTTON_PAD_X * 2);
        const full = textWidth(label, 700, safeFontPx) || 0;
        if (full > maxW) {
          const wr = wrapFor(label, maxW, 700, safeFontPx);
          lines = wr.lines;
          if (lines.length > 1) bh = Math.max(bh, WRAP_BUTTON_MIN_PX);
          if (lines.length > 2) {
            bh = Math.max(bh, Math.ceil(lines.length * safeFontPx * 1.12 + 28));
          }
        }
      }

      const x = btn.x !== undefined ? btn.x : padding + col * (colW + gap);
      const y = btn.y !== undefined ? btn.y : rowY;

      const rect = {
        id: btn.id,
        label,
        lines,
        span,
        fontPx: safeFontPx,
        active: !!btn.active,
        disabled: !!btn.disabled,
        danger: !!(btn.danger || btn.destructive || btn.variant === "danger"),
        x,
        y,
        width: bw,
        height: bh,
      };
      buttonRects.push(rect);
      rowMembers.push(rect);

      rowMaxH = Math.max(rowMaxH, bh);
      col += span;
      if (col >= cols) {
        finishRow();
        col = 0;
        rowY += rowMaxH + gap;
        rowMaxH = safeButtonHeight;
      }
    }
    finishRow();

    let contentBottom = cursorY;
    for (const b of buttonRects) contentBottom = Math.max(contentBottom, b.y + b.height);
    if (readoutRects.length) {
      const last = readoutRects[readoutRects.length - 1];
      contentBottom = Math.max(contentBottom, last.y + last.height);
    }
    if (titleRect) contentBottom = Math.max(contentBottom, titleRect.y + titleRect.height);
    let contentRight = width;
    for (const b of buttonRects) contentRight = Math.max(contentRight, b.x + b.width + padding);

    return {
      width,
      height: canvasHeight,
      contentBottom,
      contentRight,
      fontPx: safeFontPx,
      buttonFontPx: safeFontPx,
      titleFontPx: safeTitleFontPx,
      minFontPx: MIN_FONT_PX,
      minButtonPx: MIN_BUTTON_PX,
      titleRect,
      readouts: readoutRects,
      buttons: buttonRects,
    };
  }

  let layout = computeLayout();
  measuredWithCtx = !!getMeasureCtx();
  fitCanvasHeight();
  layoutDirty = false;

  /**
   * Grow the canvas monotonically up to safeMaxWidth/safeMaxHeight so bottom rows are
   * not clipped while preventing unbounded GPU memory growth and resize thrashing.
   */
  function fitCanvasHeight() {
    const neededW = Math.min(safeMaxWidth, Math.max(width, Math.ceil(layout.contentRight || width)));
    const neededH = Math.min(safeMaxHeight, Math.max(baseHeight, Math.ceil(layout.contentBottom + padding)));
    let resized = false;
    if (neededW > canvasWidth) {
      canvasWidth = neededW;
      if (targetCanvas) targetCanvas.width = canvasWidth;
      resized = true;
    }
    if (neededH > canvasHeight) {
      canvasHeight = neededH;
      if (targetCanvas) targetCanvas.height = canvasHeight;
      resized = true;
    }
    if (!resized) return;
    if (texture && typeof texture.dispose === "function") {
      texture.dispose();
    }
    if (mesh && mesh.geometry && THREE && typeof THREE.PlaneGeometry === "function") {
      const oldGeo = mesh.geometry;
      mesh.geometry = new THREE.PlaneGeometry(
        worldWidth * (canvasWidth / width),
        worldWidth * (canvasHeight / width)
      );
      if (oldGeo && typeof oldGeo.dispose === "function") oldGeo.dispose();
    }
    layout = computeLayout();
  }

  function refreshLayout() {
    layout = computeLayout();
    measuredWithCtx = !!getMeasureCtx();
    fitCanvasHeight();
    layoutDirty = false;
    dirty = true;
  }

  function readoutsEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      const y = b[i];
      if (!x || !y) return false;
      if (
        (x.id || x.label) !== (y.id || y.label) ||
        String(x.label || "") !== String(y.label || "") ||
        String(x.value !== undefined ? x.value : "") !== String(y.value !== undefined ? y.value : "") ||
        (x.color || "") !== (y.color || "")
      ) {
        return false;
      }
    }
    return true;
  }

  function buttonsEqual(a, b) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      const x = a[i];
      const y = b[i];
      if (!x || !y) return false;
      if (
        x.id !== y.id ||
        String(x.label || x.id || "") !== String(y.label || y.id || "") ||
        !!x.active !== !!y.active ||
        !!x.disabled !== !!y.disabled ||
        !!(x.danger || x.destructive || x.variant === "danger") !==
          !!(y.danger || y.destructive || y.variant === "danger") ||
        x.colSpan !== y.colSpan ||
        x.width !== y.width ||
        x.height !== y.height ||
        x.x !== y.x ||
        x.y !== y.y
      ) {
        return false;
      }
    }
    return true;
  }

  function setTitle(nextTitle) {
    const str = String(nextTitle || "");
    if (str === currentTitle) return;
    currentTitle = str;
    refreshLayout();
  }

  function setReadouts(nextReadouts) {
    const list = nextReadouts || [];
    if (readoutsEqual(currentReadouts, list)) return;
    currentReadouts = list.map((r) => ({ ...r }));
    refreshLayout();
  }

  function setButtons(nextButtons) {
    const list = nextButtons || [];
    if (buttonsEqual(currentButtons, list)) return;
    currentButtons = list.map((b) => ({ ...b }));
    refreshLayout();
  }

  function setButtonState(id, patch = {}) {
    let changed = false;
    let labelChanged = false;
    for (const btn of currentButtons) {
      if (btn.id === id) {
        if ("active" in patch && btn.active !== !!patch.active) {
          btn.active = !!patch.active;
          changed = true;
        }
        if ("disabled" in patch && btn.disabled !== !!patch.disabled) {
          btn.disabled = !!patch.disabled;
          changed = true;
        }
        if ("label" in patch && String(btn.label) !== String(patch.label)) {
          btn.label = String(patch.label);
          changed = true;
          labelChanged = true;
        }
      }
    }
    if (labelChanged) {
      refreshLayout();
    } else if (changed) {
      for (const rect of layout.buttons) {
        if (rect.id === id) {
          if ("active" in patch) rect.active = !!patch.active;
          if ("disabled" in patch) rect.disabled = !!patch.disabled;
        }
      }
      dirty = true;
    }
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
    const { x, y } = uvToCanvasCoords(u, v, canvasWidth, canvasHeight);
    return hitTestCanvas(x, y);
  }

  function render({ force = false } = {}) {
    if (!dirty && !force) {
      return { rendered: false, dirty: false };
    }
    if (!targetCanvas || typeof targetCanvas.getContext !== "function") {
      dirty = false;
      return { rendered: false, dirty: false };
    }
    const ctx = targetCanvas.getContext("2d");
    if (!ctx) {
      dirty = false;
      return { rendered: false, dirty: false };
    }

    const fontStack = FONT_STACK;
    measureCtx = ctx;
    if (layoutDirty || !measuredWithCtx) {
      layout = computeLayout();
      measuredWithCtx = true;
      fitCanvasHeight();
      layoutDirty = false;
    }
    const P = palette || VR_HUD_PALETTE;
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    // Panel backdrop and border
    drawRoundedRect(ctx, 4, 4, canvasWidth - 8, canvasHeight - 8, PANEL_CORNER_PX);
    ctx.fillStyle = P.panelBg;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = P.panelBorder;
    ctx.stroke();

    // Title (pre-wrapped lines, never clipped)
    if (layout.titleRect) {
      ctx.fillStyle = P.textPrimary;
      ctx.font = fontString(700, layout.titleFontPx, fontStack);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      const lines = layout.titleRect.lines || [currentTitle];
      const lh = layout.titleFontPx * 1.12;
      const cy = layout.titleRect.y + layout.titleRect.height / 2;
      lines.forEach((line, i) => {
        ctx.fillText(line, layout.titleRect.x, cy + (i - (lines.length - 1) / 2) * lh);
      });
    }

    // Readout rows. Side by side when both fit, otherwise the value stacks under the label.
    ctx.font = fontString(600, layout.fontPx, fontStack);
    for (const row of layout.readouts) {
      const lh = layout.fontPx * 1.3;
      ctx.textBaseline = "middle";
      if (!row.stacked) {
        const ll = row.labelLines || [row.label];
        const vl = row.valueLines || [row.value];
        const cy = row.y + row.height / 2;
        ctx.textAlign = "left";
        ctx.fillStyle = P.textMuted;
        ll.forEach((line, i) => ctx.fillText(line, row.x, cy + (i - (ll.length - 1) / 2) * lh));
        ctx.textAlign = "right";
        ctx.fillStyle = row.color;
        vl.forEach((line, i) => ctx.fillText(line, row.x + row.width, cy + (i - (vl.length - 1) / 2) * lh));
      } else {
        let y = row.y + lh / 2;
        ctx.textAlign = "left";
        ctx.fillStyle = P.textMuted;
        for (const line of row.labelLines) {
          ctx.fillText(line, row.x, y);
          y += lh;
        }
        ctx.fillStyle = row.color;
        for (const line of row.valueLines) {
          ctx.fillText(line, row.x, y);
          y += lh;
        }
      }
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
      const lines = btn.lines && btn.lines.length ? btn.lines : [btn.label];
      // One label size for the whole panel (never below the 56 px floor).
      ctx.font = fontString(state.weight, layout.buttonFontPx || layout.fontPx, fontStack);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const lh = layout.fontPx * 1.12;
      lines.forEach((line, i) => {
        ctx.fillText(line, cx, cy + (i - (lines.length - 1) / 2) * lh);
      });
      // Selected state also carries a shape cue (underline bar), not color alone.
      if (btn.active && !btn.disabled && lines.length === 1) {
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
