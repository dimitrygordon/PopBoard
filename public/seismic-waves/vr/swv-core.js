// VR-only state wrapper, Guided/Mystery/Exit Ticket parity, and Quest 3S budget constants.
// Reads strictly from sw-prem.js, sw-rays.js, sw-triangulation.js, and sw-strings.js.

import { KOLA_DEPTH_KM, KOLA_RADIUS_PERCENT } from "../sw-prem.js";
import { computeSeismicModel, arrivalsAtDistance } from "../sw-rays.js";
import {
  angularDistanceDeg,
  spLagToDeltaDeg,
  scoreMysteryGuess,
  defaultStationsForMode,
  generateMysteryQuake,
  synthesizeSeismogram,
} from "../sw-triangulation.js";
import { SW_STRINGS, GUIDED_STEPS, EXIT_TICKET_ITEMS, formatSShadowString } from "../sw-strings.js";

export const SEATED_TABLE_HEIGHT_M = 0.95;
export const STANDING_TABLE_HEIGHT_M = 1.25;
export const MAX_DRAW_CALLS = 80;
export const MAX_TRIANGLES = 50000;

function emptyVRMysteryPicks() {
  return {
    A: { p: null, s: null },
    B: { p: null, s: null },
    C: { p: null, s: null },
  };
}

export function shouldHideVRShadowSpoilers(state) {
  if (state.mode !== "guided") return false;
  if (state.guidedStep === 0) return true;
  if (state.guidedStep === 1 && !state.stepRevealed) return true;
  return false;
}

export function shouldHideVRGuidedDataSpoilers(state) {
  if (state.mode !== "guided") return false;
  if (state.guidedStep === 0 && !state.stepRevealed) return true;
  if (state.guidedStep === 1 && !state.quakeTriggeredInStep2 && !state.stepRevealed) return true;
  return false;
}

export function createVRState(initial = {}) {
  const mode = initial.mode || "guided";
  const calm = !!initial.calm;
  const state = {
    mode,
    depthKm: Number(initial.depthKm) || 10,
    waveDisplay: initial.waveDisplay || "both",
    showPkikp: initial.showPkikp !== undefined ? !!initial.showPkikp : mode === "explore",
    calm,
    playing: !calm && mode !== "guided",
    modelTimeSec: mode === "guided" ? 0 : 520,
    heightMode: "seated",
    consoleVisible: true,
    epicenter: initial.epicenter ? { ...initial.epicenter } : { lat: 38.4, lon: -87.6 },
    customStationDeltas: null,
    // Guided Lab parity (unspoiled, real prediction choices)
    guidedStep: 0,
    guidedStepsSeen: [0],
    guidedChoices: {},
    stepRevealed: false,
    quakeTriggeredInStep2: false,
    hasTriggeredQuake: false,
    recenterCount: 0,
    // Mystery Quake parity (unspoiled: 0 pre-drawn rings, student-picked P/S onsets, Check-only scoring)
    mysterySeed: Number(initial.mysterySeed) || 2026,
    mystery: null,
    mysteryPicks: emptyVRMysteryPicks(),
    mysteryRingCount: 0,
    guess: null,
    mysteryResult: null,
    // Exit Ticket parity (visual + answerable)
    exitOpen: false,
    exitAnswers: {},
    exitSubmitted: false,
    exitSelfRating: "",
    // Callouts
    stations: [],
    callout: "",
    kolaPulsed: false,
    blinkUntilMs: 0,
  };
  recomputeVRPhysics(state);
  return state;
}

export function recomputeVRPhysics(state) {
  const model = computeSeismicModel(state.depthKm);
  if (state.mode === "mystery") {
    if (!state.mystery) state.mystery = generateMysteryQuake(state.mysterySeed);
    state.depthKm = state.mystery.depthKm;
    state.epicenter = { lat: state.mystery.epicenter.lat, lon: state.mystery.epicenter.lon };
    let ringCount = 0;
    state.stations = state.mystery.stations.map((st) => {
      const arrivals = arrivalsAtDistance(state.depthKm, st.trueDeltaDeg, { includePkikp: false });
      const pick = (state.mysteryPicks && state.mysteryPicks[st.id]) || { p: null, s: null };
      let pickedLag = null;
      let ringDeltaDeg = null;
      if (pick.p !== null && pick.s !== null && pick.s > pick.p) {
        pickedLag = pick.s - pick.p;
        ringDeltaDeg = spLagToDeltaDeg(pickedLag, state.depthKm);
        ringCount += 1;
      }
      return {
        ...st,
        deltaDeg: ringDeltaDeg,
        pickedLag,
        ringVisible: ringDeltaDeg !== null,
        ringDeltaDeg,
        arrivals,
        trace: synthesizeSeismogram(arrivals),
      };
    });
    state.mysteryRingCount = ringCount;
  } else {
    const raw = defaultStationsForMode(state.mode, state.epicenter);
    state.stations = raw.map((st, idx) => {
      const deltaDeg =
        state.mode === "explore" && state.customStationDeltas && Number.isFinite(state.customStationDeltas[idx])
          ? state.customStationDeltas[idx]
          : angularDistanceDeg(state.epicenter, st);
      const arrivals = arrivalsAtDistance(state.depthKm, deltaDeg, { includePkikp: state.showPkikp });
      return {
        ...st,
        deltaDeg,
        pickedLag: null,
        ringVisible: false,
        ringDeltaDeg: null,
        arrivals,
        trace: synthesizeSeismogram(arrivals),
      };
    });
  }
  return model;
}

/** Student picks P then S onset on a VR Mystery seismogram row (truthful time, no silent snapping). */
export function pickVRMysteryOnset(state, stationId, tSec) {
  if (state.mode !== "mystery") return null;
  const st = state.stations.find((s) => s.id === stationId);
  if (!st) return null;
  const t = Math.max(0, Math.min(1600, Number(tSec) || 0));
  if (!state.mysteryPicks) state.mysteryPicks = emptyVRMysteryPicks();
  const pick = state.mysteryPicks[stationId] || { p: null, s: null };
  if (pick.p === null || (pick.p !== null && pick.s !== null)) {
    pick.p = t;
    pick.s = null;
  } else if (t > pick.p) {
    pick.s = t;
  } else {
    pick.p = t;
    pick.s = null;
  }
  state.mysteryPicks[stationId] = pick;
  recomputeVRPhysics(state);
  return pick;
}

/** Place Mystery Quake guess on VR globe WITHOUT auto-scoring (scores only on Check). */
export function placeVRMysteryGuess(state, latLon) {
  if (state.mode !== "mystery" || !latLon) return null;
  state.guess = { lat: latLon.lat, lon: latLon.lon };
  state.mysteryResult = null;
  return state.guess;
}

export function applyVRAction(state, actionId, nowMs = 0) {
  let needsBlink = false;
  if (actionId === "depth_10") { state.depthKm = 10; needsBlink = true; }
  else if (actionId === "depth_150") { state.depthKm = 150; needsBlink = true; }
  else if (actionId === "depth_600") { state.depthKm = 600; needsBlink = true; }
  else if (actionId === "wave_both") state.waveDisplay = "both";
  else if (actionId === "wave_P") state.waveDisplay = "P";
  else if (actionId === "wave_S") state.waveDisplay = "S";
  else if (actionId === "cycle_wave") {
    state.waveDisplay = state.waveDisplay === "both" ? "P" : state.waveDisplay === "P" ? "S" : "both";
  } else if (actionId === "toggle_pkikp") {
    state.showPkikp = !state.showPkikp;
    state.callout = state.showPkikp ? SW_STRINGS.pkikpLehmann : SW_STRINGS.coreLiquid;
  } else if (actionId === "trigger") {
    state.hasTriggeredQuake = true;
    state.modelTimeSec = state.calm ? 360 : 1;
    state.playing = !state.calm;
    if (state.mode === "guided" && state.guidedStep === 1) {
      state.quakeTriggeredInStep2 = true;
    }
  } else if (actionId === "recenter") {
    state.recenterCount = (state.recenterCount || 0) + 1;
    state.consoleVisible = true;
    state.callout = "View recentered.";
  } else if (actionId === "play_pause") {
    if (state.calm) {
      state.modelTimeSec = (state.modelTimeSec + 140) % 1650;
    } else {
      state.playing = !state.playing;
    }
  } else if (actionId === "toggle_height") {
    state.heightMode = state.heightMode === "seated" ? "standing" : "seated";
    needsBlink = true;
  } else if (actionId === "cycle_mode") {
    state.mode = state.mode === "guided" ? "explore" : state.mode === "explore" ? "mystery" : "guided";
    state.showPkikp = state.mode === "explore";
    state.exitOpen = false;
    state.callout = "";
    if (state.mode === "explore" && state.modelTimeSec === 0) state.modelTimeSec = 520;
    if (state.mode === "mystery") {
      state.mysteryPicks = emptyVRMysteryPicks();
      state.mysteryRingCount = 0;
      state.guess = null;
      state.mysteryResult = null;
    }
    needsBlink = true;
  } else if (actionId === "drill") {
    state.kolaPulsed = true;
    state.callout = SW_STRINGS.kolaDrillStop;
    if (state.mode === "guided" && state.guidedStep === 0) state.stepRevealed = true;
  } else if (actionId === "check_guess") {
    if (state.mode === "mystery" && state.guess && state.mystery) {
      state.mysteryResult = scoreMysteryGuess(state.mystery.epicenter, state.guess);
    }
  } else if (actionId === "guided_choice_0" || actionId === "guided_choice_1" || actionId === "guided_choice_2") {
    const idx = Number(actionId.slice(-1));
    const step = GUIDED_STEPS[state.guidedStep];
    if (step && step.choices && step.choices[idx]) {
      state.guidedChoices[state.guidedStep] = step.choices[idx].id;
    }
  } else if (actionId === "guided_check") {
    const step = GUIDED_STEPS[state.guidedStep];
    if (step) {
      state.stepRevealed = true;
      const picked = state.guidedChoices[state.guidedStep];
      const reveal = step.revealText || step.prompt || "";
      if (!step.correctId) {
        state.callout = reveal;
      } else if (!picked) {
        state.callout = "Pick a prediction, then press Check.";
      } else {
        state.callout = (picked === step.correctId ? "Correct! " : "Not quite. ") + reveal;
      }
    }
  } else if (actionId.startsWith("exit_ans_")) {
    // Format: exit_ans_<itemId>_<choiceId>
    const parts = actionId.split("_");
    const qId = parts[2];
    const aId = parts.slice(3).join("_");
    state.exitAnswers[qId] = aId;
  } else if (actionId === "exit_submit") {
    state.exitSubmitted = true;
  } else if (actionId === "exit_review") {
    state.exitSubmitted = false;
  } else if (actionId === "step_next") {
    if (state.exitOpen) {
      const ratings = ["Got It", "Getting There", "Got Stuck"];
      const idx = ratings.indexOf(state.exitSelfRating);
      state.exitSelfRating = ratings[(idx + 1) % ratings.length];
    } else if (state.mode === "guided") {
      state.guidedStep = (state.guidedStep + 1) % GUIDED_STEPS.length;
      if (!state.guidedStepsSeen) state.guidedStepsSeen = [0];
      if (!state.guidedStepsSeen.includes(state.guidedStep)) state.guidedStepsSeen.push(state.guidedStep);
      state.stepRevealed = state.guidedStep >= 2 && state.guidedStep < 4;
      state.callout = state.guidedStep === 4 ? "Test Deep 600 km, then press Exit for Exit Ticket." : "";
    } else if (state.mode === "mystery") {
      if (state.guess && state.mystery) {
        state.mysteryResult = scoreMysteryGuess(state.mystery.epicenter, state.guess);
      } else {
        state.callout = "Click P then S on each seismogram, place a guess on the globe, then press Check.";
      }
    } else {
      state.modelTimeSec = (state.modelTimeSec + 140) % 1650;
    }
  } else if (actionId === "toggle_exit") {
    state.exitOpen = !state.exitOpen;
  }

  if (needsBlink && !state.calm) {
    state.blinkUntilMs = (nowMs || Date.now()) + 200;
  }

  const model = recomputeVRPhysics(state);
  if (actionId.startsWith("depth_")) {
    state.callout = formatSShadowString(model.shadowEdges.sShadowStartDeg);
  }
  return model;
}

export function exportVRParitySnapshot(state, renderInfo = null) {
  const model = computeSeismicModel(state.depthKm);
  return {
    mode: state.mode,
    depthKm: state.depthKm,
    showPkikp: state.showPkikp,
    shadowEdges: { ...model.shadowEdges },
    kolaDepthKm: KOLA_DEPTH_KM,
    kolaRadiusPercent: KOLA_RADIUS_PERCENT,
    mysteryRingCount: state.mysteryRingCount,
    mysteryResult: state.mysteryResult,
    drawCalls: renderInfo ? renderInfo.calls : null,
    triangles: renderInfo ? renderInfo.triangles : null,
    stations: state.stations.map((s) => ({
      id: s.id,
      deltaDeg: s.deltaDeg,
      tP: s.arrivals.tP,
      tS: s.arrivals.tS,
      spLagSec: s.arrivals.spLagSec,
      ringVisible: s.ringVisible,
    })),
  };
}
