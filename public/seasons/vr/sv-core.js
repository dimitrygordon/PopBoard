// Seasons, Eclipses & Celestial Geometry: DOM-free controller shared by the desktop page and the VR orrery.
// Lifted from seasons-ui.js without behavior change. Physics stays in seasons-physics.js; this file only moves state.
import * as P from "../../seasons-physics.js";

export const CONTROLS = {
  seasons: ["tilt", "date", "lat"], sunlight: ["tilt", "date", "lat"], daylight: ["tilt", "date", "lat"],
  eclipses: ["date", "hour"], nodes: ["incl", "date", "hour"], precession: ["year", "tilt"], sky: ["lat", "date", "hour", "tilt"], sandbox: ["tilt", "date", "hour", "lat", "incl", "year"]
};
export const PLAY_RATE = { seasons: ["date", 8], sunlight: ["date", 8], daylight: ["date", 8], eclipses: ["hour", 3], nodes: ["date", 4], precession: ["year", 1200], sky: ["hour", 1.5], sandbox: ["hour", 24] };
export const SPEEDS = [["1 hour/s", 1], ["1 day/s", 24], ["10 days/s", 240]];
export const FMT = {
  tilt: (v) => `${P.fmtNum(v, 1)}\u00b0`, date: (v) => P.dateParts(v).label, lat: (v) => P.fmtLat(v),
  hour: (v) => `${P.fmtClock(v)} solar time`, incl: (v) => `${P.fmtNum(v, 2)}\u00b0`, year: (v) => P.fmtYear(v)
};
/** VR-only latitude chips (Tesla: exact decimals, not snapped to the 1 degree slider step). */
export const INDIANA = [{ label: "Indianapolis 39.8°N", lat: 39.8 }, { label: "Jasper 38.4°N", lat: 38.4 }];

/** Chips for a mode as data. act: { set } | { jump: t } | { next: 0 | 180 } | { speed }. vr: true marks VR-only chips. */
export function chips(mode, st) {
  const out = [], c = (label, act, pressed, vr) => out.push({ label, act, pressed, vr: !!vr });
  if (["seasons", "sunlight", "daylight"].includes(mode)) {
    c("Mar 20", { set: { date: P.dayOfYear(2, 20) } }); c("Jun 21", { set: { date: P.dayOfYear(5, 21) } });
    c("Sep 22", { set: { date: P.dayOfYear(8, 22) } }); c("Dec 21", { set: { date: P.dayOfYear(11, 21) } });
    c("Tilt 0°", { set: { tilt: 0 } }, st.tilt === 0); c("Tilt 23.4°", { set: { tilt: 23.4 } }, st.tilt === 23.4); c("Tilt 90°", { set: { tilt: 90 } }, st.tilt === 90);
    for (const i of INDIANA) c(i.label, { set: { lat: i.lat } }, st.lat === i.lat, true);
  } else if (mode === "eclipses") {
    for (const e of P.ECLIPSES_2026) c(e.label, { jump: P.nearestSyzygy(e.t, e.kind === "solar" ? 0 : 180) });
    c("Next new Moon", { next: 0 }); c("Next full Moon", { next: 180 });
  } else if (mode === "nodes") {
    c("Real tilt 5.15°", { set: { incl: 5.15 } }, st.incl === 5.15); c("No tilt", { set: { incl: 0 } }, st.incl === 0);
    c("Next new Moon", { next: 0 }); c("Next full Moon", { next: 180 });
  } else if (mode === "precession") {
    c("Thuban, 2800 BC", { set: { year: -2800 } }); c("Today", { set: { year: P.BASE_YEAR } }); c("Vega, AD 14000", { set: { year: 14000 } });
  } else if (mode === "sandbox") {
    for (const [l, v] of SPEEDS) c(l, { speed: v }, PLAY_RATE.sandbox[1] === v);
    c("Oct 28", { set: { date: P.dayOfYear(9, 28) } });
  } else if (mode === "sky") {
    c("Equator", { set: { lat: 0 } }); c("42°N", { set: { lat: 42 } }); c("Arctic 70°N", { set: { lat: 70 } }); c("34°S", { set: { lat: -34 } });
    c("Jun 21", { set: { date: P.dayOfYear(5, 21) } }); c("Dec 21", { set: { date: P.dayOfYear(11, 21) } });
    for (const i of INDIANA) c(i.label, { set: { lat: i.lat } }, st.lat === i.lat, true);
  }
  return out;
}

export function nextSyzygy(st, target) {
  const t = st.date + st.hour / 24;
  let x = P.nearestSyzygy(t, target);
  if (x <= t + 0.01) x = P.nearestSyzygy(x + P.SYNODIC_DAYS, target);
  return x;
}
/** Writes date and hour for time t (days), rounded to 15 minutes and clamped to the year, as the desktop chips do. */
export function jumpTo(st, t) {
  t = P.clamp(t, 0, 364.99);
  const q = Math.round(t * 96) / 96; // nearest 15 min
  st.date = Math.floor(q); st.hour = P.clamp(Math.round((q - st.date) * 96) / 4, 0, 23.75);
}
/** Snaps v to the slider's range and step (what an input type=range would store). */
export function snapSlider(key, v) {
  const s = P.SLIDERS[key];
  const n = Math.round((P.clamp(v, s.min, s.max) - s.min) / s.step);
  return P.clamp(+(s.min + n * s.step).toFixed(6), s.min, s.max);
}
/** One play tick: advances the mode's play variable by its rate. Returns the key it moved. Same rules as the old tick(). */
export function advance(st, dt) {
  const [k, rate] = PLAY_RATE[st.mode], s = P.SLIDERS[k];
  let v = st[k] + rate * dt;
  if (k === "hour") { while (v >= 24) { v -= 24; st.date = (Math.floor(st.date) + 1) % 365; } }
  if (v > s.max) v = k === "hour" ? v : s.min;
  if (k === "date") v = v % 365;
  st[k] = v; // continuous while playing
  return k;
}

/** Initial state from a query string, exactly as the desktop builds it. */
export function initialState(search) {
  const st = { mode: P.modeFromSearch(search), playing: false };
  for (const [k, s] of Object.entries(P.SLIDERS)) st[k] = s.value;
  Object.assign(st, P.paramsFromSearch(search));
  return st;
}

/** Controller bound to one state object. Both views call it, so they can never disagree. */
export function createController(st, { userSetDate = false } = {}) {
  let eclDefaulted = false;
  return {
    st,
    /** Returns true when the mode change jumped time (first visit to Eclipses). */
    setMode(m) {
      st.mode = m;
      // First visit to Eclipses with the default date: start at the Aug 12, 2026 total solar eclipse.
      if (m === "eclipses" && !eclDefaulted && !userSetDate && st.date === P.SLIDERS.date.value) { eclDefaulted = true; jumpTo(st, P.nearestSyzygy(P.ECLIPSES_2026[2].t, 0)); return true; }
      return false;
    },
    applyChip(ch) {
      const a = ch.act;
      if (a.set) Object.assign(st, a.set);
      else if (a.jump !== undefined) jumpTo(st, a.jump);
      else if (a.next !== undefined) jumpTo(st, nextSyzygy(st, a.next));
      else if (a.speed !== undefined) PLAY_RATE.sandbox[1] = a.speed;
    },
    setSlider(k, v) { st[k] = snapSlider(k, v); },
    jumpTo: (t) => jumpTo(st, t),
    advance: (dt) => advance(st, dt)
  };
}
