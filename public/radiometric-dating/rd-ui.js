// Rock Clock Lab desktop and mobile controller.
import {
  CLOCKS,
  SPECIMENS,
  DEEP_TIME_LAYERS,
  SUPERPOSITION_NOTE,
  TIMELINE_MARKS,
  aboutNotes,
  createLattice,
  resetLattice,
  stepLattice,
  latticeCounts,
  decayCurve,
  measureSpecimen,
  formatAge,
  formatRatio,
  formatPercent,
  formulaSteps,
} from "./rd-physics.js";

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);
const reduceMotion = () => window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const state = {
  mode: "sandbox",
  clockId: "C14",
  specClockId: "C14",
  specimenId: "mammoth",
  playing: false,
  halfLives: 0,
  lastTs: 0,
  n0: 400,
  compare: false,
  seed: 14,
  lattice: createLattice(400, "C14", 14),
  compareLattice: createLattice(50, "C14", 21),
  trace: [{ halfLives: 0, remaining: 1 }],
  compareTrace: [{ halfLives: 0, remaining: 1 }],
  measurement: null,
  dated: {},
  scanning: false,
  scanned: false,
};

function isMobile() {
  return window.matchMedia("(max-width: 900px)").matches;
}

function setMode(mode) {
  state.mode = mode;
  $("sandboxPanel").hidden = mode !== "sandbox";
  $("mysteryPanel").hidden = mode !== "mystery";
  $("wallPanel").hidden = isMobile() ? mode !== "wall" : false;
  for (const btn of document.querySelectorAll(".rd-tabs [data-mode]")) {
    btn.setAttribute("aria-selected", btn.dataset.mode === mode ? "true" : "false");
  }
  if (mode === "mystery") renderMystery(false);
  resizeCanvases();
  drawWall();
}

function setClock(clockId) {
  state.clockId = clockId;
  state.halfLives = 0;
  state.playing = false;
  $("playBtn").textContent = "Play";
  $("timeSlider").value = "0";
  rebuildLattices();
  for (const btn of document.querySelectorAll("[data-clock]")) {
    btn.setAttribute("aria-pressed", btn.dataset.clock === clockId ? "true" : "false");
  }
  paintSandbox();
}

function setSpecClock(clockId) {
  state.specClockId = clockId;
  state.scanned = false;
  for (const btn of document.querySelectorAll("[data-spec-clock]")) {
    btn.setAttribute("aria-pressed", btn.dataset.specClock === clockId ? "true" : "false");
  }
  renderMystery(false);
}

function setSpecimen(id) {
  state.specimenId = id;
  state.scanned = false;
  renderMystery(false);
}

function cycleSpecimen(dir) {
  const ids = SPECIMENS.map((s) => s.id);
  const i = Math.max(0, ids.indexOf(state.specimenId));
  setSpecimen(ids[(i + dir + ids.length) % ids.length]);
  if (state.mode !== "mystery") setMode("mystery");
}

function rebuildLattices() {
  state.lattice = createLattice(state.n0, state.clockId, state.seed);
  state.compareLattice = createLattice(state.n0 === 50 ? 400 : 50, state.clockId, state.seed + 7);
  state.trace = [{ halfLives: 0, remaining: 1 }];
  state.compareTrace = [{ halfLives: 0, remaining: 1 }];
}

function syncLattice(lattice, halfLives) {
  const clock = CLOCKS[state.clockId];
  const targetYr = halfLives * clock.halfLifeYr;
  if (targetYr + 1e-9 < lattice.elapsedYr) resetLattice(lattice, lattice.seed);
  const dt = targetYr - lattice.elapsedYr;
  if (dt > 0) stepLattice(lattice, dt, performance.now());
}

function paintSandbox() {
  syncLattice(state.lattice, state.halfLives);
  syncLattice(state.compareLattice, state.halfLives);
  const counts = latticeCounts(state.lattice);
  const clock = CLOCKS[state.clockId];
  $("timeLabel").textContent = state.halfLives.toFixed(2) + " half-lives";
  const sLead = $("sandboxLead");
  if (sLead && state.halfLives > 0.05) {
    sLead.textContent = "Each atom flips on its own. A small sample looks noisy. A large sample follows N = N_0 e^(-lambda t).";
  }
  $("conserveReadout").textContent = counts.parent + " / " + counts.daughter + " / " + counts.total + " (100% conserved)";
  $("expectReadout").textContent = counts.expected.toFixed(4);
  $("mcReadout").textContent = counts.remaining.toFixed(4);
  $("sandboxFormula").textContent = clock.decayLabel;
  const last = state.trace[state.trace.length - 1];
  if (!last || Math.abs(last.halfLives - state.halfLives) > 0.001) {
    state.trace.push({ halfLives: state.halfLives, remaining: counts.remaining });
    state.compareTrace.push({ halfLives: state.halfLives, remaining: latticeCounts(state.compareLattice).remaining });
  }
  $("kBar").hidden = clock.id !== "K40";
  if (clock.id === "K40") {
    $("kParentBar").style.width = ((counts.parent / counts.total) * 100).toFixed(1) + "%";
    $("kArBar").style.width = ((counts.ar / counts.total) * 100).toFixed(1) + "%";
    $("kCaBar").style.width = ((counts.ca / counts.total) * 100).toFixed(1) + "%";
  }
  drawLattice();
  drawCurves(counts);
  drawLegend();
}

function drawLegend() {
  const clock = CLOCKS[state.clockId];
  if (clock.id === "K40") {
    $("latticeLegend").innerHTML =
      '<span class="rd-swatch"><i class="circle"></i> [P] K-40 cyan circle</span>' +
      '<span class="rd-swatch"><i class="diamond"></i> [D] Ar-40 amber diamond</span>' +
      '<span class="rd-swatch"><i class="square"></i> [Ca] Ca-40 slate square</span>';
  } else if (clock.id === "U238") {
    $("latticeLegend").innerHTML =
      '<span class="rd-swatch"><i class="circle"></i> [P] U-238 cyan circle</span>' +
      '<span class="rd-swatch"><i class="diamond"></i> [D] Pb-206 amber diamond</span>';
  } else {
    $("latticeLegend").innerHTML =
      '<span class="rd-swatch"><i class="circle"></i> [P] C-14 cyan circle</span>' +
      '<span class="rd-swatch"><i class="diamond"></i> [D] N-14 amber diamond</span>';
  }
}

function drawDiamond(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x, y + s);
  ctx.lineTo(x - s, y);
  ctx.closePath();
  ctx.fill();
}

function drawLattice() {
  const canvas = $("latticeCanvas");
  const ctx = canvas.getContext("2d");
  const n = state.lattice.count;
  const cols = n <= 50 ? 10 : 20;
  const rows = Math.ceil(n / cols);
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = document.documentElement.getAttribute("data-theme") === "light" ? "#efe6d6" : "#0a1220";
  ctx.fillRect(0, 0, w, h);
  const cell = Math.min(w / cols, h / rows);
  const ox = (w - cols * cell) / 2;
  const oy = (h - rows * cell) / 2;
  const now = performance.now();
  state.lattice.atoms.forEach((atom, i) => {
    const c = i % cols;
    const r = Math.floor(i / cols);
    const x = ox + c * cell + cell / 2;
    const y = oy + r * cell + cell / 2;
    const s = cell * 0.32;
    if (atom.state === "parent") {
      ctx.fillStyle = "#56B4E9";
      ctx.beginPath();
      ctx.arc(x, y, s, 0, Math.PI * 2);
      ctx.fill();
    } else if (atom.branch === "Ca-40") {
      ctx.fillStyle = "#94A3B8";
      ctx.fillRect(x - s, y - s, s * 2, s * 2);
    } else {
      ctx.fillStyle = "#E69F00";
      drawDiamond(ctx, x, y, s);
    }
    if (!reduceMotion() && atom.flashUntil > now) {
      ctx.strokeStyle = "#F0E442";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, s + 3, 0, Math.PI * 2);
      ctx.stroke();
    }
  });
}

function drawCurves(counts) {
  const canvas = $("curveCanvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const cssW = canvas.clientWidth || w / dpr;
  const cssH = canvas.clientHeight || h / dpr;
  ctx.clearRect(0, 0, cssW, cssH);
  ctx.fillStyle = document.documentElement.getAttribute("data-theme") === "light" ? "#efe6d6" : "#0a1220";
  ctx.fillRect(0, 0, cssW, cssH);
  const pad = { l: 36, r: 28, t: 18, b: 40 };
  const plotW = cssW - pad.l - pad.r;
  const plotH = cssH - pad.t - pad.b;
  const pts = decayCurve(state.clockId, 6, 90);
  const isLight = document.documentElement.getAttribute("data-theme") === "light";
  const tickColor = isLight ? "#3a332a" : "#C9D3DF";
  const gridColor = isLight ? "rgba(27,23,20,0.18)" : "rgba(201,211,223,0.18)";

  ctx.strokeStyle = gridColor;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.l, pad.t);
  ctx.lineTo(pad.l, pad.t + plotH);
  ctx.lineTo(pad.l + plotW, pad.t + plotH);
  ctx.stroke();

  function xOf(half) { return pad.l + (half / 6) * plotW; }
  function yLin(p) { return pad.t + (1 - p) * plotH; }
  function yearLabel(half) {
    const yr = half * CLOCKS[state.clockId].halfLifeYr;
    if (yr >= 1e9) return (yr / 1e9).toFixed(2) + " Ga";
    if (yr >= 1e6) return (yr / 1e6).toFixed(2) + " Ma";
    if (yr >= 1e3) return (yr / 1e3).toFixed(2) + " ka";
    return Math.round(yr) + " yr";
  }

  ctx.fillStyle = tickColor;
  ctx.font = "12px Segoe UI, sans-serif";
  [1, 0.5, 0].forEach((tick) => {
    const y = yLin(tick);
    ctx.fillText(tick.toFixed(1), 4, y + 4);
    ctx.strokeStyle = gridColor;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(pad.l + plotW, y);
    ctx.stroke();
  });
  ctx.font = "11px Segoe UI, sans-serif";
  ctx.fillText("half-lives", pad.l, cssH - 4);
  for (let xTick = 0; xTick <= 6; xTick++) {
    ctx.fillText(String(xTick), xOf(xTick) - 3, pad.t + plotH + 14);
    if (xTick % 2 === 0) {
      const text = xTick === 0 ? "0 yr" : yearLabel(xTick);
      if (xTick === 6) {
        ctx.textAlign = "right";
        ctx.fillText(text, Math.min(cssW - 4, xOf(xTick)), pad.t + plotH + 26);
        ctx.textAlign = "left";
      } else {
        ctx.fillText(text, Math.min(cssW - 44, Math.max(pad.l, xOf(xTick) - 18)), pad.t + plotH + 26);
      }
    }
  }

  ctx.strokeStyle = "#E69F00";
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  pts.forEach((pt, i) => {
    const x = xOf(pt.halfLives);
    const y = yLin(pt.remaining);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.strokeStyle = "#56B4E9";
  ctx.lineWidth = 2;
  ctx.beginPath();
  state.trace.forEach((pt, i) => {
    const x = xOf(pt.halfLives);
    const y = yLin(pt.remaining);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  if (state.compare) {
    ctx.strokeStyle = "#CC79A7";
    ctx.beginPath();
    state.compareTrace.forEach((pt, i) => {
      const x = xOf(pt.halfLives);
      const y = yLin(pt.remaining);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  }

  const hx = xOf(state.halfLives);
  ctx.strokeStyle = "#F0E442";
  ctx.beginPath();
  ctx.moveTo(hx, pad.t);
  ctx.lineTo(hx, pad.t + plotH);
  ctx.stroke();

  ctx.fillStyle = "#56B4E9";
  ctx.beginPath();
  ctx.arc(hx, yLin(counts.remaining), 4, 0, Math.PI * 2);
  ctx.fill();

  const legendX = pad.l + plotW - 175;
  ctx.strokeStyle = "#56B4E9";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(legendX, pad.t + 8);
  ctx.lineTo(legendX + 22, pad.t + 8);
  ctx.stroke();
  ctx.fillStyle = tickColor;
  ctx.fillText("stochastic", legendX + 26, pad.t + 12);
  ctx.strokeStyle = "#E69F00";
  ctx.setLineDash([5, 3]);
  ctx.beginPath();
  ctx.moveTo(legendX, pad.t + 22);
  ctx.lineTo(legendX + 22, pad.t + 22);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = "#E69F00";
  ctx.fillText("exact", legendX + 26, pad.t + 26);
}

function fillSpecimens() {
  const host = $("specimenList");
  host.innerHTML = "";
  for (const spec of SPECIMENS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.specimen = spec.id;
    btn.setAttribute("aria-pressed", spec.id === state.specimenId ? "true" : "false");
    btn.innerHTML = spec.name + '<span class="rd-spec-meta"><span class="rd-badge">' + spec.materialLabel + "</span><small>" + spec.track + "</small></span>";
    btn.addEventListener("click", () => setSpecimen(spec.id));
    host.appendChild(btn);
  }
}

function statusGlyph(status) {
  if (status === "VALID") return "✓ VALID";
  if (status === "VALID (CAVEAT)") return "! VALID (CAVEAT)";
  return "! " + status;
}

function hideMysteryResults() {
  $("statusPill").dataset.status = "WAITING";
  $("statusPill").textContent = "Select specimen and clock, then click Run Mass Spectrometer";
  $("obsValue").textContent = "n/a";
  $("parentPct").textContent = "n/a";
  $("daughterPct").textContent = "n/a";
  $("decayedPct").textContent = "n/a";
  $("ratioValue").textContent = "n/a";
  $("ageValue").textContent = "n/a";
  $("explainValue").textContent = "Select specimen and clock, then click Run Mass Spectrometer";
  $("meterFill").style.width = "0%";
  $("formulaSteps").innerHTML = "";
}

function renderMystery(fromScan) {
  fillSpecimens();
  const spec = SPECIMENS.find((s) => s.id === state.specimenId);
  $("materialValue").textContent = spec.materialLabel;
  if (!fromScan && !state.scanned) {
    hideMysteryResults();
    return;
  }
  const result = measureSpecimen(state.specimenId, state.specClockId);
  state.measurement = result;
  state.scanned = true;
  $("statusPill").dataset.status = result.status;
  $("statusPill").textContent = statusGlyph(result.status);
  $("obsLabel").textContent = result.observable.label;
  $("obsValue").textContent = result.trap ? "n/a" : formatRatio(result.observable.value);
  $("parentPct").textContent = result.trap ? "n/a" : formatPercent(result.remaining);
  if (result.clockId === "K40") {
    $("daughterLabel").textContent = "% Ar-40";
    $("daughterPct").textContent = result.trap ? "n/a" : formatPercent(result.ar40Fraction) + " Ar-40";
    $("decayedWrap").hidden = false;
    $("decayedPct").textContent = result.trap ? "n/a" : formatPercent(result.totalDecayedFraction) + " total decayed";
  } else {
    $("daughterLabel").textContent = "% Daughter";
    $("daughterPct").textContent = result.trap ? "n/a" : formatPercent(result.daughterFraction);
    $("decayedWrap").hidden = true;
  }
  $("ratioLabel").textContent = result.clockId === "C14" ? "Ratio P / N_0" : "Ratio D / P";
  $("ratioValue").textContent = result.ratioDisplay;
  $("ageValue").textContent = result.ageLabel;
  $("formulaValue").textContent = result.formula;
  $("explainValue").textContent = result.explanation;
  const fill = result.trap ? 0.04 : Math.max(0.04, Math.min(1, result.clockId === "C14" ? result.remaining : Math.min(1, result.ratio || 0)));
  $("meterFill").style.width = (fill * 100).toFixed(1) + "%";
  if (fromScan && result.ok) {
    state.dated[spec.id] = result;
    drawTimeline();
  }
}

function runScan() {
  if (state.scanning) return;
  const sweep = $("scanSweep");
  if (!reduceMotion()) {
    state.scanning = true;
    sweep.hidden = false;
    setTimeout(() => {
      sweep.hidden = true;
      state.scanning = false;
      renderMystery(true);
    }, 800);
  } else {
    renderMystery(true);
  }
}

function calcAge() {
  if (!state.scanned || !state.measurement) {
    $("formulaSteps").innerHTML = "<li>Select specimen and clock, then click Run Mass Spectrometer</li>";
    return;
  }
  const guess = $("ageGuess").value.trim();
  const steps = formulaSteps(state.specClockId, state.measurement, guess);
  $("formulaSteps").innerHTML = steps.map((s) => "<li>" + s + "</li>").join("");
}

function drawTimeline() {
  const host = $("timeline");
  host.innerHTML = "";
  for (const mark of TIMELINE_MARKS) {
    const pin = document.createElement("div");
    pin.className = "rd-pin";
    const dated = Object.values(state.dated).some((m) => Math.abs((m.ageYr || 0) - mark.ageYr) / Math.max(mark.ageYr, 1) < 0.2 || (mark.ageYr === 0 && false));
    const near = SPECIMENS.some((s) => state.dated[s.id] && (
      (mark.id === "10ka" && s.ageYr < 2e4) ||
      (mark.id === "66ma" && s.ageYr > 60e6 && s.ageYr < 70e6) ||
      (mark.id === "4.374ga" && s.id === "jack_hills_zircon") ||
      (mark.id === "4.57ga" && s.id === "allende_meteorite")
    ));
    pin.dataset.on = near || dated ? "true" : "false";
    pin.innerHTML = "<span>" + mark.label + "</span><b></b>";
    host.appendChild(pin);
  }
  const core = SPECIMENS.filter((s) => s.track === "core" && state.dated[s.id]).length;
  const bonus = SPECIMENS.filter((s) => s.track === "bonus" && state.dated[s.id]).length;
  $("progressReadout").textContent = "Core " + core + "/3 · Bonus " + bonus + "/2";
  if (state.dated && state.dated.kpg_ash) {
    const wl = $("wallLayers");
    if (wl) wl.hidden = false;
    const wn = $("wallNote");
    if (wn) wn.hidden = false;
    const wcb = $("wallCheckBtn");
    if (wcb) wcb.hidden = true;
  }
  const compCard = $("rdCompletionCard");
  if (compCard) {
    if (core >= 3) {
      compCard.hidden = false;
      compCard.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
        '<strong style="color:#E6A82E;">Core 3/3, Bonus ' + bonus + '/2</strong>' +
        '<span style="background:#E6A82E;color:#0B1018;font-weight:700;padding:3px 10px;border-radius:6px;font-size:13px;">Show teacher</span>' +
        "</div>" +
        '<div style="font-size:14px;line-height:1.45;"><strong>T. rex CER Prompt:</strong> Why can\'t Carbon-14 date a T. rex fossil? Write your Claim, Evidence (66 Ma vs 5,730 yr half-life), and Reasoning.</div>';
    } else {
      compCard.hidden = true;
    }
  }
}

function drawWall() {
  const canvas = $("wallCanvas");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const w = canvas.clientWidth || 640;
  const h = canvas.clientHeight || 280;
  ctx.clearRect(0, 0, w, h);
  const colors = ["#E69F00", "#C2A36B", "#009E73"];
  const top = 12;
  const layerH = Math.max(48, (h - 36) / 3 - 8);
  DEEP_TIME_LAYERS.forEach((layer, i) => {
    const y = top + i * (layerH + 8);
    ctx.fillStyle = colors[i];
    ctx.fillRect(16, y, w - 32, layerH);
    ctx.fillStyle = layer.kind === "sandstone" ? "rgba(90, 70, 40, 0.18)" : "rgba(255,255,255,0.12)";
    for (let k = 0; k < 18; k++) {
      ctx.fillRect(20 + (k * 37) % (w - 50), y + 8 + (k * 11) % (layerH - 16), 10, 3);
    }
    ctx.fillStyle = "#0E141B";
    ctx.font = "700 14px Segoe UI, sans-serif";
    const narrow = w < 420;
    const short = layer.id === "upper_ash" ? "Upper Ash: 66.0 Ma" : layer.id === "trex_sandstone" ? "T. rex Sandstone: ~66.5 Ma" : "Lower Ash Bed: 66.8 Ma";
    ctx.fillText(narrow ? short : layer.label, 28, y + 22, w - 90);
    ctx.font = "12px Segoe UI, sans-serif";
    ctx.fillText(layer.kind === "sandstone" ? "fossil bed, detrital grains" : "datable volcanic ash", 28, y + 40);
    if (layer.kind === "sandstone") {
      const cy = y + layerH * 0.55;
      const x0 = w - 92;
      const x1 = w - 36;
      ctx.fillStyle = "#3b2f24";
      ctx.fillRect(x0 + 10, cy - 4, x1 - x0 - 20, 8);
      ctx.beginPath();
      ctx.arc(x0 + 8, cy - 6, 6, 0, Math.PI * 2);
      ctx.arc(x0 + 8, cy + 6, 6, 0, Math.PI * 2);
      ctx.arc(x1 - 8, cy - 6, 6, 0, Math.PI * 2);
      ctx.arc(x1 - 8, cy + 6, 6, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  $("wallNote").textContent = SUPERPOSITION_NOTE;
  drawTimeline();
}

function resizeCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, canvas.clientWidth);
  const h = Math.max(1, canvas.clientHeight);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
}

function resizeCanvases() {
  ["latticeCanvas", "curveCanvas", "wallCanvas"].forEach((id) => {
    const canvas = $(id);
    if (canvas && canvas.clientWidth) resizeCanvas(canvas);
  });
  paintSandbox();
  drawWall();
}

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", next);
  $("themeBtn").setAttribute("aria-pressed", next === "light" ? "true" : "false");
  $("themeBtn").textContent = next === "light" ? "Night" : "Paper";
  try { localStorage.setItem("popboard.radiometric-dating.theme", next); } catch (e) {}
}

function restoreTheme() {
  let saved = "dark";
  try { saved = localStorage.getItem("popboard.radiometric-dating.theme") || "dark"; } catch (e) {}
  applyTheme(saved);
}

function openAbout(open) {
  $("aboutModal").hidden = !open;
  if (open) $("aboutOk").focus();
}

function fillAbout() {
  $("aboutBody").innerHTML = aboutNotes().map((n) => "<h3>" + n.title + "</h3><p>" + n.body + "</p>").join("");
}

function tick(ts) {
  if (!state.lastTs) state.lastTs = ts;
  const dt = Math.min(0.05, (ts - state.lastTs) / 1000);
  state.lastTs = ts;
  if (state.playing && state.mode === "sandbox") {
    state.halfLives = Math.min(6, state.halfLives + dt * 0.35);
    $("timeSlider").value = String(state.halfLives);
    if (state.halfLives >= 6) {
      state.playing = false;
      $("playBtn").textContent = "Play";
    }
    paintSandbox();
  } else if (state.mode === "sandbox") {
    drawLattice();
  }
  requestAnimationFrame(tick);
}

async function bootVR(opts = {}) {
  const mod = await import("./vr/rd-vr.js");
  return mod.startRadiometricVR(opts);
}

async function setupVrButton() {
  const btn = $("vrBtn");
  const sim = qs.get("xrsim") === "1";
  let supported = false;
  try {
    supported = !!(navigator.xr && await navigator.xr.isSessionSupported("immersive-vr"));
  } catch {
    supported = false;
  }
  if (sim || supported) {
    btn.hidden = false;
    btn.textContent = window.matchMedia("(max-width: 420px)").matches ? "VR" : "Enter VR";
  } else {
    btn.hidden = true;
  }
}

function bind() {
  document.addEventListener("click", (e) => {
    const back = e.target.closest && e.target.closest("[data-study-back]");
    if (!back) return;
    e.preventDefault();
    location.href = "study.html" + location.search;
  });

  for (const btn of document.querySelectorAll(".rd-tabs [data-mode]")) {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  }
  for (const btn of document.querySelectorAll("[data-clock]")) {
    btn.addEventListener("click", () => setClock(btn.dataset.clock));
  }
  for (const btn of document.querySelectorAll("[data-spec-clock]")) {
    btn.addEventListener("click", () => setSpecClock(btn.dataset.specClock));
  }

  $("n50Btn").addEventListener("click", () => {
    state.n0 = 50;
    $("n50Btn").setAttribute("aria-pressed", "true");
    $("n400Btn").setAttribute("aria-pressed", "false");
    rebuildLattices();
    paintSandbox();
  });
  $("n400Btn").addEventListener("click", () => {
    state.n0 = 400;
    $("n50Btn").setAttribute("aria-pressed", "false");
    $("n400Btn").setAttribute("aria-pressed", "true");
    rebuildLattices();
    paintSandbox();
  });
  $("compareBtn").addEventListener("click", () => {
    state.compare = !state.compare;
    $("compareBtn").setAttribute("aria-pressed", state.compare ? "true" : "false");
    paintSandbox();
  });
  $("timeSlider").addEventListener("input", () => {
    state.halfLives = Number($("timeSlider").value);
    state.playing = false;
    $("playBtn").textContent = "Play";
    paintSandbox();
  });
  $("playBtn").addEventListener("click", () => {
    state.playing = !state.playing;
    $("playBtn").textContent = state.playing ? "Pause" : "Play";
  });
  $("halfLifeBtn").addEventListener("click", () => {
    state.halfLives = Math.min(6, state.halfLives + 1);
    $("timeSlider").value = String(state.halfLives);
    paintSandbox();
  });
  $("seedBtn").addEventListener("click", () => {
    state.seed += 1;
    rebuildLattices();
    state.halfLives = 0;
    $("timeSlider").value = "0";
    paintSandbox();
  });
  $("resetBtn").addEventListener("click", () => {
    state.halfLives = 0;
    $("timeSlider").value = "0";
    resetLattice(state.lattice, state.lattice.seed);
    resetLattice(state.compareLattice, state.compareLattice.seed);
    state.trace = [{ halfLives: 0, remaining: 1 }];
    state.compareTrace = [{ halfLives: 0, remaining: 1 }];
    paintSandbox();
  });
  $("measureBtn").addEventListener("click", () => runScan());
  $("calcBtn").addEventListener("click", () => calcAge());
  $("helpBtn").addEventListener("click", () => openAbout(true));
  $("aboutOk").addEventListener("click", () => openAbout(false));
  $("aboutModal").addEventListener("click", (e) => {
    if (e.target === $("aboutModal")) openAbout(false);
  });
  $("guideBtn").addEventListener("click", () => {
    const guide = $("labGuide");
    guide.open = !guide.open;
    $("guideBtn").setAttribute("aria-expanded", guide.open ? "true" : "false");
  });
  $("themeBtn").addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "light" ? "dark" : "light";
    applyTheme(next);
    paintSandbox();
    drawWall();
  });
  const wallCheckBtn = $("wallCheckBtn");
  if (wallCheckBtn) {
    wallCheckBtn.addEventListener("click", () => {
      const wl = $("wallLayers");
      if (wl) wl.hidden = false;
      const wn = $("wallNote");
      if (wn) wn.hidden = false;
      wallCheckBtn.hidden = true;
    });
  }
  $("vrBtn").addEventListener("click", () => {
    const sim = qs.get("xrsim") === "1";
    const preRequestedSession = !sim && navigator.xr && typeof navigator.xr.requestSession === "function"
      ? navigator.xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor", "hand-tracking"] }).catch(() => null)
      : null;
    bootVR({ preRequestedSession, enterImmediate: !preRequestedSession && !sim });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
      e.preventDefault();
      openAbout($("aboutModal").hidden);
    }
    if (e.key === "Escape") openAbout(false);
    if (e.target && e.target.closest && e.target.closest("input, textarea, select")) return;
    if (e.key === "1") setClock("C14");
    if (e.key === "2") setClock("K40");
    if (e.key === "3") setClock("U238");
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      cycleSpecimen(-1);
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      cycleSpecimen(1);
    }
    if (e.key === "s" || e.key === "S") $("halfLifeBtn").click();
    if (e.code === "Space" && state.mode === "sandbox") {
      e.preventDefault();
      $("playBtn").click();
    }
  });

  window.addEventListener("resize", () => {
    if (!isMobile() && state.mode === "wall") setMode("sandbox");
    $("wallPanel").hidden = isMobile() ? state.mode !== "wall" : false;
    resizeCanvases();
    if (window.matchMedia("(max-width: 420px)").matches && !$("vrBtn").hidden) $("vrBtn").textContent = "VR";
  });
}

function expose() {
  window.__RD_LAB__ = {
    state,
    setMode,
    setClock,
    setSpecimen,
    setSpecClock,
    measure: () => measureSpecimen(state.specimenId, state.specClockId),
    paintSandbox,
    renderMystery,
  };
}

restoreTheme();
fillAbout();
bind();
fillSpecimens();
paintSandbox();
renderMystery(false);
drawWall();
expose();
setupVrButton();
setMode(qs.get("mode") === "mystery" ? "mystery" : qs.get("mode") === "wall" && isMobile() ? "wall" : "sandbox");
resizeCanvases();
requestAnimationFrame(tick);

if (qs.get("xrsim") === "1") {
  bootVR();
}
