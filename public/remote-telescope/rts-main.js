// Entry point for PopBoard Remote Telescope Simulator (Open Observatory Sandbox + Stylized/HyperReal + Quest 3S VR).
import {
  createStore,
  normalizeVisualTheme,
  readStoredTheme,
  writeStoredTheme,
  VISUAL_THEMES,
  REQUEST_STATES,
} from "./rts-state.js";
import { SITE_BY_ID } from "./rts-sites.js";
import { TARGET_BY_ID } from "./rts-catalog.js";
import { computeTargetGeometry, evaluateWeather } from "./rts-astro.js";
import { getActiveWeather } from "./rts-state.js";
import { createObservatoryViewport } from "./rts-observatory.js";
import { mountHud } from "./rts-hud.js";
import { fetchLiveWeatherAll } from "./rts-api.js";

const params = new URLSearchParams(window.location.search);
const xrSimParam = params.get("xrsim") === "1";
const calmParam = params.get("calm") === "1";
const initialMode = xrSimParam || params.get("mode") === "sim" || params.get("demo") === "1" ? "sim" : "preview";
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
  xrSimMode: xrSimParam,
  calmMode: calmParam,
});

let hudApi = null;
let viewport = null;

function setRtsTheme(theme) {
  const next = normalizeVisualTheme(theme);
  document.documentElement.dataset.theme = next;
  syncPosterForTheme(next);
  writeStoredTheme(next);
  store.dispatch({ type: "SET_VISUAL_THEME", theme: next });
  if (viewport) viewport.setTheme(next);
  window.dispatchEvent(new CustomEvent("rts:theme-change", { detail: { theme: next } }));
}

const vrActions = {
  toggleDome() {
    const s = store.getState();
    const nextOpen = !s.domeOpen;
    store.dispatch({ type: "SET_DOME_OPEN", open: nextOpen });
    if (viewport) viewport.send({ type: nextOpen ? "OPEN_DOME" : "CLOSE_DOME" });
  },
  slewToTarget() {
    const s = store.getState();
    const site = SITE_BY_ID[s.siteId];
    const target = TARGET_BY_ID[s.targetId];
    const geom = computeTargetGeometry(site, target, s.simMs);
    store.dispatch({ type: "TRIGGER_SLEW" });
    const after = store.getState();
    if (!after.slewedToTarget || after.actionNotice) return { ok: false, reason: after.actionNotice };
    if (viewport) {
      viewport.send({ type: "SLEW_TO", azDeg: geom.azDeg ?? 145, altDeg: geom.altDeg ?? 60 });
    }
    return { ok: true };
  },
  exposeFrame({ openDesktopViewer = false } = {}) {
    const s = store.getState();
    const site = SITE_BY_ID[s.siteId];
    const target = TARGET_BY_ID[s.targetId];
    const geom = computeTargetGeometry(site, target, s.simMs);
    const wx = evaluateWeather(getActiveWeather(s));
    if (wx.domeClosed) {
      store.dispatch({ type: "SET_ACTION_NOTICE", notice: "Dome closed by weather" });
      return { ok: false, reason: "Dome closed by weather" };
    }
    if (!s.domeOpen) {
      store.dispatch({ type: "SET_ACTION_NOTICE", notice: "Open the dome first" });
      return { ok: false, reason: "Open the dome first" };
    }
    if (!s.slewedToTarget && !s.mission1.slewed) {
      store.dispatch({ type: "SET_ACTION_NOTICE", notice: "Slew to M 42 first" });
      return { ok: false, reason: "Slew to M 42 first" };
    }
    if (!geom.observable) {
      const reason = geom.altDeg < 0 || /horizon|rise|Below/i.test(geom.blockReason || "")
        ? "Target below the horizon"
        : (geom.blockReason || "Target not observable");
      store.dispatch({ type: "SET_ACTION_NOTICE", notice: reason });
      return { ok: false, reason };
    }
    store.dispatch({ type: "SUBMIT_OBSERVATION" });
    const latest = store.getState().queue[0];
    if (!latest || latest.state !== REQUEST_STATES.EXPOSING) return;
    if (viewport) viewport.send({ type: "START_EXPOSE", durationSec: 1.8 });
    const delayMs = calmParam ? 60 : 1200;
    window.setTimeout(() => {
      store.dispatch({ type: "COMPLETE_OBSERVATION", id: latest.id, openViewer: openDesktopViewer });
    }, delayMs);
  },
  toggleTheme() {
    const s = store.getState();
    setRtsTheme(s.visualTheme === VISUAL_THEMES.HYPERREAL ? VISUAL_THEMES.STYLIZED : VISUAL_THEMES.HYPERREAL);
  },
  async exitVR() {
    if (viewport) await viewport.exitVR();
    store.dispatch({ type: "SET_XRSIM_MODE", enabled: false });
  },
};

viewport = createObservatoryViewport({
  container: stageEl,
  posterEl,
  modelUrl,
  interiorModelUrl,
  hyperrealModelUrl,
  hyperrealInteriorModelUrl,
  initialTheme,
  forceFallback,
  calmMode: calmParam,
  store,
  vrActions,
  onStateChange() {
    if (hudApi) hudApi.render();
  },
  onVrSupport(supported) {
    store.dispatch({ type: "SET_VR_SUPPORTED", supported });
  },
  onVrSessionChange({ xrSim }) {
    store.dispatch({ type: "SET_XRSIM_MODE", enabled: !!xrSim });
  },
});

window.__RTS_SET_THEME__ = setRtsTheme;
window.__RTS_STORE__ = store;

viewport.setMode(initialMode);
if (xrSimParam) {
  viewport.setXrSimMode(true);
}
hudApi = mountHud({ root: hudEl, store, viewport, onThemeChange: setRtsTheme });

// Optional live weather hydration when ?api= worker URL is provided
fetchLiveWeatherAll().then((sites) => {
  if (sites) store.dispatch({ type: "SET_LIVE_WEATHER", sites });
});
