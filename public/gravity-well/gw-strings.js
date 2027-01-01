// Gravity Well Sandbox VR: every student-facing word, in one place, so the tests can audit it.
// Dimitry's rules: a pure sandbox. No numbers, no readouts, no inputs, no prompts, no quiz. In the headset the only
// text is the name label on each object. The flat page has accessible names for its icon buttons only.
import { MARBLES, SUNS } from "./gw-config.js";

export const BODY_NAMES = Object.freeze(Object.fromEntries(MARBLES.map((m) => [m.body, m.name])));
export const SUN_NAMES = Object.freeze(Object.fromEntries(Object.values(SUNS).map((s) => [s.id, s.name])));

/** Flat page chrome and accessible names (screen readers and hover titles). Not drawn in the headset. */
export const UI = Object.freeze({
  title: "Gravity Well Sandbox",
  back: "Back",
  enterVR: "Enter VR",
  inVR: "In VR",
  vrNote: "VR needs a headset browser.",
  description: "A glowing rubber sheet with a sun pressing a well into the middle, and a tray of marbles from Pluto to Jupiter. Flick a marble across the sheet and watch the path it draws, light up the sweeping fans, and listen to the orbits ring.",
  canvas: "The gravity well. Drag across the sheet and let go to send a marble around the sun. Drag outside the sheet to look around.",
  sunLight: "Red Dwarf",
  sunMedium: "Yellow Star",
  sunHeavy: "White Star",
  heavier: "Heavier sun",
  lighter: "Lighter sun",
  wedges: "Glow fans",
  reset: "Clear everything",
  resetShort: "Reset",
  exitPreview: "Exit VR Preview",
  xrHint: "Flick a marble across the sheet to watch orbits curve around the star",
  pause: "Pause",
  resume: "Resume",
  controls: "Sandbox controls",
  loading: "Loading the sandbox",
  noGL: "This device could not start the graphics.",
  noVR: "Could not start VR.",
});

/** Every string a student can see or hear, flattened, for the audit. */
export function studentStrings() { return [...Object.values(BODY_NAMES), ...Object.values(SUN_NAMES), ...Object.values(UI)]; }

const BANNED = /\b(predict|guess|check|correct|wrong|enter your|how long|how far|score|quiz|answer|worksheet|period|semi-major|velocity|speed|mass of|kg|seconds?|metres?|meters?|law)\b/i;
/** The audit: returns the list of problems, empty when the copy is clean. */
export function auditStrings(list) {
  const bad = [];
  for (const s of list) {
    const t = String(s);
    if (/\d/.test(t)) bad.push("digit: " + t);
    if (/\?/.test(t)) bad.push("question: " + t);
    if (BANNED.test(t)) bad.push("banned word: " + t);
  }
  return bad;
}
