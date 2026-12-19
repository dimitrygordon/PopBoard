// World-space CanvasTexture HUD and console panel helper for Quest 3S.
// Enforces classroom legibility floors: text >= 56 px, interactive buttons >= 112 px.

import { VR_HUD_PALETTE } from "./palette.js";

export const MIN_FONT_PX = 56;
export const MIN_BUTTON_PX = 112;
export const DEFAULT_PANEL_WIDTH = 1024;
export const DEFAULT_PANEL_HEIGHT = 768;
export const DEFAULT_PADDING = 48;
export const DEFAULT_GAP = 20;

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

function drawRoundedRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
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
  let dirty = true;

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

    return {
      width,
      height,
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

  function refreshLayout() {
    layout = computeLayout();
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
    const { x, y } = uvToCanvasCoords(u, v, width, height);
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

    const fontStack = "system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
    ctx.clearRect(0, 0, width, height);

    // Panel backdrop and Okabe-Ito accent border
    drawRoundedRect(ctx, 4, 4, width - 8, height - 8, 32);
    ctx.fillStyle = palette.panelBg;
    ctx.fill();
    ctx.lineWidth = 6;
    ctx.strokeStyle = palette.panelBorder;
    ctx.stroke();

    // Title
    if (layout.titleRect) {
      ctx.font = "700 " + layout.titleFontPx + "px " + fontStack;
      ctx.fillStyle = palette.textPrimary;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(
        currentTitle,
        layout.titleRect.x,
        layout.titleRect.y + layout.titleRect.height / 2
      );
    }

    // Readout rows
    ctx.font = "600 " + layout.fontPx + "px " + fontStack;
    for (const row of layout.readouts) {
      const midY = row.y + row.height / 2;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = palette.textMuted;
      ctx.fillText(row.label, row.x, midY);

      ctx.textAlign = "right";
      ctx.fillStyle = row.color;
      ctx.fillText(row.value, row.x + row.width, midY);
    }

    // Buttons
    ctx.font = "700 " + layout.fontPx + "px " + fontStack;
    for (const btn of layout.buttons) {
      const isHover = hoverId === btn.id && !btn.disabled;
      let bg = palette.panelSurface;
      let fg = palette.textPrimary;
      let border = palette.panelBorder;

      if (btn.disabled) {
        bg = palette.disabledBg;
        fg = palette.disabledText;
        border = palette.disabledText;
      } else if (btn.active) {
        bg = palette.active;
        fg = palette.activeText;
        border = palette.focus;
      } else if (isHover) {
        bg = palette.hover;
        border = palette.focus;
      }

      drawRoundedRect(ctx, btn.x, btn.y, btn.width, btn.height, 22);
      ctx.fillStyle = bg;
      ctx.fill();
      ctx.lineWidth = isHover || btn.active ? 5 : 3;
      ctx.strokeStyle = border;
      ctx.stroke();

      ctx.fillStyle = fg;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(btn.label, btn.x + btn.width / 2, btn.y + btn.height / 2);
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
    texture,
    mesh,
    setTitle,
    setReadouts,
    setButtons,
    setButtonState,
    setHover,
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
