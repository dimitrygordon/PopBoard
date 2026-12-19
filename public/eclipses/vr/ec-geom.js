// Pure eclipse geometry, shadow-cone classification, 7-type eclipse search,
// Jasper IN April 8, 2024 totality preset, and VR comfort/state controller.
// Pure math maintains exact parity with public/study-eclipses.html.

import { OKABE_ITO } from "../../shared/vr-kit/palette.js";

export const REAL = Object.freeze({
  sunRadius: 696000,
  earthRadius: 6371,
  moonRadius: 1737,
  earthSunDistance: 149600000,
  earthMoonDistance: 384400,
  inclinationDeg: 5.145,
});

export const VISUAL = Object.freeze({
  sunRadius: 30000,
  earthRadius: 9000,
  moonRadius: 4000,
  earthSunDistance: 500000,
  earthMoonDistance: 50000,
  inclinationDeg: 5.145,
});

export const EARTH_ORBIT_DAYS = 365.25;
export const MOON_ORBIT_DAYS = 27.321661; // sidereal month

export const RANGE_REAL = Object.freeze({
  sunRadius: { min: 100000, max: 1400000 },
  earthRadius: { min: 2000, max: 15000 },
  moonRadius: { min: 400, max: 5500 },
  earthSunDistance: { min: 50000000, max: 300000000 },
  earthMoonDistance: { min: 150000, max: 500000 },
  inclinationDeg: { min: 0, max: 20 },
  timeScale: { min: 0, max: 30 },
});

export const RANGE_VISUAL = Object.freeze({
  sunRadius: { min: 5000, max: 150000 },
  earthRadius: { min: 2000, max: 20000 },
  moonRadius: { min: 500, max: 15000 },
  earthSunDistance: { min: 80000, max: 3000000 },
  earthMoonDistance: { min: 10000, max: 300000 },
  inclinationDeg: { min: 0, max: 20 },
  timeScale: { min: 0, max: 30 },
});

export const ECLIPSE_DIORAMA = Object.freeze({
  seatedCenter: Object.freeze([0, 0.95, -1.05]),
  standingCenter: Object.freeze([0, 1.25, -1.05]),
  maxBubbleRadiusM: 1.4,
  earthRadiusM: 0.06,
  moonRadiusM: 0.020,
  sunMarkerRadiusM: 0.09,
  sunMarkerDistM: 0.85,
  moonOrbitRadiusM: 0.28,
  fadeBlinkMs: 150,
  snapVignetteMs: 120,
  snapTurnDeg: 30,
  smoothFlyThrough: false,
  skyWindowMaxHz: 15,
  skyWindowSizePx: 512,
  maxDrawCallsPerEye: 60,
});

export const ECLIPSE_VIEWPOINTS = Object.freeze([
  Object.freeze({
    id: "orbital-overview",
    label: "Orbital Overview",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: 0.28,
  }),
  Object.freeze({
    id: "line-of-nodes",
    label: "Line of Nodes Side View",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: 0,
  }),
  Object.freeze({
    id: "top-down",
    label: "Top-Down Ecliptic",
    position: [0, 0, 0],
    yawDeg: 0,
    dioramaTiltRad: Math.PI * 0.44,
  }),
]);

export const ECLIPSE_COLORS = Object.freeze({
  eclipticRing: "#2B6CB0",
  moonOrbitRing: "#E6B84C",
  nodeBeacon: "#7CE8E0",
  umbraCone: "#0B1130",
  umbraRim: "#F3EAD6",
  penumbraCone: OKABE_ITO.skyBlue,
  spaceBg: "#060A14",
});

export const ECLIPSE_DISCLAIMERS = Object.freeze({
  sunMarker: "Sun direction shown by the Sun marker.",
  compressed: "Visualizer Scale compresses distances; it is not physically proportional.",
  fixedNodes: "The line of nodes is fixed here; in reality it turns once every 18.6 years.",
  skyWindow: "Sky Window shows the view from the chosen spot; sizes in the window follow the current scale setting.",
});

export const JASPER_2024_TOTALITY_PRESET = Object.freeze({
  id: "jasper-2024-totality",
  label: "Jasper, IN (Apr 8, 2024)",
  dateISO: "2024-04-08",
  location: Object.freeze({
    name: "Jasper, Indiana",
    latDeg: 38.39,
    lonDeg: -86.93,
  }),
  totalityDurationMin: 4.0,
  earthMoonDistanceKm: 363300, // near perigee so umbra reaches Earth's surface (~76.3 km) and center (~46.7 km)
  inclinationDeg: 5.145,
  note: "The April 8, 2024 total solar eclipse crossed southern Indiana, including the Jasper area (~4 minutes of totality).",
});

export function degToRad(d) { return (d * Math.PI) / 180; }
export function radToDeg(r) { return (r * 180) / Math.PI; }

function vec(x, y, z) { return { x, y, z }; }
function vSub(a, b) { return vec(a.x - b.x, a.y - b.y, a.z - b.z); }
function vLen(a) { return Math.sqrt(a.x * a.x + a.y * a.y + a.z * a.z); }
function vNorm(a) { const l = vLen(a) || 1; return vec(a.x / l, a.y / l, a.z / l); }
function vDot(a, b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
function vNeg(a) { return vec(-a.x, -a.y, -a.z); }
function angleBetween(a, b) {
  let d = vDot(vNorm(a), vNorm(b));
  d = Math.max(-1, Math.min(1, d));
  return Math.acos(d);
}

export function earthPosition(orbitAngleRad, earthSunDistance) {
  return vec(earthSunDistance * Math.cos(orbitAngleRad), 0, earthSunDistance * Math.sin(orbitAngleRad));
}

export function moonRelativePosition(orbitAngleRad, earthMoonDistance, inclinationDeg) {
  const i = degToRad(inclinationDeg);
  const xOrb = earthMoonDistance * Math.cos(orbitAngleRad);
  const yOrb = earthMoonDistance * Math.sin(orbitAngleRad);
  return vec(xOrb, -yOrb * Math.sin(i), yOrb * Math.cos(i));
}

export function shadowCone(rLight, rOcc, lightOccluderDistance) {
  return {
    tanUmbra: (rLight - rOcc) / lightOccluderDistance,
    tanPenumbra: (rLight + rOcc) / lightOccluderDistance,
  };
}

export function umbraRadiusAt(cone, rOcc, x) { return rOcc - x * cone.tanUmbra; }
export function penumbraRadiusAt(cone, rOcc, x) { return rOcc + x * cone.tanPenumbra; }

export function classifySolarEclipse(p) {
  const sunMoonDistance = vLen(vSub(p.sunPos, p.moonPos));
  const cone = shadowCone(p.sunRadius, p.moonRadius, sunMoonDistance);
  const distMoonToEarth = p.earthMoonDistance;
  const rUmbraAtEarth = umbraRadiusAt(cone, p.moonRadius, distMoonToEarth);
  const rUmbraAtSurface = umbraRadiusAt(cone, p.moonRadius, Math.max(0, distMoonToEarth - p.earthRadius));
  const rPenumbraAtEarth = penumbraRadiusAt(cone, p.moonRadius, distMoonToEarth);

  const sunFromMoon = vSub(p.sunPos, p.moonPos);
  const earthFromMoon = vSub(p.earthPos, p.moonPos);
  const deltaFromAxis = angleBetween(earthFromMoon, vNeg(sunFromMoon));
  const earthOffsetFromAxis = distMoonToEarth * Math.sin(deltaFromAxis);

  let type = "none";
  if (deltaFromAxis < Math.PI / 2) {
    const apexDistance = cone.tanUmbra !== 0 ? (p.moonRadius / cone.tanUmbra) : Infinity;
    const hybridBand = p.earthRadius;
    if (Math.abs(apexDistance - distMoonToEarth) <= hybridBand && earthOffsetFromAxis < Math.abs(rUmbraAtEarth) + p.earthRadius) {
      type = "hybrid";
    } else if (rUmbraAtEarth > 0 && earthOffsetFromAxis < rUmbraAtEarth + p.earthRadius) {
      type = "total";
    } else if (rUmbraAtEarth <= 0 && earthOffsetFromAxis < -rUmbraAtEarth + p.earthRadius) {
      type = "annular";
    }
    if (type === "none" && earthOffsetFromAxis < rPenumbraAtEarth + p.earthRadius) {
      type = "partial";
    }
  }

  return {
    type,
    earthOffsetFromAxisKm: earthOffsetFromAxis,
    umbraRadiusAtEarthKm: rUmbraAtEarth,
    umbraRadiusAtSurfaceKm: rUmbraAtSurface,
    penumbraRadiusAtEarthKm: rPenumbraAtEarth,
    deltaFromAxisDeg: radToDeg(deltaFromAxis),
  };
}

export function classifyLunarEclipse(p) {
  const cone = shadowCone(p.sunRadius, p.earthRadius, p.earthSunDistance);
  const distEarthToMoon = p.earthMoonDistance;
  const rUmbraAtMoon = umbraRadiusAt(cone, p.earthRadius, distEarthToMoon);
  const rPenumbraAtMoon = penumbraRadiusAt(cone, p.earthRadius, distEarthToMoon);

  const sunFromEarth = vSub(p.sunPos, p.earthPos);
  const moonFromEarth = vSub(p.moonPos, p.earthPos);
  const deltaFromAntiSun = angleBetween(moonFromEarth, vNeg(sunFromEarth));
  const impactParam = distEarthToMoon * Math.sin(deltaFromAntiSun);

  let type = "none";
  if (deltaFromAntiSun < Math.PI / 2) {
    if (impactParam + p.moonRadius <= rUmbraAtMoon) { type = "total"; }
    else if (impactParam < rUmbraAtMoon + p.moonRadius) { type = "partial"; }
    else if (impactParam < rPenumbraAtMoon + p.moonRadius) { type = "penumbral"; }
  }

  return {
    type,
    impactParamKm: impactParam,
    umbraRadiusAtMoonKm: rUmbraAtMoon,
    penumbraRadiusAtMoonKm: rPenumbraAtMoon,
    deltaFromAntiSunDeg: radToDeg(deltaFromAntiSun),
  };
}

export function computeGeometry(params, simDays) {
  const earthAngle = (simDays / EARTH_ORBIT_DAYS) * Math.PI * 2;
  const moonAngle = (simDays / MOON_ORBIT_DAYS) * Math.PI * 2;
  const sunPos = vec(0, 0, 0);
  const earthPos = earthPosition(earthAngle, params.earthSunDistance);
  const moonRel = moonRelativePosition(moonAngle, params.earthMoonDistance, params.inclinationDeg);
  const moonPos = vec(earthPos.x + moonRel.x, earthPos.y + moonRel.y, earthPos.z + moonRel.z);
  return {
    sunRadius: params.sunRadius,
    earthRadius: params.earthRadius,
    moonRadius: params.moonRadius,
    earthSunDistance: params.earthSunDistance,
    earthMoonDistance: params.earthMoonDistance,
    sunPos,
    earthPos,
    moonPos,
    earthAngle,
    moonAngle,
  };
}

const SOLAR_LABELS = {
  total: "Total Solar Eclipse",
  annular: "Annular Solar Eclipse",
  hybrid: "Hybrid Solar Eclipse",
  partial: "Partial Solar Eclipse",
  none: null,
};
const LUNAR_LABELS = {
  total: "Total Lunar Eclipse",
  partial: "Partial Lunar Eclipse",
  penumbral: "Penumbral Lunar Eclipse",
  none: null,
};

export function nearerCycle(geom) {
  const newMoonSep = radToDeg(angleBetween(vSub(geom.moonPos, geom.earthPos), vSub(geom.sunPos, geom.earthPos)));
  return newMoonSep < 90 ? "solar" : "lunar";
}

export function describeStatus(geom) {
  const solar = classifySolarEclipse(geom);
  const lunar = classifyLunarEclipse(geom);
  if (SOLAR_LABELS[solar.type]) {
    return {
      active: true,
      kind: "solar",
      type: solar.type,
      icon: "solar-disk",
      label: SOLAR_LABELS[solar.type],
      reason: "Moon is " + solar.deltaFromAxisDeg.toFixed(2) + " deg from dead-center alignment with the Sun",
    };
  }
  if (LUNAR_LABELS[lunar.type]) {
    return {
      active: true,
      kind: "lunar",
      type: lunar.type,
      icon: "lunar-shadow",
      label: LUNAR_LABELS[lunar.type],
      reason: "Moon is " + lunar.deltaFromAntiSunDeg.toFixed(2) + " deg from dead-center in Earth's shadow",
    };
  }
  if (nearerCycle(geom) === "solar") {
    return {
      active: false,
      kind: "solar",
      type: "none",
      icon: "dashed-ring",
      label: "No Eclipse This Cycle",
      reason: "Moon is " + solar.deltaFromAxisDeg.toFixed(1) + " deg off-axis at new moon; too far from its node",
    };
  }
  return {
    active: false,
    kind: "lunar",
    type: "none",
    icon: "dashed-ring",
    label: "No Eclipse This Cycle",
    reason: "Moon is " + lunar.deltaFromAntiSunDeg.toFixed(1) + " deg off-axis at full moon; too far from its node",
  };
}

const PRESET_DAY_SCAN_DAYS = 800;
const PRESET_DAY_SCAN_STEP = 0.25;
const PRESET_DAY_REFINE_STEP = 0.01;

function marginForType(kind, type, geom) {
  if (kind === "solar") {
    const s = classifySolarEclipse(geom);
    if (s.type !== type) return null;
    if (type === "total" || type === "hybrid") return s.umbraRadiusAtEarthKm - s.earthOffsetFromAxisKm;
    if (type === "annular") return -s.umbraRadiusAtEarthKm - s.earthOffsetFromAxisKm;
    return s.penumbraRadiusAtEarthKm - s.earthOffsetFromAxisKm;
  }
  const l = classifyLunarEclipse(geom);
  if (l.type !== type) return null;
  if (type === "total") return l.umbraRadiusAtMoonKm - l.impactParamKm;
  if (type === "partial") return l.umbraRadiusAtMoonKm + (l.penumbraRadiusAtMoonKm - l.umbraRadiusAtMoonKm) / 2 - l.impactParamKm;
  return l.penumbraRadiusAtMoonKm - l.impactParamKm;
}

function bestDayForDistance(params, kind, type, dist) {
  let bestDay = null;
  let bestMargin = -Infinity;
  const p = { ...params, earthMoonDistance: dist };
  for (let d = 0; d <= PRESET_DAY_SCAN_DAYS; d += PRESET_DAY_SCAN_STEP) {
    const geom = computeGeometry(p, d);
    const m = marginForType(kind, type, geom);
    if (m !== null && m > bestMargin) { bestMargin = m; bestDay = d; }
  }
  if (bestDay === null) return null;
  const lo = Math.max(0, bestDay - PRESET_DAY_SCAN_STEP);
  const hi = bestDay + PRESET_DAY_SCAN_STEP;
  for (let d2 = lo; d2 <= hi; d2 += PRESET_DAY_REFINE_STEP) {
    const geom2 = computeGeometry(p, d2);
    const m2 = marginForType(kind, type, geom2);
    if (m2 !== null && m2 > bestMargin) { bestMargin = m2; bestDay = d2; }
  }
  return { day: bestDay, margin: bestMargin };
}

function apexDistanceKm(rLight, rOcc, lightOccluderDistance, selfReferential) {
  const denom = rLight - rOcc;
  if (denom <= 0) return Infinity;
  const k = rOcc / denom;
  return selfReferential ? (k * lightOccluderDistance) / (1 + k) : k * lightOccluderDistance;
}

function clampToRange(v, range) { return Math.max(range.min, Math.min(range.max, v)); }

function candidateDistancesFor(params, range, kind, type) {
  const r = range.earthMoonDistance;
  const current = params.earthMoonDistance;
  const apex = kind === "solar"
    ? apexDistanceKm(params.sunRadius, params.moonRadius, params.earthSunDistance, true)
    : apexDistanceKm(params.sunRadius, params.earthRadius, params.earthSunDistance, false);
  let anchors;
  if (kind === "solar") {
    if (type === "total") anchors = [apex * 0.5, apex * 0.75, r.min];
    else if (type === "annular") anchors = [apex * 1.3, apex * 1.8, r.max];
    else if (type === "hybrid") anchors = [apex * 0.97, apex, apex * 1.03];
    else anchors = [current, apex * 1.1, apex * 0.9, r.min, r.max];
  } else {
    if (type === "total") anchors = [apex * 0.5, apex * 0.75, r.min];
    else if (type === "partial") anchors = [apex * 0.9, apex * 1.1, current];
    else anchors = [apex * 1.3, apex * 1.8, r.max];
  }
  const list = [current];
  for (const a of anchors) {
    if (Number.isFinite(a)) list.push(clampToRange(a, r));
  }
  const out = [];
  for (const d of list) {
    if (!out.some((x) => Math.abs(x - d) < 1)) out.push(d);
  }
  return out;
}

export function searchEclipseMoment(params, range, kind, type) {
  const candidates = candidateDistancesFor(params, range, kind, type);
  const current = params.earthMoonDistance;
  let best = null;
  for (const dist of candidates) {
    const found = bestDayForDistance(params, kind, type, dist);
    if (!found) continue;
    const cost = Math.abs(dist - current);
    if (!best || cost < best.cost) {
      best = { day: found.day, earthMoonDistance: dist, cost };
    }
    if (dist === current) break;
  }
  return best;
}

/**
 * Configure and solve the Jasper, Indiana April 8, 2024 Total Solar Eclipse preset.
 * Uses REAL constants with perigee Earth-Moon distance (363,300 km) so totality occurs
 * with ~46.7 km umbra radius at Earth center and ~76.3 km at the sub-solar Earth surface.
 */
export function applyJasper2024Preset() {
  const params = {
    ...REAL,
    earthMoonDistance: JASPER_2024_TOTALITY_PRESET.earthMoonDistanceKm,
    inclinationDeg: JASPER_2024_TOTALITY_PRESET.inclinationDeg,
  };
  const found = bestDayForDistance(params, "solar", "total", params.earthMoonDistance);
  const simDays = found ? found.day : 0;
  const geom = computeGeometry(params, simDays);
  const solar = classifySolarEclipse(geom);
  const status = describeStatus(geom);
  return {
    preset: JASPER_2024_TOTALITY_PRESET,
    params,
    simDays,
    geom,
    solar,
    status,
  };
}

/** Stateful Eclipses VR controller (pure JS, runnable in Node or browser). */
export function createEclipsesVRState() {
  const state = {
    params: { ...REAL },
    simDays: 0,
    timeScale: 1.5,
    paused: false,
    seated: true,
    viewpointId: "orbital-overview",
    showCones: true,
    showSkyWindow: true,
    activePresetId: null,
    selfCheck: null,
  };

  function getGeometry() {
    return computeGeometry(state.params, state.simDays);
  }

  function getStatus() {
    const geom = getGeometry();
    return {
      geom,
      solar: classifySolarEclipse(geom),
      lunar: classifyLunarEclipse(geom),
      status: describeStatus(geom),
    };
  }

  function setTiltDeg(deg) {
    const clamped = Math.max(0, Math.min(20, Number(deg) || 0));
    state.params.inclinationDeg = clamped;
    return clamped;
  }

  function scrubDays(delta) {
    state.simDays += Number(delta) || 0;
    return state.simDays;
  }

  function jumpToEclipse(kind, type) {
    const res = searchEclipseMoment(state.params, RANGE_REAL, kind, type);
    if (!res) return null;
    state.params.earthMoonDistance = res.earthMoonDistance;
    state.simDays = res.day;
    state.paused = true;
    state.activePresetId = kind + "-" + type;
    return { ...res, ...getStatus() };
  }

  function applyJasper2024() {
    const res = applyJasper2024Preset();
    state.params = { ...res.params };
    state.simDays = res.simDays;
    state.paused = true;
    state.showSkyWindow = true;
    state.activePresetId = JASPER_2024_TOTALITY_PRESET.id;
    return res;
  }

  function reset() {
    state.params = { ...REAL };
    state.simDays = 0;
    state.timeScale = 1.5;
    state.paused = false;
    state.activePresetId = null;
  }

  function toggleCones() {
    state.showCones = !state.showCones;
    return state.showCones;
  }

  function toggleSkyWindow() {
    state.showSkyWindow = !state.showSkyWindow;
    return state.showSkyWindow;
  }

  function toggleSeated() {
    state.seated = !state.seated;
    return state.seated;
  }

  function getDioramaCenter() {
    return state.seated ? ECLIPSE_DIORAMA.seatedCenter : ECLIPSE_DIORAMA.standingCenter;
  }

  function cycleViewpoint() {
    const idx = ECLIPSE_VIEWPOINTS.findIndex((v) => v.id === state.viewpointId);
    const next = ECLIPSE_VIEWPOINTS[(idx + 1) % ECLIPSE_VIEWPOINTS.length];
    state.viewpointId = next.id;
    return next;
  }

  function setSelfCheck(choice) {
    if (choice === "got-it" || choice === "getting-there" || choice === "got-stuck") {
      state.selfCheck = choice;
    }
    return state.selfCheck;
  }

  function snapshot() {
    return {
      ...state,
      dioramaCenter: getDioramaCenter(),
      ...getStatus(),
      disclaimers: ECLIPSE_DISCLAIMERS,
      jasperPreset: JASPER_2024_TOTALITY_PRESET,
      smoothFlyThrough: ECLIPSE_DIORAMA.smoothFlyThrough,
    };
  }

  return {
    state,
    getGeometry,
    getStatus,
    setTiltDeg,
    scrubDays,
    jumpToEclipse,
    applyJasper2024,
    reset,
    toggleCones,
    toggleSkyWindow,
    toggleSeated,
    getDioramaCenter,
    cycleViewpoint,
    setSelfCheck,
    snapshot,
  };
}
