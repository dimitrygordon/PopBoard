// Natural Selection Simulator page wiring.

import { forwardStudyQuery } from "../board-return.js?v=20261022a";
import {
  PRESETS, ENERGY_START, createWorld, startDay, stepWorld, runDay, setConfig, energyCost
} from "./ns-engine.js";
import { drawArena, hitBlob, speedColor, speedT } from "./ns-render.js";
import { drawPopulation, drawTraits, drawScatter, createScatterState } from "./ns-charts.js";

const $ = (id) => document.getElementById(id);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const mobileMq = window.matchMedia("(max-width: 767px)");

const STATE_LABEL = {
  foraging: "Foraging",
  hunting: "Hunting",
  fleeing: "Fleeing",
  returning: "Returning home",
  home: "Home",
  starved: "Starved",
  eaten: "Eaten"
};

let world = createWorld({ seed: Date.now() % 100000, presetId: 1 });
let playing = true;
let simSpeed = "1";
let selectedId = null;
let hits = [];
let selectedPos = null;
let scatter = createScatterState();
let dragging = false;
let lastPtr = null;
let mobileTab = "controls";
let sheetOpen = false;

function isMobile() { return mobileMq.matches; }

function living() { return world.blobs.filter((b) => b.alive); }

function syncControlsFromWorld() {
  const c = world.config;
  const pairs = [
    ["foodSlider", "foodOut", c.foodPerDay, String(c.foodPerDay)],
    ["foodSliderM", "foodOutM", c.foodPerDay, String(c.foodPerDay)],
    ["gradualSlider", "gradualOut", c.gradualFoodChange, `${c.gradualFoodChange} / 2 d`],
    ["gradualSliderM", "gradualOutM", c.gradualFoodChange, `${c.gradualFoodChange} / 2 d`],
    ["popSlider", "popOut", c.initialPopulation, String(c.initialPopulation)],
    ["popSliderM", "popOutM", c.initialPopulation, String(c.initialPopulation)],
    ["mutSlider", "mutOut", c.mutationRate, c.mutationRate.toFixed(2)],
    ["mutSliderM", "mutOutM", c.mutationRate, c.mutationRate.toFixed(2)]
  ];
  for (const [id, out, val, text] of pairs) {
    if ($(id)) $(id).value = val;
    if ($(out)) $(out).textContent = text;
  }
  setToggle("togSpeed", c.mutateSpeed);
  setToggle("togSize", c.mutateSize);
  setToggle("togSense", c.mutateSense);
  setToggle("togRings", c.senseRings);
  setToggle("togSpeedM", c.mutateSpeed);
  setToggle("togSizeM", c.mutateSize);
  setToggle("togSenseM", c.mutateSense);
  setToggle("togRingsM", c.senseRings);
  $$("[data-preset]").forEach((btn) => btn.setAttribute("aria-pressed", String(Number(btn.dataset.preset) === world.presetId)));
  const preset = PRESETS[world.presetId];
  $("presetLoaded").textContent = `Preset ${world.presetId} loaded`;
  $("presetCardKicker").textContent = `Preset ${world.presetId} of 5`;
  $("presetCardName").textContent = preset.name;
  const hint = document.querySelector(".ns-hint-desktop");
  if (hint) {
    const bits = [];
    if (c.mutateSpeed) bits.push("Speed");
    if (c.mutateSize) bits.push("Size");
    if (c.mutateSense) bits.push("Sense");
    hint.textContent = bits.length ? `Preset ${world.presetId}: ${bits.join(" + ")} mutations` : `Preset ${world.presetId}: no mutations`;
  }
}

function setToggle(id, on) {
  const el = $(id);
  if (el) el.setAttribute("aria-pressed", String(!!on));
}

function applyPreset(id) {
  const rings = world.config.senseRings;
  world = createWorld({ seed: (world.seed + 17) >>> 0, presetId: id, senseRings: rings });
  selectedId = null;
  startDay(world);
  syncControlsFromWorld();
  updateHud();
}

function resetSim() {
  applyPreset(world.presetId);
}

function updateHud() {
  $("statDay").textContent = String(world.day);
  $("statBlobs").textContent = String(living().length);
  $("statFood").textContent = String(world.foodSpawned || world.config.foodPerDay);
  $("daylightFill").style.width = `${Math.round((world.daylight || 0) * 100)}%`;
  $("playBtn").textContent = playing ? "Pause" : "Play";
  $("playBtnM").textContent = playing ? "Pause" : "Play";
  $("playBtnM").setAttribute("aria-label", playing ? "Pause" : "Play");
}

function resizeCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.floor(rect.width));
  const h = Math.max(1, Math.floor(rect.height));
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function draw() {
  const canvas = $("arenaCanvas");
  const { ctx, w, h } = resizeCanvas(canvas);
  const result = drawArena(ctx, world, w, h, { selectedId, senseRings: world.config.senseRings });
  hits = result.hits;
  selectedPos = result.selectedPos;
  if (selectedPos && selectedId && !isMobile()) {
    const insp = $("inspector");
    if (!insp.hidden) {
      ctx.save();
      ctx.setLineDash([2, 4]);
      ctx.strokeStyle = "rgba(255,241,208,0.7)";
      ctx.beginPath();
      ctx.moveTo(selectedPos.x, selectedPos.y);
      ctx.lineTo(insp.offsetLeft, insp.offsetTop + 24);
      ctx.stroke();
      ctx.restore();
    }
  }
  if (!isMobile() || mobileTab === "charts") {
    drawPopulation($("popChart"), world.history);
    drawTraits($("traitChart"), world.history);
  }
  if (!isMobile() || mobileTab === "3d") {
    drawScatter($("scatterCanvas"), living(), scatter);
  }
  const last = world.history[world.history.length - 1];
  if (last) {
    $("popSummary").textContent = `Day ${last.day}: ${last.population} living blobs, ${last.food} food available.`;
    $("traitSummary").textContent = `Day ${last.day}: average speed ${last.speed.mean.toFixed(2)}, size ${last.size.mean.toFixed(2)}, sense ${last.sense.mean.toFixed(2)}.`;
  }
  updateInspector();
}

function selectedBlob() {
  return living().find((b) => b.id === selectedId) || null;
}

function fillInspector(blob) {
  $("inspName").textContent = `Blob ${blob.id}`;
  $("inspGen").textContent = `Gen ${blob.gen}`;
  $("inspAvatar").style.background = speedColor(speedT(blob.speed));
  $("valSpeed").textContent = blob.speed.toFixed(2);
  $("valSize").textContent = blob.size.toFixed(2);
  $("valSense").textContent = blob.sense.toFixed(2);
  $("barSpeed").style.width = `${Math.round(speedT(blob.speed) * 100)}%`;
  $("barSize").style.width = `${Math.round(((blob.size - 0.38) / 1.77) * 100)}%`;
  $("barSense").style.width = `${Math.round(((blob.sense - 0.12) / 2.28) * 100)}%`;
  const pct = Math.max(0, Math.round((blob.energy / ENERGY_START) * 100));
  $("valEnergy").textContent = `${pct}%`;
  $("barEnergy").style.width = `${pct}%`;
  $("valBurn").textContent = energyCost(blob.size, blob.speed, blob.sense).toFixed(2);
  $("valFood").textContent = `${blob.food} / 2`;
  $("valState").textContent = STATE_LABEL[blob.state] || blob.state;
}

function updateInspector() {
  const blob = selectedBlob();
  const row = $("inspectorRow");
  if (!blob) {
    $("inspector").hidden = true;
    row.hidden = true;
    $("inspSheet").hidden = true;
    sheetOpen = false;
    return;
  }
  fillInspector(blob);
  if (isMobile()) {
    $("inspector").hidden = true;
    row.hidden = false;
    $("rowAvatar").style.background = speedColor(speedT(blob.speed));
    $("rowText").textContent = `Blob ${blob.id}  v ${blob.speed.toFixed(2)}  s ${blob.size.toFixed(2)}  r ${blob.sense.toFixed(2)}  Food ${blob.food}/2`;
    if (sheetOpen) {
      $("inspSheet").hidden = false;
      $("inspSheet").innerHTML = $("inspector").innerHTML;
      $("inspSheet").querySelector("#inspClose")?.addEventListener("click", closeInspector);
    }
  } else {
    row.hidden = true;
    $("inspector").hidden = false;
    $("inspSheet").hidden = true;
  }
}

function closeInspector() {
  selectedId = null;
  sheetOpen = false;
  updateInspector();
}

function layoutMobile() {
  const mobile = isMobile();
  $("pageTitle").textContent = mobile ? "Natural Selection" : "Natural Selection Simulator";
  $("pageSub").textContent = mobile ? "Simulator: blobs, food, and evolving traits" : "A sandbox of blobs, food, and evolving traits";
  document.querySelector(".ns-desktop-controls").hidden = mobile;
  $("chartsRow").hidden = mobile && mobileTab === "controls";
  $("panelPop").hidden = mobile && mobileTab !== "charts";
  $("panelTraits").hidden = mobile && mobileTab !== "charts";
  $("panel3d").hidden = mobile && mobileTab !== "3d";
  $("panelControls").hidden = !mobile || mobileTab !== "controls";
  $("tabControls").setAttribute("aria-selected", String(mobileTab === "controls"));
  $("tabCharts").setAttribute("aria-selected", String(mobileTab === "charts"));
  $("tab3d").setAttribute("aria-selected", String(mobileTab === "3d"));
}

function stepsPerFrame() {
  if (simSpeed === "fast") return 0;
  return Number(simSpeed) || 1;
}

function tick() {
  if (playing) {
    if (world.phase !== "forage") startDay(world);
    if (simSpeed === "fast") {
      for (let d = 0; d < 6; d++) {
        if (world.phase !== "forage") startDay(world);
        runDay(world);
      }
    } else {
      const n = stepsPerFrame();
      for (let i = 0; i < n; i++) {
        if (world.phase !== "forage") startDay(world);
        stepWorld(world);
      }
    }
  }
  updateHud();
  draw();
  requestAnimationFrame(tick);
}

function bindSlider(id, outId, apply, format) {
  const el = $(id);
  if (!el) return;
  el.addEventListener("input", () => {
    const v = Number(el.value);
    $(outId).textContent = format(v);
    apply(v);
  });
}

function bindToggle(id, key, rebuild) {
  const el = $(id);
  if (!el) return;
  el.addEventListener("click", () => {
    const on = el.getAttribute("aria-pressed") !== "true";
    setConfig(world, { [key]: on });
    syncControlsFromWorld();
    if (rebuild) resetSim();
  });
}

$("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  const qs = forwardStudyQuery(location.search).toString();
  history.replaceState(null, "", qs ? "?" + qs : location.pathname);
  location.href = "study.html" + location.search;
});

$$("[data-preset]").forEach((btn) => btn.addEventListener("click", () => applyPreset(Number(btn.dataset.preset))));
$("playBtn").addEventListener("click", () => { playing = !playing; updateHud(); });
$("playBtnM").addEventListener("click", () => { playing = !playing; updateHud(); });
$("stepBtn").addEventListener("click", () => { playing = false; if (world.phase === "forage") { while (world.phase === "forage") stepWorld(world); } else { runDay(world); } updateHud(); draw(); });
$("stepBtnM").addEventListener("click", () => $("stepBtn").click());
$("resetBtn").addEventListener("click", resetSim);
$("resetBtnM").addEventListener("click", resetSim);
$$("[data-speed]").forEach((btn) => btn.addEventListener("click", () => {
  simSpeed = btn.dataset.speed;
  $$("[data-speed]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.speed === simSpeed)));
}));

bindSlider("foodSlider", "foodOut", (v) => { setConfig(world, { foodPerDay: v, suddenDrop: false }); $("foodSliderM").value = v; $("foodOutM").textContent = String(v); }, String);
bindSlider("foodSliderM", "foodOutM", (v) => { setConfig(world, { foodPerDay: v, suddenDrop: false }); $("foodSlider").value = v; $("foodOut").textContent = String(v); }, String);
bindSlider("gradualSlider", "gradualOut", (v) => { setConfig(world, { gradualFoodChange: v }); $("gradualSliderM").value = v; $("gradualOutM").textContent = `${v} / 2 d`; }, (v) => `${v} / 2 d`);
bindSlider("gradualSliderM", "gradualOutM", (v) => { setConfig(world, { gradualFoodChange: v }); $("gradualSlider").value = v; $("gradualOut").textContent = `${v} / 2 d`; }, (v) => `${v} / 2 d`);
bindSlider("popSlider", "popOut", (v) => { setConfig(world, { initialPopulation: v }); $("popSliderM").value = v; $("popOutM").textContent = String(v); }, String);
bindSlider("popSliderM", "popOutM", (v) => { setConfig(world, { initialPopulation: v }); $("popSlider").value = v; $("popOut").textContent = String(v); }, String);
bindSlider("mutSlider", "mutOut", (v) => { setConfig(world, { mutationRate: v }); $("mutSliderM").value = v; $("mutOutM").textContent = v.toFixed(2); }, (v) => v.toFixed(2));
bindSlider("mutSliderM", "mutOutM", (v) => { setConfig(world, { mutationRate: v }); $("mutSlider").value = v; $("mutOut").textContent = v.toFixed(2); }, (v) => v.toFixed(2));

bindToggle("togSpeed", "mutateSpeed", false);
bindToggle("togSize", "mutateSize", false);
bindToggle("togSense", "mutateSense", false);
bindToggle("togRings", "senseRings", false);
bindToggle("togSpeedM", "mutateSpeed", false);
bindToggle("togSizeM", "mutateSize", false);
bindToggle("togSenseM", "mutateSense", false);
bindToggle("togRingsM", "senseRings", false);

$("tabControls").addEventListener("click", () => { mobileTab = "controls"; layoutMobile(); draw(); });
$("tabCharts").addEventListener("click", () => { mobileTab = "charts"; layoutMobile(); draw(); });
$("tab3d").addEventListener("click", () => { mobileTab = "3d"; layoutMobile(); draw(); });

$("arenaCanvas").addEventListener("click", (e) => {
  const rect = $("arenaCanvas").getBoundingClientRect();
  const hit = hitBlob(hits, e.clientX - rect.left, e.clientY - rect.top);
  if (hit) selectedId = hit.id;
  else closeInspector();
  updateInspector();
});
$("inspClose").addEventListener("click", closeInspector);
$("inspectorRow").addEventListener("click", () => { sheetOpen = true; updateInspector(); });
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") closeInspector();
});

const scatterCanvas = $("scatterCanvas");
scatterCanvas.addEventListener("pointerdown", (e) => {
  dragging = true;
  lastPtr = { x: e.clientX, y: e.clientY };
  scatterCanvas.setPointerCapture(e.pointerId);
});
scatterCanvas.addEventListener("pointermove", (e) => {
  if (!dragging || !lastPtr) return;
  scatter.yaw += (e.clientX - lastPtr.x) * 0.01;
  scatter.pitch = Math.max(-1.1, Math.min(1.1, scatter.pitch + (e.clientY - lastPtr.y) * 0.01));
  lastPtr = { x: e.clientX, y: e.clientY };
});
scatterCanvas.addEventListener("pointerup", () => { dragging = false; lastPtr = null; });
scatterCanvas.addEventListener("wheel", (e) => {
  e.preventDefault();
  scatter.zoom = Math.max(0.6, Math.min(2.2, scatter.zoom * (e.deltaY > 0 ? 0.92 : 1.08)));
}, { passive: false });
scatterCanvas.addEventListener("dblclick", () => { scatter = createScatterState(); });
scatterCanvas.addEventListener("keydown", (e) => {
  if (e.key === "ArrowLeft") scatter.yaw -= 0.12;
  if (e.key === "ArrowRight") scatter.yaw += 0.12;
  if (e.key === "ArrowUp") scatter.pitch -= 0.12;
  if (e.key === "ArrowDown") scatter.pitch += 0.12;
});

mobileMq.addEventListener("change", layoutMobile);
window.addEventListener("resize", () => draw());

if (reducedMotion) document.documentElement.classList.add("reduced-motion");
startDay(world);
syncControlsFromWorld();
layoutMobile();
updateHud();
requestAnimationFrame(tick);

window.__ns = {
  world: () => world,
  playing: () => playing,
  setPlaying: (v) => { playing = v; },
  applyPreset,
  selectedId: () => selectedId,
  select: (id) => { selectedId = id; updateInspector(); },
  scatter,
  mobileTab: () => mobileTab
};
