// Quantum VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.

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
export const HUD_REDRAW_HZ = 15;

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
  buttons.push(btn("bench-slit", "Slit", 24, 88, 160, 112));
  buttons.push(btn("bench-well", "Well", 200, 88, 160, 112));
  buttons.push(btn("bench-bar", "Barrier", 376, 88, 220, 112));
  buttons.push(btn("eq-toggle", state.equationsOpen ? "Hide" : "Eq", 804, 88, 196, 112));

  buttons.push(btn("watch", state.watched ? "Watch" : "Open", 24, 216, 180, 112));
  buttons.push(btn("E-down", "E-", 220, 216, 140, 112));
  buttons.push(btn("E-up", "E+", 376, 216, 140, 112));
  buttons.push(btn("preset-eq", "E=V0", 532, 216, 160, 112));
  buttons.push(btn("preset-rt", "RT", 708, 216, 140, 112));

  buttons.push(btn("n-down", "n -", 24, 344, 140, 112));
  buttons.push(btn("n-up", "n +", 180, 344, 140, 112));
  buttons.push(btn("play", state.playing ? "Pause" : "Play", 336, 344, 180, 112));

  buttons.push(btn("view-1", "View 1", 24, 600, 180, 112));
  buttons.push(btn("view-2", "View 2", 220, 600, 180, 112));
  buttons.push(btn("view-3", "View 3", 416, 600, 180, 112));
  buttons.push(btn("reset", "Reset", 612, 600, 180, 112));

  return {
    width: CONSOLE_W,
    height: CONSOLE_H,
    fontPx: MIN_TEXT,
    titlePx: 64,
    captionPx: 56,
    buttons,
    equationsOpen: !!state.equationsOpen,
  };
}

export function layoutBoard() {
  return {
    width: BOARD_W,
    height: BOARD_H,
    fontPx: MIN_TEXT,
    titlePx: 64,
    captionPx: 56,
    buttons: [],
  };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
