// Split-World Gravity Sandbox VR: every student-facing word, in one place, so tests T11 and T12 can audit it.
// Hard rules (spec section 2): no digits, no questions, no task copy, and nothing that mentions air, drag, vacuum or
// density. The headset shows only the world names on the in-world switcher icons; everything else is an icon.
export const WORLD_NAMES = Object.freeze({ earth: "Earth", moon: "Moon", mars: "Mars", jupiter: "Jupiter", iss: "ISS" });

/** Flat page chrome and accessible names (screen readers and hover titles). Not drawn in the headset. */
export const UI = Object.freeze({
  title: "Split-World Gravity Sandbox",
  back: "Back",
  enterVR: "Enter VR",
  inVR: "In VR",
  vrNote: "VR needs a headset browser.",
  description: "One room split down the middle by a glowing wall. Each half can be Earth, the Moon, Mars, Jupiter or the space station. Pick things up, drop them, throw them across the wall, and watch the paths they leave.",
  canvas: "The split room. Press and hold an object to carry it, and flick to throw it. Swipe empty space to look around.",
  leftWorld: "Left world",
  rightWorld: "Right world",
  reset: "Put everything back",
  resetShort: "Reset",
  exitPreview: "Exit VR Preview",
  xrHint: "Grab any object and drop or toss it across the glowing wall",
  pause: "Pause",
  resume: "Resume",
  rigLeft: "Left drop and launch",
  rigRight: "Right drop and launch",
  holdTwo: "Hold two",
  dropTogether: "Let go together",
  loading: "Loading the sandbox",
  noGL: "This device could not start the graphics.",
  noVR: "Could not start VR.",
});

/** Every string a student can see or hear, flattened, for the audit. */
export function studentStrings() { return [...Object.values(WORLD_NAMES), ...Object.values(UI)]; }

/** The audit itself (T11, T12): returns the list of problems, empty when the copy is clean. */
const BANNED = /\b(air|drag|vacuum|density|dense|atmosphere|predict|check|correct|wrong|enter your|how long|how far|score|quiz|answer|gravity is|m\/s|kg|seconds?)\b/i;
export function auditStrings(list) {
  const bad = [];
  for (const s of list) {
    const t = String(s);
    if (/\d/.test(t)) bad.push("digit: " + t);
    if (/\?/.test(t)) bad.push("question: " + t);
    if (BANNED.test(t.replace(/Enter VR/g, ""))) bad.push("banned word: " + t);
  }
  return bad;
}
