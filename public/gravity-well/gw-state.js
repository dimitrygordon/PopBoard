// Gravity Well Sandbox VR: URL state. Every param is optional, invalid values fall back to defaults and never throw,
// and unknown params (shot, xrsim, lowend, calm, ...) survive a round trip.
import { SUNS, DEFAULT_SUN } from "./gw-config.js";

export const DEFAULTS = Object.freeze({ sun: DEFAULT_SUN, wedges: false, ui: true });
const KNOWN = new Set(["sun", "wedges", "ui"]);

export function parseState(input) {
  let qs = String(input == null ? "" : input);
  try { if (/^[a-z]+:\/\//i.test(qs)) qs = new URL(qs).search; } catch { qs = ""; }
  qs = qs.split("#")[0];
  const p = new URLSearchParams(qs.startsWith("?") ? qs.slice(1) : qs.includes("?") ? qs.slice(qs.indexOf("?") + 1) : qs);
  const sun = String(p.get("sun") || "").toLowerCase();
  const extra = []; for (const [k, v] of p) if (!KNOWN.has(k)) extra.push([k, v]);
  return { sun: SUNS[sun] ? sun : DEFAULTS.sun, wedges: p.get("wedges") === "1", ui: p.get("ui") !== "0", extra };
}

export function serializeState(s) {
  const p = new URLSearchParams();
  if (s.sun !== DEFAULTS.sun) p.set("sun", s.sun);
  if (s.wedges) p.set("wedges", "1");
  if (s.ui === false) p.set("ui", "0");
  for (const [k, v] of s.extra || []) p.append(k, v);
  return p.toString();
}
