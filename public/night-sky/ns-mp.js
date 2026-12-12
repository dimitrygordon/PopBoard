// Night Sky Class Session adapter. Syncs control INPUTS only: the place (loc, lat, lon, tz), the clock as the teacher set it
// ({ t0, w0, speed } plus the time spec, so every device runs the same sim time from its own wall clock) and the sky toggles.
// Never synced: look (each student's own view direction), ui, debug, lab, lock, vignette (comfort), See my room, and every
// derived output (sky matrices, sun position, picks). The sky dome, ground and cardinals are the virtual backdrop Class
// Passthrough hides (layers/ground.js already hides them whenever frame.passthrough is on).
import { createLabAdapter, startLabMp, overlayHost, num, bool, pick } from "../vr-mp/vr-mp-lab.js";
import { PLACES, MIN_MS, MAX_MS, MAX_SPEED } from "./ns-state.js?v=20261211a";

export const PLACE_KEYS = ["loc", "lat", "lon", "tz", "tzGiven", "latLonGiven"];
export const TIME_KEYS = ["clock", "timeSpec"];
export const SKY_KEYS = ["lines", "art", "names", "artalpha", "starnames", "grid", "planets", "milkyway", "trails", "ground", "sky", "mag", "hl"];
export const MP_KEYS = [...PLACE_KEYS, ...TIME_KEYS, ...SKY_KEYS];
export const PRIVATE_KEYS = ["look", "ui", "debug", "lab", "extra", "lock", "vignette", "seeRoom", "lastSpeed", "clampNote"];
/** Classmates stand around the viewer, on the horizon, front left and front right (the sky has no bench). */
export const PEER_RING = { r: 2.4, angScale: 0.52, shift: 0, rightShift: 0, pill: { scale: 1.9 } }; // first pair at +-22 deg, between S and SE / SW, so pills never sit on a cardinal letter
export const SUMMARY = [{ k: "loc", label: "place" }, { k: "clock.speed", label: "speed", unit: "x" }];
export const MP_HUD_POSE = { pos: [0, 1.27, -0.85], yaw: 0, pitch: 0.45 }; // low and centred over the empty ground, under the classmates and the horizon
const GRIDS = ["altaz", "eq", "ecl"];
const SKIES = ["night", "real"];
const WALL_MIN = Date.UTC(1970, 0, 1), WALL_MAX = Date.UTC(2100, 11, 31, 23, 59, 59);
const TIMESPECS = ["now", "local", "utc"];

export function nightSkyState(st) {
  const o = pick(st, MP_KEYS);
  o.clock = { t0: +st.clock.t0, w0: +st.clock.w0, speed: +st.clock.speed };
  o.timeSpec = { ...st.timeSpec }; o.grid = [...st.grid];
  return o;
}
/** Sanitize a remote payload into a state patch (unknown or invalid values keep the current value). */
export function sanitizeNightSky(s, cur) {
  const p = {};
  if (s.loc === null || (typeof s.loc === "string" && PLACES[s.loc])) p.loc = s.loc;
  p.lat = num(s.lat, -90, 90, cur.lat); p.lon = num(s.lon, -180, 180, cur.lon);
  if (typeof s.tz === "string" && s.tz.length < 64) { try { new Intl.DateTimeFormat("en-US", { timeZone: s.tz }); p.tz = s.tz; } catch { /* keep */ } }
  p.tzGiven = bool(s.tzGiven); p.latLonGiven = bool(s.latLonGiven);
  const c = s.clock || {};
  // t0 is a sim time (clamped to the lab range 1900..2050 like clampMs); w0 is a wall-clock anchor, accepted within 1970..2100
  if ([c.t0, c.w0, c.speed].every((x) => typeof x === "number" && Number.isFinite(x))) p.clock = { t0: num(c.t0, MIN_MS, MAX_MS, cur.clock.t0), w0: num(c.w0, WALL_MIN, WALL_MAX, cur.clock.w0), speed: num(c.speed, -MAX_SPEED, MAX_SPEED, cur.clock.speed) };
  if (s.timeSpec && TIMESPECS.includes(s.timeSpec.kind)) p.timeSpec = { kind: s.timeSpec.kind, ...(typeof s.timeSpec.iso === "string" ? { iso: s.timeSpec.iso.slice(0, 32) } : {}), ...(typeof s.timeSpec.date === "string" ? { date: s.timeSpec.date.slice(0, 10) } : {}), ...(typeof s.timeSpec.time === "string" ? { time: s.timeSpec.time.slice(0, 5) } : {}) };
  for (const k of ["lines", "art", "names", "starnames", "planets", "milkyway", "ground"]) if (typeof s[k] === "boolean") p[k] = s[k];
  p.artalpha = num(s.artalpha, 0, 1, cur.artalpha); p.trails = num(s.trails, 0, 24, cur.trails); p.mag = num(s.mag, -2, 8, cur.mag);
  if (Array.isArray(s.grid)) p.grid = GRIDS.filter((g) => s.grid.includes(g));
  if (SKIES.includes(s.sky)) p.sky = s.sky;
  if (s.hl === null || (typeof s.hl === "string" && /^(polaris|[a-z]{3}|hip:\d+)$/.test(s.hl))) p.hl = s.hl;
  return p;
}

/** app: the ns-main boot() result. */
export function createNightSkyAdapter(app, { refresh = () => {} } = {}) {
  return createLabAdapter({
    id: "night-sky", keys: MP_KEYS, privateKeys: PRIVATE_KEYS, peerRing: PEER_RING,
    summaryKeys: SUMMARY, lockGroups: ["time", "place", "sky"],
    read: () => nightSkyState(app.state),
    write(s) { app.mp.apply(sanitizeNightSky(s, app.state)); refresh(); },
    lock: (on, reason) => { app.mp.lock(on, reason); refresh(); },
    toast: (m) => { const el = document.getElementById("status"); if (el) { el.textContent = m; setTimeout(() => { if (el.textContent === m) el.textContent = ""; }, 2400); } },
    anchor: () => ({ x: 0, y: 1.0, z: 0, yaw: 0 }), environment: () => [], // ns-main.js passes the live anchor to the XR layer
    sceneStats: () => (app.mp.layer ? app.mp.layer.stats() : null)
  });
}

/** Called by ns-page-ui.js only when the URL carries a class context. */
export async function startNightSkyMp(app, { stage, hdr, controls, refresh } = {}) {
  const adapter = createNightSkyAdapter(app, { refresh });
  const boot = await startLabMp(adapter, { moduleInfo: { moduleId: "night-sky", file: "study-night-sky.html", title: "Night Sky" }, host: overlayHost(stage, { top: "auto", bottom: "64px" }), hdr, controls, applyPassthrough: () => { if (app.mp.layer) app.mp.layer.applyPolicy(); } });
  if (!boot) return { adapter, boot: null };
  const { attachLabXr } = await import("../vr-mp/vr-mp-lab.js");
  await app.mp.attach(boot, attachLabXr, { hudPose: MP_HUD_POSE, peerRing: PEER_RING });
  return { adapter, boot };
}
