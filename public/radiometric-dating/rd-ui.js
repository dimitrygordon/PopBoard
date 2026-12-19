// Rock Clock Lab desktop and mobile controller.
import {
  CLOCKS,
  SPECIMENS,
  DEEP_TIME_LAYERS,
  SUPERPOSITION_NOTE,
  XR_BUDGET,
  aboutNotes,
  createLattice,
  resetLattice,
  stepLattice,
  latticeCounts,
  remainingFraction,
  decayCurve,
  measureSpecimen,
  formatAge,
  formatRatio,
} from "./rd-physics.js";

const $ = (id) => document.getElementById(id);
const qs = new URLSearchParams(location.search);

const state = {
  mode: "sandbox",
  clockId: "C14",
  specClockId: "C14",
  specimenId: "charcoal",
  playing: false,
  halfLives: 0,
  lastTs: 0,
  lattice: createLattice(XR_BUDGET.desktopLatticeCount, "C14", 14),
  measurement: null,
};

function setMode(mode) {
  state.mode = mode;
  $("sandboxPanel").hidden = mode !== "sandbox";
  $("mysteryPanel").hidden = mode !== "mystery";
  $("wallPanel").hidden = false;
  for (const btn of document.querySelectorAll(".rd-tabs [data-mode]")) {
    btn.setAttribute("aria-selected", btn.dataset.mode === mode ? "true" : "false");
  }
  if (mode === "mystery") renderMystery();
  drawWall();
}

function setClock(clockId) {
  state.clockId = clockId;
  state.halfLives = 0;
  state.playing = false;
  $("playBtn").textContent = "Play";
  $("timeSlider").value = "0";
  state.lattice = createLattice(XR_BUDGET.desktopLatticeCount, clockId, 14 + clockId.length);
  for (const btn of document.querySelectorAll("[data-clock]")) {
    btn.setAttribute("aria-pressed", btn.dataset.clock === clockId ? "true" : "false");
  }
  paintSandbox();
}

function setSpecClock(clockId) {
  state.specClockId = clockId;
  for (const btn of document.querySelectorAll("[data-spec-clock]")) {
    btn.setAttribute("aria-pressed", btn.dataset.specClock === clockId ? "true" : "false");
  }
  renderMystery();
}

function setSpecimen(id) {
  state.specimenId = id;
  renderMystery();
}

function syncLatticeToSlider() {
  const clock = CLOCKS[state.clockId];
  const targetYr = state.halfLives * clock.halfLifeYr;
  if (targetYr + 1e-9 < state.lattice.elapsedYr) {
    resetLattice(state.lattice, state.lattice.seed);
  }
  const dt = targetYr - state.lattice.elapsedYr;
  if (dt > 0) stepLattice(state.lattice, dt);
}

function paintSandbox() {
  syncLatticeToSlider();
  const counts = latticeCounts(state.lattice);
  const clock = CLOCKS[state.clockId];
  $("timeLabel").textContent = state.halfLives.toFixed(2) + " half-lives";
  $("parentReadout").textContent = counts.parent + " / " + state.lattice.count;
  $("expectReadout").textContent = counts.expected.toFixed(4);
  $("mcReadout").textContent = counts.remaining.toFixed(4);
  $("sandboxFormula").textContent = clock.decayLabel;
  drawLattice(counts);
  drawCurves(counts);
  drawLegend();
}

function drawLegend() {
  const clock = CLOCKS[state.clockId];
  if (clock.id === "K40") {
    $("latticeLegend").innerHTML =
      '<span class="rd-swatch"><i class="circle"></i> K-40 parent (circle)</span>' +
      '<span class="rd-swatch"><i class="square"></i> Ar-40 (square)</span>' +
      '<span class="rd-swatch"><i class="tri"></i> Ca-40 (triangle)</span>';
  } else if (clock.id === "U238") {
    $("latticeLegend").innerHTML =
      '<span class="rd-swatch"><i class="circle"></i> U-238 parent (circle)</span>' +
      '<span class="rd-swatch"><i class="square"></i> Pb-206 (square)</span>';
  } else {
    $("latticeLegend").innerHTML =
      '<span class="rd-swatch"><i class="circle"></i> C-14 parent (circle)</span>' +
      '<span class="rd-swatch"><i class="square"></i> N-14 (square)</span>';
  }
}

function drawLattice() {
  const canvas = $("latticeCanvas");
  const ctx = canvas.getContext("2d");
  const n = state.lattice.count;
  const cols = 20;
  const rows = Math.ceil(n / cols);
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0a1220";
  ctx.fillRect(0, 0, w, h);
  const cell = Math.min(w / cols, h / rows);
  const ox = (w - cols * cell) / 2;
  const oy = (h - rows * cell) / 2;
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
      ctx.fillStyle = "#009E73";
      ctx.beginPath();
      ctx.moveTo(x, y - s);
      ctx.lineTo(x + s, y + s);
      ctx.lineTo(x - s, y + s);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillStyle = "#E69F00";
      ctx.fillRect(x - s, y - s, s * 2, s * 2);
    }
  });
}

function drawCurves(counts) {
  const canvas = $("curveCanvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0a1220";
  ctx.fillRect(0, 0, w, h);
  const pad = { l: 42, r: 16, t: 16, b: 28 };
  const plotW = w - pad.l - pad.r;
  const plotH = h - pad.t - pad.b;
  const pts = decayCurve(state.clockId, 6, 90);

  ctx.strokeStyle = "rgba(201, 211, 223, 0.25)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad.l, pad.t);
  ctx.lineTo(pad.l, pad.t + plotH);
  ctx.lineTo(pad.l + plotW, pad.t + plotH);
  ctx.stroke();

  function xOf(half) { return pad.l + (half / 6) * plotW; }
  function yLin(p) { return pad.t + (1 - p) * plotH; }
  function yLog(p) {
    const lo = Math.log(1 / 64);
    const v = Math.log(Math.max(p, 1 / 64));
    return pad.t + (1 - (v - lo) / (0 - lo)) * plotH;
  }

  ctx.strokeStyle = "#56B4E9";
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  pts.forEach((pt, i) => {
    const x = xOf(pt.halfLives);
    const y = yLin(pt.remaining);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();

  ctx.strokeStyle = "#E69F00";
  ctx.setLineDash([6, 4]);
  ctx.beginPath();
  pts.forEach((pt, i) => {
    const x = xOf(pt.halfLives);
    const y = yLog(pt.remaining);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  const hx = xOf(state.halfLives);
  ctx.strokeStyle = "#F0E442";
  ctx.beginPath();
  ctx.moveTo(hx, pad.t);
  ctx.lineTo(hx, pad.t + plotH);
  ctx.stroke();

  ctx.fillStyle = "#CC79A7";
  ctx.beginPath();
  ctx.arc(hx, yLin(counts.remaining), 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = "#C9D3DF";
  ctx.font = "13px Segoe UI, sans-serif";
  ctx.fillText("linear", pad.l + 8, pad.t + 14);
  ctx.fillStyle = "#E69F00";
  ctx.fillText("semi-log", pad.l + 64, pad.t + 14);
  ctx.fillStyle = "#C9D3DF";
  ctx.fillText("0", pad.l - 8, pad.t + plotH + 16);
  ctx.fillText("6 half-lives", pad.l + plotW - 78, pad.t + plotH + 16);
}

function fillSpecimens() {
  const host = $("specimenList");
  host.innerHTML = "";
  for (const spec of SPECIMENS) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.dataset.specimen = spec.id;
    btn.setAttribute("aria-pressed", spec.id === state.specimenId ? "true" : "false");
    btn.innerHTML = spec.shortName + "<small>" + spec.materialLabel + "</small>";
    btn.addEventListener("click", () => setSpecimen(spec.id));
    host.appendChild(btn);
  }
}

function renderMystery() {
  fillSpecimens();
  const spec = SPECIMENS.find((s) => s.id === state.specimenId);
  const result = measureSpecimen(state.specimenId, state.specClockId);
  state.measurement = result;
  $("statusPill").dataset.status = result.status;
  $("statusPill").textContent = result.status;
  $("obsLabel").textContent = result.observable.label;
  $("obsValue").textContent = formatRatio(result.observable.value);
  $("ageValue").textContent = result.ageLabel;
  $("formulaValue").textContent = result.formula;
  $("materialValue").textContent = spec.materialLabel;
  $("explainValue").textContent = result.explanation;
  const fill = Math.max(0.04, Math.min(1, result.clockId === "C14" ? result.remaining : Math.min(1, result.ratio)));
  $("meterFill").style.width = (fill * 100).toFixed(1) + "%";
}

function drawWall() {
  const canvas = $("wallCanvas");
  const ctx = canvas.getContext("2d");
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);
  const colors = ["#E69F00", "#56B4E9", "#009E73"];
  const labels = DEEP_TIME_LAYERS;
  const top = 18;
  const layerH = 72;
  labels.forEach((layer, i) => {
    const y = top + i * (layerH + 10);
    ctx.fillStyle = colors[i];
    ctx.fillRect(24, y, w - 48, layerH);
    ctx.fillStyle = "#0E141B";
    ctx.font = "700 15px Segoe UI, sans-serif";
    const short = layer.id === "upper_ash"
      ? "Upper Ash: 66.0 Ma"
      : layer.id === "trex_sandstone"
        ? "T. rex Sandstone: ~66.5 Ma"
        : "Lower Ash Bed: 66.8 Ma";
    const narrow = canvas.clientWidth > 0 && canvas.clientWidth < 420;
    ctx.fillText(narrow ? short : layer.label, 36, y + 30, w - 120);
    ctx.font = "13px Segoe UI, sans-serif";
    ctx.fillText(layer.kind === "sandstone" ? "fossil bed, detrital grains" : "datable volcanic ash", 36, y + 52);
    if (layer.kind === "sandstone") {
      ctx.fillStyle = "#0E141B";
      ctx.beginPath();
      ctx.ellipse(w - 90, y + 38, 28, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  });
  $("wallNote").textContent = SUPERPOSITION_NOTE;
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
  }
  requestAnimationFrame(tick);
}

async function bootVR() {
  const mod = await import("./vr/rd-vr.js");
  return mod.startRadiometricVR();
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
  $("stepBtn").addEventListener("click", () => {
    state.halfLives = Math.min(6, state.halfLives + 0.25);
    $("timeSlider").value = String(state.halfLives);
    paintSandbox();
  });
  $("resetBtn").addEventListener("click", () => {
    state.halfLives = 0;
    $("timeSlider").value = "0";
    resetLattice(state.lattice, state.lattice.seed + 1);
    paintSandbox();
  });
  $("measureBtn").addEventListener("click", () => renderMystery());
  $("helpBtn").addEventListener("click", () => openAbout(true));
  $("aboutOk").addEventListener("click", () => openAbout(false));
  $("aboutModal").addEventListener("click", (e) => {
    if (e.target === $("aboutModal")) openAbout(false);
  });
  $("vrBtn").addEventListener("click", () => bootVR());

  document.addEventListener("keydown", (e) => {
    if (e.key === "?" || (e.key === "/" && e.shiftKey)) {
      e.preventDefault();
      openAbout($("aboutModal").hidden);
    }
    if (e.key === "Escape") openAbout(false);
    if (e.target && e.target.closest && e.target.closest("input, textarea, select")) return;
    if (e.key === "1") setMode("sandbox");
    if (e.key === "2") setMode("mystery");
    if (e.key === "3") setMode("wall");
    if (e.code === "Space" && state.mode === "sandbox") {
      e.preventDefault();
      $("playBtn").click();
    }
    if (e.key === "r" || e.key === "R") $("resetBtn").click();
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

fillAbout();
bind();
fillSpecimens();
paintSandbox();
renderMystery();
drawWall();
expose();
setMode(qs.get("mode") === "mystery" ? "mystery" : qs.get("mode") === "wall" ? "wall" : "sandbox");
requestAnimationFrame(tick);

if (qs.get("xrsim") === "1") {
  bootVR();
}
