// Desktop Browser interactive lab for PopBoard Sim 3: Buoyancy & Fluid Pressure.
// Shares public/buoyancy/buoyancy-physics.js with the Quest 3S WebXR module for 100% parity.

import {
  FLUIDS,
  GRAVITIES,
  MATERIALS,
  MISCONCEPTION_PRESETS,
  SUBMERSIBLES,
  TANK_DEPTH,
  DEFAULT_DT,
  clamp,
  cubeGeometry,
  hydrostaticPressure,
  analyzeBlock,
  analyzeSubmersible,
  createBodyState,
  evaluateBodyAtY,
  stepBodyRK4,
  TARGET_DEPTH_MIN,
  TARGET_DEPTH_MAX,
  recommendedSubForFluid,
  mapVisualBottomY,
  pressureArrowNorm,
  springScaleCaption,
} from "./buoyancy-physics.js";

const PALETTE = {
  bgNavy: "#060A14",
  slate: "#111827",
  elev: "#1D2432",
  ivory: "#F3EAD6",
  muted: "#B8B2A6",
  brass: "#E6B84C",
  cyan: "#56B4E9",
  amber: "#E69F00",
  vermilion: "#D55E00",
  ice: "#7CE8E0",
  silver: "#94A3B8",
};

// Application state
const appState = {
  mode: "blocks", // "blocks" | "submersible" | "misconceptions"
  fluidId: "water",
  gravityId: "earth",
  materialId: "pine",
  customLabel: null,
  customColor: null,
  customHatch: null,
  mass: MATERIALS.pine.mass,
  volume: MATERIALS.pine.volume,
  heldOnScale: false,
  heldTopDepth: 0.50, // meters below surface when held on spring scale
  dragging: false,
  showVectors: true,
  showPressure: true,
  showScale: true,
  // Submersible state
  subId: "earth_sub",
  ballastFraction: 0.50,
  valveFloodHeld: false,
  valveBlowHeld: false,
  // Misconception toggles
  challengeStep: { "same-mass": 0, "same-vol": 0, "depth-proof": 0, "gravity-proof": 0 },
  // Dynamic physics state
  body: createBodyState({ y: -0.11, v: 0, mass: MATERIALS.pine.mass, volume: MATERIALS.pine.volume }),
  lastEval: null,
  pourAnim: 0,
  prevVDisp: 0,
  simTime: 0,
};

// DOM elements
const canvas = document.getElementById("buoyancy-canvas");
const ctx = canvas.getContext("2d");
const els = {
  statePill: document.getElementById("state-pill"),
  stageHint: document.getElementById("stage-hint"),
  readFb: document.getElementById("read-fb"),
  readWdisp: document.getElementById("read-wdisp"),
  readFg: document.getElementById("read-fg"),
  readWapp: document.getElementById("read-wapp"),
  readFsub: document.getElementById("read-fsub"),
  readVdisp: document.getElementById("read-vdisp"),
  readPressure: document.getElementById("read-pressure"),
  readPnet: document.getElementById("read-pnet"),
  fluidRhoBadge: document.getElementById("fluid-rho-badge"),
  fluidTooltip: document.getElementById("fluid-tooltip"),
  objRhoBadge: document.getElementById("obj-rho-badge"),
  sliderMass: document.getElementById("slider-mass"),
  valMass: document.getElementById("val-mass"),
  sliderVol: document.getElementById("slider-vol"),
  valVol: document.getElementById("val-vol"),
  sliderDepth: document.getElementById("slider-depth"),
  valDepth: document.getElementById("val-depth"),
  depthWrap: document.getElementById("depth-control-wrap"),
  btnDrop: document.getElementById("btn-drop"),
  btnHook: document.getElementById("btn-hook"),
  subRhoBadge: document.getElementById("sub-rho-badge"),
  sliderBallast: document.getElementById("slider-ballast"),
  valBallast: document.getElementById("val-ballast"),
  subAvgRho: document.getElementById("sub-avg-rho"),
  subNeutralTarget: document.getElementById("sub-neutral-target"),
  subNote: document.getElementById("sub-note"),
  btnFlood: document.getElementById("btn-flood"),
  btnBlow: document.getElementById("btn-blow"),
  btnSetNeutral: document.getElementById("btn-set-neutral"),
  btnResetSub: document.getElementById("btn-reset-sub"),
  challengeResult: document.getElementById("challenge-result"),
  toggleVectors: document.getElementById("toggle-vectors"),
  togglePressure: document.getElementById("toggle-pressure"),
  toggleScale: document.getElementById("toggle-scale"),
  panelBlocks: document.getElementById("panel-blocks"),
  panelSub: document.getElementById("panel-submersible"),
  panelMiscon: document.getElementById("panel-misconceptions"),
  vrBtnSlot: document.getElementById("vr-btn-slot"),
};

// Tank geometry in logical canvas coordinates (900 x 560)
const W_LOGICAL = 900;
const H_LOGICAL = 560;
const TANK = {
  left: 94,
  right: 544,
  top: 102,
  surfaceY: 158,
  bottom: 442, // 284 px = 2.0 m -> 142 px per meter; 118 px margin below floor
  pxPerMeter: 142,
};

function yMetersToCanvas(yMeters) {
  // yMeters = 0 at fluid surface, -2.0 at tank floor, +0.3 at top air
  return TANK.surfaceY - yMeters * TANK.pxPerMeter;
}

function canvasYToMeters(cy) {
  return (TANK.surfaceY - cy) / TANK.pxPerMeter;
}

function getFluid() {
  return FLUIDS[appState.fluidId] || FLUIDS.water;
}

function getGravity() {
  return GRAVITIES[appState.gravityId] || GRAVITIES.earth;
}

function syncBodyParameters({ resetPosition = false } = {}) {
  const fluid = getFluid();
  if (appState.mode === "submersible") {
    const subInfo = analyzeSubmersible({
      subId: appState.subId,
      ballastFraction: appState.ballastFraction,
      rhoFluid: fluid.rho,
      g: getGravity().g,
      P0: fluid.P0,
    });
    appState.body.mass = subInfo.totalMass;
    appState.body.volume = subInfo.sub.volume;
    appState.body.H = subInfo.sub.H;
    appState.body.A = subInfo.sub.A;
    if (resetPosition) {
      appState.body.y = -1.10; // center in target depth zone
      appState.body.v = 0;
    }
  } else {
    const geom = cubeGeometry(appState.volume);
    appState.body.mass = appState.mass;
    appState.body.volume = geom.V;
    appState.body.H = geom.H;
    appState.body.A = geom.A;
    if (resetPosition) {
      appState.body.y = 0.08; // drop from just above surface
      appState.body.v = 0;
    }
  }
}

function selectMode(mode) {
  appState.mode = mode;
  document.querySelectorAll(".mode-tab").forEach((b) => {
    const active = b.dataset.mode === mode;
    b.classList.toggle("active", active);
    b.setAttribute("aria-selected", active ? "true" : "false");
  });
  els.panelBlocks.classList.toggle("hidden", mode !== "blocks");
  els.panelSub.classList.toggle("hidden", mode !== "submersible");
  els.panelMiscon.classList.toggle("hidden", mode !== "misconceptions");

  if (mode === "submersible") {
    appState.heldOnScale = false;
    appState.subId = recommendedSubForFluid(appState.fluidId);
    els.stageHint.textContent = "Hold FLOOD or BLOW valves to trim internal ballast tanks to neutral buoyancy";
    syncBodyParameters({ resetPosition: true });
  } else {
    els.stageHint.textContent = "Drag block vertically in tank or hold on spring scale";
    syncBodyParameters({ resetPosition: false });
  }
  updateControlsUI();
}

function selectFluid(fluidId, { autoGravity = true } = {}) {
  if (!FLUIDS[fluidId]) return;
  appState.fluidId = fluidId;
  if (autoGravity) {
    appState.gravityId = FLUIDS[fluidId].defaultGravity;
  }
  // If in submersible mode and switching to methane, auto-select Titan Cryo-Sub; else Earth Sub
  if (appState.mode === "submersible") {
    if (fluidId === "methane") {
      appState.subId = "titan_sub";
    } else if (appState.subId === "titan_sub") {
      appState.subId = "earth_sub";
    }
  }
  syncBodyParameters({ resetPosition: false });
  updateControlsUI();
}

function selectGravity(gravityId) {
  if (!GRAVITIES[gravityId]) return;
  appState.gravityId = gravityId;
  updateControlsUI();
}

function selectMaterial(materialId) {
  const mat = MATERIALS[materialId];
  if (!mat) return;
  appState.materialId = materialId;
  appState.customLabel = null;
  appState.customColor = null;
  appState.customHatch = null;
  appState.mass = mat.mass;
  appState.volume = mat.volume;
  syncBodyParameters({ resetPosition: false });
  updateControlsUI();
}

function applyMisconception(id) {
  document.querySelectorAll(".challenge-card").forEach((c) => {
    c.classList.toggle("active", c.dataset.challenge === id);
  });
  const step = appState.challengeStep[id] || 0;
  appState.challengeStep[id] = (step + 1) % 2;

  if (id === "same-mass") {
    const preset = step === 0 ? MISCONCEPTION_PRESETS.same_mass_float : MISCONCEPTION_PRESETS.same_mass_sink;
    appState.fluidId = "water";
    appState.gravityId = "earth";
    appState.materialId = "custom";
    appState.mass = preset.mass;
    appState.volume = preset.volume;
    appState.customLabel = preset.placard;
    appState.customColor = preset.colorHex;
    appState.customHatch = preset.hatch;
    appState.heldOnScale = false;
    syncBodyParameters({ resetPosition: true });
    els.challengeResult.textContent = preset.note + " Click again to swap the 5 kg pair.";
  } else if (id === "same-vol") {
    const preset = step === 0 ? MISCONCEPTION_PRESETS.same_vol_pine : MISCONCEPTION_PRESETS.same_vol_al;
    appState.fluidId = "water";
    appState.gravityId = "earth";
    appState.materialId = step === 0 ? "pine" : "aluminum";
    appState.mass = preset.mass;
    appState.volume = preset.volume;
    appState.customLabel = null;
    appState.heldOnScale = false;
    syncBodyParameters({ resetPosition: true });
    els.challengeResult.textContent = preset.note + " Click again to swap the 8 L pair.";
  } else if (id === "depth-proof") {
    const depth = step === 0 ? 0.50 : 1.50;
    appState.fluidId = "water";
    appState.gravityId = "earth";
    selectMaterial("aluminum");
    appState.showPressure = true;
    appState.showScale = true;
    appState.heldOnScale = true;
    appState.heldTopDepth = depth;
    els.togglePressure.checked = true;
    els.toggleScale.checked = true;
    els.challengeResult.textContent =
      "8 L Aluminum at h_top = " + depth.toFixed(2) + " m: both P_top and P_bot rise with depth, but Delta P * A = 78.45 N = F_b stays strictly constant! Click again to move depth.";
  } else if (id === "gravity-proof") {
    const grav = step === 0 ? "titan" : "earth";
    appState.fluidId = "water";
    appState.gravityId = grav;
    selectMaterial("ice");
    appState.heldOnScale = false;
    syncBodyParameters({ resetPosition: false });
    appState.body.y = -0.917 * appState.body.H;
    appState.body.v = 0;
    els.challengeResult.textContent =
      "Ice in Fresh Water on " + GRAVITIES[grav].shortLabel + ": F_g and F_b both scale with g, so submerged fraction stays locked at 91.70%! Click again to toggle Earth vs Titan g.";
  }
  updateControlsUI();
}

function updateControlsUI() {
  const fluid = getFluid();
  const grav = getGravity();
  const uiScale = getUiScale();

  document.querySelectorAll("#fluid-buttons .choice-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.fluid === appState.fluidId);
  });
  document.querySelectorAll("#gravity-buttons .choice-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.gravity === appState.gravityId);
  });
  document.querySelectorAll("#material-buttons .mat-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.material === appState.materialId);
  });
  document.querySelectorAll("#sub-hull-buttons .choice-btn").forEach((b) => {
    b.classList.toggle("active", b.dataset.sub === appState.subId);
  });

  els.fluidRhoBadge.textContent = fluid.rho + " kg/m^3";
  els.fluidTooltip.textContent = fluid.tooltip;

  // Blocks sliders
  const rhoObj = appState.mass / appState.volume;
  els.objRhoBadge.textContent = Math.round(rhoObj) + " kg/m^3";
  els.sliderMass.value = String(clamp(appState.mass, 0.5, 100));
  els.valMass.textContent = appState.mass.toFixed(2) + " kg";
  els.sliderVol.value = String(clamp(appState.volume * 1000, 1, 20));
  els.valVol.textContent = (appState.volume * 1000).toFixed(1) + " L";
  els.sliderDepth.value = String(appState.heldTopDepth);
  els.valDepth.textContent = appState.heldTopDepth.toFixed(2) + " m";
  els.btnHook.classList.toggle("primary", appState.heldOnScale);
  els.btnDrop.classList.toggle("primary", !appState.heldOnScale);
  els.depthWrap.style.opacity = appState.heldOnScale ? "1" : "0.55";

  // Submersible UI
  const subInfo = analyzeSubmersible({
    subId: appState.subId,
    ballastFraction: appState.ballastFraction,
    rhoFluid: fluid.rho,
    g: grav.g,
    P0: fluid.P0,
  });
  els.subRhoBadge.textContent = subInfo.rhoSub.toFixed(0) + " kg/m^3";
  els.sliderBallast.value = (appState.ballastFraction * 100).toFixed(1);
  els.valBallast.textContent = (appState.ballastFraction * 100).toFixed(1) + "% (" + subInfo.ballastVolumeL.toFixed(2) + " L)";
  els.subAvgRho.textContent = subInfo.rhoSub.toFixed(1) + " kg/m^3";
  if (subInfo.canAchieveNeutral) {
    els.subNeutralTarget.textContent = (subInfo.fNeutral * 100).toFixed(1) + "% (" + subInfo.neutralVolumeL.toFixed(3) + " L)";
    els.btnSetNeutral.disabled = false;
  } else {
    els.subNeutralTarget.textContent = "Out of range for this hull";
    els.btnSetNeutral.disabled = true;
  }
  els.subNote.textContent = subInfo.sub.note;
}

// Event listeners
document.querySelectorAll(".mode-tab").forEach((b) => {
  b.addEventListener("click", () => selectMode(b.dataset.mode));
});
document.querySelectorAll("#fluid-buttons .choice-btn").forEach((b) => {
  b.addEventListener("click", () => selectFluid(b.dataset.fluid, { autoGravity: true }));
});
document.querySelectorAll("#gravity-buttons .choice-btn").forEach((b) => {
  b.addEventListener("click", () => selectGravity(b.dataset.gravity));
});
document.querySelectorAll("#material-buttons .mat-btn").forEach((b) => {
  b.addEventListener("click", () => selectMaterial(b.dataset.material));
});
document.querySelectorAll("#sub-hull-buttons .choice-btn").forEach((b) => {
  b.addEventListener("click", () => {
    appState.subId = b.dataset.sub;
    if (appState.subId === "titan_sub" && appState.fluidId !== "methane") {
      selectFluid("methane", { autoGravity: true });
    }
    syncBodyParameters({ resetPosition: false });
    updateControlsUI();
  });
});
document.querySelectorAll(".challenge-card").forEach((c) => {
  c.addEventListener("click", () => applyMisconception(c.dataset.challenge));
});

els.sliderMass.addEventListener("input", () => {
  appState.materialId = "custom";
  appState.customLabel = null;
  appState.mass = Number(els.sliderMass.value);
  syncBodyParameters({ resetPosition: false });
  updateControlsUI();
});
els.sliderVol.addEventListener("input", () => {
  appState.materialId = "custom";
  appState.customLabel = null;
  appState.volume = Number(els.sliderVol.value) / 1000;
  syncBodyParameters({ resetPosition: false });
  updateControlsUI();
});
els.btnDrop.addEventListener("click", () => {
  appState.heldOnScale = false;
  syncBodyParameters({ resetPosition: true });
  updateControlsUI();
});
els.btnHook.addEventListener("click", () => {
  appState.heldOnScale = true;
  appState.showScale = true;
  els.toggleScale.checked = true;
  updateControlsUI();
});
els.sliderDepth.addEventListener("input", () => {
  appState.heldOnScale = true;
  appState.heldTopDepth = Number(els.sliderDepth.value);
  updateControlsUI();
});

els.sliderBallast.addEventListener("input", () => {
  appState.ballastFraction = clamp(Number(els.sliderBallast.value) / 100, 0, 1);
  syncBodyParameters({ resetPosition: false });
  updateControlsUI();
});
els.btnSetNeutral.addEventListener("click", () => {
  const fluid = getFluid();
  const info = analyzeSubmersible({ subId: appState.subId, ballastFraction: appState.ballastFraction, rhoFluid: fluid.rho, g: getGravity().g, P0: fluid.P0 });
  if (info.canAchieveNeutral) {
    appState.ballastFraction = info.fNeutral;
    syncBodyParameters({ resetPosition: false });
    appState.body.v = 0;
    updateControlsUI();
  }
});
els.btnResetSub.addEventListener("click", () => {
  appState.body.y = -1.10;
  appState.body.v = 0;
});

function bindHoldButton(btn, key) {
  const start = (e) => {
    e.preventDefault();
    appState[key] = true;
    btn.classList.add("pressed");
  };
  const end = () => {
    appState[key] = false;
    btn.classList.remove("pressed");
  };
  btn.addEventListener("pointerdown", start);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}
bindHoldButton(els.btnFlood, "valveFloodHeld");
bindHoldButton(els.btnBlow, "valveBlowHeld");

els.toggleVectors.addEventListener("change", () => { appState.showVectors = els.toggleVectors.checked; });
els.togglePressure.addEventListener("change", () => { appState.showPressure = els.togglePressure.checked; });
els.toggleScale.addEventListener("change", () => { appState.showScale = els.toggleScale.checked; });

// Direct pointer dragging inside canvas
function getCanvasLogicalPos(evt) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((evt.clientX - rect.left) / rect.width) * W_LOGICAL,
    y: ((evt.clientY - rect.top) / rect.height) * H_LOGICAL,
  };
}

canvas.addEventListener("pointerdown", (e) => {
  if (appState.mode === "submersible") return;
  const pt = getCanvasLogicalPos(e);
  const cx = (TANK.left + TANK.right) * 0.5;
  const blockH = clamp(appState.body.H * TANK.pxPerMeter, 46, 110);
  const botY = mapVisualBottomY({ y: appState.body.y, H: appState.body.H, tankDepth: TANK_DEPTH, surfaceY: TANK.surfaceY, floorY: TANK.bottom, visualH: blockH, yDown: true });
  const topY = botY - blockH;
  if (Math.abs(pt.x - cx) < 95 && pt.y >= topY - 30 && pt.y <= botY + 30) {
    appState.dragging = true;
    canvas.setPointerCapture(e.pointerId);
  }
});

canvas.addEventListener("pointermove", (e) => {
  if (!appState.dragging) return;
  const pt = getCanvasLogicalPos(e);
  const yCenterM = canvasYToMeters(pt.y);
  const yBotM = clamp(yCenterM - appState.body.H * 0.5, -TANK_DEPTH, 0.35);
  if (appState.heldOnScale) {
    appState.heldTopDepth = clamp(-(yBotM + appState.body.H), -0.35, 1.80);
    els.sliderDepth.value = appState.heldTopDepth.toFixed(2);
    els.valDepth.textContent = appState.heldTopDepth.toFixed(2) + " m";
  } else {
    appState.body.y = yBotM;
    appState.body.v = 0;
  }
});

canvas.addEventListener("pointerup", () => { appState.dragging = false; });
canvas.addEventListener("pointercancel", () => { appState.dragging = false; });

// Drawing helpers
function drawRoundedRect(x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawArrow(x1, y1, x2, y2, { color, width = 3.5, dashed = false, doubleHead = false, headSize = 11 } = {}) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 4) return;
  const ux = dx / len;
  const uy = dy / len;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = "round";
  if (dashed) ctx.setLineDash([7, 5]);
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2 - ux * headSize * 0.65, y2 - uy * headSize * 0.65);
  ctx.stroke();
  ctx.setLineDash([]);

  // Primary head
  const drawHead = (tx, ty) => {
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - ux * headSize - uy * headSize * 0.55, ty - uy * headSize + ux * headSize * 0.55);
    ctx.lineTo(tx - ux * headSize + uy * headSize * 0.55, ty - uy * headSize - ux * headSize * 0.55);
    ctx.closePath();
    ctx.fill();
  };
  drawHead(x2, y2);
  if (doubleHead && len > headSize * 2.2) {
    drawHead(x2 - ux * (headSize * 0.9), y2 - uy * (headSize * 0.9));
  }
  ctx.restore();
}

function getUiScale() {
  const cssW = canvas.getBoundingClientRect().width || W_LOGICAL;
  return cssW < 560 ? clamp(560 / cssW, 1.0, 1.55) : 1.0;
}

function drawPillLabel(text, cx, cy, { border = PALETTE.cyan, fg = PALETTE.ivory, bg = "rgba(6, 10, 20, 0.90)", scale = 1 } = {}) {
  ctx.save();
  const fontPx = Math.round(12 * scale);
  ctx.font = "700 " + fontPx + "px 'JetBrains Mono', ui-monospace, monospace";
  const m = ctx.measureText(text);
  const w = m.width + Math.round(14 * scale);
  const h = Math.round(22 * scale);
  drawRoundedRect(cx - w / 2, cy - h / 2, w, h, 6);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = border;
  ctx.stroke();
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + 0.5);
  ctx.restore();
}

function drawMaterialHatch(x, y, w, h, hatch) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = "rgba(6, 10, 20, 0.28)";
  ctx.lineWidth = 1.5;
  if (hatch === "wood") {
    for (let yy = y + 8; yy < y + h; yy += 11) {
      ctx.beginPath();
      ctx.moveTo(x, yy);
      ctx.bezierCurveTo(x + w * 0.33, yy - 3, x + w * 0.66, yy + 3, x + w, yy);
      ctx.stroke();
    }
  } else if (hatch === "ice") {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    for (let i = -h; i < w; i += 22) {
      ctx.beginPath();
      ctx.moveTo(x + i, y);
      ctx.lineTo(x + i + h * 0.5, y + h);
      ctx.stroke();
    }
  } else if (hatch === "diagonal") {
    for (let i = -h; i < w; i += 14) {
      ctx.beginPath();
      ctx.moveTo(x + i, y + h);
      ctx.lineTo(x + i + h, y);
      ctx.stroke();
    }
  } else if (hatch === "cross") {
    for (let i = -h; i < w; i += 16) {
      ctx.beginPath();
      ctx.moveTo(x + i, y + h);
      ctx.lineTo(x + i + h, y);
      ctx.moveTo(x + i, y);
      ctx.lineTo(x + i + h, y + h);
      ctx.stroke();
    }
  } else if (hatch === "dots") {
    ctx.fillStyle = "rgba(243, 234, 214, 0.22)";
    for (let yy = y + 9; yy < y + h; yy += 13) {
      for (let xx = x + 9; xx < x + w; xx += 13) {
        ctx.beginPath();
        ctx.arc(xx, yy, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

function renderScene(evalData) {
  const uiScale = getUiScale();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== W_LOGICAL * dpr || canvas.height !== H_LOGICAL * dpr) {
    canvas.width = W_LOGICAL * dpr;
    canvas.height = H_LOGICAL * dpr;
  }
  ctx.save();
  ctx.scale(dpr, dpr);

  const fluid = getFluid();
  const grav = getGravity();

  // Background observatory gradient
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H_LOGICAL);
  bgGrad.addColorStop(0, "#0A1020");
  bgGrad.addColorStop(1, "#060A14");
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W_LOGICAL, H_LOGICAL);

  // Lab bench tabletop
  ctx.fillStyle = "#161E2E";
  ctx.fillRect(0, TANK.bottom, W_LOGICAL, H_LOGICAL - TANK.bottom);
  ctx.strokeStyle = "rgba(230, 184, 76, 0.45)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, TANK.bottom);
  ctx.lineTo(W_LOGICAL, TANK.bottom);
  ctx.stroke();

  // Depth ruler on left side of tank
  ctx.fillStyle = PALETTE.muted;
  ctx.font = "600 11px 'JetBrains Mono', ui-monospace, monospace";
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  for (let d = 0; d <= TANK_DEPTH + 1e-6; d += 0.25) {
    const yy = yMetersToCanvas(-d);
    const major = Math.abs(d * 2 - Math.round(d * 2)) < 1e-6;
    ctx.strokeStyle = major ? "rgba(243, 234, 214, 0.55)" : "rgba(148, 163, 184, 0.28)";
    ctx.lineWidth = major ? 1.5 : 1;
    ctx.beginPath();
    ctx.moveTo(TANK.left - (major ? 14 : 8), yy);
    ctx.lineTo(TANK.left - 2, yy);
    ctx.stroke();
    if (major) {
      ctx.fillText(d.toFixed(1) + " m", TANK.left - 18, yy);
    }
  }

  // Fluid fill inside glass tank
  const fluidTopY = TANK.surfaceY;
  const fGrad = ctx.createLinearGradient(0, fluidTopY, 0, TANK.bottom);
  if (fluid.id === "water") {
    fGrad.addColorStop(0, "rgba(86, 180, 233, 0.34)");
    fGrad.addColorStop(1, "rgba(18, 76, 128, 0.62)");
  } else if (fluid.id === "brine") {
    fGrad.addColorStop(0, "rgba(58, 168, 155, 0.38)");
    fGrad.addColorStop(1, "rgba(26, 98, 92, 0.68)");
  } else {
    fGrad.addColorStop(0, "rgba(230, 184, 76, 0.34)");
    fGrad.addColorStop(1, "rgba(130, 88, 28, 0.64)");
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(TANK.left + 3, TANK.bottom - 2);
  ctx.lineTo(TANK.left + 3, fluidTopY);
  for (let xx = TANK.left + 3; xx <= TANK.right - 3; xx += 10) {
    const wave = Math.sin(xx * 0.045 + appState.simTime * 2.4) * 2.2;
    ctx.lineTo(xx, fluidTopY + wave);
  }
  ctx.lineTo(TANK.right - 3, TANK.bottom - 2);
  ctx.closePath();
  ctx.fillStyle = fGrad;
  ctx.fill();

  // Fluid surface highlight line
  ctx.strokeStyle = fluid.colorHex;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  for (let xx = TANK.left + 3; xx <= TANK.right - 3; xx += 10) {
    const wave = Math.sin(xx * 0.045 + appState.simTime * 2.4) * 2.2;
    if (xx === TANK.left + 3) ctx.moveTo(xx, fluidTopY + wave);
    else ctx.lineTo(xx, fluidTopY + wave);
  }
  ctx.stroke();

  // Brine salt crystals on floor or Titan surface mist
  if (fluid.id === "brine") {
    ctx.fillStyle = "rgba(243, 234, 214, 0.35)";
    for (let i = 0; i < 24; i++) {
      const sx = TANK.left + 16 + ((i * 37) % (TANK.right - TANK.left - 32));
      const sy = TANK.bottom - 6 - (i % 4) * 2.5;
      ctx.fillRect(sx, sy, 4, 3);
    }
  } else if (fluid.id === "methane") {
    ctx.fillStyle = "rgba(230, 184, 76, 0.14)";
    for (let i = 0; i < 5; i++) {
      const mx = TANK.left + 55 + ((i * 85 + appState.simTime * 14) % (TANK.right - TANK.left - 110));
      ctx.beginPath();
      ctx.ellipse(mx, fluidTopY - 9 - (i % 2) * 5, 34, 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();

  // Fluid title tag in upper-left margin, clear of spring scale gantry
  ctx.fillStyle = PALETTE.ivory;
  ctx.font = "700 13px 'Inter', system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "top";
  ctx.fillText(fluid.name + " (" + fluid.rho + " kg/m^3)", 18, 16);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = "600 11px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillText(grav.shortLabel, 18, 35);
  ctx.fillText("P_0 = " + (fluid.P0 / 1000).toFixed(2) + " kPa", 18, 51);

  // Target depth zone in Submersible mode
  const cx = (TANK.left + TANK.right) * 0.5;
  if (appState.mode === "submersible") {
    const zTop = yMetersToCanvas(-TARGET_DEPTH_MIN);
    const zBot = yMetersToCanvas(-TARGET_DEPTH_MAX);
    const subInfo = analyzeSubmersible({ subId: appState.subId, ballastFraction: appState.ballastFraction, rhoFluid: fluid.rho, g: grav.g, P0: fluid.P0 });
    const inZone = appState.body.y <= -TARGET_DEPTH_MIN && appState.body.y >= -TARGET_DEPTH_MAX && subInfo.buoyancyState === "NEUTRAL" && Math.abs(appState.body.v) < 0.08;
    ctx.save();
    ctx.fillStyle = inZone ? "rgba(124, 232, 224, 0.16)" : "rgba(86, 180, 233, 0.08)";
    ctx.fillRect(TANK.left + 6, zTop, TANK.right - TANK.left - 12, zBot - zTop);
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = inZone ? PALETTE.ice : PALETTE.cyan;
    ctx.lineWidth = inZone ? 2 : 1.2;
    ctx.strokeRect(TANK.left + 6, zTop, TANK.right - TANK.left - 12, zBot - zTop);
    ctx.setLineDash([]);
    drawPillLabel(inZone ? "NEUTRAL BUOYANCY LOCKED" : "TARGET DEPTH ZONE (0.8-1.2 m)", TANK.right - 110, zTop - 13, {
      border: inZone ? PALETTE.ice : PALETTE.cyan,
      fg: inZone ? PALETTE.ice : PALETTE.cyan,
      bg: "rgba(6, 10, 20, 0.90)",
    });
    ctx.restore();
  }

  // Overflow spout + Catch beaker + Live Digital Scale (right of tank)
  const spoutX = TANK.right;
  const spoutY = TANK.surfaceY + 4;
  const beakerCx = 716;
  const beakerW = 136;
  const beakerH = 148;
  const scaleTopY = TANK.bottom - 58;
  const beakerBotY = scaleTopY - 4;
  const beakerTopY = beakerBotY - beakerH;

  // Spout tube
  ctx.strokeStyle = "rgba(184, 210, 236, 0.72)";
  ctx.lineWidth = 10;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(spoutX - 2, spoutY);
  ctx.quadraticCurveTo(spoutX + 46, spoutY + 4, beakerCx - 38, spoutY + 48);
  ctx.stroke();

  // Animated pouring fluid stream when V_disp > 0
  if (evalData.VDispL > 0.05) {
    const streamAlpha = appState.pourAnim > 0.05 ? 0.85 : 0.45;
    ctx.save();
    ctx.strokeStyle = fluid.colorHex;
    ctx.globalAlpha = streamAlpha;
    ctx.lineWidth = appState.pourAnim > 0.05 ? 6 : 3.5;
    ctx.beginPath();
    ctx.moveTo(spoutX + 4, spoutY + 1);
    ctx.quadraticCurveTo(spoutX + 46, spoutY + 6, beakerCx - 38, spoutY + 52);
    ctx.lineTo(beakerCx - 34, beakerBotY - 12);
    ctx.stroke();
    ctx.restore();
  }

  // Catch beaker fluid fill (proportional to V_disp up to 16 L)
  const fillFrac = clamp(evalData.VDispL / 16.0, 0, 0.94);
  const fillH = fillFrac * (beakerH - 14);
  if (fillH > 1) {
    ctx.fillStyle = fluid.colorHex;
    ctx.globalAlpha = 0.52;
    ctx.fillRect(beakerCx - beakerW / 2 + 5, beakerBotY - fillH - 3, beakerW - 10, fillH);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = fluid.colorHex;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(beakerCx - beakerW / 2 + 5, beakerBotY - fillH - 3);
    ctx.lineTo(beakerCx + beakerW / 2 - 5, beakerBotY - fillH - 3);
    ctx.stroke();
  }

  // Catch beaker glass outline & graduations
  ctx.strokeStyle = "rgba(215, 232, 248, 0.78)";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(beakerCx - beakerW / 2, beakerTopY);
  ctx.lineTo(beakerCx - beakerW / 2, beakerBotY);
  ctx.lineTo(beakerCx + beakerW / 2, beakerBotY);
  ctx.lineTo(beakerCx + beakerW / 2, beakerTopY);
  ctx.stroke();

  // Graduations on beaker
  ctx.fillStyle = PALETTE.muted;
  ctx.font = "600 10px 'JetBrains Mono', ui-monospace, monospace";
  ctx.textAlign = "right";
  for (let L = 4; L <= 12; L += 4) {
    const gy = beakerBotY - (L / 16) * (beakerH - 14) - 3;
    ctx.strokeStyle = "rgba(243, 234, 214, 0.45)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(beakerCx + beakerW / 2 - 14, gy);
    ctx.lineTo(beakerCx + beakerW / 2 - 3, gy);
    ctx.stroke();
    ctx.fillText(L + "L", beakerCx + beakerW / 2 - 18, gy + 3);
  }

  // Beaker header label
  ctx.fillStyle = PALETTE.ivory;
  ctx.font = "700 12px 'Inter', system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Overflow Catch Beaker", beakerCx, beakerTopY - 22);
  ctx.fillStyle = PALETTE.cyan;
  ctx.font = "700 12px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillText("V_disp = " + evalData.VDispL.toFixed(2) + " L", beakerCx, beakerTopY - 7);

  // Digital Weight Scale beneath catch beaker
  const scaleW = 196;
  const scaleH = 58;
  drawRoundedRect(beakerCx - scaleW / 2, scaleTopY, scaleW, scaleH, 10);
  ctx.fillStyle = "#1E293B";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = PALETTE.brass;
  ctx.stroke();

  // LCD screen inside scale
  drawRoundedRect(beakerCx - scaleW / 2 + 12, scaleTopY + 10, scaleW - 24, 38, 6);
  ctx.fillStyle = "#08121E";
  ctx.fill();
  ctx.strokeStyle = "rgba(86, 180, 233, 0.5)";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = PALETTE.cyan;
  ctx.font = "700 16px 'JetBrains Mono', ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("W_disp = " + evalData.WDisp.toFixed(2) + " N", beakerCx, scaleTopY + 24);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = "600 10px 'JetBrains Mono', ui-monospace, monospace";
  ctx.fillText("= Buoyant Force F_b", beakerCx, scaleTopY + 40);

  // Object geometry in canvas pixels using exact piecewise waterline mapping (0.0% f_sub error)
  const objHpx = clamp(appState.body.H * TANK.pxPerMeter, 46, 110);
  const objWpx = appState.mode === "submersible" ? 156 : objHpx;
  const objBotY = mapVisualBottomY({
    y: appState.body.y,
    H: appState.body.H,
    tankDepth: TANK_DEPTH,
    surfaceY: TANK.surfaceY,
    floorY: TANK.bottom,
    visualH: objHpx,
    yDown: true,
  });
  const objTopY = objBotY - objHpx;
  const objLeftX = cx - objWpx / 2;
  const objMidY = (objTopY + objBotY) * 0.5;

  // Overhead Brass Spring Scale (in Blocks / Challenges mode)
  const gantryY = 14;
  const gantryH = 44;
  const scaleCap = springScaleCaption({
    Fg: evalData.Fg,
    Fb: evalData.Fb,
    WApp: evalData.WApp,
    heldOnScale: appState.heldOnScale,
  });
  const gantryW = scaleCap.slack ? 316 : 196;
  const gantryVisible = appState.mode !== "submersible" && (appState.showScale || appState.heldOnScale);

  if (gantryVisible) {
    drawRoundedRect(cx - gantryW / 2, gantryY, gantryW, gantryH, 9);
    ctx.fillStyle = "#18222E";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = scaleCap.slack ? PALETTE.amber : appState.heldOnScale ? PALETTE.brass : "rgba(230, 184, 76, 0.45)";
    ctx.stroke();

    ctx.fillStyle = scaleCap.slack ? PALETTE.amber : PALETTE.brass;
    ctx.font = "700 13px 'JetBrains Mono', ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(scaleCap.title, cx, gantryY + 15);
    ctx.fillStyle = PALETTE.muted;
    ctx.font = "600 10px 'JetBrains Mono', ui-monospace, monospace";
    ctx.fillText(scaleCap.subtitle, cx, gantryY + 32);

    if (appState.heldOnScale) {
      ctx.strokeStyle = scaleCap.slack ? PALETTE.amber : PALETTE.brass;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, gantryY + gantryH);
      if (scaleCap.slack) {
        ctx.setLineDash([5, 4]);
        ctx.quadraticCurveTo(cx + 16, (gantryY + gantryH + objTopY) * 0.5, cx, objTopY);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        const coils = 7;
        const coilEnd = Math.min(objTopY - 12, gantryY + gantryH + 42);
        for (let i = 1; i <= coils; i++) {
          const cy = gantryY + gantryH + ((coilEnd - (gantryY + gantryH)) * i) / coils;
          const ox = i % 2 === 0 ? -7 : 7;
          ctx.lineTo(cx + ox, cy);
        }
        ctx.lineTo(cx, objTopY);
        ctx.stroke();
      }
    }
  }

  // Draw the Block or Submersible
  if (appState.mode === "submersible") {
    // Conning tower
    drawRoundedRect(cx - 22, objTopY - 18, 44, 22, 6);
    ctx.fillStyle = "#334155";
    ctx.fill();
    ctx.strokeStyle = PALETTE.brass;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Main capsule hull
    drawRoundedRect(objLeftX, objTopY, objWpx, objHpx, objHpx * 0.45);
    ctx.fillStyle = "#243044";
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = PALETTE.brass;
    ctx.stroke();

    // Cutaway internal ballast chamber
    const chW = 86;
    const chH = objHpx - 18;
    const chX = cx - chW / 2;
    const chY = objTopY + 9;
    drawRoundedRect(chX, chY, chW, chH, 6);
    ctx.fillStyle = "#0B1120";
    ctx.fill();
    ctx.strokeStyle = PALETTE.silver;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    const bFillH = clamp(appState.ballastFraction, 0, 1) * (chH - 4);
    if (bFillH > 1) {
      ctx.fillStyle = fluid.colorHex;
      ctx.globalAlpha = 0.78;
      ctx.fillRect(chX + 2, chY + chH - bFillH - 2, chW - 4, bFillH);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = PALETTE.ivory;
    ctx.font = "700 11px 'JetBrains Mono', ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("BALLAST " + (appState.ballastFraction * 100).toFixed(0) + "%", cx, objMidY);

    // Front viewport porthole
    ctx.beginPath();
    ctx.arc(objLeftX + objWpx - 20, objMidY, 9, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.ice;
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.brass;
    ctx.stroke();
  } else {
    const mat = MATERIALS[appState.materialId];
    const fill = appState.customColor || (mat ? mat.colorHex : "#A78BFA");
    const hatch = appState.customHatch || (mat ? mat.hatch : "diagonal");
    const placard = appState.customLabel || (mat ? mat.placard : Math.round(appState.mass / appState.volume) + " kg/m^3");

    drawRoundedRect(objLeftX, objTopY, objWpx, objHpx, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    drawMaterialHatch(objLeftX, objTopY, objWpx, objHpx, hatch);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = PALETTE.ivory;
    ctx.stroke();

    drawPillLabel(placard, cx, objMidY, {
      border: PALETTE.brass,
      fg: PALETTE.ivory,
      bg: "rgba(11, 17, 32, 0.88)",
    });
  }

  // Inward Hydrostatic Pressure Arrows (Signal Amber #E69F00)
  if (appState.showPressure && evalData.fSub > 0.02) {
    const maxGauge = Math.max(100, fluid.rho * grav.g * TANK_DEPTH);
    const arrowLenAtDepth = (hM) => {
      if (hM <= 0) return 0;
      const gauge = fluid.rho * grav.g * hM;
      return 16 + clamp(gauge / maxGauge, 0, 1) * 40;
    };

    const rawBotLen = arrowLenAtDepth(evalData.hBot);
    const botLen = evalData.onFloor ? Math.min(rawBotLen, 28) : Math.min(rawBotLen, 42);
    for (const frac of [0.28, 0.5, 0.72]) {
      const ax = objLeftX + objWpx * frac;
      drawArrow(ax, objBotY + botLen + 4, ax, objBotY + 3, { color: PALETTE.amber, width: 2.6, headSize: 8 });
    }
    const pBotPillY = Math.min(H_LOGICAL - 44, objBotY + botLen + 20 * uiScale);
    drawPillLabel("P_bot = " + (evalData.PBot / 1000).toFixed(2) + " kPa", cx, pBotPillY, {
      border: PALETTE.amber,
      fg: PALETTE.amber,
      scale: uiScale,
    });

    if (evalData.hTop > 0.01) {
      const topLen = arrowLenAtDepth(evalData.hTop);
      for (const frac of [0.28, 0.5, 0.72]) {
        const ax = objLeftX + objWpx * frac;
        drawArrow(ax, objTopY - topLen - 4, ax, objTopY - 3, { color: PALETTE.amber, width: 2.6, headSize: 8 });
      }
      drawPillLabel("P_top = " + (evalData.PTop / 1000).toFixed(2) + " kPa", cx, Math.max(TANK.surfaceY + 14, objTopY - topLen - 18 * uiScale), {
        border: PALETTE.amber,
        fg: PALETTE.amber,
        scale: uiScale,
      });
    }

    const subTopY = Math.max(objTopY, TANK.surfaceY + 6);
    const subH = objBotY - subTopY;
    if (subH > 20) {
      for (const frac of [0.3, 0.72]) {
        const sy = subTopY + subH * frac;
        const hHere = Math.max(0.02, -canvasYToMeters(sy));
        const sLen = arrowLenAtDepth(hHere);
        drawArrow(objLeftX - sLen - 4, sy, objLeftX - 3, sy, { color: PALETTE.amber, width: 2.2, headSize: 7 });
        drawArrow(objLeftX + objWpx + sLen + 4, sy, objLeftX + objWpx + 3, sy, { color: PALETTE.amber, width: 2.2, headSize: 7 });
      }
    }
  }

  // Colorblind-safe Free-Body Diagram Vectors (F_b left, F_g/T right with generous clearance from P_top/P_bot)
  if (appState.showVectors) {
    const refForce = Math.max(10, evalData.Fg, evalData.Fb);
    const forceToPx = (f) => clamp((f / refForce) * 84, 18, 88);

    if (evalData.Fb > 0.05) {
      const fbLen = forceToPx(evalData.Fb);
      const vx = Math.max(TANK.left + 56, objLeftX - 104);
      drawArrow(vx, objMidY, vx, objMidY - fbLen, { color: PALETTE.cyan, width: 4, doubleHead: true, headSize: 11 });
      let fbPillY = objMidY - fbLen - 16 * uiScale;
      const collidesGantry = gantryVisible && (fbPillY - 14 * uiScale < gantryY + gantryH + 8) && (vx + 60 * uiScale > cx - gantryW / 2 - 8);
      if (collidesGantry || fbPillY < TANK.top - 12) {
        fbPillY = objMidY + 22 * uiScale;
      }
      drawPillLabel("F_b " + evalData.Fb.toFixed(1) + " N", vx, fbPillY, { border: PALETTE.cyan, fg: PALETTE.cyan, scale: uiScale });
    }

    if (evalData.Fg > 0.05) {
      const maxDownSpace = Math.max(24, (H_LOGICAL - 56) - objMidY);
      const fgLen = Math.min(forceToPx(evalData.Fg), maxDownSpace);
      const vx = Math.min(TANK.right - 56, objLeftX + objWpx + 104);
      drawArrow(vx, objMidY, vx, objMidY + fgLen, { color: PALETTE.vermilion, width: 4, headSize: 11 });
      const fgPillY = Math.min(H_LOGICAL - 42, objMidY + fgLen + 16 * uiScale);
      drawPillLabel("F_g " + evalData.Fg.toFixed(1) + " N", vx, fgPillY, { border: PALETTE.vermilion, fg: "#FF9F7A", scale: uiScale });
    }

    const supportForce = appState.heldOnScale ? evalData.WApp : evalData.NFloor;
    if (supportForce > 0.05) {
      const sLen = forceToPx(supportForce);
      const vx = Math.min(TANK.right - 56, objLeftX + objWpx + 104);
      const lbl = appState.heldOnScale ? "T " : "F_N ";
      drawArrow(vx, objMidY, vx, objMidY - sLen, { color: PALETTE.brass, width: 3.5, dashed: true, headSize: 10 });
      let supPillY = objMidY - sLen - 16 * uiScale;
      if (gantryVisible && supPillY - 14 * uiScale < gantryY + gantryH + 8) {
        supPillY = Math.max(TANK.surfaceY + 14, objMidY - sLen + 20 * uiScale);
      }
      drawPillLabel(lbl + supportForce.toFixed(1) + " N", vx, supPillY, { border: PALETTE.brass, fg: PALETTE.brass, scale: uiScale });
    }
  }

  // Outer Glass Tank Walls (drawn on top for crisp glass frame)
  ctx.strokeStyle = "rgba(215, 232, 248, 0.85)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(TANK.left, TANK.top);
  ctx.lineTo(TANK.left, TANK.bottom);
  ctx.lineTo(TANK.right, TANK.bottom);
  ctx.lineTo(TANK.right, TANK.surfaceY + 14);
  ctx.moveTo(TANK.right, TANK.top);
  ctx.lineTo(TANK.right, TANK.surfaceY - 4);
  ctx.stroke();

  ctx.restore();
}

function updateTelemetryDOM(evalData) {
  const fluid = getFluid();
  const grav = getGravity();

  els.readFb.textContent = evalData.Fb.toFixed(2) + " N";
  els.readWdisp.textContent = "Overflow Scale: " + evalData.WDisp.toFixed(2) + " N";
  els.readFg.textContent = evalData.Fg.toFixed(2) + " N";
  els.readWapp.textContent =
    (appState.heldOnScale ? "Spring Scale T: " : "Apparent W_app: ") + evalData.WApp.toFixed(2) + " N";
  els.readFsub.textContent = (evalData.fSub * 100).toFixed(1) + "%";
  els.readVdisp.textContent =
    evalData.VDispL.toFixed(2) + " L / " + (appState.body.volume * 1000).toFixed(1) + " L";
  els.readPressure.textContent =
    (evalData.PTop / 1000).toFixed(2) + " / " + (evalData.PBot / 1000).toFixed(2) + " kPa";
  els.readPnet.textContent = "Delta P * A = " + evalData.FPressureNet.toFixed(2) + " N";

  let stateText = "FLOATS";
  if (appState.mode === "submersible") {
    const subInfo = analyzeSubmersible({ subId: appState.subId, ballastFraction: appState.ballastFraction, rhoFluid: fluid.rho, g: grav.g, P0: fluid.P0 });
    stateText = subInfo.buoyancyState;
  } else {
    const rhoObj = appState.body.mass / appState.body.volume;
    stateText = rhoObj < fluid.rho - 1e-6 ? "FLOATS" : Math.abs(rhoObj - fluid.rho) <= 1e-6 ? "NEUTRAL" : "SINKS";
  }
  els.statePill.textContent = stateText;
  els.statePill.dataset.state = stateText;
}

// Main simulation loop (fixed 120 Hz RK4 accumulator)
let lastTime = performance.now();
let accum = 0;

function tick(now) {
  const frameDt = Math.min((now - lastTime) / 1000, 0.05);
  lastTime = now;
  appState.simTime += frameDt;

  if (appState.mode === "submersible") {
    let changed = false;
    if (appState.valveFloodHeld) {
      appState.ballastFraction = clamp(appState.ballastFraction + frameDt * 0.25, 0, 1);
      changed = true;
    }
    if (appState.valveBlowHeld) {
      appState.ballastFraction = clamp(appState.ballastFraction - frameDt * 0.25, 0, 1);
      changed = true;
    }
    if (changed) {
      syncBodyParameters({ resetPosition: false });
      updateControlsUI();
    }
  }

  const fluid = getFluid();
  const grav = getGravity();
  const heldY = appState.heldOnScale && appState.mode !== "submersible"
    ? -(appState.heldTopDepth + appState.body.H)
    : null;

  accum += frameDt;
  let evalData = appState.lastEval;
  while (accum >= DEFAULT_DT) {
    evalData = stepBodyRK4(appState.body, {
      rhoFluid: fluid.rho,
      g: grav.g,
      P0: fluid.P0,
      dt: DEFAULT_DT,
      tankDepth: TANK_DEPTH,
      heldY: appState.dragging ? appState.body.y : heldY,
    });
    accum -= DEFAULT_DT;
  }
  if (!evalData) {
    evalData = evaluateBodyAtY(appState.body, { rhoFluid: fluid.rho, g: grav.g, P0: fluid.P0, tankDepth: TANK_DEPTH });
  }
  appState.lastEval = evalData;

  if (Math.abs(evalData.VDispL - appState.prevVDisp) > 0.02) {
    appState.pourAnim = 1.0;
  } else {
    appState.pourAnim = Math.max(0, appState.pourAnim - frameDt * 1.5);
  }
  appState.prevVDisp = evalData.VDispL;

  renderScene(evalData);
  updateTelemetryDOM(evalData);
  requestAnimationFrame(tick);
}

async function initVRIntegration() {
  const params = new URLSearchParams(window.location.search);
  const xrsim = params.get("xrsim") === "1";

  try {
    const vrMod = await import("./vr/vr-entry.js");
    await vrMod.mountBuoyancyVR({
      buttonContainer: els.vrBtnSlot,
      simContainer: document.getElementById("vr-sim-root"),
      desktopShell: document.getElementById("app"),
      xrsim,
    });
  } catch (err) {
    console.error("VR integration load error:", err);
  }
}

window.__buoyancyDesktop = {
  getState: () => ({
    mode: appState.mode,
    fluidId: appState.fluidId,
    gravityId: appState.gravityId,
    materialId: appState.materialId,
    subId: appState.subId,
    ballastFraction: appState.ballastFraction,
    eval: appState.lastEval,
  }),
  selectMode,
  selectFluid,
  selectGravity,
  selectMaterial,
  setSubmersible(subId, ballastFraction) {
    selectMode("submersible");
    appState.subId = subId;
    if (subId === "titan_sub") selectFluid("methane", { autoGravity: true });
    appState.ballastFraction = clamp(ballastFraction, 0, 1);
    syncBodyParameters({ resetPosition: true });
    updateControlsUI();
  },
  applyMisconception,
};

syncBodyParameters({ resetPosition: false });
updateControlsUI();
initVRIntegration();
requestAnimationFrame(tick);

// Guided prediction, Reset button, and Exit Ticket CER Completion Card (2SOC + Rehoboam)
(() => {
  let prediction = "";
  let selfRating = "";
  const challengesTried = new Set();

  document.querySelectorAll("[data-predict]").forEach((btn) => {
    btn.addEventListener("click", () => {
      prediction = btn.dataset.predict || "";
      document.querySelectorAll("[data-predict]").forEach((b) => b.classList.toggle("active", b === btn));
      const p = document.getElementById("guided-predict-prompt");
      if (p) p.textContent = "Predicted: " + (prediction === "float" ? "Float" : "Sink") + ". Now press Drop Block to test!";
    });
  });

  const resetBtn = document.getElementById("btn-reset");
  if (resetBtn) {
    resetBtn.addEventListener("click", () => {
      const pineBtn = document.querySelector('[data-material="pine"]');
      const waterBtn = document.querySelector('[data-fluid="water"]');
      const earthBtn = document.querySelector('[data-gravity="earth"]');
      const dropBtn = document.getElementById("btn-drop");
      if (waterBtn) waterBtn.click();
      if (earthBtn) earthBtn.click();
      if (pineBtn) pineBtn.click();
      if (dropBtn) dropBtn.click();
    });
  }

  document.querySelectorAll("[data-challenge]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.challenge) challengesTried.add(btn.dataset.challenge);
    });
  });

  document.querySelectorAll("#buoyancy-self-rating [data-self]").forEach((btn) => {
    btn.addEventListener("click", () => {
      selfRating = btn.dataset.self || "";
      document.querySelectorAll("#buoyancy-self-rating [data-self]").forEach((b) => b.classList.toggle("active", b === btn));
    });
  });

  const submitCer = document.getElementById("btn-submit-cer");
  if (submitCer) {
    submitCer.addEventListener("click", () => {
      const card = document.getElementById("buoyancy-completion-card");
      const cerInput = document.getElementById("buoyancy-cer-input");
      if (!card) return;
      const cerLen = cerInput ? cerInput.value.trim().length : 0;
      card.hidden = false;
      card.innerHTML =
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;">' +
        '<strong style="color:#E6A82E;">Completion Card</strong>' +
        '<span style="background:#E6A82E;color:#0B1018;font-weight:700;padding:3px 10px;border-radius:6px;font-size:13px;">Show teacher</span>' +
        "</div>" +
        '<div style="font-size:14px;line-height:1.45;">' +
        "<div><strong>Steps Done:</strong> " + challengesTried.size + "/4 challenges" + (prediction ? " + Pine prediction" : "") + "</div>" +
        "<div><strong>Steel Ship CER:</strong> " + (cerLen > 0 ? "Written (" + cerLen + " chars)" : "Discuss with teacher") + "</div>" +
        "<div><strong>Self-Rating:</strong> " + (selfRating || "Not selected") + "</div>" +
        "</div>";
    });
  }
})();
