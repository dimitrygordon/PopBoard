// Thin astronomy adapter over PopBoard's tested Night Sky ephemeris engine.
import {
  julianDate,
  centuriesSinceJ2000,
  precessRaDec,
  gmstDeg,
  lstDeg,
  raDecToAltAz,
  airmass,
  extinctionMag,
  angleBetweenDeg,
} from "../night-sky/ns-astro.js";
import { sunPosition, moonGeocentric, moonTopocentric, moonPhase } from "../night-sky/ns-ephem.js";

export { julianDate, gmstDeg, lstDeg, airmass, extinctionMag, angleBetweenDeg };

export function formatHmsFromDeg(deg) {
  const norm = ((deg % 360) + 360) % 360;
  const totalMin = Math.round((norm / 15) * 60);
  const hh = Math.floor(totalMin / 60) % 24;
  const mm = totalMin % 60;
  return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
}

export function formatUtcHm(unixMs) {
  const d = new Date(unixMs);
  return `${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** Compute live observing geometry for a site and J2000 target at unixMs. */
export function computeTargetGeometry(site, target, unixMs) {
  const T = centuriesSinceJ2000(unixMs);
  const targetOfDate = precessRaDec(target.raDeg, target.decDeg, T);
  const sun = sunPosition(unixMs);
  const sunSepDeg = angleBetweenDeg(targetOfDate.raDeg, targetOfDate.decDeg, sun.raDeg, sun.decDeg);
  const moonLit = moonPhase(unixMs);

  if (site.isSpace) {
    const moon = moonGeocentric(unixMs);
    const moonSepDeg = angleBetweenDeg(targetOfDate.raDeg, targetOfDate.decDeg, moon.raDeg, moon.decDeg);
    const sunLimit = site.sunAvoidDeg ?? 50.0;
    const moonLimit = site.moonAvoidDeg ?? 9.0;
    const sunBlocked = sunSepDeg <= sunLimit;
    const moonBlocked = moonSepDeg < moonLimit;
    return {
      isSpace: true,
      altDeg: 62,
      azDeg: 145,
      airmassX: 0,
      extinction: 0,
      sunAltDeg: null,
      sunSepDeg,
      moonAltDeg: null,
      moonAzDeg: null,
      moonSepDeg,
      moonLit,
      isAstroNight: true,
      lstLabel: "ORBIT",
      observable: !sunBlocked && !moonBlocked,
      blockReason: sunBlocked
        ? `Sun avoidance (< ${sunLimit} deg)`
        : moonBlocked
          ? `Moon avoidance (< ${moonLimit} deg)`
          : null,
      status: sunBlocked || moonBlocked ? "blocked" : "optimal",
    };
  }

  const targetPos = raDecToAltAz(target.raDeg / 15, target.decDeg, unixMs, site.latDeg, site.lonDeg);
  const sunPos = raDecToAltAz(sun.raDeg / 15, sun.decDeg, unixMs, site.latDeg, site.lonDeg, { precession: false });
  const moon = moonTopocentric(unixMs, site.latDeg, site.lonDeg);
  const moonPos = raDecToAltAz(moon.raDeg / 15, moon.decDeg, unixMs, site.latDeg, site.lonDeg, { precession: false });
  const moonSepDeg = angleBetweenDeg(targetOfDate.raDeg, targetOfDate.decDeg, moon.raDeg, moon.decDeg);
  const lst = lstDeg(unixMs, site.lonDeg);
  const X = airmass(targetPos.alt);
  const ext = extinctionMag(targetPos.alt);
  const maxPossibleAlt = 90 - Math.abs(site.latDeg - target.decDeg);
  const isAstroNight = sunPos.alt <= -18;
  const minAlt = site.minAltDeg ?? 30;

  let status = "optimal";
  let blockReason = null;
  if (maxPossibleAlt < minAlt) {
    status = "blocked";
    blockReason = maxPossibleAlt < 0 ? "Never rises at this site" : `Peaks at ${maxPossibleAlt.toFixed(1)} deg (< ${minAlt} deg)`;
  } else if (targetPos.alt < 0 || X === null) {
    status = "blocked";
    blockReason = "Below horizon";
  } else if (targetPos.alt < minAlt) {
    status = "blocked";
    blockReason = `Below ${minAlt} deg limit`;
  } else if (X > 1.5) {
    status = "caution";
  }

  return {
    isSpace: false,
    altDeg: targetPos.alt,
    azDeg: targetPos.az,
    airmassX: X,
    extinction: ext,
    sunAltDeg: sunPos.alt,
    sunSepDeg,
    moonAltDeg: moonPos.alt,
    moonAzDeg: moonPos.az,
    moonSepDeg,
    moonLit,
    isAstroNight,
    lstLabel: formatHmsFromDeg(lst),
    maxPossibleAlt,
    observable: status !== "blocked",
    blockReason,
    status,
  };
}

/** Evaluate weather dome-closure thresholds (Spec Section 2.5 & 4.3). */
export function evaluateWeather(weather) {
  if (!weather) {
    return { status: "optimal", domeClosed: false, label: "SPACE · CLEAR", reason: null };
  }
  if (weather.precipMm > 0) return { status: "blocked", domeClosed: true, label: "DOME CLOSED: PRECIPITATION", reason: "Precipitation detected" };
  if (weather.humidityPct > 90) return { status: "blocked", domeClosed: true, label: "DOME CLOSED: HUMIDITY", reason: "Humidity > 90%" };
  if (weather.dewSpreadC < 1.0) return { status: "blocked", domeClosed: true, label: "DOME CLOSED: DEW RISK", reason: "Dew spread < 1 C" };
  if (weather.windMs > 20) return { status: "blocked", domeClosed: true, label: "DOME CLOSED: HIGH WIND", reason: "Wind gusts > 20 m/s" };
  if (weather.cloudPct > 70) return { status: "blocked", domeClosed: true, label: "DOME CLOSED: CLOUD COVER", reason: "Cloud cover > 70%" };
  if (weather.cloudPct > 30 || weather.dewSpreadC < 2.0) {
    return { status: "caution", domeClosed: false, label: "THIN CLOUD", reason: "Reduced transparency" };
  }
  return { status: "optimal", domeClosed: false, label: "CLEAR", reason: null };
}

/** Find a good night-time observation timestamp within the next 24h for a site + target. */
export function findBestWindowMs(site, target, startMs) {
  if (site.isSpace) return startMs;
  let bestMs = startMs;
  let bestScore = -999;
  for (let m = 0; m < 24 * 60; m += 15) {
    const t = startMs + m * 60000;
    const g = computeTargetGeometry(site, target, t);
    const score = (g.isAstroNight ? 200 : 0) + g.altDeg;
    if (score > bestScore) {
      bestScore = score;
      bestMs = t;
    }
  }
  return bestMs;
}

/** Simplified physical SNR and detector well-fill estimate for the Exposure & SNR dial. */
export function estimateExposureMetrics({ site, target, filterId, exptimeSec, stackCount, binning, airmassX }) {
  const apertureFactor = Math.pow(site.apertureM / 3.5, 2);
  const magFlux = Math.pow(10, -0.4 * (target.magV - 4.0));
  const isNarrow = filterId === "Ha" || filterId === "OIII" || filterId === "SII";
  const filterPass = isNarrow ? 0.22 : 1.0;
  const extFactor = site.isSpace || airmassX === null ? 1.0 : Math.pow(10, -0.4 * 0.25 * airmassX);
  const bin2 = binning === "2x2" ? 4 : 1;

  const peakRate = 46 * apertureFactor * magFlux * filterPass * extFactor * bin2;
  const peakElectrons = peakRate * exptimeSec;
  const wellPct = Math.min(180, (peakElectrons / site.fullWellE) * 100);
  const clipped = wellPct >= 100;

  // Linear Pogson flux (every 5 magnitudes fainter = 100x less light)
  const signalE = Math.max(1e-6, 120 * apertureFactor * magFlux * filterPass * extFactor * exptimeSec * bin2);
  // Sky background scales with collecting area and pixel solid angle
  const pixelAreaFactor = Math.pow((site.pixelScaleArcsec ?? 0.11) / 0.11, 2);
  const skyE = (isNarrow ? 4 : 18) * apertureFactor * pixelAreaFactor * exptimeSec * bin2;
  const rn = site.readNoiseE;
  const singleSnr = signalE / Math.sqrt(signalE + skyE + rn * rn);
  const snr = singleSnr * Math.sqrt(Math.max(1, stackCount));

  let status = "optimal";
  let label = "CRISP";
  if (clipped) {
    status = "blocked";
    label = "CLIPPED";
  } else if (snr < 12) {
    status = "caution";
    label = "LOW SNR";
  }
  return {
    snr: Math.round(snr),
    wellPct: Math.round(wellPct),
    clipped,
    totalIntSec: exptimeSec * stackCount,
    signalE,
    skyE,
    status,
    label,
  };
}
