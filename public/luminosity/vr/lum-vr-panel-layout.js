// Luminosity VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.
// Own layout, no dependency on #295.

export const MIN_TEXT = 56;
export const PANEL_FONT = 72;
export const MIN_HIT = 112;
export const STANDARD_CANVAS_PX = 1024;
export const STANDARD_WORLD_M = 0.80;
export const EXIT_VR_ID = "exit-vr";
export const EXIT_VR_LABEL = "Exit VR";
export const EXIT_VR_FILL = "#2A1B18";
export const EXIT_VR_BORDER = "#D55E00";
export const EXIT_VR_TEXT = "#F4EFE6";
export const CONSOLE_W = 900;
export const CONSOLE_H = 1400;
export const BOARD_W = 900;
export const BOARD_H = 1520;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const HUD_REDRAW_HZ = 15;
export const PANEL_PAD = 16;
export const GRID_COLS = 2;
export const GRID_GAP = 16;
export const BTN_PAD = 12;
export const BTN_H = 160;
export const BTN_W = Math.floor((CONSOLE_W - PANEL_PAD * 2 - GRID_GAP * (GRID_COLS - 1)) / GRID_COLS);
export const BUTTON_TOP = 108;
export const ROW_PITCH = BTN_H + GRID_GAP;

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

export function minButtonGap(buttons) {
  let gap = Infinity;
  for (let i = 0; i < buttons.length; i++) {
    for (let j = i + 1; j < buttons.length; j++) {
      const a = buttons[i];
      const b = buttons[j];
      const gapX = Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w);
      const gapY = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
      const separated = Math.max(gapX, gapY);
      if (separated < gap) gap = separated;
    }
  }
  return gap;
}

export function wrapLabelLines(label, maxW, measure) {
  const text = String(label);
  if (measure(text) <= maxW) return [text];
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const next = line ? line + " " + word : word;
    if (line && measure(next) > maxW) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function hitPxAtStandardScale(buttonCanvasPx, canvasPx, worldM) {
  return buttonCanvasPx * (worldM / canvasPx) * (STANDARD_CANVAS_PX / STANDARD_WORLD_M);
}

export function layoutMeetsFloors(layout) {
  if (layout.fontPx < MIN_TEXT) return false;
  if (layout.captionPx < MIN_TEXT) return false;
  const grid = layout.buttons.filter((b) => b.id !== EXIT_VR_ID);
  const widths = new Set(grid.map((b) => b.w));
  const heights = new Set(grid.map((b) => b.h));
  if (grid.length && (widths.size !== 1 || heights.size !== 1)) return false;
  for (const b of layout.buttons) {
    if (b.w < MIN_HIT || b.h < MIN_HIT) return false;
    if (b.x < PANEL_PAD || b.x + b.w > layout.width - PANEL_PAD) return false;
    if (b.y + b.h > layout.height - PANEL_PAD) return false;
  }
  if (layoutHasOverlap(layout.buttons)) return false;
  return minButtonGap(layout.buttons) >= GRID_GAP;
}

function exitButton(width, y) {
  return {
    id: EXIT_VR_ID,
    label: EXIT_VR_LABEL,
    x: PANEL_PAD,
    y,
    w: width - PANEL_PAD * 2,
    h: BTN_H,
  };
}

function place(items) {
  return items.map((item, i) => {
    const col = i % GRID_COLS;
    const row = Math.floor(i / GRID_COLS);
    return {
      id: item[0],
      label: item[1],
      x: PANEL_PAD + col * (BTN_W + GRID_GAP),
      y: BUTTON_TOP + row * ROW_PITCH,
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
    ["page-adjust", "Adjust"],
    ["page-distance", "Distance"],
  ];
  if (page === "main") {
    items.push(
      ["caption-toggle", state.captionOpen ? "Hide caption" : "Caption"],
      ["eq-toggle", state.equationsOpen ? "Hide equations" : "Equations"],
      ["mode-shell", "Shell"],
      ["mode-builder", "Builder"],
      ["mode-compare", "Compare"],
      ["graph-scale", state.graphLog ? "Log axes" : "Linear"],
      ["view-1", "View 1"],
      ["view-2", "View 2"],
      ["view-3", "View 3"],
      ["reset", "Reset"],
    );
  } else if (page === "adjust") {
    items.push(
      ["L-down", "L -"],
      ["L-up", "L +"],
      ["d-down", "d -"],
      ["d-up", "d +"],
      ["A-down", "A -"],
      ["A-up", "A +"],
      ["R-down", "R -"],
      ["R-up", "R +"],
      ["T-down", "T -"],
      ["T-up", "T +"],
      ["reset", "Reset"],
    );
  } else if (page === "distance") {
    items.push(
      ["dist-half", "1/2 d"],
      ["dist-1x", "1 d"],
      ["dist-2x", "2 d"],
      ["dist-3x", "3 d"],
      ["dist-10pc", "10 pc"],
      ["reset", "Reset"],
    );
  } else {
    items.push(
      ["preset-sirius", "Sirius"],
      ["preset-vega", "Vega"],
      ["preset-sun", "Sun"],
      ["preset-proxima", "Proxima"],
      ["preset-betelgeuse", "Betelgeuse"],
      ["preset-rigel", "Rigel"],
      ["preset-deneb", "Deneb"],
      ["reset", "Reset"],
    );
  }
  const grid = place(items);
  const last = grid[grid.length - 1];
  const exitY = last.y + last.h + GRID_GAP;
  const buttons = grid.concat([exitButton(CONSOLE_W, exitY)]);
  const exit = buttons[buttons.length - 1];
  const contentH = state.equationsOpen ? exit.y + exit.h + 200 : exit.y + exit.h + PANEL_PAD;
  return {
    width: CONSOLE_W,
    height: contentH,
    fontPx: PANEL_FONT,
    titlePx: PANEL_FONT,
    captionPx: PANEL_FONT,
    buttons,
    equationsOpen: !!state.equationsOpen,
    footerY: exit.y + exit.h + 72,
  };
}

export function layoutBoard() {
  const exitY = BOARD_H - PANEL_PAD - BTN_H;
  return {
    width: BOARD_W,
    height: BOARD_H,
    fontPx: PANEL_FONT,
    titlePx: PANEL_FONT,
    captionPx: PANEL_FONT,
    buttons: [exitButton(BOARD_W, exitY)],
    plot: { x: 20, y: 1040, w: 860, h: 250 },
    captionY: 140,
    captionLineH: 88,
    textMaxW: 860,
    rowW: 860,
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
