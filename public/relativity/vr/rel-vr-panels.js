// Relativity VR canvas painters for the world-space console and telemetry board.

import { derived, TEACHER_NOTE, formatFixed } from "./rel-vr-model.js";
import { layoutConsole, layoutBoard, MIN_TEXT } from "./rel-vr-panel-layout.js";

const PAL = {
  bg: "#131B26",
  surface: "#1C2736",
  borderIdle: "#33465E",
  hoverBg: "#243447",
  exitBg: "#2A1B18",
  text: "#F4EFE6",
  muted: "#B9C4D4",
  sky: "#56B4E9",
  orange: "#E6A82E",
  green: "#009E73",
  yellow: "#F0E442",
  vermillion: "#D55E00",
  purple: "#CC79A7",
};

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
  const isExit = b.id === "exit-vr";
  roundRect(ctx, b.x, b.y, b.w, b.h, 20);
  if (isExit) {
    ctx.fillStyle = PAL.exitBg;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = PAL.vermillion;
    ctx.stroke();
    ctx.fillStyle = PAL.text;
  } else {
    ctx.fillStyle = active ? PAL.orange : hover ? PAL.hoverBg : PAL.surface;
    ctx.fill();
    ctx.lineWidth = hover || active ? 4 : 2;
    ctx.strokeStyle = active ? PAL.yellow : hover ? PAL.sky : PAL.borderIdle;
    ctx.stroke();
    ctx.fillStyle = active ? "#0B1018" : PAL.text;
  }
  ctx.font = "700 " + MIN_TEXT + "px Inter, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2);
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
  ctx.fillText("Relativity Console", 24, 48);
  const active = {
    "bench-clock": state.bench === "clock",
    "bench-length": state.bench === "length",
    "bench-simul": state.bench === "simultaneity",
    "bench-mink": state.bench === "minkowski",
    "eq-toggle": !!state.equationsOpen,
    play: !!state.playing,
  };
  for (const b of layout.buttons) drawButton(ctx, b, !!active[b.id], hoverId === b.id);
  ctx.fillStyle = PAL.muted;
  ctx.font = "56px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("\u03b2 " + formatFixed(state.beta, 3) + "   \u03b3 " + formatFixed(derived(state).gamma, 3), 24, 372);
  ctx.fillText("No Lightspeed Ride in VR", 24, 432);
  if (state.equationsOpen) {
    wrapText(ctx, "\u03b3, time interval = \u03b3 \u00d7 proper time, L = L0/\u03b3, tan \u03b1 = \u03b2", 24, 492, 1312, 56);
  }
  return layout;
}

export function paintBoard(ctx, state) {
  const layout = layoutBoard();
  const d = derived(state);
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.strokeStyle = PAL.orange;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, layout.width - 16, layout.height - 16);
  ctx.fillStyle = PAL.text;
  ctx.font = "700 64px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText("Telemetry  " + state.bench, 28, 52);

  ctx.font = "600 58px ui-monospace, monospace";
  const lines = [
    "c = 299,792,458 m/s",
    "\u03b2 " + formatFixed(d.beta, 3) + "    \u03b3 " + formatFixed(d.gamma, 3),
    "time interval = \u03b3 \u00d7 proper time",
    "length along motion = L0/\u03b3",
    "length across motion = L0",
    "u' / c = " + formatFixed(d.uPrimeBeta, 3),
    "tan \u03b1 = \u03b2 = " + formatFixed(d.tanAlpha, 3),
    "Twin 0.8c: 10.00 yr to " + formatFixed(d.twin.travelerYears, 2) + " yr",
    "s\u00b2 = (c t)\u00b2 - x\u00b2   invariant",
  ];
  lines.forEach((t, i) => {
    ctx.fillStyle = i === 7 ? PAL.yellow : PAL.text;
    ctx.fillText(t, 28, 112 + i * 58);
  });

  ctx.fillStyle = PAL.muted;
  ctx.font = "56px system-ui, sans-serif";
  ctx.font = "58px system-ui, sans-serif";
  // Two lines, no maxWidth squeeze. Top of the first line sits below the invariant line.
  const noteLines = [TEACHER_NOTE.replace(/ in the lab frame\.$/, ""), "in the lab frame."];
  ctx.fillText(noteLines[0], 28, 656);
  ctx.fillText(noteLines[1], 28, 720);
  return layout;
}
