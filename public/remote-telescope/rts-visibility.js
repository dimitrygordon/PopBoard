// World Observatory Map (equirectangular with solar terminator) + 24h/48h Visibility Timeline.
import { SITES } from "./rts-sites.js";
import { computeTargetGeometry, evaluateWeather, gmstDeg } from "./rts-astro.js";
import { sunPosition } from "../night-sky/ns-ephem.js";

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

/** Compute subsolar latitude and east-positive longitude in degrees at unixMs. */
export function computeSubsolarPoint(unixMs) {
  const sun = sunPosition(unixMs);
  const gmst = gmstDeg(unixMs);
  let lonDeg = ((sun.raDeg - gmst) % 360 + 540) % 360 - 180;
  return { latDeg: sun.decDeg, lonDeg };
}

/** Compute 24h or 48h visibility series for one site & target. */
export function computeSiteTimeline(site, target, startMs, { hours = 24, stepMin = 30 } = {}) {
  const steps = Math.floor((hours * 60) / stepMin) + 1;
  const points = [];
  let bestAlt = -90;
  let bestMs = startMs;
  let observableMinutes = 0;

  for (let i = 0; i < steps; i++) {
    const tMs = startMs + i * stepMin * 60000;
    const g = computeTargetGeometry(site, target, tMs);
    const isSweetSpot = g.isSpace ? g.observable : g.isAstroNight && g.altDeg >= 30 && g.airmassX !== null && g.airmassX <= 2.0;
    const isObservable = g.isSpace ? g.observable : g.isAstroNight && g.altDeg >= (site.minAltDeg ?? 30);
    if (isObservable) observableMinutes += stepMin;
    if ((g.isAstroNight || g.isSpace) && g.altDeg > bestAlt) {
      bestAlt = g.altDeg;
      bestMs = tMs;
    }
    points.push({
      tMs,
      hourOffset: (i * stepMin) / 60,
      altDeg: g.altDeg,
      airmassX: g.airmassX,
      isAstroNight: g.isAstroNight,
      sunAltDeg: g.sunAltDeg,
      moonSepDeg: g.moonSepDeg,
      isObservable,
      isSweetSpot,
      status: g.status,
    });
  }

  return {
    siteId: site.id,
    siteName: site.name,
    isSpace: site.isSpace,
    points,
    bestAlt,
    bestMs,
    observableHours: Number((observableMinutes / 60).toFixed(1)),
  };
}

/** Compute visibility timelines across all 5 observatories. */
export function computeNetworkVisibility(target, startMs, opts = {}) {
  const subsolar = computeSubsolarPoint(startMs);
  const timelines = SITES.map((site) => computeSiteTimeline(site, target, startMs, opts));
  return { subsolar, timelines };
}

// Simplified stylized continent silhouettes (equirectangular 360x180 -> x=(lon+180), y=(90-lat))
const CONTINENTS_SVG = `
  <g fill="rgba(245,236,216,0.08)" stroke="rgba(245,236,216,0.16)" stroke-width="0.6">
    <path d="M18,32 L54,20 L114,22 L124,42 L106,58 L92,66 L80,76 L72,72 L56,56 L36,46 Z"/>
    <path d="M98,84 L120,88 L142,106 L132,138 L114,154 L106,136 L98,108 Z"/>
    <path d="M168,26 L216,24 L236,36 L220,50 L196,52 L176,46 Z"/>
    <path d="M164,58 L206,56 L226,82 L214,126 L194,132 L178,104 L162,84 Z"/>
    <path d="M224,24 L318,22 L338,44 L314,72 L286,86 L256,82 L236,62 L222,46 Z"/>
    <path d="M294,104 L334,104 L340,128 L314,138 L292,126 Z"/>
  </g>
`;

/** Build equirectangular SVG path for the night hemisphere polygon. */
function buildNightPolygonPath(subsolar) {
  const latS = subsolar.latDeg * DEG;
  const lonS = subsolar.lonDeg;
  const pts = [];
  for (let lon = -180; lon <= 180; lon += 6) {
    const h = (lon - lonS) * DEG;
    // Terminator: tan(lat) = -cos(h) / tan(latS)
    let latDeg;
    if (Math.abs(subsolar.latDeg) < 0.2) {
      latDeg = Math.cos(h) >= 0 ? -85 : 85;
    } else {
      latDeg = Math.atan(-Math.cos(h) / Math.tan(latS)) * RAD;
    }
    const x = lon + 180;
    const y = 90 - latDeg;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  // Close polygon over whichever pole is in darkness (opposite hemisphere to subsolar lat)
  const darkPoleY = subsolar.latDeg >= 0 ? 180 : 0;
  return `M 0,${darkPoleY} L ${pts.join(" L ")} L 360,${darkPoleY} Z`;
}

/** Render interactive World Observatory Map + 24h/48h Visibility Timeline HTML. */
export function renderVisibilityPanelHtml({ target, activeSiteId, simMs, weatherBySite = {}, hours = 24 }) {
  const { subsolar, timelines } = computeNetworkVisibility(target, simMs, { hours, stepMin: hours === 48 ? 60 : 30 });
  const nightPath = buildNightPolygonPath(subsolar);

  const sitePins = SITES.map((s) => {
    const g = computeTargetGeometry(s, target, simMs);
    const wx = evaluateWeather(weatherBySite[s.id] ?? s.defaultWeather);
    const x = s.isSpace ? 324 : s.lonDeg + 180;
    const y = s.isSpace ? 22 : 90 - s.latDeg;
    const isActive = s.id === activeSiteId;

    let color = "#A89E8E";
    let statusText = "DAY";
    if (s.isSpace) {
      color = g.observable ? "#6EC4E8" : "#E07A7A";
      statusText = "SPACE";
    } else if (g.isAstroNight) {
      if (wx.domeClosed) {
        color = "#E07A7A";
        statusText = "CLOUD";
      } else if (g.observable) {
        color = "#6EC4E8";
        statusText = "NIGHT";
      } else {
        color = "#F2B880";
        statusText = "LOW";
      }
    }

    const shape = s.isSpace
      ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5" fill="none" stroke="${color}" stroke-width="1.6" stroke-dasharray="2.5 1.5"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.2" fill="${color}"/>`
      : statusText === "CLOUD"
        ? `<polygon points="${x.toFixed(1)},${(y - 5.5).toFixed(1)} ${(x + 5.2).toFixed(1)},${(y + 4.2).toFixed(1)} ${(x - 5.2).toFixed(1)},${(y + 4.2).toFixed(1)}" fill="${color}"/>`
        : `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${isActive ? 5.2 : 4.1}" fill="${color}" stroke="#0D0F17" stroke-width="1.2"/>`;

    const halo = isActive
      ? `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="none" stroke="#F5ECD8" stroke-width="1.2" opacity="0.85"/>`
      : "";

    return `
      <g class="rts-map-pin" data-action="select-site" data-site="${s.id}" style="cursor:pointer" role="button" tabindex="0" aria-label="${s.name} (${statusText})">
        ${halo}
        ${shape}
        <text x="${(x + 8).toFixed(1)}" y="${(y + 3).toFixed(1)}" fill="#F5ECD8" font-size="8.5" font-family="var(--rts-font-mono)" font-weight="600">${s.id}</text>
      </g>
    `;
  }).join("");

  const timelineRows = timelines
    .map((tl) => {
      const cells = tl.points
        .slice(0, -1)
        .map((pt) => {
          const cls = pt.isSweetSpot
            ? "is-sweet"
            : pt.isObservable
              ? "is-ok"
              : pt.isAstroNight
                ? "is-night"
                : "is-day";
          const tip = `${tl.siteId} +${pt.hourOffset}h: Alt ${pt.altDeg.toFixed(0)}°${pt.airmassX !== null ? `, X ${pt.airmassX.toFixed(2)}` : ""}`;
          return `<button type="button" class="rts-tl-cell ${cls}" data-action="scrub-window" data-site="${tl.siteId}" data-ms="${pt.tMs}" title="${tip}"></button>`;
        })
        .join("");

      return `
        <div class="rts-tl-row ${tl.siteId === activeSiteId ? "is-active" : ""}">
          <button type="button" class="rts-tl-site" data-action="select-site" data-site="${tl.siteId}">${tl.siteId}</button>
          <div class="rts-tl-bar">${cells}</div>
          <span class="rts-tl-hrs">${tl.observableHours}h</span>
        </div>
      `;
    })
    .join("");

  return `
    <div class="rts-vis-modal" role="dialog" aria-label="World Observatory Visibility Map" data-testid="visibility-modal">
      <div class="rts-vis-card">
        <div class="rts-modal-head">
          <div>
            <p class="rts-panel-title">GLOBAL VISIBILITY &amp; ${hours}H TIMELINE</p>
            <h2 class="rts-modal-title">${target.code} ${target.name} · Day/Night Terminator</h2>
          </div>
          <div class="rts-vis-head-actions">
            <button type="button" class="rts-seg-btn ${hours === 24 ? "is-active" : ""}" data-action="vis-hours" data-hours="24">24H</button>
            <button type="button" class="rts-seg-btn ${hours === 48 ? "is-active" : ""}" data-action="vis-hours" data-hours="48">48H</button>
            <button type="button" class="rts-icon-btn" data-action="close-visibility" aria-label="Close visibility map">&times;</button>
          </div>
        </div>
        <div class="rts-world-map-wrap">
          <svg viewBox="0 0 360 180" class="rts-world-map-svg" aria-label="World Map with Day Night Terminator">
            <rect width="360" height="180" fill="#181B27"/>
            ${CONTINENTS_SVG}
            <path d="${nightPath}" fill="rgba(13,15,23,0.62)" stroke="rgba(242,184,128,0.45)" stroke-width="0.9"/>
            <line x1="0" y1="90" x2="360" y2="90" stroke="rgba(245,236,216,0.1)" stroke-width="0.6" stroke-dasharray="3 3"/>
            ${sitePins}
          </svg>
        </div>
        <div class="rts-vis-legend">
          <span><i class="rts-leg-dot is-sweet"></i> Sweet Spot (&ge;30°, X&le;2.0)</span>
          <span><i class="rts-leg-dot is-ok"></i> Observable (20-30°)</span>
          <span><i class="rts-leg-dot is-night"></i> Astro Night (&lt;20°)</span>
          <span><i class="rts-leg-dot is-day"></i> Daylight</span>
        </div>
        <div class="rts-tl-list">${timelineRows}</div>
      </div>
    </div>
  `;
}
