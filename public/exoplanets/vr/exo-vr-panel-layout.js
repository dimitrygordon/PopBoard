// Exoplanet Hunter VR HUD layout.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CONSOLE_W = 1024;
export const CONSOLE_H = 768;
export const BOARD_W = 1280;
export const BOARD_H = 800;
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
  for (const b of layout.buttons) {
    if (b.w < MIN_HIT || b.h < MIN_HIT) return false;
  }
  return !layoutHasOverlap(layout.buttons);
}

function btn(id, label, x, y, w = 180, h = 112) {
  return { id, label, x, y, w, h };
}

export function layoutConsole(state = {}) {
  const buttons = [];
  buttons.push(btn("mode-sandbox", "Sandbox", 24, 88, 220, 112));
  buttons.push(btn("mode-mystery", "Mystery", 260, 88, 220, 112));
  buttons.push(btn("eq-toggle", state.equationsOpen ? "Hide Eq" : "Equations", 780, 88, 220, 112));
  buttons.push(btn("preset-hot-jupiter", "Hot Jup", 24, 216, 230, 112));
  buttons.push(btn("preset-warm-neptune", "Neptune", 270, 216, 230, 112));
  buttons.push(btn("preset-earth-sun", "Earth-Sun", 516, 216, 230, 112));
  buttons.push(btn("preset-trappist-1e", "TRAPPIST", 24, 344, 230, 112));
  buttons.push(btn("preset-eclipsing-binary", "Binary", 270, 344, 230, 112));
  buttons.push(btn("toggle-k", state.trueK ? "1x True k" : "3x Magnified", 516, 344, 280, 112));
  buttons.push(btn("inc-down", "i -", 24, 472, 140, 112));
  buttons.push(btn("inc-up", "i +", 180, 472, 140, 112));
  buttons.push(btn("play", state.playing ? "Pause" : "Play", 336, 472, 180, 112));
  buttons.push(btn("noise", state.showNoise ? "Noise on" : "Clean", 532, 472, 200, 112));
  buttons.push(btn("hz", state.showHZ ? "HZ on" : "HZ off", 748, 472, 180, 112));
  buttons.push(btn("view-1", "View 1", 24, 600, 160, 112));
  buttons.push(btn("view-2", "View 2", 200, 600, 160, 112));
  buttons.push(btn("view-3", "View 3", 376, 600, 160, 112));
  buttons.push(btn("next-star", "Next Star", 552, 600, 220, 112));
  if (state.mode === "mystery") {
    buttons.push(btn("verdict-planet", "PLANET", 24, 600, 180, 112));
  }
  return {
    width: CONSOLE_W,
    height: CONSOLE_H,
    fontPx: MIN_TEXT,
    titlePx: 64,
    captionPx: 44,
    buttons: state.mode === "mystery"
      ? [
          btn("mode-sandbox", "Sandbox", 24, 88, 220, 112),
          btn("mode-mystery", "Mystery", 260, 88, 220, 112),
          btn("eq-toggle", state.equationsOpen ? "Hide Eq" : "Equations", 780, 88, 220, 112),
          btn("next-star", "Next Star", 24, 216, 240, 112),
          btn("auto-fold", "Auto-Fold", 280, 216, 240, 112),
          btn("verdict-planet", "PLANET", 24, 344, 220, 112),
          btn("verdict-none", "NO PLANET", 260, 344, 240, 112),
          btn("verdict-binary", "BINARY", 516, 344, 220, 112),
          btn("view-1", "View 1", 24, 472, 160, 112),
          btn("view-2", "View 2", 200, 472, 160, 112),
          btn("view-3", "View 3", 376, 472, 160, 112),
          btn("play", state.playing ? "Pause" : "Play", 552, 472, 180, 112),
        ]
      : buttons.filter((b) => b.id !== "verdict-planet"),
    equationsOpen: !!state.equationsOpen,
  };
}

export function layoutBoard() {
  return { width: BOARD_W, height: BOARD_H, fontPx: MIN_TEXT, titlePx: 64, captionPx: 44, buttons: [] };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
