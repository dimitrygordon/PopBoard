// Quantum VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CONSOLE_W = 1024;
export const CONSOLE_H = 1360;
export const BUTTON_PAD_X = 20;
export const BUTTON_GAP = 20;
export const BOARD_W = 1024;
export const BOARD_H = 1088;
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
  const gap = BUTTON_GAP;
  const bw = (CONSOLE_W - pad * 2 - gap) / 2;
  const bh = 128;
  const col = (i) => pad + i * (bw + gap);
  const row = (i) => 100 + i * (bh + gap) + (i >= 7 ? 28 : 0);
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

const LABEL_CHAR_W = {
  "0": 33, "1": 33, "2": 33, "3": 33, "4": 33, "5": 33, "6": 33, "7": 33, "8": 33, "9": 33,
  A: 39, B: 38, C: 36, D: 42, E: 32, F: 31, G: 41, H: 43, I: 22, J: 19, K: 38, L: 32, M: 53,
  N: 46, O: 45, P: 36, Q: 45, R: 37, S: 31, T: 33, U: 43, V: 37, W: 55, X: 38, Y: 35, Z: 33,
  a: 34, b: 36, c: 29, d: 36, e: 34, f: 22, g: 36, h: 37, i: 18, j: 18, k: 35, l: 18, m: 55,
  n: 37, o: 35, p: 36, q: 36, r: 26, s: 28, t: 25, u: 37, v: 32, w: 48, x: 33, y: 32, z: 28,
  " ": 15, "-": 19, "+": 33, "?": 27, "(": 19, ")": 19, ".": 16,
};

export function measureLabel(text, fontPx = MIN_TEXT) {
  const scale = fontPx / 56;
  let width = 0;
  for (const ch of String(text)) width += (LABEL_CHAR_W[ch] || 40) * scale;
  return width;
}

export function fitTextLines(text, maxW, baseFontPx, measure, { allowWrap = true, maxLines = 2 } = {}) {
  const str = String(text || "");
  const px = Math.max(MIN_TEXT, baseFontPx || MIN_TEXT);
  const widthAt = (size, value) => measure(value, size);
  if (!(maxW > 0) || !str) return { lines: [str], fontPx: px, clipped: false };
  if (widthAt(px, str) <= maxW) return { lines: [str], fontPx: px, clipped: false };
  if (allowWrap) {
    const words = str.split(/\s+/).filter(Boolean);
    if (words.length > 1) {
      const lines = [];
      let cur = "";
      for (const word of words) {
        const trial = cur ? cur + " " + word : word;
        if (!cur || widthAt(px, trial) <= maxW) cur = trial;
        else {
          lines.push(cur);
          cur = word;
        }
      }
      if (cur) lines.push(cur);
      if (lines.length <= maxLines && lines.every((line) => widthAt(px, line) <= maxW)) {
        return { lines, fontPx: px, clipped: false };
      }
    }
  }
  return { lines: [str], fontPx: px, clipped: true };
}

export function buttonLabelFits(button, measure = measureLabel, fontPx = MIN_TEXT) {
  const maxW = button.w - BUTTON_PAD_X * 2;
  const allowWrap = button.h >= fontPx * 2.2;
  const fit = fitTextLines(button.label, maxW, fontPx, measure, { allowWrap, maxLines: 2 });
  return !fit.clipped && fit.fontPx >= MIN_TEXT && fit.lines.every((line) => measure(line, fit.fontPx) <= maxW);
}
