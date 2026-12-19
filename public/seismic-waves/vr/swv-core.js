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

export function shouldHideVRShadowSpoilers(state) {
  if (state.mode !== "guided") return false;
  if (state.guidedStep === 0) return true;
  if (state.guidedStep === 1 && !state.stepRevealed) return true;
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
    // Guided Lab parity
    guidedStep: 0,
    stepRevealed: false,
    // Mystery Quake parity (unspoiled: 0 pre-drawn rings, student-driven)
    mysterySeed: Number(initial.mysterySeed) || 2026,
    mystery: null,
    mysteryRingCount: 0,
    guess: null,
    mysteryResult: null,
    // Exit Ticket parity
    exitOpen: false,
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
    state.stations = state.mystery.stations.map((st, idx) => {
      const arrivals = arrivalsAtDistance(state.depthKm, st.trueDeltaDeg, { includePkikp: false });
      const ringVisible = idx < state.mysteryRingCount;
      const ringDeltaDeg = ringVisible ? spLagToDeltaDeg(st.spLagSec, state.depthKm) : null;
      return {
        ...st,
        deltaDeg: ringDeltaDeg,
        ringVisible,
        ringDeltaDeg,
        arrivals,
        trace: synthesizeSeismogram(arrivals),
      };
    });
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
        ringVisible: false,
        ringDeltaDeg: null,
        arrivals,
        trace: synthesizeSeismogram(arrivals),
      };
    });
  }
  return model;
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
    state.modelTimeSec = state.calm ? 360 : 0;
    state.playing = !state.calm;
    if (state.mode === "guided" && state.guidedStep === 1) state.stepRevealed = true;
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
    if (state.mode === "explore" && state.modelTimeSec === 0) state.modelTimeSec = 520;
    if (state.mode === "mystery") {
      state.mysteryRingCount = 0;
      state.guess = null;
      state.mysteryResult = null;
    }
    needsBlink = true;
  } else if (actionId === "drill") {
    state.kolaPulsed = true;
    state.callout = SW_STRINGS.kolaDrillStop;
    if (state.mode === "guided" && state.guidedStep === 0) state.stepRevealed = true;
  } else if (actionId === "step_next") {
    if (state.exitOpen) {
      const ratings = ["Got It", "Getting There", "Got Stuck"];
      const idx = ratings.indexOf(state.exitSelfRating);
      state.exitSelfRating = ratings[(idx + 1) % ratings.length];
    } else if (state.mode === "guided") {
      state.guidedStep = (state.guidedStep + 1) % GUIDED_STEPS.length;
      state.stepRevealed = state.guidedStep >= 2;
      if (state.guidedStep === 4) state.callout = "Test Deep 600 km, then press Exit for Exit Ticket.";
    } else if (state.mode === "mystery") {
      if (state.mysteryRingCount < 3) {
        state.mysteryRingCount += 1;
      } else if (state.guess) {
        state.mysteryResult = scoreMysteryGuess(state.mystery.epicenter, state.guess);
      }
    } else {
      state.modelTimeSec = (state.modelTimeSec + 140) % 1650;
    }
  } else if (actionId === "toggle_exit") {
    state.exitOpen = !state.exitOpen;
  }

  if (needsBlink) {
    state.blinkUntilMs = (nowMs || Date.now()) + 200; // 200 ms comfort fade-blink
  }

  const model = recomputeVRPhysics(state);
  if (actionId.startsWith("depth_")) {
    state.callout = formatSShadowString(model.shadowEdges.sShadowStartDeg);
  }
  return model;
}

export function placeVRMysteryGuess(state, latLon) {
  if (state.mode !== "mystery" || !latLon) return null;
  state.guess = { lat: latLon.lat, lon: latLon.lon };
  state.mysteryResult = scoreMysteryGuess(state.mystery.epicenter, state.guess);
  return state.mysteryResult;
}

export function exportVRParitySnapshot(state, rendererInfo = null) {
  const model = computeSeismicModel(state.depthKm);
  return {
    mode: state.mode,
    depthKm: state.depthKm,
    waveDisplay: state.waveDisplay,
    showPkikp: state.showPkikp,
    calm: state.calm,
    guidedStep: state.guidedStep,
    hideShadowSpoilers: shouldHideVRShadowSpoilers(state),
    exitOpen: state.exitOpen,
    exitTicketCount: EXIT_TICKET_ITEMS.length,
    mysteryRingCount: state.mysteryRingCount,
    heightMode: state.heightMode,
    tableHeightM: state.heightMode === "standing" ? STANDING_TABLE_HEIGHT_M : SEATED_TABLE_HEIGHT_M,
    epicenter: { ...state.epicenter },
    shadowEdges: { ...model.shadowEdges },
    stations: state.stations.map((s) => ({
      id: s.id,
      lat: s.lat,
      lon: s.lon,
      deltaDeg: s.deltaDeg,
      ringVisible: !!s.ringVisible,
      tP: s.arrivals.tP,
      tS: s.arrivals.tS,
      tPKP: s.arrivals.tPKP,
      tPKIKP: s.arrivals.tPKIKP,
      spLagSec: s.arrivals.spLagSec,
    })),
    kolaDepthKm: KOLA_DEPTH_KM,
    kolaPercent: Number(KOLA_RADIUS_PERCENT.toFixed(2)),
    drawCalls: rendererInfo ? rendererInfo.calls : 0,
    triangles: rendererInfo ? rendererInfo.triangles : 0,
  };
}
