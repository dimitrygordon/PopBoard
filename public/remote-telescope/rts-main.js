// Entry point for PopBoard Remote Telescope Simulator (Open Observatory Sandbox).
import { createStore } from "./rts-state.js";
import { createObservatoryViewport } from "./rts-observatory.js";
import { mountHud } from "./rts-hud.js";

const params = new URLSearchParams(window.location.search);
const initialMode = params.get("mode") === "sim" || params.get("demo") === "1" ? "sim" : "preview";
const forceFallback = params.get("fallback") === "1";
const modelUrl = params.get("model") || "remote-telescope/models/observatory.glb";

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
  forceFallback,
  onStateChange() {
    if (hudApi) hudApi.render();
  },
});

viewport.setMode(initialMode);
hudApi = mountHud({ root: hudEl, store, viewport });
