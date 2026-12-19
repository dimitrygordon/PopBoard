// Entry point for PopBoard Remote Telescope Simulator (Open Observatory Sandbox, Slice 1c).
import { createStore } from "./rts-state.js";
import { createObservatoryViewport } from "./rts-observatory.js";
import { mountHud } from "./rts-hud.js";
import { fetchLiveWeatherAll } from "./rts-api.js";

const params = new URLSearchParams(window.location.search);
const initialMode = params.get("mode") === "sim" || params.get("demo") === "1" ? "sim" : "preview";
const forceFallback = params.get("fallback") === "1";
const modelUrl = params.get("model") || "remote-telescope/models/observatory.glb";
const interiorModelUrl = params.get("interior") || "remote-telescope/models/observatory_interior.glb";

const store = createStore({
  mode: initialMode,
  siteId: params.get("site") || "MK",
  targetId: params.get("target") || "M42",
});

const stageEl = document.getElementById("rtsStage");
const posterEl = document.getElementById("rtsPoster");
const hudEl = document.getElementById("rtsHud");

let hudApi = null;

const viewport = createObservatoryViewport({
  container: stageEl,
  posterEl,
  modelUrl,
  interiorModelUrl,
  forceFallback,
  onStateChange() {
    if (hudApi) hudApi.render();
  },
  onVrSupport(supported) {
    store.dispatch({ type: "SET_VR_SUPPORTED", supported });
  },
});

viewport.setMode(initialMode);
hudApi = mountHud({ root: hudEl, store, viewport });

// Optional live weather hydration when ?api= worker URL is provided
fetchLiveWeatherAll().then((sites) => {
  if (sites) store.dispatch({ type: "SET_LIVE_WEATHER", sites });
});
