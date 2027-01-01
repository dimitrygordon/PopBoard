import test from "node:test";
import assert from "node:assert/strict";
import { SITES } from "../public/remote-telescope/rts-sites.js";
import { CATALOG } from "../public/remote-telescope/rts-catalog.js";
import { computeTargetGeometry, evaluateWeather, estimateExposureMetrics } from "../public/remote-telescope/rts-astro.js";
import { createStore, REQUEST_STATES } from "../public/remote-telescope/rts-state.js";

test("open sandbox: all 5 observatories and 12 targets are immediately available with no locks", () => {
  assert.strictEqual(SITES.length, 5);
  assert.strictEqual(CATALOG.length, 12);
  const store = createStore({ mode: "preview" });
  assert.strictEqual(store.getState().mode, "preview");
  store.dispatch({ type: "ENTER_SANDBOX" });
  assert.strictEqual(store.getState().mode, "sim");
  for (const s of SITES) {
    store.dispatch({ type: "SELECT_SITE", siteId: s.id });
    assert.strictEqual(store.getState().siteId, s.id);
  }
  for (const t of CATALOG) {
    store.dispatch({ type: "SELECT_TARGET", targetId: t.id });
    assert.strictEqual(store.getState().targetId, t.id);
  }
});

test("hemisphere geometry: 47 Tucanae never rises at Kitt Peak, observable at Paranal", () => {
  const kp = SITES.find((s) => s.id === "KP");
  const pa = SITES.find((s) => s.id === "PA");
  const tuc = CATALOG.find((t) => t.id === "NGC104");
  const gKp = computeTargetGeometry(kp, tuc, Date.UTC(2026, 11, 19, 6, 0, 0));
  assert.strictEqual(gKp.observable, false);
  assert.strictEqual(gKp.airmassX, null);
  const gPa = computeTargetGeometry(pa, tuc, Date.UTC(2026, 11, 19, 2, 0, 0));
  assert.ok(gPa.maxPossibleAlt > 40);
});

test("weather lock closes dome and blocks observation submission", () => {
  const store = createStore({ mode: "sim", siteId: "MK", targetId: "M42" });
  store.dispatch({ type: "SET_DOME_OPEN", open: true });
  assert.strictEqual(store.getState().domeOpen, true);
  store.dispatch({ type: "SET_WEATHER_OVERRIDE", mode: "storm" });
  assert.strictEqual(store.getState().domeOpen, false);
  store.dispatch({ type: "SUBMIT_OBSERVATION" });
  assert.strictEqual(store.getState().queue[0].state, REQUEST_STATES.WEATHERED_OUT);
});

test("observation lifecycle: submit -> complete -> open stretch viewer -> auto-stretch", () => {
  const store = createStore({ mode: "sim", siteId: "MK", targetId: "M42" });
  store.dispatch({ type: "SET_WEATHER_OVERRIDE", mode: "clear" });
  store.dispatch({ type: "SET_DOME_OPEN", open: true });
  store.dispatch({ type: "TRIGGER_SLEW" });
  store.dispatch({ type: "SET_EXPTIME", exptimeSec: 90 });
  store.dispatch({ type: "SET_STACK", stackCount: 4 });
  store.dispatch({ type: "SUBMIT_OBSERVATION" });
  const req = store.getState().queue[0];
  assert.strictEqual(req.state, REQUEST_STATES.EXPOSING);
  store.dispatch({ type: "COMPLETE_OBSERVATION", id: req.id, openViewer: true });
  assert.strictEqual(store.getState().queue[0].state, REQUEST_STATES.COMPLETED);
  assert.strictEqual(store.getState().viewerFrameId, req.id);
  store.dispatch({ type: "AUTO_STRETCH" });
  assert.strictEqual(store.getState().viewer.stretch, "asinh");
});

test("SNR scales with sqrt(stackCount) and weather thresholds evaluate cleanly", () => {
  const mk = SITES.find((s) => s.id === "MK");
  const m1 = CATALOG.find((t) => t.id === "M1");
  const m1x1 = estimateExposureMetrics({ site: mk, target: m1, filterId: "r", exptimeSec: 60, stackCount: 1, binning: "2x2", airmassX: 1.2 });
  const m1x4 = estimateExposureMetrics({ site: mk, target: m1, filterId: "r", exptimeSec: 60, stackCount: 4, binning: "2x2", airmassX: 1.2 });
  assert.ok(m1x4.snr >= m1x1.snr * 1.8 && m1x4.snr <= m1x1.snr * 2.2, `expected ~2x SNR: ${m1x1.snr} vs ${m1x4.snr}`);
  assert.strictEqual(evaluateWeather({ cloudPct: 80, windMs: 5, humidityPct: 40, precipMm: 0, dewSpreadC: 5 }).domeClosed, true);
  assert.strictEqual(evaluateWeather(null).domeClosed, false);
});

test("visualTheme defaults to stylized, toggles cleanly, and persists via rts-visual-theme storage key", async () => {
  const {
    VISUAL_THEMES,
    THEME_STORAGE_KEY,
    normalizeVisualTheme,
    readStoredTheme,
    writeStoredTheme,
  } = await import("../public/remote-telescope/rts-state.js");

  assert.strictEqual(THEME_STORAGE_KEY, "rts-visual-theme");
  assert.strictEqual(normalizeVisualTheme("hyperreal"), VISUAL_THEMES.HYPERREAL);
  assert.strictEqual(normalizeVisualTheme("unknown"), VISUAL_THEMES.STYLIZED);
  assert.strictEqual(normalizeVisualTheme(null), VISUAL_THEMES.STYLIZED);

  const mem = new Map();
  const mockStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
  };

  assert.strictEqual(readStoredTheme(mockStorage), VISUAL_THEMES.STYLIZED);
  writeStoredTheme("hyperreal", mockStorage);
  assert.strictEqual(mem.get("rts-visual-theme"), "hyperreal");
  assert.strictEqual(readStoredTheme(mockStorage), VISUAL_THEMES.HYPERREAL);

  const store = createStore({ mode: "sim", siteId: "MK", targetId: "M42" });
  assert.strictEqual(store.getState().visualTheme, VISUAL_THEMES.STYLIZED);
  store.dispatch({ type: "SET_VISUAL_THEME", theme: "hyperreal" });
  assert.strictEqual(store.getState().visualTheme, VISUAL_THEMES.HYPERREAL);
  store.dispatch({ type: "SET_VISUAL_THEME", theme: "stylized" });
  assert.strictEqual(store.getState().visualTheme, VISUAL_THEMES.STYLIZED);
});
