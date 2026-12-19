// Luminosity VR HUD layout. Quest 3S floors: text >= 56 px, hits >= 112 px, zero overlap.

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
  const page = state.consolePage || "main";
  const buttons = [];
  buttons.push(btn("page-main", "Main", 24, 88, 180, 112));
  buttons.push(btn("page-stars", "Stars", 220, 88, 180, 112));
  buttons.push(btn("eq-toggle", state.equationsOpen ? "Hide Eq" : "Equations", 820, 88, 180, 112));

  if (page === "main") {
    buttons.push(btn("mode-shell", "Shell", 24, 216, 180, 112));
    buttons.push(btn("mode-builder", "Builder", 220, 216, 200, 112));
    buttons.push(btn("mode-compare", "Compare", 436, 216, 200, 112));
    buttons.push(btn("dist-half", "1/2x d", 24, 344, 180, 112));
    buttons.push(btn("dist-1x", "1 d", 220, 344, 140, 112));
    buttons.push(btn("dist-2x", "2 d", 376, 344, 140, 112));
    buttons.push(btn("dist-3x", "3 d", 532, 344, 140, 112));
    buttons.push(btn("dist-10pc", "10 pc", 688, 344, 160, 112));
    buttons.push(btn("L-down", "L -", 24, 472, 140, 112));
    buttons.push(btn("L-up", "L +", 180, 472, 140, 112));
    buttons.push(btn("d-down", "d -", 336, 472, 140, 112));
    buttons.push(btn("d-up", "d +", 492, 472, 140, 112));
    buttons.push(btn("A-down", "A -", 648, 472, 140, 112));
    buttons.push(btn("A-up", "A +", 804, 472, 140, 112));
    buttons.push(btn("view-1", "View 1", 24, 600, 180, 112));
    buttons.push(btn("view-2", "View 2", 220, 600, 180, 112));
    buttons.push(btn("view-3", "View 3", 416, 600, 180, 112));
    buttons.push(btn("graph-scale", state.graphLog ? "Log axes" : "Linear", 612, 600, 200, 112));
  } else {
    const names = [
      ["preset-sirius", "Sirius"],
      ["preset-vega", "Vega"],
      ["preset-sun", "Sun"],
      ["preset-proxima", "Proxima"],
      ["preset-betelgeuse", "Betelgeuse"],
      ["preset-rigel", "Rigel"],
      ["preset-deneb", "Deneb"],
    ];
    names.forEach((n, i) => {
      const col = i % 3;
      const row = Math.floor(i / 3);
      buttons.push(btn(n[0], n[1], 24 + col * 320, 216 + row * 128, 300, 112));
    });
    buttons.push(btn("R-down", "R -", 24, 600, 140, 112));
    buttons.push(btn("R-up", "R +", 180, 600, 140, 112));
    buttons.push(btn("T-down", "T -", 336, 600, 140, 112));
    buttons.push(btn("T-up", "T +", 492, 600, 140, 112));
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
  return {
    width: BOARD_W,
    height: BOARD_H,
    fontPx: MIN_TEXT,
    titlePx: 64,
    captionPx: 44,
    buttons: [],
  };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}
