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

export const MISSIONS = [
  {
    id: 1,
    title: "Mission 1: First Light",
    goal: "Your picture came out black. Open the dome, slew to M\u00a042, expose, then stretch.",
    hint: "Raw 16-bit FITS frames look almost black until you stretch the brightness curve.",
    steps: ["Open dome", "Slew to M 42", "Expose frame", "Stretch image"],
  },
  {
    id: 2,
    title: "Mission 2: Chase the Night",
    goal: "Open World Map, compare northern and southern sites, and find a night window at 30\u00b0 or higher.",
    hint: "Some targets like 47 Tucanae never rise in the north and need Cerro Paranal in Chile.",
    steps: ["Open the World Map", "Compare two observatory sites", "Jump to a night window at 30° or higher"],
  },
  {
    id: 3,
    title: "Mission 3: Catch More Photons",
    goal: "Raise Exposure Time or Stack Count to lift SNR above 12 without clipping the detector.",
    hint: "Stacking N frames boosts signal-to-noise by sqrt(N) without saturating bright stars.",
    steps: ["Change Exposure Time or Stack Count", "Reach SNR 12 or higher", "Keep bright stars from clipping"],
  },
];

export function createInitialState({
  mode = "preview",
  nowMs = Date.now(),
  siteId = "MK",
  targetId = "M42",
  visualTheme = VISUAL_THEMES.STYLIZED,
  xrSimMode = false,
  calmMode = false,
} = {}) {
  const site = SITE_BY_ID[siteId] || SITE_BY_ID.MK;
  const target = TARGET_BY_ID[targetId] || TARGET_BY_ID.M42;
  const simMs = findBestWindowMs(site, target, nowMs);
  const filterId = site.filters.includes("Ha") ? "Ha" : site.filters[0];

  return {
    mode: xrSimMode ? "sim" : mode, // "preview" | "sim"
    viewMode: xrSimMode ? "interior" : "exterior", // "exterior" | "interior"
    visualTheme: normalizeVisualTheme(visualTheme), // "stylized" | "hyperreal"
    vrSupported: false,
    xrSimMode: !!xrSimMode,
    calmMode: !!calmMode,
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
      stretch: "linear", // starts raw so stretching reveals the nebula
      blackPct: 0.0,
      whitePct: 1.0,
      invert: false,
      colormap: "gray", // "gray" | "heat" | "dusk"
      compositeMode: "single", // "single" | "composite"
      showHeader: false,
    },
    queue: [],
    nextReqNum: 1,
    slewNonce: 0,
    slewedToTarget: false,
    activeMission: 1,
    missionGuideOpen: true,
    mission1: {
      domeOpened: false,
      slewed: false,
      exposed: false,
      stretched: false,
      complete: false,
      dismissed: false,
      completedAtMs: null,
    },
    mission2: { mapOpened: false, sitesVisited: [site.id] },
    mission3: { tuned: false },
    actionNotice: null,
    exposureActive: false,
  };
}

function updateMission1(prev, patch) {
  const next = { ...prev, ...patch };
  if (next.domeOpened && next.slewed && next.exposed && next.stretched) {
    next.complete = true;
    if (!next.completedAtMs) next.completedAtMs = Date.now();
  }
  return next;
}

export function mission1NextStep(m1) {
  if (!m1 || !m1.domeOpened) return { index: 1, label: "1. Open Dome", button: "open-dome" };
  if (!m1.slewed) return { index: 2, label: "2. Slew M 42", button: "slew-target" };
  if (!m1.exposed) return { index: 3, label: "3. Expose 30s", button: "expose" };
  if (!m1.stretched) return { index: 4, label: "4. Stretch Frame", button: "stretch" };
  return { index: 5, label: "Done! 4/4", button: null };
}

export function formatCompletionTime(ms) {
  if (!ms) return "";
  return new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function mission1CompletionLines(m1) {
  const time = formatCompletionTime(m1 && m1.completedAtMs);
  const mark = (ok, label) => (ok ? "✓ " : "") + label;
  return {
    timeLabel: time ? "Done " + time : "Done",
    steps: [
      mark(!!(m1 && m1.domeOpened), "Dome"),
      mark(!!(m1 && m1.slewed), "Slew"),
      mark(!!(m1 && m1.exposed), "Expose"),
      mark(!!(m1 && m1.stretched), "Stretch"),
    ],
  };
}

function refusalForOrder(state, step) {
  const wx = evaluateWeather(getActiveWeather(state));
  if (wx.domeClosed) return "Dome closed by weather";
  if (!state.domeOpen) return "Open the dome first";
  if (step === "expose" && !state.mission1.slewed && !state.slewedToTarget) return "Slew to M 42 first";
  return null;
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
      return { ...state, mode: "preview", viewMode: "exterior", xrSimMode: false, viewerFrameId: null, targetPickerOpen: false, visibilityOpen: false };

    case "SET_XRSIM_MODE":
      return {
        ...state,
        xrSimMode: !!action.enabled,
        mode: action.enabled ? "sim" : state.mode,
        viewMode: action.enabled ? "interior" : state.viewMode,
      };

    case "SET_VIEW_MODE":
      return { ...state, viewMode: action.viewMode === "interior" ? "interior" : "exterior" };

    case "SET_VISUAL_THEME": {
      const nextTheme = normalizeVisualTheme(action.theme);
      if (nextTheme === state.visualTheme) return state;
      return { ...state, visualTheme: nextTheme };
    }

    case "SET_VR_SUPPORTED":
      return { ...state, vrSupported: !!action.supported };

    case "SET_ACTIVE_MISSION":
      return { ...state, activeMission: Math.max(1, Math.min(3, Number(action.mission) || 1)), missionGuideOpen: true };

    case "TOGGLE_MISSION_GUIDE":
      return { ...state, missionGuideOpen: action.open ?? !state.missionGuideOpen };

    case "DISMISS_COMPLETION":
      return { ...state, mission1: { ...state.mission1, dismissed: true } };

    case "RESET_SANDBOX":
      return {
        ...createInitialState({
          mode: state.mode,
          siteId: "MK",
          targetId: "M42",
          visualTheme: state.visualTheme,
          xrSimMode: state.xrSimMode,
          calmMode: state.calmMode,
        }),
        vrSupported: state.vrSupported,
        liveWeatherBySite: state.liveWeatherBySite,
      };

    case "TOGGLE_VISIBILITY": {
      const open = action.open ?? !state.visibilityOpen;
      return {
        ...state,
        visibilityOpen: open,
        targetPickerOpen: false,
        mission2: open ? { ...state.mission2, mapOpened: true } : state.mission2,
      };
    }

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
      const visited = state.mission2.sitesVisited.includes(site.id)
        ? state.mission2.sitesVisited
        : [...state.mission2.sitesVisited, site.id];
      return { ...state, siteId: site.id, filterId, simMs, slewedToTarget: false, mission2: { ...state.mission2, sitesVisited: visited } };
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
      if (action.open && wx.domeClosed) return { ...state, actionNotice: "Dome closed by weather" };
      const open = !!action.open;
      return {
        ...state,
        domeOpen: open,
        actionNotice: null,
        mission1: open ? updateMission1(state.mission1, { domeOpened: true }) : state.mission1,
      };
    }

    case "TRIGGER_SLEW": {
      const reason = refusalForOrder(state, "slew");
      if (reason) return { ...state, actionNotice: reason };
      return {
        ...state,
        slewNonce: state.slewNonce + 1,
        slewedToTarget: true,
        actionNotice: null,
        mission1: updateMission1(state.mission1, { slewed: true }),
      };
    }

    case "SET_FILTER": {
      const site = SITE_BY_ID[state.siteId];
      if (!site.filters.includes(action.filterId)) return state;
      return { ...state, filterId: action.filterId };
    }

    case "SET_EXPTIME":
      return { ...state, exptimeSec: Math.max(1, Math.min(600, Math.round(Number(action.exptimeSec) || 120))), mission3: { ...state.mission3, tuned: true } };

    case "SET_STACK":
      return { ...state, stackCount: Math.max(1, Math.min(8, Math.round(Number(action.stackCount) || 1))), mission3: { ...state.mission3, tuned: true } };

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
      return { ...state, simMs: findBestWindowMs(site, target, Date.now()), useLiveTime: false, mission2: { ...state.mission2, windowFound: true } };
    }

    case "SET_ACTION_NOTICE":
      return { ...state, actionNotice: action.notice ?? null };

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
      let notice = null;
      if (wx.domeClosed) {
        reqState = REQUEST_STATES.WEATHERED_OUT;
        note = wx.label;
        notice = "Dome closed by weather";
      } else if (!state.domeOpen) {
        return { ...state, actionNotice: "Open the dome first" };
      } else if (!state.slewedToTarget && !state.mission1.slewed) {
        return { ...state, actionNotice: "Slew to M 42 first" };
      } else if (!geom.observable) {
        reqState = REQUEST_STATES.REJECTED;
        note = geom.blockReason || "Target not observable";
        notice = geom.altDeg < 0 || /horizon|rise|Below/i.test(note) ? "Target below the horizon" : note;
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
        domeOpen: state.domeOpen,
        queue: [item, ...state.queue].slice(0, 12),
        nextReqNum: state.nextReqNum + 1,
        actionNotice: notice,
        exposureActive: reqState === REQUEST_STATES.EXPOSING,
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
        mission1: updateMission1(state.mission1, { exposed: true }),
        exposureActive: false,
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

    case "SET_VIEWER": {
      const nextViewer = { ...state.viewer, ...action.patch };
      const didStretch =
        state.mission1.exposed &&
        (nextViewer.stretch !== "linear" || nextViewer.whitePct < 0.995 || nextViewer.blackPct > 0.005);
      return {
        ...state,
        viewer: nextViewer,
        mission1: didStretch ? updateMission1(state.mission1, { stretched: true }) : state.mission1,
      };
    }

    case "AUTO_STRETCH":
      return {
        ...state,
        viewer: { ...state.viewer, stretch: "asinh", blackPct: 0.04, whitePct: 0.992 },
        mission1: state.mission1.exposed ? updateMission1(state.mission1, { stretched: true }) : state.mission1,
      };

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
