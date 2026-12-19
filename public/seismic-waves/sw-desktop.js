// Desktop controller for Sim 1: Seismic Waves & Earth's Interior.
// Shares sw-prem.js, sw-rays.js, sw-triangulation.js, and sw-strings.js read-only with VR.

import { EARTH_LAYERS, getLayerInfo, KOLA_DEPTH_KM, KOLA_RADIUS_PERCENT } from "./sw-prem.js";
import { computeSeismicModel, arrivalsAtDistance } from "./sw-rays.js";
import {
  angularDistanceDeg,
  buildSPLagCurve,
  spLagToDeltaDeg,
  solveEpicenter,
  scoreMysteryGuess,
  QUAKE_PRESETS,
  defaultStationsForMode,
  generateMysteryQuake,
  synthesizeSeismogram,
} from "./sw-triangulation.js";
import { SW_STRINGS, GUIDED_STEPS, formatSShadowString } from "./sw-strings.js";
import { DesktopSeismicScene } from "./sw-scene.js";

const OKABE = {
  p: "#56B4E9",
  s: "#E69F00",
  pkp: "#009E73",
  pkikp: "#CC79A7",
  yellow: "#F0E442",
  text: "#F4EFE6",
  muted: "#B6C4D6",
  grid: "#253449",
};

const state = {
  mode: "guided", // "guided" | "explore" | "mystery"
  depthKm: 10,
  waveDisplay: "both", // "both" | "P" | "S"
  showPkikp: false, // Default OFF in Guided Lab per Tesla M3; enabled in Explore/toggle
  showReflections: false,
  presetId: "wabash",
  epicenter: { lat: 38.4, lon: -87.6 },
  stations: [],
  guidedStep: 0,
  selectedLayerId: "outer_core",
  calloutText: SW_STRINGS.coreLiquid,
  // Playback
  playing: false,
  timeScale: 1,
  modelTimeSec: 520, // Start with wavefronts mid-mantle so desktop load immediately shows live rays + wavefronts!
  // Mystery Quake
  mysterySeed: 2026,
  mystery: null,
  ringCount: 3,
  guess: null,
  mysteryResult: null,
  vrActive: false,
};

let scene3d = null;
let lastFrameMs = 0;

function $(id) {
  return document.getElementById(id);
}

function formatMinSec(sec) {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m + ":" + String(r).padStart(2, "0");
}

function recomputeStations() {
  if (state.mode === "mystery") {
    if (!state.mystery) state.mystery = generateMysteryQuake(state.mysterySeed);
    state.depthKm = state.mystery.depthKm;
    state.epicenter = { lat: state.mystery.epicenter.lat, lon: state.mystery.epicenter.lon };
    state.stations = state.mystery.stations.map((st) => {
      const invDelta = spLagToDeltaDeg(st.spLagSec, state.depthKm);
      const arr = arrivalsAtDistance(state.depthKm, st.trueDeltaDeg, { includePkikp: false });
      return {
        ...st,
        deltaDeg: invDelta,
        arrivals: arr,
        trace: synthesizeSeismogram(arr),
      };
    });
  } else {
    const raw = defaultStationsForMode(state.mode, state.epicenter);
    state.stations = raw.map((st) => {
      const deltaDeg = angularDistanceDeg(state.epicenter, st);
      const arr = arrivalsAtDistance(state.depthKm, deltaDeg, { includePkikp: state.showPkikp });
      return {
        ...st,
        deltaDeg,
        arrivals: arr,
        trace: synthesizeSeismogram(arr),
      };
    });
  }
}

function syncSceneAndUI() {
  const model = computeSeismicModel(state.depthKm);
  recomputeStations();

  if (scene3d) {
    scene3d.setViewMode(state.mode);
    scene3d.updateRays(model, {
      waveDisplay: state.waveDisplay,
      showPkikp: state.showPkikp,
      showReflections: state.showReflections,
    });
    scene3d.updateWavefronts(state.modelTimeSec);
    scene3d.updateStationsAndRings(
      state.stations,
      state.ringCount,
      state.guess,
      state.mysteryResult ? state.mystery.epicenter : null
    );
  }

  // Update floating HUD pills
  const e = model.shadowEdges;
  $("swTimeBadge").textContent =
    "t = " + state.modelTimeSec.toFixed(0) + " s (" + formatMinSec(state.modelTimeSec) + ") | Depth " + state.depthKm + " km";
  $("swShadowBadge").textContent =
    "P shadow: " +
    e.pShadowStartDeg.toFixed(1) +
    " to " +
    e.pkpCausticDeg.toFixed(1) +
    " deg | S shadow: >" +
    e.sShadowStartDeg.toFixed(1) +
    " deg";

  // Update active button states
  document.querySelectorAll("[data-mode]").forEach((b) => {
    b.classList.toggle("active", b.dataset.mode === state.mode);
  });
  document.querySelectorAll("[data-depth]").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.depth) === state.depthKm);
  });
  document.querySelectorAll("[data-wave]").forEach((b) => {
    b.classList.toggle("active", b.dataset.wave === state.waveDisplay);
  });
  document.querySelectorAll("[data-speed]").forEach((b) => {
    b.classList.toggle("active", Number(b.dataset.speed) === state.timeScale);
  });

  const pkikpBtn = $("btnPkikp");
  if (pkikpBtn) {
    pkikpBtn.classList.toggle("active", state.showPkikp);
    pkikpBtn.setAttribute("aria-pressed", String(state.showPkikp));
  }
  const playBtn = $("btnPlay");
  if (playBtn) playBtn.textContent = state.playing ? "Pause" : "Play";

  renderModeCard(model);
  drawSeismograms(model);
  drawTravelTimeCurve(model);

  // Screen-reader live summary
  const sr = $("swLiveRegion");
  if (sr) {
    sr.textContent =
      "Depth " +
      state.depthKm +
      " km. P shadow " +
      e.pShadowStartDeg.toFixed(1) +
      " to " +
      e.pkpCausticDeg.toFixed(1) +
      " degrees. S shadow beyond " +
      e.sShadowStartDeg.toFixed(1) +
      " degrees.";
  }
}

function renderModeCard(model) {
  const host = $("swModeCard");
  if (!host) return;
  const e = model.shadowEdges;

  if (state.mode === "guided") {
    const step = GUIDED_STEPS[state.guidedStep] || GUIDED_STEPS[0];
    host.innerHTML =
      '<div class="sw-section-title">Guided Lab (' +
      step.time +
      ")</div>" +
      "<p><strong>" +
      step.title +
      "</strong></p>" +
      "<p>" +
      step.prompt +
      "</p>" +
      '<p class="sw-muted">' +
      state.calloutText +
      "</p>" +
      '<div class="sw-btn-row" style="margin-top:6px;">' +
      '<button class="sw-btn" id="btnPrevStep" type="button">Prev</button>' +
      '<button class="sw-btn primary" id="btnNextStep" type="button">Next (' +
      (state.guidedStep + 1) +
      "/" +
      GUIDED_STEPS.length +
      ")</button>" +
      "</div>";
    $("btnPrevStep").onclick = () => {
      state.guidedStep = (state.guidedStep - 1 + GUIDED_STEPS.length) % GUIDED_STEPS.length;
      applyGuidedStepCue();
      syncSceneAndUI();
    };
    $("btnNextStep").onclick = () => {
      state.guidedStep = (state.guidedStep + 1) % GUIDED_STEPS.length;
      applyGuidedStepCue();
      syncSceneAndUI();
    };
  } else if (state.mode === "explore") {
    const layer = getLayerInfo(state.selectedLayerId);
    const layerBtns = EARTH_LAYERS.map(
      (l) =>
        '<button class="sw-btn ' +
        (l.id === state.selectedLayerId ? "active" : "") +
        '" data-layer="' +
        l.id +
        '" type="button">' +
        l.name +
        "</button>"
    ).join("");
    const presetOpts = QUAKE_PRESETS.map(
      (p) =>
        '<button class="sw-btn ' +
        (p.id === state.presetId ? "active" : "") +
        '" data-preset="' +
        p.id +
        '" type="button">' +
        p.label +
        "</button>"
    ).join("");

    host.innerHTML =
      '<div class="sw-section-title">Explore Earth Layers & Presets</div>' +
      '<div class="sw-btn-row" style="margin-bottom:5px;">' +
      layerBtns +
      "</div>" +
      "<p><strong>" +
      layer.name +
      " (" +
      layer.state +
      ")</strong>: " +
      layer.depthMinKm +
      " to " +
      layer.depthMaxKm +
      " km | v_P " +
      layer.vpRange +
      " | v_S " +
      layer.vsRange +
      "</p>" +
      '<p class="sw-muted">' +
      layer.summary +
      "</p>" +
      '<p class="sw-muted" style="margin-top:4px;"><strong>Textbook 103-142 note:</strong> ' +
      SW_STRINGS.pDiffNote +
      "</p>" +
      (state.showPkikp
        ? '<p class="sw-muted" style="color:#E8B4D4;"><strong>Inge Lehmann (1936):</strong> ' + SW_STRINGS.pkikpLehmann + "</p>"
        : "") +
      '<div class="sw-section-title" style="margin-top:6px;">Quake Presets & Reflections</div>' +
      '<div class="sw-btn-row">' +
      presetOpts +
      "</div>" +
      '<div class="sw-btn-row" style="margin-top:5px;">' +
      '<button class="sw-btn ' +
      (state.showReflections ? "active" : "") +
      '" id="btnRefl" type="button">PcP / ScS Reflections: ' +
      (state.showReflections ? "ON" : "OFF") +
      "</button></div>";

    host.querySelectorAll("[data-layer]").forEach((b) => {
      b.onclick = () => {
        state.selectedLayerId = b.dataset.layer;
        syncSceneAndUI();
      };
    });
    host.querySelectorAll("[data-preset]").forEach((b) => {
      b.onclick = () => {
        const p = QUAKE_PRESETS.find((x) => x.id === b.dataset.preset);
        if (!p) return;
        state.presetId = p.id;
        state.depthKm = p.depthKm;
        state.epicenter = { lat: p.lat, lon: p.lon };
        state.calloutText = p.note;
        state.modelTimeSec = 0;
        state.playing = true;
        syncSceneAndUI();
      };
    });
    $("btnRefl").onclick = () => {
      state.showReflections = !state.showReflections;
      syncSceneAndUI();
    };
  } else {
    // Mystery Quake Triangulation
    const ringMsg =
      state.ringCount === 1
        ? SW_STRINGS.ringsOne
        : state.ringCount === 2
          ? SW_STRINGS.ringsTwo
          : SW_STRINGS.ringsThree;
    const guessStr = state.guess
      ? "Guess: " + state.guess.lat.toFixed(1) + " deg, " + state.guess.lon.toFixed(1) + " deg"
      : "Click the 3D globe where all 3 rings intersect.";
    const scoreHtml = state.mysteryResult
      ? '<p style="color:#F0E442;"><strong>' +
        state.mysteryResult.rubric +
        "!</strong> Error: " +
        state.mysteryResult.errorKm +
        " km (True: " +
        state.mystery.epicenter.label +
        ")</p>"
      : "";

    host.innerHTML =
      '<div class="sw-section-title">Mystery Quake Triangulation</div>' +
      "<p>" +
      ringMsg +
      "</p>" +
      '<div class="sw-btn-row" style="margin:5px 0;">' +
      '<button class="sw-btn ' + (state.ringCount === 1 ? "active" : "") + '" data-rings="1" type="button">1 Ring</button>' +
      '<button class="sw-btn ' + (state.ringCount === 2 ? "active" : "") + '" data-rings="2" type="button">2 Rings</button>' +
      '<button class="sw-btn ' + (state.ringCount === 3 ? "active" : "") + '" data-rings="3" type="button">3 Rings</button>' +
      "</div>" +
      '<p class="sw-muted">' +
      guessStr +
      "</p>" +
      scoreHtml +
      '<div class="sw-btn-row" style="margin-top:6px;">' +
      '<button class="sw-btn green" id="btnSubmitGuess" type="button">Check Guess</button>' +
      '<button class="sw-btn" id="btnAutoSolve" type="button">Auto-Solve</button>' +
      '<button class="sw-btn" id="btnNewMystery" type="button">New Quake</button>' +
      "</div>";

    host.querySelectorAll("[data-rings]").forEach((b) => {
      b.onclick = () => {
        state.ringCount = Number(b.dataset.rings);
        syncSceneAndUI();
      };
    });
    $("btnSubmitGuess").onclick = () => {
      if (!state.guess) {
        state.calloutText = "Click on the 3D globe first to place your yellow epicenter pin.";
        syncSceneAndUI();
        return;
      }
      state.mysteryResult = scoreMysteryGuess(state.mystery.epicenter, state.guess);
      syncSceneAndUI();
    };
    $("btnAutoSolve").onclick = () => {
      const solved = solveEpicenter(
        state.stations.map((s) => ({ lat: s.lat, lon: s.lon, deltaDeg: s.deltaDeg }))
      );
      if (solved) {
        state.guess = { lat: solved.lat, lon: solved.lon };
        state.mysteryResult = scoreMysteryGuess(state.mystery.epicenter, state.guess);
        if (scene3d) scene3d.focusOnLatLon(solved.lat, solved.lon);
        syncSceneAndUI();
      }
    };
    $("btnNewMystery").onclick = () => {
      state.mysterySeed += 1;
      state.mystery = generateMysteryQuake(state.mysterySeed);
      state.guess = null;
      state.mysteryResult = null;
      state.ringCount = 3;
      if (scene3d) scene3d.focusOnLatLon(state.mystery.epicenter.lat, state.mystery.epicenter.lon);
      syncSceneAndUI();
    };
  }
}

function applyGuidedStepCue() {
  const e = computeSeismicModel(state.depthKm).shadowEdges;
  if (state.guidedStep === 0) state.calloutText = SW_STRINGS.kolaCompare;
  else if (state.guidedStep === 1) state.calloutText = SW_STRINGS.coreLiquid;
  else if (state.guidedStep === 2) state.calloutText = SW_STRINGS.ringsThree;
  else if (state.guidedStep === 3) state.calloutText = SW_STRINGS.mantleSolid;
  else state.calloutText = formatSShadowString(e.sShadowStartDeg);
}

function drawSeismograms(model) {
  const canvas = $("swSeismogramCanvas");
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(280, canvas.clientWidth || 500);
  const h = Math.max(150, canvas.clientHeight || 180);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(0, 0, w, h);

  const padL = 78;
  const padR = 10;
  const padT = 8;
  const padB = 20;
  const plotW = Math.max(120, w - padL - padR);
  const rowH = (h - padT - padB) / 3;
  const maxT = 1600;

  // Vertical time grid
  ctx.strokeStyle = OKABE.grid;
  ctx.lineWidth = 1;
  ctx.font = "600 10px system-ui, sans-serif";
  ctx.fillStyle = OKABE.muted;
  ctx.textAlign = "center";
  for (let t = 0; t <= maxT; t += 400) {
    const x = padL + (t / maxT) * plotW;
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, h - padB);
    ctx.stroke();
    ctx.fillText(t + "s", x, h - 6);
  }

  const shapes = ["●", "■", "▲"];
  const stColors = [OKABE.p, OKABE.s, OKABE.pkp];

  state.stations.forEach((st, idx) => {
    const y0 = padT + idx * rowH;
    const cy = y0 + rowH * 0.54;
    const amp = rowH * 0.34;

    // Row divider
    ctx.strokeStyle = "#1e2c40";
    ctx.beginPath();
    ctx.moveTo(0, y0 + rowH);
    ctx.lineTo(w, y0 + rowH);
    ctx.stroke();

    // Station label (left column)
    ctx.fillStyle = stColors[idx];
    ctx.textAlign = "left";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.fillText(shapes[idx] + " Stn " + st.id, 6, cy - 5);
    ctx.fillStyle = OKABE.muted;
    ctx.font = "600 10px system-ui, sans-serif";
    ctx.fillText(st.deltaDeg.toFixed(1) + " deg", 6, cy + 9);

    // Draw synthetic waveform
    const tr = st.trace;
    if (tr && tr.length) {
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      for (let i = 0; i < tr.length; i++) {
        const x = padL + (i / (tr.length - 1)) * plotW;
        const y = cy - tr[i] * amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }

    // Onset markers
    const arr = st.arrivals;
    const markOnset = (tVal, color, label, dashed) => {
      if (tVal === null || tVal === undefined) return;
      const x = padL + (tVal / maxT) * plotW;
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      if (dashed) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(x, y0 + 4);
      ctx.lineTo(x, y0 + rowH - 4);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = color;
      ctx.font = "700 10px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText(label, x + 3, y0 + 13);
    };

    markOnset(arr.tP, OKABE.p, "P", false);
    markOnset(arr.tS, OKABE.s, "S", true);
    markOnset(arr.tPKP, OKABE.pkp, "PKP", true);
    markOnset(arr.tPKIKP, OKABE.pkikp, "PKIKP", true);

    // Right-side status badge (S-P lag or shadow zone)
    ctx.textAlign = "right";
    ctx.font = "700 10.5px system-ui, sans-serif";
    if (arr.spLagSec !== null) {
      ctx.fillStyle = OKABE.yellow;
      ctx.fillText("S-P: " + arr.spLagSec.toFixed(1) + " s", w - 8, y0 + 14);
    } else if (arr.inSShadow) {
      ctx.fillStyle = OKABE.s;
      ctx.fillText(
        arr.inPShadow ? "P & S SHADOW" : "NO DIRECT S (S SHADOW)",
        w - 8,
        y0 + 14
      );
    }
  });

  // Live playhead
  if (state.modelTimeSec > 0 && state.modelTimeSec <= maxT) {
    const px = padL + (state.modelTimeSec / maxT) * plotW;
    ctx.strokeStyle = "rgba(240, 228, 66, 0.7)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, h - padB);
    ctx.stroke();
  }

  ctx.restore();
}

function drawTravelTimeCurve(model) {
  const canvas = $("swTravelCanvas");
  if (!canvas) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(240, canvas.clientWidth || 380);
  const h = Math.max(150, canvas.clientHeight || 180);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.fillStyle = "#0b1220";
  ctx.fillRect(0, 0, w, h);

  const padL = 42;
  const padR = 12;
  const padT = 10;
  const padB = 24;
  const plotW = Math.max(100, w - padL - padR);
  const plotH = Math.max(80, h - padT - padB);
  const xOf = (deg) => padL + (deg / 180) * plotW;
  const yOf = (sec) => padT + plotH - (sec / 1600) * plotH;

  // Shaded P-shadow zone band
  const e = model.shadowEdges;
  ctx.fillStyle = "rgba(86, 180, 233, 0.12)";
  ctx.fillRect(xOf(e.pShadowStartDeg), padT, xOf(e.pkpCausticDeg) - xOf(e.pShadowStartDeg), plotH);
  // Shaded S-shadow zone band
  ctx.fillStyle = "rgba(230, 159, 0, 0.10)";
  ctx.fillRect(xOf(e.sShadowStartDeg), padT, xOf(180) - xOf(e.sShadowStartDeg), plotH);

  // Grid & axes
  ctx.strokeStyle = OKABE.grid;
  ctx.lineWidth = 1;
  ctx.font = "600 10px system-ui, sans-serif";
  ctx.fillStyle = OKABE.muted;
  ctx.textAlign = "center";
  for (let d = 0; d <= 180; d += 30) {
    const x = xOf(d);
    ctx.beginPath();
    ctx.moveTo(x, padT);
    ctx.lineTo(x, padT + plotH);
    ctx.stroke();
    ctx.fillText(d + "°", x, h - 7);
  }
  ctx.textAlign = "right";
  for (let t = 0; t <= 1600; t += 400) {
    const y = yOf(t);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(padL + plotW, y);
    ctx.stroke();
    ctx.fillText(t + "s", padL - 5, y + 3);
  }

  const plotCurve = (pts, color, dash) => {
    if (!pts || !pts.length) return;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    if (dash) ctx.setLineDash(dash);
    ctx.beginPath();
    pts.forEach((pt, i) => {
      const x = xOf(pt.deltaDeg);
      const y = yOf(pt.timeSec);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.restore();
  };

  plotCurve(model.pEnvelope, OKABE.p, null);
  plotCurve(model.sEnvelope, OKABE.s, [6, 4]);
  plotCurve(model.pkpEnvelope, OKABE.pkp, [3, 3]);
  if (state.showPkikp) plotCurve(model.pkikpEnvelope, OKABE.pkikp, [8, 3, 2, 3]);

  // Plot station S-P vertical bars on the curve
  state.stations.forEach((st, idx) => {
    const x = xOf(st.deltaDeg);
    const arr = st.arrivals;
    if (arr.tP !== null && arr.tS !== null) {
      ctx.strokeStyle = OKABE.yellow;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(x, yOf(arr.tP));
      ctx.lineTo(x, yOf(arr.tS));
      ctx.stroke();
      ctx.fillStyle = OKABE.yellow;
      ctx.font = "700 10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(st.id, x, yOf(arr.tS) - 5);
    }
  });

  // Labels inside plot
  ctx.font = "700 10px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillStyle = OKABE.p;
  ctx.fillText("P", xOf(45), yOf(500) + 12);
  ctx.fillStyle = OKABE.s;
  ctx.fillText("S", xOf(45), yOf(960) - 4);
  ctx.fillStyle = OKABE.pkp;
  ctx.fillText("PKP", xOf(148), yOf(1220) - 6);

  ctx.restore();
}

function drawParticleMotion(nowMs) {
  const canvas = $("swParticleCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const phase = (nowMs * 0.004) % (Math.PI * 2);
  ctx.font = "700 10px system-ui, sans-serif";
  ctx.textBaseline = "middle";

  // Top row: P-wave longitudinal compression ticks
  ctx.fillStyle = OKABE.p;
  ctx.fillText("P (push-pull)", 2, 11);
  for (let i = 0; i < 12; i++) {
    const baseX = 76 + i * 11;
    const dx = 3.2 * Math.sin(i * 0.85 - phase);
    ctx.beginPath();
    ctx.arc(baseX + dx, 11, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bottom row: S-wave transverse shear wiggle
  ctx.fillStyle = OKABE.s;
  ctx.fillText("S (side-side)", 2, 29);
  for (let i = 0; i < 12; i++) {
    const baseX = 76 + i * 11;
    const dy = 4.2 * Math.sin(i * 0.85 - phase);
    ctx.beginPath();
    ctx.arc(baseX, 29 + dy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
}

function animate(nowMs) {
  requestAnimationFrame(animate);
  if (state.vrActive) return;

  const dt = lastFrameMs ? Math.min(0.1, (nowMs - lastFrameMs) / 1000) : 0;
  lastFrameMs = nowMs;

  if (state.playing && state.mode !== "mystery") {
    // 1x = 90 model seconds per real second (~17 s for full globe traversal)
    state.modelTimeSec += dt * 90 * state.timeScale;
    if (state.modelTimeSec > 1650) {
      state.modelTimeSec = 1650;
      state.playing = false;
      const playBtn = $("btnPlay");
      if (playBtn) playBtn.textContent = "Play";
    }
    if (scene3d) scene3d.updateWavefronts(state.modelTimeSec);
    const model = computeSeismicModel(state.depthKm);
    $("swTimeBadge").textContent =
      "t = " + state.modelTimeSec.toFixed(0) + " s (" + formatMinSec(state.modelTimeSec) + ") | Depth " + state.depthKm + " km";
    drawSeismograms(model);
  }

  drawParticleMotion(nowMs);
  if (scene3d) scene3d.render();
}

async function setupVRButton() {
  const vrBtn = $("btnEnterVR");
  if (!vrBtn) return;
  const params = new URLSearchParams(window.location.search);
  const xrSim = params.get("xrsim") === "1";

  let supported = xrSim;
  if (!supported && navigator.xr && typeof navigator.xr.isSessionSupported === "function") {
    try {
      supported = await navigator.xr.isSessionSupported("immersive-vr");
    } catch {
      supported = false;
    }
  }
  if (!supported) return;

  vrBtn.hidden = false;
  const launchVR = async (simMode) => {
    state.vrActive = true;
    const mod = await import("./vr/swv-entry.js");
    await mod.startSeismicVR({
      xrSim: simMode,
      initialState: {
        mode: state.mode,
        depthKm: state.depthKm,
        waveDisplay: state.waveDisplay,
        showPkikp: state.showPkikp,
      },
      onExit: () => {
        state.vrActive = false;
        syncSceneAndUI();
      },
    });
  };

  vrBtn.addEventListener("click", () => launchVR(xrSim));
  if (xrSim) {
    // Auto-launch VR preview mode when ?xrsim=1 is in the URL
    await launchVR(true);
  }
}

function init() {
  const host = $("swViewportHost");
  scene3d = new DesktopSeismicScene(host, {
    onGlobeClick: (ll) => {
      if (state.mode !== "mystery") return;
      state.guess = ll;
      state.mysteryResult = null;
      syncSceneAndUI();
    },
    onLayerClick: (layerId) => {
      state.selectedLayerId = layerId;
      const layer = getLayerInfo(layerId);
      state.calloutText = layer.name + " (" + layer.state + "): " + layer.summary;
      syncSceneAndUI();
    },
  });

  // Bind Mode tabs
  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.mode = btn.dataset.mode;
      if (state.mode === "guided") {
        state.showPkikp = false;
      } else if (state.mode === "explore") {
        state.showPkikp = true;
      } else if (state.mode === "mystery") {
        state.showPkikp = false;
        if (!state.mystery) state.mystery = generateMysteryQuake(state.mysterySeed);
        scene3d.focusOnLatLon(state.mystery.epicenter.lat, state.mystery.epicenter.lon);
      }
      syncSceneAndUI();
    });
  });

  // Bind Focal Depth buttons
  document.querySelectorAll("[data-depth]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.depthKm = Number(btn.dataset.depth);
      const e = computeSeismicModel(state.depthKm).shadowEdges;
      state.calloutText = formatSShadowString(e.sShadowStartDeg);
      syncSceneAndUI();
    });
  });

  // Bind Wave Display buttons
  document.querySelectorAll("[data-wave]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.waveDisplay = btn.dataset.wave;
      syncSceneAndUI();
    });
  });

  // Bind Speed buttons
  document.querySelectorAll("[data-speed]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.timeScale = Number(btn.dataset.speed);
      syncSceneAndUI();
    });
  });

  $("btnPkikp").addEventListener("click", () => {
    state.showPkikp = !state.showPkikp;
    if (state.showPkikp) state.calloutText = SW_STRINGS.pkikpLehmann;
    syncSceneAndUI();
  });

  $("btnTrigger").addEventListener("click", () => {
    state.modelTimeSec = 0;
    state.playing = true;
    syncSceneAndUI();
  });

  $("btnPlay").addEventListener("click", () => {
    state.playing = !state.playing;
    if (state.playing && state.modelTimeSec >= 1650) state.modelTimeSec = 0;
    syncSceneAndUI();
  });

  $("btnReset").addEventListener("click", () => {
    state.playing = false;
    state.modelTimeSec = 0;
    syncSceneAndUI();
  });

  $("btnDrill").addEventListener("click", () => {
    state.calloutText = SW_STRINGS.kolaDrillStop;
    if (scene3d) scene3d.pulseKolaDrill();
    syncSceneAndUI();
  });

  // Help modal
  $("btnHelp").addEventListener("click", () => $("swHelpModal").classList.add("open"));
  $("btnCloseHelp").addEventListener("click", () => $("swHelpModal").classList.remove("open"));
  $("swHelpModal").addEventListener("click", (e) => {
    if (e.target === $("swHelpModal")) $("swHelpModal").classList.remove("open");
  });

  window.addEventListener("resize", () => {
    const model = computeSeismicModel(state.depthKm);
    drawSeismograms(model);
    drawTravelTimeCurve(model);
  });

  // Expose read-only state hook for automated parity & smoke tests
  window.__seismicDesktop = {
    getState: () => {
      const m = computeSeismicModel(state.depthKm);
      return {
        mode: state.mode,
        depthKm: state.depthKm,
        waveDisplay: state.waveDisplay,
        showPkikp: state.showPkikp,
        shadowEdges: m.shadowEdges,
        stations: state.stations.map((s) => ({
          id: s.id,
          deltaDeg: s.deltaDeg,
          tP: s.arrivals.tP,
          tS: s.arrivals.tS,
          spLagSec: s.arrivals.spLagSec,
        })),
        kolaDepthKm: KOLA_DEPTH_KM,
        kolaPercent: Number(KOLA_RADIUS_PERCENT.toFixed(2)),
      };
    },
  };

  syncSceneAndUI();
  requestAnimationFrame(animate);
  setupVRButton();
}

init();
