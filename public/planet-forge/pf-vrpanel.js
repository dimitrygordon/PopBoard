// Planet Forge VR console: a 1024 px canvas panel with five tabs that mirror the desktop page (Physics, Telemetry,
// Challenge, Style, Card). Layout and actions are pure (Node tests read them); paint() is the only part that draws.
// Every action goes through the same pf-model.js setters the desktop controls use (setPhys, setStyle, submitHand, ...),
// so the headset and the page share one state and one set of rules. Quest conventions (PopBoard): text 56 px or larger,
// hit targets 112 px or larger on the 1024 px canvas, repaint about 3 times a second.
import { CONST, EXPORT, RANGES, REFERENCE_WORLDS, ALTITUDE_PRESETS, CHALLENGE, CLASSES, SURFACE_STYLES, LOOK_LABELS, STAR_ORDER, STAR_CLASSES, ENV, ENV_TEXT, VALIDITY, FEEL } from "./pf-config.js?v=20261211c";
import { PALETTE } from "./pf-palette.js?v=20261211c";
import { derive, sciPretty, sciTag, trim, classLabel, substitutedEquation } from "./pf-physics.js?v=20261211c";
import { setPhys, setStyle, setStudent, effectiveStyle, toEarthM, toEarthR, fromEarthM, fromEarthR, lengthText, gHidden, submitHand, checkHand,
  targetResult, matchBlocks, resolveScene, scenePalette, worldCard, parseNumber, shrinkToBlackHole } from "./pf-model.js?v=20261211c";
import { environment, auOf, SURFACE_OF_LOOK } from "./pf-env.js?v=20261211c";

export const PANEL = {
  W: 1024, H: 1360,      // canvas px; the mesh is 0.56 x 0.74 m
  FONT: 56,              // smallest text on the panel
  BIG: 72,               // headline numbers
  HIT: 112,              // smallest button edge
  CH: 0.5,               // Inter advance, in em, for layout wrapping (paint() measures for real)
  REPAINT_MS: 333,       // about 3 repaints a second while nothing is pressed
  HEADER_Y: 0, TAB_Y: 120, BODY_Y: 248, PITCH: 132, ROWS: 7, INFO_Y: 1176, INSET: 6 /* buttons are drawn this much smaller than their hit area: air between them */
};
export const TABS = [
  { id: "physics", label: "PHYSICS", short: "PHYS" }, { id: "telemetry", label: "TELEMETRY", short: "DATA" }, { id: "challenge", label: "CHALLENGE", short: "TARGET" },
  { id: "style", label: "STYLE" }, { id: "card", label: "CARD" }
];
export const STYLE_PAGES = [{ id: "surface", label: "SURFACE" }, { id: "air", label: "AIR" }, { id: "star", label: "STAR" }, { id: "color", label: "COLOR" }];
export const NAME_CHIPS = ["NOVA PRIME", "KEPLER-X", "TERRA NOVA", "FORGE-1"];
const CONS_SHORT = { "no-star": "NO STAR OR BLACK HOLE", "denser-than-water": "DENSER THAN WATER", rocky: "MUST BE ROCKY", "altitude-earth": "EARTH, CHANGE ONLY h" };
const ATM_SHORT = { None: "NONE", Thin: "THIN", "Earth-like": "EARTH", Thick: "THICK" };
const RING_SHORT = { none: "NONE", faint: "FAINT", saturn: "SATURN", tilted: "TILTED" };
const C = { panel: "#131B26", hi: "#1C2736", hair: "#33465E", hair2: "#4A607A", text: "#F4EFE6", label: "#B9C4D4", gold: "#E6A82E", cyan: "#56B4E9", dim: "#6E7B8B", void: "#0B1018", pink: "#D55E00", ok: "#009E73" };

// ---------- scientific-notation keypad ----------
export const KEYPAD = [["7", "8", "9", "back"], ["4", "5", "6", "e"], ["1", "2", "3", "x10^"], ["sign", "0", ".", "clear"], ["cancel", "apply"]];
export const KEY_LABEL = { back: "\u232b", e: "e", "x10^": "\u00d710^", sign: "+/-", clear: "CLR", cancel: "CANCEL", apply: "APPLY" };
// One key press on the typed string. The result is read by parseNumber (pf-model.js), the same parser as the desktop boxes.
export function keypadPress(buf, key) {
  const s = String(buf || "");
  if (/^[0-9]$/.test(key)) return (s + key).slice(0, 24);
  if (key === "back") return s.endsWith("x10^") ? s.slice(0, -4) : s.slice(0, -1);
  if (key === "clear") return "";
  if (key === ".") { if (/e|x10\^/i.test(s)) return s; /* the exponent is a whole number */ const part = s.split(/e|x10\^/i).pop(); return part.includes(".") ? s : s + (part === "" || part === "-" ? "0." : "."); }
  if (key === "e" || key === "x10^") return /e|x10\^/i.test(s) || !/\d/.test(s) ? s : s + key;
  if (key === "sign") { // the exponent's sign once there is one, else the number's
    const m = /(e|x10\^)(-?)(\d*)$/i.exec(s);
    if (m) return s.slice(0, m.index) + m[1] + (m[2] ? "" : "-") + m[3];
    return s.startsWith("-") ? s.slice(1) : "-" + s;
  }
  return s;
}
export const prettyTyped = (s) => String(s || "").replace(/x10\^/g, " \u00d7 10^");

// The typed fields. unit and the starting text follow the unit system, like the desktop boxes.
export function fieldInfo(field, S) {
  const earth = S.units === "earth";
  switch (field) {
    case "M": return { label: "MASS", unit: earth ? "M_Earth" : "kg", init: earth ? trim(toEarthM(S.phys.M), 4) : sciTag(S.phys.M, 3) };
    case "R": return { label: "RADIUS", unit: earth ? "R_Earth" : "m", init: earth ? trim(toEarthR(S.phys.R), 4) : sciTag(S.phys.R, 3) };
    case "h": return { label: "ALTITUDE h", unit: "m", init: S.phys.h >= 1e5 ? sciTag(S.phys.h, 4) : String(trim(S.phys.h, 4)).replace(/,/g, "") };
    case "target": return { label: "TEACHER TARGET g", unit: "m/s^2", init: "" };
    case "hand": return { label: "MY HAND-CALCULATED g", unit: "m/s^2", init: S.hand ? String(S.hand.value) : "" };
  }
  return { label: field, unit: "", init: "" };
}
// What APPLY does with a typed value: the desktop box handlers (pf-ui.js commit()) with the same setters. null = refused.
export function commitField(S, field, text) {
  const v = parseNumber(text);
  if (!(v >= 0) || !isFinite(v)) return null;
  const earth = S.units === "earth";
  if (field === "M") return setPhys(S, { M: earth ? fromEarthM(v) : v });
  if (field === "R") return setPhys(S, { R: earth ? fromEarthR(v) : v });
  if (field === "h") return setPhys(S, { h: v }); // like the desktop h box: it does not switch altitude on
  if (field === "target") return v > 0 ? { ...S, challenge: { ...S.challenge, target: v, goals: null } } : null;
  if (field === "hand") return v > 0 ? submitHand(S, v) : null;
  return null;
}

// ---------- on-screen keyboard (names) ----------
export const KEYBOARD = ["ABCDEFGHI", "JKLMNOPQR", "STUVWXYZ-", "123456789"];
export function keyboardPress(buf, key, max) {
  if (key === "back") return buf.slice(0, -1);
  if (key === "space") return (buf + " ").slice(0, max);
  return (buf + key).slice(0, max);
}

// ---------- UI state (tab, sub view, pages); never part of the planet state ----------
// Preview and capture URLs say vrtab=data or vrtab=target; those are the names on the buttons, so they map to the real tabs.
export const TAB_ALIAS = { data: "telemetry", target: "challenge", targets: "challenge", phys: "physics" };
export function normTab(t) { const k = String(t || "").toLowerCase(), m = TAB_ALIAS[k] || k; return TABS.some((x) => x.id === m) ? m : "physics"; }
export function createUI(tab = "physics") {
  tab = normTab(tab);
  return { tab, sub: null, page: { worlds: 0, telemetry: 0, targets: 0 }, stylePage: "surface", colorTarget: "surface", kp: null, kb: null, msg: "", hover: null };
}

// ---------- helpers ----------
const ROW = (k) => PANEL.BODY_Y + k * PANEL.PITCH;
const H = PANEL.HIT;
const fmt = (x) => (x >= 1e4 || x < 0.01 ? sciPretty(x) : trim(x));
const kC = (T) => `${Math.round(T)} K (${Math.round(T - 273.15)} \u00b0C)`;
// Text width in canvas px. In a browser this is ctx.measureText with the panel's own font; Node (tests) can inject a measurer.
let measurer = null;
export function setMeasure(fn) { measurer = fn; }
export const fontOf = (px, w = px >= 64 ? 700 : 600) => w + ' ' + px + 'px "Inter", ui-monospace, monospace';
function measure(text, px) {
  if (!measurer && typeof document !== "undefined") {
    const g = document.createElement("canvas").getContext("2d");
    measurer = (t, p) => { g.font = fontOf(p); return g.measureText(t).width; };
  }
  return measurer ? measurer(text, px) : text.length * px * PANEL.CH;
}
// Wrap to w px by measuring. A newline forces a break, and "1.29 x 10^12" never splits (the number stays whole).
export function wrap(text, w, font = PANEL.FONT) {
  const out = [], room = w - 16;
  for (const para of String(text || "").split("\n")) {
    const words = para.replace(/(\d) ([x\u00d7X]) (10)/g, "$1\u0001$2\u0001$3").split(/[ \t]+/).filter(Boolean).map((t) => t.replace(/\u0001/g, " "));
    let line = "";
    for (const word of words) {
      const t = line ? line + " " + word : word;
      if (line && measure(t, font) > room) { out.push(line); line = word; } else line = t;
    }
    if (line) out.push(line);
  }
  return out;
}
// One line that fits w px: an ellipsis only when it truly overflows.
// Like fitLine, but keeps a closing bracket: "DESIGNER [ DIMITRY G… ]".
export function fitClosed(text, w, font = PANEL.FONT) {
  const t = String(text || "");
  if (measure(t, font) <= w - 16 || !/ \]$/.test(t)) return fitLine(t, w, font);
  let body = t.slice(0, -2);
  while (body.length > 1 && measure(body + "… ]", font) > w - 16) body = body.slice(0, -1);
  return body.replace(/\s+$/, "") + "… ]";
}
export function fitLine(text, w, font = PANEL.FONT) {
  let t = String(text || "");
  if (measure(t, font) <= w - 16) return t;
  while (t.length > 1 && measure(t + "\u2026", font) > w - 16) t = t.slice(0, -1);
  return t + "\u2026";
}
// The end of a long typed string (what the student is typing now, like the exponent), with an ellipsis in front.
export function fitTail(text, w, font = PANEL.FONT) {
  let t = String(text || "");
  if (measure(t, font) <= w - 16) return t;
  while (t.length > 1 && measure("\u2026" + t, font) > w - 16) t = t.slice(1);
  return "\u2026" + t;
}
const btn = (id, x, y, w, label, act, o = {}) => ({ kind: "btn", id, x, y, w, h: o.h || H, label, act, font: PANEL.FONT, ...o });
const txt = (id, x, y, w, lines, o = {}) => ({ kind: "text", id, x, y, w, h: o.h || H, lines: Array.isArray(lines) ? lines : [lines], font: o.font || PANEL.FONT, color: o.color || C.text, ...o });
// n equal buttons across [x0, x1]
function rowOf(items, y, x0, x1, defs, gap = 8) {
  const w = (x1 - x0 - gap * (defs.length - 1)) / defs.length;
  defs.forEach((d, i) => items.push(btn(d.id, Math.round(x0 + i * (w + gap)), y, Math.floor(w), d.label, d.act, d)));
}
const pageOf = (list, per, page) => { const pages = Math.max(1, Math.ceil(list.length / per)), p = Math.max(0, Math.min(pages - 1, page)); return { pages, p, items: list.slice(p * per, p * per + per) }; };
export const worldLabel = (w) => w.name.replace(/\s*\(.*\)$/, "").toUpperCase();

// Section 13 reasons for the style buttons (the same strings and rules as the desktop renderStyle()).
export function styleState(S) {
  const env = environment(S.phys, S.style), T = ENV_TEXT, s = S.style, nonplanet = env.kind === "NONPLANET";
  const surfWhy = (lk) => { const w = env.surfaces[lk].why; return w === "nonplanet" ? T.surface.nonplanet.replace("{label}", env.cls.label.toLowerCase()) : T.surface[w] || ""; };
  const atmWhy = () => (env.kind === "SOLID" ? T.atm.disabledTier : env.kind === "FLUFF" ? T.atm.fluff : nonplanet ? surfWhy("rocky") : T.atm.envelope);
  const ringWhy = () => (env.ringsWhy ? T.rings[env.ringsWhy] : "Only planets can wear rings.");
  const eff = effectiveStyle(s, env), pal = scenePalette(resolveScene(env.cls, eff), eff);
  return {
    env, nonplanet,
    looks: SURFACE_STYLES.map((lk) => ({ v: lk, ok: env.surfaces[lk].ok, why: env.surfaces[lk].ok ? "" : surfWhy(lk), on: lk === env.look })),
    tiers: ENV.tiers.map((t) => ({ v: t, ok: !!env.tiers[t], why: env.tiers[t] ? "" : atmWhy(), on: env.kind === "SOLID" && t === env.atm })),
    rings: ["none", "faint", "saturn", "tilted"].map((v) => ({ v, ok: v === "none" ? env.ringCtl || env.kind === "SOLID" || env.kind === "ENVELOPE" : env.ringCtl, why: ringWhy(), on: v === (env.ringCtl ? env.ringsDraw : "none") })),
    moonsOk: env.moonCtl, moonsWhy: env.moonsWhy ? T.moons[env.moonsWhy] : "", moonsOffWhy: env.moonsWhy ? T.moons[env.moonsWhy] : nonplanet ? surfWhy("rocky") : env.kind === "FLUFF" ? T.atm.fluff : env.kind === "ENVELOPE" ? T.atm.envelope : "Moons need a planet.", moons: env.moonCtl ? s.moons : 0,
    starOk: env.starCtl, starWhy: env.starCtl ? "" : T.nonplanetStar,
    lookLine: nonplanet ? surfWhy("rocky") : env.kind !== "SOLID" ? (env.kind === "FLUFF" ? "A loose cloud shows bands of dust, not a surface." : T.surface.envelope)
      : env.look !== s.look ? `Showing ${LOOK_LABELS[env.look]}. Your ${LOOK_LABELS[s.look]} pick comes back when this world allows it.` : "",
    atmLine: env.kind === "SOLID" ? (env.atm !== s.atm ? `Showing ${env.atm}. ${T.atm.disabledTier}` : "") : env.kind === "ENVELOPE" ? T.atm.envelope : env.kind === "FLUFF" ? T.atm.fluff : nonplanet ? surfWhy("rocky") : "",
    ringLine: env.ringsWhy && (env.ringsWhy !== "dusty" || s.rings !== "none") ? T.rings[env.ringsWhy] : "",
    autoHex: { surface: pal.ramp[2], glow: pal.glow, bands: pal.ramp[4] }
  };
}

// ---------- colors: hue and lightness steps (the native color picker cannot open in a headset) ----------
const toRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const toHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("").toUpperCase();
export function hueStep(hex, deg, dl = 0) {
  const [r, g, b] = toRgb(hex).map((v) => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) { s = d / (1 - Math.abs(2 * l - 1)); h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h *= 60; }
  const H2 = (((h + deg) % 360) + 360) % 360, L = Math.max(0.08, Math.min(0.92, l + dl)), S2 = Math.max(s, d ? s : 0);
  const c = (1 - Math.abs(2 * L - 1)) * S2, x = c * (1 - Math.abs(((H2 / 60) % 2) - 1)), m = L - c / 2;
  const [R, G, B] = H2 < 60 ? [c, x, 0] : H2 < 120 ? [x, c, 0] : H2 < 180 ? [0, c, x] : H2 < 240 ? [0, x, c] : H2 < 300 ? [x, 0, c] : [c, 0, x];
  return toHex([(R + m) * 255, (G + m) * 255, (B + m) * 255]);
}

// ---------- layout: what the panel shows for a state ----------
export function layout(S, ui) {
  const items = [];
  items.push({ kind: "handle", id: "handle", x: 0, y: 0, w: 700, h: H, label: "\u2261 PLANET FORGE VR \u2261", tip: "Point here and hold the trigger to move the panel." });
  items.push(btn("exit", 712, 0, 300, "EXIT VR", { t: "exit" }, { tone: "warn", tip: "Back to the page. Everything you built stays." }));
  rowOf(items, PANEL.TAB_Y, 8, 1016, TABS.map((t) => ({ id: "tab:" + t.id, label: t.label, short: t.short, act: { t: "tab", tab: t.id }, on: ui.tab === t.id, tabBtn: true })));
  if (ui.sub === "keypad") keypadView(items, S, ui);
  else if (ui.sub === "keyboard") keyboardView(items, S, ui);
  else if (ui.sub === "worlds") worldsView(items, S, ui);
  else if (ui.sub === "targets") targetsView(items, S, ui);
  else if (ui.sub === "constraints") constraintsView(items, S, ui);
  else if (ui.sub === "status") { items.push(txt("stAll", 16, ROW(0), 992, wrap(statusLine(S), 992), { h: 6 * PANEL.PITCH, lineH: 74, color: C.label }), btn("stBack", 16, ROW(6), 992, "BACK", { t: "back" })); }
  else ({ physics: physicsView, telemetry: telemetryView, challenge: challengeView, style: styleView, card: cardView })[normTab(ui.tab)](items, S, ui);
  const hov = ui.hover && items.find((i) => i.id === ui.hover);
  const info = hov && hov.disabled && hov.why ? hov.why : hov && hov.tip ? hov.tip : ui.msg || defaultInfo(S, ui);
  items.push(txt("info", 16, PANEL.INFO_Y, 992, infoLines(info), { h: 180, color: hov && hov.disabled ? C.gold : C.label, info: true, lineH: 58, colors: !hov && !ui.msg && info === defaultInfo(S, ui) ? [C.gold, C.text, C.cyan] : undefined }));
  return items;
}
function infoLines(info) { const l = wrap(info, 992); return l.length > 3 ? [...l.slice(0, 2), fitLine(l[2] + " \u2026", 992)] : l; }
function defaultInfo(S, ui) {
  const d = derive(S.phys);
  if (ui.tab === "challenge" && S.mode === "target") return statusLine(S);
  const env = environment(S.phys, S.style, d.cls);
  const clsName = (d.cls && d.cls.label ? d.cls.label : classLabel(d.cls)).toUpperCase();
  const nameTag = String((S.style && S.style.name) || "NOVA PRIME").toUpperCase();
  const gLine = gHidden(S) ? "g hidden until you check." : d.g == null ? "No surface g." : `g = ${sciPretty(d.g)} m/s\u00b2`;
  return `CLASS [ ${clsName} ]\n${gLine}\n[ ${nameTag} ]  [ ${Math.round(env.temp)} K ]`;
}

function physicsView(items, S) {
  const earth = S.units === "earth", p = S.phys;
  const hi = (k) => p[k] >= RANGES[k].max, lo = (k) => p[k] <= RANGES[k].min; // the steps clamp at the slider ends, so say so
  const step = (k, y) => [
    btn(k + ":-10", 388, y, 112, "\u00f710", { t: "step", k, d: -10 }, { disabled: lo(k), why: "At the minimum.", tip: "Divide by 10." }), btn(k + ":-1", 508, y, 112, "\u2212", { t: "step", k, d: -1 }, { disabled: lo(k), why: "At the minimum.", tip: "A small step down." }),
    btn(k + ":+1", 628, y, 112, "+", { t: "step", k, d: 1 }, { disabled: hi(k), why: "At the maximum.", tip: "A small step up." }), btn(k + ":+10", 748, y, 112, "\u00d710", { t: "step", k, d: 10 }, { disabled: hi(k), why: "At the maximum.", tip: "Multiply by 10." }),
    btn(k + ":keys", 868, y, 140, "KEYS", { t: "keypad", field: k }, { tip: "Type it in scientific notation, like 5.97e24." })];
  items.push(txt("mVal", 16, ROW(0), 368, ["M " + (earth ? trim(toEarthM(p.M), 4) + " M_E" : sciTag(p.M) + " kg")]), ...step("M", ROW(0)));
  items.push(txt("rVal", 16, ROW(1), 368, ["R " + (earth ? trim(toEarthR(p.R), 4) + " R_E" : sciTag(p.R) + " m")]), ...step("R", ROW(1)));
  items.push(btn("altOn", 16, ROW(2), 240, p.altitudeOn ? "h ON" : "h OFF", { t: "altOn" }, { on: p.altitudeOn, tip: "Altitude: g at r = R + h." }));
  items.push(txt("hVal", 268, ROW(2), 352, [p.altitudeOn ? "h " + lengthText(p.h) : "SURFACE"]));
  items.push(btn("h:-1", 628, ROW(2), 112, "\u2212", { t: "step", k: "h", d: -1 }, { disabled: !p.altitudeOn, why: "Turn altitude h on first." }),
    btn("h:+1", 748, ROW(2), 112, "+", { t: "step", k: "h", d: 1 }, { disabled: !p.altitudeOn, why: "Turn altitude h on first." }),
    btn("h:keys", 868, ROW(2), 140, "KEYS", { t: "keypad", field: "h" }, { tip: "Type h in meters." }));
  rowOf(items, ROW(3), 16, 1008, ALTITUDE_PRESETS.map((a) => ({ id: "preset:" + a.id, label: a.label.toUpperCase(), short: a.id.toUpperCase(), act: { t: "preset", h: a.h }, on: p.altitudeOn && p.h === a.h, tip: `${a.label}: h = ${lengthText(a.h)}` })));
  rowOf(items, ROW(4), 16, 520, [{ id: "units:earth", label: "EARTH", act: { t: "units", u: "earth" }, on: earth, tip: "Earth units: M_Earth and R_Earth." }, { id: "units:si", label: "SI", act: { t: "units", u: "si" }, on: !earth, tip: "SI units: kg and m." }]);
  items.push(btn("shrink", 528, ROW(4), 480, "MAKE BLACK HOLE", { t: "shrink" }, { tip: "Keep the mass, squeeze R just inside the Schwarzschild radius." }));
  items.push(btn("worlds", 16, ROW(5), 992, "LOAD A REAL WORLD \u25b8", { t: "sub", sub: "worlds" }, { tip: "Compare with the 14 reference worlds." }));
  const d = derive(p);
  if (p.altitudeOn) items.push(txt("cls", 16, ROW(6), 992, ["r = R + h = " + sciPretty(d.r) + " m"], { color: C.gold }));
}
function worldsView(items, S, ui) {
  const pg = pageOf(REFERENCE_WORLDS, 6, ui.page.worlds);
  items.push(txt("wTitle", 16, ROW(0), 992, [`LOAD A REAL WORLD  ${pg.p + 1}/${pg.pages}`], { color: C.label }));
  pg.items.forEach((w, i) => items.push(btn("world:" + w.id, i % 2 ? 520 : 16, ROW(1 + (i >> 1)), 488, worldLabel(w), { t: "world", id: w.id }, { tip: w.name })));
  rowOf(items, ROW(4), 16, 1008, [{ id: "wPrev", label: "\u25c4 PREV", act: { t: "page", key: "worlds", d: -1 }, disabled: pg.p === 0, why: "First page." },
    { id: "wBack", label: "BACK", act: { t: "back" } }, { id: "wNext", label: "NEXT \u25ba", act: { t: "page", key: "worlds", d: 1 }, disabled: pg.p >= pg.pages - 1, why: "Last page." }]);
}
// DATA tab: three short pages of big, scannable numbers. Each entry is [text, color, font px].
const takeaway = (d, hidden) => (hidden ? "Check your math to see g." : d.g == null ? "No surface to stand on." : d.gx < 0.3 ? "Light pull: you would bounce." : d.gx < 0.9 ? "Weaker pull than Earth." : d.gx < 1.15 ? "About an Earth-like pull." : d.gx < 3 ? "Heavier pull than Earth." : "A crushing pull.");
export function telemetryPages(S) {
  const d = derive(S.phys), hidden = gHidden(S), env = environment(S.phys, S.style, d.cls), G = C.gold, L = C.label, B = PANEL.BIG;
  const hero = [[hidden ? "g = ?" : d.g == null ? "g: no surface" : `g = ${sciPretty(d.g)} m/s\u00b2`, G, B]];
  if (!hidden && d.g != null) hero.push([`${fmt(d.gx)} \u00d7 Earth`, C.text, PANEL.FONT], [`Density ${sciPretty(d.rho)} g/cm\u00b3`, C.text, PANEL.FONT], [`Jump ${d.jump >= 1000 ? lengthText(d.jump) : fmt(d.jump) + " m"}  Drop ${fmt(d.drop)} s`, C.text, PANEL.FONT]);
  else hero.push([`Density ${sciPretty(d.rho)} g/cm\u00b3`, C.text, PANEL.FONT]);
  hero.push([takeaway(d, hidden), L, PANEL.FONT]);
  const where = [[`CLASS [ ${classLabel(d.cls).toUpperCase()} ]`, G, PANEL.FONT]];
  if (env.kind === "NONPLANET") where.push(["No temperature or host star:", L, PANEL.FONT], ["this is not a planet.", L, PANEL.FONT]);
  else {
    where.push([`${env.kind === "SOLID" ? "T_surf" : "T_eq"} ${Math.round(env.temp)} K (${Math.round(env.temp - 273.15)} \u00b0C)`, G, B]);
    where.push([`${env.vibe}`, C.text, PANEL.FONT], [`Star ${ENV.stars[env.star].rep} at ${trim(env.dAU, 3)} AU`, L, PANEL.FONT]);
    where.push([env.kind === "SOLID" ? `Air: ${env.atm}, ${env.retention.toLowerCase()}` : "Air: " + (env.kind === "ENVELOPE" ? "thick envelope" : "loose cloud"), env.kind === "SOLID" && env.retention !== "Retained" ? G : L, PANEL.FONT]);
    if (env.locked && env.kind !== "FLUFF") where.push([ENV_TEXT.lockLabel, G, PANEL.FONT]);
  }
  const math = [[`r_s = ${sciPretty(d.rs)} m`, L, PANEL.FONT]];
  const eq = d.g == null ? "Inside the horizon: no surface g." : substitutedEquation(S.phys, hidden ? null : d.g).replace(/\^2/g, "\u00b2");
  wrap(eq, 992).forEach((l) => math.push([l, C.text, PANEL.FONT]));
  return [hero, where, math];
}
export const telemetryLines = (S) => telemetryPages(S).flat().map(([t, c]) => [t, c]);
function telemetryView(items, S, ui) {
  const pages = telemetryPages(S), pg = pageOf(pages, 1, ui.page.telemetry), lines = pg.items[0];
  items.push(txt("tel", 24, ROW(0) + 8, 976, lines.map((l) => l[0]), { h: 6 * PANEL.PITCH - 24, colors: lines.map((l) => l[1]), fonts: lines.map((l) => l[2]), lineH: 104 }));
  rowOf(items, ROW(6), 16, 1008, [{ id: "tPrev", label: "\u25c4", act: { t: "page", key: "telemetry", d: -1 }, disabled: pg.p === 0, why: "First page." },
    { id: "tPage", label: `${pg.p + 1}/${pg.pages}`, act: { t: "page", key: "telemetry", d: pg.p >= pg.pages - 1 ? -pg.p : 1 } },
    { id: "tNext", label: "\u25ba", act: { t: "page", key: "telemetry", d: 1 }, disabled: pg.p >= pg.pages - 1, why: "Last page." }]);
}
const FAIL_SHORT = {
  "It turned into a star or stellar remnant.": "turned into a star or remnant", "It is not denser than water.": "not denser than water", "It is not a rocky world.": "not a rocky world",
  "Keep Earth's M and R and change only h.": "keep Earth's M and R, change only h", "Use a mass and radius that are not Earth's.": "use M and R that are not Earth's",
  "There is no surface g inside the event horizon.": "no surface g inside the event horizon"
};
export function statusLine(S) {
  const ch = S.challenge, tr = targetResult(S);
  if (gHidden(S)) return "Check your hand calculation to unlock the match meter.";
  if (tr.hit) return "TARGET HIT";
  const parts = [];
  if (tr.kind === "g" && !tr.gOk && tr.off != null) parts.push(`g is ${trim(Math.abs(tr.off) * 100, 3)}% ${tr.off > 0 ? "above" : "below"} the target (need within ${trim(ch.band * 100)}%).`);
  if (tr.kind === "class" && !tr.gOk) parts.push(`Made ${tr.reached.length} of ${ch.goals.length}. Next: ${CLASSES.find((k) => k.id === ch.goals.find((g) => !tr.reached.includes(g))).label.toLowerCase()}.`);
  if (tr.fails.length) parts.push("Rules broken: " + tr.fails.map((f) => FAIL_SHORT[f] || f.replace(/\.$/, "")).join("; ") + ".");
  return parts.join(" ");
}
export function meterLit(S) {
  const ch = S.challenge, tr = targetResult(S), d = derive(S.phys);
  if (gHidden(S)) return 0;
  return tr.kind === "class" ? Math.round((12 * tr.reached.length) / ch.goals.length) : d.g == null ? 0 : matchBlocks(d.g, ch.target, 12);
}
function challengeView(items, S, ui) {
  const ch = S.challenge, target = S.mode === "target";
  rowOf(items, ROW(0), 16, 1008, [{ id: "mode:free", label: "FREE BUILD", act: { t: "mode", m: "free" }, on: !target }, { id: "mode:target", label: "TARGET", act: { t: "mode", m: "target" }, on: target, tip: "Target Challenge: hit a target g." }]);
  if (!target) { items.push(txt("freeNote", 16, ROW(1), 992, wrap("Pick TARGET to choose a target g, calculate g = GM/r\u00b2 by hand, then check it here.", 992), { h: 3 * PANEL.PITCH, color: C.label })); return; }
  if (ch.goals) {
    const tr = targetResult(S);
    items.push(txt("goals", 16, ROW(1), 992, ch.goals.map((g) => `[${tr.reached.includes(g) ? "X" : " "}] ${CLASSES.find((k) => k.id === g).label.toUpperCase()}`), { h: 3 * PANEL.PITCH, color: C.gold }));
    items.push({ kind: "meter", id: "meter", x: 16, y: ROW(4), w: 992, h: H, n: 12, lit: meterLit(S) });
    const sl = wrap(statusLine(S), 992), more = sl.length > 4;
    items.push(txt("status", 16, ROW(5), 992, sl.slice(0, more ? 3 : 4).concat(more ? ["\u2026"] : []), { h: 2 * PANEL.PITCH, lineH: 58, color: C.label }));
    if (more) items.push(btn("statusAll", 16, ROW(6), 992, "SEE ALL \u25b8", { t: "sub", sub: "status" }, { tip: "Everything that is still off." }));
    return;
  }
  const t = CHALLENGE.targets.find((x) => x.g === ch.target);
  items.push(txt("target", 16, ROW(1), 620, [`TARGET g = ${trim(ch.target, 4)} m/s\u00b2`], { color: C.gold }));
  items.push(btn("targets", 648, ROW(1), 360, "CHANGE \u25b8", { t: "sub", sub: "targets" }, { tip: t && t.note ? t.note : "Pick a target g or type a teacher value." }));
  items.push(btn("check", 16, ROW(2), 992, `CHECK MY HAND CALC: ${ch.check ? "ON" : "OFF"}`, { t: "check" }, { on: ch.check, tip: "When on, the simulator g stays hidden until you check yours." }));
  if (ch.check) {
    items.push(txt("handVal", 16, ROW(3), 620, [S.hand ? "MY g = " + sciPretty(S.hand.value) : "MY g = ?"]));
    items.push(btn("hand", 648, ROW(3), 360, "ENTER MY g", { t: "keypad", field: "hand" }, { tone: "primary", tip: "Type your hand-calculated g and press APPLY to check it." }));
    const lines = [];
    if (S.hand) {
      const r = checkHand(S.phys, S.hand.value);
      if (r.sim == null) lines.push(...wrap("CHECK THIS: " + r.hint, 992));
      else { lines.push(`SIM ${sciPretty(r.sim)}  DIFF ${r.pct >= 0 ? "+" : ""}${trim(r.pct, 3)}%`); lines.push(...wrap(r.ok ? "MATCH: your hand calculation agrees with the simulator." : "CHECK THIS: " + r.hint, 992)); }
    } else lines.push(...wrap("Type your hand-calculated g, then APPLY. Changing M, R or h clears it.", 992));
    items.push(txt("handRes", 16, ROW(4), 992, lines.slice(0, 4), { h: 2 * PANEL.PITCH, color: S.hand && checkHand(S.phys, S.hand.value).ok ? C.ok : C.label, lineH: 58 })); // 4 lines: the hint ends with G = 6.67 x 10^-11
  } else items.push(txt("noCheck", 16, ROW(3), 992, wrap("The simulator g shows right away while the check is off.", 992), { h: 2 * PANEL.PITCH, color: C.label }));
  const all = wrap(statusLine(S), 992), overflow = all.length > 3; // the info bar shows 3 lines; SEE ALL shows the rest
  items.push({ kind: "meter", id: "meter", x: 16, y: ROW(6), w: overflow ? 330 : 540, h: H, n: 12, lit: meterLit(S) });
  if (overflow) items.push(btn("statusAll", 354, ROW(6), 170, "ALL \u25b8", { t: "sub", sub: "status" }, { tip: "Everything that is still off." }));
  items.push(btn("constraints", overflow ? 532 : 568, ROW(6), overflow ? 476 : 440, `RULES (${ch.constraints.length}) \u25b8`, { t: "sub", sub: "constraints" }, { tip: "Constraints the build must keep." }));
}
function targetsView(items, S, ui) {
  const opts = [...CHALLENGE.targets.map((t) => ({ id: "tg:" + t.id, label: t.label.replace(/\^2/g, "\u00b2").replace("(not Earth's M and R)", "NOT EARTH").toUpperCase(), act: { t: "target", g: t.g }, on: S.challenge.target === t.g && !S.challenge.goals, tip: t.note || t.label })),
    { id: "tg:custom", label: "TEACHER VALUE (KEYS)", act: { t: "keypad", field: "target" }, on: !CHALLENGE.targets.some((t) => t.g === S.challenge.target), tip: "Type the target your teacher gives you." }];
  const pg = pageOf(opts, 4, ui.page.targets);
  items.push(txt("tgTitle", 16, ROW(0), 992, [`TARGET g  ${pg.p + 1}/${pg.pages}`], { color: C.label }));
  pg.items.forEach((o, i) => items.push(btn(o.id, 16, ROW(1 + i), 992, o.label, o.act, o)));
  rowOf(items, ROW(5), 16, 1008, [{ id: "tgPrev", label: "\u25c4", act: { t: "page", key: "targets", d: -1 }, disabled: pg.p === 0, why: "First page." }, { id: "tgBack", label: "BACK", act: { t: "back" } },
    { id: "tgNext", label: "\u25ba", act: { t: "page", key: "targets", d: 1 }, disabled: pg.p >= pg.pages - 1, why: "Last page." }]);
}
function constraintsView(items, S) {
  items.push(txt("cTitle", 16, ROW(0), 992, ["RULES FOR THIS BUILD"], { color: C.label }));
  CHALLENGE.constraints.forEach((k, i) => items.push(btn("cons:" + k.id, 16, ROW(1 + i), 992, (S.challenge.constraints.includes(k.id) ? "[X] " : "[ ] ") + CONS_SHORT[k.id], { t: "cons", id: k.id }, { on: S.challenge.constraints.includes(k.id), tip: k.label })));
  items.push(btn("cBack", 16, ROW(5), 992, "BACK", { t: "back" }));
}
function styleView(items, S, ui) {
  const st = styleState(S), s = S.style;
  rowOf(items, ROW(0), 16, 1008, STYLE_PAGES.map((p) => ({ id: "sp:" + p.id, label: p.label, act: { t: "stylePage", p: p.id }, on: ui.stylePage === p.id })));
  const why = (id, text, row, n = 2) => { if (text) items.push(txt(id, 16, ROW(row), 992, wrap(text, 992).slice(0, n * 2 - 1), { h: n * PANEL.PITCH - 8, color: C.gold, lineH: 64 })); };
  if (ui.stylePage === "surface") {
    items.push(txt("lookL", 16, ROW(1), 992, [st.nonplanet ? "SURFACE: STEPS ASIDE" : "SURFACE: " + (LOOK_LABELS[st.env.look] || "").toUpperCase()], { color: C.label }));
    st.looks.forEach((o, i) => items.push(btn("look:" + o.v, 16 + (i % 3) * 336, ROW(2 + Math.floor(i / 3)), 320, LOOK_LABELS[o.v].toUpperCase(), { t: "look", v: o.v }, { on: o.on, disabled: !o.ok, why: o.why })));
    why("lookWhy", st.lookLine, 4, 3);
  } else if (ui.stylePage === "air") {
    items.push(txt("atmL", 16, ROW(1), 184, ["AIR"], { color: C.label }));
    st.tiers.forEach((o, i) => items.push(btn("atm:" + o.v, 208 + i * 202, ROW(1), 194, ATM_SHORT[o.v], { t: "atm", v: o.v }, { on: o.on, disabled: !o.ok, why: o.why, tip: o.v })));
    items.push(txt("ringL", 16, ROW(2), 184, ["RINGS"], { color: C.label }));
    st.rings.forEach((o, i) => items.push(btn("ring:" + o.v, 208 + i * 202, ROW(2), 194, RING_SHORT[o.v], { t: "ring", v: o.v }, { on: o.on, disabled: !o.ok, why: o.why })));
    items.push(txt("moonL", 16, ROW(3), 600, ["MOONS " + st.moons], { color: st.moonsOk ? C.text : C.dim }));
    items.push(btn("moons:-1", 648, ROW(3), 172, "\u2212", { t: "moons", d: -1 }, { disabled: !st.moonsOk || st.moons <= 0, why: !st.moonsOk ? st.moonsOffWhy : "No moons left to remove." }),
      btn("moons:+1", 836, ROW(3), 172, "+", { t: "moons", d: 1 }, { disabled: !st.moonsOk || st.moons >= RANGES.moonsMax, why: !st.moonsOk ? st.moonsOffWhy : "Five moons is the most." }));
    why("airWhy", [...new Set([st.atmLine, st.ringLine, st.moonsOk ? "" : st.moonsOffWhy].filter(Boolean))].join(" "), 4, 3);
  } else if (ui.stylePage === "star") {
    items.push(txt("starL", 16, ROW(1), 992, [`HOST STAR ${s.star} // ${ENV.stars[s.star].rep}`], { color: C.label }));
    STAR_ORDER.forEach((k, i) => items.push(btn("star:" + k, 16 + i * 142, ROW(2), 134, k, { t: "star", v: k }, { on: s.star === k, disabled: !st.starOk, why: st.starWhy, tip: STAR_CLASSES[k].label, swatch: STAR_CLASSES[k].tint })));
    const au = auOf(s.distance), env = st.env;
    items.push(txt("distL", 16, ROW(3), 992, [`DISTANCE ${au >= 10 ? trim(au, 3) : trim(au, 2)} AU${env.vibe ? " // " + env.vibe.toUpperCase() : ""}`], { color: st.starOk ? C.text : C.dim }));
    rowOf(items, ROW(4), 16, 1008, [[-20, "\u25c4\u25c4"], [-2, "\u25c4"], [2, "\u25ba"], [20, "\u25ba\u25ba"]].map(([d, l]) => ({ id: "dist:" + d, label: l, act: { t: "dist", d }, disabled: !st.starOk, why: st.starWhy, tip: d < 0 ? "Closer to the star." : "Farther from the star." })));
    why("starWhy", st.starWhy || (env.temp != null ? `${env.kind === "SOLID" ? "T_surf" : "T_eq"} = ${kC(env.temp)}` : ""), 5, 2);
  } else {
    const k = ui.colorTarget, cur = s[k];
    rowOf(items, ROW(1), 16, 1008, ["surface", "glow", "bands"].map((t) => ({ id: "ct:" + t, label: t.toUpperCase(), act: { t: "colorTarget", k: t }, on: k === t })));
    const presets = Object.entries(PALETTE.student_presets);
    items.push(btn("color:auto", 16, ROW(2), 192, "AUTO", { t: "color", c: "auto" }, { on: cur === "auto", tip: "Match the look (Leo's palette)." }));
    presets.forEach(([name, ramp], i) => { const x = i < 4 ? 216 + i * 198 : 16 + (i - 4) * 198, y = ROW(i < 4 ? 2 : 3); items.push(btn("color:" + name, x, y, 190, "", { t: "color", c: ramp[2] }, { swatch: ramp[2], on: String(cur).toUpperCase() === ramp[2].toUpperCase(), tip: name.replace(/_/g, " ").toUpperCase() })); });
    const shown = cur === "auto" ? st.autoHex[k] : cur;
    items.push({ kind: "swatch", id: "curColor", x: 808, y: ROW(3), w: 200, h: H, color: shown });
    rowOf(items, ROW(4), 16, 1008, [{ id: "hue:-", label: "HUE \u2212", act: { t: "hue", d: -30 } }, { id: "hue:+", label: "HUE +", act: { t: "hue", d: 30 } }, { id: "lit:-", label: "DARK", act: { t: "light", d: -0.08 } }, { id: "lit:+", label: "LIGHT", act: { t: "light", d: 0.08 } }]
      .map((o) => ({ ...o, tip: "Step the " + k + " color. Styling never changes the physics." })));
    items.push(txt("colorL", 16, ROW(5), 992, [`${k.toUpperCase()}: ${cur === "auto" ? "AUTO " : ""}${String(shown).toUpperCase()}`], { color: C.label }));
  }
}
function cardView(items, S) {
  const card = worldCard(S), d = card.d;
  items.push(txt("cardName", 16, ROW(0), 992, [`${(S.style.name || "UNNAMED WORLD").toUpperCase()}  [ ${card.stamp} ]`], { color: C.gold }));
  NAME_CHIPS.forEach((n, i) => items.push(btn("chip:" + i, i % 2 ? 520 : 16, ROW(1 + (i >> 1)), 488, n, { t: "name", v: n }, { on: (S.style.name || "").toUpperCase() === n, tip: "Name your world " + n + "." })));
  items.push(btn("kb:name", 16, ROW(3), 992, "TYPE A NAME (KEYBOARD)", { t: "keyboard", field: "name" }));
  items.push(txt("designer", 16, ROW(4), 620, [fitClosed("DESIGNER [ " + ((S.student || "").trim().toUpperCase() || "YOUR NAME") + " ]", 620)]));
  items.push(btn("kb:student", 648, ROW(4), 360, "TYPE NAME", { t: "keyboard", field: "student" }, { tip: "Your own name for the World Card." }));
  items.push(txt("cardSum", 16, ROW(5), 992, wrap((card.hidden ? "g hidden until checked" : d.g == null ? "no surface g" : "g " + sciPretty(d.g) + " m/s\u00b2") + "\n" + classLabel(d.cls).toUpperCase(), 992).slice(0, 2), { color: C.label, lineH: 56 }));
  items.push(btn("export", 16, ROW(6), 992, "EXIT VR TO EXPORT", { t: "export" }, { tone: "primary", tip: "Back on the page: EXPORT JPG or COPY AS TEXT. Your world comes with you." }));
}
function keypadView(items, S, ui) {
  const kp = ui.kp, info = fieldInfo(kp.field, S);
  items.push(txt("kpDisp", 16, ROW(0), 992, [fitTail(`${info.label}: ${prettyTyped(kp.buf)}_`, 992)], { color: C.gold, display: true }));
  KEYPAD.forEach((row, r) => {
    const w = row.length === 4 ? 244 : 496;
    row.forEach((k, i) => items.push(btn("kp:" + k, 16 + i * (w + 8), ROW(1 + r), w, KEY_LABEL[k] || k, { t: "key", key: k }, { tone: k === "apply" ? "primary" : undefined, tip: k === "x10^" ? "Times ten to the power: 5.97 \u00d7 10^24." : k === "e" ? "e means \u00d7 10^: 5.97e24." : undefined })));
  });
  const v = parseNumber(kp.buf);
  items.push(txt("kpUnit", 16, ROW(6), 992, [kp.buf && isFinite(v) ? `= ${sciPretty(v)} ${info.unit}` : "UNIT: " + info.unit], { color: C.label }));
}
function keyboardView(items, S, ui) {
  const kb = ui.kb;
  items.push(txt("kbDisp", 16, ROW(0), 992, [fitTail(`${kb.field === "name" ? "NAME" : "DESIGNER"}: ${kb.buf}_`, 992)], { color: C.gold, display: true }));
  KEYBOARD.forEach((row, r) => [...row].forEach((k, i) => { const ch = /[A-Z]/.test(k) && !kb.caps ? k.toLowerCase() : k; items.push(btn("kb:" + k, 8 + i * 113, ROW(1 + r), 112, ch, { t: "kbkey", key: ch })); }));
  items.push(btn("kb:shift", 8, ROW(6), 992, kb.caps ? "CAPITALS ON  (TAP FOR lowercase)" : "lowercase ON  (TAP FOR CAPITALS)", { t: "kbkey", key: "shift" }, { on: kb.caps, tip: "Names keep the letters exactly as you type them." }));
  [["0", 1], ["space", 2], ["back", 2], ["cancel", 2], ["done", 2]].reduce((x, [k, n]) => { items.push(btn("kb:" + k, 8 + x * 113, ROW(5), n * 113 - 1, { space: "SPACE", back: "\u232b", cancel: "CANCEL", done: "DONE" }[k] || k, { t: "kbkey", key: k }, { tone: k === "done" ? "primary" : undefined })); return x + n; }, 0);
}

// ---------- actions ----------
// Returns { S: the next planet state (or the same object when nothing changed), ui, exit: "vr" | "export" | undefined }.
export function act(S, ui0, item) {
  const ui = { ...ui0, page: { ...ui0.page }, msg: "" };
  if (!item || item.kind === "text" || item.kind === "meter" || item.kind === "swatch") return { S, ui };
  if (item.disabled) return { S, ui: { ...ui, msg: item.why || "" } };
  const a = item.act || {}, p = S.phys;
  const mul = (v, d, lo, hi) => Math.min(hi, Math.max(lo, v * 10 ** (d === 10 ? 1 : d === -10 ? -1 : d * 0.1)));
  switch (a.t) {
    case "exit": return { S, ui, exit: "vr" };
    case "export": return { S, ui, exit: "export" };
    case "tab": return { S, ui: { ...ui, tab: a.tab, sub: null, kp: null, kb: null } };
    case "sub": return { S, ui: { ...ui, sub: a.sub } };
    case "back": return { S, ui: { ...ui, sub: null } };
    case "page": ui.page[a.key] = Math.max(0, (ui.page[a.key] || 0) + a.d); return { S, ui };
    case "step":
      if (a.k === "M") return { S: setPhys(S, { M: mul(p.M, a.d, RANGES.M.min, RANGES.M.max) }), ui };
      if (a.k === "R") return { S: setPhys(S, { R: mul(p.R, a.d, RANGES.R.min, RANGES.R.max) }), ui };
      return { S: setPhys(S, { h: p.h > 0 ? mul(p.h, a.d, RANGES.h.min, RANGES.h.max) : a.d > 0 ? 1000 : 0 }), ui };
    case "keypad": { const info = fieldInfo(a.field, S); return { S, ui: { ...ui, sub: "keypad", kp: { field: a.field, buf: info.init, back: ui.sub } } }; }
    case "key": {
      const kp = ui.kp;
      if (a.key === "cancel") return { S, ui: { ...ui, sub: kp.back || null, kp: null } };
      if (a.key === "apply") {
        const typed = parseNumber(kp.buf);
        if (typed < 0 || ((kp.field === "target" || kp.field === "hand") && typed === 0)) return { S, ui: { ...ui, msg: "Must be positive. Type a number above zero." } };
        const next = commitField(S, kp.field, kp.buf);
        if (!next) return { S, ui: { ...ui, msg: "Cannot read that number. Try 5.97e24 or 5.97 \u00d7 10^24." } };
        return { S: next, ui: { ...ui, sub: kp.field === "target" ? null : kp.back || null, kp: null, tab: kp.field === "target" || kp.field === "hand" ? "challenge" : ui.tab, msg: kp.field === "hand" ? "Checked. See your result." : kp.field === "h" && !next.phys.altitudeOn ? "Applied. Altitude is off: tap h OFF to use it." : "Applied." } };
      }
      return { S, ui: { ...ui, kp: { ...kp, buf: keypadPress(kp.buf, a.key) } } };
    }
    case "keyboard": return { S, ui: { ...ui, sub: "keyboard", kb: { field: a.field, buf: a.field === "name" ? S.style.name || "" : S.student || "", caps: true } } };
    case "kbkey": {
      const kb = ui.kb, max = kb.field === "name" ? RANGES.nameMax : EXPORT.studentMax;
      if (a.key === "cancel") return { S, ui: { ...ui, sub: null, kb: null } };
      if (a.key === "done") return { S: kb.field === "name" ? setStyle(S, { name: kb.buf.trim() }) : setStudent(S, kb.buf), ui: { ...ui, sub: null, kb: null, msg: "Saved on the World Card." } };
      if (a.key === "shift") return { S, ui: { ...ui, kb: { ...kb, caps: !kb.caps } } };
      return { S, ui: { ...ui, kb: { ...kb, buf: keyboardPress(kb.buf, a.key, max) } } };
    }
    case "altOn": return { S: setPhys(S, { altitudeOn: !p.altitudeOn }), ui };
    case "preset": return { S: setPhys(S, { h: a.h, altitudeOn: true }), ui };
    case "units": return { S: { ...S, units: a.u }, ui };
    case "shrink": return { S: shrinkToBlackHole(S), ui };
    case "world": { const w = REFERENCE_WORLDS.find((x) => x.id === a.id); return { S: w ? setPhys(S, { M: w.M, R: w.R }) : S, ui: { ...ui, sub: null, msg: w ? "Loaded " + w.name + "." : "" } }; }
    case "mode": return { S: { ...S, mode: a.m, hand: null }, ui };
    case "target": return { S: { ...S, challenge: { ...S.challenge, target: a.g, goals: null } }, ui: { ...ui, sub: null } };
    case "check": return { S: { ...S, challenge: { ...S.challenge, check: !S.challenge.check } }, ui };
    case "cons": {
      const on = !S.challenge.constraints.includes(a.id);
      const list = on ? [...new Set([...S.challenge.constraints, a.id])] : S.challenge.constraints.filter((x) => x !== a.id);
      let next = { ...S, challenge: { ...S.challenge, constraints: list } };
      if (a.id === "altitude-earth" && on) next = setPhys(next, { M: CONST.M_EARTH, R: CONST.R_EARTH, altitudeOn: true, h: next.phys.h || 11e3 });
      return { S: next, ui };
    }
    case "stylePage": return { S, ui: { ...ui, stylePage: a.p } };
    case "look": return { S: setStyle(S, { look: a.v }), ui };
    case "atm": return { S: setStyle(S, { atm: a.v }), ui };
    case "ring": return { S: setStyle(S, { rings: a.v }), ui };
    case "moons": return { S: setStyle(S, { moons: S.style.moons + a.d }), ui };
    case "star": return { S: setStyle(S, { star: a.v }), ui };
    case "dist": return { S: setStyle(S, { distance: Math.round(S.style.distance * ENV.distance.steps + a.d) / ENV.distance.steps }), ui };
    case "colorTarget": return { S, ui: { ...ui, colorTarget: a.k } };
    case "color": return { S: setStyle(S, { [ui.colorTarget]: a.c }), ui };
    case "hue": case "light": {
      const k = ui.colorTarget, cur = S.style[k], base = cur === "auto" ? styleState(S).autoHex[k] : cur;
      return { S: setStyle(S, { [k]: a.t === "hue" ? hueStep(base, a.d) : hueStep(base, 0, a.d) }), ui };
    }
    case "name": return { S: setStyle(S, { name: a.v }), ui };
  }
  return { S, ui };
}
export function hitTest(items, x, y) {
  for (let i = items.length - 1; i >= 0; i--) { const it = items[i]; if ((it.kind === "btn" || it.kind === "handle") && x >= it.x && x <= it.x + it.w && y >= it.y && y <= it.y + it.h) return it; }
  return null;
}

// ---------- paint (browser only) ----------
export function paint(g, items, hoverId = null) {
  const { W, H: PH } = PANEL;
  g.clearRect(0, 0, W, PH);
  g.fillStyle = C.panel; g.fillRect(0, 0, W, PH);
  g.strokeStyle = C.hair2; g.lineWidth = 6; g.strokeRect(3, 3, W - 6, PH - 6);
  g.fillStyle = C.hair; g.fillRect(16, PANEL.INFO_Y - 10, W - 32, 3);
  g.textBaseline = "middle";
  const font = (px, w = px >= 64 ? 700 : 600) => `${w} ${px}px "Inter", ui-monospace, monospace`;
  const fit = (label, short, w, px) => { g.font = font(px); if (g.measureText(label).width <= w - 20 || !short) return label; return short; };
  for (const it of items) {
    const hov = it.id === hoverId;
    if (it.kind === "handle") {
      g.fillStyle = hov ? C.hi : "#0E1828"; g.fillRect(it.x + 8, it.y + 8, it.w - 16, it.h - 16);
      g.fillStyle = hov ? C.cyan : C.label; g.font = font(68, 700); g.textAlign = "center"; g.fillText(it.label, it.x + it.w / 2, it.y + it.h / 2 + 2);
      const titleW = g.measureText(it.label).width;
      const gapL = it.x + it.w / 2 - titleW / 2 - (it.x + 28);
      if (gapL >= 48) for (let k = 0; k < 3; k++) { g.fillRect(it.x + 28, it.y + 36 + k * 16, 40, 6); g.fillRect(it.x + it.w - 68, it.y + 36 + k * 16, 40, 6); }
    } else if (it.kind === "btn") {
      const ins = it.tabBtn ? 4 : PANEL.INSET, bx = it.x + ins, by = it.y + ins, bw = it.w - 2 * ins, bh = it.h - 2 * ins; // the hit area stays full size; the drawn button leaves air around it
      const primary = it.tone === "primary", warn = it.tone === "warn";
      g.fillStyle = it.swatch && !it.label ? it.swatch : primary ? (it.disabled ? C.hi : C.gold) : warn ? "#2A1B18" : hov ? "#16284A" : C.hi;
      g.fillRect(bx, by, bw, bh);
      g.lineWidth = it.on || hov ? 6 : 3;
      g.strokeStyle = it.disabled ? C.hair : hov ? C.cyan : it.on ? C.gold : warn ? C.pink : C.hair2;
      if (it.disabled) g.setLineDash([10, 8]);
      g.strokeRect(bx + g.lineWidth / 2, by + g.lineWidth / 2, bw - g.lineWidth, bh - g.lineWidth);
      g.setLineDash([]);
      if (it.swatch && it.label) { g.fillStyle = it.swatch; g.fillRect(bx + 10, by + 10, 18, bh - 20); }
      if (it.label) {
        g.fillStyle = it.disabled ? C.dim : primary ? C.void : it.on ? C.gold : warn ? C.text : C.text;
        g.textAlign = "center"; const label = fit(it.label, it.short, bw, PANEL.FONT);
        g.font = font(PANEL.FONT); g.fillText(label, bx + bw / 2 + (it.swatch ? 10 : 0), by + bh / 2 + 2);
      }
      if (it.on && it.swatch && !it.label) { g.strokeStyle = "#FFFFFF"; g.lineWidth = 6; g.strokeRect(bx + 9, by + 9, bw - 18, bh - 18); }
    } else if (it.kind === "text") {
      g.textAlign = "left";
      const lh = it.lineH || (it.lines.length > 1 ? 62 : it.h);
      it.lines.forEach((l, i) => { g.font = font((it.fonts && it.fonts[i]) || it.font); g.fillStyle = (it.colors && it.colors[i]) || it.color; g.fillText(l, it.x, it.y + (it.lines.length > 1 || it.info ? lh / 2 + i * lh : it.h / 2) + 2); });
    } else if (it.kind === "meter") {
      const steps = PALETTE.step_bar, bw = (it.w - (it.n - 1) * 8) / it.n;
      for (let i = 0; i < it.n; i++) { const on = i < it.lit; g.fillStyle = on ? steps[Math.min(steps.length - 1, Math.floor((i / it.n) * steps.length))] : C.hi; g.fillRect(it.x + i * (bw + 8), it.y + 20, bw, it.h - 40); g.strokeStyle = C.hair2; g.lineWidth = 2; g.strokeRect(it.x + i * (bw + 8), it.y + 20, bw, it.h - 40); }
    } else if (it.kind === "swatch") {
      g.fillStyle = it.color; g.fillRect(it.x, it.y, it.w, it.h); g.strokeStyle = C.text; g.lineWidth = 3; g.strokeRect(it.x + 1.5, it.y + 1.5, it.w - 3, it.h - 3);
    }
  }
}
