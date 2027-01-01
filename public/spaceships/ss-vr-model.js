// Pure VR layout and challenge logic for the Spaceships lab. No three.js here so node tests can import it.
// The headset session in ss-vr.js uses these numbers and the same GLB the on-screen viewer loads.

export const MODE_LINE = "3D on this screen, AR in your space, or VR on a Meta Quest.";
export const VR_BUTTON_LABEL = "Enter VR";
export const VR_NOTE = "VR needs a Meta Quest.";
export const VR_FAIL = "The headset did not open. 3D on this page still works.";
export const VR_HINT = "Grip: turn | Stick: scale | Trigger: buttons | A/X: reset";

// Classroom scale shrinks the longest side to this. Real size is always scale 1, with no meter cap.
export const COMFORT_SPAN_M = 0.85;
export const VIEW_DISTANCE_M = 1.45;
export const SCALE_MIN = 0.35;
export const SCALE_MAX = 3;
export const STICK_DEAD = 0.18;
export const SNAP_TURN_DEG = 30;
export const DEFAULT_REAL = true;

// Nearest surface at the opening view, and how close Closer is allowed to bring it.
export const MIN_CLEAR_M = 1.2;
export const CLOSE_MIN_M = 0.45;
// Half-angle used so the whole craft fits in view, and so Farther can back up to see all of a body.
export const FIT_HALF_FOV = 24 * Math.PI / 180;
// Angular radius of a planet or moon at the opening view, so the limb curves across the headset.
export const HORIZON_LIMB_DEG = 32;
export const DIST_STEP = 1.28;
// Stand this many meters off the hull when a rocket is on the floor.
export const ROCKET_BESIDE_M = 6;
export const ROCKET_AHEAD_M = 8;

// Panel geometry in meters and canvas pixels (Leo Quest 3S spec: 0.88 x 0.66 m, 1024x768).
export const PANEL_W = 1024;
export const PANEL_H = 768;
export const PANEL_M_W = 0.88;
export const PANEL_M_H = 0.66;

// One panel pose for every craft. three.js rotation.x tilts the plane's +Z normal downward for a negative angle,
// so the pitch is negative to face the eye, which sits above the panel: pitch = -atan2(-y, -z).
export const PANEL_POSE = { x: 0, y: -0.36, z: -1.10 };
export const PANEL_POSE_LEFT = { x: -0.62, y: -0.36, z: -1.10 };
export function panelPitch(p) {
  return -Math.atan2(-p.y, -p.z);
}
export function panelPose(kind, real, opts = {}) {
  const base = opts && opts.left ? PANEL_POSE_LEFT : PANEL_POSE;
  return { x: base.x, y: base.y, z: base.z, pitch: panelPitch(base) };
}

// Highest point of the tilted panel, in the eye frame (eye at origin).
export function panelTopY(p = PANEL_POSE) {
  const pitch = panelPitch(p);
  return p.y + (PANEL_M_H / 2) * Math.cos(pitch);
}

// Lift (meters) needed so a fit craft's bounding-box bottom clears the panel top by gap.
export function liftAbovePanel(bottomY, gap = 0.10, p = PANEL_POSE) {
  const need = panelTopY(p) + gap;
  return bottomY < need ? need - bottomY : 0;
}

export function immersiveVrSupported(xr) {
  const api = xr === undefined && typeof navigator !== "undefined" ? navigator.xr : xr;
  if (!api || typeof api.isSessionSupported !== "function") return Promise.resolve(false);
  return Promise.resolve()
    .then(() => api.isSessionSupported("immersive-vr"))
    .then((ok) => ok === true)
    .catch(() => false);
}

export function vrControlState(supported) {
  if (supported) return { buttonHidden: false, disabled: false, noteHidden: true, note: "" };
  return { buttonHidden: true, disabled: true, noteHidden: false, note: VR_NOTE };
}

// real true: the GLB's own meters. real false: classroom scale. There is no third, capped mode.
export function viewScale(spanMeters, real) {
  const span = Number(spanMeters);
  const safe = Number.isFinite(span) && span > 1e-6 ? span : 1;
  if (!real) {
    return { scale: COMFORT_SPAN_M / safe, mode: "classroom", label: "Classroom scale" };
  }
  return { scale: 1, mode: "real", label: "Real size 1:1" };
}

export function clampScale(userScale, limit) {
  const cap = Number.isFinite(limit) && limit > 0 ? Math.min(SCALE_MAX, limit) : SCALE_MAX;
  const s = Number(userScale);
  if (!Number.isFinite(s)) return 1;
  return Math.min(cap, Math.max(SCALE_MIN, s));
}

// Quest thumbstick: x right is positive, y down is positive. Up grows the model. Deadzone holds still.
export function stickDelta(stickX, stickY, dt, opt = {}) {
  const dead = opt.dead ?? STICK_DEAD;
  const yawRate = opt.yawRate ?? 1.5;
  const scaleRate = opt.scaleRate ?? 0.65;
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
  const x = Number(stickX) || 0;
  const y = Number(stickY) || 0;
  if (step === 0) return { yaw: 0, scale: 1 };
  let yaw = 0;
  let scale = 1;
  // Positive yaw spins the near face to the student's right, the same way a hand yaw to the right does.
  if (Math.abs(x) > dead) yaw = x * yawRate * step;
  if (Math.abs(y) > dead) scale = Math.exp(-y * scaleRate * step);
  return { yaw, scale };
}

// Comfort 30-degree snap turn on thumbstick horizontal flick (hysteresis prevents repeat firing).
export function snapTurnStep(stickX, armed, stepDeg = SNAP_TURN_DEG) {
  const x = Number(stickX) || 0;
  if (!armed) {
    return { yaw: 0, armed: Math.abs(x) < 0.30 };
  }
  if (Math.abs(x) >= 0.70) {
    const rad = (stepDeg * Math.PI) / 180;
    return { yaw: x > 0 ? rad : -rad, armed: false };
  }
  return { yaw: 0, armed: true };
}

export function isRocket(craft) {
  const tags = (craft && craft.tags) || [];
  if (tags.includes("rockets")) return true;
  const blob = [craft && craft.id, craft && craft.name, craft && craft.subtitle].filter(Boolean).join(" ").toLowerCase();
  return blob.includes("rocket") || blob.includes("saturn-v") || blob.includes("falcon") || blob.includes("starship");
}

// horizon: a planet or moon, or anything a kilometer across. ground: a rocket on the floor. fit: the whole craft in view.
export function placementKind(craft, span) {
  const tags = (craft && craft.tags) || [];
  const safe = Number(span) || 0;
  if (tags.includes("planets-moons") || safe >= 1000) return "horizon";
  if (isRocket(craft)) return "ground";
  return "fit";
}

function extents(span, size) {
  const s = Number(span) > 1e-6 ? Number(span) : 1;
  const x = size && size.x > 0 ? size.x : s;
  const y = size && size.y > 0 ? size.y : s;
  const z = size && size.z > 0 ? size.z : s;
  return { x, y, z, half: Math.max(x, y, z) / 2, halfH: Math.max(x, z) / 2 };
}

// Placement numbers are in a view frame: the eye is the origin, forward is -Z, Y is up.
// distance is how far the object center sits along the view. side is meters to the student's right.
// centerY is the world height of the center when the eye is at eyeY (the floor is y = 0).
export function initialPlacement(span, size, kind, eyeY = 1.35) {
  const eye = Number.isFinite(eyeY) && eyeY > 0.4 ? eyeY : 1.35;
  const box = extents(span, size);
  if (kind === "horizon") {
    const beta = HORIZON_LIMB_DEG * Math.PI / 180;
    const distance = box.half / Math.sin(beta);
    return {
      kind,
      distance,
      side: 0,
      centerY: eye,
      nearest: distance - box.half,
      floor: false,
    };
  }
  if (kind === "ground") {
    const distance = box.halfH + ROCKET_AHEAD_M;
    const side = box.halfH + ROCKET_BESIDE_M;
    return {
      kind,
      distance,
      side,
      centerY: box.y / 2 + 0.02,
      nearest: ROCKET_AHEAD_M,
      floor: true,
    };
  }
  const distFit = box.half / Math.tan(FIT_HALF_FOV);
  const distance = Math.max(distFit, box.half + MIN_CLEAR_M);
  return {
    kind: "fit",
    distance,
    side: 0,
    centerY: eye - Math.min(0.12, box.half * 0.15),
    nearest: distance - box.half,
    floor: false,
  };
}

export function classroomPlacement(eyeY = 1.35) {
  const eye = Number.isFinite(eyeY) && eyeY > 0.4 ? eyeY : 1.35;
  return {
    kind: "fit",
    distance: VIEW_DISTANCE_M,
    side: 0,
    centerY: eye - 0.08,
    nearest: VIEW_DISTANCE_M - COMFORT_SPAN_M / 2,
    floor: false,
  };
}

export function distanceLimits(span, size, kind) {
  const box = extents(span, size);
  if (kind === "ground") {
    const min = box.halfH + CLOSE_MIN_M;
    const seeAll = (box.y / 2) / Math.tan(FIT_HALF_FOV);
    return { min, max: Math.max(seeAll, min * 2, 40) };
  }
  const min = box.half + CLOSE_MIN_M;
  const seeAll = box.half / Math.sin(FIT_HALF_FOV);
  return { min, max: Math.max(seeAll * 1.2, min * 1.5, 8) };
}

// dir -1 brings the object closer. dir +1 pushes it farther. The camera never moves.
export function stepDistance(distance, dir, limits) {
  const min = limits && limits.min > 0 ? limits.min : CLOSE_MIN_M;
  const max = limits && limits.max > min ? limits.max : min * 8;
  const base = Number(distance) > 0 ? Number(distance) : min;
  const next = dir < 0 ? base / DIST_STEP : base * DIST_STEP;
  return Math.min(max, Math.max(min, next));
}

// Ease the object toward a target distance. Returns the new distance. No camera motion.
export function easeDistance(current, target, dt) {
  const goal = Number(target);
  const now = Number(current);
  if (!Number.isFinite(goal) || !Number.isFinite(now)) return goal || 0;
  const step = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.05) : 0;
  if (step === 0) return now;
  const k = 1 - Math.exp(-3.5 * step);
  const next = now + (goal - now) * k;
  if (Math.abs(goal - next) <= Math.max(1e-4, Math.abs(goal) * 1e-5)) return goal;
  return next;
}

// Logarithmic depth still needs a far plane past the far side of the body.
export function depthRange(span) {
  const safe = Number(span) > 1e-6 ? Number(span) : 1;
  return { near: 0.05, far: Math.min(1e12, Math.max(500, safe * 6)) };
}

export function placementNote(kind) {
  if (kind === "horizon") return "True size. The curve ahead is this body's horizon.";
  if (kind === "ground") return "True size. Standing on the floor beside you.";
  return "";
}

// Curated classroom starter craft (8 favorites for an 8 to 10 minute rotation).
export const STARTER_IDS = [
  "saturn-v",
  "apollo-lunar-module",
  "iss",
  "hubble",
  "jwst",
  "perseverance",
  "voyager",
  "space-shuttle",
];

// Classroom Challenge Set: 4 short goals that ask the student to observe or compare, with visible progress and a finish state.
export const CHALLENGE_GOALS = [
  { id: "compare-scale", label: "Compare Classroom scale with Real 1:1 and your height" },
  { id: "move-distance", label: "Move closer and find a detail you missed" },
  { id: "explore-fleet", label: "Compare 3 craft and decide which looks largest" },
  { id: "size-quiz", label: "View Saturn V and the ISS, then answer below" },
];

// Desktop wording names the desktop controls that stand in for the VR ones.
export const CHALLENGE_GOALS_DESKTOP = [
  { id: "compare-scale", label: "Compare Classroom scale with Real 1:1 on screen" },
  { id: "move-distance", label: "Zoom closer and find a detail you missed" },
  { id: "explore-fleet", label: "Compare 3 craft and decide which looks largest" },
  { id: "size-quiz", label: "Open Saturn V and the ISS, then answer below" },
];

// The size check prints no measurements on its choices, so the student has to compare the craft.
export const SIZE_QUIZ = {
  question: "Which is longer: Saturn V or the ISS?",
  hint: "Look at both at Real 1:1, then answer.",
  correct: "saturn-v",
  choices: [
    { id: "saturn-v", label: "Saturn V" },
    { id: "iss", label: "ISS" },
  ],
  explain: "Saturn V stands 110.6 m tall, just edging out the 109 m ISS truss.",
  retry: "Try again: view Saturn V and the ISS at Real 1:1 and compare.",
};

export const CHALLENGE_STORE_KEY = "popboard.spaceships.mission.v1";

export function createChallengeState(initialCraftId) {
  const visited = initialCraftId ? [String(initialCraftId)] : [];
  return {
    visited,
    toggledScale: false,
    movedDistance: false,
    quizAnswer: null,
    quizCorrect: false,
  };
}

export function recordChallengeEvent(state, event) {
  const base = state || createChallengeState();
  const next = {
    visited: [...(base.visited || [])],
    toggledScale: !!base.toggledScale,
    movedDistance: !!base.movedDistance,
    quizAnswer: base.quizAnswer || null,
    quizCorrect: !!base.quizCorrect,
  };
  if (!event || !event.type) return next;
  if (event.type === "visit" && event.craftId) {
    const id = String(event.craftId);
    if (!next.visited.includes(id)) next.visited.push(id);
  } else if (event.type === "toggleScale") {
    next.toggledScale = true;
  } else if (event.type === "moveDistance") {
    next.movedDistance = true;
  } else if (event.type === "answerQuiz" && event.choice) {
    next.quizAnswer = String(event.choice);
    next.quizCorrect = next.quizAnswer === SIZE_QUIZ.correct;
  }
  return next;
}

// Progress survives moving between craft pages: read, merge and write through sessionStorage.
export function normalizeChallengeState(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  const visited = Array.isArray(s.visited) ? [...new Set(s.visited.filter((v) => typeof v === "string" && v))] : [];
  const quizAnswer = typeof s.quizAnswer === "string" && s.quizAnswer ? s.quizAnswer : null;
  return {
    visited,
    toggledScale: s.toggledScale === true,
    movedDistance: s.movedDistance === true,
    quizAnswer,
    quizCorrect: !!quizAnswer && quizAnswer === SIZE_QUIZ.correct,
  };
}

export function loadChallengeState(storage, initialCraftId) {
  let saved = null;
  try {
    const raw = storage && storage.getItem(CHALLENGE_STORE_KEY);
    if (raw) saved = normalizeChallengeState(JSON.parse(raw));
  } catch { /* storage blocked or corrupt: start fresh */ }
  const state = saved || createChallengeState(null);
  return initialCraftId ? recordChallengeEvent(state, { type: "visit", craftId: initialCraftId }) : state;
}

export function saveChallengeState(storage, state) {
  try {
    if (storage) storage.setItem(CHALLENGE_STORE_KEY, JSON.stringify(normalizeChallengeState(state)));
  } catch { /* storage blocked: progress stays in memory */ }
}

export function clearChallengeState(storage) {
  try {
    if (storage) storage.removeItem(CHALLENGE_STORE_KEY);
  } catch { /* ignore */ }
}

// Marker for a quiz choice after answering: "correct" (check mark), "wrong" (cross), or "" (no mark).
// A wrong choice never gets a check mark.
export function quizChoiceMark(choiceId, state) {
  if (!state || !state.quizAnswer || state.quizAnswer !== choiceId) return "";
  return state.quizCorrect ? "correct" : "wrong";
}

export function challengeProgress(state, opts = {}) {
  const s = state || createChallengeState();
  const defs = opts && opts.desktop ? CHALLENGE_GOALS_DESKTOP : CHALLENGE_GOALS;
  const visitedCount = (s.visited || []).length;
  const goals = [
    { id: "compare-scale", label: defs[0].label, done: !!s.toggledScale },
    { id: "move-distance", label: defs[1].label, done: !!s.movedDistance },
    { id: "explore-fleet", label: defs[2].label + " (" + Math.min(3, visitedCount) + "/3)", done: visitedCount >= 3 },
    { id: "size-quiz", label: defs[3].label, done: !!s.quizCorrect },
  ];
  const doneCount = goals.filter((g) => g.done).length;
  return {
    doneCount,
    total: goals.length,
    complete: doneCount === goals.length,
    goals,
  };
}

function layoutRow(y, h, specs, x0 = 32, gap = 16) {
  const totalWeight = specs.reduce((acc, s) => acc + (s.weight || 1), 0);
  const avail = PANEL_W - x0 * 2 - gap * (specs.length - 1);
  let cursor = x0;
  return specs.map((s) => {
    const w = Math.round((avail * (s.weight || 1)) / totalWeight);
    const rect = { id: s.id, label: s.label, x: cursor, y, w, h, kind: s.kind || "normal" };
    cursor += w + gap;
    return rect;
  });
}

// Button rectangles in the 1024x768 panel texture. Every button is >= 112 px tall and >= 180 px wide.
// Craft view: 6 buttons. Row 1 Closer | Farther. Row 2 Prev | Next | Classroom scale / Real 1:1 | Exit VR.
// Reset is on A/X; the mission opens from the mission badge (missionBadgeRect).
export function missionBadgeRect(prog) {
  const done = !!(prog && prog.complete);
  const label = done ? "Mission Done" : "Mission " + ((prog && prog.doneCount) || 0) + "/" + ((prog && prog.total) || 4);
  return { id: "challenge", label, x: 32, y: 348, w: 324, h: 112, kind: done ? "safe" : "normal" };
}

export function panelButtons(real, opts = {}) {
  const rects = [];
  if (opts && opts.view === "challenge") {
    if (!opts.complete) {
      rects.push(...layoutRow(468, 116, [
        { id: "quiz-saturn-v", label: "Saturn V", weight: 1, kind: "normal" },
        { id: "quiz-iss", label: "ISS", weight: 1, kind: "normal" },
      ]));
    }
    rects.push(...layoutRow(604, 116, [
      { id: "challenge-close", label: "Back to Craft", weight: 1.4, kind: "active" },
      { id: "challenge-reset", label: "Restart", weight: 1 },
      { id: "exit", label: "Exit VR", weight: 1, kind: "exit" },
    ]));
    return rects;
  }

  if (opts && opts.hasSpin) {
    rects.push(...layoutRow(340, 112, [
      { id: "speed-1", label: "1x", weight: 1 },
      { id: "speed-10", label: "10x", weight: 1 },
      { id: "speed-30", label: "30x", weight: 1 },
      { id: "speed-60", label: "60x", weight: 1 },
    ]));
  }

  rects.push(...layoutRow(468, 116, [
    { id: "closer", label: "Closer", weight: 1 },
    { id: "farther", label: "Farther", weight: 1 },
  ], 32, 16));

  rects.push(...layoutRow(604, 116, [
    { id: "prev", label: "Prev", weight: 0.78 },
    { id: "next", label: "Next", weight: 0.78 },
    { id: "real", label: real ? "Classroom scale" : "Real 1:1", weight: 1.62, kind: "active" },
    { id: "exit", label: "Exit VR", weight: 0.78, kind: "exit" },
  ], 24, 16));

  return rects;
}

export function buttonAt(px, py, rects) {
  if (!rects) return null;
  for (let i = rects.length - 1; i >= 0; i--) {
    const r = rects[i];
    if (px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h) return r.id;
  }
  return null;
}

// Each controller or tracked hand owns its ray and cursor. Updating one index never changes the other.
// Untracked hands hide both. A tracked miss keeps the ray visible (including for hand tracking) and hides only that cursor.
export function aimFrame(states, index, spec) {
  const next = (states || []).map((s) => ({ ray: !!s.ray, cursor: !!s.cursor }));
  while (next.length <= index) next.push({ ray: false, cursor: false });
  const tracked = !!(spec && spec.tracked);
  next[index] = tracked ? { ray: true, cursor: !!(spec && spec.panel) } : { ray: false, cursor: false };
  return next;
}

// A trigger on the panel presses that button and never rotates. A trigger that misses the panel does nothing (never silently resets).
export function resolveSelect(hit) {
  if (hit && hit.button) return { action: hit.button, rotate: false };
  if (hit && hit.panel) return { action: null, rotate: false };
  return { action: null, rotate: false };
}

function qMul(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
function qInv(q) {
  const n = q.x * q.x + q.y * q.y + q.z * q.z + q.w * q.w || 1;
  return { x: -q.x / n, y: -q.y / n, z: -q.z / n, w: q.w / n };
}

// Controller forward is local -Z. Tipping that forward down is a negative rotation about X,
// which would lift the object's near face (+Z, the side toward the student) if applied directly.
// Return the inverse so the near face follows the hand.
export function grabTurn(prev, next) {
  const delta = qMul(next, qInv(prev));
  return qInv(delta);
}

export function shortFact(craft, max = 140) {
  const facts = (craft && craft.facts) || [];
  const row = facts.find((f) => f.label === "Fun fact")
    || facts.find((f) => f.label === "About")
    || facts[0];
  if (!row || !row.value) return "";
  const text = String(row.value).replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 3);
  const sp = cut.lastIndexOf(" ");
  return (sp > 40 ? cut.slice(0, sp) : cut).trim() + "...";
}

// Full fun fact for the VR panel. Never ends with "...".
export function fullFact(craft) {
  const facts = (craft && craft.facts) || [];
  const row = facts.find((f) => f.label === "Fun fact")
    || facts.find((f) => f.label === "About")
    || facts[0];
  return row && row.value ? String(row.value).replace(/\s+/g, " ").trim() : "";
}

export function realSizeFact(craft) {
  const row = ((craft && craft.facts) || []).find((f) => f.label === "Real size");
  return row && row.value ? String(row.value).replace(/\s+/g, " ").trim() : "";
}

export function realSizeLine(craft) {
  const fact = realSizeFact(craft);
  return fact ? "Real size: " + fact : "Real size";
}

export function craftEyebrow(craft) {
  if (!craft) return "SPACECRAFT";
  const sub = craft.subtitle ? String(craft.subtitle).trim() : "";
  if (sub && sub.length <= 36) return sub.toUpperCase();
  const tag = craft.tags && craft.tags[0] ? String(craft.tags[0]).replace(/-/g, " ") : "spacecraft";
  return ("NASA " + tag).toUpperCase();
}
