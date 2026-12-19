// Entry point for PopBoard Remote Telescope Simulator (Open Observatory Sandbox + Stylized/HyperReal toggle).
import {
  createStore,
  normalizeVisualTheme,
  readStoredTheme,
  writeStoredTheme,
  VISUAL_THEMES,
} from "./rts-state.js";
import { createObservatoryViewport } from "./rts-observatory.js";
import { mountHud } from "./rts-hud.js";
import { fetchLiveWeatherAll } from "./rts-api.js";

const params = new URLSearchParams(window.location.search);
const initialMode = params.get("mode") === "sim" || params.get("demo") === "1" ? "sim" : "preview";
const forceFallback = params.get("fallback") === "1";
const modelUrl = params.get("model") || "remote-telescope/models/observatory.glb";
const interiorModelUrl = params.get("interior") || "remote-telescope/models/observatory_interior.glb";
const hyperrealModelUrl = params.get("modelHyperreal") || "remote-telescope/models/observatory_hyperreal.glb";
const hyperrealInteriorModelUrl = params.get("interiorHyperreal") || "remote-telescope/models/observatory_interior_hyperreal.glb";
const POSTER_STYLIZED = "remote-telescope/models/observatory_poster.png";
const POSTER_HYPERREAL = "remote-telescope/models/observatory_hyperreal_poster.png";

const paramTheme = params.get("theme");
const initialTheme = paramTheme ? normalizeVisualTheme(paramTheme) : readStoredTheme();

const stageEl = document.getElementById("rtsStage");
const posterEl = document.getElementById("rtsPoster");
const hudEl = document.getElementById("rtsHud");

function syncPosterForTheme(theme) {
  if (!posterEl) return;
  const nextSrc = theme === VISUAL_THEMES.HYPERREAL ? POSTER_HYPERREAL : POSTER_STYLIZED;
  if (posterEl.getAttribute("src") !== nextSrc) {
    posterEl.setAttribute("src", nextSrc);
  }
}

document.documentElement.dataset.theme = initialTheme;
syncPosterForTheme(initialTheme);

const store = createStore({
  mode: initialMode,
  siteId: params.get("site") || "MK",
  targetId: params.get("target") || "M42",
  visualTheme: initialTheme,
});

let hudApi = null;

const viewport = createObservatoryViewport({
  container: stageEl,
  posterEl,
  modelUrl,
  interiorModelUrl,
  hyperrealModelUrl,
  hyperrealInteriorModelUrl,
  initialTheme,
  forceFallback,
  onStateChange() {
    if (hudApi) hudApi.render();
  },
  onVrSupport(supported) {
    store.dispatch({ type: "SET_VR_SUPPORTED", supported });
  },
});

function setRtsTheme(theme) {
  const next = normalizeVisualTheme(theme);
  document.documentElement.dataset.theme = next;
  syncPosterForTheme(next);
  writeStoredTheme(next);
  store.dispatch({ type: "SET_VISUAL_THEME", theme: next });
  viewport.setTheme(next);
  window.dispatchEvent(new CustomEvent("rts:theme-change", { detail: { theme: next } }));
}

window.__RTS_SET_THEME__ = setRtsTheme;

viewport.setMode(initialMode);
hudApi = mountHud({ root: hudEl, store, viewport, onThemeChange: setRtsTheme });

// Optional live weather hydration when ?api= worker URL is provided
fetchLiveWeatherAll().then((sites) => {
  if (sites) store.dispatch({ type: "SET_LIVE_WEATHER", sites });
});
