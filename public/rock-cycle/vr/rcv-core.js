// Shelf slots, snap-turn guards, height detect, and budget helpers. No DOM.

import { SNAP_TURN_DEG, SEATED_Y, STANDING_Y, MAX_DRAW_CALLS, MAX_TRIANGLES, CRYSTAL_CAP, SEDIMENT_CAP } from "./rcv-layout.js";

export function createShelf() {
  return [null, null, null];
}

export function saveShelfSlot(shelf, slot, specimen) {
  const next = [shelf[0] || null, shelf[1] || null, shelf[2] || null];
  const i = Math.max(0, Math.min(2, slot | 0));
  next[i] = specimen ? { ...specimen } : null;
  return next;
}

export function snapTurnGuard(deltaDeg) {
  const d = Number(deltaDeg);
  if (d === SNAP_TURN_DEG || d === -SNAP_TURN_DEG) return { ok: true, deltaDeg: d };
  return { ok: false, deltaDeg: 0, reason: "snap-only-30" };
}

export function detectStance(camY, isPresenting) {
  if (!isPresenting) return null;
  const y = Number(camY);
  if (!(y > 0.3)) return null;
  return y < 1.35 ? "seated" : "standing";
}

export function pedestalHeight(stance) {
  return stance === "standing" ? STANDING_Y : SEATED_Y;
}

export function firstTrackedPose(prev, { isPresenting, camY }) {
  if (prev && prev.locked) return prev;
  const stance = detectStance(camY, isPresenting);
  if (!stance) return prev || { locked: false, stance: "seated", height: SEATED_Y };
  return { locked: true, stance, height: pedestalHeight(stance) };
}

export function budgetOk(stats) {
  const calls = Number(stats && stats.drawCalls) || 0;
  const tris = Number(stats && stats.triangles) || 0;
  return {
    drawCalls: calls,
    triangles: tris,
    ok: calls <= MAX_DRAW_CALLS && tris <= MAX_TRIANGLES,
    maxDrawCalls: MAX_DRAW_CALLS,
    maxTriangles: MAX_TRIANGLES,
  };
}

export function clampInstances(kind, n) {
  const cap = kind === "sediment" ? SEDIMENT_CAP : CRYSTAL_CAP;
  return Math.max(0, Math.min(cap, Math.floor(n) || 0));
}

export function createDirtyFlags() {
  return {
    consoleDirty: true,
    ptBoardDirty: true,
    webBoardDirty: true,
    shelfDirty: true,
  };
}

export function markAllDirty(flags) {
  flags.consoleDirty = true;
  flags.ptBoardDirty = true;
  flags.webBoardDirty = true;
  flags.shelfDirty = true;
  return flags;
}
