// Desktop and mobile Rock Cycle lab. Shares the pure geology engine with VR.

import {
  createState, describeState, setTemp, setDepth, setCooling, setComposition,
  setWater, setGas, setSediment, runProcess, saveToShelf, PROCESSES, CLASSIC_CIRCLE,
  breakCircleStatus, NODES,
} from "./rc-model.js";
import {
  lookupField, diagramPoint, diagramInverse, geothermCurve, solidusCurve, liquidusCurve,
  fieldColor, FIELD, T_MIN_C, T_MAX_C, DEPTH_MAX_KM, DIAGRAM_LABEL,
} from "./rc-pt-diagram.js";
import { STRINGS } from "./rc-strings.js";
import { OKABE, INDIANA_FIELD_CARD, SALEM_AGE, SALEM_NOTE, SIO2 } from "./rc-rocks.js";
import { createDesktopScene } from "./rc-scene.js";

const $ = (id) => document.getElementById(id);
const THEME_KEY = "popboard.rock-cycle.theme";
const calm = new URLSearchParams(location.search).get("calm") === "1"
  || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);

let state = createState({
  tempC: 180, depthKm: 8, composition: "felsic", water: true, cooling: "deep",
  node: "Igneous", rockId: "granite", sedimentId: "lime",
});
let mode = "guided";
let labStep = 0;
let predict = null;
let scene = null;
let dragging = false;

function themeIsLight() {
  return document.documentElement.getAttribute("data-theme") === "light";
}

function applyTheme(light) {
  document.documentElement.setAttribute("data-theme", light ? "light" : "dark");
  $("themeBtn").setAttribute("aria-pressed", light ? "true" : "false");
  try { localStorage.setItem(THEME_KEY, light ? "light" : "dark"); } catch (e) {}
  drawAll();
}

function announce(msg) {
  $("liveStatus").textContent = msg;
}

function setState(next, msg) {
  state = next;
  syncControls();
  drawAll();
  if (msg) announce(msg);
}

function syncControls() {
  $("tempSlider").value = String(Math.round(state.tempC));
  $("depthSlider").value = String(state.depthKm);
  $("tempOut").textContent = Math.round(state.tempC) + " C";
  $("depthOut").textContent = state.depthKm.toFixed(1) + " km";
  document.querySelectorAll("[data-comp]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.comp === state.composition ? "true" : "false"));
  document.querySelectorAll("[data-cool]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.cool === state.cooling ? "true" : "false"));
  document.querySelectorAll("[data-sed]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.sed === state.sedimentId ? "true" : "false"));
  $("waterBtn").setAttribute("aria-pressed", state.water ? "true" : "false");
  $("waterBtn").textContent = state.water ? "Water on" : "Water off";
  $("gasBtn").setAttribute("aria-pressed", state.gas ? "true" : "false");
  $("gasBtn").textContent = state.gas ? "Gas on" : "Gas off";
  $("circleBtn").setAttribute("aria-pressed", state.classicCircle ? "true" : "false");
  const d = describeState(state);
  const fam = d.family;
  const icon = fam === "igneous" ? "icon-tri" : fam === "sedimentary" ? "icon-layers" : fam === "metamorphic" ? "icon-wave" : fam === "magma" ? "icon-flame" : "";
  $("rockCard").innerHTML =
    "<h2 class=\"" + icon + " family-" + fam + "\">" + (d.rockName || d.node) + "</h2>" +
    "<p>Node: " + d.node + " · Field: " + d.field + "</p>" +
    "<p>P = " + d.pressureGPa.toFixed(3) + " GPa (" + d.pressureKbar.toFixed(2) + " kbar)</p>" +
    "<p>Crystal size: " + d.crystalSizeMm.toFixed(2) + " mm · " + d.texture + "</p>" +
    "<p>" + (SIO2[state.composition] || "") + "</p>" +
    (d.note ? "<p>" + d.note + "</p>" : "") +
    "<p>" + STRINGS.melt + "</p>";
  state.shelf.forEach((slot, i) => {
    const btn = document.querySelector("[data-slot=\"" + i + "\"]");
    btn.textContent = slot ? ("Shelf " + (i + 1) + " " + slot.rockName) : ("Shelf " + (i + 1) + " empty");
  });
}

function fitCanvas(canvas) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 320;
  const h = canvas.clientHeight || 200;
  const W = Math.max(1, Math.round(w * dpr));
  const H = Math.max(1, Math.round(h * dpr));
  if (canvas.width !== W || canvas.height !== H) {
    canvas.width = W;
    canvas.height = H;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function hatch(ctx, x, y, w, h, color) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  for (let i = -h; i < w + h; i += 8) {
    ctx.beginPath();
    ctx.moveTo(x + i, y);
    ctx.lineTo(x + i + h, y + h);
    ctx.stroke();
  }
  ctx.restore();
}

function drawCurve(ctx, pts, w, h, color, width, dash) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath();
  pts.forEach((p, i) => {
    const q = diagramPoint(p.tempC, p.depthKm, w, h, 36);
    if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
  });
  ctx.stroke();
  ctx.restore();
}

function drawPT() {
  const canvas = $("ptCanvas");
  const { ctx, w, h } = fitCanvas(canvas);
  const light = themeIsLight();
  const axis = light ? "#1c1917" : "#e8eef7";
  const grid = light ? "#57534e" : "#334155";
  ctx.fillStyle = light ? "#fffaf0" : "#0b1220";
  ctx.fillRect(0, 0, w, h);

  const stepT = 40;
  const stepZ = 2;
  for (let z = 0; z < DEPTH_MAX_KM; z += stepZ) {
    for (let t = T_MIN_C; t < T_MAX_C; t += stepT) {
      const field = lookupField({ tempC: t + 1, depthKm: z + 0.2, composition: state.composition, water: state.water });
      const a = diagramPoint(t, z, w, h, 36);
      const b = diagramPoint(t + stepT, z + stepZ, w, h, 36);
      ctx.globalAlpha = 0.38;
      ctx.fillStyle = fieldColor(field);
      ctx.fillRect(a.x, a.y, Math.max(1, b.x - a.x), Math.max(1, b.y - a.y));
      ctx.globalAlpha = 1;
      if (field === FIELD.NOT_TYPICAL) hatch(ctx, a.x, a.y, Math.max(1, b.x - a.x), Math.max(1, b.y - a.y), light ? "#44403c" : "#94a3b8");
    }
  }

  ctx.strokeStyle = grid;
  ctx.lineWidth = 1;
  for (let t = 200; t <= 1200; t += 200) {
    const p = diagramPoint(t, 0, w, h, 36);
    const q = diagramPoint(t, 40, w, h, 36);
    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke();
  }
  ctx.strokeStyle = axis;
  ctx.lineWidth = 1.5;
  const origin = diagramPoint(T_MIN_C, 0, w, h, 36);
  const xEnd = diagramPoint(T_MAX_C, 0, w, h, 36);
  const yEnd = diagramPoint(T_MIN_C, 40, w, h, 36);
  ctx.beginPath();
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(xEnd.x, xEnd.y);
  ctx.moveTo(origin.x, origin.y);
  ctx.lineTo(yEnd.x, yEnd.y);
  ctx.stroke();
  ctx.fillStyle = axis;
  ctx.font = "12px system-ui, sans-serif";
  ctx.fillText("T (C)", xEnd.x - 36, origin.y - 8);
  ctx.fillText("Depth km", 4, yEnd.y);
  ctx.fillText(DIAGRAM_LABEL, 40, 16);

  drawCurve(ctx, geothermCurve(48), w, h, light ? "#9a3412" : "#F0E442", 2.5, null);
  const activeWater = state.water;
  drawCurve(ctx, solidusCurve(state.composition, activeWater, 48), w, h, "#E69F00", 3.5, [7, 5]);
  drawCurve(ctx, solidusCurve(state.composition, !activeWater, 48), w, h, light ? "#44403c" : "#94A3B8", 1.4, [3, 4]);
  drawCurve(ctx, liquidusCurve(state.composition, activeWater, 48), w, h, "#D55E00", 2, [2, 3]);

  const solLabel = diagramPoint(solidusCurve(state.composition, activeWater, 8)[2].tempC, 8, w, h, 36);
  ctx.fillStyle = "#E69F00";
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.fillText("Melting begins", Math.min(w - 120, solLabel.x + 6), solLabel.y - 6);
  ctx.fillStyle = axis;
  ctx.font = "11px system-ui, sans-serif";
  ctx.fillText(activeWater ? "Dry solidus (no water)" : "Wet solidus (with water)", 40, h - 10);
  ctx.fillText("Geotherm", 40, 30);

  if (state.path.length > 1) {
    ctx.strokeStyle = OKABE.cement;
    ctx.lineWidth = 2;
    ctx.beginPath();
    state.path.forEach((p, i) => {
      const q = diagramPoint(p.tempC, p.depthKm, w, h, 36);
      if (i === 0) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y);
    });
    ctx.stroke();
  }

  const m = diagramPoint(state.tempC, state.depthKm, w, h, 36);
  ctx.fillStyle = "#111827";
  ctx.strokeStyle = "#F8FAFC";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(m.x, m.y, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  const field = lookupField({ tempC: state.tempC, depthKm: state.depthKm, composition: state.composition, water: state.water });
  ctx.fillStyle = axis;
  ctx.font = "bold 12px system-ui, sans-serif";
  ctx.fillText(field, 40, h - 24);
  if (field === FIELD.NOT_TYPICAL) ctx.fillText(STRINGS.notTypical, 40, h - 38);
}

function drawWeb() {
  const canvas = $("webCanvas");
  const { ctx, w, h } = fitCanvas(canvas);
  const light = themeIsLight();
  ctx.fillStyle = light ? "#fffaf0" : "#0b1220";
  ctx.fillRect(0, 0, w, h);
  const pos = {};
  NODES.forEach((n, i) => {
    pos[n] = { x: 36 + (i * (w - 72)) / (NODES.length - 1), y: h * 0.68 };
  });
  function edge(e, color, width) {
    const a = pos[e.fromNode];
    const b = pos[e.toNode];
    if (!a || !b) return;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  if (state.classicCircle) CLASSIC_CIRCLE.forEach((e) => edge(e, light ? "#a8a29e" : "#475569", 2));
  state.edges.forEach((e) => edge(e, OKABE.cement, 2.4));
  NODES.forEach((n) => {
    const p = pos[n];
    ctx.fillStyle = n === state.node ? OKABE.igneous : (light ? "#1c1917" : "#e8eef7");
    ctx.beginPath();
    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = light ? "#1c1917" : "#e8eef7";
    ctx.font = "11px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(n, p.x, Math.max(12, p.y - 14));
    ctx.textAlign = "left";
  });
}

function drawAll() {
  drawPT();
  drawWeb();
  if (scene) {
    scene.update(state);
    scene.frame();
  }
}

function markerFromEvent(ev) {
  const canvas = $("ptCanvas");
  const rect = canvas.getBoundingClientRect();
  const x = ev.clientX - rect.left;
  const y = ev.clientY - rect.top;
  return diagramInverse(x, y, rect.width, rect.height, 36);
}

function openLab() {
  $("labModal").hidden = false;
  renderLab();
}

function renderLab() {
  const body = $("labBody");
  $("labTitle").textContent = mode === "break" ? STRINGS.breakCircle : mode === "explore" ? STRINGS.explore : STRINGS.guided;
  if (mode === "explore") {
    body.innerHTML = "<p>Change temperature, depth, composition, water, and cooling. Run processes with keys 1 to 6.</p>";
    return;
  }
  if (mode === "break") {
    const st = breakCircleStatus(state);
    body.innerHTML =
      "<p>" + STRINGS.breakMeta + "</p>" +
      "<p>" + STRINGS.breakIgneous + "</p>" +
      "<p class=\"" + (st.ok ? "rc-feedback ok" : "rc-feedback bad") + "\">" +
      (st.ok ? "✓ Two shortcut paths are on the History Web." : "! Keep going: metamorphic to sediment, and igneous to sedimentary, without melting.") +
      "</p>" +
      "<p>Shortcut edges: " + st.shortcutCount + "</p>";
    return;
  }
  const steps = [
    {
      title: "1. Predict",
      html: "<p>" + STRINGS.predictPrompt + "</p>" +
        "<button type=\"button\" data-predict=\"granite\">" + STRINGS.predictGranite + "</button> " +
        "<button type=\"button\" data-predict=\"basalt\">" + STRINGS.predictBasalt + "</button>" +
        (predict ? "<p class=\"rc-feedback " + (predict === "granite" ? "ok" : "bad") + "\">" +
          (predict === "granite" ? "✓ Granite cooled slowly underground, so its crystals are large." : "! Basalt cooled quickly at the surface. Granite is the slow one.") +
          "</p>" : ""),
    },
    {
      title: "2. Crystal Cooling Race",
      html: "<p>" + STRINGS.raceStep1 + "</p><p>" + STRINGS.raceStep2 + "</p><p>" + STRINGS.raceStep3 + "</p>" +
        "<button type=\"button\" data-race=\"granite\">Make granite</button> " +
        "<button type=\"button\" data-race=\"obsidian\">Quench obsidian</button> " +
        "<button type=\"button\" data-race=\"gabbro\">Make gabbro</button>",
    },
    {
      title: "3. Southern Indiana Limestone to Marble",
      html: "<p>" + STRINGS.indianaStep + "</p><p>" + INDIANA_FIELD_CARD + "</p><p>" + SALEM_AGE + ". " + SALEM_NOTE + "</p>" +
        "<button type=\"button\" data-lime=\"1\">Make limestone, then marble</button>" +
        "<p>" + STRINGS.marbleCheck + "</p>",
    },
    {
      title: "4. Break the Circle Challenge",
      html: "<p>" + STRINGS.breakMeta + "</p><p>" + STRINGS.breakIgneous + "</p>" +
        "<button type=\"button\" data-break=\"1\">Load challenge rocks</button>",
    },
    {
      title: "5. Visual Exit Ticket",
      html: "<p>Obsidian is quenched glass. Granite has large felsic crystals. Gabbro has large mafic crystals.</p>" +
        "<p>Which History Web path skips melting when metamorphic rock becomes sediment?</p>" +
        "<label>" + STRINGS.confusing + "<textarea id=\"confuseBox\" rows=\"2\"></textarea></label>" +
        "<div class=\"rc-row\"><button type=\"button\" data-exit=\"got\">" + STRINGS.gotIt + "</button>" +
        "<button type=\"button\" data-exit=\"there\">" + STRINGS.gettingThere + "</button>" +
        "<button type=\"button\" data-exit=\"stuck\">" + STRINGS.gotStuck + "</button></div>",
    },
  ];
  const step = steps[labStep] || steps[0];
  body.innerHTML = "<p><strong>" + step.title + "</strong></p>" + step.html +
    "<div class=\"rc-row\"><button type=\"button\" id=\"labPrev\">Back step</button><button type=\"button\" id=\"labNext\">Next step</button></div>";
}

function bind() {
  $("studyBackBtn").addEventListener("click", () => { location.href = "study.html"; });
  $("helpBtn").addEventListener("click", () => { $("helpModal").hidden = false; });
  $("helpClose").addEventListener("click", () => { $("helpModal").hidden = true; });
  $("helpBody").textContent = STRINGS.helpBody + " " + STRINGS.geotherm + " " + STRINGS.mantle;
  $("indianaFull").textContent = INDIANA_FIELD_CARD;
  $("salemNote").textContent = "Salem Limestone is " + SALEM_AGE + ". " + SALEM_NOTE;
  $("indianaMore").addEventListener("click", () => { $("indianaModal").hidden = false; });
  $("indianaClose").addEventListener("click", () => { $("indianaModal").hidden = true; });
  $("labClose").addEventListener("click", () => { $("labModal").hidden = true; });
  $("themeBtn").addEventListener("click", () => applyTheme(!themeIsLight()));
  $("circleBtn").addEventListener("click", () => setState({ ...state, classicCircle: !state.classicCircle }));

  document.querySelectorAll("[data-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      mode = btn.dataset.mode;
      document.querySelectorAll("[data-mode]").forEach((b) => b.setAttribute("aria-selected", b === btn ? "true" : "false"));
      if (mode !== "explore") openLab();
    });
  });

  const processRow = $("processRow");
  PROCESSES.forEach((p) => {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.process = p.id;
    b.textContent = p.key + " " + p.label;
    b.addEventListener("click", () => setState(runProcess(state, p.id), p.label));
    processRow.appendChild(b);
  });

  $("tempSlider").addEventListener("input", () => setState(setTemp(state, Number($("tempSlider").value))));
  $("depthSlider").addEventListener("input", () => setState(setDepth(state, Number($("depthSlider").value))));
  document.querySelectorAll("[data-comp]").forEach((b) => b.addEventListener("click", () => setState(setComposition(state, b.dataset.comp))));
  document.querySelectorAll("[data-cool]").forEach((b) => b.addEventListener("click", () => setState(setCooling(state, b.dataset.cool))));
  document.querySelectorAll("[data-sed]").forEach((b) => b.addEventListener("click", () => setState(setSediment(state, b.dataset.sed))));
  $("waterBtn").addEventListener("click", () => setState(setWater(state, !state.water)));
  $("gasBtn").addEventListener("click", () => setState(setGas(state, !state.gas)));
  document.querySelectorAll("[data-slot]").forEach((b) => b.addEventListener("click", () => setState(saveToShelf(state, Number(b.dataset.slot)), "Saved to shelf")));

  const pt = $("ptCanvas");
  pt.addEventListener("pointerdown", (ev) => {
    dragging = true;
    pt.setPointerCapture(ev.pointerId);
    const p = markerFromEvent(ev);
    setState(setDepth(setTemp(state, p.tempC), p.depthKm));
  });
  pt.addEventListener("pointermove", (ev) => {
    if (!dragging) return;
    const p = markerFromEvent(ev);
    setState(setDepth(setTemp(state, p.tempC), p.depthKm));
  });
  pt.addEventListener("pointerup", () => { dragging = false; });

  $("labModal").addEventListener("click", (ev) => {
    const t = ev.target;
    if (t.id === "labNext") { labStep = Math.min(4, labStep + 1); renderLab(); }
    if (t.id === "labPrev") { labStep = Math.max(0, labStep - 1); renderLab(); }
    if (t.dataset.predict) { predict = t.dataset.predict; renderLab(); }
    if (t.dataset.race === "granite") {
      setState(runProcess(setCooling(setComposition(createState({ node: "Magma", rockId: null, tempC: 1100, depthKm: 12 }), "felsic"), "deep"), "cool"));
    }
    if (t.dataset.race === "obsidian") {
      setState(runProcess(setCooling(setComposition(createState({ node: "Magma", rockId: null, tempC: 1100, depthKm: 0.4 }), "felsic"), "quench"), "cool"));
    }
    if (t.dataset.race === "gabbro") {
      setState(runProcess(setCooling(setComposition(createState({ node: "Magma", rockId: null, tempC: 1250, depthKm: 12 }), "mafic"), "deep"), "cool"));
    }
    if (t.dataset.lime) {
      let s = createState({ node: "Sediment", rockId: null, sedimentId: "lime", tempC: 25, depthKm: 0.2 });
      s = runProcess(s, "lithify");
      s = setDepth(setTemp(s, 420), 16);
      s = runProcess(s, "metamorphose");
      setState(s, STRINGS.marbleCheck);
      $("indianaModal").hidden = false;
    }
    if (t.dataset.break) {
      setState(createState({ node: "Metamorphic", rockId: "marble", sedimentId: "lime", tempC: 420, depthKm: 16 }));
      mode = "break";
    }
    if (t.dataset.exit) announce(t.textContent);
  });

  window.addEventListener("keydown", (ev) => {
    if (ev.target && (ev.target.tagName === "TEXTAREA" || ev.target.tagName === "INPUT" && ev.target.type !== "range")) return;
    const proc = PROCESSES.find((p) => p.key === ev.key);
    if (proc) { ev.preventDefault(); setState(runProcess(state, proc.id), proc.label); }
    if (ev.key === "ArrowLeft" || ev.key === "ArrowRight") {
      const slider = document.activeElement === $("depthSlider") ? "depth" : "temp";
      if (slider === "temp") setState(setTemp(state, state.tempC + (ev.key === "ArrowRight" ? 5 : -5)));
      else setState(setDepth(state, state.depthKm + (ev.key === "ArrowRight" ? 0.5 : -0.5)));
    }
  });

  window.addEventListener("resize", () => {
    if (scene) scene.resize();
    const short = window.innerWidth <= 420;
    $("vrBtn").dataset.short = short ? "1" : "0";
    drawAll();
  });
}

async function setupVR() {
  const btn = $("vrBtn");
  const xrsim = new URLSearchParams(location.search).get("xrsim") === "1";
  let supported = false;
  try {
    supported = !!(navigator.xr && await navigator.xr.isSessionSupported("immersive-vr"));
  } catch (e) { supported = false; }
  if (supported || xrsim) btn.hidden = false;
  btn.addEventListener("click", async () => {
    const mod = await import("./vr/rcv-vr.js");
    await mod.enterFromPage();
  });
  if (xrsim) {
    btn.hidden = false;
    const mod = await import("./vr/rcv-vr.js");
    await mod.enterFromPage();
  }
}

function boot() {
  let stored = null;
  try { stored = localStorage.getItem(THEME_KEY); } catch (e) {}
  applyTheme(stored === "light");
  try {
    scene = createDesktopScene($("scene3d"), $("microCanvas"), $("lithoCanvas"));
    scene.setCalm(calm);
  } catch (err) {
    console.error(err);
  }
  bind();
  setupVR();
  syncControls();
  drawAll();
  const loop = () => {
    if (scene) scene.frame();
    requestAnimationFrame(loop);
  };
  if (!calm) requestAnimationFrame(loop);
  else if (scene) scene.frame();
}

boot();
