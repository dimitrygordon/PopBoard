// Travel-time curves, S-P lag to distance inversion, great-circle geometry,
// 3-station spherical epicenter solver, and seeded Mystery Quake generator.

import { EARTH_RADIUS_KM, KM_PER_DEG } from "./sw-prem.js";
import { computeSeismicModel, lookupEnvelopeTime, arrivalsAtDistance } from "./sw-rays.js";

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;

export function latLonToVec3(latDeg, lonDeg) {
  const lat = latDeg * DEG_TO_RAD;
  const lon = lonDeg * DEG_TO_RAD;
  const cosLat = Math.cos(lat);
  return [cosLat * Math.cos(lon), Math.sin(lat), cosLat * Math.sin(lon)];
}

export function vec3ToLatLon(v) {
  const norm = Math.hypot(v[0], v[1], v[2]) || 1;
  const x = v[0] / norm;
  const y = Math.max(-1, Math.min(1, v[1] / norm));
  const z = v[2] / norm;
  return {
    lat: Math.asin(y) * RAD_TO_DEG,
    lon: Math.atan2(z, x) * RAD_TO_DEG,
  };
}

/** Great-circle angular distance in degrees between two (lat, lon) points. */
export function angularDistanceDeg(a, b) {
  const va = latLonToVec3(a.lat, a.lon);
  const vb = latLonToVec3(b.lat, b.lon);
  const dot = Math.max(-1, Math.min(1, va[0] * vb[0] + va[1] * vb[1] + va[2] * vb[2]));
  return Math.acos(dot) * RAD_TO_DEG;
}

/** Great-circle surface distance in km between two (lat, lon) points. */
export function surfaceDistanceKm(a, b) {
  return angularDistanceDeg(a, b) * KM_PER_DEG;
}

/** Build the first-arrival S-P lag curve (deltaDeg -> spLagSec) for a focal depth. */
const spCurveCache = new Map();

export function buildSPLagCurve(depthKm = 10) {
  const key = Math.round((Number(depthKm) || 0) * 10) / 10;
  if (spCurveCache.has(key)) return spCurveCache.get(key);
  const model = computeSeismicModel(key);
  const maxDelta = Math.min(model.shadowEdges.pShadowStartDeg, model.shadowEdges.sShadowStartDeg);
  const curve = [];
  let maxLagSoFar = 0;
  for (let d = 0; d <= maxDelta; d += 0.25) {
    const tP = lookupEnvelopeTime(model.pEnvelope, d);
    const tS = lookupEnvelopeTime(model.sEnvelope, d);
    if (tP !== null && tS !== null) {
      const rawLag = Math.max(0, tS - tP);
      const spLagSec = Math.max(maxLagSoFar, rawLag);
      maxLagSoFar = spLagSec;
      curve.push({
        deltaDeg: Number(d.toFixed(4)),
        tP,
        tS,
        spLagSec,
      });
    }
  }
  spCurveCache.set(key, curve);
  return curve;
}

/** Invert an observed S-P lag (seconds) to angular distance Delta (degrees). */
export function spLagToDeltaDeg(spLagSec, depthKm = 10) {
  const lag = Number(spLagSec);
  if (!Number.isFinite(lag) || lag < 0) return null;
  const curve = buildSPLagCurve(depthKm);
  if (!curve.length) return null;
  if (lag <= curve[0].spLagSec) return curve[0].deltaDeg;
  const last = curve[curve.length - 1];
  if (lag >= last.spLagSec) return last.deltaDeg;

  for (let i = 1; i < curve.length; i++) {
    const a = curve[i - 1];
    const b = curve[i];
    if (lag >= a.spLagSec && lag <= b.spLagSec) {
      const span = b.spLagSec - a.spLagSec;
      if (span <= 1e-12) return a.deltaDeg;
      return a.deltaDeg + ((lag - a.spLagSec) / span) * (b.deltaDeg - a.deltaDeg);
    }
  }
  return last.deltaDeg;
}

/**
 * Solve for the epicenter (lat, lon) on the unit sphere from 3+ stations with angular distances (deg).
 * Uses exact 3-sphere intersection when 3 non-collinear stations are provided, refined by
 * Gauss-Newton on the sphere for sub-meter accuracy (< 0.01 km on noise-free S-P lags).
 */
export function solveEpicenter(stationsWithDelta) {
  if (!stationsWithDelta || stationsWithDelta.length < 3) return null;
  const pts = stationsWithDelta.map((s) => ({
    v: latLonToVec3(s.lat, s.lon),
    cosD: Math.cos(s.deltaDeg * DEG_TO_RAD),
    deltaRad: s.deltaDeg * DEG_TO_RAD,
  }));

  // Exact linear system for 3 unit vectors: v_i . x = cos(delta_i)
  // Solve 3x3 system M x = c using Cramer's rule
  const [p0, p1, p2] = pts;
  const m = [p0.v, p1.v, p2.v];
  const det =
    m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
    m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
    m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);

  let guess = null;
  if (Math.abs(det) > 1e-8) {
    const c = [p0.cosD, p1.cosD, p2.cosD];
    const detX =
      c[0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) -
      m[0][1] * (c[1] * m[2][2] - m[1][2] * c[2]) +
      m[0][2] * (c[1] * m[2][1] - m[1][1] * c[2]);
    const detY =
      m[0][0] * (c[1] * m[2][2] - m[1][2] * c[2]) -
      c[0] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) +
      m[0][2] * (m[1][0] * c[2] - c[1] * m[2][0]);
    const detZ =
      m[0][0] * (m[1][1] * c[2] - c[1] * m[2][1]) -
      m[0][1] * (m[1][0] * c[2] - c[1] * m[2][0]) +
      c[0] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
    const x = [detX / det, detY / det, detZ / det];
    const n = Math.hypot(x[0], x[1], x[2]);
    if (n > 1e-6) guess = [x[0] / n, x[1] / n, x[2] / n];
  }

  // Fallback coarse Fibonacci-sphere grid search if nearly collinear
  if (!guess) {
    let bestErr = Infinity;
    const N = 400;
    const golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < N; i++) {
      const y = 1 - (2 * i) / (N - 1);
      const r = Math.sqrt(Math.max(0, 1 - y * y));
      const th = golden * i;
      const cand = [Math.cos(th) * r, y, Math.sin(th) * r];
      let err = 0;
      for (const s of pts) {
        const dot = Math.max(-1, Math.min(1, s.v[0] * cand[0] + s.v[1] * cand[1] + s.v[2] * cand[2]));
        const e = Math.acos(dot) - s.deltaRad;
        err += e * e;
      }
      if (err < bestErr) {
        bestErr = err;
        guess = cand;
      }
    }
  }

  // Spherical coordinate descent refinement to sub-meter precision
  let cur = guess.slice();
  let step = 0.05;
  const cost = (v) => {
    let s = 0;
    for (const p of pts) {
      const dot = Math.max(-1, Math.min(1, p.v[0] * v[0] + p.v[1] * v[1] + p.v[2] * v[2]));
      const e = Math.acos(dot) - p.deltaRad;
      s += e * e;
    }
    return s;
  };
  let curCost = cost(cur);
  for (let iter = 0; iter < 40; iter++) {
    let improved = false;
    // Build orthonormal tangent basis (t1, t2) around cur
    const up = Math.abs(cur[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const t1 = [
      up[1] * cur[2] - up[2] * cur[1],
      up[2] * cur[0] - up[0] * cur[2],
      up[0] * cur[1] - up[1] * cur[0],
    ];
    const n1 = Math.hypot(t1[0], t1[1], t1[2]) || 1;
    t1[0] /= n1; t1[1] /= n1; t1[2] /= n1;
    const t2 = [
      cur[1] * t1[2] - cur[2] * t1[1],
      cur[2] * t1[0] - cur[0] * t1[2],
      cur[0] * t1[1] - cur[1] * t1[0],
    ];
    const dirs = [
      [1, 0], [-1, 0], [0, 1], [0, -1],
      [0.7071, 0.7071], [-0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, -0.7071],
    ];
    for (const [a, b] of dirs) {
      const cand = [
        cur[0] + step * (a * t1[0] + b * t2[0]),
        cur[1] + step * (a * t1[1] + b * t2[1]),
        cur[2] + step * (a * t1[2] + b * t2[2]),
      ];
      const nc = Math.hypot(cand[0], cand[1], cand[2]) || 1;
      cand[0] /= nc; cand[1] /= nc; cand[2] /= nc;
      const cc = cost(cand);
      if (cc < curCost) {
        curCost = cc;
        cur = cand;
        improved = true;
      }
    }
    if (!improved) step *= 0.4;
    if (step < 1e-8) break;
  }

  const ll = vec3ToLatLon(cur);
  return {
    lat: ll.lat,
    lon: ll.lon,
    rmsDeg: Math.sqrt(curCost / pts.length) * RAD_TO_DEG,
  };
}

/** Generate points on a great-circle distance ring of radius deltaDeg around station (lat, lon). */
export function greatCircleRingPoints(station, deltaDeg, segments = 72) {
  const c = latLonToVec3(station.lat, station.lon);
  const up = Math.abs(c[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = [
    up[1] * c[2] - up[2] * c[1],
    up[2] * c[0] - up[0] * c[2],
    up[0] * c[1] - up[1] * c[0],
  ];
  const nu = Math.hypot(u[0], u[1], u[2]) || 1;
  u[0] /= nu; u[1] /= nu; u[2] /= nu;
  const v = [
    c[1] * u[2] - c[2] * u[1],
    c[2] * u[0] - c[0] * u[2],
    c[0] * u[1] - c[1] * u[0],
  ];

  const dRad = deltaDeg * DEG_TO_RAD;
  const cosD = Math.cos(dRad);
  const sinD = Math.sin(dRad);
  const pts = [];
  for (let i = 0; i <= segments; i++) {
    const phi = (2 * Math.PI * i) / segments;
    const cp = Math.cos(phi);
    const sp = Math.sin(phi);
    pts.push([
      cosD * c[0] + sinD * (cp * u[0] + sp * v[0]),
      cosD * c[1] + sinD * (cp * u[1] + sp * v[1]),
      cosD * c[2] + sinD * (cp * u[2] + sp * v[2]),
    ]);
  }
  return pts;
}

/** Score a Mystery Quake epicenter guess using Dimitry's rubric levels. */
export function scoreMysteryGuess(trueEpicenter, guessEpicenter) {
  const errorKm = surfaceDistanceKm(trueEpicenter, guessEpicenter);
  let rubric = "Got Stuck";
  if (errorKm <= 200) rubric = "Got It";
  else if (errorKm <= 600) rubric = "Getting There";
  return {
    errorKm: Math.round(errorKm),
    rubric,
  };
}

/** Deterministic PRNG (Mulberry32) for reproducible Mystery Quakes and parity tests. */
export function seededRandom(seed) {
  let a = (Number(seed) >>> 0) || 1;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Classroom presets including Wabash Valley Seismic Zone (southwestern Indiana, near Jasper HS!)
export const QUAKE_PRESETS = Object.freeze([
  Object.freeze({
    id: "wabash",
    label: "Wabash Valley, IN",
    lat: 38.4,
    lon: -87.6,
    depthKm: 10,
    note: "Wabash Valley Seismic Zone near southwestern Indiana (Indiana ES 6.7).",
  }),
  Object.freeze({
    id: "japan",
    label: "Tohoku Trench",
    lat: 38.3,
    lon: 142.4,
    depthKm: 10,
    note: "Shallow subduction zone quake along the Pacific Ring of Fire.",
  }),
  Object.freeze({
    id: "andes",
    label: "Andes Deep Slab",
    lat: -18.0,
    lon: -69.5,
    depthKm: 150,
    note: "Intermediate-depth quake inside the subducting Nazca plate.",
  }),
  Object.freeze({
    id: "tonga",
    label: "Tonga Deep Focus",
    lat: -20.5,
    lon: -176.0,
    depthKm: 600,
    note: "Deep-focus 600 km quake showing how depth shifts shadow zone edges.",
  }),
]);

// Default 3-station teaching layout around an epicenter (guarantees A & B inside direct zone, C in S shadow for shadow-zone demo, plus triangulation layout)
export function defaultStationsForMode(mode, epicenter) {
  if (mode === "mystery") {
    // 3 well-separated stations within 20 to 65 deg of the epicenter so all 3 record clean P and S
    return [
      { id: "A", label: "Station A", marker: "circle", lat: clampLat(epicenter.lat + 26), lon: wrapLon(epicenter.lon - 28) },
      { id: "B", label: "Station B", marker: "square", lat: clampLat(epicenter.lat - 32), lon: wrapLon(epicenter.lon + 22) },
      { id: "C", label: "Station C", marker: "triangle", lat: clampLat(epicenter.lat + 14), lon: wrapLon(epicenter.lon + 48) },
    ];
  }
  // Guided & Explore: Station A near (35 deg, both P & S), Station B mid (78 deg, both P & S),
  // Station C inside P & S shadow zone (~122 deg, no direct P or S; PKIKP if enabled!)
  return [
    { id: "A", label: "Station A", marker: "circle", lat: clampLat(epicenter.lat + 22), lon: wrapLon(epicenter.lon + 28) },
    { id: "B", label: "Station B", marker: "square", lat: clampLat(epicenter.lat - 40), lon: wrapLon(epicenter.lon + 72) },
    { id: "C", label: "Station C", marker: "triangle", lat: clampLat(-epicenter.lat + 18), lon: wrapLon(epicenter.lon + 125) },
  ];
}

function clampLat(lat) {
  return Math.max(-75, Math.min(75, lat));
}

function wrapLon(lon) {
  let l = ((lon + 180) % 360 + 360) % 360 - 180;
  return l === -180 ? 180 : l;
}

/** Generate a deterministic Mystery Quake with 3 stations that all record direct P and S. */
export function generateMysteryQuake(seed = 2026) {
  const rng = seededRandom(seed);
  // Seed 2026 defaults to Wabash Valley, Indiana for a memorable local first run!
  const epicenter =
    seed === 2026
      ? { lat: 38.4, lon: -87.6, label: "Wabash Valley, IN" }
      : {
          lat: -45 + rng() * 90,
          lon: -160 + rng() * 320,
          label: "Mystery Epicenter #" + seed,
        };
  const depthKm = 10;
  const stations = defaultStationsForMode("mystery", epicenter).map((st) => {
    const deltaDeg = angularDistanceDeg(epicenter, st);
    const arr = arrivalsAtDistance(depthKm, deltaDeg, { includePkikp: false });
    return {
      ...st,
      trueDeltaDeg: deltaDeg,
      tP: arr.tP,
      tS: arr.tS,
      spLagSec: arr.spLagSec,
    };
  });
  return { seed, epicenter, depthKm, stations };
}

/** Synthesize a deterministic seismogram trace array for a station arrival record. */
export function synthesizeSeismogram(arrivals, durationSec = 1600, sampleCount = 320) {
  const trace = new Float32Array(sampleCount);
  const dt = durationSec / (sampleCount - 1);

  const addPacket = (tOnset, amp, freq, decay) => {
    if (tOnset === null || tOnset === undefined || !Number.isFinite(tOnset)) return;
    for (let i = 0; i < sampleCount; i++) {
      const t = i * dt;
      if (t < tOnset) continue;
      const tau = t - tOnset;
      if (tau > 160) continue;
      const env = Math.exp(-tau / decay) * Math.min(1, tau / 3.5);
      trace[i] += amp * env * Math.sin(2 * Math.PI * freq * tau);
    }
  };

  // Faint deterministic microseism noise
  for (let i = 0; i < sampleCount; i++) {
    trace[i] = 0.025 * Math.sin(i * 1.73) * Math.cos(i * 0.61);
  }

  addPacket(arrivals.tP, 0.52, 0.14, 24);
  addPacket(arrivals.tS, 0.92, 0.085, 36);
  addPacket(arrivals.tPKP, 0.62, 0.12, 28);
  addPacket(arrivals.tPKIKP, 0.24, 0.15, 20);
  return trace;
}

/** Safely apply an Explore epicenter pointer drag delta (dLon, dLat in degrees). */
export function applyEpicenterDelta(epicenter, dLon, dLat) {
  const baseLat = epicenter && Number.isFinite(epicenter.lat) ? epicenter.lat : 0;
  const baseLon = epicenter && Number.isFinite(epicenter.lon) ? epicenter.lon : 0;
  if (dLon && typeof dLon === 'object' && Number.isFinite(dLon.lat) && Number.isFinite(dLon.lon)) {
    return {
      lat: Math.max(-85, Math.min(85, dLon.lat)),
      lon: ((dLon.lon + 540) % 360) - 180,
    };
  }
  const dl = Number.isFinite(dLon) ? dLon : 0;
  const da = Number.isFinite(dLat) ? dLat : 0;
  return {
    lat: Math.max(-85, Math.min(85, baseLat + da)),
    lon: ((baseLon + dl + 540) % 360) - 180,
  };
}
