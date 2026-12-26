// Visual-first Observatory HUD & Sandbox Console (Slice 1c: Visibility Map, Real FITS Viewer, Interior + WebXR VR).
import { SITES, SITE_BY_ID, FILTERS } from "./rts-sites.js";
import { CATALOG, TARGET_BY_ID } from "./rts-catalog.js";
import {
  computeTargetGeometry,
  evaluateWeather,
  estimateExposureMetrics,
  formatUtcHm,
} from "./rts-astro.js";
import { getActiveWeather, REQUEST_STATES, MISSIONS, mission1CompletionLines } from "./rts-state.js";
import { synthesizeFitsFrame, parseFits } from "./rts-fits.js";
import { renderFitsToCanvas, renderCompositeToCanvas, downloadFitsBuffer } from "./rts-viewer.js";
import { renderVisibilityPanelHtml } from "./rts-visibility.js";
import { fetchCutoutFits, postQueueBid } from "./rts-api.js";


function missionStepsMarkup(state, metrics) {
  const m1 = state.mission1;
  if (state.activeMission === 2) {
    const m2 = state.mission2 || { mapOpened: false, sitesVisited: [] };
    const compared = (m2.sitesVisited || []).length >= 2;
    const windowFound = !!m2.windowFound;
    const rows = [
      [!!m2.mapOpened, "Open the World Map"],
      [compared, "Compare two observatory sites"],
      [windowFound, "Jump to a night window at 30° or higher"],
    ];
    return rows.map(([done, label], i) => `<li class="${done ? "is-done" : ""}">${done ? "&#10003;" : (i + 1) + "."} ${label}</li>`).join("");
  }
  if (state.activeMission === 3) {
    const tuned = !!(state.mission3 && state.mission3.tuned);
    const snrOk = metrics && metrics.snr >= 12;
    const unclipped = metrics && !metrics.clipped;
    const rows = [
      [tuned, "Change Exposure Time or Stack Count"],
      [snrOk, "Reach SNR 12 or higher"],
      [unclipped && tuned, "Keep bright stars from clipping"],
    ];
    return rows.map(([done, label], i) => `<li class="${done ? "is-done" : ""}">${done ? "&#10003;" : (i + 1) + "."} ${label}</li>`).join("");
  }
  const rows = [
    [m1.domeOpened, "Open dome"],
    [m1.slewed, "Slew to M 42"],
    [m1.exposed, "Expose frame"],
    [m1.stretched, "Stretch image"],
  ];
  return rows.map(([done, label], i) => `<li class="${done ? "is-done" : ""}">${done ? "&#10003;" : (i + 1) + "."} ${label}</li>`).join("");
}

function statusIconSvg(status) {
  if (status === "optimal") {
    return '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.22"/><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M5.2 8.2L7.1 10.1L11 6.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  }
  if (status === "caution") {
    return '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><path d="M8 2.2L14 13H2L8 2.2Z" fill="currentColor" opacity="0.2"/><path d="M8 2.2L14 13H2L8 2.2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/><path d="M8 6.4V9.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11.3" r="0.8" fill="currentColor"/></svg>';
  }
  if (status === "blocked") {
    return '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="6.2" fill="currentColor" opacity="0.18"/><circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M4.2 11.8L11.8 4.2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';
  }
  return '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="3 2"/><circle cx="8" cy="8" r="2.2" fill="currentColor"/></svg>';
}

function renderSkyDomeSvg(geom, smState) {
  const rMax = 62;
  const cx = 80;
  const cy = 80;
  const r30 = rMax * ((90 - 30) / 90);
  const r60 = rMax * ((90 - 60) / 90);
  const alt = Math.max(0, Math.min(90, geom.altDeg ?? 0));
  const azRad = ((geom.azDeg ?? 0) * Math.PI) / 180;
  const rTarget = rMax * ((90 - alt) / 90);
  const tx = cx + Math.sin(azRad) * rTarget;
  const ty = cy - Math.cos(azRad) * rTarget;

  let moonMarkup = "";
  if (!geom.isSpace && geom.moonAltDeg !== null && geom.moonAltDeg > 0) {
    const mRad = (geom.moonAzDeg * Math.PI) / 180;
    const mr = rMax * ((90 - geom.moonAltDeg) / 90);
    const mx = cx + Math.sin(mRad) * mr;
    const my = cy - Math.cos(mRad) * mr;
    moonMarkup = `<circle cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="4.5" fill="#F5ECD8" opacity="0.28" stroke="#F5ECD8" stroke-width="0.9"/>`;
  }

  const color = geom.status === "blocked" ? "#E07A7A" : geom.status === "caution" ? "#F2B880" : "#6EC4E8";
  const targetMarker =
    geom.altDeg < 0
      ? `<circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="5" fill="none" stroke="#E07A7A" stroke-width="1.5"/><path d="M${(tx - 3.5).toFixed(1)} ${(ty + 3.5).toFixed(1)} L${(tx + 3.5).toFixed(1)} ${(ty - 3.5).toFixed(1)}" stroke="#E07A7A" stroke-width="1.5"/>`
      : `<circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="8" fill="${color}" opacity="0.22"/><circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="4.2" fill="none" stroke="${color}" stroke-width="1.6"/><circle cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="1.8" fill="#F5ECD8"/>`;

  const slewArc =
    smState === "SLEWING"
      ? `<line x1="${cx}" y1="${cy}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}" stroke="#F5ECD8" stroke-width="1.1" stroke-dasharray="3 3" opacity="0.7"/>`
      : "";

  return `
    <svg viewBox="0 0 160 160" class="rts-dome-svg" aria-hidden="true">
      <circle cx="${cx}" cy="${cy}" r="${rMax}" fill="rgba(21,17,36,0.55)" stroke="rgba(245,236,216,0.18)" stroke-width="1"/>
      <circle cx="${cx}" cy="${cy}" r="${r30.toFixed(1)}" fill="none" stroke="rgba(224,122,122,0.55)" stroke-width="1" stroke-dasharray="3 3"/>
      <circle cx="${cx}" cy="${cy}" r="${r60.toFixed(1)}" fill="none" stroke="rgba(245,236,216,0.12)" stroke-width="0.9"/>
      <line x1="${cx}" y1="${cy - rMax}" x2="${cx}" y2="${cy + rMax}" stroke="rgba(245,236,216,0.08)" stroke-width="0.8"/>
      <line x1="${cx - rMax}" y1="${cy}" x2="${cx + rMax}" y2="${cy}" stroke="rgba(245,236,216,0.08)" stroke-width="0.8"/>
      <text x="${cx}" y="11" text-anchor="middle" class="rts-svg-cardinal">N</text>
      <text x="${cx}" y="156" text-anchor="middle" class="rts-svg-cardinal">S</text>
      <text x="151" y="83" text-anchor="middle" class="rts-svg-cardinal">E</text>
      <text x="9" y="83" text-anchor="middle" class="rts-svg-cardinal">W</text>
      <text x="${cx}" y="${(cy + r30 - 3).toFixed(1)}" text-anchor="middle" class="rts-svg-limit">30° LIMIT</text>
      ${moonMarkup}
      ${slewArc}
      ${targetMarker}
    </svg>
  `;
}

function renderAirmassSvg(geom) {
  const ox = 20;
  const oy = 96;
  const r = 74;
  const alt = Math.max(0, Math.min(90, geom.altDeg ?? 0));
  const rad = (alt * Math.PI) / 180;
  const ex = ox + Math.cos(rad) * r;
  const ey = oy - Math.sin(rad) * r;
  const rad30 = (30 * Math.PI) / 180;
  const l30x = ox + Math.cos(rad30) * r;
  const l30y = oy - Math.sin(rad30) * r;
  const color = geom.status === "blocked" ? "#E07A7A" : geom.status === "caution" ? "#F2B880" : "#6EC4E8";
  const xLabel = geom.isSpace ? "SPACE · X 0.00" : geom.airmassX === null ? "BELOW HORIZON" : `X ${geom.airmassX.toFixed(2)}`;

  return `
    <svg viewBox="0 0 190 112" class="rts-airmass-svg" aria-hidden="true">
      <path d="M ${ox} ${oy - r} A ${r} ${r} 0 0 1 ${ox + r} ${oy}" fill="none" stroke="rgba(217,130,91,0.34)" stroke-width="11"/>
      <path d="M ${ox} ${oy - r} A ${r} ${r} 0 0 1 ${ox + r} ${oy}" fill="none" stroke="rgba(245,236,216,0.18)" stroke-width="1"/>
      <line x1="${ox}" y1="${oy}" x2="${ox + r + 52}" y2="${oy}" stroke="rgba(245,236,216,0.22)" stroke-width="1"/>
      <line x1="${ox}" y1="${oy}" x2="${ox}" y2="${oy - r - 8}" stroke="rgba(245,236,216,0.18)" stroke-width="1"/>
      <line x1="${ox}" y1="${oy}" x2="${l30x.toFixed(1)}" y2="${l30y.toFixed(1)}" stroke="rgba(224,122,122,0.6)" stroke-width="1" stroke-dasharray="3 3"/>
      <text x="${(l30x + 6).toFixed(1)}" y="${(l30y + 3).toFixed(1)}" class="rts-svg-limit">30° LIMIT</text>
      <text x="${ox - 6}" y="${oy - r + 4}" text-anchor="end" class="rts-svg-cardinal">90°</text>
      <text x="${ox + r + 4}" y="${oy + 11}" class="rts-svg-cardinal">0° HORIZON</text>
      ${
        geom.altDeg >= 0
          ? `<line x1="${ox}" y1="${oy}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${color}" stroke-width="2.2" stroke-linecap="round"/>
             <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="4" fill="#F5ECD8" stroke="${color}" stroke-width="1.8"/>
             <text x="${Math.min(184, ex + 8).toFixed(1)}" y="${Math.max(16, ey - 2).toFixed(1)}" fill="${color}" class="rts-svg-val">${alt.toFixed(1)}° · ${xLabel}</text>`
          : `<text x="${ox + 44}" y="${oy - 18}" fill="#E07A7A" class="rts-svg-val">${geom.altDeg.toFixed(1)}° · BELOW HORIZON</text>`
      }
    </svg>
  `;
}

function renderExposureDialSvg(metrics) {
  const cx = 64;
  const cy = 64;
  const r = 48;
  const circ = 2 * Math.PI * r;
  const fillFrac = Math.max(0.06, Math.min(1, metrics.wellPct / 100));
  const dash = (fillFrac * circ).toFixed(1);
  const arcColor = metrics.status === "blocked" ? "#E07A7A" : metrics.status === "caution" ? "#F2B880" : "#6EC4E8";
  const clipRing = metrics.clipped
    ? `<circle cx="${cx}" cy="${cy}" r="55" fill="none" stroke="#E07A7A" stroke-width="3" stroke-dasharray="4 3"/>`
    : "";

  return `
    <svg viewBox="0 0 128 128" class="rts-dial-svg" aria-hidden="true">
      <defs>
        <radialGradient id="rtsCorePreview" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#F5ECD8" stop-opacity="${Math.min(0.95, 0.25 + fillFrac * 0.7).toFixed(2)}"/>
          <stop offset="38%" stop-color="#E89D72" stop-opacity="${Math.min(0.65, 0.12 + fillFrac * 0.45).toFixed(2)}"/>
          <stop offset="72%" stop-color="#6EC4E8" stop-opacity="0.18"/>
          <stop offset="100%" stop-color="#0D0F17" stop-opacity="0.9"/>
        </radialGradient>
      </defs>
      ${clipRing}
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="rgba(245,236,216,0.12)" stroke-width="6"/>
      <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${arcColor}" stroke-width="6"
        stroke-dasharray="${dash} ${circ.toFixed(1)}" stroke-linecap="round" transform="rotate(-90 ${cx} ${cy})"/>
      <circle cx="${cx}" cy="${cy}" r="36" fill="url(#rtsCorePreview)" stroke="rgba(245,236,216,0.16)" stroke-width="1"/>
      <text x="${cx}" y="${cy + 22}" text-anchor="middle" class="rts-svg-limit">${metrics.clipped ? "SATURATED" : `WELL ${metrics.wellPct}%`}</text>
    </svg>
  `;
}

function renderThemeToggle(visualTheme) {
  const isHyper = visualTheme === "hyperreal";
  return `
    <div class="rts-theme-toggle" role="radiogroup" aria-label="Visual Style" data-testid="theme-toggle">
      <button type="button" role="radio" aria-checked="${!isHyper}" class="rts-theme-btn ${!isHyper ? "is-active" : ""}" data-action="set-theme" data-theme-value="stylized" data-testid="theme-btn-stylized" title="Stylized twilight diorama">Stylized</button>
      <button type="button" role="radio" aria-checked="${isHyper}" class="rts-theme-btn ${isHyper ? "is-active" : ""}" data-action="set-theme" data-theme-value="hyperreal" data-testid="theme-btn-hyperreal" title="Photoreal PBR observatory &amp; gunmetal HUD"><span class="rts-theme-led" aria-hidden="true"></span>HyperReal</button>
    </div>
  `;
}

export function mountHud({ root, store, viewport, onThemeChange = () => {} }) {
  const fitsCache = new Map();

  function getOrBuildFits(item) {
    if (!fitsCache.has(item.id)) {
      const site = SITE_BY_ID[item.siteId] || SITES[0];
      const target = TARGET_BY_ID[item.targetId] || CATALOG[0];
      fitsCache.set(
        item.id,
        synthesizeFitsFrame({
          site,
          target,
          filterId: item.filterId,
          exptimeSec: item.exptimeSec,
          stackCount: item.stackCount,
          binning: item.binning,
          airmassX: item.airmassX,
          obsDateIso: new Date(item.submittedMs).toISOString(),
        })
      );
    }
    return fitsCache.get(item.id);
  }

  function render() {
    const state = store.getState();
    const site = SITE_BY_ID[state.siteId];
    const target = TARGET_BY_ID[state.targetId];
    const geom = computeTargetGeometry(site, target, state.simMs);
    const wx = evaluateWeather(getActiveWeather(state));
    const sm = viewport.getSM();
    const metrics = estimateExposureMetrics({
      site,
      target,
      filterId: state.filterId,
      exptimeSec: state.exptimeSec,
      stackCount: state.stackCount,
      binning: state.binning,
      airmassX: geom.airmassX,
    });

    if (state.xrSimMode) {
      root.innerHTML = `
        <div class="rts-xrsim-bar" data-testid="xrsim-hud">
          <button type="button" class="rts-chip-btn" data-action="vr-turn-left" title="Snap turn 30 degrees left">Turn -30&deg;</button>
          <button type="button" class="rts-chip-btn" data-action="vr-turn-right" title="Snap turn 30 degrees right">Turn +30&deg;</button>
          <button type="button" class="rts-chip-btn" data-action="vr-recenter" title="Recenter VR cockpit">Recenter</button>
          <button type="button" class="rts-chip-btn rts-exit-preview" data-action="exit-xrsim" data-testid="exit-xrsim-btn">Exit VR Preview</button>
        </div>
      `;
      return;
    }

    if (state.mode === "preview") {
      root.innerHTML = `
        <div class="rts-launch-overlay" data-testid="launch-screen">
          <div class="rts-launch-top">
            <a class="rts-back-chip" href="study.html" aria-label="Back to PopBoard Study">&larr; Study</a>
            <div class="rts-launch-top-right">
              <span class="rts-badge rts-badge--optimal">${statusIconSvg("optimal")} 5 OBSERVATORIES ONLINE</span>
              ${renderThemeToggle(state.visualTheme)}
            </div>
          </div>
          <div class="rts-launch-hero">
            <p class="rts-kicker">POPBOARD OBSERVATORY NETWORK</p>
            <h1 class="rts-hero-title">REMOTE TELESCOPE</h1>
            <p class="rts-hero-sub">Mission 1: First Light. Open the dome, slew to M 42, expose, and stretch 16-bit FITS frames.</p>
            <div class="rts-launch-actions">
              <button type="button" class="rts-cta-btn" data-action="enter-sandbox" data-testid="enter-observatory-btn">
                Enter Observatory
              </button>
              <button type="button" class="rts-vr-cta-btn" data-action="enter-vr" data-testid="enter-vr-launch-btn">
                Enter VR
              </button>
            </div>
          </div>
        </div>
      `;
      return;
    }

    const domeStatus = wx.domeClosed
      ? "blocked"
      : sm.state === "SLEWING" || sm.state === "OPENING" || sm.state === "EXPOSING"
        ? "active"
        : state.domeOpen
          ? "optimal"
          : "caution";
    const domeLabel = wx.domeClosed
      ? "WEATHER LOCK"
      : sm.state === "SLEWING"
        ? "SLEWING"
        : sm.state === "EXPOSING"
          ? "EXPOSING"
          : state.domeOpen
            ? "DOME OPEN"
            : "DOME CLOSED";

    const activeWx = getActiveWeather(state);
    const weatherLine = wx.domeClosed
      ? wx.reason
      : site.isSpace
        ? "LEO Orbit"
        : `${activeWx.cloudPct}% · ${activeWx.windMs}m/s`;

    const siteButtons = SITES.map(
      (s) => `<button type="button" class="rts-site-pill ${s.id === site.id ? "is-active" : ""}" data-action="select-site" data-site="${s.id}" title="${s.fullName}">${s.id}</button>`
    ).join("");

    const filterButtons = site.filters
      .map((fid) => {
        const f = FILTERS[fid];
        if (!f) return "";
        return `
          <button type="button" class="rts-filter-slot ${fid === state.filterId ? "is-active" : ""}"
            data-action="select-filter" data-filter="${fid}" title="${f.tip}">
            <span class="rts-filter-dot" style="--filter-tint:${f.tint};background:${f.tint}"></span>
            <span class="rts-filter-label">${f.label}</span>
            <span class="rts-filter-nm">${f.wavelengthNm} nm</span>
          </button>
        `;
      })
      .join("");

    const queueMarkup =
      state.queue.length === 0
        ? '<p class="rts-queue-empty">No exposures yet. Slew and capture a FITS frame.</p>'
        : state.queue
            .slice(0, 3)
            .map((q) => {
              const badgeClass =
                q.state === REQUEST_STATES.COMPLETED
                  ? "optimal"
                  : q.state === REQUEST_STATES.EXPOSING
                    ? "active"
                    : "blocked";
              const actionAttr = q.state === REQUEST_STATES.COMPLETED ? `data-action="open-viewer" data-frame="${q.id}"` : "";
              return `
                <button type="button" class="rts-queue-item" ${actionAttr} ${q.state !== REQUEST_STATES.COMPLETED ? "disabled" : ""}>
                  <span class="rts-queue-main">${q.targetCode} · ${FILTERS[q.filterId]?.label || q.filterId}</span>
                  <span class="rts-badge rts-badge--${badgeClass}">${q.state === REQUEST_STATES.COMPLETED ? "FITS" : q.state}</span>
                </button>
              `;
            })
            .join("");

    const targetPickerMarkup = state.targetPickerOpen
      ? `
        <div class="rts-popover" role="dialog" aria-label="Choose Celestial Target" data-testid="target-picker">
          <div class="rts-popover-head">
            <span>CATALOG (12 OBJECTS)</span>
            <button type="button" class="rts-icon-btn" data-action="close-picker" aria-label="Close catalog">&times;</button>
          </div>
          <div class="rts-target-list">
            ${CATALOG.map((t) => {
              const g = computeTargetGeometry(site, t, state.simMs);
              return `
                <button type="button" class="rts-target-row ${t.id === target.id ? "is-active" : ""}" data-action="select-target" data-target="${t.id}">
                  <span class="rts-target-row-title">${t.code} · ${t.name}</span>
                  <span class="rts-target-row-meta">${t.type} · V ${t.magV.toFixed(1)} · Alt ${g.altDeg.toFixed(0)}°</span>
                </button>
              `;
            }).join("")}
          </div>
        </div>
      `
      : "";

    const visibilityModalMarkup = state.visibilityOpen
      ? renderVisibilityPanelHtml({
          target,
          activeSiteId: site.id,
          simMs: state.simMs,
          weatherBySite: Object.fromEntries(
            SITES.map((s) => [s.id, state.liveWeatherBySite[s.id]?.weather || s.defaultWeather])
          ),
          hours: state.visibilityHours,
        })
      : "";

    const activeViewerItem = state.viewerFrameId ? state.queue.find((q) => q.id === state.viewerFrameId) : null;
    const sameTargetCompleted = activeViewerItem
      ? state.queue.filter((q) => q.state === REQUEST_STATES.COMPLETED && q.targetId === activeViewerItem.targetId)
      : [];
    const canComposite = sameTargetCompleted.length >= 2;

    let viewerModalMarkup = "";
    if (activeViewerItem) {
      const fitsObj = getOrBuildFits(activeViewerItem);
      const headerRows = Object.entries(fitsObj.parsed.header)
        .slice(0, 14)
        .map(([k, v]) => `<div><span class="rts-mono">${k}</span><span>${v}</span></div>`)
        .join("");

      viewerModalMarkup = `
        <div class="rts-modal-backdrop" role="dialog" aria-label="16-bit FITS Stretch Viewer" data-testid="stretch-viewer">
          <div class="rts-modal-card">
            <div class="rts-modal-head">
              <div>
                <p class="rts-panel-title">16-BIT FITS VIEWER · ${activeViewerItem.id}</p>
                <h2 class="rts-modal-title">${activeViewerItem.targetCode} ${activeViewerItem.targetName} (${FILTERS[activeViewerItem.filterId]?.label || activeViewerItem.filterId})</h2>
              </div>
              <button type="button" class="rts-icon-btn" data-action="close-viewer" aria-label="Close viewer">&times;</button>
            </div>
            <div class="rts-modal-body">
              <div class="rts-canvas-col">
                <canvas id="rtsStretchCanvas" class="rts-stretch-canvas" width="256" height="256"></canvas>
                <div class="rts-pixel-readout" id="rtsPixelReadout">Hover image for pixel (x, y) ADU</div>
              </div>
              <div class="rts-viewer-controls">
                <div class="rts-seg-group" role="group" aria-label="Stretch function">
                  ${["linear", "log", "asinh"]
                    .map(
                      (m) =>
                        `<button type="button" class="rts-seg-btn ${state.viewer.stretch === m ? "is-active" : ""}" data-action="set-stretch" data-stretch="${m}">${m.toUpperCase()}</button>`
                    )
                    .join("")}
                </div>
                <div class="rts-seg-group" role="group" aria-label="Colormap">
                  ${["gray", "heat", "dusk"]
                    .map(
                      (c) =>
                        `<button type="button" class="rts-seg-btn ${state.viewer.colormap === c ? "is-active" : ""}" data-action="set-colormap" data-colormap="${c}">${c.toUpperCase()}</button>`
                    )
                    .join("")}
                </div>
                <label class="rts-slider-label">
                  <span>Black Clip</span><span class="rts-mono">${Math.round(state.viewer.blackPct * 100)}%</span>
                  <input type="range" min="0" max="0.45" step="0.01" value="${state.viewer.blackPct}" data-input="viewer-black"/>
                </label>
                <label class="rts-slider-label">
                  <span>White Clip</span><span class="rts-mono">${(state.viewer.whitePct * 100).toFixed(1)}%</span>
                  <input type="range" min="0.55" max="1.0" step="0.005" value="${state.viewer.whitePct}" data-input="viewer-white"/>
                </label>
                <div class="rts-viewer-toggles">
                  <button type="button" class="rts-chip-btn ${state.viewer.invert ? "is-active" : ""}" data-action="toggle-invert">Invert</button>
                  <button type="button" class="rts-chip-btn ${state.viewer.showHeader ? "is-active" : ""}" data-action="toggle-header" data-testid="fits-header-btn">FITS Header</button>
                  ${
                    canComposite
                      ? `<button type="button" class="rts-chip-btn ${state.viewer.compositeMode === "composite" ? "is-active" : ""}" data-action="toggle-composite" data-testid="composite-btn">RGB/SHO (${sameTargetCompleted.length})</button>`
                      : ""
                  }
                </div>
                ${state.viewer.showHeader ? `<div class="rts-fits-header" data-testid="fits-header-panel">${headerRows}</div>` : ""}
                <div class="rts-viewer-actions">
                  <button type="button" class="rts-secondary-btn" data-action="auto-stretch" data-testid="auto-stretch-btn">Auto-Stretch</button>
                  <button type="button" class="rts-secondary-btn" data-action="download-fits" data-testid="download-fits-btn">.FITS</button>
                  <button type="button" class="rts-cta-btn rts-cta-btn--sm" data-action="save-png">PNG</button>
                </div>
              </div>
            </div>
          </div>
        </div>
      `;
    }

    const slewCard = `
      <section class="rts-panel" aria-label="Slewing Sky Dome">
        <div class="rts-panel-head">
          <span class="rts-panel-title">SLEWING · SKY DOME</span>
          <span class="rts-badge rts-badge--${geom.status}">${statusIconSvg(geom.status)} ${sm.state === "SLEWING" ? "SLEWING" : geom.observable ? "LOCKED" : "BLOCKED"}</span>
        </div>
        ${renderSkyDomeSvg(geom, sm.state)}
        <div class="rts-telemetry-row">
          <div><span class="rts-micro-label">ALTITUDE</span><span class="rts-val-md">${geom.altDeg.toFixed(1)}°</span></div>
          <div><span class="rts-micro-label">AZIMUTH</span><span class="rts-val-md">${geom.azDeg.toFixed(1)}°</span></div>
          <div><span class="rts-micro-label">MOON SEP</span><span class="rts-val-md">${geom.moonSepDeg.toFixed(0)}°</span></div>
        </div>
        <div class="rts-btn-row">
          <button type="button" class="rts-secondary-btn" data-action="toggle-dome" data-testid="toggle-dome-btn" title="Open or close observatory shutter.">
            ${state.domeOpen ? "Close Dome" : "Open Dome"}
          </button>
          <button type="button" class="rts-primary-btn" data-action="slew-target" data-testid="slew-btn" title="Point dome and telescope at target.">
            Slew
          </button>
        </div>
      </section>
    `;

    const airmassCard = `
      <section class="rts-panel" aria-label="Horizon and Airmass">
        <div class="rts-panel-head">
          <span class="rts-panel-title">HORIZON &amp; AIRMASS</span>
          <span class="rts-badge rts-badge--${geom.status}">${statusIconSvg(geom.status)} ${
            geom.isSpace ? "X 0.00" : geom.airmassX === null ? "SET" : `X ${geom.airmassX.toFixed(2)}`
          }</span>
        </div>
        ${renderAirmassSvg(geom)}
        <div class="rts-panel-foot">
          <span class="rts-micro-note">${geom.blockReason || (geom.isSpace ? "No atmosphere in low Earth orbit." : "Above 30° sweet spot: thinner air.")}</span>
          <button type="button" class="rts-chip-btn" data-action="best-window" title="Jump simulation clock to highest night window.">Best Window</button>
        </div>
      </section>
    `;

    const exposeCard = `
      <section class="rts-panel" aria-label="Exposure and SNR">
        <div class="rts-panel-head">
          <span class="rts-panel-title">EXPOSURE &amp; SNR</span>
          <span class="rts-badge rts-badge--${metrics.status}">${statusIconSvg(metrics.status)} SNR ${metrics.snr} · ${metrics.label}</span>
        </div>
        <div class="rts-dial-wrap">${renderExposureDialSvg(metrics)}</div>
        <div class="rts-control-grid">
          <label class="rts-slider-label" title="Longer exposure collects more photons but risks saturation.">
            <span>EXP</span><span class="rts-mono">${state.exptimeSec}s</span>
            <input type="range" min="5" max="600" step="5" value="${state.exptimeSec}" data-input="exptime" data-testid="exptime-slider"/>
          </label>
          <label class="rts-slider-label" title="Stacking N frames cuts random noise by sqrt(N).">
            <span>STACK</span><span class="rts-mono">x${state.stackCount}</span>
            <input type="range" min="1" max="8" step="1" value="${state.stackCount}" data-input="stack" data-testid="stack-slider"/>
          </label>
        </div>
        <div class="rts-telemetry-row">
          <div><span class="rts-micro-label">TOTAL INT</span><span class="rts-val-md">${metrics.totalIntSec}s</span></div>
          <div><span class="rts-micro-label">FILTER</span><span class="rts-val-md">${FILTERS[state.filterId]?.label || state.filterId}</span></div>
          <div>
            <span class="rts-micro-label">BINNING</span>
            <button type="button" class="rts-chip-btn" data-action="toggle-binning">${state.binning}</button>
          </div>
        </div>
        <button type="button" class="rts-cta-btn" data-action="submit-obs" data-testid="expose-btn" title="Capture 16-bit FITS frame and add to queue.">
          Expose &amp; Queue
        </button>
        <div class="rts-queue-list" data-testid="queue-list">${queueMarkup}</div>
      </section>
    `;

    const filterDock = `
      <section class="rts-panel rts-filter-dock" aria-label="Filter Wheel">
        <div class="rts-filter-meta">
          <span class="rts-panel-title">FILTER WHEEL</span>
          <span class="rts-micro-note">${site.instrument} · ${site.filters.length} SLOTS</span>
        </div>
        <div class="rts-filter-slots" role="group" aria-label="Optical Filters">${filterButtons}</div>
      </section>
    `;

    const activeMobilePanel =
      state.mobileTab === "slew"
        ? slewCard
        : state.mobileTab === "airmass"
          ? airmassCard
          : state.mobileTab === "filter"
            ? filterDock
            : exposeCard;

    const vrButtonMarkup = `<button type="button" class="rts-vr-entry-btn" data-action="enter-vr" data-testid="enter-vr-btn" title="${state.vrSupported ? "Launch Quest 3S immersive VR session" : "Open interactive VR cockpit preview"}">Enter VR</button>`;

    const activeMissionObj = MISSIONS.find((m) => m.id === state.activeMission) || MISSIONS[0];
    const m1 = state.mission1;
    const m1DoneCount = [m1.domeOpened, m1.slewed, m1.exposed, m1.stretched].filter(Boolean).length;

    const missionCard = `
      <section class="rts-panel rts-mission-card" aria-label="Mission Guide" data-testid="mission-guide">
        <div class="rts-panel-head">
          <span class="rts-panel-title">MISSIONS 1-3</span>
          <div class="rts-mission-tabs" role="tablist">
            ${MISSIONS.map(
              (m) => `<button type="button" role="tab" aria-selected="${m.id === state.activeMission}" class="rts-chip-btn ${m.id === state.activeMission ? "is-active" : ""}" data-action="select-mission" data-mission="${m.id}">M${m.id}</button>`
            ).join("")}
          </div>
        </div>
        <p class="rts-mission-title">${activeMissionObj.title}</p>
        <p class="rts-mission-goal">${activeMissionObj.goal}</p>
        ${state.actionNotice ? `<p class="rts-action-notice" role="status" data-testid="action-notice">${state.actionNotice}</p>` : ""}
        <ul class="rts-mission-steps">${missionStepsMarkup(state, metrics)}</ul>
      </section>
    `;

    const completionCardMarkup =
      m1.complete && !m1.dismissed
        ? `<div class="rts-completion-card" role="status" data-testid="mission-complete-card">
            <div class="rts-completion-head">
              <span class="rts-badge rts-badge--optimal">${statusIconSvg("optimal")} MISSION 1 COMPLETE (${m1DoneCount}/4)</span>
              <button type="button" class="rts-chip-btn" data-action="dismiss-completion">Hide</button>
            </div>
            <p class="rts-completion-text">${(() => { const rec = mission1CompletionLines(m1); return rec.timeLabel + ". " + rec.steps.join(", ") + ": all checked. Show teacher, then try Mission 2!"; })()}</p>
            <div class="rts-completion-actions">
              <button type="button" class="rts-chip-btn is-active" data-action="select-mission" data-mission="2">Next: Mission 2</button>
              <button type="button" class="rts-chip-btn" data-action="reset-sandbox">Reset</button>
            </div>
          </div>`
        : "";

    root.innerHTML = `
      <div class="rts-hud-shell" data-testid="sandbox-hud">
        <header class="rts-topbar">
          <div class="rts-topbar-left">
            <button type="button" class="rts-back-chip" data-action="toggle-visibility" data-testid="world-map-btn" title="World observatory map and 24h visibility timeline.">World Map</button>
            <button type="button" class="rts-back-chip ${state.viewMode === "interior" ? "is-active" : ""}" data-action="toggle-view" data-testid="view-toggle-btn" title="Switch between Exterior island and Interior Dome Bay.">
              ${state.viewMode === "interior" ? "Exterior" : "Interior"}
            </button>
            ${vrButtonMarkup}
            <button type="button" class="rts-back-chip" data-action="reset-sandbox" data-testid="reset-btn" title="Reset dome, target, and mission progress">Reset</button>
            <div class="rts-site-group" role="group" aria-label="Observatory Sites">${siteButtons}</div>
          </div>
          <button type="button" class="rts-target-pill" data-action="toggle-picker" data-testid="target-pill" title="Choose from all 12 catalog objects.">
            <span class="rts-target-name">${target.code} · ${target.name.toUpperCase()}</span>
            <span class="rts-target-coords">${target.raHms} · ${target.decDms}</span>
          </button>
          <div class="rts-topbar-right">
            <button type="button" class="rts-badge rts-badge--${domeStatus}" data-action="cycle-weather" title="Click to test Clear vs Storm dome lock.">
              ${statusIconSvg(domeStatus)} ${domeLabel} · ${weatherLine}
            </button>
            <span class="rts-clock">LST ${geom.lstLabel} · UTC ${formatUtcHm(state.simMs)}</span>
            ${renderThemeToggle(state.visualTheme)}
          </div>
        </header>

        ${targetPickerMarkup}
        ${visibilityModalMarkup}

        <aside class="rts-rail rts-rail--left">
          ${missionCard}
          ${slewCard}
          ${airmassCard}
        </aside>

        <aside class="rts-rail rts-rail--right">
          ${exposeCard}
        </aside>

        <footer class="rts-bottom-dock">
          ${filterDock}
        </footer>

        <section class="rts-mobile-sheet" aria-label="Mobile Observatory Controls">
          <div class="rts-mobile-tabs" role="tablist">
            ${[
              ["slew", "Slew"],
              ["airmass", "Airmass"],
              ["filter", "Filter"],
              ["expose", "Expose"],
            ]
              .map(
                ([id, label]) =>
                  `<button type="button" role="tab" aria-selected="${state.mobileTab === id}" class="rts-mobile-tab ${state.mobileTab === id ? "is-active" : ""}" data-action="mobile-tab" data-tab="${id}">${label}</button>`
              )
              .join("")}
          </div>
          <div class="rts-mobile-body">${missionCard}${activeMobilePanel}</div>
        </section>

        ${completionCardMarkup}
        ${viewerModalMarkup}
      </div>
    `;

    if (activeViewerItem) {
      const canvas = root.querySelector("#rtsStretchCanvas");
      if (canvas) {
        if (state.viewer.compositeMode === "composite" && canComposite) {
          const rObj = getOrBuildFits(sameTargetCompleted[0]).parsed;
          const gObj = getOrBuildFits(sameTargetCompleted[1]).parsed;
          const bObj = getOrBuildFits(sameTargetCompleted[2] || sameTargetCompleted[1]).parsed;
          renderCompositeToCanvas(canvas, { rFrame: rObj, gFrame: gObj, bFrame: bObj }, state.viewer);
        } else {
          const fitsObj = getOrBuildFits(activeViewerItem);
          renderFitsToCanvas(canvas, fitsObj.parsed, state.viewer);
        }
      }
    }
  }

  root.addEventListener("mousemove", (e) => {
    const canvas = e.target.closest("#rtsStretchCanvas");
    if (!canvas) return;
    const state = store.getState();
    const item = state.queue.find((q) => q.id === state.viewerFrameId);
    if (!item) return;
    const fitsObj = getOrBuildFits(item).parsed;
    const rect = canvas.getBoundingClientRect();
    const px = Math.max(0, Math.min(fitsObj.width - 1, Math.floor(((e.clientX - rect.left) / rect.width) * fitsObj.width)));
    const py = Math.max(0, Math.min(fitsObj.height - 1, Math.floor(((e.clientY - rect.top) / rect.height) * fitsObj.height)));
    const val = Math.round(fitsObj.pixels[py * fitsObj.width + px]);
    const el = root.querySelector("#rtsPixelReadout");
    if (el) el.textContent = `Pixel (${px}, ${py}) · ${val} ADU`;
  });

  root.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const state = store.getState();

    if (action === "set-theme") {
      onThemeChange(btn.dataset.themeValue);
      return;
    }
    if (action === "enter-sandbox") {
      store.dispatch({ type: "ENTER_SANDBOX" });
      viewport.setMode("sim");
      return;
    }
    if (action === "toggle-view") {
      const nextView = state.viewMode === "interior" ? "exterior" : "interior";
      store.dispatch({ type: "SET_VIEW_MODE", viewMode: nextView });
      viewport.setViewMode(nextView);
      return;
    }
    if (action === "enter-vr") {
      store.dispatch({ type: "ENTER_SANDBOX" });
      store.dispatch({ type: "SET_VIEW_MODE", viewMode: "interior" });
      viewport.setMode("sim");
      await viewport.enterVR();
      return;
    }
    if (action === "exit-xrsim") {
      await viewport.exitVR();
      store.dispatch({ type: "SET_XRSIM_MODE", enabled: false });
      return;
    }
    if (action === "vr-recenter") {
      viewport.recenterVR();
      return;
    }
    if (action === "vr-turn-left") {
      viewport.snapTurnVR(1);
      return;
    }
    if (action === "vr-turn-right") {
      viewport.snapTurnVR(-1);
      return;
    }
    if (action === "select-mission") {
      store.dispatch({ type: "SET_ACTIVE_MISSION", mission: Number(btn.dataset.mission) });
      return;
    }
    if (action === "dismiss-completion") {
      store.dispatch({ type: "DISMISS_COMPLETION" });
      return;
    }
    if (action === "reset-sandbox") {
      store.dispatch({ type: "RESET_SANDBOX" });
      viewport.send({ type: "CLOSE_DOME" });
      return;
    }
    if (action === "toggle-visibility") {
      store.dispatch({ type: "TOGGLE_VISIBILITY" });
      return;
    }
    if (action === "close-visibility") {
      store.dispatch({ type: "TOGGLE_VISIBILITY", open: false });
      return;
    }
    if (action === "vis-hours") {
      store.dispatch({ type: "SET_VISIBILITY_HOURS", hours: Number(btn.dataset.hours) });
      return;
    }
    if (action === "scrub-window") {
      store.dispatch({ type: "SCRUB_TIME", siteId: btn.dataset.site, simMs: Number(btn.dataset.ms) });
      return;
    }
    if (action === "select-site") {
      store.dispatch({ type: "SELECT_SITE", siteId: btn.dataset.site });
      return;
    }
    if (action === "toggle-picker") {
      store.dispatch({ type: "TOGGLE_TARGET_PICKER" });
      return;
    }
    if (action === "close-picker") {
      store.dispatch({ type: "TOGGLE_TARGET_PICKER", open: false });
      return;
    }
    if (action === "select-target") {
      store.dispatch({ type: "SELECT_TARGET", targetId: btn.dataset.target });
      return;
    }
    if (action === "toggle-dome") {
      const nextOpen = !state.domeOpen;
      store.dispatch({ type: "SET_DOME_OPEN", open: nextOpen });
      viewport.send({ type: nextOpen ? "OPEN_DOME" : "CLOSE_DOME" });
      return;
    }
    if (action === "slew-target") {
      const site = SITE_BY_ID[state.siteId];
      const target = TARGET_BY_ID[state.targetId];
      const geom = computeTargetGeometry(site, target, state.simMs);
      store.dispatch({ type: "TRIGGER_SLEW" });
      if (store.getState().actionNotice) return;
      viewport.send({ type: "SLEW_TO", azDeg: geom.azDeg, altDeg: geom.altDeg });
      return;
    }
    if (action === "best-window") {
      store.dispatch({ type: "JUMP_BEST_WINDOW" });
      return;
    }
    if (action === "select-filter") {
      store.dispatch({ type: "SET_FILTER", filterId: btn.dataset.filter });
      return;
    }
    if (action === "toggle-binning") {
      store.dispatch({ type: "SET_BINNING", binning: state.binning === "2x2" ? "1x1" : "2x2" });
      return;
    }
    if (action === "cycle-weather") {
      const next = state.weatherOverride === "storm" ? "clear" : "storm";
      store.dispatch({ type: "SET_WEATHER_OVERRIDE", mode: next });
      viewport.send(next === "storm" ? { type: "WEATHER_LOCK", reason: "High wind / cloud cover" } : { type: "WEATHER_CLEAR" });
      return;
    }
    if (action === "submit-obs") {
      const site = SITE_BY_ID[state.siteId];
      const target = TARGET_BY_ID[state.targetId];
      const geom = computeTargetGeometry(site, target, state.simMs);
      store.dispatch({ type: "SUBMIT_OBSERVATION" });
      const latest = store.getState().queue[0];
      if (latest && latest.state === REQUEST_STATES.EXPOSING) {
        viewport.send({ type: "SLEW_TO", azDeg: geom.azDeg, altDeg: geom.altDeg });
        viewport.send({ type: "START_EXPOSE", durationSec: 1.0 });
        // Optional live worker bid + real cutout fetch (falls back cleanly when running statically)
        postQueueBid({
          siteId: site.id,
          object: target.name,
          raDeg: target.raDeg,
          decDeg: target.decDeg,
          filterId: state.filterId,
          exptimeSec: state.exptimeSec,
          stackCount: state.stackCount,
          binning: state.binning,
        });
        const cutoutBuf = await fetchCutoutFits({ ra: target.raDeg, dec: target.decDeg, width: 256, height: 256 });
        if (cutoutBuf) {
          try {
            fitsCache.set(latest.id, { buffer: cutoutBuf, parsed: parseFits(cutoutBuf) });
          } catch {
            // fall back to physics-simulated 16-bit FITS
          }
        }
        setTimeout(() => {
          store.dispatch({ type: "COMPLETE_OBSERVATION", id: latest.id, openViewer: true });
        }, 500);
      }
      return;
    }
    if (action === "open-viewer") {
      store.dispatch({ type: "OPEN_VIEWER", id: btn.dataset.frame });
      return;
    }
    if (action === "close-viewer") {
      store.dispatch({ type: "CLOSE_VIEWER" });
      return;
    }
    if (action === "set-stretch") {
      store.dispatch({ type: "SET_VIEWER", patch: { stretch: btn.dataset.stretch } });
      return;
    }
    if (action === "set-colormap") {
      store.dispatch({ type: "SET_VIEWER", patch: { colormap: btn.dataset.colormap } });
      return;
    }
    if (action === "toggle-invert") {
      store.dispatch({ type: "SET_VIEWER", patch: { invert: !state.viewer.invert } });
      return;
    }
    if (action === "toggle-header") {
      store.dispatch({ type: "SET_VIEWER", patch: { showHeader: !state.viewer.showHeader } });
      return;
    }
    if (action === "toggle-composite") {
      const next = state.viewer.compositeMode === "composite" ? "single" : "composite";
      store.dispatch({ type: "SET_VIEWER", patch: { compositeMode: next } });
      return;
    }
    if (action === "auto-stretch") {
      store.dispatch({ type: "AUTO_STRETCH" });
      return;
    }
    if (action === "download-fits") {
      const item = state.queue.find((q) => q.id === state.viewerFrameId);
      if (item) {
        const fitsObj = getOrBuildFits(item);
        downloadFitsBuffer(fitsObj.buffer, `${item.id}-${item.targetId}-${item.filterId}.fits`);
      }
      return;
    }
    if (action === "save-png") {
      const canvas = root.querySelector("#rtsStretchCanvas");
      if (canvas) {
        const a = document.createElement("a");
        a.href = canvas.toDataURL("image/png");
        a.download = `popboard-rts-${state.viewerFrameId || "frame"}.png`;
        a.click();
      }
      return;
    }
    if (action === "mobile-tab") {
      store.dispatch({ type: "SET_MOBILE_TAB", tab: btn.dataset.tab });
    }
  });

  root.addEventListener("input", (e) => {
    const inp = e.target.closest("[data-input]");
    if (!inp) return;
    const key = inp.dataset.input;
    if (key === "exptime") store.dispatch({ type: "SET_EXPTIME", exptimeSec: Number(inp.value) });
    else if (key === "stack") store.dispatch({ type: "SET_STACK", stackCount: Number(inp.value) });
    else if (key === "viewer-black") store.dispatch({ type: "SET_VIEWER", patch: { blackPct: Number(inp.value) } });
    else if (key === "viewer-white") store.dispatch({ type: "SET_VIEWER", patch: { whitePct: Number(inp.value) } });
  });

  store.subscribe(render);
  render();
  return { render };
}
