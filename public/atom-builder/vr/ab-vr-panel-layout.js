// Atom Builder VR: pure HUD layout, Quest 3S floors, and Tesla disclaimer strings.

export const MODULE_ID = "atom-builder";
export const SNAP_TURN_DEG = 30;
export const ALLOW_SMOOTH_YAW = false;
export const MIN_FONT_PX = 56;
export const MIN_HIT_PX = 112;
export const MIN_GUTTER_PX = 16;
export const CAPTION_FONT_PX = 56;
export const TITLE_FONT_PX = 72;
export const DRAW_CALL_BUDGET = 80;
export const TRIANGLE_BUDGET = 50000;
export const CON_W = 1024;
export const CON_H = 896;
export const BOARD_W = 1024;
export const BOARD_H = 896;
export const EQ_DRAWER_DEFAULT_OPEN = false;
export const R_ATOM = 0.36;
export const CLOUD_RADII = [0.42, 0.70, 0.88, 1.00];
export const CAPTURE_R = 0.42;

export const UNBOUND_TEXT = "Unbound nucleus (instant nucleon breakup)";
export const SHELL_CAP_DISCLAIMER = "4th cloud cap (4) is a Z <= 20 teaching simplification (real 4s holds 2, 3d holds 10)";
export const SCALE_DISCLAIMER = "NOT TO SCALE: Real nucleus is ~1/100,000 of the atom's diameter (~1.2e-15 m vs ~1e-10 m). Electron dots are enlarged to ~1/4 proton width for visibility.";
export const SCALE_CALLOUT = "Not to scale: nucleus is ~1/100,000 atom width";
export const SHELL_CALLOUT = "4th shell cap (4) simplifies Z <= 20";
export const CLOUD_DISCLAIMER = "ELECTRON CLOUDS: Electrons occupy 3D probability regions and re-sample positions; they do not travel on circular tracks. 4th shell cap (4) is a Z <= 20 teaching simplification.";
export const WOBBLE_DISCLAIMER = "VISUAL WOBBLE & METER: Nucleus jitter and the instability meter are visual cues derived from half-life, not literal physical shaking.";

export const PALETTE = Object.freeze({
  void: "#060A14",
  hud: "#111827",
  raised: "#1D2432",
  text: "#F3EAD6",
  muted: "#B8B2A6",
  gold: "#E6B84C",
  cyan: "#56B4E9",
  deep: "#2B6CB0",
  amber: "#E69F00",
  ice: "#7CE8E0",
  slate: "#94A3B8",
  orchid: "#CC79A7",
});

export const VIEWPOINTS = Object.freeze([
  { id: "table", label: "Tabletop builder", position: [0, 0, 0], yawDeg: 0 },
  { id: "nucleus", label: "Nucleus close-up", position: [0, 0, -0.52], yawDeg: 0 },
  { id: "valley", label: "Valley of stability", position: [-0.45, 0, -0.35], yawDeg: 22 },
]);

function rect(id, x, y, w, h, extra = {}) {
  return { id, x, y, w, h, width: w, height: h, ...extra };
}

export function consoleLayout() {
  const buttons = [
    rect("p-minus", 24, 112, 148, 112, { label: "-p", fontPx: 56, kind: "button" }),
    rect("p-plus", 188, 112, 148, 112, { label: "+p", fontPx: 56, kind: "button" }),
    rect("n-minus", 352, 112, 148, 112, { label: "-n", fontPx: 56, kind: "button" }),
    rect("n-plus", 516, 112, 148, 112, { label: "+n", fontPx: 56, kind: "button" }),
    rect("e-minus", 680, 112, 148, 112, { label: "-e", fontPx: 56, kind: "button" }),
    rect("e-plus", 844, 112, 156, 112, { label: "+e", fontPx: 56, kind: "button" }),
    rect("tgt-h1", 24, 240, 232, 112, { label: "H-1", fontPx: 56, kind: "button" }),
    rect("tgt-he4", 272, 240, 232, 112, { label: "He-4", fontPx: 56, kind: "button" }),
    rect("tgt-c12", 520, 240, 232, 112, { label: "C-12", fontPx: 56, kind: "button" }),
    rect("tgt-c14", 768, 240, 232, 112, { label: "C-14 (Decay)", fontPx: 56, kind: "button" }),
    rect("decay", 24, 368, 232, 112, { label: "Allow Decay", fontPx: 56, kind: "button" }),
    rect("step-back", 272, 368, 232, 112, { label: "Step Back", fontPx: 56, kind: "button" }),
    rect("predict", 520, 368, 232, 112, { label: "Predict Stable?", fontPx: 56, kind: "button" }),
    rect("clear", 768, 368, 232, 112, { label: "Clear Atom", fontPx: 56, kind: "button" }),
    rect("next-challenge", 24, 496, 232, 112, { label: "Next Challenge", fontPx: 56, kind: "button" }),
    rect("viewpoint", 272, 496, 232, 112, { label: "View (1-3)", fontPx: 56, kind: "button" }),
    rect("equations", 520, 496, 232, 112, { label: "Equations", fontPx: 56, kind: "button" }),
    rect("recenter", 768, 496, 232, 112, { label: "Recenter", fontPx: 56, kind: "button" }),
    rect("exit-vr", 24, 752, 976, 112, { label: "Exit VR", fontPx: 56, kind: "button" }),
  ];
  return {
    width: CON_W,
    height: CON_H,
    titleFontPx: TITLE_FONT_PX,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("title", 24, 20, 976, 80, { fontPx: TITLE_FONT_PX, kind: "title" }),
    buttons,
    eqDrawerOpen: EQ_DRAWER_DEFAULT_OPEN,
  };
}

export function boardLayout() {
  return {
    width: BOARD_W,
    height: BOARD_H,
    titleFontPx: 76,
    bodyFontPx: MIN_FONT_PX,
    captionFontPx: CAPTION_FONT_PX,
    title: rect("board-title", 24, 16, 976, 84, { fontPx: 76, kind: "title" }),
    buttons: [],
    captions: [
      rect("scale", 24, 620, 976, 120, { fontPx: CAPTION_FONT_PX, kind: "caption", text: SCALE_CALLOUT }),
      rect("shell", 24, 748, 976, 120, { fontPx: CAPTION_FONT_PX, kind: "caption", text: SHELL_CALLOUT }),
    ],
  };
}

export function hitTest(layout, x, y) {
  for (const b of layout.buttons) {
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

export function rectsOverlap(a, b) {
  return !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);
}

export function layoutIssues(layout) {
  const issues = [];
  if (layout.titleFontPx < TITLE_FONT_PX) issues.push("title font");
  if (layout.bodyFontPx < MIN_FONT_PX) issues.push("body font");
  const hits = layout.buttons || [];
  for (const b of hits) {
    if (b.w < MIN_HIT_PX || b.h < MIN_HIT_PX) issues.push(b.id + " hit");
    if ((b.fontPx || MIN_FONT_PX) < MIN_FONT_PX) issues.push(b.id + " font");
    if (b.x < 0 || b.y < 0 || b.x + b.w > layout.width || b.y + b.h > layout.height) issues.push(b.id + " bounds");
  }
  for (let i = 0; i < hits.length; i++) {
    for (let j = i + 1; j < hits.length; j++) {
      if (rectsOverlap(hits[i], hits[j])) issues.push(hits[i].id + " overlaps " + hits[j].id);
      const sameRow = Math.abs(hits[i].y - hits[j].y) < 8;
      const sameCol = Math.abs(hits[i].x - hits[j].x) < 8;
      if (sameRow) {
        const left = hits[i].x < hits[j].x ? hits[i] : hits[j];
        const right = left === hits[i] ? hits[j] : hits[i];
        const gap = right.x - (left.x + left.w);
        if (gap >= 0 && gap < MIN_GUTTER_PX) issues.push(left.id + " gutter " + right.id);
      }
      if (sameCol) {
        const top = hits[i].y < hits[j].y ? hits[i] : hits[j];
        const bot = top === hits[i] ? hits[j] : hits[i];
        const gap = bot.y - (top.y + top.h);
        if (gap >= 0 && gap < MIN_GUTTER_PX) issues.push(top.id + " gutter " + bot.id);
      }
    }
  }
  return issues;
}

export function originHeight(headY) {
  const y = (Number(headY) || 1.2) - 0.15;
  return Math.max(0.85, Math.min(1.45, y));
}

export function packNucleons(count) {
  const pts = [];
  const n = Math.max(0, count | 0);
  for (let i = 0; i < n; i++) {
    const u = (i + 0.5) / Math.max(1, n);
    const a = i * 2.399963;
    const y = 1 - 2 * u;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const rad = 0.42 * Math.cbrt(u);
    pts.push([rad * r * Math.cos(a), rad * y, rad * r * Math.sin(a)]);
  }
  return pts;
}
