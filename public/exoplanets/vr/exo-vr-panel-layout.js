// Exoplanet Hunter VR HUD layout.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CONSOLE_W = 1600;
export const CONSOLE_H = 1356;
export const BOARD_W = 1600;
export const BOARD_H = 1356;
export const PANEL_WORLD_W = 1.06;
export const STD_PANEL_PX = 1024;
export const STD_PANEL_M = 0.80;
export const CONSOLE_FONT = 74;
export const BOARD_FONT = 74;
export const CONSOLE_BTN_H = 140;
export const CONSOLE_COLS = 3;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const PANEL_RADIUS = 1.20;
export const PANEL_AZ_DEG = 32;
export const PANEL_AZ_PORTRAIT_DEG = 26;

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
  const pad = 16;
  const gap = 16;
  const top = 108;
  const cellW = Math.floor((CONSOLE_W - pad * 2 - gap * (cols - 1)) / cols);
  const cellH = CONSOLE_BTN_H;
  return items.map((item, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return btn(item.id, item.label, pad + col * (cellW + gap), top + row * (cellH + gap), cellW, cellH);
  });
}

export function consoleContentHeight(gridCount) {
  const pad = 16;
  const gap = 16;
  const top = 108;
  const rows = Math.ceil(Math.max(0, gridCount) / CONSOLE_COLS);
  return top + rows * CONSOLE_BTN_H + Math.max(0, rows - 1) * gap + gap + CONSOLE_BTN_H + pad;
}

function withExitRow(buttons, height) {
  const pad = 16;
  buttons.push(btn("exit-vr", "Exit VR", pad, height - pad - CONSOLE_BTN_H, CONSOLE_W - pad * 2, CONSOLE_BTN_H));
  return buttons;
}

export function layoutConsole(state = {}) {
  const eqLabel = state.equationsOpen ? "Hide Eq" : "Show Eq";
  const sandboxButtons = equalGrid([
    { id: "mode-sandbox", label: "Sandbox" },
    { id: "mode-mystery", label: "Mystery" },
    { id: "eq-toggle", label: eqLabel },
    { id: "preset-hot-jupiter", label: "Hot Jupiter" },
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
    { id: "inc-reset", label: "i 90" },
  ], CONSOLE_COLS);
  const sandboxHeight = consoleContentHeight(sandboxButtons.length);
  withExitRow(sandboxButtons, sandboxHeight);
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
    { id: "inc-down", label: "i -" },
    { id: "inc-up", label: "i +" },
  ], CONSOLE_COLS);
  const mysteryHeight = consoleContentHeight(mysteryButtons.length);
  withExitRow(mysteryButtons, mysteryHeight);
  const mystery = state.mode === "mystery";
  return {
    width: CONSOLE_W,
    height: mystery ? mysteryHeight : sandboxHeight,
    fontPx: CONSOLE_FONT,
    titlePx: CONSOLE_FONT,
    captionPx: CONSOLE_FONT,
    buttons: mystery ? mysteryButtons : sandboxButtons,
    equationsOpen: !!state.equationsOpen,
    titleCell: { id: "title", x: 20, y: 16, w: CONSOLE_W - 40, h: 80, role: "title" },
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
      title: { id: "title", x: 24, y: 16, w: 1552, h: 80, role: "title" },
      depthLabel: { id: "depthLabel", x: 24, y: 104, w: 220, h: 80, role: "label" },
      depthValue: { id: "depthValue", x: 268, y: 104, w: 420, h: 80, role: "value" },
      kLabel: { id: "kLabel", x: 820, y: 104, w: 80, h: 80, role: "label" },
      kValue: { id: "kValue", x: 924, y: 104, w: 640, h: 80, role: "value" },
      speedLabel: { id: "speedLabel", x: 24, y: 192, w: 80, h: 80, role: "label" },
      speedValue: { id: "speedValue", x: 128, y: 192, w: 520, h: 80, role: "value" },
      bLabel: { id: "bLabel", x: 820, y: 192, w: 80, h: 80, role: "label" },
      bValue: { id: "bValue", x: 924, y: 192, w: 640, h: 80, role: "value" },
      rhoLabel: { id: "rhoLabel", x: 24, y: 280, w: 150, h: 80, role: "label" },
      rhoValue: { id: "rhoValue", x: 198, y: 280, w: 250, h: 80, role: "value" },
      t14Label: { id: "t14Label", x: 500, y: 280, w: 150, h: 80, role: "label" },
      t14Value: { id: "t14Value", x: 674, y: 280, w: 250, h: 80, role: "value" },
      iLabel: { id: "iLabel", x: 980, y: 280, w: 80, h: 80, role: "label" },
      iValue: { id: "iValue", x: 1084, y: 280, w: 480, h: 80, role: "value" },
      legendBlue: { id: "legendBlue", x: 24, y: 368, w: 360, h: 80, role: "label" },
      legendRed: { id: "legendRed", x: 1216, y: 368, w: 360, h: 80, role: "label" },
      caption: { id: "caption", x: 24, y: 456, w: 1552, h: 80, role: "label" },
      lcPlot: { id: "lcPlot", x: 24, y: 548, w: 1552, h: 360, role: "plot" },
      rvPlot: { id: "rvPlot", x: 24, y: 924, w: 1552, h: 404, role: "plot" },
    },
    pairs: [
      ["depth", "depthLabel", "depthValue"],
      ["k", "kLabel", "kValue"],
      ["K", "speedLabel", "speedValue"],
      ["b", "bLabel", "bValue"],
      ["rho", "rhoLabel", "rhoValue"],
      ["T14", "t14Label", "t14Value"],
      ["i", "iLabel", "iValue"],
    ],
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

export function boxesIntersect(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX
    && a.minY <= b.maxY && a.maxY >= b.minY
    && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
}
