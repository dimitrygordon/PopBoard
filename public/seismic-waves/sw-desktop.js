// Desktop controller for Sim 1: Seismic Waves & Earth's Interior (Round 2).
// Unspoiled Guided Lab, interactive P/S onset picking in Mystery Quake (student-driven onset picking),
// visual Exit Ticket with "What's confusing?", draggable Explore stations, zero-scroll Explore panel.

import { EARTH_LAYERS, getLayerInfo, KOLA_DEPTH_KM, KOLA_RADIUS_PERCENT } from "./sw-prem.js";
import { computeSeismicModel, arrivalsAtDistance } from "./sw-rays.js";
import {
  angularDistanceDeg,
  spLagToDeltaDeg,
  scoreMysteryGuess,
  QUAKE_PRESETS,
  defaultStationsForMode,
  generateMysteryQuake,
  synthesizeSeismogram,
  applyEpicenterDelta,
} from "./sw-triangulation.js";
import { SW_STRINGS, GUIDED_STEPS, EXIT_TICKET_ITEMS, formatSShadowString } from "./sw-strings.js";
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

function emptyMysteryPicks() {
  return {
    A: { p: null, s: null },
    B: { p: null, s: null },
    C: { p: null, s: null },
  };
}

const state = {
  mode: "guided", // "guided" | "explore" | "mystery"
  depthKm: 10,
  waveDisplay: "both",
  showPkikp: false,
  showReflections: false,
  presetId: "wabash",
  epicenter: { lat: 38.4, lon: -87.6 },
  customStationDeltas: null, // Used when student drags stations in Explore
  stations: [],
  // Guided Lab anti-spoiler state
  guidedStep: 0,
  stepChoice: {},
  stepRevealed: {},
  quakeTriggeredInStep2: false,
  // Explore state
  selectedLayerId: "outer_core",
  showScienceNotes: false,
  drillMessage: "",
  // Playback
  playing: false,
  timeScale: 1,
  modelTimeSec: 0, // Starts at 0 in Guided Lab Step 1 so waves do not spoil Step 2 before trigger
  // Mystery Quake (unspoiled: no pre-drawn rings, student-driven onset picking, interactive P/S picking)
  mysterySeed: 2026,
  mystery: null,
  mysteryPicks: emptyMysteryPicks(),
  mysterySupportMarks: false, // Optional Spec Sec 10 support tier (OFF by default)
  guess: null,
  mysteryResult: null,
  // Exit Ticket
  exitAnswers: {},
  exitSubmitted: false,
  exitConfusing: "",
  exitSelfRating: "",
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

function shouldHideGuidedDataSpoilers() {
  if (state.mode !== "guided") return false;
  if (state.guidedStep === 0 && !state.stepRevealed[0]) return true;
  if (state.guidedStep === 1 && !state.quakeTriggeredInStep2 && !state.stepRevealed[1]) return true;
  return false;
}

function shouldHideShadowSpoilers() {
  if (state.mode !== "guided") return false;
  if (state.guidedStep === 0) return true;
  if (state.guidedStep === 1 && !state.stepRevealed[1]) return true;
  return false;
}

function recomputeStations() {
  if (state.mode === "mystery") {
    if (!state.mystery) state.mystery = generateMysteryQuake(state.mysterySeed);
    state.depthKm = state.mystery.depthKm;
    state.epicenter = { lat: state.mystery.epicenter.lat, lon: state.mystery.epicenter.lon };
    state.stations = state.mystery.stations.map((st) => {
      const arr = arrivalsAtDistance(state.depthKm, st.trueDeltaDeg, { includePkikp: false });
      const pick = state.mysteryPicks[st.id] || { p: null, s: null };
      let pickedLag = null;
      let ringDeltaDeg = null;
      if (pick.p !== null && pick.s !== null && pick.s > pick.p) {
        pickedLag = pick.s - pick.p;
        ringDeltaDeg = spLagToDeltaDeg(pickedLag, state.depthKm);
      }
      return {
        ...st,
        deltaDeg: ringDeltaDeg, // null until student picks P and S!
        pickedLag,
        ringVisible: ringDeltaDeg !== null,
        ringDeltaDeg,
        arrivals: arr,
        trace: synthesizeSeismogram(arr),
      };
    });
  } else {
    const raw = defaultStationsForMode(state.mode, state.epicenter);
    state.stations = raw.map((st, idx) => {
      const deltaDeg =
        state.mode === "explore" && state.customStationDeltas && Number.isFinite(state.customStationDeltas[idx])
          ? state.customStationDeltas[idx]
          : angularDistanceDeg(state.epicenter, st);
      const arr = arrivalsAtDistance(state.depthKm, deltaDeg, { includePkikp: state.showPkikp });
      return {
        ...st,
        deltaDeg,
        ringVisible: false,
        ringDeltaDeg: null,
        arrivals: arr,
        trace: synthesizeSeismogram(arr),
      };
    });
  }
}

function syncSceneAndUI() {
  const model = computeSeismicModel(state.depthKm);
  recomputeStations();
  const hideSpoilers = shouldHideShadowSpoilers();

  if (scene3d) {
    const hideData = shouldHideGuidedDataSpoilers();
    scene3d.setViewMode(state.mode, {
      allowDragInCutaway: state.mode === "explore",
      hideShadowSpoilers: hideSpoilers,
      hideKolaAnswer: state.mode === "guided" && state.guidedStep === 0 && !state.stepRevealed[0] && !state.drillMessage,
      hideStaticRays: hideData && state.modelTimeSec <= 0,
    });
    scene3d.updateRays(model, {
      waveDisplay: state.waveDisplay,
      showPkikp: state.showPkikp,
      showReflections: state.showReflections,
      hideShadowSpoilers: hideSpoilers,
    });
    scene3d.updateWavefronts(state.modelTimeSec);
    scene3d.updateStationsAndRings(
      state.stations,
      state.guess,
      state.mysteryResult ? state.mystery.epicenter : null
    );
  }

  const e = model.shadowEdges;
  $("swTimeBadge").textContent =
    "t = " + state.modelTimeSec.toFixed(0) + " s (" + formatMinSec(state.modelTimeSec) + ") | Depth " + state.depthKm + " km";

  const shadowBadge = $("swShadowBadge");
  if (hideSpoilers) {
    shadowBadge.hidden = true;
    shadowBadge.textContent = "";
  } else {
    shadowBadge.hidden = false;
    shadowBadge.textContent =
      "P shadow: " +
      e.pShadowStartDeg.toFixed(1) +
      "-" +
      e.pkpCausticDeg.toFixed(1) +
      " deg | S shadow: >" +
      e.sShadowStartDeg.toFixed(1) +
      " deg";
  }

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

  const sr = $("swLiveRegion");
  if (sr) {
    sr.textContent = hideSpoilers
      ? "Guided Lab step " + (state.guidedStep + 1) + ". Make a prediction and trigger a quake to observe."
      : "Depth " +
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
    const picked = state.stepChoice[state.guidedStep] || null;
    const revealed = !!state.stepRevealed[state.guidedStep];

    let choicesHtml = "";
    if (step.choices) {
      choicesHtml =
        '<div class="sw-btn-row" style="margin:5px 0;">' +
        step.choices
          .map(
            (c) =>
              '<button class="sw-btn ' +
              (picked === c.id ? "active" : "") +
              '" data-choice="' +
              c.id +
              '" type="button">' +
              c.label +
              "</button>"
          )
          .join("") +
        "</div>";
    }

    let feedbackHtml = "";
    if (revealed) {
      const ok = !step.correctId || picked === step.correctId;
      feedbackHtml =
        '<p class="sw-reveal">' +
        (step.correctId ? (ok ? "<strong>Got It!</strong> " : "<strong>Check evidence:</strong> ") : "") +
        step.revealText +
        "</p>";
    } else if (state.guidedStep === 0 && state.drillMessage) {
      feedbackHtml = '<p class="sw-reveal">' + state.drillMessage + "</p>";
    }

    const actionBtn =
      state.guidedStep === 4
        ? '<button class="sw-btn green" id="btnOpenExit" type="button">Exit Ticket</button>'
        : step.choices && !revealed
          ? '<button class="sw-btn green" id="btnCheckStep" type="button">Check</button>'
          : "";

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
      choicesHtml +
      feedbackHtml +
      '<div class="sw-btn-row" style="margin-top:5px;">' +
      '<button class="sw-btn" id="btnPrevStep" type="button">Prev</button>' +
      actionBtn +
      '<button class="sw-btn primary" id="btnNextStep" type="button">Next (' +
      (state.guidedStep + 1) +
      "/" +
      GUIDED_STEPS.length +
      ")</button>" +
      "</div>";

    host.querySelectorAll("[data-choice]").forEach((b) => {
      b.onclick = () => {
        state.stepChoice[state.guidedStep] = b.dataset.choice;
        syncSceneAndUI();
      };
    });
    if ($("btnCheckStep")) {
      $("btnCheckStep").onclick = () => {
        if (state.guidedStep === 1 && !state.quakeTriggeredInStep2) {
          state.modelTimeSec = 520;
          state.playing = true;
          state.quakeTriggeredInStep2 = true;
        }
        state.stepRevealed[state.guidedStep] = true;
        syncSceneAndUI();
      };
    }
    if ($("btnOpenExit")) {
      $("btnOpenExit").onclick = openExitTicket;
    }
    $("btnPrevStep").onclick = () => {
      state.guidedStep = (state.guidedStep - 1 + GUIDED_STEPS.length) % GUIDED_STEPS.length;
      syncSceneAndUI();
    };
    $("btnNextStep").onclick = () => {
      state.guidedStep = (state.guidedStep + 1) % GUIDED_STEPS.length;
      syncSceneAndUI();
    };
  } else if (state.mode === "explore") {
    // Compact zero-scroll Explore card fitting cleanly on BOTH 1280x800 and 1366x768!
    const layer = getLayerInfo(state.selectedLayerId);
    const layerBtns = EARTH_LAYERS.map(
      (l) =>
        '<button class="sw-btn sw-compact-btn ' +
        (l.id === state.selectedLayerId ? "active" : "") +
        '" data-layer="' +
        l.id +
        '" type="button">' +
        l.name.replace("Outer ", "O.").replace("Inner ", "I.") +
        "</button>"
    ).join("");
    const presetBtns = QUAKE_PRESETS.map(
      (p) =>
        '<button class="sw-btn sw-compact-btn ' +
        (p.id === state.presetId ? "active" : "") +
        '" data-preset="' +
        p.id +
        '" type="button">' +
        p.label.replace(" Deep Focus", "").replace(" Deep Slab", "").replace(" Trench", "") +
        "</button>"
    ).join("");

    const notesBlock = state.showScienceNotes
      ? '<p class="sw-muted sw-tight"><strong>P_diff:</strong> ' +
        SW_STRINGS.pDiffNote +
        "</p>" +
        '<p class="sw-muted sw-tight"><strong>SKS:</strong> ' +
        SW_STRINGS.sksNote +
        "</p>" +
        '<p class="sw-muted sw-tight"><strong>Rule:</strong> ' +
        SW_STRINGS.regionalRule +
        "</p>"
      : '<p class="sw-muted sw-tight">' +
        layer.summary +
        "</p>" +
        '<p class="sw-muted sw-tight"><strong>Notes:</strong> ' +
        SW_STRINGS.sksNote +
        " " +
        SW_STRINGS.regionalRule +
        "</p>";

    host.innerHTML =
      '<div class="sw-section-title">Explore Layers (Drag pins A/B/C on globe)</div>' +
      '<div class="sw-btn-row" style="margin-bottom:4px;">' +
      layerBtns +
      "</div>" +
      '<p class="sw-tight"><strong>' +
      layer.name +
      " (" +
      layer.state +
      ")</strong>: " +
      layer.depthMinKm +
      "-" +
      layer.depthMaxKm +
      " km | v_P " +
      layer.vpRange +
      " | v_S " +
      layer.vsRange +
      "</p>" +
      notesBlock +
      '<div class="sw-section-title" style="margin-top:4px;">Presets &amp; Phases</div>' +
      '<div class="sw-btn-row">' +
      presetBtns +
      "</div>" +
      '<div class="sw-btn-row" style="margin-top:4px;">' +
      '<button class="sw-btn sw-compact-btn ' +
      (state.showReflections ? "active" : "") +
      '" id="btnRefl" type="button">PcP/ScS: ' +
      (state.showReflections ? "ON" : "OFF") +
      "</button>" +
      '<button class="sw-btn sw-compact-btn ' +
      (state.showScienceNotes ? "active" : "") +
      '" id="btnNotes" type="button">P_diff/SKS Notes</button>' +
      "</div>";

    host.querySelectorAll("[data-layer]").forEach((b) => {
      b.onclick = () => {
        state.selectedLayerId = b.dataset.layer;
        state.showScienceNotes = false;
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
        state.customStationDeltas = null;
        state.modelTimeSec = 520;
        state.playing = true;
        syncSceneAndUI();
      };
    });
    $("btnRefl").onclick = () => {
      state.showReflections = !state.showReflections;
      syncSceneAndUI();
    };
    $("btnNotes").onclick = () => {
      state.showScienceNotes = !state.showScienceNotes;
      syncSceneAndUI();
    };
  } else {
    // Unspoiled Mystery Quake: student-driven onset picking, interactive P/S onset picking drives rings!
    const drawnCount = state.stations.filter((s) => s.ringVisible).length;
    const ringMsg =
      drawnCount === 0
        ? "Click each seismogram below (P first, then S) to measure S-P lag and draw its distance ring."
        : drawnCount === 1
          ? SW_STRINGS.ringsOne
          : drawnCount === 2
            ? SW_STRINGS.ringsTwo
            : SW_STRINGS.ringsThree;

    const pickStatus = state.stations
      .map((s) => {
        const pk = state.mysteryPicks[s.id];
        const pStr = pk.p !== null ? "P=" + pk.p.toFixed(0) + "s" : "P:?";
        const sStr = pk.s !== null ? "S=" + pk.s.toFixed(0) + "s" : "S:?";
        return s.id + ": " + pStr + " " + sStr;
      })
      .join(" | ");

    const guessStr = state.guess
      ? "Pin: " + state.guess.lat.toFixed(1) + "°, " + state.guess.lon.toFixed(1) + "°"
      : "Click the 3D globe where your 3 rings intersect.";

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
      '<div class="sw-section-title">Mystery Quake (' +
      drawnCount +
      "/3 Rings)</div>" +
      "<p>" +
      ringMsg +
      "</p>" +
      '<p class="sw-muted">' +
      pickStatus +
      "</p>" +
      '<p class="sw-muted">' +
      guessStr +
      "</p>" +
      scoreHtml +
      '<div class="sw-btn-row" style="margin-top:5px;">' +
      '<button class="sw-btn green" id="btnSubmitGuess" type="button">Check Guess</button>' +
      '<button class="sw-btn" id="btnClearPicks" type="button">Clear Picks</button>' +
      '<button class="sw-btn" id="btnNewMystery" type="button">New Quake</button>' +
      "</div>" +
      '<div class="sw-btn-row" style="margin-top:4px;">' +
      '<button class="sw-btn sw-compact-btn ' +
      (state.mysterySupportMarks ? "active" : "") +
      '" id="btnSupportMarks" type="button">Support Hint: ' +
      (state.mysterySupportMarks ? "ON" : "OFF") +
      "</button>" +
      '<button class="sw-btn sw-compact-btn" id="btnExitFromMystery" type="button">Exit Ticket</button>' +
      "</div>";

    $("btnSubmitGuess").onclick = () => {
      if (!state.guess) return;
      state.mysteryResult = scoreMysteryGuess(state.mystery.epicenter, state.guess);
      syncSceneAndUI();
    };
    $("btnClearPicks").onclick = () => {
      state.mysteryPicks = emptyMysteryPicks();
      state.guess = null;
      state.mysteryResult = null;
      syncSceneAndUI();
    };
    $("btnNewMystery").onclick = () => {
      state.mysterySeed += 1;
      state.mystery = generateMysteryQuake(state.mysterySeed);
      state.mysteryPicks = emptyMysteryPicks();
      state.guess = null;
      state.mysteryResult = null;
      // Do NOT rotate globe to face the hidden epicenter!
      if (scene3d) scene3d.resetNeutralGlobeView();
      syncSceneAndUI();
    };
    $("btnSupportMarks").onclick = () => {
      state.mysterySupportMarks = !state.mysterySupportMarks;
      syncSceneAndUI();
    };
    $("btnExitFromMystery").onclick = openExitTicket;
  }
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
  const isMystery = state.mode === "mystery";
  const hideSpoilers = shouldHideShadowSpoilers();

  state.stations.forEach((st, idx) => {
    const y0 = padT + idx * rowH;
    const cy = y0 + rowH * 0.54;
    const amp = rowH * 0.34;

    ctx.strokeStyle = "#1e2c40";
    ctx.beginPath();
    ctx.moveTo(0, y0 + rowH);
    ctx.lineTo(w, y0 + rowH);
    ctx.stroke();

    ctx.fillStyle = stColors[idx];
    ctx.textAlign = "left";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.fillText(shapes[idx] + " Stn " + st.id, 6, cy - 5);
    ctx.fillStyle = OKABE.muted;
    ctx.font = "600 10px system-ui, sans-serif";
    // Hide distance in Mystery mode until student picks both P & S!
    const hideGuidedSeis = shouldHideGuidedDataSpoilers();
    const distLabel =
      (isMystery && !st.ringVisible) || hideGuidedSeis
        ? "? deg"
        : Number.isFinite(st.deltaDeg)
          ? st.deltaDeg.toFixed(1) + " deg"
          : "? deg";
    ctx.fillText(distLabel, 6, cy + 9);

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

    const arr = st.arrivals;
    if (isMystery) {
      const pk = state.mysteryPicks[st.id];
      if (state.mysterySupportMarks) {
        markOnset(arr.tP, "rgba(86,180,233,0.45)", "P?", false);
        markOnset(arr.tS, "rgba(230,159,0,0.45)", "S?", true);
      }
      markOnset(pk.p, OKABE.p, "P", false);
      markOnset(pk.s, OKABE.s, "S", true);
    } else if (!hideGuidedSeis) {
      markOnset(arr.tP, OKABE.p, "P", false);
      markOnset(arr.tS, OKABE.s, "S", true);
      markOnset(arr.tPKP, OKABE.pkp, "PKP", true);
      markOnset(arr.tPKIKP, OKABE.pkikp, "PKIKP", true);
    }

    ctx.textAlign = "right";
    ctx.font = "700 10.5px system-ui, sans-serif";
    if (isMystery) {
      if (st.pickedLag !== null) {
        ctx.fillStyle = OKABE.yellow;
        ctx.fillText("S-P: " + st.pickedLag.toFixed(1) + " s", w - 8, y0 + 14);
      } else {
        ctx.fillStyle = OKABE.muted;
        ctx.fillText("Click P then S", w - 8, y0 + 14);
      }
    } else if (hideGuidedSeis) {
      ctx.fillStyle = OKABE.muted;
      ctx.fillText("Trigger Quake to observe", w - 8, y0 + 14);
    } else if (arr.spLagSec !== null) {
      ctx.fillStyle = OKABE.yellow;
      ctx.fillText("S-P: " + arr.spLagSec.toFixed(1) + " s", w - 8, y0 + 14);
    } else if (arr.inSShadow && !hideSpoilers) {
      ctx.fillStyle = OKABE.s;
      ctx.fillText(arr.inPShadow ? "P & S SHADOW" : "NO DIRECT S", w - 8, y0 + 14);
    }
  });

  if (state.modelTimeSec > 0 && state.modelTimeSec <= maxT && !isMystery) {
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

  const hideSpoilers = shouldHideShadowSpoilers();
  const e = model.shadowEdges;
  if (!hideSpoilers) {
    ctx.fillStyle = "rgba(86, 180, 233, 0.12)";
    ctx.fillRect(xOf(e.pShadowStartDeg), padT, xOf(e.pkpCausticDeg) - xOf(e.pShadowStartDeg), plotH);
    ctx.fillStyle = "rgba(230, 159, 0, 0.10)";
    ctx.fillRect(xOf(e.sShadowStartDeg), padT, xOf(180) - xOf(e.sShadowStartDeg), plotH);
  }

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

  // Guided Steps 1-2 before observation: keep the travel-time chart neutral (axes only).
  const hideCurveData = shouldHideGuidedDataSpoilers();
  if (!hideCurveData) {
    plotCurve(model.pEnvelope, OKABE.p, null);
    plotCurve(model.sEnvelope, OKABE.s, [6, 4]);
    plotCurve(model.pkpEnvelope, OKABE.pkp, [3, 3]);
    if (state.showPkikp) plotCurve(model.pkikpEnvelope, OKABE.pkikp, [8, 3, 2, 3]);
  }

  // Plot station S-P bars ONLY when not hidden in Mystery mode
  const isMystery = state.mode === "mystery";
  state.stations.forEach((st) => {
    if (hideCurveData) return;
    if (isMystery && !st.ringVisible) return;
    if (!Number.isFinite(st.deltaDeg)) return;
    const x = xOf(st.deltaDeg);
    const arr = isMystery ? arrivalsAtDistance(state.depthKm, st.deltaDeg) : st.arrivals;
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

  if (hideCurveData) {
    ctx.font = "600 12px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = OKABE.muted;
    ctx.fillText("Trigger Quake to plot travel times", padL + plotW / 2, padT + plotH / 2);
    ctx.restore();
    return;
  }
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
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = 212;
  const h = 40;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
  }
  const ctx = canvas.getContext("2d");
  ctx.save();
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const phase = (nowMs * 0.004) % (Math.PI * 2);
  ctx.font = "700 10px system-ui, sans-serif";
  ctx.textBaseline = "middle";

  ctx.fillStyle = OKABE.p;
  ctx.fillText("P (push-pull)", 2, 11);
  for (let i = 0; i < 12; i++) {
    const baseX = 76 + i * 11;
    const dx = 3.2 * Math.sin(i * 0.85 - phase);
    ctx.beginPath();
    ctx.arc(baseX + dx, 11, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.fillStyle = OKABE.s;
  ctx.fillText("S (side-side)", 2, 29);
  for (let i = 0; i < 12; i++) {
    const baseX = 76 + i * 11;
    const dy = 4.2 * Math.sin(i * 0.85 - phase);
    ctx.beginPath();
    ctx.arc(baseX, 29 + dy, 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function exitVisualSvg(kind) {
  if (kind === "s_stop") {
    return '<svg viewBox="-6 -4 152 96" width="140" height="88" style="flex:0 0 140px;overflow:visible;" aria-hidden="true"><circle cx="70" cy="44" r="38" fill="#b67647" stroke="#94a3b8" stroke-width="2.5"/><circle cx="70" cy="44" r="21" fill="#e09519" stroke="#0f172a" stroke-width="1.5"/><circle cx="70" cy="44" r="8" fill="#f0e442"/><path d="M70 6 Q36 28 49 44" fill="none" stroke="#e69f00" stroke-width="3" stroke-dasharray="5 3"/><line x1="45" y1="40" x2="53" y2="48" stroke="#fef08a" stroke-width="2.5"/><line x1="53" y1="40" x2="45" y2="48" stroke="#fef08a" stroke-width="2.5"/><path d="M70 6 Q92 34 76 80" fill="none" stroke="#56b4e9" stroke-width="2.5"/><text x="4" y="14" fill="#e69f00" font-size="11" font-weight="700">S stops</text><text x="136" y="14" text-anchor="end" fill="#56b4e9" font-size="11" font-weight="700">P bends</text><text x="70" y="88" text-anchor="middle" fill="#fde68a" font-size="10" font-weight="700">2,891 km</text></svg>';
  }
  if (kind === "rings") {
    return '<svg viewBox="-4 -4 148 96" width="140" height="88" style="flex:0 0 140px;overflow:visible;" aria-hidden="true"><rect x="-4" y="-4" width="148" height="96" rx="6" fill="#0f2340"/><circle cx="48" cy="42" r="26" fill="none" stroke="#56b4e9" stroke-width="2.5"/><circle cx="84" cy="36" r="26" fill="none" stroke="#e69f00" stroke-width="2.5" stroke-dasharray="5 3"/><circle cx="70" cy="58" r="24" fill="none" stroke="#009e73" stroke-width="2.5" stroke-dasharray="2 3"/><circle cx="67" cy="40" r="4.5" fill="#f0e442"/><text x="14" y="16" fill="#56b4e9" font-size="12" font-weight="700">A</text><text x="112" y="16" fill="#e69f00" font-size="12" font-weight="700">B</text><text x="104" y="86" fill="#009e73" font-size="12" font-weight="700">C</text></svg>';
  }
  return '<svg viewBox="0 0 140 88" width="140" height="88" style="flex:0 0 140px;" aria-hidden="true"><path d="M10 22 Q70 6 130 22 L130 82 L10 82 Z" fill="#b67647"/><path d="M10 22 Q70 6 130 22" fill="none" stroke="#94a3b8" stroke-width="5"/><line x1="70" y1="12" x2="70" y2="20" stroke="#f0e442" stroke-width="4"/><text x="70" y="42" text-anchor="middle" fill="#f8fafc" font-size="11" font-weight="700">Kola: 12.262 km</text><text x="70" y="58" text-anchor="middle" fill="#fde68a" font-size="10" font-weight="600">(0.19% of 6,371 km R)</text></svg>';
}

function renderExitTicket() {
  const body = $("swExitBody");
  if (!body) return;
  const itemsHtml = EXIT_TICKET_ITEMS.map((item, idx) => {
    const picked = state.exitAnswers[item.id] || "";
    const btns = item.choices
      .map(
        (c) =>
          '<button class="sw-btn ' +
          (picked === c.id ? "active" : "") +
          '" data-exit-q="' +
          item.id +
          '" data-exit-a="' +
          c.id +
          '" type="button">' +
          c.label +
          "</button>"
      )
      .join("");
    return (
      '<div class="sw-exit-item">' +
      '<div class="sw-exit-row">' +
      exitVisualSvg(item.visual) +
      "<div><strong>" +
      (idx + 1) +
      ". " +
      item.question +
      "</strong></div></div>" +
      '<div class="sw-btn-row" style="margin-top:5px;">' +
      btns +
      "</div></div>"
    );
  }).join("");

  let scoreBanner = "";
  if (state.exitSubmitted) {
    const correct = EXIT_TICKET_ITEMS.filter((it) => state.exitAnswers[it.id] === it.correctId).length;
    const rubric = correct === 3 ? "Got It" : correct === 2 ? "Getting There" : "Got Stuck";
    const rings = state.mystery && state.mystery.stations
      ? state.mystery.stations.filter((s) => s.pickedLag !== null && s.pickedLag !== undefined).length
      : 0;
    scoreBanner =
      '<div id="swCompletionCard" style="margin-top:12px;padding:12px 14px;border-radius:10px;background:#131B26;border:2px solid #E6A82E;color:#F4EFE6;">' +
      '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
      '<strong style="color:#E6A82E;font-size:15px;">Completion Card</strong>' +
      '<span style="background:#E6A82E;color:#0B1018;font-weight:700;padding:3px 10px;border-radius:6px;font-size:13px;">Show teacher</span>' +
      "</div>" +
      '<div style="font-size:14px;line-height:1.5;">' +
      "<div><strong>Exit Ticket:</strong> " + correct + "/3 (" + rubric + ")</div>" +
      "<div><strong>Guided Step Reached:</strong> " + Math.min(5, (state.guidedStep || 0) + 1) + "/5</div>" +
      "<div><strong>Mystery Rings:</strong> " + rings + "/3</div>" +
      "<div><strong>Self-Rating:</strong> " + (state.exitSelfRating || "Not selected") + "</div>" +
      "</div></div>";
  }

  body.innerHTML =
    itemsHtml +
    "<label class=\"sw-section-title\" for=\"swConfusingInput\" style=\"display:block;margin-top:8px;\">What's confusing?</label>" +
    '<input id="swConfusingInput" class="sw-input" type="text" placeholder="Write one question or anything still confusing..." value="' +
    (state.exitConfusing || "").replace(/"/g, "&quot;") +
    '" />' +
    '<div class="sw-section-title" style="margin-top:8px;">Self-Check Rubric</div>' +
    '<div class="sw-btn-row">' +
    ["Got It", "Getting There", "Got Stuck"]
      .map(
        (r) =>
          '<button class="sw-btn ' +
          (state.exitSelfRating === r ? "active" : "") +
          '" data-self-rating="' +
          r +
          '" type="button">' +
          r +
          "</button>"
      )
      .join("") +
    "</div>" +
    '<div class="sw-btn-row" style="margin-top:10px;">' +
    '<button class="sw-btn sw-btn-primary" id="swExitSubmitBtn" type="button">Submit Exit Ticket</button>' +
    '<button class="sw-btn" id="swExitResetBtn" type="button">Reset</button>' +
    "</div>" +
    scoreBanner;

  body.querySelectorAll("[data-exit-q]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.exitAnswers[btn.dataset.exitQ] = btn.dataset.exitA;
      renderExitTicket();
    });
  });
  body.querySelectorAll("[data-self-rating]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.exitSelfRating = btn.dataset.selfRating;
      renderExitTicket();
    });
  });
  const inp = body.querySelector("#swConfusingInput");
  if (inp) {
    inp.addEventListener("input", () => {
      state.exitConfusing = inp.value;
    });
  }
  const subBtn = body.querySelector("#swExitSubmitBtn");
  if (subBtn) {
    subBtn.addEventListener("click", () => {
      state.exitSubmitted = true;
      renderExitTicket();
    });
  }
  const rstBtn = body.querySelector("#swExitResetBtn");
  if (rstBtn) {
    rstBtn.addEventListener("click", () => {
      state.exitAnswers = {};
      state.exitSelfRating = null;
      state.exitConfusing = "";
      state.exitSubmitted = false;
      renderExitTicket();
    });
  }
}

function openExitTicket() {
  renderExitTicket();
  const m = $("swExitModal");
  if (m) m.classList.add("open");
}

function setMode(mode) {
  state.mode = mode;
  if (mode === "guided") {
    state.showPkikp = false;
    state.playing = false;
    if (state.guidedStep === 0) state.modelTimeSec = 0;
  } else if (mode === "explore") {
    state.showPkikp = true;
    state.playing = true;
    if (state.modelTimeSec < 30) state.modelTimeSec = 120;
  } else if (mode === "mystery") {
    state.showPkikp = false;
    if (!state.mystery) state.mystery = generateMysteryQuake(state.mysterySeed);
    state.playing = false;
    if (scene3d) scene3d.resetNeutralGlobeView();
  }
  syncSceneAndUI();
}

function triggerQuake() {
  state.modelTimeSec = 1;
  state.playing = true;
  if (state.mode === "guided" && state.guidedStep === 1) {
    state.quakeTriggeredInStep2 = true;
  }
  syncSceneAndUI();
}

async function launchVR(xrSim = false) {
  if (state.vrActive) return;
  state.vrActive = true;
  const params = new URLSearchParams(window.location.search);
  const calm = params.get("calm") === "1";
  try {
    const mod = await import("./vr/swv-entry.js");
    await mod.startSeismicVR({
      xrSim,
      calm,
      initialState: {
        mode: state.mode,
        depthKm: state.depthKm,
        waveDisplay: state.waveDisplay,
        showPkikp: state.showPkikp,
      },
      onExit: () => {
        state.vrActive = false;
      },
    });
  } catch (err) {
    state.vrActive = false;
    console.error("VR launch error:", err);
  }
}

function init() {
  const host = $("swViewportHost");
  if (host) {
    scene3d = new DesktopSeismicScene(host, {
      onGlobeClick: (latLon) => {
        if (state.mode === "mystery") {
          state.guess = latLon;
          syncSceneAndUI();
        }
      },
      onLayerClick: (layerId) => {
        state.selectedLayerId = layerId;
        syncSceneAndUI();
      },
      onStationDrag: (idx, deltaDeg) => {
        if (state.mode !== "explore") return;
        if (!state.customStationDeltas) {
          state.customStationDeltas = state.stations.map((s) => s.deltaDeg || 30);
        }
        state.customStationDeltas[idx] = Math.max(5, Math.min(175, deltaDeg));
        syncSceneAndUI();
      },
      onEpicenterDrag: (dLon, dLat) => {
        if (state.mode !== "explore") return;
        state.epicenter = applyEpicenterDelta(state.epicenter, dLon, dLat);
        state.customStationDeltas = null;
        syncSceneAndUI();
      },
    });
  }

  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  });
  document.querySelectorAll("[data-depth]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.depthKm = Number(btn.dataset.depth);
      syncSceneAndUI();
    });
  });
  document.querySelectorAll("[data-wave]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.waveDisplay = btn.dataset.wave;
      syncSceneAndUI();
    });
  });
  document.querySelectorAll("[data-speed]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.timeScale = Number(btn.dataset.speed);
      syncSceneAndUI();
    });
  });

  const pkikpBtn = $("btnPkikp");
  if (pkikpBtn) {
    pkikpBtn.addEventListener("click", () => {
      state.showPkikp = !state.showPkikp;
      syncSceneAndUI();
    });
  }
  const triggerBtn = $("btnTrigger");
  if (triggerBtn) triggerBtn.addEventListener("click", triggerQuake);

  const playBtn = $("btnPlay");
  if (playBtn) {
    playBtn.addEventListener("click", () => {
      state.playing = !state.playing;
      syncSceneAndUI();
    });
  }
  const resetBtn = $("btnReset");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      state.modelTimeSec = 0;
      state.playing = false;
      syncSceneAndUI();
    });
  }
  const drillBtn = $("btnDrill");
  if (drillBtn) {
    drillBtn.addEventListener("click", () => {
      state.drillMessage =
        "Kola Superdeep Borehole stopped at " +
        KOLA_DEPTH_KM.toFixed(3) +
        " km (" +
        KOLA_RADIUS_PERCENT.toFixed(2) +
        "% of Earth's radius) at 180 C.";
      if (scene3d) scene3d.pulseKolaDrill();
      syncSceneAndUI();
    });
  }

  // Help & Exit Ticket modals
  const helpBtn = $("btnHelp");
  const helpModal = $("swHelpModal");
  const closeHelp = $("btnCloseHelp");
  if (helpBtn && helpModal) {
    helpBtn.addEventListener("click", () => helpModal.classList.add("open"));
  }
  if (closeHelp && helpModal) {
    closeHelp.addEventListener("click", () => helpModal.classList.remove("open"));
  }
  if (helpModal) {
    helpModal.addEventListener("click", (ev) => {
      if (ev.target === helpModal) helpModal.classList.remove("open");
    });
  }
  const exitModal = $("swExitModal");
  if (exitModal) {
    exitModal.addEventListener("click", (ev) => {
      if (ev.target === exitModal) exitModal.classList.remove("open");
    });
  }

  // Interactive P & S onset clicking on Mystery Quake seismograms (1 s snap tolerance)
  const seisCanvas = $("swSeismogramCanvas");
  if (seisCanvas) {
    seisCanvas.addEventListener("click", (ev) => {
      if (state.mode !== "mystery") return;
      const rect = seisCanvas.getBoundingClientRect();
      const x = ev.clientX - rect.left;
      const y = ev.clientY - rect.top;
      const padL = 78;
      const padR = 10;
      const padT = 8;
      const padB = 20;
      const plotW = Math.max(120, rect.width - padL - padR);
      const rowH = (rect.height - padT - padB) / 3;
      const idx = Math.floor((y - padT) / rowH);
      if (idx < 0 || idx > 2) return;
      const st = state.stations[idx];
      if (!st) return;
      let t = Math.max(0, Math.min(1600, ((x - padL) / plotW) * 1600));
      const pick = state.mysteryPicks[st.id] || { p: null, s: null };
      // Preserve truthful student pick times (no silent snapping to exact true onset)
      if (pick.p === null || (pick.p !== null && pick.s !== null)) {
        pick.p = t;
        pick.s = null;
      } else if (t > pick.p) {
        pick.s = t;
      } else {
        pick.p = t;
        pick.s = null;
      }
      state.mysteryPicks[st.id] = pick;
      syncSceneAndUI();
    });
  }

  // WebXR button & ?xrsim=1 preview auto-launch
  const vrBtn = $("btnEnterVR");
  const params = new URLSearchParams(window.location.search);
  const xrSim = params.get("xrsim") === "1";
  if (vrBtn) {
    vrBtn.addEventListener("click", () => launchVR(xrSim));
    if (xrSim) {
      vrBtn.hidden = false;
    } else if (navigator.xr && typeof navigator.xr.isSessionSupported === "function") {
      navigator.xr
        .isSessionSupported("immersive-vr")
        .then((ok) => {
          if (ok) vrBtn.hidden = false;
        })
        .catch(() => {});
    }
  }

  syncSceneAndUI();

  if (typeof window !== "undefined") {
    window.__SW_DEBUG = {
      state,
      setMode,
      triggerQuake,
      syncSceneAndUI,
      openExitTicket,
      dragEpicenter: (dLon, dLat) => {
        if (state.mode !== 'explore') return;
        state.epicenter = applyEpicenterDelta(state.epicenter, dLon, dLat);
        state.customStationDeltas = null;
        syncSceneAndUI();
      },
    };
  }

  if (xrSim) {
    launchVR(true);
  }

  function frame(nowMs) {
    const dt = lastFrameMs ? Math.min(0.05, (nowMs - lastFrameMs) / 1000) : 0;
    lastFrameMs = nowMs;
    if (!state.vrActive) {
      if (state.playing) {
        state.modelTimeSec += dt * 45 * state.timeScale;
        if (state.modelTimeSec > 1600) state.modelTimeSec = 0;
        if (scene3d) scene3d.updateWavefronts(state.modelTimeSec);
        const tb = $("swTimeBadge");
        if (tb) {
          tb.textContent =
            "t = " +
            state.modelTimeSec.toFixed(0) +
            " s (" +
            formatMinSec(state.modelTimeSec) +
            ") | Depth " +
            state.depthKm +
            " km";
        }
        drawSeismograms(computeSeismicModel(state.depthKm));
      }
      if (scene3d) scene3d.render();
      drawParticleMotion(nowMs);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
