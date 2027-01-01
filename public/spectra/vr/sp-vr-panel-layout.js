// Spectra VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.
// Own layout, no dependency on #295.

export const MIN_TEXT = 56;
export const PANEL_FONT = 72;
export const MIN_HIT = 112;
export const CONSOLE_W = 960;
export const CONSOLE_H = 1500;
export const BOARD_W = 920;
export const BOARD_H = 1400;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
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
  if (layoutHasOverlap(layout.buttons)) return false;
  return minButtonGap(layout.buttons) >= GRID_GAP;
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
    ["page-elem", "Gases"],
    ["page-tune", "Tune"],
    ["eq-toggle", state.equationsOpen ? "Hide equations" : "Equations"],
  ];
  if (page === "main") {
    items.push(
      ["mode-continuous", "Continuous"],
      ["mode-emission", "Emission"],
      ["mode-absorption", "Absorption"],
      ["mode-workbench", "Workbench"],
      ["mode-mystery", "Mystery"],
      ["reset", "Reset"],
      ["view-1", "View 1"],
      ["view-2", "View 2"],
      ["view-3", "View 3"],
      ["check", "Check"],
    );
  } else if (page === "tune") {
    items.push(
      ["optic-grating", "Grating"],
      ["optic-prism", "Prism"],
      ["T-down", "T -"],
      ["T-up", "T +"],
      ["z-down", "z -"],
      ["z-up", "z +"],
      ["chamber", state.chamberIn ? "Gas in" : "Gas out"],
      ["reset", "Reset"],
      ["balmer-3", "3-2 Ha"],
      ["balmer-4", "4-2 Hb"],
      ["balmer-5", "5-2 Hg"],
      ["balmer-6", "6-2 Hd"],
    );
  } else {
    items.push(
      ["el-H", "H"],
      ["el-He", "He"],
      ["el-Na", "Na"],
      ["el-Ca", "Ca"],
      ["el-Mg", "Mg"],
      ["el-Fe", "Fe"],
      ["el-Ne", "Ne"],
      ["zoom-full", "380-750"],
      ["axis-nm", "nm axis"],
      ["axis-ev", "eV axis"],
    );
  }
  const buttons = place(items);
  const last = buttons[buttons.length - 1];
  const contentH = state.equationsOpen ? last.y + last.h + 200 : last.y + last.h + PANEL_PAD;
  return {
    width: CONSOLE_W,
    height: contentH,
    fontPx: PANEL_FONT,
    titlePx: PANEL_FONT,
    captionPx: PANEL_FONT,
    buttons,
    equationsOpen: !!state.equationsOpen,
    footerY: last.y + last.h + 72,
  };
}

export function layoutBoard() {
  return {
    width: BOARD_W,
    height: BOARD_H,
    fontPx: PANEL_FONT,
    titlePx: PANEL_FONT,
    captionPx: PANEL_FONT,
    buttons: [],
    rowW: 880,
    valueMaxFrac: 0.48,
    labelValueGap: 24,
    plot: { x: 20, y: 560, w: 880, h: 280 },
  };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
