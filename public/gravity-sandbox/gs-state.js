// Split-World Gravity Sandbox VR: URL state (spec section 8). Every param is optional, invalid values fall back to
// defaults and never throw, and unknown params survive a round trip (same rule as Night Sky's ns-state.js).
import { WORLD_ORDER } from "./gs-config.js";

export const DEFAULTS = Object.freeze({ left: "earth", right: "moon", lock: Object.freeze([]), ui: true, v: 1 });
const KNOWN = new Set(["left", "right", "lock", "ui", "v"]);
const world = (s, d) => (s && WORLD_ORDER.includes(String(s).toLowerCase()) ? String(s).toLowerCase() : d);

/** Parse a query string or URL. Returns { left, right, lock: ["left"|"right"], ui, v, extra: [[k, v], ...] }. */
export function parseState(input) {
  let qs = String(input == null ? "" : input);
  try { if (/^[a-z]+:\/\//i.test(qs)) qs = new URL(qs).search; } catch { qs = ""; }
  qs = qs.split("#")[0]; const p = new URLSearchParams(qs.startsWith("?") ? qs.slice(1) : qs.includes("?") ? qs.slice(qs.indexOf("?") + 1) : qs);
  const lock = [...new Set(String(p.get("lock") || "").split(",").map((s) => s.trim().toLowerCase()).filter((s) => s === "left" || s === "right"))];
  const v = Number.parseInt(p.get("v") || "", 10);
  const extra = []; for (const [k, val] of p) if (!KNOWN.has(k)) extra.push([k, val]);
  return { left: world(p.get("left"), DEFAULTS.left), right: world(p.get("right"), DEFAULTS.right), lock, ui: p.get("ui") !== "0", v: Number.isFinite(v) && v > 0 ? v : DEFAULTS.v, extra };
}

/** Serialize back, dropping defaults so a fresh Earth | Moon load keeps a clean URL. Unknown params are kept. */
export function serializeState(s) {
  const p = new URLSearchParams();
  if (s.left !== DEFAULTS.left) p.set("left", s.left);
  if (s.right !== DEFAULTS.right) p.set("right", s.right);
  if (s.lock && s.lock.length) p.set("lock", s.lock.join(","));
  if (s.ui === false) p.set("ui", "0");
  if (s.v && s.v !== DEFAULTS.v) p.set("v", String(s.v));
  for (const [k, v] of s.extra || []) p.append(k, v);
  return p.toString().replace(/%2C/g, ",");
}
