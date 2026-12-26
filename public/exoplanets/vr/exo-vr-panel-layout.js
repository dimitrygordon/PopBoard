// Exoplanet Hunter VR HUD layout.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CONSOLE_W = 1024;
export const CONSOLE_H = 768;
export const BOARD_W = 1280;
export const BOARD_H = 960;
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
    if (b.x < 24 || b.y < 16 || b.x + b.w > layout.width - 32 || b.y + b.h > layout.height - 16) return false;
  }
  return !layoutHasOverlap(layout.buttons);
}

function btn(id, label, x, y, w = 180, h = 112) {
  return { id, label, x, y, w, h };
}

export function layoutConsole(state = {}) {
  const eqLabel = state.equationsOpen ? "Hide Eq" : "Equations";
  const sandboxButtons = [
    btn("mode-sandbox", "Sandbox", 24, 88, 230, 112),
    btn("mode-mystery", "Mystery", 270, 88, 230, 112),
    btn("eq-toggle", eqLabel, 692, 88, 300, 112),
    btn("preset-hot-jupiter", "Hot Jup", 24, 216, 304, 112),
    btn("preset-warm-neptune", "Neptune", 344, 216, 304, 112),
    btn("preset-earth-sun", "Earth-Sun", 664, 216, 328, 112),
    btn("preset-trappist-1e", "TRAPPIST", 24, 344, 230, 112),
    btn("preset-eclipsing-binary", "Binary", 270, 344, 230, 112),
    btn("toggle-k", state.trueK ? "1x True k" : "3x Magnified", 516, 344, 476, 112),
    btn("inc-down", "i -", 24, 472, 140, 112),
    btn("inc-up", "i +", 180, 472, 140, 112),
    btn("play", state.playing ? "Pause" : "Play", 336, 472, 180, 112),
    btn("noise", state.showNoise ? "Noise on" : "Clean", 532, 472, 200, 112),
    btn("hz", state.showHZ ? "HZ on" : "HZ off", 748, 472, 244, 112),
    btn("view-1", "View1", 24, 600, 180, 112),
    btn("view-2", "View2", 220, 600, 180, 112),
    btn("view-3", "View3", 416, 600, 180, 112),
    btn("reset", "Reset", 612, 600, 180, 112),
    btn("next-star", "Next", 808, 600, 184, 112),
  ];
  const mysteryButtons = [
    btn("mode-sandbox", "Sandbox", 24, 88, 230, 112),
    btn("mode-mystery", "Mystery", 270, 88, 230, 112),
    btn("eq-toggle", eqLabel, 692, 88, 300, 112),
    btn("next-star", "Next Star", 24, 216, 300, 112),
    btn("auto-fold", "Auto-Fold", 340, 216, 300, 112),
    btn("reset", "Reset", 656, 216, 336, 112),
    btn("verdict-planet", "PLANET", 24, 344, 300, 112),
    btn("verdict-none", "NO PLANET", 340, 344, 320, 112),
    btn("verdict-binary", "BINARY", 676, 344, 316, 112),
    btn("view-1", "View1", 24, 472, 180, 112),
    btn("view-2", "View2", 220, 472, 180, 112),
    btn("view-3", "View3", 416, 472, 180, 112),
    btn("play", state.playing ? "Pause" : "Play", 612, 472, 180, 112),
  ];
  return {
    width: CONSOLE_W,
    height: CONSOLE_H,
    fontPx: MIN_TEXT,
    titlePx: 68,
    captionPx: 56,
    buttons: state.mode === "mystery" ? mysteryButtons : sandboxButtons,
    equationsOpen: !!state.equationsOpen,
  };
}

export function layoutBoard() {
  return { width: BOARD_W, height: BOARD_H, fontPx: MIN_TEXT, titlePx: 68, captionPx: 56, buttons: [] };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
