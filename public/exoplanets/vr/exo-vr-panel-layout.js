// Exoplanet Hunter VR HUD layout.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CONSOLE_W = 1600;
export const CONSOLE_H = 1040;
export const BOARD_W = 1600;
export const BOARD_H = 1040;
export const PANEL_WORLD_W = 1.06;
export const STD_PANEL_PX = 1024;
export const STD_PANEL_M = 0.80;
export const CONSOLE_FONT = 74;
export const BOARD_FONT = 74;
export const CONSOLE_BTN_H = 140;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;

export function rectsOverlap(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function layoutHasOverlap(buttons) {
  for (let i = 0; i < buttons.length; i++) {
    for (let j = i + 1; j < buttons.length; j++) {
      if (rectsOverlap(buttons[i], buttons[j])) return true;
    }
  }
  return false;
}

export function layoutMeetsFloors(layout) {
  if (layout.fontPx < MIN_TEXT) return false;
  if (layout.captionPx < MIN_TEXT) return false;
  for (const b of layout.buttons) {
    if (b.w < MIN_HIT || b.h < MIN_HIT) return false;
    if (b.x < 12 || b.y < 16 || b.x + b.w > layout.width - 12 || b.y + b.h > layout.height - 16) return false;
  }
  return !layoutHasOverlap(layout.buttons);
}

function btn(id, label, x, y, w = 180, h = 112) {
  return { id, label, x, y, w, h };
}

function equalGrid(items, cols) {
  const pad = 12;
  const gap = 16;
  const top = 96;
  const cellW = Math.floor((CONSOLE_W - pad * 2 - gap * (cols - 1)) / cols);
  const cellH = CONSOLE_BTN_H;
  return items.map((item, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return btn(item.id, item.label, pad + col * (cellW + gap), top + row * (cellH + gap), cellW, cellH);
  });
}

export function layoutConsole(state = {}) {
  const eqLabel = state.equationsOpen ? "Hide Eq" : "Show Eq";
  const sandboxButtons = equalGrid([
    { id: "mode-sandbox", label: "Sandbox" },
    { id: "mode-mystery", label: "Mystery" },
    { id: "eq-toggle", label: eqLabel },
    { id: "preset-hot-jupiter", label: "Hot Jup" },
    { id: "preset-warm-neptune", label: "Neptune" },
    { id: "preset-earth-sun", label: "Earth Sun" },
    { id: "preset-trappist-1e", label: "TRAPPIST" },
    { id: "preset-eclipsing-binary", label: "Binary" },
    { id: "toggle-k", label: state.trueK ? "1x True k" : "3x Mag k" },
    { id: "inc-down", label: "i -" },
    { id: "inc-up", label: "i +" },
    { id: "play", label: state.playing ? "Pause" : "Play" },
    { id: "noise", label: state.showNoise ? "Noise on" : "Clean" },
    { id: "hz", label: state.showHZ ? "HZ on" : "HZ off" },
    { id: "view-1", label: "View1" },
    { id: "view-2", label: "View2" },
    { id: "view-3", label: "View3" },
    { id: "reset", label: "Reset" },
    { id: "next-star", label: "Next" },
    { id: "height", label: state.standing === false ? "Sit" : "Stand" },
  ], 4);
  sandboxButtons.push(btn("exit-vr", "Exit VR", 12, 876, CONSOLE_W - 24, CONSOLE_BTN_H));
  const mysteryButtons = equalGrid([
    { id: "mode-sandbox", label: "Sandbox" },
    { id: "mode-mystery", label: "Mystery" },
    { id: "eq-toggle", label: eqLabel },
    { id: "next-star", label: "Next Star" },
    { id: "auto-fold", label: "Auto Fold" },
    { id: "reset", label: "Reset" },
    { id: "verdict-planet", label: "PLANET" },
    { id: "verdict-none", label: "NO PLANET" },
    { id: "verdict-binary", label: "BINARY" },
    { id: "view-1", label: "View1" },
    { id: "view-2", label: "View2" },
    { id: "view-3", label: "View3" },
    { id: "play", label: state.playing ? "Pause" : "Play" },
    { id: "noise", label: state.showNoise ? "Noise on" : "Clean" },
    { id: "hz", label: state.showHZ ? "HZ on" : "HZ off" },
    { id: "height", label: state.standing === false ? "Sit" : "Stand" },
  ], 4);
  mysteryButtons.push(btn("exit-vr", "Exit VR", 12, 732, CONSOLE_W - 24, CONSOLE_BTN_H));
  return {
    width: CONSOLE_W,
    height: CONSOLE_H,
    fontPx: CONSOLE_FONT,
    titlePx: CONSOLE_FONT,
    captionPx: CONSOLE_FONT,
    buttons: state.mode === "mystery" ? mysteryButtons : sandboxButtons,
    equationsOpen: !!state.equationsOpen,
    titleCell: { id: "title", x: 20, y: 16, w: CONSOLE_W - 40, h: 72, role: "title" },
  };
}

export function layoutBoard() {
  return {
    width: BOARD_W,
    height: BOARD_H,
    fontPx: BOARD_FONT,
    titlePx: BOARD_FONT,
    captionPx: BOARD_FONT,
    buttons: [],
    cells: {
      title: { id: "title", x: 24, y: 16, w: 1552, h: 72, role: "title" },
      depth: { id: "depth", x: 24, y: 96, w: 1552, h: 76, role: "value" },
      speed: { id: "speed", x: 24, y: 176, w: 1552, h: 76, role: "value" },
      orbit: { id: "orbit", x: 24, y: 256, w: 1552, h: 76, role: "value" },
      legendBlue: { id: "legendBlue", x: 24, y: 340, w: 520, h: 76, role: "label" },
      legendRed: { id: "legendRed", x: 1056, y: 340, w: 520, h: 76, role: "label" },
      caption: { id: "caption", x: 24, y: 424, w: 1552, h: 76, role: "label" },
      lcPlot: { id: "lcPlot", x: 24, y: 508, w: 1552, h: 72, role: "plot" },
      rvPlot: { id: "rvPlot", x: 24, y: 592, w: 1552, h: 72, role: "plot" },
      footer: { id: "footer", x: 24, y: 676, w: 1552, h: 76, role: "label" },
      note: { id: "note", x: 24, y: 752, w: 1552, h: 40, role: "label" },
    },
  };
}

export function buttonStdPx(canvasBtnH, worldWidthM, canvasWidthPx) {
  return canvasBtnH * (worldWidthM / canvasWidthPx) * (STD_PANEL_PX / STD_PANEL_M);
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
