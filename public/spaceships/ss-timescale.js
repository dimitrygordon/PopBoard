// Shared spin rate for the on-screen viewer and the VR session.
// 1x is the real 1 g rate (one turn in about 358 s). Faster values are only for watching the ring.
export const TIME_SCALE_DEFAULT = 1;
export const TIME_SCALE_OPTIONS = [1, 10, 30, 60];

const listeners = new Set();
let current = TIME_SCALE_DEFAULT;

export function parseTimeScale(search) {
  const q = new URLSearchParams(search || (typeof location !== "undefined" ? location.search : ""));
  const raw = q.get("timeScale") ?? q.get("timescale");
  if (raw == null || raw === "") return TIME_SCALE_DEFAULT;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return TIME_SCALE_DEFAULT;
  return n;
}

export function getTimeScale() {
  return current;
}

export function setTimeScale(value) {
  const n = Number(value);
  const next = Number.isFinite(n) && n > 0 ? n : TIME_SCALE_DEFAULT;
  if (next === current) return current;
  current = next;
  for (const fn of listeners) {
    try { fn(current); } catch { /* listener failed */ }
  }
  return current;
}

export function initTimeScale(search) {
  current = parseTimeScale(search);
  return current;
}

export function onTimeScale(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function hasSpinControl(craft) {
  return !!(craft && craft.id === "centrifugal-ship");
}

export function findViewerGltf(el) {
  if (!el) return null;
  const ok = (o) => o && o.scene && typeof o.scene.traverse === "function";
  const scan = (o, depth) => {
    if (!o || typeof o !== "object" || depth > 4) return null;
    if (ok(o)) return o;
    try {
      for (const s of Object.getOwnPropertySymbols(o)) {
        if (String(s).includes("currentGLTF")) {
          const g = o[s];
          if (ok(g)) return g;
        }
      }
    } catch { /* not inspectable */ }
    return null;
  };
  return scan(el, 0) || (el.model && scan(el.model, 0));
}
