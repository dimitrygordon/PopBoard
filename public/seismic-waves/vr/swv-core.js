// VR-only state wrapper, shared-engine parity helpers, and Quest 3S budget constants.
// Reads strictly from sw-prem.js, sw-rays.js, sw-triangulation.js, and sw-strings.js.

import { KOLA_DEPTH_KM, KOLA_RADIUS_PERCENT } from "../sw-prem.js";
import { computeSeismicModel, arrivalsAtDistance } from "../sw-rays.js";
import {
  angularDistanceDeg,
  spLagToDeltaDeg,
  solveEpicenter,
  defaultStationsForMode,
  generateMysteryQuake,
  synthesizeSeismogram,
} from "../sw-triangulation.js";
import { SW_STRINGS, formatSShadowString } from "../sw-strings.js";

export const SEATED_TABLE_HEIGHT_M = 0.95;
export const STANDING_TABLE_HEIGHT_M = 1.25;
export const MAX_DRAW_CALLS = 80;
export const MAX_TRIANGLES = 50000;

export function createVRState(initial = {}) {
  const mode = initial.mode || "guided";
  const state = {
    mode,
    depthKm: Number(initial.depthKm) || 10,
    waveDisplay: initial.waveDisplay || "both",
    showPkikp: initial.showPkikp !== undefined ? !!initial.showPkikp : mode === "explore",
    playing: true,
    modelTimeSec: 520,
    heightMode: "seated", // "seated" (0.95 m) | "standing" (1.25 m)
    consoleVisible: true,
    epicenter: { lat: 38.4, lon: -87.6 },
    mysterySeed: 2026,
    mystery: null,
    ringCount: 3,
    stations: [],
    solvedEpicenter: null,
    callout: SW_STRINGS.coreLiquid,
    kolaPulsed: false,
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
    state.stations = state.mystery.stations.map((st) => {
      const deltaDeg = spLagToDeltaDeg(st.spLagSec, state.depthKm);
      const arrivals = arrivalsAtDistance(state.depthKm, st.trueDeltaDeg, { includePkikp: false });
      return {
        ...st,
        deltaDeg,
        arrivals,
        trace: synthesizeSeismogram(arrivals),
      };
    });
    state.solvedEpicenter = solveEpicenter(
      state.stations.map((s) => ({ lat: s.lat, lon: s.lon, deltaDeg: s.deltaDeg }))
    );
  } else {
    const raw = defaultStationsForMode(state.mode, state.epicenter);
    state.stations = raw.map((st) => {
      const deltaDeg = angularDistanceDeg(state.epicenter, st);
      const arrivals = arrivalsAtDistance(state.depthKm, deltaDeg, { includePkikp: state.showPkikp });
      return {
        ...st,
        deltaDeg,
        arrivals,
        trace: synthesizeSeismogram(arrivals),
      };
    });
    state.solvedEpicenter = null;
  }
  return model;
}

export function applyVRAction(state, actionId) {
  if (actionId === "depth_10") state.depthKm = 10;
  else if (actionId === "depth_150") state.depthKm = 150;
  else if (actionId === "depth_600") state.depthKm = 600;
  else if (actionId === "wave_both") state.waveDisplay = "both";
  else if (actionId === "wave_P") state.waveDisplay = "P";
  else if (actionId === "wave_S") state.waveDisplay = "S";
  else if (actionId === "toggle_pkikp") {
    state.showPkikp = !state.showPkikp;
    state.callout = state.showPkikp ? SW_STRINGS.pkikpLehmann : SW_STRINGS.coreLiquid;
  } else if (actionId === "trigger") {
    state.modelTimeSec = 0;
    state.playing = true;
  } else if (actionId === "play_pause") {
    state.playing = !state.playing;
  } else if (actionId === "toggle_height") {
    state.heightMode = state.heightMode === "seated" ? "standing" : "seated";
  } else if (actionId === "cycle_mode") {
    state.mode = state.mode === "guided" ? "explore" : state.mode === "explore" ? "mystery" : "guided";
    state.showPkikp = state.mode === "explore";
  } else if (actionId === "drill") {
    state.kolaPulsed = true;
    state.callout = SW_STRINGS.kolaDrillStop;
  }

  const model = recomputeVRPhysics(state);
  if (actionId.startsWith("depth_")) {
    state.callout = formatSShadowString(model.shadowEdges.sShadowStartDeg);
  }
  return model;
}

export function exportVRParitySnapshot(state, rendererInfo = null) {
  const model = computeSeismicModel(state.depthKm);
  return {
    mode: state.mode,
    depthKm: state.depthKm,
    waveDisplay: state.waveDisplay,
    showPkikp: state.showPkikp,
    heightMode: state.heightMode,
    tableHeightM: state.heightMode === "standing" ? STANDING_TABLE_HEIGHT_M : SEATED_TABLE_HEIGHT_M,
    epicenter: { ...state.epicenter },
    shadowEdges: { ...model.shadowEdges },
    stations: state.stations.map((s) => ({
      id: s.id,
      lat: s.lat,
      lon: s.lon,
      deltaDeg: s.deltaDeg,
      tP: s.arrivals.tP,
      tS: s.arrivals.tS,
      tPKP: s.arrivals.tPKP,
      tPKIKP: s.arrivals.tPKIKP,
      spLagSec: s.arrivals.spLagSec,
    })),
    ringRadiiDeg: state.stations.map((s) => s.deltaDeg),
    solvedEpicenter: state.solvedEpicenter ? { ...state.solvedEpicenter } : null,
    kolaDepthKm: KOLA_DEPTH_KM,
    kolaPercent: Number(KOLA_RADIUS_PERCENT.toFixed(2)),
    drawCalls: rendererInfo ? rendererInfo.calls : 0,
    triangles: rendererInfo ? rendererInfo.triangles : 0,
  };
}
