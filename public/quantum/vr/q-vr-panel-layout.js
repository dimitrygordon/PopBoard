// Quantum VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CONSOLE_W = 1024;
export const CONSOLE_H = 1216;
export const BOARD_W = 1280;
export const BOARD_H = 896;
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
  const pad = 36;
  const gap = 20;
  const bw = (CONSOLE_W - pad * 2 - gap) / 2;
  const bh = 112;
  const col = (i) => pad + i * (bw + gap);
  const row = (i) => 100 + i * (bh + gap);
  const buttons = [
    btn("bench-slit", "Double Slit", col(0), row(0), bw, bh),
    btn("bench-well", "Energy Well", col(1), row(0), bw, bh),
    btn("bench-bar", "Barrier", col(0), row(1), bw, bh),
    btn("eq-toggle", state.equationsOpen ? "Hide Equations" : "Equations", col(1), row(1), bw, bh),
    btn("watch", state.watched ? "Watched Path" : "Open Path", col(0), row(2), bw, bh),
    btn("play", state.playing ? "Pause" : "Play", col(1), row(2), bw, bh),
    btn("E-down", "Energy Down", col(0), row(3), bw, bh),
    btn("E-up", "Energy Up", col(1), row(3), bw, bh),
    btn("preset-eq", "E equals V0", col(0), row(4), bw, bh),
    btn("preset-rt", "Ramsauer", col(1), row(4), bw, bh),
    btn("n-down", "n Down", col(0), row(5), bw, bh),
    btn("n-up", "n Up", col(1), row(5), bw, bh),
    btn("view-next", "Next View", col(0), row(6), bw, bh),
    btn("reset", "Reset", col(1), row(6), bw, bh),
    btn("exit-vr", "Exit VR", pad, row(7), CONSOLE_W - pad * 2, bh),
  ];

  return {
    width: CONSOLE_W,
    height: CONSOLE_H,
    fontPx: MIN_TEXT,
    titlePx: 68,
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
    titlePx: 68,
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
