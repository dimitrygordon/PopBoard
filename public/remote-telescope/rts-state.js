// Pure state store for the open Remote Telescope Simulator sandbox (no DOM, no Three.js).
import { SITE_BY_ID } from "./rts-sites.js";
import { TARGET_BY_ID } from "./rts-catalog.js";
import { computeTargetGeometry, evaluateWeather, findBestWindowMs } from "./rts-astro.js";

export const VISUAL_THEMES = {
  STYLIZED: "stylized",
  HYPERREAL: "hyperreal",
};

export const THEME_STORAGE_KEY = "rts-visual-theme";

export function normalizeVisualTheme(value) {
  return value === VISUAL_THEMES.HYPERREAL ? VISUAL_THEMES.HYPERREAL : VISUAL_THEMES.STYLIZED;
}

export function readStoredTheme(storage) {
  try {
    const store = storage || (typeof window !== "undefined" ? window.localStorage : null);
    if (!store) return VISUAL_THEMES.STYLIZED;
    return normalizeVisualTheme(store.getItem(THEME_STORAGE_KEY));
  } catch {
    return VISUAL_THEMES.STYLIZED;
  }
}

export function writeStoredTheme(theme, storage) {
  const normalized = normalizeVisualTheme(theme);
  try {
    const store = storage || (typeof window !== "undefined" ? window.localStorage : null);
    if (store) store.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // ignore storage quota/privacy errors
  }
  return normalized;
}

export const REQUEST_STATES = {
  DRAFT: "DRAFT",
  SUBMITTED: "SUBMITTED",
  QUEUED: "QUEUED",
  WEATHER_CHECK: "WEATHER_CHECK",
  EXPOSING: "EXPOSING",
  COMPLETED: "COMPLETED",
  WEATHERED_OUT: "WEATHERED_OUT",
  TARGET_UNAVAILABLE: "TARGET_UNAVAILABLE",
  REJECTED: "REJECTED",
  CANCELLED: "CANCELLED",
};

export function createInitialState({
  mode = "preview",
  nowMs = Date.now(),
  siteId = "MK",
  targetId = "M42",
  visualTheme = VISUAL_THEMES.STYLIZED,
} = {}) {
  const site = SITE_BY_ID[siteId] || SITE_BY_ID.MK;
  const target = TARGET_BY_ID[targetId] || TARGET_BY_ID.M42;
  const simMs = findBestWindowMs(site, target, nowMs);
  const filterId = site.filters.includes("Ha") ? "Ha" : site.filters[0];

  return {
    mode, // "preview" | "sim"
    viewMode: "exterior", // "exterior" | "interior"
    visualTheme: normalizeVisualTheme(visualTheme), // "stylized" | "hyperreal"
    vrSupported: false,
    siteId: site.id,
    targetId: target.id,
    simMs,
    useLiveTime: false,
    domeOpen: false,
    weatherOverride: null,
    liveWeatherBySite: {},
    filterId,
    exptimeSec: 120,
    stackCount: 4,
    binning: "2x2",
    mobileTab: "slew",
    targetPickerOpen: false,
    visibilityOpen: false,
    visibilityHours: 24,
    viewerFrameId: null,
    viewer: {
      stretch: "asinh", // "linear" | "log" | "asinh"
      blackPct: 0.02,
      whitePct: 0.995,
      invert: false,
      colormap: "gray", // "gray" | "heat" | "dusk"
      compositeMode: "single", // "single" | "composite"
      showHeader: false,
    },
    queue: [],
    nextReqNum: 1,
    slewNonce: 0,
    slewedToTarget: false,
  };
}

export function getActiveWeather(state) {
  const site = SITE_BY_ID[state.siteId];
  if (site.isSpace) return null;
  if (state.weatherOverride === "storm") {
    return { cloudPct: 86, windMs: 22.4, humidityPct: 92, precipMm: 0.4, dewSpreadC: 0.6 };
  }
  if (state.weatherOverride === "clear") {
    return { cloudPct: 6, windMs: 3.2, humidityPct: 28, precipMm: 0, dewSpreadC: 12.0 };
  }
  return state.liveWeatherBySite[site.id]?.weather || site.defaultWeather;
}

export function reduceState(state, action) {
  switch (action.type) {
    case "ENTER_SANDBOX":
      return { ...state, mode: "sim" };

    case "RETURN_PREVIEW":
      return { ...state, mode: "preview", viewMode: "exterior", viewerFrameId: null, targetPickerOpen: false, visibilityOpen: false };

    case "SET_VIEW_MODE":
      return { ...state, viewMode: action.viewMode === "interior" ? "interior" : "exterior" };

    case "SET_VISUAL_THEME": {
      const nextTheme = normalizeVisualTheme(action.theme);
      if (nextTheme === state.visualTheme) return state;
      return { ...state, visualTheme: nextTheme };
    }

    case "SET_VR_SUPPORTED":
      return { ...state, vrSupported: !!action.supported };

    case "TOGGLE_VISIBILITY":
      return { ...state, visibilityOpen: action.open ?? !state.visibilityOpen, targetPickerOpen: false };

    case "SET_VISIBILITY_HOURS":
      return { ...state, visibilityHours: action.hours === 48 ? 48 : 24 };

    case "SCRUB_TIME": {
      const site = SITE_BY_ID[action.siteId || state.siteId];
      if (!site) return state;
      const filterId = site.filters.includes(state.filterId) ? state.filterId : site.filters[0];
      return { ...state, siteId: site.id, filterId, simMs: Number(action.simMs) || state.simMs, useLiveTime: false };
    }

    case "SET_LIVE_WEATHER":
      return { ...state, liveWeatherBySite: { ...state.liveWeatherBySite, ...(action.sites || {}) } };

    case "SELECT_SITE": {
      const site = SITE_BY_ID[action.siteId];
      if (!site) return state;
      const target = TARGET_BY_ID[state.targetId];
      const filterId = site.filters.includes(state.filterId) ? state.filterId : site.filters[0];
      const simMs = state.useLiveTime ? state.simMs : findBestWindowMs(site, target, Date.now());
      return { ...state, siteId: site.id, filterId, simMs, slewedToTarget: false };
    }

    case "SELECT_TARGET": {
      const target = TARGET_BY_ID[action.targetId];
      if (!target) return state;
      const site = SITE_BY_ID[state.siteId];
      const simMs = state.useLiveTime ? state.simMs : findBestWindowMs(site, target, Date.now());
      return { ...state, targetId: target.id, simMs, targetPickerOpen: false, slewedToTarget: false };
    }

    case "TOGGLE_TARGET_PICKER":
      return { ...state, targetPickerOpen: action.open ?? !state.targetPickerOpen, visibilityOpen: false };

    case "SET_DOME_OPEN": {
      const wx = evaluateWeather(getActiveWeather(state));
      if (action.open && wx.domeClosed) return state;
      return { ...state, domeOpen: !!action.open };
    }

    case "TRIGGER_SLEW": {
      const wx = evaluateWeather(getActiveWeather(state));
      if (wx.domeClosed) return state;
      return { ...state, domeOpen: true, slewNonce: state.slewNonce + 1, slewedToTarget: true };
    }

    case "SET_FILTER": {
      const site = SITE_BY_ID[state.siteId];
      if (!site.filters.includes(action.filterId)) return state;
      return { ...state, filterId: action.filterId };
    }

    case "SET_EXPTIME":
      return { ...state, exptimeSec: Math.max(1, Math.min(600, Math.round(Number(action.exptimeSec) || 120))) };

    case "SET_STACK":
      return { ...state, stackCount: Math.max(1, Math.min(8, Math.round(Number(action.stackCount) || 1))) };

    case "SET_BINNING":
      return { ...state, binning: action.binning === "1x1" ? "1x1" : "2x2" };

    case "SET_WEATHER_OVERRIDE": {
      const next = { ...state, weatherOverride: action.mode ?? null };
      const wx = evaluateWeather(getActiveWeather(next));
      if (wx.domeClosed) next.domeOpen = false;
      return next;
    }

    case "JUMP_BEST_WINDOW": {
      const site = SITE_BY_ID[state.siteId];
      const target = TARGET_BY_ID[state.targetId];
      return { ...state, simMs: findBestWindowMs(site, target, Date.now()), useLiveTime: false };
    }

    case "SET_MOBILE_TAB":
      return { ...state, mobileTab: action.tab };

    case "SUBMIT_OBSERVATION": {
      const site = SITE_BY_ID[state.siteId];
      const target = TARGET_BY_ID[state.targetId];
      const geom = computeTargetGeometry(site, target, state.simMs);
      const wx = evaluateWeather(getActiveWeather(state));
      const id = `PB-RTS-${String(state.nextReqNum).padStart(4, "0")}`;

      let reqState = REQUEST_STATES.EXPOSING;
      let note = "Capturing FITS frame...";
      if (wx.domeClosed) {
        reqState = REQUEST_STATES.WEATHERED_OUT;
        note = wx.label;
      } else if (!geom.observable) {
        reqState = REQUEST_STATES.REJECTED;
        note = geom.blockReason || "Target not observable";
      }

      const item = {
        id,
        siteId: site.id,
        siteName: site.name,
        targetId: target.id,
        targetCode: target.code,
        targetName: target.name,
        filterId: state.filterId,
        exptimeSec: state.exptimeSec,
        stackCount: state.stackCount,
        binning: state.binning,
        altDeg: geom.altDeg,
        azDeg: geom.azDeg,
        airmassX: geom.airmassX,
        submittedMs: state.simMs,
        state: reqState,
        note,
      };
      return {
        ...state,
        domeOpen: reqState === REQUEST_STATES.EXPOSING ? true : state.domeOpen,
        queue: [item, ...state.queue].slice(0, 12),
        nextReqNum: state.nextReqNum + 1,
      };
    }

    case "COMPLETE_OBSERVATION": {
      const queue = state.queue.map((item) =>
        item.id === action.id ? { ...item, state: REQUEST_STATES.COMPLETED, note: "16-bit FITS ready" } : item
      );
      return {
        ...state,
        queue,
        viewerFrameId: action.openViewer ? action.id : state.viewerFrameId,
        viewer: action.openViewer
          ? { stretch: "linear", blackPct: 0.0, whitePct: 1.0, invert: false, colormap: "gray", compositeMode: "single", showHeader: false }
          : state.viewer,
      };
    }

    case "OPEN_VIEWER":
      return {
        ...state,
        viewerFrameId: action.id,
        viewer: { stretch: "asinh", blackPct: 0.02, whitePct: 0.995, invert: false, colormap: "gray", compositeMode: "single", showHeader: false },
      };

    case "CLOSE_VIEWER":
      return { ...state, viewerFrameId: null };

    case "SET_VIEWER":
      return { ...state, viewer: { ...state.viewer, ...action.patch } };

    case "AUTO_STRETCH":
      return { ...state, viewer: { ...state.viewer, stretch: "asinh", blackPct: 0.04, whitePct: 0.992 } };

    default:
      return state;
  }
}

export function createStore(initial) {
  let state = createInitialState(initial);
  const listeners = new Set();
  return {
    getState: () => state,
    dispatch(action) {
      const prev = state;
      state = reduceState(state, action);
      if (state !== prev) {
        for (const fn of listeners) fn(state, prev, action);
      }
      return state;
    },
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
}
