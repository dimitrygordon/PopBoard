// Shared rock-cycle state, processes, classification, and History Web log. No DOM.

import {
  clamp, lookupField, meltState, pressureGPa, pressureKbar, geothermC, FIELD,
  solidusC, liquidusC, T_MIN_C, T_MAX_C, DEPTH_MIN_KM, DEPTH_MAX_KM,
} from "./rc-pt-diagram.js";
import {
  crystalSizeForCooling, crystalSizeMm, coolingYearsFor, renderCrystalCount,
  textureForCooling, nucleationSeeds, COOLING, coolingFromYears,
} from "./rc-crystals.js";
import {
  classifyIgneous, lithifySediment, metamorphoseRock, sedimentFromRock,
  rockById, ROCKS, SEDIMENTS, MARBLE_MELT_NOTE,
} from "./rc-rocks.js";

export const NODES = Object.freeze(["Magma", "Igneous", "Sediment", "Sedimentary", "Metamorphic"]);

export const PROCESSES = Object.freeze([
  { id: "melt", key: "1", label: "Melt" },
  { id: "cool", key: "2", label: "Cool" },
  { id: "weather", key: "3", label: "Weather" },
  { id: "lithify", key: "4", label: "Lithify" },
  { id: "metamorphose", key: "5", label: "Metamorphose" },
  { id: "uplift", key: "6", label: "Uplift" },
]);

export const CLASSIC_CIRCLE = Object.freeze([
  { fromNode: "Magma", process: "cool", toNode: "Igneous" },
  { fromNode: "Igneous", process: "weather", toNode: "Sediment" },
  { fromNode: "Sediment", process: "lithify", toNode: "Sedimentary" },
  { fromNode: "Sedimentary", process: "metamorphose", toNode: "Metamorphic" },
  { fromNode: "Metamorphic", process: "melt", toNode: "Magma" },
]);

export function createState( partial = {}) {
  const state = {
    tempC: 180,
    depthKm: 8,
    composition: "felsic",
    water: true,
    cooling: COOLING.DEEP,
    coolingYears: coolingYearsFor(COOLING.DEEP),
    gas: false,
    sedimentId: "lime",
    node: "Igneous",
    rockId: "granite",
    prevRockId: null,
    prevNode: null,
    path: [],
    edges: [],
    shelf: [null, null, null],
    classicCircle: true,
    note: "",
    lastProcess: null,
    compareSlot: null,
    ...partial,
  };
  return normalizeState(state);
}

export function normalizeState(state) {
  const s = { ...state };
  s.tempC = clamp(s.tempC, T_MIN_C, T_MAX_C);
  s.depthKm = clamp(s.depthKm, DEPTH_MIN_KM, DEPTH_MAX_KM);
  if (!["felsic", "intermediate", "mafic"].includes(s.composition)) s.composition = "felsic";
  if (!["quench", "volcanic", "shallow", "deep"].includes(s.cooling)) s.cooling = "deep";
  if (!Number.isFinite(s.coolingYears)) s.coolingYears = coolingYearsFor(s.cooling);
  s.water = !!s.water;
  s.gas = !!s.gas;
  if (!SEDIMENTS[s.sedimentId]) s.sedimentId = "sand";
  s.path = Array.isArray(s.path) ? s.path.slice(-80) : [];
  s.edges = Array.isArray(s.edges) ? s.edges.slice() : [];
  s.shelf = Array.isArray(s.shelf) ? [s.shelf[0] || null, s.shelf[1] || null, s.shelf[2] || null] : [null, null, null];
  return s;
}

export function fieldOf(state) {
  return lookupField({
    tempC: state.tempC,
    depthKm: state.depthKm,
    composition: state.composition,
    water: state.water,
  });
}

export function describeState(state) {
  const s = normalizeState(state);
  const field = fieldOf(s);
  const melt = meltState(s.tempC, s.composition, s.water, s.depthKm);
  const years = Number.isFinite(s.coolingYears) ? s.coolingYears : coolingYearsFor(s.cooling);
  const sizeMm = s.cooling === "quench" ? 0 : crystalSizeMm(years);
  const nRender = renderCrystalCount(sizeMm);
  const igneous = classifyIgneous({ composition: s.composition, cooling: s.cooling, gas: s.gas });
  const rock = s.rockId ? rockById(s.rockId) : null;
  const P = pressureGPa(s.depthKm);
  return {
    tempC: s.tempC,
    depthKm: s.depthKm,
    pressureGPa: P,
    pressureKbar: pressureKbar(s.depthKm),
    geothermC: geothermC(s.depthKm),
    solidusC: solidusC(s.composition, s.water, P),
    liquidusC: liquidusC(s.composition, s.water, P),
    field,
    melt,
    composition: s.composition,
    water: s.water,
    cooling: s.cooling,
    gas: s.gas,
    crystalSizeMm: sizeMm,
    coolingYears: years,
    nRender,
    texture: textureForCooling(s.cooling),
    igneousName: igneous.name,
    igneousId: igneous.id,
    node: s.node,
    rockId: s.rockId,
    rockName: rock ? rock.name : (s.node === "Magma" ? "Magma" : s.node === "Sediment" ? SEDIMENTS[s.sedimentId].name : ""),
    family: rock ? rock.family : (s.node === "Magma" ? "magma" : "sediment"),
    minerals: rock && rock.minerals ? rock.minerals.slice() : [],
    textureRock: rock && rock.texture ? rock.texture : textureForCooling(s.cooling),
    sio2: (rock && rock.sio2) || (s.node === "Igneous" ? (igneous.sio2 || "") : ""),
    howFormed: s.node === "Magma" ? "Partial melting makes magma." : s.node === "Igneous" ? "Magma cooled and crystallized." : s.node === "Sediment" ? "Weathering and erosion made sediment." : s.node === "Sedimentary" ? "Sediment was compacted and cemented." : s.node === "Metamorphic" ? "Heat and pressure changed the rock in the solid state." : "",
    sedimentId: s.sedimentId,
    edges: s.edges.slice(),
    shelf: s.shelf.slice(),
    note: s.note || "",
    seeds: nucleationSeeds(nRender, 17),
  };
}

export function labSnapshot(state) {
  const d = describeState(state);
  return {
    tempC: d.tempC,
    depthKm: d.depthKm,
    pressureGPa: d.pressureGPa,
    field: d.field,
    melt: d.melt,
    composition: d.composition,
    water: d.water,
    cooling: d.cooling,
    gas: d.gas,
    crystalSizeMm: d.crystalSizeMm,
    nRender: d.nRender,
    igneousId: d.igneousId,
    node: d.node,
    rockId: d.rockId,
    rockName: d.rockName,
    sedimentId: d.sedimentId,
    edgeCount: d.edges.length,
  };
}

function pushPath(state) {
  state.path.push({ tempC: state.tempC, depthKm: state.depthKm });
  if (state.path.length > 80) state.path.shift();
}

function recordEdge(state, fromNode, process, toNode) {
  state.edges.push({ fromNode, process, toNode });
  state.lastProcess = process;
}

export function setTemp(state, tempC) {
  const next = normalizeState(state);
  next.tempC = clamp(tempC, T_MIN_C, T_MAX_C);
  pushPath(next);
  return applyMeltIfNeeded(next);
}

export function setDepth(state, depthKm) {
  const next = normalizeState(state);
  next.depthKm = clamp(depthKm, DEPTH_MIN_KM, DEPTH_MAX_KM);
  pushPath(next);
  return applyMeltIfNeeded(next);
}

function reclassifyIgneous(state) {
  if (state.node !== "Igneous") return state;
  const ig = classifyIgneous({ composition: state.composition, cooling: state.cooling, gas: state.gas });
  state.rockId = ig.id;
  return state;
}

export function setCooling(state, cooling) {
  const next = normalizeState(state);
  next.cooling = cooling;
  next.coolingYears = coolingYearsFor(cooling);
  reclassifyIgneous(next);
  return applyMeltIfNeeded(next);
}

export function setCoolingYears(state, years) {
  const next = normalizeState(state);
  next.coolingYears = Math.max(0, Number(years) || 0);
  next.cooling = coolingFromYears(next.coolingYears);
  reclassifyIgneous(next);
  return applyMeltIfNeeded(next);
}

export function setComposition(state, composition) {
  const next = normalizeState(state);
  next.composition = composition;
  reclassifyIgneous(next);
  return applyMeltIfNeeded(next);
}

export function setWater(state, water) {
  const next = normalizeState(state);
  next.water = !!water;
  return applyMeltIfNeeded(next);
}

export function setGas(state, gas) {
  const next = normalizeState(state);
  next.gas = !!gas;
  reclassifyIgneous(next);
  return applyMeltIfNeeded(next);
}

export function setSediment(state, sedimentId) {
  const next = normalizeState(state);
  next.sedimentId = sedimentId;
  if (next.node === "Sediment") next.rockId = null;
  return normalizeState(next);
}

export const META_NEED_NOTE =
  "Metamorphism needs more heat or pressure. Move the marker into a metamorphic field (above about 200 degrees C), then press Metamorphose.";

export function processAvailability(state) {
  const s = normalizeState(state);
  const field = fieldOf(s);
  const metaOk = [FIELD.CONTACT, FIELD.LOW, FIELD.MEDIUM, FIELD.HIGH, FIELD.PARTIAL].includes(field);
  return {
    melt: s.node !== "Magma" ? { ok: true, reason: "" } : { ok: false, reason: "This material is already magma." },
    cool: s.node === "Magma" ? { ok: true, reason: "" } : { ok: false, reason: "Cool needs magma." },
    weather: s.node !== "Magma" && s.node !== "Sediment" ? { ok: true, reason: "" } : { ok: false, reason: s.node === "Magma" ? "Cool the magma into rock before weathering." : "This material is already sediment." },
    lithify: s.node === "Sediment" ? { ok: true, reason: "" } : { ok: false, reason: "Lithify needs sediment." },
    metamorphose: (s.node === "Igneous" || s.node === "Sedimentary" || s.node === "Metamorphic") && metaOk
      ? { ok: true, reason: "" }
      : { ok: false, reason: (s.node === "Igneous" || s.node === "Sedimentary" || s.node === "Metamorphic") ? META_NEED_NOTE : "Metamorphism changes existing rock in the solid state." },
    uplift: { ok: true, reason: "" },
  };
}

export const QUARTZITE_MELT_NOTE = "Pure quartz rarely melts on its own in the crust.";
export const COOL_MAGMA_NOTE = "Press Cool to crystallize the magma into rock.";
const CALCITE_IDS = ["marble", "limestone"];

function clearPartialNotes(state) {
  if (!state.note) return;
  if (/migmatite|Partial melt|Pure calcite|Pure quartz|does not melt cleanly/i.test(state.note)) state.note = "";
}

function applyMeltIfNeeded(state) {
  const melt = meltState(state.tempC, state.composition, state.water, state.depthKm);
  if (melt === FIELD.MELT && state.node !== "Magma" && state.node !== "Sediment") {
    return runProcess(state, "melt", { silent: false, fromMarker: true });
  }
  if (state.node === "Magma" && melt !== FIELD.MELT) {
    state.note = COOL_MAGMA_NOTE;
    return normalizeState(state);
  }
  if (melt === FIELD.PARTIAL && state.rockId && state.node !== "Magma") {
    if (!state.prevRockId) {
      state.prevRockId = state.rockId;
      state.prevNode = state.node;
    }
    if (CALCITE_IDS.includes(state.rockId) || CALCITE_IDS.includes(state.prevRockId)) {
      state.rockId = state.prevRockId === "limestone" || state.rockId === "limestone" ? "limestone" : "marble";
      state.note = MARBLE_MELT_NOTE;
      return normalizeState(state);
    }
    if (state.rockId === "quartzite" || state.prevRockId === "quartzite") {
      state.rockId = "quartzite";
      state.note = QUARTZITE_MELT_NOTE;
      return normalizeState(state);
    }
    state.note = "Partial melt: some crystals remain while melt films appear. This mixed rock is migmatite.";
    state.rockId = "migmatite";
    if (state.node !== "Metamorphic") state.node = "Metamorphic";
    return normalizeState(state);
  }
  if (melt !== FIELD.PARTIAL && state.prevRockId) {
    state.rockId = state.prevRockId;
    if (state.prevNode) state.node = state.prevNode;
    state.prevRockId = null;
    state.prevNode = null;
    clearPartialNotes(state);
  }
  return normalizeState(state);
}

export function runProcess(state, process, opts = {}) {
  const next = normalizeState(state);
  const from = next.node;
  next.note = "";

  if (process === "uplift") {
    next.depthKm = clamp(next.depthKm - 8, DEPTH_MIN_KM, DEPTH_MAX_KM);
    next.tempC = clamp(geothermC(next.depthKm), T_MIN_C, T_MAX_C);
    pushPath(next);
    if (from !== "Sediment" && from !== "Magma") {
      recordEdge(next, from, "uplift", from);
    }
    next.note = "Uplift brings buried rock toward the surface, where weathering can make sediment.";
    return applyMeltIfNeeded(next);
  }

  if (process === "melt") {
    if (from === "Magma") {
      next.note = "This material is already magma.";
      return normalizeState(next);
    }
    if (next.rockId === "marble" || next.rockId === "limestone") {
      next.note = MARBLE_MELT_NOTE;
    }
    next.node = "Magma";
    next.rockId = null;
    next.tempC = Math.max(next.tempC, liquidusC(next.composition, next.water, pressureGPa(next.depthKm)));
    recordEdge(next, from, "melt", "Magma");
    return normalizeState(next);
  }

  if (process === "cool") {
    if (from !== "Magma") {
      next.note = "Cooling and crystallization start from magma.";
      return normalizeState(next);
    }
    const ig = classifyIgneous({ composition: next.composition, cooling: next.cooling, gas: next.gas });
    next.node = "Igneous";
    next.rockId = ig.id;
    next.tempC = clamp(geothermC(next.cooling === "deep" ? 12 : next.cooling === "shallow" ? 4 : 0.4), T_MIN_C, T_MAX_C);
    next.depthKm = next.cooling === "deep" ? 12 : next.cooling === "shallow" ? 4 : 0.4;
    recordEdge(next, "Magma", "cool", "Igneous");
    return normalizeState(next);
  }

  if (process === "weather") {
    if (from === "Sediment") {
      next.note = "This material is already sediment.";
      return normalizeState(next);
    }
    if (from === "Magma") {
      next.note = "Cool the magma into rock before weathering.";
      return normalizeState(next);
    }
    next.sedimentId = sedimentFromRock(next.rockId);
    next.node = "Sediment";
    next.rockId = null;
    next.depthKm = 0.2;
    next.tempC = 25;
    recordEdge(next, from, "weather", "Sediment");
    return normalizeState(next);
  }

  if (process === "lithify") {
    if (from !== "Sediment") {
      next.note = "Lithification starts from sediment.";
      return normalizeState(next);
    }
    const rock = lithifySediment(next.sedimentId);
    const prev = next.edges[next.edges.length - 1];
    next.node = "Sedimentary";
    next.rockId = rock.id;
    next.depthKm = 3;
    next.tempC = 90;
    recordEdge(next, "Sediment", "lithify", "Sedimentary");
    if (prev && prev.fromNode === "Igneous" && prev.process === "weather" && prev.toNode === "Sediment") {
      recordEdge(next, "Igneous", "weather-lithify", "Sedimentary");
    }
    return normalizeState(next);
  }

  if (process === "metamorphose") {
    if (from === "Magma" || from === "Sediment") {
      next.note = "Metamorphism changes existing rock in the solid state.";
      return normalizeState(next);
    }
    const field = fieldOf(next);
    if ([FIELD.SURFACE, FIELD.DIAGENESIS, FIELD.NOT_TYPICAL, FIELD.MELT].includes(field)) {
      next.note = META_NEED_NOTE;
      return normalizeState(next);
    }
    const product = metamorphoseRock(next.rockId, field);
    next.node = "Metamorphic";
    next.rockId = product ? product.id : "schist";
    if (product && product.note) next.note = product.note;
    recordEdge(next, from, "metamorphose", "Metamorphic");
    return normalizeState(next);
  }

  if (!opts.silent) next.note = "Unknown process.";
  return normalizeState(next);
}

export function saveToShelf(state, slot) {
  const next = normalizeState(state);
  const i = clamp(slot, 0, 2) | 0;
  const d = describeState(next);
  next.shelf[i] = {
    rockId: next.rockId,
    rockName: d.rockName,
    node: next.node,
    crystalSizeMm: d.crystalSizeMm,
    field: d.field,
    composition: next.composition,
    cooling: next.cooling,
    coolingYears: next.coolingYears,
    sedimentId: next.sedimentId,
    tempC: next.tempC,
    depthKm: next.depthKm,
    gas: next.gas,
    water: next.water,
  };
  return next;
}

export function recallShelf(state, slot) {
  const next = normalizeState(state);
  const i = clamp(slot, 0, 2) | 0;
  const saved = next.shelf[i];
  if (!saved) return next;
  next.compareSlot = i;
  next.rockId = saved.rockId;
  next.node = saved.node;
  next.composition = saved.composition || next.composition;
  next.cooling = saved.cooling || next.cooling;
  next.coolingYears = Number.isFinite(saved.coolingYears) ? saved.coolingYears : coolingYearsFor(next.cooling);
  next.sedimentId = saved.sedimentId || next.sedimentId;
  if (typeof saved.gas === "boolean") next.gas = saved.gas;
  if (typeof saved.water === "boolean") next.water = saved.water;
  if (Number.isFinite(saved.tempC)) next.tempC = saved.tempC;
  if (Number.isFinite(saved.depthKm)) next.depthKm = saved.depthKm;
  next.note = "Recalled shelf " + (i + 1) + " for side-by-side comparison.";
  return normalizeState(next);
}

export function shortcutEdges(edges) {
  const classic = new Set(CLASSIC_CIRCLE.map((e) => e.fromNode + "|" + e.process + "|" + e.toNode));
  return (edges || []).filter((e) => !classic.has(e.fromNode + "|" + e.process + "|" + e.toNode));
}

export function breakCircleStatus(state) {
  const edges = state.edges || [];
  const metaToSed = edges.some((e) => e.fromNode === "Metamorphic" && e.process === "weather" && e.toNode === "Sediment");
  const ignToSedRock = (() => {
    let sawIgneousWeather = false;
    for (const e of edges) {
      if (e.fromNode === "Igneous" && e.process === "weather" && e.toNode === "Sediment") sawIgneousWeather = true;
      if (sawIgneousWeather && e.fromNode === "Sediment" && e.process === "lithify" && e.toNode === "Sedimentary") return true;
    }
    return false;
  })();
  const shortcuts = shortcutEdges(edges);
  return {
    metaToSed,
    ignToSedRock,
    shortcutCount: shortcuts.length,
    ok: metaToSed && ignToSedRock && shortcuts.length >= 2,
  };
}

export function parityGrid() {
  const temps = [];
  for (let t = 20; t <= 1300; t += 40) temps.push(t);
  const depths = [];
  for (let z = 0; z <= 40; z += 2) depths.push(z);
  const rows = [];
  for (const tempC of temps) {
    for (const depthKm of depths) {
      for (const composition of ["felsic", "intermediate", "mafic"]) {
        for (const water of [true, false]) {
          const state = createState({ tempC, depthKm, composition, water, node: "Igneous", rockId: "granite" });
          rows.push(labSnapshot(state));
        }
      }
    }
  }
  return rows;
}

export function createLabProgress() {
  return {
    labStep: 0,
    predict: null,
    why: "",
    raceAnswers: { size: "", color: "" },
    marbleAnswer: "",
    seen: { granite: false, obsidian: false, gabbro: false, limestone: false, marble: false },
    exitChoice: null,
  };
}

export function trackLabSeen(progress, state) {
  const seen = { ...progress.seen };
  if (state.rockId === "granite") seen.granite = true;
  if (state.rockId === "obsidian") seen.obsidian = true;
  if (state.rockId === "gabbro") seen.gabbro = true;
  if (state.rockId === "limestone") seen.limestone = true;
  if (state.rockId === "marble") seen.marble = true;
  return { ...progress, seen };
}

export function labStepReady(progress, state) {
  const step = progress.labStep || 0;
  if (step === 0) return !!(progress.predict && progress.why);
  if (step === 1) return !!(progress.seen.granite && progress.seen.obsidian && progress.seen.gabbro && progress.raceAnswers.size && progress.raceAnswers.color);
  if (step === 2) return !!(progress.seen.limestone && progress.seen.marble && progress.marbleAnswer);
  if (step === 3) return breakCircleStatus(state).ok;
  return true;
}

export function nextLabHint(progress, state) {
  const step = progress.labStep || 0;
  if (step === 1) {
    if (state.node !== "Magma" && !progress.seen.granite) return "melt";
    if (!progress.seen.granite) return state.composition !== "felsic" ? "comp:felsic" : state.cooling !== "deep" ? "cool:deep" : "cool";
    if (!progress.seen.obsidian) return state.node !== "Magma" ? "melt" : state.cooling !== "quench" ? "cool:quench" : "cool";
    if (!progress.seen.gabbro) return state.node !== "Magma" ? "melt" : state.composition !== "mafic" ? "comp:mafic" : state.cooling !== "deep" ? "cool:deep" : "cool";
  }
  if (step === 2) {
    if (state.sedimentId !== "lime" && state.rockId !== "limestone" && state.rockId !== "marble") return "sed:lime";
    if (!progress.seen.limestone) return state.node !== "Sediment" ? "weather" : "lithify";
    if (!progress.seen.marble) return "metamorphose";
  }
  if (step === 3) return "weather";
  return null;
}

export { crystalSizeMm, FIELD };
