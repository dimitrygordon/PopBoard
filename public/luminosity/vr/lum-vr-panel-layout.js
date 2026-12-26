// Luminosity VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.

export const MIN_TEXT = 56;
export const MIN_HIT = 112;
export const CONSOLE_W = 1024;
export const CONSOLE_H = 896;
export const BOARD_W = 1280;
export const BOARD_H = 1152;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const HUD_REDRAW_HZ = 15;
export const PANEL_PAD = 36;
export const GRID_COLS = 4;
export const GRID_GAP = 16;
export const BTN_W = 226;
export const BTN_H = 112;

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
  const widths = new Set(layout.buttons.map((b) => b.w));
  const heights = new Set(layout.buttons.map((b) => b.h));
  if (widths.size !== 1 || heights.size !== 1) return false;
  for (const b of layout.buttons) {
    if (b.w < MIN_HIT || b.h < MIN_HIT) return false;
    if (b.x < PANEL_PAD || b.x + b.w > layout.width - PANEL_PAD) return false;
    if (b.y + b.h > layout.height - PANEL_PAD) return false;
  }
  return !layoutHasOverlap(layout.buttons);
}

function place(items) {
  return items.map((item, i) => {
    const col = i % GRID_COLS;
    const row = Math.floor(i / GRID_COLS);
    return {
      id: item[0],
      label: item[1],
      x: PANEL_PAD + col * (BTN_W + GRID_GAP),
      y: 112 + row * 124,
      w: BTN_W,
      h: BTN_H,
    };
  });
}

export function layoutConsole(state = {}) {
  const page = state.consolePage || "main";
  const items = [
    ["page-main", "Main"],
    ["page-stars", "Stars"],
    ["eq-toggle", state.equationsOpen ? "Hide eqs" : "Eqs"],
  ];
  if (page === "main") {
    items.push(
      ["mode-shell", "Shell"],
      ["mode-builder", "Build"],
      ["mode-compare", "Compare"],
      ["dist-half", "1/2 d"],
      ["dist-1x", "1 d"],
      ["dist-2x", "2 d"],
      ["dist-3x", "3 d"],
      ["dist-10pc", "10 pc"],
      ["L-down", "L -"],
      ["L-up", "L +"],
      ["d-down", "d -"],
      ["d-up", "d +"],
      ["A-down", "A -"],
      ["A-up", "A +"],
      ["view-1", "View 1"],
      ["view-2", "View 2"],
      ["view-3", "View 3"],
      ["graph-scale", state.graphLog ? "Log axes" : "Linear"],
      ["reset", "Reset"],
    );
  } else {
    items.push(
      ["preset-sirius", "Sirius"],
      ["preset-vega", "Vega"],
      ["preset-sun", "Sun"],
      ["preset-proxima", "Proxima"],
      ["preset-betelgeuse", "Betel"],
      ["preset-rigel", "Rigel"],
      ["preset-deneb", "Deneb"],
      ["R-down", "R -"],
      ["R-up", "R +"],
      ["T-down", "T -"],
      ["T-up", "T +"],
      ["reset", "Reset"],
    );
  }
  return {
    width: CONSOLE_W,
    height: CONSOLE_H,
    fontPx: MIN_TEXT,
    titlePx: 68,
    captionPx: 56,
    buttons: place(items),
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
    plot: { x: 36, y: 700, w: 1208, h: 240 },
    textMaxW: 1208,
    rowW: 1208,
    valueMaxFrac: 0.48,
    labelValueGap: 24,
  };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
