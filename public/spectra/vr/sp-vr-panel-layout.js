// Spectra VR HUD layout.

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
  const page = state.consolePage || "main";
  const buttons = [
    btn("page-main", "Main", 24, 88, 180, 112),
    btn("page-elem", "Gases", 220, 88, 180, 112),
    btn("eq-toggle", state.equationsOpen ? "Hide Eq" : "Equations", 800, 88, 200, 112),
  ];
  if (page === "main") {
    buttons.push(btn("mode-continuous", "Contin.", 24, 216, 180, 112));
    buttons.push(btn("mode-emission", "Emit", 220, 216, 160, 112));
    buttons.push(btn("mode-absorption", "Absorb", 396, 216, 180, 112));
    buttons.push(btn("mode-workbench", "Work", 592, 216, 160, 112));
    buttons.push(btn("mode-mystery", "Mystery", 768, 216, 200, 112));
    buttons.push(btn("optic-grating", "Grating", 24, 344, 200, 112));
    buttons.push(btn("optic-prism", "Prism", 240, 344, 180, 112));
    buttons.push(btn("T-down", "T -", 436, 344, 140, 112));
    buttons.push(btn("T-up", "T +", 592, 344, 140, 112));
    buttons.push(btn("z-down", "z -", 748, 344, 120, 112));
    buttons.push(btn("z-up", "z +", 884, 344, 116, 112));
    buttons.push(btn("view-1", "View 1", 24, 472, 160, 112));
    buttons.push(btn("view-2", "View 2", 200, 472, 160, 112));
    buttons.push(btn("view-3", "View 3", 376, 472, 160, 112));
    buttons.push(btn("chamber", state.chamberIn ? "Gas in" : "Gas out", 552, 472, 200, 112));
    buttons.push(btn("check", "Check", 768, 472, 180, 112));
    buttons.push(btn("balmer-3", "3-2 Ha", 24, 600, 180, 112));
    buttons.push(btn("balmer-4", "4-2 Hb", 220, 600, 180, 112));
    buttons.push(btn("balmer-5", "5-2 Hg", 416, 600, 180, 112));
    buttons.push(btn("balmer-6", "6-2 Hd", 612, 600, 180, 112));
  } else {
    ["H", "He", "Na", "Ca", "Mg", "Fe", "Ne"].forEach((el, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      buttons.push(btn("el-" + el, el, 24 + col * 240, 216 + row * 128, 220, 112));
    });
    buttons.push(btn("zoom-full", "380-750", 24, 488, 220, 112));
    buttons.push(btn("axis-nm", "nm axis", 260, 488, 200, 112));
    buttons.push(btn("axis-ev", "eV axis", 476, 488, 200, 112));
  }
  return {
    width: CONSOLE_W,
    height: CONSOLE_H,
    fontPx: MIN_TEXT,
    titlePx: 64,
    captionPx: 44,
    buttons,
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
