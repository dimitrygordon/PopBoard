// Pure state, EM wave sampling, and telemetry core for #32 Electromagnetic Spectrum Explorer VR.
// Imports ../emspec-physics.js read-only (never duplicates physical constants or formulas).

import {
  C,
  H,
  EV,
  KB,
  BANDS,
  BAND_IDS,
  BAND_BOUNDARY_NOTE,
  ATMOSPHERE,
  LAYERS_KM,
  SCALE,
  TELESCOPES,
  OBJECTS,
  MODES,
  bandOf,
  bandById,
  frequencyFromWavelength,
  photonEnergyEV,
  photonEnergyJ,
  isIonizing,
  nearestScale,
  transmission,
  telescopeFor,
  diffractionLimitArcsec,
  objectById,
  sliderToWavelength,
  wavelengthToSlider,
  parseQuery,
  formatLength,
  formatFrequency,
  formatEnergyEV,
  sci,
} from "../emspec-physics.js";

export {
  C,
  H,
  EV,
  KB,
  BANDS,
  BAND_IDS,
  BAND_BOUNDARY_NOTE,
  ATMOSPHERE,
  LAYERS_KM,
  SCALE,
  TELESCOPES,
  OBJECTS,
  MODES,
  bandOf,
  bandById,
  nearestScale,
  transmission,
  parseQuery,
};

export const VISUAL_WAVE_HZ = 0.5; // fixed 0.5 Hz visual oscillation (not to scale)
export const VISUAL_WAVELENGTH_M = 0.28; // fixed visual wavelength on the 3D rail
export const EB_SCALE_CAPTION = "B drawn to the same length as E for visibility; in SI units B = E / c.";
export const NOT_TO_SCALE_CAPTION = "Visual wavelength not to scale (0.5 Hz animation)";
export const TRANSMISSION_CAPTION = "The curve is a simplified average for clear, dry air.";

export const SEATED_CENTER_Y = 0.95;
export const STANDING_CENTER_Y = 1.25;
export const CENTER_Z = -0.92;

export const SELF_CHECK_LEVELS = Object.freeze(["Got It", "Getting There", "Got Stuck"]);

export const ES_VIEWPOINTS = Object.freeze([
  { id: "side", label: "Side Wave View", position: [0, 0, 0], yawDeg: 0 },
  { id: "endon", label: "End-On E vs B", position: [0.52, 0.04, -0.35], yawDeg: 55 },
  { id: "atmos", label: "Atmosphere Column", position: [-0.28, 0.08, -0.10], yawDeg: -15 },
]);

export const BAND_LABELS = Object.freeze({
  radio: "Radio (>= 1 mm)",
  infrared: "Infrared (700 nm - 1 mm)",
  visible: "Visible (380 - 700 nm)",
  ultraviolet: "Ultraviolet (10 - 380 nm)",
  xray: "X-ray (0.01 - 10 nm)",
  gamma: "Gamma (< 0.01 nm)",
});

export const BAND_SHORT_LABELS = Object.freeze({
  radio: "Radio",
  infrared: "Infrared",
  visible: "Visible",
  ultraviolet: "UV",
  xray: "X-ray",
  gamma: "Gamma",
});

/**
 * Sample an in-phase transverse electromagnetic plane wave traveling in +x.
 * E oscillates along +y, B oscillates along +z; E x B points along +x.
 * Visual amplitude is normalized to 1 for both E and B (in SI units B = E / c).
 */
export function sampleEMWave(x, t, { visualLambda = VISUAL_WAVELENGTH_M, freqHz = VISUAL_WAVE_HZ } = {}) {
  const k = (2 * Math.PI) / visualLambda;
  const omega = 2 * Math.PI * freqHz;
  const phase = k * x - omega * t;
  const s = Math.sin(phase);
  return {
    phase,
    ex: 0,
    ey: s,
    ez: 0,
    bx: 0,
    by: 0,
    bz: s,
    propDir: [1, 0, 0],
  };
}

/**
 * Map wavelength to rail fraction [0, 1] with Radio on the left (0) and Gamma on the right (1).
 * sliderToWavelength(0) = 10^-14 m (gamma), sliderToWavelength(1) = 10^4 m (radio),
 * so railPos = 1 - wavelengthToSlider(lambda).
 */
export function wavelengthToRailPos(lambda) {
  return Math.max(0, Math.min(1, 1 - wavelengthToSlider(lambda)));
}

export function railPosToWavelength(railPos) {
  const clamped = Math.max(0, Math.min(1, railPos));
  return sliderToWavelength(1 - clamped);
}

export function createEMSpectrumVRState({ search = "" } = {}) {
  const q = parseQuery(search);
  const mode = q.mode || "wave";
  let lambda = 550e-9; // 550 nm visible default
  if (q.band) {
    const b = bandById(q.band);
    if (b) lambda = b.center;
  } else if (mode === "sky") {
    const xb = bandById("xray");
    if (xb) lambda = xb.center;
  }
  const objectId = q.object && objectById(q.object) ? q.object : "crab";

  return {
    mode,
    lambda,
    lambdaB: 0.21, // 21 cm reference photon for Energy & Sandbox comparison
    objectId,
    showBField: true,
    showPhaseMarkers: true,
    animRate: 1.0, // 0.25x to 1.0x of 0.5 Hz (never > 1 Hz)
    paused: false,
    standing: false,
    selfCheck: "Got It",
    time: 0,
  };
}

export function setBandCenter(state, bandId) {
  const b = bandById(bandId);
  if (b) state.lambda = b.center;
  return state.lambda;
}

export function stepWavelengthDecade(state, deltaDecades) {
  const logL = Math.log10(state.lambda) + deltaDecades;
  const clamped = Math.max(-14, Math.min(4, logL));
  state.lambda = Math.pow(10, clamped);
  return state.lambda;
}

export function getAtmosphereInfo(lambda) {
  const band = bandOf(lambda);
  const info = ATMOSPHERE[band.id];
  const trans = transmission(lambda);
  return {
    bandId: band.id,
    bandName: band.name,
    stopKm: info.stopKm,
    reaches: info.reaches,
    summary: info.by,
    isGammaShower: band.id === "gamma",
    transmissionFraction: trans,
    transmissionPct: Math.round(trans * 100),
    blockedPct: Math.round((1 - trans) * 100),
    caption: TRANSMISSION_CAPTION,
  };
}

export function getEMSpectrumTelemetry(state) {
  const band = bandOf(state.lambda);
  const f = frequencyFromWavelength(state.lambda);
  const eV = photonEnergyEV(f);
  const eJ = photonEnergyJ(f);
  const scale = nearestScale(state.lambda);
  const atm = getAtmosphereInfo(state.lambda);
  const tel = telescopeFor(band.id);
  const obj = objectById(state.objectId) || OBJECTS[0];

  const lines = [
    "Band: " + BAND_LABELS[band.id] + "  |  Mode: " + state.mode.toUpperCase(),
    "lambda = " + formatLength(state.lambda) + " (" + sci(state.lambda) + " m)  |  f = " + formatFrequency(f),
    "E = h f = " + formatEnergyEV(eV) + " (" + sci(eJ) + " J)  |  " + (isIonizing(eV) ? "Ionizing (>= 10 eV)" : "Non-ionizing (< 10 eV)"),
    "Scale compare: about the size of a " + scale.label + " (" + formatLength(scale.size) + ")",
  ];

  if (state.mode === "wave") {
    lines.push(EB_SCALE_CAPTION);
    lines.push(NOT_TO_SCALE_CAPTION);
  } else if (state.mode === "energy") {
    const fB = frequencyFromWavelength(state.lambdaB);
    const eVB = photonEnergyEV(fB);
    const ratio = eV >= eVB ? eV / eVB : eVB / eV;
    const higher = eV >= eVB ? "A > B" : "B > A";
    lines.push("Photon A vs B (" + formatLength(state.lambdaB) + "): ratio = " + sci(ratio, 2) + "x (" + higher + ")");
    lines.push("UVB (280-315 nm) can damage DNA without ionizing atoms.");
  } else if (state.mode === "atmosphere") {
    lines.push(
      "Atmosphere stop: " + atm.stopKm + " km (" + String(atm.reaches) + ")  |  About " +
      atm.transmissionPct + "% reaches sea level, " + atm.blockedPct + "% absorbed"
    );
    lines.push(TRANSMISSION_CAPTION);
  } else if (state.mode === "telescopes") {
    const resArcsec = tel && tel.apertureM ? diffractionLimitArcsec(state.lambda, tel.apertureM) : null;
    lines.push(
      "Telescope: " + (tel ? tel.name + " (" + tel.where + ")" : "none") +
      (resArcsec ? "  |  theta ~ " + sci(resArcsec, 2) + " arcsec" : "")
    );
    lines.push(BAND_BOUNDARY_NOTE.slice(0, 108));
  } else if (state.mode === "sky") {
    lines.push("Sky target: " + obj.name + " in " + band.name + " (false-color intensity map)");
    lines.push(atm.summary.slice(0, 110));
  } else {
    // Sandbox mode omits transmission curve per desktop parity
    lines.push("Sandbox: c = lambda * f = " + C.toLocaleString("en-US") + " m/s  |  " + EB_SCALE_CAPTION);
    lines.push(NOT_TO_SCALE_CAPTION);
  }

  return {
    title: "EM Spectrum Explorer Telemetry",
    readouts: lines,
    band,
    frequencyHz: f,
    energyEV: eV,
    scale,
    atmosphere: atm,
    showTransmission: state.mode === "atmosphere",
  };
}
