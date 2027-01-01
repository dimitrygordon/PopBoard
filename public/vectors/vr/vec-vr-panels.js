// Vectors VR canvas painters for the world-space console and telemetry board.

import { PRESETS, derived, formatN, formatDeg } from "./vec-vr-model.js";
import { layoutConsole, layoutBoard, MIN_TEXT } from "./vec-vr-panel-layout.js";

const PAL = {
  bg: "#131B26",
  surface: "#1C2736",
  text: "#F4EFE6",
  muted: "#B9C4D4",
  sky: "#56B4E9",
  orange: "#E6A82E",
  green: "#009E73",
  yellow: "#F0E442",
  vermillion: "#D55E00",
  purple: "#CC79A7",
};


// Wrap on spaces using measureText. Never shrink below the 56 px floor.
export function wrapTextLines(measureWidth, text, maxW) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";
  for (const word of words) {
    const test = line ? line + " " + word : word;
    if (line && measureWidth(test) > maxW) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

export function fitWrappedText(ctx, text, maxW, fontPx = MIN_TEXT, weight = "700") {
  const px = Math.max(MIN_TEXT, Number(fontPx) || MIN_TEXT);
  ctx.font = weight + " " + px + "px system-ui, sans-serif";
  const lines = wrapTextLines((t) => ctx.measureText(t).width, text, maxW);
  return { px, lines };
}

function roundRect(ctx, x, y, w, h, r) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function drawButton(ctx, b, active, hover) {
  const isExit = b.id === "exit";
  roundRect(ctx, b.x, b.y, b.w, b.h, 16);
  ctx.fillStyle = isExit ? "#2A1B18" : active ? PAL.orange : hover ? "#243447" : PAL.surface;
  ctx.fill();
  ctx.lineWidth = isExit ? 3 : hover || active ? 5 : 3;
  ctx.strokeStyle = isExit ? PAL.vermillion : active ? PAL.text : hover ? PAL.yellow : PAL.sky;
  ctx.stroke();
  ctx.fillStyle = isExit ? PAL.text : active ? "#0E141B" : PAL.text;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const fitted = fitWrappedText(ctx, b.label, b.w - 24, MIN_TEXT, "700");
  const lh = fitted.px * 1.05;
  const start = b.y + b.h / 2 - ((fitted.lines.length - 1) * lh) / 2;
  fitted.lines.forEach((line, i) => {
    ctx.fillText(line, b.x + b.w / 2, start + i * lh);
  });
}

function wrapText(ctx, text, x, y, maxW, lh) {
  const words = String(text).split(" ");
  let line = "";
  let yy = y;
  for (const w of words) {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxW) {
      ctx.fillText(line, x, yy);
      line = w;
      yy += lh;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, yy);
  return yy;
}

export function paintConsole(ctx, state, hoverId) {
  const layout = layoutConsole(state);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.sky;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 64px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Vectors Console", 24, 48);
  const active = {
    "preset-345": state.preset === "right345",
    "preset-120": state.preset === "symmetric120",
    "preset-asym": state.preset === "asymmetric",
    "eq-toggle": !!state.equationsOpen,
    lock: !!state.extra,
  };
  for (const b of layout.buttons) drawButton(ctx, b, !!active[b.id], hoverId === b.id);
  ctx.fillStyle = PAL.muted;
  ctx.textAlign = "left";
  const hintMax = layout.width - 48;
  let hintY = 372;
  const hints = ["Point + trigger preset or Lock", "Locks when net force is near zero"];
  if (state.equationsOpen) hints.push("|A x B| = |A||B|sin(phi)");
  for (const hint of hints) {
    const fitted = fitWrappedText(ctx, hint, hintMax, MIN_TEXT, "600");
    const lh = fitted.px * 1.08;
    for (const line of fitted.lines) {
      ctx.fillText(line, 24, hintY);
      hintY += lh;
    }
    hintY += 8;
  }
  return layout;
}

export function paintBoard(ctx, state) {
  const layout = layoutBoard();
  const d = derived(state);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.purple;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 64px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const presetLabel = (PRESETS[state.preset] && PRESETS[state.preset].label) || state.preset;
  ctx.fillText("Telemetry: " + presetLabel, 28, 52);

  const crossAbs = Math.abs(d.cross);
  const crossStr = Math.abs(crossAbs - Math.round(crossAbs)) < 0.005 ? String(Math.round(crossAbs)) : formatN(crossAbs, 2);
  ctx.font = "600 56px ui-monospace, monospace";
  const lines = [
    "|R| " + formatN(d.sum.mag, 2) + " N @ " + formatDeg(d.sum.deg) + " deg",
    "Equilibrant " + formatN(d.equilibrant.mag, 2) + " N @ " + formatDeg(d.equilibrant.deg) + " deg",
    "A dot B = " + formatN(d.dot, 2),
    "|A x B| = " + crossStr + "   area pedestal",
    "Lock tol " + formatN(d.tolerance, 2) + " N   " + (d.locked ? "Locked" : "Not locked"),
    "Right-hand: A x B " + (d.cross >= 0 ? "UP +Y" : "DOWN -Y"),
  ];
  lines.forEach((t, i) => {
    ctx.fillStyle = i === 4 ? PAL.yellow : PAL.text;
    ctx.fillText(t, 28, 130 + i * 70);
  });
  return layout;
}
