// Desktop controller for PopBoard Phase 3 Sim 4: Coriolis Effect & Global Winds.
// Mode 1 split-screen Inertial vs Rotating (A1 flat turntable, A2 3D oblate-geoid globe),
// Mode 2 planetary winds globe (Three.js r170), Mode 3 Rossby scale lab, and ?xrsim=1 VR preview.

import * as THREE from "../vendor/three/three.module.min.js";
import { OrbitControls } from "../vendor/three/OrbitControls.js";
import {
  DEG_TO_RAD,
  OMEGA_EARTH,
  JASPER_LAT_DEG,
  JASPER_LON_DEG,
  TURNTABLE_M1_NOTE,
  MODE_B_MODEL_BADGE,
  LAUNCH_PRESETS,
  PLANET_PRESETS,
  ROSSBY_PRESETS,
  simulateFlatTurntable,
  simulateSphereParcel,
  geodesicPlaneError,
  computeCirculationRegime,
  analyzeRossbyScale,
  formatLengthSI,
} from "./cw-physics.js";
import { initCoriolisVR } from "./vr/cw-vr.js";
import { createCoriolisVRScene } from "./vr/cw-vr-scene.js";

const $ = (id) => document.getElementById(id);

const PAL = {
  bg: "#060A14",
  panel: "#0F182D",
  ivory: "#F3EAD6",
  muted: "#94A3B8",
  cyan: "#56B4E9",
  deepBlue: "#2B6CB0",
  amber: "#E69F00",
  brass: "#E6B84C",
  violet: "#CC79A7",
  ice: "#7CE8E0",
  grid: "rgba(148, 163, 184, 0.26)",
};

const S = {
  mode: "launcher",
  subMode: "a1",
  playing: !(new URLSearchParams(window.location.search).get("calm") === "1" || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)),
  frac: 0.0,
  launchPresetId: "north_pole_jasper",
  latDeg: 89.5,
  lonDeg: JASPER_LON_DEG,
  headingDeg: 180,
  v0: 100,
  omegaRatioA: 1.0,
  pgf: false,
  friction: false,
  tt: [],
  sphere: [],
  planetPresetId: "earth",
  omegaMagB: 1.0,
  retroB: false,
  showWinds: true,
  showCells: true,
  showJets: true, showPressureBelts: true, calm: new URLSearchParams(window.location.search).get("calm") === "1" || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches),
  rossbyPresetId: "sink",
  L: 0.3,
  U: 0.5,
  latC: JASPER_LAT_DEG,
};

const params = new URLSearchParams(window.location.search);
const isXrSim = params.get("xrsim") === "1";

initCoriolisVR({ containerEl: $("xrsimCanvasHost"), enterBtnEl: $("vrEnterBtn") });

if (isXrSim) {
  $("desktopMain").hidden = true;
  $("xrsimStage").hidden = false;
  document.querySelectorAll("[data-xr-vp]").forEach((btn) =>
    btn.addEventListener("click", () => window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.setViewpoint(Number(btn.dataset.xrVp)))
  );
  document.querySelectorAll("[data-xr-planet]").forEach((btn) =>
    btn.addEventListener("click", () => window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.setPlanetPreset(btn.dataset.xrPlanet))
  );
}

$("themeToggleBtn").addEventListener("click", () => {
  const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", next);
  try { localStorage.setItem("popboard.coriolis.theme", next); } catch (e) {}
});

// ---------------------------------------------------------------------------
// Canvas sizing (crisp on HiDPI, responsive)
// ---------------------------------------------------------------------------
function fitCanvas(canvas) {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(200, Math.round(rect.width * dpr));
  const h = Math.max(160, Math.round(rect.height * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return dpr;
}

function compass(deg) {
  const names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return names[Math.round((((deg % 360) + 360) % 360) / 45) % 8];
}

function latLabel(lat) {
  if (Math.abs(lat) < 0.05) return "0.0 deg (Equator)";
  return Math.abs(lat).toFixed(1) + (lat > 0 ? " deg N" : " deg S");
}

function fmtF(f) {
  if (Math.abs(f) < 1e-12) return "0.00e-5 s^-1";
  return (f >= 0 ? "+" : "-") + (Math.abs(f) * 1e5).toFixed(2) + "e-5 s^-1";
}

// ---------------------------------------------------------------------------
// Mode 1 physics
// ---------------------------------------------------------------------------
const TT_DURATION = 3.8;

function recomputeA() {
  const omega = S.omegaRatioA * OMEGA_EARTH;
  const hemi = S.latDeg < 0 ? -1 : 1;
  const omegaEff = 0.55 * S.omegaRatioA * hemi;
  S.tt = simulateFlatTurntable({
    x0: 0,
    y0: 0,
    headingDeg: S.headingDeg,
    speed: 0.235 * (S.v0 / 100),
    omegaEff,
    duration: TT_DURATION,
    steps: 160,
  });
  S.sphere = simulateSphereParcel({
    latDeg: S.latDeg,
    lonDeg: S.lonDeg,
    headingDeg: S.headingDeg,
    v0: S.v0,
    omega,
    pgx: S.pgf ? 1.8e-3 : 0,
    pgy: 0,
    dragK: S.friction ? 3.0e-5 : 0,
    duration: 21600,
    dt: 60,
    sampleEvery: 2,
  });
  syncAControls();
}

function syncAControls() {
  $("valLat").textContent = latLabel(S.latDeg);
  $("valHeading").textContent = S.headingDeg + " deg (" + compass(S.headingDeg) + ")";
  $("valSpeed").textContent = S.v0 + " m/s";
  $("valSpinA").textContent = S.omegaRatioA.toFixed(2) + "x";
  $("slLat").value = String(S.latDeg);
  $("slHeading").value = String(S.headingDeg);
  $("slSpeed").value = String(S.v0);
  $("slSpinA").value = String(S.omegaRatioA);

  const badge = $("rotatingBadge");
  if (Math.abs(S.omegaRatioA) < 1e-9) {
    badge.textContent = "Rotating frame (no spin, same as inertial)";
    badge.className = "cw-badge cw-badge-ivory";
  } else if (Math.abs(S.latDeg) < 0.05 && !S.pgf) {
    badge.textContent = "[EQUATOR: f = 0] No Horizontal Deflection";
    badge.className = "cw-badge cw-badge-ivory";
  } else if (S.latDeg < 0) {
    badge.textContent = "Rotating frame (Southern Hemisphere, curves left)";
    badge.className = "cw-badge cw-badge-amber";
  } else {
    badge.textContent = "Rotating frame (Northern Hemisphere, curves right)";
    badge.className = "cw-badge cw-badge-cyan";
  }

  if (S.subMode === "a1") {
    $("inertialFrameSub").textContent = "Camera fixed to stars: straight inertial path";
    $("rotatingFrameSub").textContent = "Camera locked to the spinning flat disc";
    $("launcherPhysicsNote").textContent = "Mode A1 (Flat Frictionless Turntable): " + TURNTABLE_M1_NOTE;
  } else {
    $("inertialFrameSub").textContent = "Camera fixed to stars: Earth rotates underneath";
    $("rotatingFrameSub").textContent = "Camera locked to Earth's surface (oblate geoid)";
    $("launcherPhysicsNote").textContent =
      "Mode A2 (3D Oblate-Geoid Globe): Earth's slight equatorial bulge balances the outward centrifugal effect so still air stays still. " +
      "At Omega = 0 a free parcel follows a great circle (|r . n_gc| < 1e-9); compass bearing can still shift on east-west trips because meridians converge toward the poles.";
  }
}

function curIndex(arr) {
  return Math.min(arr.length - 1, Math.max(0, Math.round(S.frac * (arr.length - 1))));
}

function updateTelemetryA() {
  if (!S.sphere.length) return;
  const i = curIndex(S.sphere);
  const p = S.sphere[i];
  let elapsed, total, shift;
  if (S.subMode === "a1") {
    const q = S.tt[curIndex(S.tt)];
    elapsed = q.t;
    total = TT_DURATION;
    shift = q.bearingDeltaDeg;
    $("telF").textContent = fmtF((S.latDeg < 0 ? -1 : 1) * 2 * S.omegaRatioA * OMEGA_EARTH);
    $("telSpeed").textContent = S.v0.toFixed(1) + " m/s";
    $("telAcor").textContent = "n/a (model disc)";
    $("telGeodesic").textContent = "n/a (flat disc)";
    $("telPos").textContent = "r = " + q.radius.toFixed(2) + " disc radii";
  } else {
    elapsed = p.t / 3600;
    total = 6;
    shift = p.bearingDeltaDeg;
    $("telF").textContent = fmtF(p.f);
    $("telSpeed").textContent = p.speed.toFixed(1) + " m/s";
    $("telAcor").textContent = p.aCorMag.toExponential(2) + " m/s^2";
    $("telGeodesic").textContent = geodesicPlaneError(S.latDeg, S.lonDeg, S.headingDeg, p.latDeg, p.lonDeg).toExponential(2);
    $("telPos").textContent =
      Math.abs(p.latDeg).toFixed(1) + (p.latDeg >= 0 ? "N" : "S") + ", " +
      Math.abs(p.lonDeg).toFixed(1) + (p.lonDeg >= 0 ? "E" : "W");
  }
  $("telBearing").textContent = (shift > 0 ? "+" : "") + shift.toFixed(2) + " deg";
  $("timeScrub").value = String(Math.round(S.frac * 100));
  $("timeReadout").textContent =
    S.subMode === "a1"
      ? elapsed.toFixed(2) + " / " + total.toFixed(1) + " s (model)"
      : elapsed.toFixed(2) + " / " + total.toFixed(1) + " h";
}

function drawArrow(ctx, x1, y1, x2, y2, color, width, head) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const a = Math.atan2(dy, dx);
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - head * Math.cos(a - 0.42), y2 - head * Math.sin(a - 0.42));
  ctx.lineTo(x2 - head * Math.cos(a + 0.42), y2 - head * Math.sin(a + 0.42));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function label(ctx, text, x, y, color, size, align = "left", weight = 700) {
  ctx.save();
  ctx.font = weight + " " + size + "px system-ui, -apple-system, sans-serif";
  ctx.textAlign = align;
  ctx.textBaseline = "middle";
  ctx.lineWidth = Math.max(3, size * 0.22);
  ctx.strokeStyle = "rgba(6, 10, 20, 0.85)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// Mode A1: flat frictionless turntable, top-down
function drawTurntable(canvas, inertial) {
  const dpr = fitCanvas(canvas);
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2 + 8 * dpr;
  const R = Math.min(w, h) * 0.4;
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, w, h);

  const cur = S.tt[curIndex(S.tt)];
  const idx = curIndex(S.tt);
  const sh = S.latDeg < 0;

  if (inertial) {
    ctx.fillStyle = "rgba(243, 234, 214, 0.38)";
    for (let i = 0; i < 48; i++) {
      const sx = ((i * 197 + 31) % (w - 16)) + 8;
      const sy = ((i * 113 + 57) % (h - 16)) + 8;
      const s = (i % 3 === 0 ? 2.2 : 1.4) * dpr;
      ctx.fillRect(sx, sy, s, s);
    }
  }

  ctx.save();
  ctx.translate(cx, cy);
  if (inertial) ctx.rotate(cur.discAngleRad);

  const grad = ctx.createRadialGradient(0, 0, R * 0.05, 0, 0, R);
  grad.addColorStop(0, "#16243F");
  grad.addColorStop(1, "#0D1629");
  ctx.beginPath();
  ctx.arc(0, 0, R, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 3 * dpr;
  ctx.strokeStyle = PAL.brass;
  ctx.stroke();

  for (const frac of [0.33, 0.66]) {
    ctx.beginPath();
    ctx.arc(0, 0, R * frac, 0, Math.PI * 2);
    ctx.strokeStyle = PAL.grid;
    ctx.lineWidth = 1.4 * dpr;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(0, 0, R * 0.573, 0, Math.PI * 2);
  ctx.setLineDash([6 * dpr, 5 * dpr]);
  ctx.strokeStyle = "rgba(230, 184, 76, 0.6)";
  ctx.lineWidth = 1.8 * dpr;
  ctx.stroke();
  ctx.setLineDash([]);

  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(R * Math.cos(a), R * Math.sin(a));
    ctx.strokeStyle = i === 0 ? "rgba(86, 180, 233, 0.7)" : PAL.grid;
    ctx.lineWidth = (i === 0 ? 2.6 : 1.1) * dpr;
    ctx.stroke();
  }
  // Reference meridian marker at disc edge (shows disc rotation in inertial view)
  ctx.fillStyle = PAL.cyan;
  ctx.beginPath();
  ctx.arc(R * 0.94, 0, 5 * dpr, 0, Math.PI * 2);
  ctx.fill();

  // Direction of launch: top-down over the pole, heading 180 (south) goes "down" the disc
  // North (+y) is up on screen: heading 0 -> up, 90 -> right, 180 -> down.
  const tx = R * 0.573 * Math.sin(S.headingDeg * DEG_TO_RAD);
  const ty = -R * 0.573 * Math.cos(S.headingDeg * DEG_TO_RAD);
  const isJasper = Math.abs(S.headingDeg - 180) < 1 && !sh;
  ctx.save();
  ctx.translate(tx, ty);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = PAL.brass;
  ctx.fillRect(-5 * dpr, -5 * dpr, 10 * dpr, 10 * dpr);
  ctx.restore();
  label(ctx, isJasper ? "Jasper 38.4N" : "Target ring 38.4", tx + 11 * dpr, ty + 12 * dpr, PAL.brass, 12 * dpr);

  // Pole marker
  ctx.fillStyle = PAL.ivory;
  ctx.beginPath();
  ctx.arc(0, 0, 3.5 * dpr, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Trajectory
  const col = inertial ? PAL.ivory : sh ? PAL.amber : PAL.cyan;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath();
  for (let k = 0; k <= idx; k++) {
    const px = (inertial ? S.tt[k].xI : S.tt[k].xR) * R;
    const py = -(inertial ? S.tt[k].yI : S.tt[k].yR) * R;
    if (k === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.strokeStyle = col;
  ctx.lineWidth = 3.4 * dpr;
  ctx.lineJoin = "round";
  if (inertial) ctx.setLineDash([10 * dpr, 6 * dpr]);
  ctx.stroke();
  ctx.setLineDash([]);

  // Markers along track: open circles (inertial) or diamonds (SH) / dots (NH)
  for (let k = 10; k <= idx; k += 16) {
    const px = (inertial ? S.tt[k].xI : S.tt[k].xR) * R;
    const py = -(inertial ? S.tt[k].yI : S.tt[k].yR) * R;
    ctx.beginPath();
    if (!inertial && sh) {
      ctx.moveTo(px, py - 4.5 * dpr); ctx.lineTo(px + 4.5 * dpr, py); ctx.lineTo(px, py + 4.5 * dpr); ctx.lineTo(px - 4.5 * dpr, py); ctx.closePath();
      ctx.fillStyle = col; ctx.fill();
    } else {
      ctx.arc(px, py, 3.6 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = inertial ? PAL.bg : col;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
    }
  }

  const ex = (inertial ? cur.xI : cur.xR) * R;
  const ey = -(inertial ? cur.yI : cur.yR) * R;
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.arc(ex, ey, 7 * dpr, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = PAL.bg;
  ctx.lineWidth = 2 * dpr;
  ctx.stroke();
  ctx.restore();

  label(ctx, sh ? "SOUTH POLE VIEW (CW SPIN)" : "NORTH POLE VIEW (CCW SPIN)", 14 * dpr, 20 * dpr, PAL.muted, 12.5 * dpr);
  label(
    ctx,
    inertial ? "[SPACE] straight line" : sh ? "[EARTH SH] curves left" : "[EARTH NH] curves right",
    14 * dpr,
    h - 18 * dpr,
    col,
    13 * dpr
  );
  label(ctx, "Omega = " + S.omegaRatioA.toFixed(2) + "x", w - 14 * dpr, 20 * dpr, PAL.muted, 12.5 * dpr, "right");
}

// Mode A2: orthographic 3D globe
function projectOrtho(latDeg, lonDeg, cLat, cLon, R, cx, cy) {
  const phi = latDeg * DEG_TO_RAD;
  const lam = lonDeg * DEG_TO_RAD;
  const p0 = cLat * DEG_TO_RAD;
  const l0 = cLon * DEG_TO_RAD;
  const d = lam - l0;
  const cosC = Math.sin(p0) * Math.sin(phi) + Math.cos(p0) * Math.cos(phi) * Math.cos(d);
  return {
    x: cx + R * Math.cos(phi) * Math.sin(d),
    y: cy - R * (Math.cos(p0) * Math.sin(phi) - Math.sin(p0) * Math.cos(phi) * Math.cos(d)),
    visible: cosC >= 0,
  };
}

function drawGlobeLine(ctx, pts, color, width, dashed, dpr) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dashed) ctx.setLineDash([10 * dpr, 6 * dpr]);
  ctx.beginPath();
  let started = false;
  for (const p of pts) {
    if (!p.visible) { started = false; continue; }
    if (!started) { ctx.moveTo(p.x, p.y); started = true; }
    else ctx.lineTo(p.x, p.y);
  }
  ctx.stroke();
  ctx.setLineDash([]);
}

function drawGlobe(canvas, inertial) {
  const dpr = fitCanvas(canvas);
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const cx = w / 2;
  const cy = h / 2 + 6 * dpr;
  let R = Math.min(w, h) * 0.41;
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, w, h);
  if (!S.sphere.length) return;

  const idx = curIndex(S.sphere);
  const cur = S.sphere[idx];

  // Frame each panel cleanly on ITS OWN track so the rotating ground track never shrinks to a stub!
  const midPt = S.sphere[Math.floor(S.sphere.length / 2)];
  const cLat = Math.max(-70, Math.min(70, midPt.latDeg));
  const cLon = inertial ? midPt.inertialLonDeg : midPt.lonDeg;
  {
    let maxAng = 0;
    for (let k = 0; k < S.sphere.length; k += 2) {
      const p = S.sphere[k];
      const lon = inertial ? p.inertialLonDeg : p.lonDeg;
      const dLon = (((lon - cLon + 540) % 360) - 180) * DEG_TO_RAD;
      const c =
        Math.sin(cLat * DEG_TO_RAD) * Math.sin(p.latDeg * DEG_TO_RAD) +
        Math.cos(cLat * DEG_TO_RAD) * Math.cos(p.latDeg * DEG_TO_RAD) * Math.cos(dLon);
      maxAng = Math.max(maxAng, Math.acos(Math.max(-1, Math.min(1, c))));
    }
    const span = Math.max(0.11, Math.min(1.15, maxAng * 1.55));
    R = Math.max(
      Math.min(w, h) * 0.41,
      Math.min((Math.min(w, h) * 0.39) / Math.sin(span), Math.min(w, h) * 1.35)
    );
  }

  const spinDeg = ((S.omegaRatioA * OMEGA_EARTH * cur.t) * 180) / Math.PI;
  const shift = inertial ? spinDeg : 0;

  if (inertial) {
    ctx.fillStyle = "rgba(243, 234, 214, 0.38)";
    for (let i = 0; i < 60; i++) {
      const sx = ((i * 197 + 31) % (w - 16)) + 8;
      const sy = ((i * 113 + 57) % (h - 16)) + 8;
      if (Math.hypot(sx - cx, sy - cy) < R * 1.04) continue;
      const s = (i % 3 === 0 ? 2.2 : 1.4) * dpr;
      ctx.fillRect(sx, sy, s, s);
    }
  }

  const grad = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.35, R * 0.08, cx, cy, R);
  grad.addColorStop(0, "#1E3F6E");
  grad.addColorStop(1, "#0A1428");
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 2.4 * dpr;
  ctx.strokeStyle = "rgba(86, 180, 233, 0.5)";
  ctx.stroke();

  for (let lat = -60; lat <= 60; lat += 30) {
    const line = [];
    for (let lon = -180; lon <= 180; lon += 4) line.push(projectOrtho(lat, lon + shift, cLat, cLon, R, cx, cy));
    drawGlobeLine(ctx, line, lat === 0 ? "rgba(230, 184, 76, 0.6)" : PAL.grid, (lat === 0 ? 2 : 1.2) * dpr, false, dpr);
  }
  for (let lon = -180; lon < 180; lon += 30) {
    const line = [];
    for (let lat = -88; lat <= 88; lat += 4) line.push(projectOrtho(lat, lon + shift, cLat, cLon, R, cx, cy));
    drawGlobeLine(
      ctx,
      line,
      Math.abs(((lon - JASPER_LON_DEG + 540) % 360) - 180) < 1 ? "rgba(86, 180, 233, 0.45)" : PAL.grid,
      1.2 * dpr,
      false,
      dpr
    );
  }

  // Track placed label boxes so zero labels ever collide
  const placedBoxes = [];
  function placeLabelNoOverlap(text, x0, y0, col, sizePx, align = "left") {
    const padX = 4 * dpr;
    const estW = text.length * sizePx * 0.62 + padX * 2;
    const estH = sizePx * 1.25;
    let x = x0;
    let y = y0;
    const makeBox = (bx, by) => ({
      x1: align === "right" ? bx - estW : align === "center" ? bx - estW / 2 : bx,
      y1: by - estH * 0.85,
      x2: align === "right" ? bx : align === "center" ? bx + estW / 2 : bx + estW,
      y2: by + estH * 0.25,
    });
    const overlaps = (b) =>
      placedBoxes.some((o) => !(b.x2 < o.x1 || b.x1 > o.x2 || b.y2 < o.y1 || b.y1 > o.y2));
    const offsets = [
      [0, 0], [0, -estH * 1.2], [0, estH * 1.25], [estW * 0.35, -estH * 1.3],
      [-estW * 0.45, -estH * 1.2], [0, -estH * 2.4], [0, estH * 2.4],
    ];
    for (const [dx, dy] of offsets) {
      const tx = Math.max(12 * dpr, Math.min(w - estW - 12 * dpr, x0 + dx));
      const ty = Math.max(24 * dpr, Math.min(h - 32 * dpr, y0 + dy));
      const box = makeBox(tx, ty);
      if (!overlaps(box)) {
        x = tx;
        y = ty;
        placedBoxes.push(box);
        break;
      }
    }
    label(ctx, text, x, y, col, sizePx, align);
  }

  // Jasper marker: only render when projected point is actually inside the canvas bounds
  const jp = projectOrtho(JASPER_LAT_DEG, JASPER_LON_DEG + shift, cLat, cLon, R, cx, cy);
  const jpOnCanvas = jp.visible && jp.x >= 16 * dpr && jp.x <= w - 16 * dpr && jp.y >= 16 * dpr && jp.y <= h - 24 * dpr;
  if (jpOnCanvas) {
    ctx.save();
    ctx.translate(jp.x, jp.y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = PAL.brass;
    ctx.fillRect(-5 * dpr, -5 * dpr, 10 * dpr, 10 * dpr);
    ctx.restore();
    placedBoxes.push({ x1: jp.x - 10 * dpr, y1: jp.y - 10 * dpr, x2: jp.x + 10 * dpr, y2: jp.y + 10 * dpr });
    placeLabelNoOverlap("Jasper, IN", jp.x + 12 * dpr, jp.y - 12 * dpr, PAL.brass, 12 * dpr);
  }

  // Tracks
  const sh = S.latDeg < 0;
  const col = inertial ? PAL.ivory : sh ? PAL.amber : PAL.cyan;
  const track = [];
  for (let k = 0; k <= idx; k++) {
    const lon = inertial ? S.sphere[k].inertialLonDeg : S.sphere[k].lonDeg;
    track.push(projectOrtho(S.sphere[k].latDeg, lon, cLat, cLon, R, cx, cy));
  }
  drawGlobeLine(ctx, track, col, 3.4 * dpr, inertial, dpr);

  // Spec 4.2 multi-cue markers: directional arrowheads on NH curve, diamond arrowheads on SH curve, open circles on inertial
  for (let k = 12; k <= idx; k += 18) {
    const p = track[k];
    const prev = track[Math.max(0, k - 2)];
    if (!p.visible || !prev.visible) continue;
    const ang = Math.atan2(p.y - prev.y, p.x - prev.x);
    ctx.save();
    ctx.translate(p.x, p.y);
    if (!inertial && sh) {
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(6.5 * dpr, 0);
      ctx.lineTo(0, 4.2 * dpr);
      ctx.lineTo(-5.5 * dpr, 0);
      ctx.lineTo(0, -4.2 * dpr);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    } else if (!inertial) {
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(7 * dpr, 0);
      ctx.lineTo(-4.5 * dpr, 4.5 * dpr);
      ctx.lineTo(-2 * dpr, 0);
      ctx.lineTo(-4.5 * dpr, -4.5 * dpr);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 3.6 * dpr, 0, Math.PI * 2);
      ctx.fillStyle = PAL.bg;
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
    }
    ctx.restore();
  }

  // Parcel head + directional arrowhead at track tip
  const hp = track[track.length - 1];
  const prevHp = track[Math.max(0, track.length - 4)];
  if (hp && hp.visible) {
    if (prevHp && prevHp.visible && Math.hypot(hp.x - prevHp.x, hp.y - prevHp.y) > 4 * dpr) {
      const headAng = Math.atan2(hp.y - prevHp.y, hp.x - prevHp.x);
      ctx.save();
      ctx.translate(hp.x, hp.y);
      ctx.rotate(headAng);
      ctx.beginPath();
      ctx.moveTo(11 * dpr, 0);
      ctx.lineTo(-5 * dpr, 6 * dpr);
      ctx.lineTo(-2 * dpr, 0);
      ctx.lineTo(-5 * dpr, -6 * dpr);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      ctx.strokeStyle = PAL.bg;
      ctx.lineWidth = 1.6 * dpr;
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(hp.x, hp.y, 6.5 * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PAL.bg;
      ctx.lineWidth = 2 * dpr;
      ctx.stroke();
    }

    if (!inertial) {
      // Project physical local East & North tangent unit vectors at cur position on the globe
      const curLon = cur.lonDeg;
      const pEast = projectOrtho(cur.latDeg, curLon + 2.0, cLat, cLon, R, cx, cy);
      const pNorth = projectOrtho(Math.min(89, cur.latDeg + 2.0), curLon, cLat, cLon, R, cx, cy);
      const ex = pEast.x - hp.x;
      const ey = pEast.y - hp.y;
      const eLen = Math.hypot(ex, ey) || 1;
      const uxE = ex / eLen;
      const uyE = ey / eLen;
      const nx = pNorth.x - hp.x;
      const ny = pNorth.y - hp.y;
      const nLen = Math.hypot(nx, ny) || 1;
      const uxN = nx / nLen;
      const uyN = ny / nLen;

      // Register parcel head & recent track points as obstacles so labels never touch shafts or tracks
      placedBoxes.push({ x1: hp.x - 16 * dpr, y1: hp.y - 16 * dpr, x2: hp.x + 16 * dpr, y2: hp.y + 16 * dpr });
      for (let k = Math.max(0, track.length - 16); k < track.length; k += 3) {
        const tp = track[k];
        if (tp && tp.visible) {
          placedBoxes.push({ x1: tp.x - 8 * dpr, y1: tp.y - 8 * dpr, x2: tp.x + 8 * dpr, y2: tp.y + 8 * dpr });
        }
      }

      // Pre-register PGF arrow shaft obstacle so a_C label never overlaps the PGF arrow
      let pxEnd = hp.x;
      let pyEnd = hp.y;
      if (S.pgf) {
        const pgLen = 48 * dpr;
        pxEnd = hp.x + uxE * pgLen;
        pyEnd = hp.y + uyE * pgLen;
        placedBoxes.push({
          x1: Math.min(hp.x, pxEnd) - 8 * dpr,
          y1: Math.min(hp.y, pyEnd) - 8 * dpr,
          x2: Math.max(hp.x, pxEnd) + 8 * dpr,
          y2: Math.max(hp.y, pyEnd) + 8 * dpr,
        });
      }

      // Coriolis apparent acceleration arrow projected onto local sphere tangent plane
      const aMag = Math.hypot(cur.aEast, cur.aNorth);
      const aPx = Math.min(54 * dpr, aMag * 3600 * dpr);
      if (aPx > 8 * dpr) {
        const ax = hp.x + ((cur.aEast * uxE + cur.aNorth * uxN) / (aMag || 1)) * aPx;
        const ay = hp.y + ((cur.aEast * uyE + cur.aNorth * uyN) / (aMag || 1)) * aPx;
        drawArrow(ctx, hp.x, hp.y, ax, ay, PAL.violet, 3 * dpr, 10 * dpr);
        placedBoxes.push({
          x1: Math.min(hp.x, ax) - 6 * dpr,
          y1: Math.min(hp.y, ay) - 6 * dpr,
          x2: Math.max(hp.x, ax) + 6 * dpr,
          y2: Math.max(hp.y, ay) + 6 * dpr,
        });
        // Place a_C label on the side opposite PGF arrow
        const preferUp = ay <= hp.y ? -14 * dpr : 18 * dpr;
        const preferLeft = S.pgf && pxEnd >= hp.x ? -88 * dpr : 10 * dpr;
        placeLabelNoOverlap("a_C (apparent)", ax + preferLeft, ay + preferUp, PAL.violet, 12 * dpr);
      }

      // Physical PGF arrow along local projected eastward pressure gradient (H -> L)
      if (S.pgf) {
        drawArrow(ctx, hp.x, hp.y, pxEnd, pyEnd, PAL.brass, 3.6 * dpr, 11 * dpr);
        placeLabelNoOverlap("PGF (H -> L)", pxEnd + 10 * dpr, pyEnd + 14 * dpr, PAL.brass, 12 * dpr);
      }
    }
  }

  label(ctx, inertial ? "[SPACE] inertial path" : sh ? "[EARTH SH] ground track" : "[EARTH NH] ground track", 14 * dpr, h - 18 * dpr, col, 13 * dpr);
  label(
    ctx,
    inertial ? "Earth turned +" + spinDeg.toFixed(0) + " deg" : "Lat " + latLabel(S.latDeg),
    w - 14 * dpr,
    20 * dpr,
    PAL.muted,
    12.5 * dpr,
    "right"
  );
}

// ---------------------------------------------------------------------------
// Mode 2: 3D planetary circulation globe
// ---------------------------------------------------------------------------
let W3 = null;

function ensureWinds() {
  if (W3 || isXrSim) return;
  const host = $("windsGlobeHost");
  if (!host) return;
  const w = host.clientWidth || 780;
  const h = host.clientHeight || 520;
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  host.innerHTML = "";
  host.appendChild(renderer.domElement);
  renderer.domElement.style.width = "100%";
  renderer.domElement.style.height = "100%";
  renderer.domElement.style.display = "block";

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, w / h, 0.05, 80);
  camera.position.set(0.10, 0.28, 1.95);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 0.7;
  controls.maxDistance = 2.4;

  const dio = createCoriolisVRScene(THREE, scene);
  dio.globeAnchor.position.set(0, 0, 0);
  dio.turntableAnchor.visible = false;
  dio.setParcelTrailsVisible(false);
  dio.dioramaGroup.children.forEach((c) => {
    if (c !== dio.globeAnchor && c !== dio.turntableAnchor && !c.isLight) c.visible = false;
  });

  W3 = { renderer, scene, camera, controls, dio, host, phase: 0 };
  applyLayers();
}

function applyLayers() {
  if (!W3) return;
  W3.dio.setLayerVisibility({ winds: S.showWinds, cells: S.showCells, jets: S.showJets, pressureBelts: S.showPressureBelts });
}

function signedB() {
  return (S.retroB ? -1 : 1) * Math.abs(S.omegaMagB);
}

function updateB() {
  const ratio = signedB();
  const g = computeCirculationRegime(ratio);
  $("valSpinB").textContent = Math.abs(ratio) < 0.01 ? Math.abs(ratio).toFixed(4) + "x" : Math.abs(ratio).toFixed(2) + "x";
  $("telPeriod").textContent = g.periodHours > 100 ? (g.periodHours / 24).toFixed(1) + " d" : g.periodHours.toFixed(2) + " h";
  $("telOmegaRatio").textContent = (ratio < 0 ? "-" : "+") + (Math.abs(ratio) < 0.01 ? Math.abs(ratio).toFixed(4) : Math.abs(ratio).toFixed(2)) + "x";
  $("telCells").textContent = String(g.nCells);
  $("telHadley").textContent = g.hadleyEdgeDeg.toFixed(1) + " deg";
  $("windsRegimeDesc").textContent =
    g.regimeLabel + ". Faster planetary spin splits the atmosphere into narrower wind cells; slower spin merges them toward one wide cell per hemisphere. See Physics Details for scaling formulas and citations.";
  const preset = PLANET_PRESETS[S.planetPresetId];
  $("windsPlanetDisclaimer").textContent = preset
    ? preset.name + ": " + preset.disclaimer
    : "Custom spin ratio. Slide from slow-rotator Venus (1 cell) through Earth (3 cells) to fast-rotator Jupiter (7 bands per hemisphere).";
  $("windsModelBadge").textContent = MODE_B_MODEL_BADGE + ".";
  document.querySelectorAll("[data-planet]").forEach((b) => b.classList.toggle("is-active", b.dataset.planet === S.planetPresetId));
  if (W3) W3.dio.updateCirculationVisuals(ratio, W3.phase);
  applyLayers();
}

// ---------------------------------------------------------------------------
// Mode 3: Rossby scale lab
// ---------------------------------------------------------------------------
function updateC() {
  const a = analyzeRossbyScale({ U: S.U, L: S.L, latDeg: S.latC });
  $("valLen").textContent = formatLengthSI(S.L);
  $("valVel").textContent = S.U.toFixed(1) + " m/s";
  $("valLatC").textContent = latLabel(S.latC);
  $("telRo").textContent = !Number.isFinite(a.Ro) ? "Infinity" : a.Ro >= 100 ? a.Ro.toExponential(2).replace("e+", "e") : a.Ro.toFixed(2);
  $("telRoClass").textContent = a.regime.shortLabel;
  $("telDefl10").textContent = formatLengthSI(a.deflection10s);
  $("telDeflChar").textContent = a.smallAngleValid ? formatLengthSI(a.deflectionChar) : "loops into vortex";
  $("telRi").textContent = formatLengthSI(a.inertialRadiusM);
  $("telTi").textContent = Number.isFinite(a.inertialPeriodHours) ? a.inertialPeriodHours.toFixed(2) + " h" : "inf";
  const preset = ROSSBY_PRESETS.find((p) => p.id === S.rossbyPresetId);
  const ri =
    !a.smallAngleValid && Number.isFinite(a.inertialRadiusM)
      ? " Once Ro < 1, a free parcel curls into an inertial circle of radius R_i = U / |f| = " + formatLengthSI(a.inertialRadiusM) + " (period T_i = " + a.inertialPeriodHours.toFixed(2) + " h) instead of following a small-deflection parabola."
      : "";
  $("rossbyVerdictNote").textContent = a.regime.label + (preset ? " | " + preset.note : "") + ri;
  document.querySelectorAll("#rossbyPresetGrid .cw-preset-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.id === S.rossbyPresetId));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function roText(ro) {
  if (!Number.isFinite(ro)) return "Infinity";
  if (ro >= 1000) return ro.toExponential(2).replace("e+", " x 10^").replace(/ x 10\^0?(\d)/, " x 10^$1");
  if (ro >= 100) return ro.toFixed(0);
  return ro.toFixed(2);
}

function drawRossby(t) {
  const canvas = $("canvasRossby");
  if (!canvas) return;
  const dpr = fitCanvas(canvas);
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.fillStyle = PAL.bg;
  ctx.fillRect(0, 0, w, h);
  const a = analyzeRossbyScale({ U: S.U, L: S.L, latDeg: S.latC });
  const narrow = w / dpr < 560;
  const fs = (n) => n * dpr * (narrow ? 0.9 : 1);

  // Gauge
  const gx = 44 * dpr;
  const gy = (narrow ? 116 : 92) * dpr;
  const gw = w - 88 * dpr;
  const gh = 44 * dpr;
  label(ctx, narrow ? "Rossby Number Ro = U / (|f| L)" : "Rossby Number  Ro = U / (|f| L)", gx, (narrow ? 26 : 34) * dpr, PAL.ivory, fs(narrow ? 19 : 20));
  if (narrow) label(ctx, "Latitude " + latLabel(S.latC) + "   |f| = " + a.absF.toExponential(2) + " s^-1", gx, 54 * dpr, PAL.muted, fs(14), "left", 600);
  else label(ctx, "Latitude " + latLabel(S.latC) + "   |f| = " + a.absF.toExponential(2) + " s^-1", w - gx, 34 * dpr, PAL.muted, fs(14), "right", 600);

  const X = (lr) => gx + ((Math.max(-2, Math.min(5, lr)) + 2) / 7) * gw;
  const zones = [
    [-2, -1, "rgba(43, 108, 176, 0.55)"],
    [-1, 0, "rgba(86, 180, 233, 0.40)"],
    [0, 1, "rgba(204, 121, 167, 0.38)"],
    [1, 5, "rgba(230, 159, 0, 0.32)"],
  ];
  for (const [l0, l1, c] of zones) {
    ctx.fillStyle = c;
    ctx.fillRect(X(l0), gy, X(l1) - X(l0), gh);
  }
  ctx.strokeStyle = "rgba(148, 163, 184, 0.55)";
  ctx.lineWidth = 2 * dpr;
  ctx.strokeRect(gx, gy, gw, gh);

  ctx.textAlign = "center";
  for (let e = -2; e <= 5; e++) {
    const tx = X(e);
    ctx.strokeStyle = e === 0 ? PAL.ivory : "rgba(148, 163, 184, 0.5)";
    ctx.lineWidth = (e === 0 ? 3.5 : 1.4) * dpr;
    ctx.beginPath();
    ctx.moveTo(tx, gy - (e === 0 ? 8 : 3) * dpr);
    ctx.lineTo(tx, gy + gh + (e === 0 ? 8 : 5) * dpr);
    ctx.stroke();
    label(ctx, e === 0 ? "Ro = 1" : "10^" + e, tx, gy + gh + 22 * dpr, e === 0 ? PAL.ivory : PAL.muted, fs(13), "center", 600);
  }
  label(ctx, narrow ? "Ro < 1: rotation rules" : "CORIOLIS DOMINATES (Ro < 1)", (X(-2) + X(0)) / 2, gy - 26 * dpr, PAL.ice, fs(13), "center");
  if (!narrow) label(ctx, "TRANSITIONAL", (X(0) + X(1)) / 2, gy - 26 * dpr, PAL.violet, fs(13), "center");
  label(ctx, narrow ? "Ro > 10: local forces" : "CORIOLIS NEGLIGIBLE (Ro > 10: local forces win)", (X(1) + X(5)) / 2, gy - 26 * dpr, PAL.amber, fs(13), "center");

  if (Number.isFinite(a.Ro) && a.Ro > 0) {
    const mx = X(Math.log10(a.Ro));
    const mc = a.Ro < 1 ? PAL.cyan : a.Ro <= 10 ? PAL.violet : PAL.brass;
    ctx.beginPath();
    ctx.moveTo(mx, gy - 2 * dpr);
    ctx.lineTo(mx + 9 * dpr, gy - 12 * dpr);
    ctx.lineTo(mx - 9 * dpr, gy - 12 * dpr);
    ctx.closePath();
    // marker pin: triangle above bar + circle on bar
    ctx.fillStyle = mc;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(mx, gy + gh / 2, 12 * dpr, 0, Math.PI * 2);
    ctx.fillStyle = mc;
    ctx.fill();
    ctx.strokeStyle = PAL.ivory;
    ctx.lineWidth = 3 * dpr;
    ctx.stroke();
    label(ctx, "Ro = " + roText(a.Ro), Math.max(gx + 60 * dpr, Math.min(gx + gw - 60 * dpr, mx)), gy + gh + 46 * dpr, mc, fs(16), "center");
  } else {
    label(ctx, "Ro = Infinity (f = 0 at Equator)", gx + gw / 2, gy + gh + 46 * dpr, PAL.ivory, fs(16), "center");
  }

  // Preset ticks under gauge
  for (const p of ROSSBY_PRESETS) {
    const pa = analyzeRossbyScale({ U: p.U, L: p.L, latDeg: S.latC });
    if (!Number.isFinite(pa.Ro)) continue;
    const px = X(Math.log10(pa.Ro));
    ctx.fillStyle = p.id === S.rossbyPresetId ? PAL.brass : "rgba(184, 178, 166, 0.75)";
    ctx.beginPath();
    ctx.moveTo(px, gy + gh + 2 * dpr);
    ctx.lineTo(px + 5 * dpr, gy + gh + 10 * dpr);
    ctx.lineTo(px - 5 * dpr, gy + gh + 10 * dpr);
    ctx.closePath();
    ctx.fill();
  }

  // Bottom cards
  const by = 196 * dpr;
  const bh = h - by - 22 * dpr;
  const gap = 20 * dpr;
  const stack = narrow;
  const bw = stack ? gw : (gw - gap) / 2;
  const cards = stack
    ? [[gx, by, bw, bh / 2 - gap / 2], [gx, by + bh / 2 + gap / 2, bw, bh / 2 - gap / 2]]
    : [[gx, by, bw, bh], [gx + bw + gap, by, bw, bh]];
  for (const [x, y, cw, ch] of cards) {
    roundRect(ctx, x, y, cw, ch, 12 * dpr);
    ctx.fillStyle = "#0F1626";
    ctx.fill();
    ctx.strokeStyle = "#253452";
    ctx.lineWidth = 2 * dpr;
    ctx.stroke();
  }

  const [lx, ly] = cards[0];
  label(ctx, "Deflection Readouts", lx + 18 * dpr, ly + 26 * dpr, PAL.brass, fs(17));
  const rows = [
    ["Length L", formatLengthSI(a.L), PAL.ivory],
    ["Flow speed U", a.U.toFixed(1) + " m/s", PAL.ivory],
    ["Crossing time L/U", Number.isFinite(a.tChar) ? (a.tChar < 3600 ? a.tChar.toFixed(1) + " s" : (a.tChar / 3600).toFixed(1) + " h") : "inf", PAL.ivory],
    ["Deflection in 10 s", formatLengthSI(a.deflection10s), PAL.cyan],
    [
      a.smallAngleValid ? "Deflection in t = L/U" : "Inertial circle R_i",
      a.smallAngleValid ? formatLengthSI(a.deflectionChar) : formatLengthSI(a.inertialRadiusM),
      PAL.amber,
    ],
  ];
  const rh = Math.min(30 * dpr, (cards[0][3] - 52 * dpr) / rows.length);
  rows.forEach((r, i) => {
    const y = ly + 58 * dpr + i * rh;
    label(ctx, r[0], lx + 18 * dpr, y, PAL.muted, fs(14.5), "left", 600);
    label(ctx, r[1], lx + bw - 18 * dpr, y, r[2], fs(15), "right");
  });

  const [rx, ry, rw, rhh] = cards[1];
  label(ctx, "Flow Regime Preview", rx + 18 * dpr, ry + 26 * dpr, PAL.cyan, fs(17));
  const vcx = rx + rw / 2;
  const vcy = ry + rhh / 2 + 8 * dpr;
  const vR = Math.min(rw * 0.42, rhh * 0.36);
  const spin = S.latC >= 0 ? -1 : 1;
  const col = !Number.isFinite(a.Ro) ? PAL.ivory : a.Ro > 10 ? PAL.amber : a.Ro >= 1 ? PAL.violet : PAL.cyan;
  const twist = !Number.isFinite(a.Ro) ? 0 : a.Ro > 10 ? 0.12 : a.Ro >= 1 ? spin * 1.1 : spin * 3.0;
  for (let i = 0; i < 8; i++) {
    const base = (i * Math.PI) / 4;
    ctx.beginPath();
    for (let s = 0; s <= 30; s++) {
      const f = s / 30;
      const rad = vR * (1 - f * 0.82);
      const ang = base + twist * f + t * 0.5 * (Math.abs(twist) > 0.5 ? spin : 0.15);
      const px = vcx + rad * Math.cos(ang);
      const py = vcy + rad * Math.sin(ang);
      if (s === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = col;
    ctx.lineWidth = 2.6 * dpr;
    ctx.stroke();
  }
  ctx.fillStyle = PAL.ivory;
  ctx.beginPath();
  ctx.arc(vcx, vcy, 6 * dpr, 0, Math.PI * 2);
  ctx.fill();
  const verdict = !Number.isFinite(a.Ro)
    ? "EQUATOR: f = 0, NO HORIZONTAL SPIN"
    : a.Ro > 10
      ? "LOCAL FORCES WIN (CW OR CCW)"
      : a.Ro >= 1
        ? "TRANSITIONAL CURVED FLOW"
        : S.latC >= 0
          ? "CYCLONIC INFLOW: CCW (NH)"
          : "CYCLONIC INFLOW: CW (SH)";
  label(ctx, verdict, vcx, ry + rhh - 18 * dpr, PAL.ivory, fs(13.5), "center");
}

// ---------------------------------------------------------------------------
// Presets and bindings
// ---------------------------------------------------------------------------
function buildLaunchPresets() {
  const grid = $("launchPresetGrid");
  grid.innerHTML = "";
  for (const p of LAUNCH_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cw-preset-btn" + (p.id === S.launchPresetId ? " is-active" : "");
    btn.textContent = p.shortLabel;
    btn.title = p.description;
    btn.dataset.id = p.id;
    btn.addEventListener("click", () => {
      S.launchPresetId = p.id;
      S.latDeg = p.latDeg;
      S.lonDeg = p.lonDeg;
      S.headingDeg = p.headingDeg;
      S.v0 = p.v0;
      S.frac = 0;
      S.playing = true;
      $("btnPlayPause").textContent = "Pause";
      markLaunchPreset();
      recomputeA();
    });
    grid.appendChild(btn);
  }
}

function markLaunchPreset() {
  document.querySelectorAll("#launchPresetGrid .cw-preset-btn").forEach((b) => b.classList.toggle("is-active", b.dataset.id === S.launchPresetId));
}

function buildRossbyPresets() {
  const grid = $("rossbyPresetGrid");
  grid.innerHTML = "";
  for (const p of ROSSBY_PRESETS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "cw-preset-btn";
    btn.textContent = p.label;
    btn.dataset.id = p.id;
    btn.addEventListener("click", () => {
      S.rossbyPresetId = p.id;
      S.L = p.L;
      S.U = p.U;
      $("slLen").value = String(Math.log10(p.L));
      $("slVel").value = String(p.U);
      updateC();
    });
    grid.appendChild(btn);
  }
}

function setMode(m) {
  S.mode = m;
  document.querySelectorAll(".cw-tab").forEach((t) => {
    const on = t.dataset.mode === m;
    t.classList.toggle("is-active", on);
    t.setAttribute("aria-selected", String(on));
  });
  $("viewLauncher").hidden = m !== "launcher";
  $("viewWinds").hidden = m !== "winds";
  $("viewRossby").hidden = m !== "rossby";
  $("sideLauncher").hidden = m !== "launcher";
  $("sideWinds").hidden = m !== "winds";
  $("sideRossby").hidden = m !== "rossby";
  if (m === "winds") {
    ensureWinds();
    if (W3) {
      const w = W3.host.clientWidth || 780;
      const h = W3.host.clientHeight || 520;
      W3.camera.aspect = w / h;
      W3.camera.updateProjectionMatrix();
      W3.renderer.setSize(w, h, false);
    }
    updateB();
  } else if (m === "rossby") {
    updateC();
  }
}

document.querySelectorAll(".cw-tab").forEach((tab) => tab.addEventListener("click", () => setMode(tab.dataset.mode)));

document.querySelectorAll("[data-submode]").forEach((btn) =>
  btn.addEventListener("click", () => {
    S.subMode = btn.dataset.submode;
    document.querySelectorAll("[data-submode]").forEach((b) => b.classList.toggle("is-active", b === btn));
    syncAControls();
  })
);

function customLaunch() {
  S.launchPresetId = "";
  markLaunchPreset();
  recomputeA();
}
$("slLat").addEventListener("input", (e) => { S.latDeg = Number(e.target.value); customLaunch(); });
$("slHeading").addEventListener("input", (e) => { S.headingDeg = Number(e.target.value); customLaunch(); });
$("slSpeed").addEventListener("input", (e) => { S.v0 = Number(e.target.value); customLaunch(); });
$("slSpinA").addEventListener("input", (e) => { S.omegaRatioA = Number(e.target.value); recomputeA(); });
$("btnZeroSpin").addEventListener("click", () => { S.omegaRatioA = 0; recomputeA(); });
$("btnEarthSpin").addEventListener("click", () => { S.omegaRatioA = 1; recomputeA(); });
$("chkPgf").addEventListener("change", (e) => { S.pgf = e.target.checked; recomputeA(); });
$("chkFriction").addEventListener("change", (e) => { S.friction = e.target.checked; recomputeA(); });

$("btnPlayPause").addEventListener("click", () => {
  S.playing = !S.playing;
  $("btnPlayPause").textContent = S.playing ? "Pause" : "Play";
});
$("btnLaunch").addEventListener("click", () => {
  S.frac = 0;
  S.playing = true;
  $("btnPlayPause").textContent = "Pause";
});
$("btnReset").addEventListener("click", () => {
  S.launchPresetId = "north_pole_jasper";
  S.latDeg = 89.5;
  S.lonDeg = JASPER_LON_DEG;
  S.headingDeg = 180;
  S.v0 = 100;
  S.omegaRatioA = 1;
  S.pgf = false;
  S.friction = false;
  $("chkPgf").checked = false;
  $("chkFriction").checked = false;
  S.frac = 0;
  S.playing = true;
  $("btnPlayPause").textContent = "Pause";
  markLaunchPreset();
  recomputeA();
});
$("timeScrub").addEventListener("input", (e) => {
  S.playing = false;
  $("btnPlayPause").textContent = "Play";
  S.frac = Number(e.target.value) / 100;
});


// Teacher Completion Card tracker (2SOC global + P3-7)
const cwProgress = { launched: false, predicted: null, sinkCer: null };
function updateCompletionCard() {
  const steps = (cwProgress.launched ? 1 : 0) + (cwProgress.predicted ? 1 : 0) + (cwProgress.sinkCer ? 1 : 0);
  const score = (cwProgress.predicted === "right" ? 1 : 0) + (cwProgress.sinkCer === "no" ? 1 : 0);
  const stepsEl = document.getElementById("cwStepsDone");
  const scoreEl = document.getElementById("cwQuizScore");
  const badgeEl = document.getElementById("cwShowTeacherBadge");
  const cardEl = document.getElementById("cwCompletionCard");
  if (stepsEl) stepsEl.textContent = "Steps: " + steps + "/3";
  if (scoreEl) scoreEl.textContent = "Checks: " + score + "/2";
  if (badgeEl) badgeEl.hidden = steps < 3;
  if (cardEl) cardEl.classList.toggle("is-complete", steps >= 3);
}
const btnPlayEl = document.getElementById("btnPlayPause");
if (btnPlayEl) btnPlayEl.addEventListener("click", () => { cwProgress.launched = true; updateCompletionCard(); });
const btnResetEl = document.getElementById("btnReset");
if (btnResetEl) btnResetEl.addEventListener("click", () => { cwProgress.launched = true; updateCompletionCard(); });
document.querySelectorAll("[data-sink-cer]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const c = btn.dataset.sinkCer;
    cwProgress.sinkCer = c;
    const fb = document.getElementById("sinkCerFeedback");
    if (fb) {
      if (c === "no") {
        fb.textContent = "[OK] Correct! Ro ~ 18,400 >> 1 means basin shape and initial swirl beat Earth's rotation.";
        fb.style.color = "var(--cw-ice)";
      } else {
        fb.textContent = "[!] Check Ro = 18,400 >> 1: Earth's rotation is far too weak at 0.3 m sink scale.";
        fb.style.color = "var(--cw-amber)";
      }
    }
    updateCompletionCard();
  })
);

document.querySelectorAll("[data-predict]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const c = btn.dataset.predict;
    cwProgress.predicted = c;
    cwProgress.launched = true;
    updateCompletionCard();
    const fb = $("predictFeedback");
    if (c === "right") {
      fb.textContent = "Correct! Even purely Eastward motion at 38.4 deg N feels a_north = -f u < 0, so it deflects South (to the right). Try the 'Jasper East' preset to watch it live.";
      fb.style.color = "var(--cw-ice)";
    } else if (c === "left") {
      fb.textContent = "Not in the Northern Hemisphere. Leftward deflection happens in the Southern Hemisphere (f < 0). At 38.4 deg N, Eastward air curves South (right).";
      fb.style.color = "var(--cw-amber)";
    } else {
      fb.textContent = "Common myth: zero horizontal deflection happens only at the Equator (phi = 0). At 38.4 deg N, Eastward motion curves South (right) via a_north = -f u.";
      fb.style.color = "var(--cw-amber)";
    }
  })
);

document.querySelectorAll("[data-planet]").forEach((btn) =>
  btn.addEventListener("click", () => {
    const p = PLANET_PRESETS[btn.dataset.planet];
    if (!p) return;
    S.planetPresetId = p.id;
    S.omegaMagB = Math.abs(p.omegaRatio);
    S.retroB = p.retrograde;
    $("slSpinB").value = String(Math.log10(S.omegaMagB));
    $("chkRetrograde").checked = S.retroB;
    updateB();
  })
);
$("slSpinB").addEventListener("input", (e) => {
  S.planetPresetId = "";
  S.omegaMagB = Math.pow(10, Number(e.target.value));
  updateB();
});
$("chkRetrograde").addEventListener("change", (e) => { S.retroB = e.target.checked; updateB(); });
$("chkSurfaceWinds").addEventListener("change", (e) => { S.showWinds = e.target.checked; applyLayers(); });
$("chkCells3D").addEventListener("change", (e) => { S.showCells = e.target.checked; applyLayers(); });
$("chkJets").addEventListener("change", (e) => { S.showJets = e.target.checked; applyLayers(); });
const chkPB = $("chkPressureBelts");
if (chkPB) chkPB.addEventListener("change", (e) => { S.showPressureBelts = e.target.checked; applyLayers(); });

$("slLen").addEventListener("input", (e) => { S.rossbyPresetId = ""; S.L = Math.pow(10, Number(e.target.value)); updateC(); });
$("slVel").addEventListener("input", (e) => { S.rossbyPresetId = ""; S.U = Number(e.target.value); updateC(); });
$("slLatC").addEventListener("input", (e) => { S.latC = Number(e.target.value); updateC(); });
const btnJasperLat = $("btnJasperLat");
if (btnJasperLat) {
  btnJasperLat.addEventListener("click", () => {
    S.latC = JASPER_LAT_DEG;
    $("slLatC").value = String(JASPER_LAT_DEG);
    updateC();
  });
}

window.addEventListener("keydown", (e) => {
  if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
  if (e.key === "1") setMode("launcher");
  else if (e.key === "2") setMode("winds");
  else if (e.key === "3") setMode("rossby");
  else if (e.key === " ") { e.preventDefault(); $("btnPlayPause").click(); }
  else if (e.key === "l" || e.key === "L") $("btnLaunch").click();
  else if (e.key === "r" || e.key === "R") $("btnReset").click();
  else if (e.key === "ArrowLeft") { S.headingDeg = (S.headingDeg + 345) % 360; customLaunch(); }
  else if (e.key === "ArrowRight") { S.headingDeg = (S.headingDeg + 15) % 360; customLaunch(); }
  else if ((e.key === "v" || e.key === "V") && !$("vrEnterBtn").disabled) $("vrEnterBtn").click();
});

// ---------------------------------------------------------------------------
// Animation loop
// ---------------------------------------------------------------------------
let last = performance.now();
let clock = 0;
let holdEnd = 0;

function tick(now) {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
  last = now;
  clock += dt;
  if (!isXrSim) {
    if (S.mode === "launcher") {
      if (S.playing) {
        if (S.frac >= 1) {
          holdEnd += dt;
          if (holdEnd > 1.4) { S.frac = 0; holdEnd = 0; }
        } else {
          S.frac = Math.min(1, S.frac + dt * (S.calm ? 0.08 : 0.2));
        }
      }
      updateTelemetryA();
      if (S.subMode === "a1") {
        drawTurntable($("canvasInertial"), true);
        drawTurntable($("canvasRotating"), false);
      } else {
        drawGlobe($("canvasInertial"), true);
        drawGlobe($("canvasRotating"), false);
      }
    } else if (S.mode === "winds" && W3) {
      W3.phase += dt * (S.calm ? 0.15 : 0.6);
      const ratio = signedB();
      W3.dio.setSpinAngles(ratio * 0.22 * W3.phase, 0);
      W3.dio.updateCirculationVisuals(ratio, W3.phase);
      applyLayers();
      W3.controls.update();
      W3.renderer.render(W3.scene, W3.camera);
    } else if (S.mode === "rossby") {
      drawRossby(clock);
    }
  }
  requestAnimationFrame(tick);
}

window.__CW_DESKTOP__ = { state: S, setMode };

if (!isXrSim) {
  buildLaunchPresets();
  buildRossbyPresets();
  recomputeA();
  updateB();
  updateC();
  requestAnimationFrame(tick);
}
