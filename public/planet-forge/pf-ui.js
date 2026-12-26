// Planet Forge page wiring. Physics lives in pf-physics.js, state rules in pf-model.js, numbers in pf-config.js,
// drawing in pf-render.js, Leo's art slots in pf-assets.js.
import { CONFIG_VERSION, CONST, EXPORT, VALIDITY, FEEL, RANGES, DENSITY_MARKERS, DENSITY_BAR, REFERENCE_WORLDS, ALTITUDE_PRESETS, CHALLENGE, CLASSES,
  RING_OPTIONS, SURFACE_STYLES, LOOK_LABELS, STAR_ORDER, STAR_CLASSES, SCENE, ENV, ENV_TEXT } from "./pf-config.js?v=20261211c";
import { PALETTE } from "./pf-palette.js?v=20261211c";
import { derive, sciPretty, sci, sciTag, trim, classLabel, substitutedEquation } from "./pf-physics.js?v=20261211c";
import { parseSettings, createState, setPhys, setStyle, effectiveStyle, toEarthM, toEarthR, fromEarthM, fromEarthR, lengthText, gHidden,
  submitHand, checkHand, targetResult, matchBlocks, resolveScene, ownStarClass, worldCard, worldCardText, parseNumber, logToPos, posToLog,
  shrinkToBlackHole, scenePalette, setStudent, exportFileName } from "./pf-model.js?v=20261211c";
import { environment, auOf, SURFACE_OF_LOOK } from "./pf-env.js?v=20261211c";
import { transitionFor, transitionAge } from "./pf-fx.js?v=20261211c";
import { createRenderer, integerScale, pickDensity, recolorStar, setPixelFontReady } from "./pf-render.js?v=20261212c";
import { renderBadge, loadArt, classBadgeId, CARD_FRAME, ART_BASE, gifPicture, previewGifId, previewStack, stackElement, envPathways, GIFS } from "./pf-assets.js?v=20261211c";
import { forwardStudyQuery } from "../board-return.js?v=20261022a";

const $ = (id) => document.getElementById(id);
const settings = parseSettings(location.search);
let S = createState(settings);
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const art = { sprites: {}, textures: {} };
let R = createRenderer($("scene"), art, 2);
let frame = 0;
let prevId = null, trans = null; // phase transition in flight: { kind, start }

// ---------- helpers ----------
const fmt = (x) => (x >= 1e4 || x < 0.01 ? sciPretty(x) : trim(x));
const sup = (s) => s.replace(/\^2/g, "\u00b2").replace(/\^3/g, "\u00b3");
const segButtons = (host, items, key, label = (v) => v) => {
  host.replaceChildren(...items.map((v) => {
    const b = document.createElement("button");
    b.type = "button"; b.setAttribute("role", "radio"); b.dataset[key] = v;
    b.innerHTML = label(v);
    return b;
  }));
};
const check = (host, attr, val) => host.querySelectorAll(`[data-${attr}]`).forEach((b) => b.setAttribute("aria-checked", String(b.dataset[attr.replace(/-./g, (m) => m[1].toUpperCase())] === String(val))));
const setIf = (el, v) => { if (document.activeElement !== el) el.value = v; };
function bar(host, n, lit, opts = {}) {
  host.style.setProperty("--n", n);
  if (host.children.length !== n) host.replaceChildren(...Array.from({ length: n }, () => document.createElement("i")));
  const steps = PALETTE.step_bar;
  [...host.children].forEach((b, i) => {
    const on = i < lit;
    b.className = on ? "on" + (i === lit - 1 && opts.cur ? " cur" : "") : "";
    b.style.background = b.style.borderColor = on ? steps[Math.min(steps.length - 1, Math.floor((i / n) * steps.length))] : "";
  });
}

// ---------- static UI ----------
$("lensTag").textContent = `LENS [ ${settings.lensLabel.toUpperCase()} ]`;
$("aboutCfg").textContent = `Config ${CONFIG_VERSION}. Constants and class boundaries are proposals waiting on a fact-check.`;
for (const w of REFERENCE_WORLDS) $("refSel").add(new Option(w.name, w.id));
$("hPresets").replaceChildren(...ALTITUDE_PRESETS.map((p) => { const b = document.createElement("button"); b.type = "button"; b.dataset.h = p.h; b.textContent = `${p.label} ${lengthText(p.h)}`; return b; }));
segButtons($("ringSeg"), RING_OPTIONS, "ring", (v) => ({ none: "None", faint: "Faint", saturn: "Saturn-like", tilted: "Tilted" })[v]);
segButtons($("lookSeg"), SURFACE_STYLES, "look", (v) => `<span class="pf-badge" data-badge="look:${v}"></span>${LOOK_LABELS[v]}`);
segButtons($("atmSeg"), ENV.tiers, "atm");
segButtons($("starSeg"), STAR_ORDER, "star", (v) => `<span class="pf-badge" data-badge="star:${v}"></span><span class="sr-only">${STAR_CLASSES[v].label}</span>`);
document.querySelectorAll("[data-gif]").forEach((el) => { const pic = gifPicture(el.dataset.gif, Number(el.dataset.scale || 1)); if (pic) el.replaceChildren(pic); });
document.querySelectorAll("[data-badge]").forEach((el) => renderBadge(el, el.dataset.badge, /^(star|look):|^badge:altitude$/.test(el.dataset.badge) ? 1 : 2, recolorStar));
// Swatches: "Auto" (Leo's look palette) plus Leo's 8 student presets, picked by their middle shade.
document.querySelectorAll(".pf-swatches").forEach((host) => {
  const auto = document.createElement("button"); auto.type = "button"; auto.dataset.c = "auto"; auto.className = "pf-auto"; auto.textContent = "AUTO";
  auto.setAttribute("aria-label", `${host.dataset.color} color: match the look`);
  host.replaceChildren(auto, ...Object.entries(PALETTE.student_presets).map(([name, ramp]) => {
    const b = document.createElement("button"); b.type = "button"; b.style.background = ramp[2]; b.dataset.c = ramp[2];
    b.setAttribute("aria-label", `${host.dataset.color} color ${name.replace(/_/g, " ")}`); return b;
  }));
});
for (const t of CHALLENGE.targets) $("targetSel").add(new Option(t.label, t.g));
$("targetSel").add(new Option("Teacher value", "custom"));
if (!CHALLENGE.targets.some((t) => t.g === S.challenge.target)) { $("targetSel").value = "custom"; $("targetBox").value = S.challenge.target; }
else $("targetSel").value = String(S.challenge.target);
$("consBox").append(...CHALLENGE.constraints.map((k) => {
  const l = document.createElement("label"); l.className = "pf-check";
  l.innerHTML = `<input type="checkbox" data-cons="${k.id}"> ${k.label}`;
  return l;
}));
$("checkOn").checked = S.challenge.check;
if (CARD_FRAME.src) {
  const c = $("card"); c.classList.add("has-frame");
  c.style.borderImage = `url("${new URL(CARD_FRAME.src, ART_BASE).href}") ${CARD_FRAME.slice} fill / ${CARD_FRAME.slice * CARD_FRAME.scale}px stretch`;
}

// ---------- events: physics ----------
const typedToSI = (kind, v) => (S.units === "earth" ? (kind === "M" ? fromEarthM(v) : fromEarthR(v)) : v);
$("mSlider").addEventListener("input", (e) => apply(setPhys(S, { M: posToLog(+e.target.value, RANGES.M.min, RANGES.M.max) })));
$("rSlider").addEventListener("input", (e) => apply(setPhys(S, { R: posToLog(+e.target.value, RANGES.R.min, RANGES.R.max) })));
$("hSlider").addEventListener("input", (e) => apply(setPhys(S, { h: +e.target.value === 0 ? 0 : posToLog(+e.target.value, RANGES.h.min, RANGES.h.max) })));
const commit = (id, fn) => {
  const el = $(id);
  const go = () => { const v = parseNumber(el.value); if (v >= 0 && isFinite(v)) apply(fn(v)); else { el.setAttribute("aria-invalid", "true"); } };
  el.addEventListener("change", go);
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); go(); el.select(); } });
  el.addEventListener("input", () => el.removeAttribute("aria-invalid"));
};
commit("mBox", (v) => setPhys(S, { M: typedToSI("M", v) }));
commit("rBox", (v) => setPhys(S, { R: typedToSI("R", v) }));
commit("hBox", (v) => setPhys(S, { h: v }));
$("hOn").addEventListener("change", (e) => apply(setPhys(S, { altitudeOn: e.target.checked })));
$("hPresets").addEventListener("click", (e) => { const b = e.target.closest("[data-h]"); if (b) apply(setPhys(S, { h: +b.dataset.h, altitudeOn: true })); });
$("refSel").addEventListener("change", (e) => { const w = REFERENCE_WORLDS.find((x) => x.id === e.target.value); if (w) apply(setPhys(S, { M: w.M, R: w.R })); });
document.querySelector(".pf-units").addEventListener("click", (e) => { const b = e.target.closest("[data-units]"); if (b) apply({ ...S, units: b.dataset.units }); });
$("shrinkBtn").addEventListener("click", () => apply(shrinkToBlackHole(S)));
  const resetBtn = $("resetBtn"); if (resetBtn) resetBtn.addEventListener("click", () => { S = setPhys(S, { M: CONST.M_E, R: CONST.R_E, altitudeOn: false, h: 0 }); sync(); });
$("insideBtn").addEventListener("click", () => { const n = $("insideNote"); n.textContent = CHALLENGE.insideNote; n.hidden = !n.hidden; });

// ---------- events: modes and challenge ----------
document.querySelector(".pf-modes").addEventListener("click", (e) => { const b = e.target.closest("[data-mode]"); if (b) apply({ ...S, mode: b.dataset.mode, hand: null }); });
$("targetSel").addEventListener("change", (e) => {
  const custom = e.target.value === "custom";
  $("customWrap").hidden = !custom;
  const g = custom ? parseNumber($("targetBox").value) : +e.target.value;
  if (g > 0) apply({ ...S, challenge: { ...S.challenge, target: g, goals: null } }); else render();
});
commit("targetBox", (v) => (v > 0 ? { ...S, challenge: { ...S.challenge, target: v, goals: null } } : S));
$("consBox").addEventListener("change", (e) => {
  const id = e.target.dataset.cons; if (!id) return;
  const list = e.target.checked ? [...new Set([...S.challenge.constraints, id])] : S.challenge.constraints.filter((x) => x !== id);
  let next = { ...S, challenge: { ...S.challenge, constraints: list } };
  if (id === "altitude-earth" && e.target.checked) next = setPhys(next, { M: CONST.M_EARTH, R: CONST.R_EARTH, altitudeOn: true, h: next.phys.h || 11e3 });
  apply(next);
});
$("checkOn").addEventListener("change", (e) => apply({ ...S, challenge: { ...S.challenge, check: e.target.checked } }));
$("handForm").addEventListener("submit", (e) => { e.preventDefault(); apply(submitHand(S, parseNumber($("handBox").value))); });

// ---------- events: style (never touches S.phys) ----------
$("nameBox").addEventListener("input", (e) => apply(setStyle(S, { name: e.target.value })));
$("moonSlider").addEventListener("input", (e) => apply(setStyle(S, { moons: +e.target.value })));
$("ringSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-ring]"); if (b) apply(setStyle(S, { rings: b.dataset.ring })); });
$("lookSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-look]"); if (b) apply(setStyle(S, { look: b.dataset.look })); });
$("atmSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-atm]"); if (b && !b.disabled) apply(setStyle(S, { atm: b.dataset.atm })); });
$("starSeg").addEventListener("click", (e) => { const b = e.target.closest("[data-star]"); if (b && !b.disabled) apply(setStyle(S, { star: b.dataset.star })); });
$("distSlider").addEventListener("input", (e) => apply(setStyle(S, { distance: +e.target.value / ENV.distance.steps })));
document.querySelectorAll(".pf-swatches").forEach((host) => host.addEventListener("click", (e) => { const b = e.target.closest("[data-c]"); if (b) apply(setStyle(S, { [host.dataset.color]: b.dataset.c })); }));
document.querySelectorAll("[data-pick]").forEach((inp) => inp.addEventListener("input", () => apply(setStyle(S, { [inp.dataset.pick]: inp.value.toUpperCase() }))));

// ---------- World Card actions ----------
const reasoning = () => ({ why: $("whyBox").value.trim(), surprise: $("surpriseBox").value.trim() });
$("copyBtn").addEventListener("click", async () => {
  const txt = worldCardText(S, reasoning());
  try { await navigator.clipboard.writeText(txt); $("copyMsg").textContent = "Copied."; }
  catch { const t = document.createElement("textarea"); t.value = txt; document.body.append(t); t.select(); const ok = document.execCommand("copy"); t.remove(); $("copyMsg").textContent = ok ? "Copied." : "Copy did not work here. Select the card text instead."; }
});
$("jpgBtn").addEventListener("click", () => downloadCard("jpg"));
$("pngBtn").addEventListener("click", () => downloadCard("png"));
$("studentBox").addEventListener("input", (e) => { S = setStudent(S, e.target.value); renderCard(); });

// ---------- nav ----------
$("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  const qs = forwardStudyQuery(location.search).toString();
  location.href = "study.html" + (qs ? "?" + qs : "");
});
const openAbout = () => { $("about").hidden = false; $("aboutOk").focus(); };
$("helpBtn").addEventListener("click", openAbout);
$("aboutOk").addEventListener("click", () => { $("about").hidden = true; $("helpBtn").focus(); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("about").hidden) { $("about").hidden = true; $("helpBtn").focus(); } });

// ---------- render ----------
// Class Session lock: a change to a shared input (physics, style, units, mode, challenge) is refused while the teacher holds the
// lab; the student's own name, hand calculation and goals reached stay free. Remote applies go through mpApply, never here.
const mpLock = { on: false, reason: "" };
const mpShared = (s) => JSON.stringify([s.phys, s.style, s.units, s.mode, s.challenge]);
const mpToast = (m) => { const n = $("sceneNote"); if (!n) return; n.hidden = false; n.textContent = m; clearTimeout(mpToast.t); mpToast.t = setTimeout(() => { if (n.textContent === m) n.hidden = true; }, 2400); };
function apply(next) {
  if (mpLock.on && next !== S && mpShared(next) !== mpShared(S)) { mpToast(mpLock.reason || "Teacher is demoing"); render(); syncInputs(); return; }
  S = next; render();
}

function view(d) {
  const scene = resolveScene(d.cls, S.style);
  const age = trans ? transitionAge(trans.kind, frame - trans.start) : -1;
  if (trans && age < 0) trans = null;
  const env = environment(S.phys, S.style, d.cls), style = effectiveStyle(S.style, env); // Section 13: draw the effective values
  return { phys: S.phys, d, env, style, palette: scenePalette(scene, style), scene, ownTint: STAR_CLASSES[ownStarClass(S.phys.M)].tint, animate: !reduced.matches, transition: trans ? { kind: trans.kind, age } : null };
}

function render() {
  const d = derive(S.phys);
  const hidden = gHidden(S);
  const earth = S.units === "earth";
  document.body.classList.toggle("mode-target", S.mode === "target");
  check(document.querySelector(".pf-modes"), "mode", S.mode);
  check(document.querySelector(".pf-units"), "units", S.units);
  $("prompt").textContent = S.mode === "target" ? settings.prompt : settings.guide;
  if (S.mode === "target" && settings.mode === "free") $("prompt").textContent = "Pick a target g, calculate by hand, then check it.";

  // physics controls
  setIf($("mSlider"), logToPos(S.phys.M, RANGES.M.min, RANGES.M.max));
  setIf($("rSlider"), logToPos(S.phys.R, RANGES.R.min, RANGES.R.max));
  setIf($("hSlider"), S.phys.h > 0 ? logToPos(Math.max(S.phys.h, RANGES.h.min), RANGES.h.min, RANGES.h.max) : 0);
  setIf($("mBox"), earth ? trim(toEarthM(S.phys.M), 4) : sciTag(S.phys.M, 3));
  setIf($("rBox"), earth ? trim(toEarthR(S.phys.R), 4) : sciTag(S.phys.R, 3));
  setIf($("hBox"), S.phys.h >= 1e5 ? sciTag(S.phys.h, 4) : trim(S.phys.h, 4));
  $("mUnit").textContent = earth ? "M_Earth" : "kg";
  $("rUnit").textContent = earth ? "R_Earth" : "m";
  $("mTag").textContent = `[ ${sciTag(S.phys.M)} kg | ${trim(toEarthM(S.phys.M))} M_E ]`;
  $("rTag").textContent = `[ ${sciTag(S.phys.R)} m | ${trim(toEarthR(S.phys.R))} R_E ]`;
  $("hOn").checked = S.phys.altitudeOn;
  $("hControls").hidden = !S.phys.altitudeOn;
  $("hTag").textContent = S.phys.altitudeOn ? `[ ${sciTag(S.phys.h)} m ]` : "[ OFF ]";
  $("rLine").textContent = `r = R + h = ${sciPretty(S.phys.R)} m + ${sciPretty(S.phys.h)} m = ${sciPretty(d.r)} m`;

  // telemetry
  $("gLabel").textContent = d.label;
  $("gOut").classList.toggle("pf-hidden", hidden || d.g == null);
  $("gTag").hidden = hidden || d.validity !== "newtonian";
  $("gTag").textContent = VALIDITY.newtonianTag;
  if (hidden) {
    $("gOut").textContent = "g = ? m/s\u00b2";
    $("gxOut").textContent = "Hidden until you check your hand calculation.";
    $("dropOut").textContent = "hidden"; $("jumpOut").textContent = "hidden";
  } else if (d.g == null) {
    $("gOut").textContent = "g: no surface";
    $("gxOut").textContent = VALIDITY.horizonText;
    $("dropOut").textContent = "none"; $("jumpOut").textContent = "none";
  } else {
    $("gOut").textContent = `g = ${sciPretty(d.g)} m/s\u00b2`;
    $("gxOut").textContent = `${fmt(d.gx)} \u00d7 Earth  |  ${sciPretty(d.g)} N/kg`;
    $("dropOut").textContent = `${fmt(d.drop)} s to fall`;
    $("jumpOut").textContent = `${d.jump >= 1000 ? lengthText(d.jump) : fmt(d.jump) + " m"} (0.5 m on Earth, ${FEEL.jumpCaveat})`;
  }
  $("rhoOut").textContent = `${sciPretty(d.rho)} g/cm\u00b3`;
  $("rhoKgOut").textContent = `${sciPretty(d.rhoKg)} kg/m\u00b3`;
  $("rhoHint").textContent = `Density: ${d.hint}.`;
  const span = DENSITY_BAR.maxLog - DENSITY_BAR.minLog;
  const pos = (rho) => Math.max(0, Math.min(1, (Math.log10(rho) - DENSITY_BAR.minLog) / span));
  bar($("rhoBar"), DENSITY_BAR.blocks, Math.max(1, Math.ceil(pos(d.rho) * DENSITY_BAR.blocks)), { hotFrom: Math.round(pos(1e3) * DENSITY_BAR.blocks), cur: true });
  $("rhoBar").setAttribute("aria-label", `Density scale: ${sci(d.rho)} grams per cubic centimeter`);
  if (!$("rhoMarks").children.length) {
    // Saturn through iron sit within one decade, so they share one label; every marker keeps its own tick.
    const planetary = DENSITY_MARKERS.filter((m) => m.rho < 100);
    const groups = [{ rho: Math.sqrt(planetary[0].rho * planetary[planetary.length - 1].rho), label: `${planetary[0].label} to ${planetary[planetary.length - 1].label}` },
      ...DENSITY_MARKERS.filter((m) => m.rho >= 100)];
    $("rhoMarks").replaceChildren(...DENSITY_MARKERS.map((m) => { const t = document.createElement("i"); t.style.left = (pos(m.rho) * 100).toFixed(1) + "%"; return t; }),
      ...groups.map((m) => { const s = document.createElement("span"); s.style.left = (pos(m.rho) * 100).toFixed(1) + "%"; s.textContent = m.label; return s; }));
    $("rhoLegend").textContent = "Markers (g/cm\u00b3): " + DENSITY_MARKERS.map((m) => `${m.label} ${m.rho >= 1e4 ? sciPretty(m.rho, 1) : m.rho}`).join(", ") + ".";
  }
  renderBadge($("classBadge"), classBadgeId(d.cls), 1);
  // Leo's GIFs: one category or object GIF, or a layered Section 13 stack (planet + overlays in his draw order)
  const env0 = environment(S.phys, S.style, d.cls), stack = previewStack(d.cls, effectiveStyle(S.style, env0), env0), anim = $("classAnim");
  const key = stack ? JSON.stringify(stack.layers.map((l) => [l.gif || l.src, l.x, l.y, l.clip || ""])) : "";
  anim.hidden = !stack;
  if (stack && anim.dataset.gif !== key) { anim.dataset.gif = key; anim.replaceChildren(stackElement(stack, 1)); }
  if (!stack) anim.dataset.gif = "";
  $("classOut").textContent = `CLASS [ ${classLabel(d.cls).toUpperCase()} ]`;
  $("classWhy").textContent = d.cls.reason + (d.cls.note ? " " + d.cls.note : "");
  $("closeCall").textContent = d.closeCall;
  $("closeCall").hidden = !d.closeCall;
  $("rsOut").textContent = `Schwarzschild radius r_s = 2GM/c\u00b2 = ${sciPretty(d.rs)} m. Your R is ${sciPretty(S.phys.R / d.rs)} \u00d7 r_s.`;
  $("eqOut").textContent = d.g == null ? "Inside the event horizon there is no surface, so g = GM/r\u00b2 has no surface value to give." : sup(substitutedEquation(S.phys, hidden ? null : d.g));
  $("altBadge").hidden = !S.phys.altitudeOn;

  const scene = resolveScene(d.cls, S.style);
  // entering a star or remnant plays a short stepped transient; telemetry above is already updated. Skipped under reduced motion.
  const kind = transitionFor(prevId, d.cls.id);
  if (kind && !reduced.matches) trans = { kind, start: frame };
  else if (!kind && prevId !== d.cls.id) trans = null;
  prevId = d.cls.id;
  $("sceneNote").hidden = !scene.note;
  $("sceneNote").textContent = scene.note ? (scene.override ? `${scene.note} ${d.cls.reason}` : scene.note) : "";

  const env = environment(S.phys, S.style, d.cls);
  renderEnv(env);
  renderChallenge(d, hidden);
  renderStyle(env);
  renderCard();
  draw();
}

function renderChallenge(d, hidden) {
  const ch = S.challenge;
  $("chal").hidden = S.mode !== "target";
  if (S.mode !== "target") return;
  const goal = !!ch.goals;
  $("targetField").hidden = goal;
  $("goalLine").hidden = !goal;
  const tr0 = targetResult(S);
  if (goal) $("goalLine").textContent = ch.goals.map((g) => `[${tr0.reached.includes(g) ? "X" : " "}] ${CLASSES.find((k) => k.id === g).label.toUpperCase()}`).join("   ");
  const t = CHALLENGE.targets.find((x) => x.g === ch.target);
  $("targetNote").hidden = goal || !(t && t.note);
  $("targetNote").textContent = t && t.note ? t.note : "";
  $("customWrap").hidden = $("targetSel").value !== "custom";
  $("consBox").querySelectorAll("[data-cons]").forEach((c) => { c.checked = ch.constraints.includes(c.dataset.cons); });
  $("handForm").hidden = goal || !ch.check;
  $("checkOn").closest("label").hidden = goal;
  const tr = targetResult(S);
  const res = $("handResult");
  if (!goal && ch.check && S.hand) {
    const r = checkHand(S.phys, S.hand.value);
    if (r.sim == null) { res.innerHTML = `<p class="no">CHECK THIS: ${r.hint}</p>`; } else
    res.innerHTML = `<dl><dt>MINE</dt><dd>${sciPretty(S.hand.value)} m/s\u00b2</dd><dt>SIMULATOR</dt><dd>${sciPretty(r.sim)} m/s\u00b2</dd><dt>DIFFERENCE</dt><dd>${r.pct >= 0 ? "+" : ""}${trim(r.pct, 3)}%</dd></dl>`
      + (r.ok ? `<p class="ok">MATCH: your hand calculation agrees with the simulator.</p>` : `<p class="no">CHECK THIS: ${r.hint}</p>`);
  } else if (!goal && ch.check) {
    res.innerHTML = `<p class="pf-small">Type your hand-calculated g, then press Check. The simulator g stays hidden until you do. Changing M, R, or h clears your check.</p>`;
  } else res.replaceChildren();
  const st = $("targetStatus");
  if (hidden) { bar($("meter"), 12, 0); st.className = "pf-status"; st.textContent = "Check your hand calculation to unlock the match meter."; return; }
  if (tr.kind === "class") bar($("meter"), 12, Math.round((12 * tr.reached.length) / ch.goals.length));
  else bar($("meter"), 12, d.g == null ? 0 : matchBlocks(d.g, ch.target, 12), { cur: true });
  if (tr.hit) { st.className = "pf-status hit"; st.textContent = "TARGET HIT"; }
  else {
    st.className = "pf-status miss";
    const parts = [];
    if (tr.kind === "g" && !tr.gOk && tr.off != null) parts.push(`g is ${trim(Math.abs(tr.off) * 100, 3)}% ${tr.off > 0 ? "above" : "below"} the target (need within ${trim(ch.band * 100)}%).`);
    if (tr.kind === "class" && !tr.gOk) parts.push(`Made ${tr.reached.length} of ${ch.goals.length}. Next: ${CLASSES.find((k) => k.id === ch.goals.find((g) => !tr.reached.includes(g))).label.toLowerCase()}.`);
    parts.push(...tr.fails);
    st.textContent = parts.join(" ");
  }
}

// Section 13: buttons show the effective value; the request is kept and comes back when the world allows it.
// Disabled options stay visible with their one-line reason (title + the reason line under the row).
function setOpts(host, attr, active, okOf, whyOf) {
  host.querySelectorAll(`[data-${attr}]`).forEach((b) => {
    const v = b.dataset[attr], ok = okOf(v);
    b.disabled = !ok; b.setAttribute("aria-disabled", String(!ok));
    b.title = ok ? "" : whyOf(v);
    b.setAttribute("aria-checked", String(v === active));
  });
}
function why(id, text) { const el = $(id); el.hidden = !text; el.textContent = text || ""; }
function renderStyle(env) {
  const s = S.style, T = ENV_TEXT;
  setIf($("nameBox"), s.name);
  const nonplanet = env.kind === "NONPLANET";
  // Surface
  const surfWhy = (lk) => { const w = env.surfaces[lk].why; return w === "nonplanet" ? T.surface.nonplanet.replace("{label}", env.cls.label.toLowerCase()) : T.surface[w] || ""; };
  setOpts($("lookSeg"), "look", env.look, (lk) => env.surfaces[lk].ok, surfWhy);
  $("lookSeg").classList.toggle("is-off", nonplanet);
  const off = Object.keys(env.surfaces).filter((lk) => !env.surfaces[lk].ok);
  let lw = "";
  if (nonplanet) lw = surfWhy("rocky");
  else if (env.kind !== "SOLID") lw = env.kind === "FLUFF" ? "A loose cloud shows bands of dust, not a surface." : T.surface.envelope;
  else {
    const reasons = [...new Set(off.map((lk) => `${LOOK_LABELS[lk]}: ${surfWhy(lk).replace(/\.$/, "")}`))];
    lw = (env.look !== s.look ? `Showing ${LOOK_LABELS[env.look]}. Your ${LOOK_LABELS[s.look]} pick comes back when this world allows it. ` : "") + (reasons.length ? `Off now: ${reasons.join("; ")}.` : "");
    if (env.coma == null && SURFACE_OF_LOOK[s.look] === "Ice" && env.surface !== "Ice" && env.Teq >= ENV.smallIceT && env.cls && ["loose-ice", "small-body"].includes(env.cls.id)) lw = T.iceGone + " " + lw;
  }
  why("lookWhy", lw);
  // Atmosphere
  setOpts($("atmSeg"), "atm", env.kind === "SOLID" ? env.atm : "", (t) => !!env.tiers[t], () => (env.kind === "SOLID" ? T.atm.disabledTier : env.kind === "FLUFF" ? T.atm.fluff : nonplanet ? surfWhy("rocky") : T.atm.envelope));
  $("atmSeg").classList.toggle("is-off", env.kind !== "SOLID");
  why("atmWhy", env.kind === "SOLID" ? (env.atm !== s.atm ? `Showing ${env.atm}. ${T.atm.disabledTier} Your ${s.atm} pick comes back when it can.` : "") : env.kind === "ENVELOPE" ? T.atm.envelope : env.kind === "FLUFF" ? T.atm.fluff : "");
  // Rings and moons
  setOpts($("ringSeg"), "ring", env.ringCtl ? env.ringsDraw : "none", (v) => v === "none" || env.ringCtl, () => (env.ringsWhy ? T.rings[env.ringsWhy] : "Only planets can wear rings."));
  if (!env.ringCtl) $("ringSeg").querySelector('[data-ring="none"]').disabled = !(env.kind === "SOLID" || env.kind === "ENVELOPE");
  why("ringWhy", env.ringsWhy && (env.ringsWhy !== "dusty" || s.rings !== "none") ? T.rings[env.ringsWhy] : "");
  setIf($("moonSlider"), env.moonCtl ? s.moons : 0);
  $("moonSlider").disabled = !env.moonCtl;
  $("moonSlider").title = env.moonsWhy ? T.moons[env.moonsWhy] : "";
  $("moonTag").textContent = `[ ${env.moonCtl ? s.moons : 0} ]`;
  why("moonWhy", env.moonsWhy ? T.moons[env.moonsWhy] : "");
  // Host star and distance
  check($("starSeg"), "star", s.star);
  $("starSeg").querySelectorAll("[data-star]").forEach((b) => { b.disabled = !env.starCtl; b.title = env.starCtl ? "" : T.nonplanetStar; });
  $("distSlider").disabled = !env.starCtl;
  why("starWhy", env.starCtl ? "" : T.nonplanetStar);
  setIf($("distSlider"), Math.round(s.distance * ENV.distance.steps));
  const au = auOf(s.distance);
  $("vibeTag").textContent = `[ ${au >= 10 ? trim(au, 3) : trim(au, 2)} AU${env.vibe ? " // " + env.vibe.toUpperCase() : ""} ]`;
  $("starTag").textContent = `[ ${ENV.stars[s.star].rep} ]`;
  // Colors
  document.querySelectorAll(".pf-swatches").forEach((host) => host.querySelectorAll("[data-c]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.c.toUpperCase() === String(s[host.dataset.color]).toUpperCase()))));
  const eff = effectiveStyle(s, env), pal = scenePalette(resolveScene(env.cls, eff), eff), autoHex = { surface: pal.ramp[2], glow: pal.glow, bands: pal.ramp[4] };
  document.querySelectorAll("[data-pick]").forEach((inp) => { const v = s[inp.dataset.pick]; setIf(inp, (v === "auto" ? autoHex[inp.dataset.pick] : v).toLowerCase()); });
}

// Telemetry: Section 13 temperature, air, and couplings. Text only from ENV_TEXT; no popups.
const BADGE_TITLES = { stripping: "Air being stripped away", coma: "Comet coma and tail", "dusty-rings": "Dusty rock rings", "tidal-lock": "Tidally locked or nearly", "hot-jupiter": "Hot Jupiter outflow" };
const kC = (T) => `${Math.round(T)} K (${Math.round(T - 273.15)} \u00b0C)`;
function renderEnv(env) {
  const T = ENV_TEXT, rows = [], notes = [];
  if (env.kind === "NONPLANET") {
    $("tOut").textContent = "T: n/a"; $("tVibe").hidden = true;
    bar($("tBar"), 16, 0);
    $("envRows").replaceChildren();
    $("envNotes").replaceChildren(Object.assign(document.createElement("li"), { textContent: T.nonplanetStar }));
    $("envBadges").hidden = true; $("envBadges").dataset.k = "";
    return;
  }
  const solid = env.kind === "SOLID";
  $("tOut").textContent = `${solid ? "T_surf" : "T_eq"} = ${kC(env.temp)}`;
  const tv = $("tVibe"); tv.hidden = false; tv.dataset.v = env.vibe; tv.textContent = `[ ${env.vibe.toUpperCase()} ]`;
  // 16 blocks on a log scale from 40 K to 3000 K, colored by the thermal tint ramp
  const pos = Math.max(0, Math.min(1, (Math.log10(env.temp) - Math.log10(40)) / (Math.log10(3000) - Math.log10(40))));
  bar($("tBar"), 16, Math.max(1, Math.ceil(pos * 16)), { cur: true });
  $("tBar").setAttribute("aria-label", `Temperature scale: ${Math.round(env.temp)} kelvin`);
  rows.push(["STAR", `${ENV.stars[env.star].rep} at ${trim(env.dAU, 3)} AU, starlight ${sci(env.S)} x Earth's`]);
  rows.push(["T_EQ", `${kC(env.Teq)} (albedo 0.30)`]);
  if (solid) {
    rows.push(["AIR", `${env.atm}${env.atm !== S.style.atm ? ` (asked ${S.style.atm})` : ""} // ${env.retention.toUpperCase()} q = ${sci(env.q)}`, env.retention === "Retained" ? "" : "warn"]);
    notes.push([T.retention[env.retention], env.retention === "Retained" ? "" : "warn"]);
    if (env.gh !== "-") notes.push([T.gh[env.gh], "warn"]);
    if (env.star === "M") notes.push([T.mDwarf, ""]);
    if (env.coma != null) notes.push([T.coma, ""]);
  } else if (env.kind === "ENVELOPE") {
    rows.push(["AIR", T.atm.envelope]);
    if (env.hot !== "no") notes.push([T.hot[env.hot], "warn"]);
  } else rows.push(["AIR", T.atm.fluff]);
  if (env.locked && env.kind !== "FLUFF") {
    const [td, tn] = env.cue ? [env.cue.Tday, env.cue.Tnight] : env.dayNight;
    rows.push(["SPIN", `${T.lockLabel.toUpperCase()} // day ${Math.round(td)} K, night ${Math.round(tn)} K`, "gold"]);
    notes.push([T.lock, ""]);
    if (env.cue && env.cue.daysideLava && env.surface !== "Lava") notes.push([T.moltenDay, "warn"]);
  }
  notes.push([T.hzNote, ""]);
  const pw = envPathways(env), pb = $("envBadges"), pk = pw.join(",");
  if (pb.dataset.k !== pk) { pb.dataset.k = pk; pb.replaceChildren(...pw.map((k) => { const sp = document.createElement("span"); sp.className = "pf-badge"; sp.title = BADGE_TITLES[k]; renderBadge(sp, "pathway:" + k, 1); return sp; })); }
  pb.hidden = !pw.length;
  $("envRows").replaceChildren(...rows.flatMap(([k, v, cl]) => { const dt = document.createElement("dt"); dt.textContent = k; const dd = document.createElement("dd"); dd.textContent = v; if (cl) dd.className = cl; return [dt, dd]; }));
  $("envNotes").replaceChildren(...notes.map(([t, cl]) => { const li = document.createElement("li"); li.textContent = t; if (cl) li.className = cl; return li; }));
}

function renderCard() {
  const card = worldCard(S);
  $("cardName").textContent = (S.style.name || "Unnamed world").toUpperCase();
  const stamp = $("cardStamp");
  const slot = { "TARGET HIT": "stamp:target-hit", "FREE BUILD": "stamp:free-build", "EXTREME STATE": "stamp:extreme", "TARGET CHALLENGE": "stamp:target-challenge" }[card.stamp];
  if (stamp.dataset.slot !== slot) { stamp.dataset.slot = slot; stamp.replaceChildren(document.createElement("span")); stamp.firstChild.className = "pf-badge"; renderBadge(stamp.firstChild, slot, 2); }
  stamp.classList.toggle("hit", card.stamp === "TARGET HIT");
  $("cardRows").replaceChildren(...card.rows.flatMap(([k, v]) => {
    const dt = document.createElement("dt"); dt.textContent = k.toUpperCase();
    const dd = document.createElement("dd"); dd.textContent = sup(v.replace(/ x 10\^(-?\d+)/g, (m, e) => ` \u00d7 10^${e}`));
    if (/^Simulator|^Object/.test(k)) dd.className = "gold";
    return [dt, dd];
  }));
  renderBadge($("cardClassBadge"), classBadgeId(card.d.cls), 2);
  renderBadge($("cardStarBadge"), "star:" + S.style.star, 2, recolorStar);
}

function draw() {
  R.draw(view(derive(S.phys)), frame);
  const pic = $("cardPic"), pc = pic.getContext("2d");
  pc.imageSmoothingEnabled = false;
  pc.drawImage($("scene"), 0, 0);
}

// Whole-number scaling for the scene and the card picture (spec 15.2). The internal density (2x, 1.5x or 1x the 320 x 180 base)
// is whichever fits the space best at a whole-number scale; the renderer is rebuilt when it changes.
function fit() {
  const dpr = devicePixelRatio || 1;
  const vp = $("viewport");
  const w = vp.clientWidth - 2;
  const maxH = innerWidth > 700 ? Math.min(innerHeight * 0.62, 560) : w;
  const P = pickDensity(w, maxH, dpr);
  if (R.P !== P) { R = createRenderer($("scene"), art, P); const pic = $("cardPic"); pic.width = R.W; pic.height = R.H; draw(); }
  const s = integerScale(w, maxH, dpr, R.W, R.H);
  const cv = $("scene"); cv.style.width = s.cssW + "px"; cv.style.height = s.cssH + "px";
  // card picture: whole-number up-scale, or a clean 1:n step down when the card is narrower than the picture
  const pw = Math.min($("card").clientWidth - 26, 320) * dpr, up = Math.floor(pw / R.W), sc = up >= 1 ? up : 1 / Math.ceil(R.W / pw);
  $("cardPic").style.width = (R.W * sc) / dpr + "px"; $("cardPic").style.height = (R.H * sc) / dpr + "px";
}
new ResizeObserver(fit).observe(document.body);
addEventListener("resize", fit);

// Stepped animation (spec 15.2): moons hop, stars twinkle, dither glows shimmer. Frozen under reduced motion.
const ball = $("ball").getContext("2d");
let ballT = 0, last = performance.now();
function drawBall(dt) {
  const d = derive(S.phys);
  ball.fillStyle = "#050A14"; ball.fillRect(0, 0, 16, 40);
  ball.fillStyle = "#1B2C47"; ball.fillRect(0, 38, 16, 2);
  let y = 35;
  if (!reduced.matches && !gHidden(S)) {
    const T = Math.min(4, Math.max(0.25, d.drop));
    ballT = (ballT + dt / 1000) % (T + 0.5);
    const f = Math.min(1, ballT / T);
    y = Math.round(2 + 33 * f * f);
  }
  ball.fillStyle = "#FFD166"; ball.fillRect(6, y, 4, 3); ball.fillRect(7, y - 1, 2, 5);
}
// a single lit block ticks along the density bar's filled blocks (stepped; nothing moves under reduced motion)
function scanBar() {
  const on = [...$("rhoBar").children].filter((b) => b.classList.contains("on"));
  $("rhoBar").querySelectorAll(".scan").forEach((b) => b.classList.remove("scan"));
  if (on.length > 3 && !(frame % 2)) on[(frame >> 1) % on.length].classList.add("scan");
}
setInterval(() => {
  const now = performance.now(), dt = now - last; last = now;
  if (!reduced.matches && !document.hidden && !vrOn) { frame++; draw(); scanBar(); }
  drawBall(dt);
}, 1000 / SCENE.fps);

// ---------- 3D voxel VR (Quest) and the ?xrsim=1 flat preview (pf-vr.js, loaded on demand) ----------
// VR drives this same S through apply() and the pf-model.js setters; the 2D scene pauses while VR is up and resumes as it was.
let vrOn = false, vrLoad = null;
const xrSim = new URLSearchParams(location.search).get("xrsim") === "1";
function syncInputs() {
  setIf($("studentBox"), S.student || "");
  $("checkOn").checked = S.challenge.check;
  if (CHALLENGE.targets.some((t) => t.g === S.challenge.target)) $("targetSel").value = String(S.challenge.target);
  else { $("targetSel").value = "custom"; setIf($("targetBox"), S.challenge.target); }
  $("customWrap").hidden = $("targetSel").value !== "custom";
  if (S.hand) setIf($("handBox"), S.hand.value);
}
const vrApi = {
  state: () => S,
  apply: (next) => { apply(next); syncInputs(); renderCard(); },
  view: () => view(derive(S.phys)),
  step: () => { frame++; },
  frame: () => frame,
  animating: () => !reduced.matches,
  art,
  setActive: (on) => { vrOn = on; if (!on) { render(); syncInputs(); renderCard(); fit(); draw(); } },
  toCard: () => { $("card").scrollIntoView({ block: "center" }); $("jpgBtn").focus({ preventScroll: true }); }
};
let vrCtl = null; // set once pf-vr.js is loaded; a click after that calls requestSession in the same tick, so the user gesture still counts
const loadVR = () => (vrLoad ||= import("./pf-vr.js?v=20261212d").then((m) => (vrCtl = m.createForgeVR(vrApi))));
const vrBtn = $("vrBtn");
let xrOk = false;
const goVR = (vr) => { if (xrOk) vr.enterVR().catch((err) => console.warn("Planet Forge VR:", err && err.message)); else vr.startSim(); };
vrBtn.addEventListener("click", () => { if (vrCtl) goVR(vrCtl); else loadVR().then(goVR); });
// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1 ----------
if (["board", "teacher", "mp", "mplocal", "mplite"].some((k) => new URLSearchParams(location.search).has(k))) {
  vrApi.locked = () => mpLock.on; vrApi.lockReason = () => mpLock.reason || "Teacher is demoing"; vrApi.mp = null;
  const bridge = {
    state: () => S,
    apply(next) { S = next; render(); syncInputs(); renderCard(); if (vrCtl && vrCtl.refresh) vrCtl.refresh(); },
    lock(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; },
    toast: mpToast,
    anchor: () => (vrApi.mpAnchor ? vrApi.mpAnchor() : { x: 0, y: 1.45, z: -1.9, yaw: 0 }),
    environment: () => (vrApi.mpEnvironment ? vrApi.mpEnvironment() : []),
    sceneStats: () => (window.pfVR && window.pfVR.stats ? window.pfVR.stats() : null),
    applyPassthrough: () => { if (vrApi.mpApply) vrApi.mpApply(); }
  };
  import("./pf-mp.js?v=20261212g").then(async ({ startForgeMp }) => {
    const { boot } = await startForgeMp(bridge, { hdr: document.querySelector("header.pf-top"), stage: $("viewport") });
    if (!boot) return;
    vrApi.mp = boot;
    if (vrApi.mpReady) vrApi.mpReady();
  }).catch((e) => console.warn("Planet Forge: Class Session unavailable", e));
}
(async () => {
  if (navigator.xr && navigator.xr.isSessionSupported) { try { xrOk = await navigator.xr.isSessionSupported("immersive-vr"); } catch { xrOk = false; } }
  vrBtn.hidden = !(xrOk || xrSim);
  if (xrOk) loadVR(); // preloaded, so the click goes straight to requestSession
  if (xrSim) (await loadVR()).startSim();
})();

render();
fit();
loadArt().then((a) => { Object.assign(art, a); draw(); });
if (document.fonts) {
  document.fonts.load('20px "VT323"').then(fit, () => {});
  document.fonts.load('8px "Press Start 2P"').then((f) => { if (f.length) { setPixelFontReady(true); draw(); } }, () => {});
}

// ---------- Card export: EXPORT JPG (print theme) and PNG (screen theme) ----------
// Laid out at EXPORT.layoutW CSS px, drawn at EXPORT.scale. The scene canvas is copied with smoothing off at a
// whole-number multiple (320 x 180 -> 1280 x 720 at scale 2), so every logical pixel stays an exact square.
const THEMES = {
  print:  { bg: "#FFFFFF", frame: "#000000", tick: "#000000", title: "#000000", label: "#333333", value: "#000000", hot: "#000000", stamp: "#000000", hit: "#000000", sceneFrame: "#000000" },
  screen: { bg: "#050A14", frame: "#A9BEDD", tick: "#FFD166", title: "#F4F6FA", label: "#A9BEDD", value: "#F4F6FA", hot: "#FFD166", stamp: "#FFD166", hit: "#7DEAFF", sceneFrame: "#2A4166" }
};
// The exported picture is always a clean 2x frame (frame 0: no transient, no shooting star), so it stays crisp and prints well.
function exportScene() {
  const cv = document.createElement("canvas");
  createRenderer(cv, art, 2).draw({ ...view(derive(S.phys)), animate: false, clean: true, transition: null }, 0);
  return cv;
}
async function downloadCard(format = "jpg") {
  const fmt0 = EXPORT[format];
  const T = THEMES[fmt0.theme];
  try { await document.fonts.load('22px "VT323"'); } catch {}
  const card = worldCard(S);
  const k = EXPORT.scale, W = EXPORT.layoutW, pad = 24, lineH = 26, keyW = 230;
  const rs = reasoning();
  const wrap = (ctx, text, maxW) => { const out = []; let line = ""; for (const w of String(text).split(" ")) { const t = line ? line + " " + w : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; } if (line) out.push(line); return out; };
  const cv = document.createElement("canvas"), ctx = cv.getContext("2d");
  ctx.font = '22px "VT323", monospace';
  const rowLines = card.rows.map(([key, v]) => [key.toUpperCase(), wrap(ctx, v, W - pad * 2 - keyW)]);
  const why = wrap(ctx, "WHY: " + (rs.why || "(on paper)"), W - pad * 2), sur = wrap(ctx, "SURPRISED ME: " + (rs.surprise || "(on paper)"), W - pad * 2);
  const byLine = S.student.trim() ? `DESIGNER [ ${S.student.trim().toUpperCase()} ]` : "";
  const top = pad + 50 + (byLine ? 28 : 0);
  const H = top + 360 + 16 + rowLines.reduce((n, [, l]) => n + l.length, 0) * lineH + 16 + (why.length + sur.length) * lineH + pad;
  cv.width = W * k; cv.height = H * k;
  ctx.scale(k, k);
  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = T.bg; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = T.frame; ctx.lineWidth = 1; ctx.strokeRect(8.5, 8.5, W - 17, H - 17);
  ctx.fillStyle = T.tick; for (const [x, y] of [[6, 6], [W - 16, H - 16]]) ctx.fillRect(x, y, 10, 2), ctx.fillRect(x + (x > 10 ? 8 : 0), y, 2, 10);
  ctx.textBaseline = "top";
  ctx.font = '40px "VT323", monospace'; ctx.fillStyle = T.title;
  ctx.fillText((S.style.name || "Unnamed world").toUpperCase(), pad, pad);
  if (byLine) { ctx.font = '26px "VT323", monospace'; ctx.fillStyle = T.label; ctx.fillText(byLine, pad, pad + 44); }
  ctx.font = '24px "VT323", monospace';
  const sc = card.stamp === "TARGET HIT" ? T.hit : T.stamp;
  ctx.fillStyle = sc; ctx.strokeStyle = sc;
  const sw = ctx.measureText(card.stamp).width + 16; ctx.lineWidth = 2; ctx.strokeRect(W - pad - sw, pad + 4, sw, 30); ctx.fillText(card.stamp, W - pad - sw + 8, pad + 8);
  ctx.drawImage(exportScene(), pad, top, 640, 360);
  ctx.strokeStyle = T.sceneFrame; ctx.lineWidth = 2; ctx.strokeRect(pad - 1, top - 1, 642, 362);
  let y = top + 360 + 16;
  ctx.font = '22px "VT323", monospace';
  for (const [key, lines] of rowLines) { ctx.fillStyle = T.label; ctx.fillText(key, pad, y); ctx.fillStyle = /^SIMULATOR|^OBJECT/.test(key) ? T.hot : T.value; for (const l of lines) { ctx.fillText(l, pad + keyW, y); y += lineH; } }
  y += 16; ctx.fillStyle = T.value; for (const l of [...why, ...sur]) { ctx.fillText(l, pad, y); y += lineH; }
  cv.toBlob((blob) => {
    if (!blob) { $("copyMsg").textContent = "Export failed. Try Copy as text."; return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = exportFileName(S, format);
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    $("copyMsg").textContent = format === "jpg" ? "JPG saved. Ready to print." : "PNG saved.";
  }, fmt0.mime, fmt0.quality);
}
