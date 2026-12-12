// Seasons & Eclipses VR: pure mapping from the shared physics (seasons-physics.js) to orrery scene transforms,
// plus the inverse maps the grabs use. No THREE, no DOM. Vectors are plain [x, y, z] arrays.
// Frames: physics is heliocentric ecliptic (x toward ecliptic longitude 0, z = ecliptic north).
// Scene (orrery local, meters, Sun at the origin, y up): scene = [ecl.y, ecl.z, ecl.x]. That is a cyclic swap,
// so handedness is kept and orbits run counterclockwise seen from above, as from ecliptic north.
// Rule: no formula for declination, altitude, phase, eclipse type, day length or flux lives here. Those come from P.
import * as P from "../../seasons-physics.js";

export const S = {
  TABLE_Y: 0.85, ECL_Y: 0.97, TABLE_R: 0.8, ORBIT_R: 0.45, SUN_R: 0.06, EARTH_R: 0.05,
  MOON_R: 0.05 * P.REAL.moonRadius / P.REAL.earthRadius, MOON_ORBIT: 0.16, PIN_LEN: 0.16,
  BEAM_W: 0.012, BEAM_LEN: 0.3, TABLE_STEP: 0.1, TABLE_MAX: 0.3, EYE_MAX: 0.75
};
/** Scene meters per kilometer, on the Earth and Moon scale (sizes and widths true; distances squeezed). */
export const KM = S.EARTH_R / P.REAL.earthRadius;
export const SEASON_DAYS = [P.dayOfYear(2, 20), P.dayOfYear(5, 21), P.dayOfYear(8, 22), P.dayOfYear(11, 21)];
export const TILT_DETENTS = [0, 23.4, 90];

const D = Math.PI / 180;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const angleDeg = (a, b) => Math.acos(P.clamp(dot(unit(a), unit(b)), -1, 1)) / D;
/** Ecliptic unit vector for longitude, latitude (deg). */
export const sph = (lon, lat) => [Math.cos(lat * D) * Math.cos(lon * D), Math.cos(lat * D) * Math.sin(lon * D), Math.sin(lat * D)];
export const eclToScene = (v) => [v[1], v[2], v[0]];
export const sceneToEcl = (v) => [v[2], v[0], v[1]];
export const UP = [0, 1, 0];

/** Moon tilt drawing factor: 3x in Moon tilt mode unless the student switched it to 1x, true elsewhere (desktop caption). */
export function tiltExaggeration(mode, nodes3x = true) { return mode === "nodes" && nodes3x ? 3 : 1; }

/** Earth's spin frame (ecliptic coordinates): pole P from P.poleAt(year, tilt), equinox X and Y in the equator. */
export function equatorFrame(year, tilt) {
  const pole = P.poleAt(year, tilt);
  const Pv = sph(pole.lon, pole.lat);
  const X = sph(pole.lon - 90, 0);               // equator meets ecliptic here (lon 0 at year 2000)
  const Y = cross(Pv, X);
  return { P: Pv, X, Y, pole };
}

/** Everything the scene needs for one state. snap = P.snapshot(st). */
export function orrery(st, snap, opts = {}) {
  const ex = tiltExaggeration(st.mode, opts.nodes3x !== false);
  const earthLon = P.norm360(snap.sun.lon + 180);
  const earth = mul(eclToScene(sph(earthLon, 0)), S.ORBIT_R);           // drawn as a circle; true distance is a readout
  const sunDirEcl = sph(snap.sun.lon, 0);                                 // from Earth toward the Sun
  const sunDir = eclToScene(sunDirEcl);
  const lightDir = mul(sunDir, -1);                                       // Sun to Earth: parallel light, true 90 degree terminator
  const f = equatorFrame(st.year, st.tilt);
  const sunRA = Math.atan2(dot(sunDirEcl, f.Y), dot(sunDirEcl, f.X)) / D;
  const lst = sunRA + 15 * (st.hour - 12);                                // prime meridian observer: local solar time = UTC
  const M0 = add(mul(f.X, Math.cos(lst * D)), mul(f.Y, Math.sin(lst * D)));  // prime meridian on the equator
  const zenEcl = add(mul(M0, Math.cos(st.lat * D)), mul(f.P, Math.sin(st.lat * D)));
  const pole = eclToScene(f.P), meridian = eclToScene(M0), zenith = eclToScene(zenEcl);
  // globe basis for a THREE SphereGeometry (u = 0.5 is longitude 0 on +x, north on +y, 90E on -z)
  const basis = [meridian, pole, cross(meridian, pole)];
  const observer = add(earth, mul(zenith, S.EARTH_R));
  const sunAlt = Math.asin(P.clamp(dot(zenith, sunDir), -1, 1)) / D;
  // Moon: true direction from Earth, drawn tilt factor applied to its latitude, squeezed distance
  const m = snap.moon;
  const moonDirEcl = sph(m.lon, m.lat * ex);
  const moon = add(earth, mul(eclToScene(moonDirEcl), S.MOON_ORBIT));
  const inc = st.incl * ex;
  const ringNormal = eclToScene([Math.sin(inc * D) * Math.sin(m.node * D), -Math.sin(inc * D) * Math.cos(m.node * D), Math.cos(inc * D)]);
  const nodes = [m.node, m.node + 180].map((lon) => add(earth, mul(eclToScene(sph(lon, 0)), S.MOON_ORBIT)));
  const lim = P.eclipseLimits(st.incl);
  const nodePulse = P.sunNodeAngle(snap.t) < lim.solar;
  return { earth, earthLon, sunDir, lightDir, pole, meridian, zenith, basis, observer, sunAlt, moon, ringNormal, nodes, nodePulse, ex, inclDrawn: inc };
}

/** Beam footprint on the globe: 1 unit across, 1/sin(alt) along the Sun's azimuth (P.spreadFactor). */
export function footprint(o) {
  if (o.sunAlt <= 0) return { down: true };
  const spread = P.spreadFactor(o.sunAlt);
  let along = sub(o.sunDir, mul(o.zenith, dot(o.sunDir, o.zenith)));
  along = len(along) < 1e-6 ? o.meridian : unit(along);
  const across = unit(cross(o.zenith, along));
  const w = S.BEAM_W / 2;
  return { down: false, spread, across: w, along: w * Math.min(spread, 8), alongDir: along, acrossDir: across, capped: spread > 8 };
}

// ---------- shadow cones (Tesla overrides 1 and 2: true kilometer widths, only axial length squeezed) ----------
/** Solar eclipse cones from the Moon. Widths at the Moon and at Earth are true (km times KM); the umbra tip sits a true
 *  number of Earth radii from Earth's center; the cone line meets Earth's plane at the true offset from Earth's center. */
export function solarCones(snap, o) {
  const g = snap.ecl.g, so = snap.ecl.solar;
  const sunMoonKm = len(sub([g.sunPos.x, g.sunPos.y, g.sunPos.z], [g.moonPos.x, g.moonPos.y, g.moonPos.z]));
  const cone = P.shadowCone(g.sunRadius, g.moonRadius, sunMoonKm);
  const apexKm = g.moonRadius / cone.tanUmbra;
  const axis = o.lightDir;
  const moonRelKm = eclToScene(sub([g.moonPos.x, g.moonPos.y, g.moonPos.z], [g.earthPos.x, g.earthPos.y, g.earthPos.z]));
  const lateralKm = sub(moonRelKm, mul(axis, dot(moonRelKm, axis)));      // Moon's offset from the Earth-centered shadow line
  const hit = add(o.earth, mul(lateralKm, KM));                            // where the cone line crosses Earth's plane
  const L = len(sub(hit, o.moon)) || S.MOON_ORBIT;
  const dir = unit(sub(hit, o.moon));
  const rUE = so.umbraRadiusAtEarthKm, rPE = so.penumbraRadiusAtEarthKm;
  const tipFromEarthKm = apexKm - g.earthMoonDistance;                     // > 0 tip beyond Earth's center, < 0 short of it
  const tip = L + tipFromEarthKm * KM;
  return {
    origin: o.moon, dir, L, tip, tipFromEarthR: tipFromEarthKm / P.REAL.earthRadius,
    r0: S.MOON_R, umbraAtEarth: Math.abs(rUE) * KM, penumbraAtEarth: rPE * KM,
    umbraKm: 2 * Math.abs(rUE), penumbraKm: 2 * rPE, antumbra: rUE < 0, type: so.type,
    km: { moonRel: moonRelKm, tanU: cone.tanUmbra, tanP: cone.tanPenumbra, rMoon: g.moonRadius }
  };
}
/** Earth's shadow toward the Moon, same rule: widths true at Earth and at the Moon's distance, length squeezed. */
export function lunarCones(snap, o) {
  const g = snap.ecl.g, lu = snap.ecl.lunar;
  const cone = P.shadowCone(g.sunRadius, g.earthRadius, g.earthSunDistance);
  const axis = o.lightDir;
  const moonRelKm = eclToScene(sub([g.moonPos.x, g.moonPos.y, g.moonPos.z], [g.earthPos.x, g.earthPos.y, g.earthPos.z]));
  const lateralKm = sub(moonRelKm, mul(axis, dot(moonRelKm, axis)));
  const drawnRel = sub(o.moon, o.earth);
  const drawnLat = sub(drawnRel, mul(axis, dot(drawnRel, axis)));
  const target = add(sub(o.moon, mul(drawnLat, 1)), mul(lateralKm, KM));  // shadow line passes the drawn Moon at the true impact distance
  const L = len(sub(target, o.earth)) || S.MOON_ORBIT;
  return {
    origin: o.earth, dir: unit(sub(target, o.earth)), L, r0: S.EARTH_R,
    umbraAtMoon: lu.umbraRadiusAtMoonKm * KM, penumbraAtMoon: lu.penumbraRadiusAtMoonKm * KM, type: lu.type,
    km: { moonRel: moonRelKm, tanU: cone.tanUmbra, tanP: cone.tanPenumbra, rEarth: g.earthRadius, rMoon: g.moonRadius }
  };
}
/** Where the Moon's shadow axis meets the globe (scene point and outward normal), or null when it misses. */
export function shadowSpot(c, o) {
  const m = c.km.moonRel, a = o.lightDir, R = P.REAL.earthRadius;
  const b = dot(m, a), cc = dot(m, m) - R * R, disc = b * b - cc;
  if (disc < 0) return null;
  const s = -b - Math.sqrt(disc);
  if (s < 0) return null;
  const pKm = add(m, mul(a, s));
  const n = unit(pKm);
  return { point: add(o.earth, mul(n, S.EARTH_R)), normal: n };
}
/** Tesla override 4: the enlarged marker label. */
export function umbraLabel(c) {
  if (!c || c.type === "none" || c.type === "partial") return "";
  const km = Math.round(c.umbraKm);
  return c.antumbra
    ? `The umbra ends before Earth. The antumbra, where the ring eclipse is seen, is about ${km} km wide (drawn enlarged).`
    : `Umbra about ${km} km wide (drawn enlarged).`;
}
/** Tesla override 5 wording. */
export function tiltLabel(tilt) { return Math.abs(tilt - 23.4) < 0.05 ? "Axial tilt about 23.4 degrees" : `Axial tilt ${P.fmtNum(tilt, 1)} degrees`; }
export function moonTiltLabel(incl, ex) {
  const base = Math.abs(incl - 5.15) < 0.03 ? "Moon orbit tilt about 5.1 degrees" : `Moon orbit tilt ${P.fmtNum(incl, 2)} degrees`;
  return ex !== 1 ? base + `, drawn ${ex} times larger` : base;
}
export const POLE_LABEL = "The north celestial pole stands at an altitude equal to your latitude. Polaris is within about 1 degree of it today.";

// ---------- sky (observer view on the dome; alt and az come from the snapshot) ----------
/** Dome direction for altitude and azimuth (deg). North is -z (straight ahead), east is +x. */
export function skyDir(alt, az) { return [Math.cos(alt * D) * Math.sin(az * D), Math.sin(alt * D), -Math.cos(alt * D) * Math.cos(az * D)]; }
/** The Sun's day path, 96 samples over 24 h, from P.altAz (no new astronomy). */
export function sunPath(lat, dec, n = 96) {
  const out = [];
  for (let i = 0; i <= n; i++) { const h = 24 * i / n; const s = P.altAz(lat, dec, 15 * (h - 12)); out.push({ h, alt: s.alt, az: s.az }); }
  return out;
}
/** Precession dome: ecliptic direction (lon, lat) on a dome whose zenith is ecliptic north. */
export function eclipticDomeDir(lon, lat) { return eclToScene(sph(lon, lat)); }

// ---------- inverse maps for the grabs ----------
const wrap180 = (d) => { d = P.norm360(d); return d > 180 ? d - 360 : d; };
/** Time near nearT when Earth's heliocentric longitude equals lonDeg (Newton steps on P.sunAt, like nearestSyzygy). */
export function dateFromSunLon(lonDeg, nearT) {
  const target = P.norm360(lonDeg - 180);
  let t = nearT;
  for (let i = 0; i < 8; i++) { const d = wrap180(P.sunAt(t).lon - target); t -= d / 0.98565; if (Math.abs(d) < 1e-6) break; }
  return t;
}
/** Hand point (orrery local) to Earth heliocentric longitude. */
export function lonFromPoint(p) { return P.norm360(Math.atan2(sceneToEcl(p)[1], sceneToEcl(p)[0]) / D); }
/** E1: integer day from a hand longitude, with hard detents within 1.5 days of the four season chips and a wrap at the year end. */
export function dateFromHand(lonDeg, st) {
  let t = dateFromSunLon(lonDeg, st.date + st.hour / 24);
  let d = ((Math.round(t - st.hour / 24) % 365) + 365) % 365; // whole days; the hour is unchanged
  for (const s of SEASON_DAYS) { const dd = Math.abs(d - s); if (Math.min(dd, 365 - dd) <= 1.5) return { date: s, detent: true }; }
  return { date: d, detent: false };
}
/** M2: Moon at a target phase angle; time moves (P.nearestSyzygy solves any elongation), clamped to the year. */
export function timeFromMoonPhase(phaseDeg, st) {
  return P.clamp(P.nearestSyzygy(st.date + st.hour / 24, P.norm360(phaseDeg)), 0, 364.99);
}
/** Phase angle (Moon minus Sun longitude) of a hand point around Earth, both in orrery local scene coordinates. */
export function phaseFromPoint(p, earth, sunLon) {
  const v = sceneToEcl(sub(p, earth));
  return P.norm360(Math.atan2(v[1], v[0]) / D - sunLon);
}
/** T3: tilt from the hand's direction off Earth's center (angle from ecliptic north), step 0.1, detents at 0, 23.4, 90. */
export function tiltFromHand(v) {
  let t = P.clamp(angleDeg(v, UP), 0, 90);
  for (const d of TILT_DETENTS) if (Math.abs(t - d) <= 1.2) return { tilt: d, detent: true };
  return { tilt: Math.round(t * 10) / 10, detent: false };
}
/** H4: hour from a turn of the equator ring (deg about the axis, east positive), clamped like the slider. */
export function hourFromTurn(hour0, turnDeg) { return P.clamp(Math.round((hour0 + turnDeg / 15) * 4) / 4, 0, 23.75); }
/** Signed angle (deg) of v about axis n, measured from ref. */
export function angleAbout(v, n, ref) {
  const a = sub(v, mul(n, dot(v, n))), r = sub(ref, mul(n, dot(ref, n)));
  return Math.atan2(dot(cross(r, a), n), dot(r, a)) / D;
}
/** L5: latitude of a globe point (relative to Earth's center), step 1, clamped. */
export function latFromPoint(v, pole) { return P.clamp(Math.round(Math.asin(P.clamp(dot(unit(v), pole), -1, 1)) / D), -90, 90); }
