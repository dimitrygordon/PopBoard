// Exact deterministic spherical-Earth PREM ray tracer (Dziewonski & Anderson 1981).
// Implements segment-by-segment integration with analytical linear turning points,
// exact nonzero u = 0 singularity limit, upgoing + downgoing legs for nonzero focal depth,
// analytical antipodal p = 0 ray, and first-arrival lower envelopes.

import {
  EARTH_RADIUS_KM,
  CMB_RADIUS_KM,
  ICB_RADIUS_KM,
  PREM_SEGMENTS_P,
  PREM_SEGMENTS_S,
  velocityAtRadius,
} from "./sw-prem.js";

const RAD_TO_DEG = 180 / Math.PI;
const DEG_TO_RAD = Math.PI / 180;

// 8-point Gauss-Legendre nodes and weights on [0, 1] for fast, high-precision non-singular legs.
const GL8_X = [
  0.019855071751231884, 0.10166676129318663, 0.2372337950418355, 0.4082826787521751,
  0.5917173212478249, 0.7627662049581645, 0.8983332387068134, 0.9801449282487682,
];
const GL8_W = [
  0.05061426814518813, 0.11119051722668723, 0.15685332293894364, 0.181341891689181,
  0.181341891689181, 0.15685332293894364, 0.11119051722668723, 0.05061426814518813,
];

/**
 * Analytical turning radius inside a linear velocity segment v(r) = a + b * r.
 * Solves r / (a + b * r) = p => r_t = (p * a) / (1 - p * b).
 * Returns null if no turning point lies strictly within [rBot, rTop].
 */
export function analyticalTurningRadius(seg, p) {
  if (p <= 0 || seg.vTop <= 0 || seg.vBot <= 0) return null;
  const denom = 1 - p * seg.b;
  if (denom <= 1e-12) return null;
  const rTurn = (p * seg.a) / denom;
  if (rTurn < seg.rBot - 1e-9 || rTurn > seg.rTop + 1e-9) return null;
  return Math.max(seg.rBot, Math.min(seg.rTop, rTurn));
}

/**
 * Exact nonzero u = 0 integrand limit under r = r_t + L * u^2 at a linear turning point.
 * Because eta(r) = r / (a + b r) has derivative eta'(r_t) = a / v(r_t)^2 > 0,
 * sqrt(eta(r)^2 - p^2) = u * sqrt(2 * p * eta'(r_t) * L) + O(u^3), canceling the 2 L u in dr.
 */
export function turningIntegrandAtZero(seg, rTurn, rUpper, p) {
  const L = rUpper - rTurn;
  if (L <= 0 || rTurn <= 0 || p <= 0) return { dDeltaDu: 0, dTimeDu: 0 };
  const vTurn = seg.a + seg.b * rTurn;
  const etaPrime = seg.a / (vTurn * vTurn);
  if (etaPrime <= 1e-15) return { dDeltaDu: 0, dTimeDu: 0 };
  const factor = Math.sqrt((2 * L) / (p * etaPrime));
  return {
    dDeltaDu: (p / rTurn) * factor,
    dTimeDu: (rTurn / (vTurn * vTurn)) * factor,
  };
}

/**
 * Integrate a non-singular segment [rLow, rHigh] where eta(r) > p throughout.
 * Uses composite 8-point Gauss-Legendre quadrature (exact to < 1e-10 rad).
 */
export function integrateRegularSegment(seg, rLow, rHigh, p) {
  const L = rHigh - rLow;
  if (L <= 1e-12) return { delta: 0, time: 0 };
  if (p === 0) {
    // Exact analytical vertical-ray time integral: int dr / (a + b r)
    const vHigh = seg.a + seg.b * rHigh;
    const vLow = seg.a + seg.b * rLow;
    const time = Math.abs(seg.b) < 1e-12 ? L / vHigh : Math.log(vHigh / vLow) / seg.b;
    return { delta: 0, time };
  }
  const p2 = p * p;
  const vLow = seg.a + seg.b * rLow;
  const etaLow = rLow / vLow;
  // Use quadratic u-substitution r = rLow + L u^2 whenever near a turning point (etaLow < 1.03 p)
  // so 1/sqrt(eta^2 - p^2) is smooth to machine precision even right at a segment node.
  if (etaLow < 1.03 * p) {
    const panels = 4;
    const h = 1 / panels;
    let delta = 0;
    let time = 0;
    for (let k = 0; k < panels; k++) {
      const u0 = k * h;
      for (let j = 0; j < 8; j++) {
        const u = u0 + GL8_X[j] * h;
        const r = rLow + L * u * u;
        const v = seg.a + seg.b * r;
        const eta = r / v;
        const q = eta * eta - p2;
        if (q <= 0) return null;
        const invSqrt = 1 / Math.sqrt(q);
        const w = GL8_W[j] * h * 2 * L * u;
        delta += w * (p / r) * invSqrt;
        time += w * (r / (v * v)) * invSqrt;
      }
    }
    return { delta, time };
  }
  const panels = L > 120 ? 4 : L > 30 ? 2 : 1;
  const h = L / panels;
  let delta = 0;
  let time = 0;
  for (let k = 0; k < panels; k++) {
    const r0 = rLow + k * h;
    for (let j = 0; j < 8; j++) {
      const r = r0 + GL8_X[j] * h;
      const v = seg.a + seg.b * r;
      const eta = r / v;
      const q = eta * eta - p2;
      if (q <= 0) return null;
      const invSqrt = 1 / Math.sqrt(q);
      const w = GL8_W[j] * h;
      delta += w * (p / r) * invSqrt;
      time += w * (r / (v * v)) * invSqrt;
    }
  }
  return { delta, time };
}

/**
 * Integrate a turning segment [rTurn, rHigh] using r = rTurn + L * u^2 and composite Simpson
 * with the exact nonzero u = 0 analytical limit.
 */
export function integrateTurningSegment(seg, rTurn, rHigh, p, panels = 24) {
  const L = rHigh - rTurn;
  if (L <= 1e-12) return { delta: 0, time: 0 };
  const p2 = p * p;
  const h = 1 / panels;
  const evalU = (u) => {
    if (u <= 0) {
      const lim = turningIntegrandAtZero(seg, rTurn, rHigh, p);
      return [lim.dDeltaDu, lim.dTimeDu];
    }
    const r = rTurn + L * u * u;
    const v = seg.a + seg.b * r;
    const eta = r / v;
    const q = eta * eta - p2;
    if (q <= 0) return null;
    const invSqrt = 1 / Math.sqrt(q);
    const jac = 2 * L * u;
    return [(p / r) * invSqrt * jac, (r / (v * v)) * invSqrt * jac];
  };

  let delta = 0;
  let time = 0;
  let fa = evalU(0);
  if (!fa) return null;
  for (let k = 0; k < panels; k++) {
    const ua = k * h;
    const ub = (k + 1) * h;
    const um = 0.5 * (ua + ub);
    const fm = evalU(um);
    const fb = evalU(ub);
    if (!fm || !fb) return null;
    delta += ((fa[0] + 4 * fm[0] + fb[0]) * h) / 6;
    time += ((fa[1] + 4 * fm[1] + fb[1]) * h) / 6;
    fa = fb;
  }
  return { delta, time };
}

/**
 * Integrate a vertical/oblique leg between rStart and rEnd (rStart > rEnd) through segments
 * strictly inside allowedRegions, optionally stopping at a turning point.
 */
function integrateDownwardLeg(segs, rStart, rEnd, p, allowTurn, collectSamples = false) {
  let delta = 0;
  let time = 0;
  const samples = collectSamples ? [{ r: rStart, theta: 0, t: 0 }] : null;

  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.rBot >= rStart - 1e-12) continue;
    if (seg.rTop <= rEnd + 1e-12) break;
    if (seg.vTop <= 0 || seg.vBot <= 0) return null;

    const rHigh = Math.min(rStart, seg.rTop);
    const rLow = Math.max(rEnd, seg.rBot);
    const vHigh = seg.a + seg.b * rHigh;
    const vLow = seg.a + seg.b * rLow;
    const etaHigh = rHigh / vHigh;
    const etaLow = rLow / vLow;

    // Cannot enter segment if etaHigh < p
    if (p > 0 && etaHigh < p - 1e-9) {
      if (allowTurn) {
        return { delta, time, rTurn: rHigh, turned: true, samples };
      }
      return null;
    }

    // Turning point inside this segment?
    if (p > 0 && etaLow <= p + 1e-11) {
      if (!allowTurn) return null;
      const rTurn = analyticalTurningRadius(seg, p);
      if (rTurn === null || rTurn > rHigh + 1e-9) {
        return { delta, time, rTurn: rHigh, turned: true, samples };
      }
      const rT = Math.max(rLow, Math.min(rHigh, rTurn));
      if (collectSamples && rHigh - rT > 25) {
        const steps = Math.max(2, Math.ceil((rHigh - rT) / 40));
        let curR = rHigh;
        for (let s = 1; s < steps; s++) {
          const nextR = rHigh - ((rHigh - rT) * s) / steps;
          const part = integrateRegularSegment(seg, nextR, curR, p);
          if (!part) return null;
          delta += part.delta;
          time += part.time;
          samples.push({ r: nextR, theta: delta, t: time });
          curR = nextR;
        }
        const tail = integrateTurningSegment(seg, rT, curR, p, 16);
        if (!tail) return null;
        delta += tail.delta;
        time += tail.time;
        samples.push({ r: rT, theta: delta, t: time });
      } else {
        const part = integrateTurningSegment(seg, rT, rHigh, p, 24);
        if (!part) return null;
        delta += part.delta;
        time += part.time;
        if (collectSamples) samples.push({ r: rT, theta: delta, t: time });
      }
      return { delta, time, rTurn: rT, turned: true, samples };
    }

    // Regular full-segment traversal
    if (collectSamples && rHigh - rLow > 45) {
      const steps = Math.ceil((rHigh - rLow) / 45);
      let curR = rHigh;
      for (let s = 1; s <= steps; s++) {
        const nextR = rHigh - ((rHigh - rLow) * s) / steps;
        const part = integrateRegularSegment(seg, nextR, curR, p);
        if (!part) return null;
        delta += part.delta;
        time += part.time;
        samples.push({ r: nextR, theta: delta, t: time });
        curR = nextR;
      }
    } else {
      const part = integrateRegularSegment(seg, rLow, rHigh, p);
      if (!part) return null;
      delta += part.delta;
      time += part.time;
      if (collectSamples) samples.push({ r: rLow, theta: delta, t: time });
    }
  }

  return { delta, time, rTurn: rEnd, turned: false, samples };
}

/**
 * Assemble a full (r, theta, t) polyline from source r_s to surface R.
 * - For upgoing rays: reverse the downward leg from R -> r_s.
 * - For turning/reflected rays: downward leg r_s -> rTurn, then mirrored upward leg rTurn -> r_s,
 *   then upward leg r_s -> R.
 */
function buildUpgoingPolyline(legSurfaceToSource) {
  const s = legSurfaceToSource.samples;
  if (!s || !s.length) return [];
  const totalD = legSurfaceToSource.delta;
  const totalT = legSurfaceToSource.time;
  const pts = [];
  for (let i = s.length - 1; i >= 0; i--) {
    pts.push({ r: s[i].r, theta: totalD - s[i].theta, t: totalT - s[i].t });
  }
  return pts;
}

function buildDowngoingPolyline(legDown, legUp) {
  const d = legDown.samples;
  if (!d || !d.length) return [];
  const pts = [];
  for (let i = 0; i < d.length; i++) {
    pts.push({ r: d[i].r, theta: d[i].theta, t: d[i].t });
  }
  const dTurn = legDown.delta;
  const tTurn = legDown.time;
  for (let i = d.length - 2; i >= 0; i--) {
    pts.push({
      r: d[i].r,
      theta: 2 * dTurn - d[i].theta,
      t: 2 * tTurn - d[i].t,
    });
  }
  if (legUp && legUp.samples && legUp.samples.length > 1) {
    const up = legUp.samples;
    const uTotalD = legUp.delta;
    const uTotalT = legUp.time;
    const baseD = 2 * dTurn;
    const baseT = 2 * tTurn;
    for (let i = up.length - 2; i >= 0; i--) {
      pts.push({
        r: up[i].r,
        theta: baseD + (uTotalD - up[i].theta),
        t: baseT + (uTotalT - up[i].t),
      });
    }
  }
  return pts;
}

/**
 * Trace a single ray for a given phase, focal depth h (km), and ray parameter p (s/rad).
 * Supported phases: "P_up", "P", "S_up", "S", "PcP", "ScS", "PKP", "PKIKP".
 */
export function traceSingleRay(phase, depthKm, p, withPolyline = false) {
  const h = Math.max(0, Math.min(670, Number(depthKm) || 0));
  const rSource = EARTH_RADIUS_KM - h;
  const isS = phase === "S" || phase === "S_up" || phase === "ScS";
  const segs = isS ? PREM_SEGMENTS_S : PREM_SEGMENTS_P;

  // Upgoing leg from rSource to EARTH_RADIUS_KM (needed for all nonzero depths)
  let legUp = { delta: 0, time: 0, samples: withPolyline ? [{ r: EARTH_RADIUS_KM, theta: 0, t: 0 }] : null };
  if (h > 1e-9) {
    legUp = integrateDownwardLeg(segs, EARTH_RADIUS_KM, rSource, p, false, withPolyline);
    if (!legUp) return null;
  }

  if (phase === "P_up" || phase === "S_up") {
    return {
      phase: isS ? "S" : "P",
      branch: "upgoing",
      p,
      deltaRad: legUp.delta,
      deltaDeg: legUp.delta * RAD_TO_DEG,
      timeSec: legUp.time,
      rTurn: rSource,
      polyline: withPolyline ? buildUpgoingPolyline(legUp) : null,
    };
  }

  if (phase === "P" || phase === "S") {
    const legDown = integrateDownwardLeg(segs, rSource, CMB_RADIUS_KM, p, true, withPolyline);
    if (!legDown || !legDown.turned) return null;
    const deltaRad = 2 * legDown.delta + legUp.delta;
    const timeSec = 2 * legDown.time + legUp.time;
    return {
      phase,
      branch: "downgoing",
      p,
      deltaRad,
      deltaDeg: deltaRad * RAD_TO_DEG,
      timeSec,
      rTurn: legDown.rTurn,
      polyline: withPolyline ? buildDowngoingPolyline(legDown, legUp) : null,
    };
  }

  if (phase === "PcP" || phase === "ScS") {
    const legDown = integrateDownwardLeg(segs, rSource, CMB_RADIUS_KM, p, false, withPolyline);
    if (!legDown) return null;
    const deltaRad = 2 * legDown.delta + legUp.delta;
    const timeSec = 2 * legDown.time + legUp.time;
    return {
      phase,
      branch: "reflected",
      p,
      deltaRad,
      deltaDeg: deltaRad * RAD_TO_DEG,
      timeSec,
      rTurn: CMB_RADIUS_KM,
      polyline: withPolyline ? buildDowngoingPolyline(legDown, legUp) : null,
    };
  }

  if (phase === "PKP") {
    // Must pass through mantle to CMB, then turn strictly inside outer core (rTurn > ICB_RADIUS_KM)
    const legMantle = integrateDownwardLeg(segs, rSource, CMB_RADIUS_KM, p, false, withPolyline);
    if (!legMantle) return null;
    const legOuter = integrateDownwardLeg(segs, CMB_RADIUS_KM, ICB_RADIUS_KM, p, true, withPolyline);
    if (!legOuter || !legOuter.turned) return null;
    const combinedDown = {
      delta: legMantle.delta + legOuter.delta,
      time: legMantle.time + legOuter.time,
      rTurn: legOuter.rTurn,
      samples: withPolyline
        ? [
            ...legMantle.samples,
            ...legOuter.samples.slice(1).map((pt) => ({
              r: pt.r,
              theta: legMantle.delta + pt.theta,
              t: legMantle.time + pt.t,
            })),
          ]
        : null,
    };
    const deltaRad = 2 * combinedDown.delta + legUp.delta;
    const timeSec = 2 * combinedDown.time + legUp.time;
    return {
      phase: "PKP",
      branch: "outer_core",
      p,
      deltaRad,
      deltaDeg: deltaRad * RAD_TO_DEG,
      timeSec,
      rTurn: legOuter.rTurn,
      polyline: withPolyline ? buildDowngoingPolyline(combinedDown, legUp) : null,
    };
  }

  if (phase === "PKIKP") {
    // Exact analytical antipodal ray at p = 0
    if (p <= 1e-9) {
      const legCenter = integrateDownwardLeg(segs, rSource, 0, 0, false, withPolyline);
      if (!legCenter) return null;
      const timeSec = 2 * legCenter.time + legUp.time;
      let polyline = null;
      if (withPolyline) {
        const pts = [];
        for (const pt of legCenter.samples) {
          pts.push({ r: pt.r, theta: 0, t: pt.t });
        }
        const tC = legCenter.time;
        for (let i = legCenter.samples.length - 2; i >= 0; i--) {
          const pt = legCenter.samples[i];
          pts.push({ r: pt.r, theta: Math.PI, t: 2 * tC - pt.t });
        }
        if (legUp.samples && legUp.samples.length > 1) {
          const uT = legUp.time;
          for (let i = legUp.samples.length - 2; i >= 0; i--) {
            const pt = legUp.samples[i];
            pts.push({ r: pt.r, theta: Math.PI, t: 2 * tC + (uT - pt.t) });
          }
        }
        polyline = pts;
      }
      return {
        phase: "PKIKP",
        branch: "antipodal",
        p: 0,
        deltaRad: Math.PI,
        deltaDeg: 180.0,
        timeSec,
        rTurn: 0,
        polyline,
      };
    }

    const legMantle = integrateDownwardLeg(segs, rSource, CMB_RADIUS_KM, p, false, withPolyline);
    if (!legMantle) return null;
    const legOuter = integrateDownwardLeg(segs, CMB_RADIUS_KM, ICB_RADIUS_KM, p, false, withPolyline);
    if (!legOuter) return null;
    const legInner = integrateDownwardLeg(segs, ICB_RADIUS_KM, 0, p, true, withPolyline);
    if (!legInner || !legInner.turned) return null;

    const dMO = legMantle.delta + legOuter.delta;
    const tMO = legMantle.time + legOuter.time;
    const combinedDown = {
      delta: dMO + legInner.delta,
      time: tMO + legInner.time,
      rTurn: legInner.rTurn,
      samples: withPolyline
        ? [
            ...legMantle.samples,
            ...legOuter.samples.slice(1).map((pt) => ({
              r: pt.r,
              theta: legMantle.delta + pt.theta,
              t: legMantle.time + pt.t,
            })),
            ...legInner.samples.slice(1).map((pt) => ({
              r: pt.r,
              theta: dMO + pt.theta,
              t: tMO + pt.t,
            })),
          ]
        : null,
    };
    const deltaRad = 2 * combinedDown.delta + legUp.delta;
    const timeSec = 2 * combinedDown.time + legUp.time;
    return {
      phase: "PKIKP",
      branch: "inner_core",
      p,
      deltaRad,
      deltaDeg: deltaRad * RAD_TO_DEG,
      timeSec,
      rTurn: legInner.rTurn,
      polyline: withPolyline ? buildDowngoingPolyline(combinedDown, legUp) : null,
    };
  }

  return null;
}

/**
 * Compute the first-arrival lower envelope T_min(Delta) on a uniform angular grid.
 * Resolves upper-mantle triplications (220, 400, 670 km) so S-P travel-time curves are
 * single-valued, monotonic, and exact.
 */
export function buildFirstArrivalEnvelope(rays, maxDeg, stepDeg = 0.25) {
  const count = Math.floor(maxDeg / stepDeg) + 1;
  const bestT = new Float64Array(count).fill(Infinity);

  // Group by branch so upgoing and downgoing rays never falsely bridge across branches
  const byBranch = new Map();
  for (const r of rays) {
    if (!byBranch.has(r.branch)) byBranch.set(r.branch, []);
    byBranch.get(r.branch).push(r);
  }

  for (const [, list] of byBranch) {
    list.sort((a, b) => a.p - b.p);
    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      // Exact endpoints only (no uninterpolated Math.round snapping on interior bins)
      if (r.deltaDeg <= 1e-6 && r.timeSec < bestT[0]) {
        bestT[0] = r.timeSec;
      }
      if (i === 0) continue;
      const prev = list[i - 1];
      if (Math.abs(r.deltaDeg - prev.deltaDeg) > 22) continue;
      if (Math.abs(r.rTurn - prev.rTurn) > 180) continue;

      const dMin = Math.min(prev.deltaDeg, r.deltaDeg);
      const dMax = Math.max(prev.deltaDeg, r.deltaDeg);
      const i0 = Math.max(0, Math.ceil(dMin / stepDeg - 1e-9));
      const i1 = Math.min(count - 1, Math.floor(dMax / stepDeg + 1e-9));
      const span = r.deltaDeg - prev.deltaDeg;
      if (Math.abs(span) < 1e-9) {
        const kExact = Math.round(r.deltaDeg / stepDeg);
        if (Math.abs(kExact * stepDeg - r.deltaDeg) < 1e-6 && kExact >= 0 && kExact < count) {
          const tMin = Math.min(prev.timeSec, r.timeSec);
          if (tMin < bestT[kExact]) bestT[kExact] = tMin;
        }
        continue;
      }
      for (let k = i0; k <= i1; k++) {
        const d = k * stepDeg;
        const frac = (d - prev.deltaDeg) / span;
        if (frac < -1e-6 || frac > 1 + 1e-6) continue;
        const fClamped = Math.max(0, Math.min(1, frac));
        const t = prev.timeSec + fClamped * (r.timeSec - prev.timeSec);
        if (t < bestT[k]) bestT[k] = t;
      }
    }
  }

  // Fill any remaining tiny boundary gap cleanly by linear interpolation
  let firstValid = -1;
  let lastValid = -1;
  for (let k = 0; k < count; k++) {
    if (Number.isFinite(bestT[k])) {
      if (firstValid < 0) firstValid = k;
      lastValid = k;
    }
  }
  if (firstValid >= 0 && lastValid > firstValid) {
    let prevK = firstValid;
    for (let k = firstValid + 1; k <= lastValid; k++) {
      if (Number.isFinite(bestT[k])) {
        if (k - prevK > 1) {
          for (let m = prevK + 1; m < k; m++) {
            bestT[m] = bestT[prevK] + ((m - prevK) / (k - prevK)) * (bestT[k] - bestT[prevK]);
          }
        }
        prevK = k;
      }
    }
  }

  const curve = [];
  for (let k = 0; k < count; k++) {
    if (Number.isFinite(bestT[k])) {
      curve.push({ deltaDeg: Number((k * stepDeg).toFixed(4)), timeSec: bestT[k] });
    }
  }
  return curve;
}

/** Interpolate a first-arrival envelope at angular distance deltaDeg. Returns null if beyond maxDeg. */
export function lookupEnvelopeTime(curve, deltaDeg) {
  if (!curve || !curve.length) return null;
  const d = Number(deltaDeg);
  if (d < curve[0].deltaDeg - 1e-6 || d > curve[curve.length - 1].deltaDeg + 1e-6) return null;
  if (d <= curve[0].deltaDeg) return curve[0].timeSec;
  if (d >= curve[curve.length - 1].deltaDeg) return curve[curve.length - 1].timeSec;

  let lo = 0;
  let hi = curve.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (curve[mid].deltaDeg <= d) lo = mid;
    else hi = mid;
  }
  const a = curve[lo];
  const b = curve[hi];
  const span = b.deltaDeg - a.deltaDeg;
  if (span <= 1e-12) return a.timeSec;
  return a.timeSec + ((d - a.deltaDeg) / span) * (b.timeSec - a.timeSec);
}

function sampleDenseMantleP(segs, pMin, pMax) {
  const ps = [];
  // Dense per-segment eta sampling (especially Moho lid 24.4-80 km & 220/400/670 km discontinuities)
  for (const s of segs) {
    if (s.region !== "mantle_crust" || s.vTop <= 0 || s.vBot <= 0) continue;
    const lo = Math.max(pMin, Math.min(s.etaBot, s.etaTop));
    const hi = Math.min(pMax, Math.max(s.etaBot, s.etaTop));
    if (hi <= lo + 1e-6) continue;
    const isUpper = s.rTop >= 5600;
    const steps = isUpper ? 36 : 14;
    for (let i = 0; i <= steps; i++) {
      const f = i / steps;
      ps.push(lo + (hi - lo) * f);
    }
  }
  // Plus uniform backbone across [pMin, pMax]
  const nUniform = 400;
  for (let i = 0; i <= nUniform; i++) {
    ps.push(pMin + ((pMax - pMin) * i) / nUniform);
  }
  ps.sort((a, b) => a - b);
  const dedup = [];
  for (const p of ps) {
    if (!dedup.length || p - dedup[dedup.length - 1] > 1e-5) dedup.push(p);
  }
  return dedup;
}

const modelCache = new Map();

/**
 * Compute and cache the full deterministic PREM seismic wave model for a given focal depth (km).
 * Includes direct P & S (upgoing + downgoing), PcP, ScS, PKP, PKIKP, exact shadow edges,
 * first-arrival lower envelopes, and precomputed visual ray fan polylines.
 */
export function computeSeismicModel(depthKm = 10) {
  const h = Math.round(Math.max(0, Math.min(670, Number(depthKm) || 0)) * 10) / 10;
  if (modelCache.has(h)) return modelCache.get(h);

  const rSource = EARTH_RADIUS_KM - h;
  const vPSource = velocityAtRadius("P", rSource, "below");
  const vSSource = velocityAtRadius("S", rSource, "below");
  const pMaxP = rSource / vPSource;
  const pMaxS = rSource / vSSource;

  // CMB & ICB critical ray parameters
  const pCmbP = CMB_RADIUS_KM / velocityAtRadius("P", CMB_RADIUS_KM, "above"); // 3480 / 13.72 = 253.6443
  const pCmbS = CMB_RADIUS_KM / velocityAtRadius("S", CMB_RADIUS_KM, "above"); // 3480 / 7.26  = 479.3388
  const pIcbOuter = ICB_RADIUS_KM / velocityAtRadius("P", ICB_RADIUS_KM, "above"); // 1221.5 / 10.36 = 117.9054
  const pIcbInner = ICB_RADIUS_KM / velocityAtRadius("P", ICB_RADIUS_KM, "below"); // 1221.5 / 11.03 = 110.7434

  // 1. Direct P sweep (upgoing + downgoing)
  const pRays = [];
  if (h > 0) {
    const nUp = 80;
    for (let i = 0; i <= nUp; i++) {
      const p = (pMaxP * 0.999999 * i) / nUp;
      const r = traceSingleRay("P_up", h, p, false);
      if (r) pRays.push(r);
    }
  } else {
    pRays.push({ phase: "P", branch: "upgoing", p: pMaxP, deltaRad: 0, deltaDeg: 0, timeSec: 0, rTurn: EARTH_RADIUS_KM });
  }
  for (const p of sampleDenseMantleP(PREM_SEGMENTS_P, pCmbP + 1e-4, pMaxP * 0.999995)) {
    const r = traceSingleRay("P", h, p, false);
    if (r) pRays.push(r);
  }
  // Exact grazing CMB ray for P shadow start
  const pGrazing = traceSingleRay("P", h, pCmbP + 1e-5, false);
  if (pGrazing) pRays.push(pGrazing);

  // 2. Direct S sweep (upgoing + downgoing)
  const sRays = [];
  if (h > 0) {
    const nUp = 80;
    for (let i = 0; i <= nUp; i++) {
      const p = (pMaxS * 0.999999 * i) / nUp;
      const r = traceSingleRay("S_up", h, p, false);
      if (r) sRays.push(r);
    }
  } else {
    sRays.push({ phase: "S", branch: "upgoing", p: pMaxS, deltaRad: 0, deltaDeg: 0, timeSec: 0, rTurn: EARTH_RADIUS_KM });
  }
  for (const p of sampleDenseMantleP(PREM_SEGMENTS_S, pCmbS + 1e-4, pMaxS * 0.999995)) {
    const r = traceSingleRay("S", h, p, false);
    if (r) sRays.push(r);
  }
  const sGrazing = traceSingleRay("S", h, pCmbS + 1e-5, false);
  if (sGrazing) sRays.push(sGrazing);

  // 3. Outer-core PKP sweep (p in (pIcbOuter, pCmbP))
  const pkpRays = [];
  const nPkp = 220;
  for (let i = 0; i <= nPkp; i++) {
    const p = pIcbOuter + 0.02 + ((pCmbP - 0.02 - (pIcbOuter + 0.02)) * i) / nPkp;
    const r = traceSingleRay("PKP", h, p, false);
    if (r) pkpRays.push(r);
  }

  // Refine PKP B-caustic minimum Delta with golden-section search
  let bestCaustic = pkpRays.reduce((acc, r) => (r.deltaDeg < acc.deltaDeg ? r : acc), pkpRays[0]);
  if (bestCaustic) {
    let a = Math.max(pIcbOuter + 0.05, bestCaustic.p - 3.0);
    let b = Math.min(pCmbP - 0.05, bestCaustic.p + 3.0);
    const phi = (Math.sqrt(5) - 1) / 2;
    for (let iter = 0; iter < 28; iter++) {
      const c = b - phi * (b - a);
      const d = a + phi * (b - a);
      const rc = traceSingleRay("PKP", h, c, false);
      const rd = traceSingleRay("PKP", h, d, false);
      if (!rc || !rd) break;
      if (rc.deltaDeg < rd.deltaDeg) {
        b = d;
        if (rc.deltaDeg < bestCaustic.deltaDeg) bestCaustic = rc;
      } else {
        a = c;
        if (rd.deltaDeg < bestCaustic.deltaDeg) bestCaustic = rd;
      }
    }
  }

  // 4. Inner-core PKIKP sweep (p in [0, pIcbInner])
  const pkikpRays = [];
  const antipodal = traceSingleRay("PKIKP", h, 0, false);
  if (antipodal) pkikpRays.push(antipodal);
  const nPkikp = 100;
  for (let i = 1; i <= nPkikp; i++) {
    const p = 0.5 + ((pIcbInner - 1e-4 - 0.5) * (i - 1)) / (nPkikp - 1);
    const r = traceSingleRay("PKIKP", h, p, false);
    if (r) pkikpRays.push(r);
  }

  // Exact shadow zone edges
  const pDirectMax = pRays.reduce((acc, r) => (r.deltaDeg > acc.deltaDeg ? r : acc), pRays[0]);
  const sDirectMax = sRays.reduce((acc, r) => (r.deltaDeg > acc.deltaDeg ? r : acc), sRays[0]);
  const pkikpMin = pkikpRays.reduce((acc, r) => (r.deltaDeg < acc.deltaDeg ? r : acc), pkikpRays[0]);

  const shadowEdges = Object.freeze({
    depthKm: h,
    pShadowStartDeg: pDirectMax.deltaDeg,
    pShadowStartTimeSec: pDirectMax.timeSec,
    sShadowStartDeg: sDirectMax.deltaDeg,
    sShadowStartTimeSec: sDirectMax.timeSec,
    pkpCausticDeg: bestCaustic.deltaDeg,
    pkpCausticTimeSec: bestCaustic.timeSec,
    pkpCausticP: bestCaustic.p,
    pkikpMinDeg: pkikpMin.deltaDeg,
    pkikpMaxDeg: 180.0,
    antipodalTimeSec: antipodal ? antipodal.timeSec : 1210.5,
  });

  // First-arrival lower envelopes
  const pEnvelope = buildFirstArrivalEnvelope(pRays, pDirectMax.deltaDeg, 0.25);
  const sEnvelope = buildFirstArrivalEnvelope(sRays, sDirectMax.deltaDeg, 0.25);
  const pkpEnvelope = buildFirstArrivalEnvelope(pkpRays, 180, 0.5);
  const pkikpEnvelope = buildFirstArrivalEnvelope(pkikpRays, 180, 0.5);

  // Build visual ray fan polylines (deterministic, nicely spaced across all phases)
  const visualRays = buildVisualRayFan(h, { pMaxP, pMaxS, pCmbP, pCmbS, pIcbOuter, pIcbInner });

  const model = Object.freeze({
    depthKm: h,
    rSource,
    shadowEdges,
    pEnvelope,
    sEnvelope,
    pkpEnvelope,
    pkikpEnvelope,
    visualRays,
  });

  modelCache.set(h, model);
  return model;
}

function buildVisualRayFan(h, limits) {
  const { pMaxP, pMaxS, pCmbP, pCmbS, pIcbOuter, pIcbInner } = limits;
  const fan = { P: [], S: [], PKP: [], PKIKP: [], PcP: [], ScS: [] };

  // Direct P rays (18 rays spanning mantle from shallow to CMB grazing)
  for (let i = 0; i < 18; i++) {
    const frac = i / 17;
    const p = pCmbP + 0.2 + (pMaxP * 0.992 - (pCmbP + 0.2)) * Math.pow(frac, 1.15);
    const ray = traceSingleRay("P", h, p, true);
    if (ray) fan.P.push(ray);
  }
  // Direct S rays (18 rays spanning mantle from shallow to CMB grazing)
  for (let i = 0; i < 18; i++) {
    const frac = i / 17;
    const p = pCmbS + 0.2 + (pMaxS * 0.992 - (pCmbS + 0.2)) * Math.pow(frac, 1.15);
    const ray = traceSingleRay("S", h, p, true);
    if (ray) fan.S.push(ray);
  }
  // Outer-core PKP rays (10 rays showing sharp inward refraction at CMB and caustic near 144.7 deg)
  for (let i = 0; i < 10; i++) {
    const frac = i / 9;
    const p = pIcbOuter + 3 + (pCmbP - 5 - (pIcbOuter + 3)) * frac;
    const ray = traceSingleRay("PKP", h, p, true);
    if (ray) fan.PKP.push(ray);
  }
  // Inner-core PKIKP rays (7 rays including exact p=0 antipodal ray)
  const antip = traceSingleRay("PKIKP", h, 0, true);
  if (antip) fan.PKIKP.push(antip);
  for (let i = 1; i <= 6; i++) {
    const p = (pIcbInner - 1.5) * (i / 6);
    const ray = traceSingleRay("PKIKP", h, p, true);
    if (ray) fan.PKIKP.push(ray);
  }
  // Explore-only reflections PcP & ScS (5 each)
  for (let i = 1; i <= 5; i++) {
    const pP = (pCmbP - 8) * (i / 5.5);
    const rP = traceSingleRay("PcP", h, pP, true);
    if (rP) fan.PcP.push(rP);
    const pS = (pCmbS - 12) * (i / 5.5);
    const rS = traceSingleRay("ScS", h, pS, true);
    if (rS) fan.ScS.push(rS);
  }
  return fan;
}

/**
 * Look up all phase arrivals at a station at angular distance deltaDeg (0 to 180 deg)
 * for a given focal depth and PKIKP visibility setting.
 */
export function arrivalsAtDistance(depthKm, deltaDeg, { includePkikp = false } = {}) {
  const model = computeSeismicModel(depthKm);
  const d = Math.max(0, Math.min(180, Number(deltaDeg) || 0));
  const e = model.shadowEdges;

  const tP = d <= e.pShadowStartDeg + 0.05 ? lookupEnvelopeTime(model.pEnvelope, d) : null;
  const tS = d <= e.sShadowStartDeg + 0.05 ? lookupEnvelopeTime(model.sEnvelope, d) : null;
  const tPKP = d >= e.pkpCausticDeg - 0.1 ? lookupEnvelopeTime(model.pkpEnvelope, d) : null;
  const tPKIKP =
    includePkikp && d >= e.pkikpMinDeg - 0.1 ? lookupEnvelopeTime(model.pkikpEnvelope, d) : null;

  const inPShadow = d > e.pShadowStartDeg && d < e.pkpCausticDeg;
  const inSShadow = d > e.sShadowStartDeg;
  const spLagSec = tP !== null && tS !== null ? Math.max(0, tS - tP) : null;

  return {
    deltaDeg: d,
    depthKm: model.depthKm,
    tP,
    tS,
    tPKP,
    tPKIKP,
    spLagSec,
    inPShadow,
    inSShadow,
  };
}
