// Stellar Life Cycle VR: entry point. Renderer, camera, the lesson flow, the one continuous life world, the page UI and WebXR.
// Desktop and phone: drag to look around the scene, wheel or pinch to move closer. Headset: Enter VR (shown only
// when immersive-vr is supported, like Night Sky), point and pinch or pull the trigger on the panel; grab the panel's
// handle bar (grip, or a pinch or trigger on the handle) to move it out of the way, exactly as in Gravity Force VR.
import * as THREE from "../vendor/three/three.module.min.js";   // the same vendored r170 build Night Sky imports
import { XRInput } from "../night-sky/ns-input.js";
import { prepareTracks, atEEP, fmtYears, about, MASS_LABEL, MASSES } from "./sl-data.js";
import { createFlow } from "./sl-flow.js?v=20261212a";
import { drawHR, plotRect, fromXY, VIEWS } from "./sl-hr.js";
import { Scenes, scaleBar, zoomText, KM } from "./sl-scenes.js";
import { ONION } from "./sl-strokes.js";
import { LifeWorld, XR_UNIT_M } from "./sl-world.js";
import { Lanes, SHELF, hubShown } from "./sl-lanes.js";
import { uiModel, MASS_TEFF, SPEEDS, PRESETS, GALLERY_TITLE, PIN_TITLE } from "./sl-ui.js";
import { ZONES, cardComplete, FRAME_WORDS, TICKET, logPos, LOGCLOCK, COMPARE_TEXT } from "./sl-compare.js";
import { XRPanel, XRP, panelInputAt, PANEL_SPAWN } from "./sl-xrpanel.js";
import { temperatureToSRGB } from "../night-sky/ns-astro.js";
import { createStellarAudio } from "./sl-audio.js";

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const manual = q.get("manual") === "1";   // test hook: deterministic clock for headless software GL
const statusEl = $("slStatus");
const fail = (msg) => { if (statusEl) { statusEl.hidden = false; statusEl.textContent = msg; } };

const canvas = $("slCanvas");
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance", preserveDrawingBuffer: q.has("shot") });
} catch (e) { fail("This device could not start 3D graphics (WebGL). Try another browser."); throw e; }
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local-floor"); renderer.xr.setFramebufferScaleFactor(1.0);
renderer.setClearColor(0x050a1e, 0);   // the navy to violet wash of the style-B frames is the page background (sl.css); the headset clears its own
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(48, 1, 0.05, 6000);   // far 6000 m: a 97 m star pushed back by its radius still fits (far side under 200 m)
const world = new THREE.Group(); scene.add(world);   // XR scales and places this group; desktop leaves it at identity
const calm0 = q.get("calm") === "1" || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
const uni = {
  uFlowT: { value: 0 }, uBoilT: { value: 0 }, uBoil: { value: calm0 ? 0 : 1 }, uBoilGain: { value: 1 }, uCamLocal: { value: new THREE.Vector3(0, 0, 1) }, uCosElev: { value: 1 },
  uBreathT: { value: 0 }, uBreath: { value: calm0 ? 0 : 1 },
};
const scenes = new Scenes(THREE, uni);
const bg = scenes.background(); world.add(bg.root);
const life = new LifeWorld(THREE, uni, scenes);   // the whole life: one world, never swapped between stages
life.locked = true;   // Dimitry (Dec 2026): three locked scale regimes, no auto-zoom inside one, and no floating text over the model (it is all on the panel)

// help level (teaching spec T6): 0 by default; ?help=1 or ?help=2 (level 2 only from the URL, e.g. a QR code); ?lock=1 locks it
const helpQ = Math.max(0, Math.min(2, parseInt(q.get("help") || "0", 10) || 0));
// tier (teaching spec 8): ?tier=1 (more support: help level 1, highlighted H-R zones, two choices, the sentence frame), 2 (default) or 3
const tierQ = [1, 2, 3].includes(+q.get("tier")) ? +q.get("tier") : 2;
let flow = null, tracks = null;

// ---------------- hub: the gallery as LIFE LANES (Leo, round 3). Five lanes, 0.2 to 40 Suns, on one curved shelf: our own 3D
// star spheres (life.tileStar) and the journey's shells, quill arrows between the stages, text with a glow and no cards. Hover or
// point to bring a lane forward; click, tap or pinch it to fly into its first star and play that life (sl-lanes.js). ----------------
const hub = new THREE.Group(); world.add(hub);
const lanes = new Lanes(THREE, life, uni); hub.add(lanes.root); lanes.onPlay = (m) => act("mass:" + m);
const hubTitle = scenes.label(GALLERY_TITLE, { size: 3.2 }); hubTitle.position.set(0, 12, 0); hub.add(hubTitle);
const lanesLive = () => !!flow && flow.st.screen === "hub" && flow.st.hubStep === "pick";

// ---------------- scale bar (3D, same scale as the scene) ----------------
const sbar = new THREE.Group(); world.add(sbar);
const sbarLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.5, 0, 0), new THREE.Vector3(0.5, 0, 0), new THREE.Vector3(0.5, 0.5, 0), new THREE.Vector3(0.5, -0.5, 0)]), new THREE.LineBasicMaterial({ color: 0xE6E9F8, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }));
const sbarTick = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.5, 0.5, 0), new THREE.Vector3(-0.5, -0.5, 0)]), sbarLine.material);
sbarLine.renderOrder = sbarTick.renderOrder = 41; sbarLine.frustumCulled = sbarTick.frustumCulled = false;
const sbarBody = new THREE.Group(); sbarBody.add(sbarLine, sbarTick); sbar.add(sbarBody);
const sbarLab = scenes.label("", { size: 1.4, plate: false, color: "#E6E9F8" }); sbar.add(sbarLab);
sbarLab.userData.clamp = true; sbarLab.userData.moveGroup = sbar;   // on screen the whole bar steps out from under a card, with its label

// ---------------- camera: drag to look (orbit), wheel or pinch to move closer ----------------
const D2R = Math.PI / 180;
const view = { yaw: 14 * D2R, pitch: 16 * D2R, zoom: 1 };
const ptrs = new Map(); let pinch0 = 0, zoom0 = 1, dragMoved = false, down0 = null;
canvas.style.touchAction = "none";
function rayAt(x, y) { const r = canvas.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((x - r.left) / r.width * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera); return ray.ray; }
canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); down0 = [e.clientX, e.clientY]; dragMoved = false; if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); zoom0 = view.zoom; } });
canvas.addEventListener("pointermove", (e) => {
  const p = ptrs.get(e.pointerId);
  if (!p) { if (lanesLive() && e.pointerType !== "touch") { const rr = rayAt(e.clientX, e.clientY); const h = lanes.pick(rr.origin, rr.direction); lanes.hover = h; canvas.style.cursor = h >= 0 ? "pointer" : ""; } return; }
  if (down0 && Math.hypot(e.clientX - down0[0], e.clientY - down0[1]) > 6) dragMoved = true;
  if (flow && flow.st.screen === "hub") { p[0] = e.clientX; p[1] = e.clientY; return; }   // the shelf faces you: dragging never orbits it
  if (ptrs.size === 1 && dragMoved) { view.yaw -= (e.clientX - p[0]) * 0.006; view.pitch = Math.max(-1.35, Math.min(1.35, view.pitch + (e.clientY - p[1]) * 0.006)); }
  p[0] = e.clientX; p[1] = e.clientY;
  if (ptrs.size === 2) { const [a, b] = [...ptrs.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch0 > 0) view.zoom = Math.max(0.45, Math.min(2.2, zoom0 * pinch0 / d)); }
});
const pup = (e) => { const was = ptrs.has(e.pointerId); ptrs.delete(e.pointerId); pinch0 = 0; if (was && !dragMoved && e.type === "pointerup") tapScene(e.clientX, e.clientY, e.pointerType); };
canvas.addEventListener("pointerup", pup); canvas.addEventListener("pointercancel", pup);
canvas.addEventListener("pointerleave", () => { if (lanes.hover >= 0) { lanes.hover = -1; canvas.style.cursor = ""; } });
// keyboard: up and down focus a lane (its stage names show), Enter or Space plays it
addEventListener("keydown", (e) => { if (!lanesLive() || renderer.xr.isPresenting) return; const t = e.target; if (t && t !== document.body && t !== canvas) return;
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { lanes.focus = Math.max(0, Math.min(4, (lanes.focus < 0 ? (e.key === "ArrowDown" ? -1 : 5) : lanes.focus) + (e.key === "ArrowDown" ? 1 : -1))); e.preventDefault(); }
  else if ((e.key === "Enter" || e.key === " ") && lanes.focus >= 0) { lanes.play(lanes.focus); e.preventDefault(); } });
canvas.addEventListener("wheel", (e) => { e.preventDefault(); view.zoom = Math.max(0.45, Math.min(2.2, view.zoom * Math.exp(e.deltaY * 0.001))); }, { passive: false });
const ray = new THREE.Raycaster();
function tapScene(x, y, type) {   // hub: click anywhere in a lane to play that life; touch (Leo round 4): the first tap shows its names, the second plays
  if (!lanesLive()) return; const rr = rayAt(x, y); const i = lanes.pick(rr.origin, rr.direction);
  if (i < 0) { lanes.focus = -1; return; }
  if ((layout.phone || type === "touch") && lanes.focus !== i) { lanes.focus = i; return; }
  lanes.play(i);
}

// ---------------- page layout: keep the scene centred in the part of the screen the cards leave free ----------------
let layout = { w: 1, h: 1, phone: false };
function resize() {
  const w = window.innerWidth, h = window.innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h;
  const phone = w < 700; layout = { w, h, phone }; camera.fov = phone ? 64 : 46;
  // phone: the H-R card moves into the bottom sheet so it never covers the star; desktop: it floats bottom left
  const card = document.querySelector(".sl-hrcard"), sheet = $("slPanel");
  if (card && sheet) { if (phone && card.parentNode !== sheet) sheet.insertBefore(card, sheet.firstChild); else if (!phone && card.parentNode === sheet) document.body.insertBefore(card, sheet); }
  const dock = $("slDock"); if (dock && sheet) { if (phone && dock.parentNode !== sheet) sheet.insertBefore(dock, sheet.firstChild); else if (!phone && dock.parentNode === sheet) document.body.insertBefore(dock, sheet); }
  const panel = $("slPanel"); const pr = panel ? panel.getBoundingClientRect() : null;
  const cr = card && !phone ? card.getBoundingClientRect() : null; layout.panel = pr; layout.card = cr && cr.width ? cr : null; layout.off = null;
  if (!phone && pr && pr.width) { const free = w - pr.width - 24; const ox = (w - free) / 2; camera.setViewOffset(w, h, ox, 0, w, h); layout.off0 = [ox, 0]; }
  else if (phone && pr && pr.height) { const top = $("slTop") ? $("slTop").getBoundingClientRect().bottom : 0; const free = Math.max(h * 0.32, pr.top - top); const oy = (h - free) / 2 - top; camera.setViewOffset(w, h, 0, Math.max(0, oy), w, h); layout.off0 = [0, Math.max(0, oy)]; layout.free = { top, bottom: top + free }; }
  else { camera.clearViewOffset(); layout.off0 = [0, 0]; }
  layout.offKey = null;
  camera.updateProjectionMatrix(); hrDirty = true;
  // round 3 (the flaky scale bar under the H-R card): a resize used to leave the plain free-view offset until the next frame, so
  // anything drawn or measured in between saw the scene shifted. Put the current scene's own offset back at once.
  if (!renderer.xr.isPresenting) sceneRegion(cur);
}
addEventListener("resize", () => resize());
{ const tg = $("slHRToggle"), cardEl = document.querySelector(".sl-hrcard"); if (tg && cardEl) tg.addEventListener("click", () => { const open = !cardEl.classList.contains("open"); cardEl.classList.toggle("open", open); tg.setAttribute("aria-expanded", String(open)); resize(); hrDirty = true; }); }

// ---------------- the H-R card (page) ----------------
const hrCanvas = $("slHR"); const hrG = hrCanvas ? hrCanvas.getContext("2d") : null; let hrDirty = true, hrKey = "";
function sizeHR() { if (!hrCanvas) return; const r = hrCanvas.getBoundingClientRect(); const dpr = Math.min(2, window.devicePixelRatio || 1); const W = Math.max(200, Math.round(r.width * dpr)), H = Math.max(160, Math.round(r.height * dpr)); if (hrCanvas.width !== W || hrCanvas.height !== H) { hrCanvas.width = W; hrCanvas.height = H; } return dpr; }
function hrModel(v) {
  const st = flow.st; const m = { help: st.help, ghosts: st.ghosts.slice(), pins: st.pins, view: "normal", title: "H-R diagram" };
  if (st.screen === "hub") { m.title = st.hubStep === "pins" || st.hubStep === "ready" ? "H-R diagram: your guess pins" : "H-R diagram"; if (st.tier === 1 && st.hubStep === "pins") m.zones = ZONES; return m; }
  if (st.screen === "compare") { const C = flow.cmp; m.title = "H-R diagram: two stars"; if (C.c.step === "run" || C.c.step === "done") { m.trail = []; m.dots = [];
      for (const mm of C.sorted()) { const s = C.starAt(mm); const tr = tracks[mm]; m.trail.push({ pts: tr.rows.filter((r) => r.eep >= tr.zams.eep && r.eep <= s.row.eep).map((r) => ({ logT: r.logT, logL: r.logL })).concat([{ logT: s.row.logT, logL: s.row.logL }]) }); m.dots.push({ logT: s.row.logT, logL: s.row.logL, label: MASS_LABEL[mm] }); } }
    return m; }
  if (st.screen !== "stage") return m;
  m.view = v.view; m.trail = v.trail; m.dot = v.dot; m.noDot = v.noDot; m.fork = v.fork; m.today = v.today; m.predictedLabel = v.predictedLabel; m.live = st.phase === "play";
  if (v.stage && v.stage.ghostSun && !st.ghosts.some((g) => g.mass === "1")) m.ghosts.push({ mass: "1", label: "1 Sun", pts: flow.trailFor("1", 1e9, true).pts });
  return m;
}
if (hrCanvas) hrCanvas.addEventListener("click", (e) => {
  if (!flow || flow.st.screen !== "hub" || flow.st.hubStep !== "pins") return;
  const r = hrCanvas.getBoundingClientRect(); const dpr = hrCanvas.width / r.width; const rect = plotRect(hrCanvas.width, hrCanvas.height, dpr);
  const x = (e.clientX - r.left) * dpr, y = (e.clientY - r.top) * dpr; if (x < rect.x || x > rect.x + rect.w || y < rect.y || y > rect.y + rect.h) return;
  flow.addPin(fromXY(VIEWS.normal, rect, x, y)); hrDirty = true; uiDirty = true;
});

// ---------------- page UI (DOM) ----------------
let uiDirty = true, uiKey = ""; const transient = { zoom: null, zoomUntil: 0, skip: null, skipUntil: 0 };
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
function renderUI(M) {
  const key = JSON.stringify(M); if (key === uiKey) return; uiKey = key;
  renderSheet(M.sheet);
  $("slKicker").textContent = M.kicker || ""; $("slTitle").textContent = M.title || "";
  const cards = M.cards || []; $("slCaption").innerHTML = cards.length ? `<p>${esc(cards[M.cardIdx || 0])}</p>` + (M.readAloud && window.speechSynthesis ? `<button type="button" class="sl-link sl-read" data-act="readAloud">Read aloud</button>` : "") + (cards.length > 1 ? `<div class="sl-cardnav"><span>Card ${M.cardIdx + 1} of ${cards.length}</span><button type="button" data-act="card-" ${M.cardIdx ? "" : "disabled"}>Previous</button><button type="button" data-act="card+" ${M.cardIdx < cards.length - 1 ? "" : "disabled"}>Next card</button></div>` : "") : "";
  let qh = "";
  // the pin prompt (and the Tier 1 zone hint) come before the mass tiles, so on phone they sit above the fold
  if (M.pinPrompt) qh += `<p class="sl-pinprompt">${esc(M.pinPrompt)}</p>`;
  if (M.pinChip) qh += `<div class="sl-chip sl-pinchip">${esc(M.pinChip)}</div>`;
  if (M.masses) qh += `<div class="sl-masses">${M.masses.map((m) => `<button type="button" class="sl-mass${m.on ? " on" : ""}" data-act="${m.act || "mass:" + m.id}" aria-pressed="${m.on}"><span class="dot" style="--c:${m.css}"></span><span class="nm">${esc(m.label)}${m.fate ? `<small>${esc(m.fate)}</small>` : ""}</span>${m.done ? ' <span class="done">watched</span>' : ""}</button>`).join("")}</div>`;
  if (M.question) {
    const Q = M.question; qh += `<div class="sl-q">${Q.head ? `<p class="sl-qhead">${esc(Q.head)}</p>` : ""}<p class="sl-qtext">${esc(Q.text)}</p>`;
    if (Q.kind === "massMeter") qh += `<label class="sl-meter">Your guess: <output id="slMeterOut">${Q.value.toFixed(1)} Suns</output><input type="range" id="slMeter" min="${Q.min}" max="${Q.max}" step="0.1" value="${Q.value}"></label><button type="button" class="sl-btn primary" data-act="meter:${Q.i}">Lock in my prediction</button>`;
    else qh += `<div class="sl-choices">${Q.choices.map((c) => `<button type="button" class="sl-choice${c.picked ? " on" : ""}" data-act="${c.act ? esc(c.act) : (Q.key === "H-End" ? "end:" : "choice:" + Q.i + ":") + esc(c.label)}">${esc(c.label)}</button>`).join("")}</div>`;
    qh += `</div>`;
  }
  for (const r of M.reveal || []) qh += `<div class="sl-reveal">${r.q ? `<p class="sl-rq">${esc(r.q)}</p>` : ""}<div><span>You picked</span> ${esc(r.picked)}</div><div><span>The model</span> ${esc(r.model)}${r.extra ? ". " + esc(r.extra) : ""}</div>${r.optionalKey && !r.optional ? `<button type="button" class="sl-link" data-act="optional:${r.optionalKey}">Want to know why?</button>` : ""}${r.optional ? `<div class="sl-opt">${esc(r.optional)}</div>` : ""}</div>`;
  $("slQuestion").innerHTML = qh;
  const docked = (M.widgets || []).filter((w) => w.kind === "logclock");   // the COMPARE clock sits at the bottom of the view (above the fold on phone)
  $("slWidgets").innerHTML = (M.widgets || []).filter((w) => w.kind !== "logclock").map(widgetHTML).join("");
  const dock = $("slDock"); if (dock) { dock.innerHTML = docked.map(widgetHTML).join(""); dock.hidden = !docked.length; }
  $("slReadouts").innerHTML = (M.readouts || []).map(([k, v]) => `<div class="sl-ro"><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("");
  $("slChips").innerHTML = scaleHTML(M.scale) + (M.chips || []).map((c) => `<div class="sl-chip">${esc(c)}</div>`).join("");
  $("slCredit").textContent = M.credit || ""; $("slCredit").hidden = !M.credit;
  // the controls (with the timeline) are rebuilt only when they change, so a drag on the scrub bar is never interrupted
  const tlk = M.timeline ? { ...M.timeline, T: 0 } : null; const ck = JSON.stringify([tlk, M.toggles, M.buttons]);
  if (ck !== ctlKey) { ctlKey = ck; $("slControls").innerHTML = timelineHTML(M.timeline) + (M.toggles || []).map((t) => `<button type="button" class="sl-btn toggle${t.on ? " on" : ""}" data-act="${t.id}" aria-pressed="${t.on}">${esc(t.label)}</button>`).join("") +
    (M.buttons || []).map((b) => `<button type="button" class="sl-btn${b.primary ? " primary" : ""}" data-act="${b.id}" ${b.hold ? 'data-hold="1"' : ""} ${b.disabled ? "disabled" : ""}>${esc(b.label)}</button>`).join("");
    const lf = $("slLife"); if (lf) { lf.addEventListener("input", () => act("scrub:" + (+lf.value / 1000))); lf.addEventListener("pointerdown", () => { scrubbing = true; }); const up = () => { scrubbing = false; }; lf.addEventListener("pointerup", up); lf.addEventListener("pointercancel", up); lf.addEventListener("change", up); } }
  { const lf = $("slLife"); if (lf && M.timeline && !scrubbing) lf.value = String(Math.round(1000 * M.timeline.T / M.timeline.span)); }
  const meter = $("slMeter"); if (meter) meter.addEventListener("input", () => { $("slMeterOut").textContent = (+meter.value).toFixed(1) + " Suns"; flow.st.massGuess[flow.stage().id] = +meter.value; });
  const tb = $("slTimebar"); if (tb) tb.addEventListener("input", () => { flow.st.timebar = +tb.value; hrDirty = true; });
  resizeSoon();
}
/** The scale card: the locked regime, the true size and the notes that used to float over the model. */
function scaleHTML(S) { if (!S || !S.head) return ""; return `<div class="sl-scale" data-regime="${esc(S.regime || "")}"><b>${esc(S.head)}</b>${S.size ? `<span>${esc(S.size)}</span>` : ""}${(S.notes || []).map((n) => `<span class="sl-scale-note">${esc(n)}</span>`).join("")}</div>`; }
/** The life timeline: one scrub bar for the whole life, stage ticks along it, not to scale in time (teaching spec T10). */
let scrubbing = false, ctlKey = "";
function timelineHTML(tl) {
  if (!tl) return "";
  const n = tl.span, pos = Math.round(1000 * tl.T / n);
  const ticks = tl.stages.map((name, i) => `<span class="tl-tick${i === tl.si ? " on" : ""}" style="left:${(100 * i / n).toFixed(2)}%" title="${esc(name)}"></span>`).join("");
  return `<div class="sl-life"><label for="slLife" class="tl-lab">Life timeline <span>stages, not to scale in time</span></label><div class="tl-track">${ticks}<input type="range" id="slLife" min="0" max="1000" step="1" value="${pos}" aria-label="Scrub through the star's life" ${tl.locked ? "disabled" : ""}></div></div>`;
}
function widgetHTML(w) {
  if (w.kind === "logclock") return `<div class="sl-logclock"><div class="sl-wtitle">Age <span class="lc-sub">log clock: each notch is 10 times longer</span></div><div class="lc-track">${Array.from({ length: w.y1 - w.y0 + 1 }, (_, i) => `<span class="lc-notch" style="left:${(100 * i / (w.y1 - w.y0)).toFixed(2)}%"></span>`).join("")}${w.ticks.map((k) => `<span class="lc-tick" style="left:${(100 * k.p).toFixed(2)}%" title="${esc(k.label)}"></span>`).join("")}${w.stars.map((s, i) => `<span class="lc-star" style="left:${(100 * s.p).toFixed(2)}%;--c:${temperatureCss(s.teff)};--row:${i}"></span>${s.life != null ? `<span class="lc-life" style="left:${(100 * s.life).toFixed(2)}%;--row:${i}"></span>` : ""}`).join("")}</div><div class="lc-ends"><span>100,000 years</span><span>10 trillion years</span></div><div class="lc-keys">${w.ticks.map((k) => `<span><i class="lc-tick-key"></i>${esc(k.label)}</span>`).join("")}${w.stars.map((s) => `<span><i class="lc-star-key" style="--c:${temperatureCss(s.teff)}"></i>${esc(s.label)}${s.life != null ? ": main sequence " + esc(s.lifeLabel) + ", fusion ends " + esc(s.endLabel) : ""}</span>`).join("")}</div></div>`;
  if (w.kind === "readoff") return `<div class="sl-readoff"><div class="sl-wtitle">Read off the model</div><table><thead><tr><th>Mass</th><th>Age</th><th>Color</th><th>End</th></tr></thead><tbody>${w.rows.map((r) => `<tr class="r1"><th scope="rowgroup" rowspan="2">${esc(r.label)}</th><td>Main sequence (hydrogen in the core): ${esc(r.life)}</td><td rowspan="2">${esc(r.color)}</td><td rowspan="2">${esc(r.end)}</td></tr><tr class="r2"><td>Fusion ends: ${esc(r.fusionEnd)}</td></tr>`).join("")}</tbody></table></div>`;
  if (w.kind === "timebar") return `<label class="sl-timebar">${esc(w.label)}<input type="range" id="slTimebar" min="0" max="1" step="0.005" value="${w.value}"><span class="ends"><span>Giant peak</span><span>Now</span></span></label>`;
  if (w.kind === "onion") return `<div class="sl-onion"><div class="sl-wtitle">Each fuel lasts shorter than the last</div>${w.layers.map(([n, time], i) => `<div class="row${w.progress * w.layers.length > i ? " on" : ""}"><span class="sw" style="--c:${ONION_CSS[n] || "#AACDFF"}"></span><span>${esc(n)}</span><b>${esc(time)}</b></div>`).join("")}<div class="src">Times for a 15 Sun star: ${esc(w.source || "")}</div></div>`;
  if (w.kind === "bars") return `<div class="sl-bars"><div class="sl-wtitle">${esc(cap(w.label || "each fuel lasts shorter than the last"))}</div>${["hydrogen", "helium", "carbon", "neon", "oxygen", "silicon"].map((n, i) => `<div class="barrow${w.progress * 6 > i ? " on" : ""}"><span>${n}</span><div class="bar" style="width:${Math.round(100 * Math.pow(0.55, i))}%;--c:${ONION_CSS[n]}"></div></div>`).join("")}<div class="src">Bars show order only, not real lengths.</div>${w.level2 ? `<div class="src">${esc(w.level2)}</div>` : ""}</div>`;
  if (w.kind === "speedBar") { const rows = [["Car on a highway", 0.03, "about 0.03 km/s"], ["Jet airliner", 0.25, "about 0.25 km/s"], ["Supernova debris", 10000, "about 10,000 km/s"]];
    return `<div class="sl-speed"><div class="sl-wtitle">How fast is the debris?</div>${rows.map(([n, v, t]) => `<div class="barrow"><span>${n}</span><div class="bar" style="width:${Math.round(100 * (Math.log10(v) + 2.2) / 6.2)}%"></div><b>${t}</b></div>`).join("")}<div class="src">Log scale: each step is 10 times faster. The debris is about 40,000 times faster than a jet.</div></div>`; }
  if (w.kind === "coolclock") { const pct = (x) => Math.max(0, Math.min(100, 100 * x / w.max)).toFixed(2); return `<div class="sl-cool"><div class="sl-wtitle">Cooling clock${w.predicted ? " (predicted)" : ""}</div><div class="track"><div class="fill" style="width:${pct(w.age)}%"></div><div class="tick" style="left:${pct(13.8e9)}%"></div></div><div class="ends"><span>Star's age: ${esc(fmtYears(w.age))}</span><span>Tick: the universe today, 13.8 billion years</span></div></div>`; }
  if (w.kind === "card2") return `<details class="sl-card2"><summary>${esc(w.title || "More")}</summary>${(w.lines || []).map((l) => `<p>${esc(l)}</p>`).join("")}${w.extra ? `<p>${esc(w.extra)}</p>` : ""}</details>`;
  return "";
}
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------------- the Mass Card and the exit ticket: a full page sheet (also the printed page) ----------------
const sheetEl = document.getElementById("slSheet"); let sheetKey = "";
function renderSheet(sh) {
  if (!sheetEl) return; document.body.classList.toggle("sl-has-sheet", !!sh);
  if (!sh) { if (sheetKey) { sheetEl.hidden = true; sheetEl.innerHTML = ""; sheetKey = ""; } return; }
  const k = JSON.stringify(sh); if (k === sheetKey) return; sheetKey = k;
  const focus = document.activeElement && sheetEl.contains(document.activeElement) ? { id: document.activeElement.id, s: document.activeElement.selectionStart, e: document.activeElement.selectionEnd } : null;
  sheetEl.hidden = false; sheetEl.innerHTML = sh.kind === "card" ? cardHTML(sh) : ticketHTML();
  if (focus && focus.id) { const el = document.getElementById(focus.id); if (el) { el.focus(); try { if (focus.s != null) el.setSelectionRange(focus.s, focus.e); } catch (e) { /* selects have no caret */ } } }
}
function sel(id, opts, val, label) { return `<select id="${id}" data-card="${id}" aria-label="${esc(label)}"><option value="">Choose</option>${opts.map((o) => `<option${o === val ? " selected" : ""}>${esc(o)}</option>`).join("")}</select>`; }
function cardHTML(sh) {
  const card = flow.st.card;
  const rows = sh.rows.map((r) => { const v = card.rows[r.mass]; return `<tr class="${r.core ? "core" : ""}"><th scope="row"><span class="dot" style="--c:${temperatureCss(MASS_TEFF[r.mass])}"></span>${esc(r.label)}${r.core ? ' <span class="req">core</span>' : ""}${r.run ? "" : ' <span class="norun">not run yet</span>'}</th>
    <td data-l="Lifetime">${sel(`c-${r.mass}-life`, sh.options.life, v.life, r.label + " lifetime")}</td><td data-l="Color">${sel(`c-${r.mass}-color`, sh.options.color, v.color, r.label + " color")}</td><td data-l="End state">${sel(`c-${r.mass}-end`, sh.options.end, v.end, r.label + " end state")}</td></tr>`; }).join("");
  const sentence = sh.tier === 1
    ? `<p class="frame"><b>Sentence frame:</b> ${esc(sh.frame)}</p><div class="fill">The <input id="c-frame-0" data-card="frame:0" list="slW0" value="${esc(card.frame[0])}" aria-label="first blank" placeholder="___"> the mass, the <input id="c-frame-1" data-card="frame:1" list="slW1" value="${esc(card.frame[1])}" aria-label="second blank" placeholder="___"> the life, because <input id="c-frame-2" class="wide" data-card="frame:2" value="${esc(card.frame[2])}" aria-label="because" placeholder="___">.</div><datalist id="slW0">${sh.frameWords[0].map((w) => `<option value="${w}">`).join("")}</datalist><datalist id="slW1">${sh.frameWords[1].map((w) => `<option value="${w}">`).join("")}</datalist>`
    : `<div class="fill">Mass decides <input id="c-decides" class="wide" data-card="sentence:decides" value="${esc(card.decides)}" aria-label="Mass decides" placeholder="___"> because <input id="c-because" class="wide" data-card="sentence:because" value="${esc(card.because)}" aria-label="because" placeholder="___">.</div>`;
  return `<div class="sl-sheet-in"><header><h2>Mass Card</h2><div class="sheet-btns"><button type="button" class="sl-btn" data-act="print">Print or save as PDF</button><button type="button" class="sl-btn" data-act="hub">Close</button></div></header><p class="cardline">${esc(COMPARE_TEXT.card)}</p>
    <table class="mc"><thead><tr><th>Starting mass</th><th>Lifetime (main sequence)</th><th>Color</th><th>End state</th></tr></thead><tbody>${rows}</tbody></table>
    <div class="sentence">${sentence}</div><p class="printline">${esc(sh.sentence)}</p>
    <p class="status ${sh.complete ? "ok" : ""}" aria-live="polite">${sh.complete ? "Card complete." : "Complete when 1, 15 and 40 plus a third mass are filled and the sentence has both blanks filled."}</p>
    <p class="note">Nothing is saved or sent. Print the card or save it as a PDF.</p></div>`;
}
function starSVG(teff, r, x, y, sticker) { const c = temperatureCss(teff); return `<circle cx="${x}" cy="${y}" r="${r * 1.6}" fill="${c}" opacity="0.18"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="#222" stroke-width="1"/>${sticker ? `<rect x="${x + r * 0.5}" y="${y - r - 12}" width="34" height="16" rx="4" fill="#fff" stroke="#333"/><text x="${x + r * 0.5 + 17}" y="${y - r}" font-size="11" text-anchor="middle" fill="#222">Sun</text>` : ""}`; }
function ticketHTML() {
  const T = TICKET; const tm = { "0.2": [MASS_TEFF["0.2"], 9], "1": [MASS_TEFF["1"], 16], "15": [MASS_TEFF["15"], 30] };
  const SX = [330, 450, 590], SY = 80;   // stars spaced well apart; each arrow runs all the way to its star's edge
  const top = `<svg viewBox="0 0 680 150" role="img" aria-label="A dark cloud with arrows to three stars: A 0.2 Suns, B 1 Sun, C 15 Suns"><defs><marker id="ar" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8z" fill="#333"/></marker></defs>
    <ellipse cx="90" cy="80" rx="75" ry="52" fill="#2a2633"/><ellipse cx="70" cy="65" rx="40" ry="28" fill="#3a3445"/>
    ${T.stars.map((s, i) => { const [teff, r] = tm[s.mass]; const x = SX[i], y = SY; const ang = Math.atan2(y - 80, x - 168); const ex = x - Math.cos(ang) * (r + 5), ey = y - Math.sin(ang) * (r + 5);
      return `<path d="M168 80 Q ${(168 + ex) / 2} ${80 + (i - 1) * 34} ${ex.toFixed(1)} ${ey.toFixed(1)}" fill="none" stroke="#333" stroke-width="2" marker-end="url(#ar)"/>` + starSVG(teff, r, x, y, s.mass === "1") + `<text x="${x}" y="${y + 52}" font-size="15" font-weight="700" text-anchor="middle" fill="#111">${s.label} <tspan font-weight="500">${esc(s.note)}</tspan></text>`; }).join("")}</svg>`;
  const notches = Array.from({ length: LOGCLOCK.y1 - LOGCLOCK.y0 + 1 }, (_, i) => i);
  const bars = T.stars.map((s, i) => `<g transform="translate(40 ${14 + i * 34})"><text x="-26" y="16" font-size="14" font-weight="700" fill="#111">${s.label}</text><rect x="0" y="2" width="520" height="18" fill="#fff" stroke="#333"/>${notches.map((n) => `<line x1="${520 * n / (notches.length - 1)}" y1="0" x2="${520 * n / (notches.length - 1)}" y2="22" stroke="#666"/>`).join("")}</g>`).join("");
  const clock = `<svg viewBox="0 0 600 150" role="img" aria-label="Three empty bars on a log clock from 100,000 years to 10 trillion years">${bars}<text x="40" y="126" font-size="12" fill="#222">100,000 years</text><text x="560" y="126" font-size="12" text-anchor="end" fill="#222">10 trillion years</text><text x="300" y="144" font-size="12" text-anchor="middle" fill="#444">each notch is 10 times longer</text></svg>`;
  const hr = `<p class="hrkey">Mark an X for A, B and C.</p><svg viewBox="0 0 300 200" role="img" aria-label="An empty mini H-R diagram"><rect x="40" y="10" width="240" height="160" fill="#fff" stroke="#333"/><text x="40" y="188" font-size="11" fill="#444">Hotter</text><text x="280" y="188" font-size="11" text-anchor="end" fill="#444">Cooler</text><text x="14" y="90" font-size="11" fill="#444" transform="rotate(-90 14 90)" text-anchor="middle">Brighter</text></svg>`;
  // the stars are repeated beside the endings, so the matching lines stay in one picture
  const left = T.stars.map((s, i) => { const [teff, r] = tm[s.mass]; const y = 40 + i * 70; const rr = Math.min(r, 20); return starSVG(teff, rr, 60, y, false) + `<text x="${96}" y="${y + 5}" font-size="14" font-weight="700" fill="#111">${s.label} <tspan font-weight="500">${esc(s.note)}</tspan></text>`; }).join("");
  const burst = `<g transform="translate(430 0)"><circle cx="70" cy="45" r="30" fill="#ffb46b" opacity="0.3"/><circle cx="70" cy="45" r="16" fill="#fff6e8" stroke="#333"/>${[0, 1, 2, 3, 4, 5].map((k) => `<path d="M70 45 L${(70 + 40 * Math.cos(k * 1.05)).toFixed(1)} ${(45 + 34 * Math.sin(k * 1.05)).toFixed(1)}" stroke="#d58a3a" stroke-width="3"/>`).join("")}<circle cx="70" cy="45" r="34" fill="none" stroke="#c05a5a" stroke-dasharray="4 3"/></g>`;
  const wd = `<g transform="translate(450 90)"><circle cx="30" cy="30" r="12" fill="#f4f7ff" stroke="#333"/><circle cx="76" cy="30" r="12" fill="#3a78c8" stroke="#333"/><text x="76" y="58" font-size="11" text-anchor="middle" fill="#444">Earth</text></g>`;
  const city = `<g transform="translate(450 160)">${[0, 1, 2, 3, 4, 5, 6].map((k) => `<rect x="${k * 16}" y="${50 - (14 + (k * 37) % 30)}" width="12" height="${14 + (k * 37) % 30}" fill="#556"/>`).join("")}<circle cx="56" cy="8" r="8" fill="#eef4ff" stroke="#333"/></g>`;
  const ends = `<svg viewBox="0 0 640 220" role="img" aria-label="Stars A, B and C on the left, three endings in mixed order on the right">${left}${burst}${wd}${city}${[45, 120, 190].map((y) => `<circle cx="420" cy="${y}" r="4" fill="#333"/>`).join("")}${[40, 110, 180].map((y) => `<circle cx="210" cy="${y}" r="4" fill="#333"/>`).join("")}</svg>`;
  return `<div class="sl-sheet-in ticket"><header><h2>${esc(T.title)}</h2><div class="sheet-btns"><button type="button" class="sl-btn" data-act="print">Print</button><button type="button" class="sl-btn" data-act="hub">Close</button></div></header>
    <p class="nameline">Name ______________________</p>
    <section><h3>1</h3>${top}</section>
    <section><h3>2</h3><p>${esc(T.clock)}</p>${clock}<p>${esc(T.hr)}</p>${hr}</section>
    <section><h3>3</h3><p>${esc(T.ends)}</p>${ends}</section>
    <section><h3>4</h3><p class="bigline">${esc(T.line)} ______________________________</p><p class="bank">Word bank: ${T.bank.map((b) => `<span>${esc(b)}</span>`).join("")}</p></section>
    <section class="confusing"><h3>5</h3><p>${esc(T.last)}</p><div class="box"></div></section>
    <p class="note noprint">Pictures are a draft for Leo to finish.</p></div>`;
}
if (sheetEl) {
  const onCard = (e) => { const el = e.target.closest && e.target.closest("[data-card]"); if (!el || !flow) return; const id = el.dataset.card;
    if (id.startsWith("c-")) { const [, m, f] = id.split("-"); flow.setCard(m, f, el.value); } else { const [a, b] = id.split(":"); flow.setCard(a, b, el.value); }
    uiDirty = true; };
  sheetEl.addEventListener("input", onCard); sheetEl.addEventListener("change", onCard);
}
const ONION_CSS = Object.fromEntries(ONION);
let resizeT = 0; function resizeSoon() { clearTimeout(resizeT); resizeT = setTimeout(resize, 30); }
document.addEventListener("click", (e) => { const b = e.target.closest && e.target.closest("[data-act]"); if (!b || b.disabled || b.dataset.hold) return; act(b.dataset.act); });
document.addEventListener("pointerdown", (e) => { const b = e.target.closest && e.target.closest("[data-hold]"); if (b && flow) { flow.st.peek = true; const off = () => { flow.st.peek = false; removeEventListener("pointerup", off); removeEventListener("pointercancel", off); }; addEventListener("pointerup", off); addEventListener("pointercancel", off); } });
addEventListener("keydown", (e) => { if (!flow || (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) return; if (e.key === "ArrowRight") act("next"); if (e.key === "ArrowLeft") act("prev"); if (e.key === " " && !(e.target && e.target.closest && e.target.closest("button"))) { e.preventDefault(); act("play"); } });

function act(id) {
  if (!flow) return; const st = flow.st; const [k, a, b] = id.split(":"); const rest = id.slice(id.indexOf(":") + 1);
  if (mpLock.on && MP_TIMELINE.test(k)) { mpSay(); return; }   // Class Session: the teacher drives the timeline; predictions stay open
  if (k === "readAloud") { const p = document.querySelector("#slCaption p"); if (p && window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance(p.textContent)); } return; }
  if (k === "mass") { flow.pickMass(a); if (!st.predict) return act("start"); }   // the gallery: a preset plays at once, no further clicks
  else if (k === "predict") flow.setPredict(!st.predict);
  else if (k === "end") flow.answerHub(rest);
  else if (k === "pinUndo") flow.undoPin();
  else if (k === "start") { if (flow.start()) { if (st.skipped && st.stages[0].id !== "F4") { transient.skip = `Skipping about ${fmtYears(atEEP(tracks[st.mass], 202).age)} of formation.`; transient.skipUntil = clock + 4; } onStageChange(); } }
  else if (k === "choice") flow.commit(+a, id.split(":").slice(2).join(":"));
  else if (k === "meter") flow.commit(+a, st.massGuess[flow.stage().id] != null ? st.massGuess[flow.stage().id] : (flow.pending().a.min + flow.pending().a.max) / 2);
  else if (/^(play|restart|speed|finish|scrub)$/.test(k) && st.screen !== "stage") { /* timeline controls only */ }
  else if (k === "play") { if (st.phase === "play") st.playing = !st.playing; }
  else if (k === "restart") { flow.restart(); onStageChange(); }
  else if (k === "speed") { const L = SPEEDS; flow.setSpeed(L[(L.indexOf(st.speed || 1) + 1) % L.length]); }
  else if (k === "finish") { flow.finishRun(); onStageChange(); }
  else if (k === "scrub") { const r = flow.scrubTo(+a * flow.span()); if (r && r.skipped > 0) { transient.skip = `Skipped about ${fmtYears(r.skipped)}`; transient.skipUntil = clock + 4; } onStageChange(); }
  else if (k === "hub") { flow.toHub(); onStageChange(); }
  else if (k === "skipForm") st.skipFormation = !st.skipFormation;
  else if (k === "compare") flow.openCompare();
  else if (k === "card") flow.openCard();
  else if (k === "ticket") flow.openTicket();
  else if (k === "print") { if (typeof window.print === "function") window.print(); }
  else if (k === "cmp") { const C = flow.cmp; if (a === "mass") C.toggle(b); else if (a === "begin") C.begin(); else if (a === "pick") { const parts = id.split(":"); C.pick(parts[2], parts.slice(3).join(":")); } else if (a === "play") C.c.playing = !C.c.playing; else if (a === "replay") { C.c.t = 0; C.c.step = "run"; C.c.playing = true; } else if (a === "reset") C.reset(); }
  else if (k === "toggle") st.toggles[a] = !st.toggles[a];
  else if (k === "card+") st.cardIdx++;
  else if (k === "card-") st.cardIdx = Math.max(0, st.cardIdx - 1);
  else if (k === "optional") st.optionalShown[rest] = true;
  else if (k === "calm") setCalm(!calm);
  else if (k === "narration") setNarration(!sound.state.narration);
  else if (k === "music") setMusic(!sound.state.music);
  else if (k === "help") { const h = (st.help + 1) % 2; flow.setHelp(h); }
  if (MP_TIMELINE.test(k)) mpMark();
  uiDirty = true; hrDirty = true;
}

// ---------------- Calm lines (boil and breathing off; flow keeps a slow drift) ----------------
let calm = calm0;
function setCalm(on) { calm = !!on; uni.uBoil.value = on ? 0 : 1; uni.uBreath.value = on ? 0 : 1; const b = $("slCalm"); if (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); b.classList.toggle("on", on); } uiDirty = true; }
if ($("slCalm")) $("slCalm").addEventListener("click", () => setCalm(!calm));
setCalm(calm);
// ---------------- Narration and Music (both off until the student turns them on; sl-audio.js) ----------------
const sound = createStellarAudio({ base: new URL("./audio/", import.meta.url).href });
function syncSound() {
  for (const [id, on, name] of [["slNarr", sound.state.narration, "Narration"], ["slMusic", sound.state.music, "Music"]]) { const b = $(id); if (b) { b.setAttribute("aria-pressed", on ? "true" : "false"); b.classList.toggle("on", on); b.textContent = on ? `${name}: on` : name; } }
  uiDirty = true;
}
function setNarration(on) { sound.setNarration(on); syncSound(); }
function setMusic(on) { sound.setMusic(on); syncSound(); }
if ($("slNarr")) $("slNarr").addEventListener("click", () => setNarration(!sound.state.narration));
if ($("slMusic")) $("slMusic").addEventListener("click", () => setMusic(!sound.state.music));
addEventListener("pointerdown", () => sound.unlock(), { passive: true });
syncSound();
const helpBtn = $("slHelp");
function syncHelp() { if (!helpBtn || !flow) return; helpBtn.textContent = flow.st.help >= 2 ? "Numbers: level 2" : flow.st.help ? "Numbers: on" : "Numbers: off"; helpBtn.setAttribute("aria-pressed", flow.st.help ? "true" : "false"); helpBtn.disabled = flow.st.lockHelp || flow.st.help >= 2; }
if (helpBtn) helpBtn.addEventListener("click", () => { act("help"); syncHelp(); });

// ---------------- scene switching and zoom labels ----------------
let cur = null, curKey = "", lastKm = null;
function cmpRunning() { return !!flow && flow.st.screen === "compare" && flow.cmp.c.step === "run" && flow.cmp.c.playing; }
// ---------------- COMPARE: two stage areas side by side, each with its own scale and clock (teaching spec 2.0, T13) ----------------
let scenesB = null, cmpScene = null;
function makeBar() { const grp = new THREE.Group(); const l = new THREE.Line(sbarLine.geometry, sbarLine.material); const t = new THREE.Line(sbarTick.geometry, sbarLine.material); l.renderOrder = t.renderOrder = 41; l.frustumCulled = t.frustumCulled = false; const body = new THREE.Group(); body.add(l, t); grp.add(body); const lab = scenes.label("", { size: 2.0, plate: false, color: "#E6E9F8" }); grp.add(lab); return { grp, body, lab }; }
function compareScene() {
  if (cmpScene) return cmpScene; if (!scenesB) scenesB = new Scenes(THREE, uni);
  const root = new THREE.Group(); root.position.y = 7; const sides = [-1, 1].map((sx) => { const g = new THREE.Group(); g.position.x = sx * 31; root.add(g); const bar = makeBar(); g.add(bar.grp); const name = scenes.label("", { size: 2.8 }); g.add(name); return { g, bar, name }; });
  const divider = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, -30, 0), new THREE.Vector3(0, 30, 0)]), new THREE.LineBasicMaterial({ color: 0x8E95B8, transparent: true, opacity: 0.35 })); root.add(divider);
  const CK = 26;   // each side is its own small life world (own dolly, own scale bar), drawn CK times larger in the compare layout
  const lives = [new LifeWorld(THREE, uni, scenesB), new LifeWorld(THREE, uni, scenesB)]; lives.forEach((lw, i) => { lw.root.scale.setScalar(CK); sides[i].g.add(lw.root); });
  cmpScene = { root, kind: "compare", camDist: 122, radius: 26, kmPerUnit: () => null, strokes: 0, sides,
    update(c) {
      const C = flow.cmp; const pair = C.sorted();
      pair.forEach((m, i) => { const sd = sides[i]; const sc = lives[i];
        const s = C.starAt(m); const v = { row: s.row, stage: { id: "cmp", scene: "star" }, t: 0 }; sc.update({ ...c, v, st: { toggles: {} }, ppu: (c.ppu || 6) * CK });
        const r = sc.radius * CK; scenes.setLabel(sd.name, MASS_LABEL[m], `its own clock: ${fmtYears(s.age)}`); sd.name.quaternion.copy(c.camQuatLocal); sd.name.position.copy(new THREE.Vector3(0, r + 6, 0).applyQuaternion(c.camQuatLocal));
        const bar = scaleBar(sc.kmPerUnit() / CK, Math.max(4, r * 0.8)); if (bar) { sd.bar.body.scale.set(bar.units, 0.9, 1); scenes.setLabel(sd.bar.lab, bar.label); sd.bar.lab.position.set(0, -1.6, 0); sd.bar.grp.quaternion.copy(c.camQuatLocal); sd.bar.grp.position.copy(new THREE.Vector3(0, -(Math.max(r, 6) * 1.25 + 4), 0).applyQuaternion(c.camQuatLocal)); } });
    } };
  return cmpScene;
}
function sceneFor(v) {
  if (flow && flow.st.screen === "compare") { const s = flow.cmp.c.step; return s === "run" || s === "done" ? compareScene() : null; }
  if (!flow || flow.st.screen !== "stage") return null;
  return life;   // every stage of every mass plays in the same world: stages are chapters, not scenes
}
function onStageChange() { uiDirty = true; hrDirty = true; flow && (flow.st.cardIdx = Math.max(0, flow.st.cardIdx)); sound.resync(); }   // a restart or scrub places the voice once (sl-audio never re-seeks frame by frame)
function showScene(sc) {
  const key = sc ? sc.kind : "hub";
  if (key === curKey) return; if (cur) world.remove(cur.root); cur = sc; curKey = key;
  if (sc) { world.add(sc.root); if (sc === life) life.reset(); }   // a run starts framed; after that the dolly only eases (hub.visible: hubShown, every frame)
}

// ---------------- WebXR (Night Sky pattern: the button shows only when immersive-vr is supported) ----------------
let xrSession = null; const vrBtn = $("slVR"), vrNote = $("slVRNote");
const panel = new XRPanel(THREE); scene.add(panel.mesh);
async function checkXr() {
  let ok = false; if (navigator.xr && navigator.xr.isSessionSupported) { try { ok = await navigator.xr.isSessionSupported("immersive-vr"); } catch { ok = false; } }
  if (vrBtn) vrBtn.hidden = !ok; if (vrNote) vrNote.hidden = ok || q.get("xrsim") === "1";
}
// the stage floats dist metres ahead and sits downDeg below eye level, so the viewer looks down on it (the desktop view is also tilted 16 deg) and a disk reads as a disk, not an edge-on line
const XR_STAGE = { dist: 2.3, downDeg: 16 };
const xrPlace = { pos: new THREE.Vector3(0, 1.45 - 2.3 * Math.tan(16 * Math.PI / 180), -2.3) };
function placeForXr(on) {
  if (!on) { world.scale.setScalar(1); world.position.set(0, 0, 0); world.quaternion.identity(); panel.mesh.visible = false; return; }
  placed = false; panel.reset();
}
let placed = false;
if (vrBtn) vrBtn.addEventListener("click", async () => {
  if (xrSession) { await xrSession.end(); return; }
  try {
    // Class Session: immersive-ar (passthrough) only inside a live session, one immersive-vr retry; solo users request immersive-vr as before
    const xrOpts = { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] };
    const got = mpLab ? await mpLab.requestSession(xrOpts) : { session: await navigator.xr.requestSession("immersive-vr", xrOpts), mode: "immersive-vr" };
    const session = got.session; xrMode = got.mode;
    xrSession = session; panel.reset(); panelGrab = null; stickWas[0] = stickWas[1] = false; pokePrev[0] = pokePrev[1] = null;
    session.addEventListener("end", () => { xrSession = null; xrMode = null; panelGrab = null; placeForXr(false); vrBtn.querySelector(".lbl").textContent = "Enter VR"; resize(); });
    camera.clearViewOffset(); try { await renderer.xr.setSession(session); } catch (err) { session.end().catch(() => {}); throw err; }
    placeForXr(true); ensureMpXr(); vrBtn.querySelector(".lbl").textContent = "In VR";
  } catch (err) { xrSession = null; console.warn(err); fail("Could not start VR: " + (err && err.message ? err.message : err)); }
});
// headset input: a trigger or pinch on the handle bar grabs (never clicks), a grip squeeze near the handle grabs, anything else
// on the panel is a click; a fingertip poke clicks too. Hit-testing follows the moved panel. The panel is WORLD-LOCKED: it never
// follows the head; it spawns once front and centre, stays where it is let go, and the left thumbstick press brings it here.
function panelClick(id, r) {
  if (id === "hr") { const pt = r ? hrPointFromRay(r) : null; if (pt) { flow.addPin(pt); uiDirty = hrDirty = true; } return; }
  if (id === "peek") { flow.st.peek = true; return; }
  act(id);
}
const xin = new XRInput(THREE, renderer, scene, {
  onSelectStart: (i, r) => {
    if (!flow) return;
    if (mpXr && r && mpXr.select(r, ray)) return;   // Class Session strip first: it sits low on the right
    const ev = panelInputAt(panel, r.origin, r.dir, null, "select");
    if (ev.grab) { tryPanelGrab(i, r, "pinch"); return; }
    if (ev.click) { panelClick(ev.click, r); return; } if (ev.id === "panel") return;
    if (flow.st.screen === "hub") xrPickOrb(r);
  },
  onSelectEnd: () => { if (flow) flow.st.peek = false; },
  onScrubHours: () => {},
  onTogglePanel: () => { panel.mesh.visible = !panel.mesh.visible; },
  onHover: (i, r) => { if (mpXr && r && mpXr.hoverAt(r, ray)) { xin.setRayLength(i, 1); return; } const id = panel.pick(r.origin, r.dir); if (lanesLive() && (i === 1 || lanes.hover < 0)) lanes.hover = id ? -1 : lanes.pick(r.origin, r.dir); const hv = id && id !== "panel" ? id.replace(/^scrub:.*/, "scrub") : null; if (i === 1 || id) { if (panel.hover !== hv) { panel.hover = hv; uiDirty = true; } } xin.setRayLength(i, id ? 1 : 5); },
});
let panelGrab = null; const pokePrev = [null, null];
function pokePanel() {
  for (let i = 0; i < 2; i++) {
    const st = xin.ctrl[i]; let id = null;
    const tip = st && st.handInput && st.hand && st.hand.joints && st.hand.joints["index-finger-tip"];
    if (tip && !panelGrab && !st.selecting) {
      const p = tip.getWorldPosition ? tip.getWorldPosition(new THREE.Vector3()) : null;
      id = p ? panel.poke(p) : null;
      if (id && id !== "panel" && id !== "hr" && id !== pokePrev[i]) panelClick(id, null);
    }
    pokePrev[i] = id && id !== "panel" ? id : null;
  }
}
const stickWas = [false, false];
function gripWorld(i) { const st = xin.ctrl[i]; if (!st) return null; const obj = st.grip || st.c; obj.updateMatrixWorld(); return obj.getWorldPosition(new THREE.Vector3()); }
function tryPanelGrab(i, r, why) {
  const st = xin.ctrl[i]; if (!st || panelGrab) return false;
  const ev = panelInputAt(panel, r && r.origin, r && r.dir, gripWorld(i), why === "pinch" ? "select" : "grip");
  if (!ev.grab) return false;
  const obj = st.c; panel.beginGrab(obj); panelGrab = { i, obj }; return true;
}
function updatePanelGrab(hp) {
  for (let i = 0; i < 2; i++) {
    const st = xin.ctrl[i]; if (!st) continue;
    const squeezing = !!st.squeeze; const pinching = !!(st.selecting && st.handInput);
    if (panelGrab && panelGrab.i === i) {
      if (!squeezing && !pinching && !st.selecting) { panel.endGrab(hp); panelGrab = null; }
      else panel.followGrab(panelGrab.obj);
      return;
    }
    if (squeezing && !panelGrab) tryPanelGrab(i, xin.rayOf(i), "grip");
  }
}
function xrPanelFrame(xc) {
  const hp = new THREE.Vector3(); xc.getWorldPosition(hp); const hq = xc.getWorldQuaternion(new THREE.Quaternion());
  panel.pose = lanesLive() ? "lectern" : "journey";   // Leo round 5: a lectern under the shelf on the gallery, the journey spawn once a lane is picked
  if (!panel.frame(hp, hq)) return;   // waits a few frames for the real viewer pose, then spawns once; never follows the head
  // left thumbstick press: bring the panel back front and centre
  for (let i = 0; i < 2; i++) { const st = xin.ctrl[i]; const src = st && st.source; const gp = src && src.gamepad; const down = !!(src && src.handedness === "left" && gp && gp.buttons[3] && gp.buttons[3].pressed);
    if (down && !stickWas[i] && !panelGrab) panel.bringHere(hp, hq, true); stickWas[i] = down; }
  updatePanelGrab(hp);
  pokePanel();
}
function hrPointFromRay(r) { panel.ray.set(r.origin, r.dir); const h = panel.ray.intersectObject(panel.mesh, false)[0]; if (!h || !h.uv) return null; const hr = panel.hrRect; const x = h.uv.x * XRP.W - hr.x, y = (1 - h.uv.y) * XRP.H - hr.y; const rect = plotRect(panel.hr.width, panel.hr.height, 2.1); if (x < rect.x || x > rect.x + rect.w || y < rect.y || y > rect.y + rect.h) return null; return fromXY(VIEWS.normal, rect, x, y); }
function xrPickOrb(r) { if (lanesLive()) lanes.play(lanes.pick(r.origin, r.dir)); }

/** Style B hero framing (round 6): a scene's fit() gives its hero (radius r in world units, optional extents left/right/up/down in
 * world units, Leo's radius as a share of frame height on desktop (frac) and on the 390 px frame (pfrac), whether it may run behind
 * the frosted H-R card (cover) or off the left edge (wide)). heroPlace() finds the screen centre and the radius in px; the camera
 * distance follows from them, so labels and scale bars, which come from km per unit, stay exact. */
function heroPlace(f) {
  const w = layout.w, h = layout.h;
  const ext = (k) => (f[k] != null ? f[k] : f.r) / f.r;
  if (layout.phone) {   // phone extents are their own (pleft, pright, pup, pdown), since the phone frames drop the insets
    const pe = (k) => (f[k] != null ? f[k] : f.r) / f.r; const top = layout.free ? layout.free.top : 64, bot = layout.free ? layout.free.bottom : h * 0.5; const T = f.pfrac * h;
    const R = f.wide ? T : Math.min(T, (w / 2 - 6) / Math.max(pe("pleft"), pe("pright")), ((bot - top) / 2) * (f.pover || 1.12) / ((pe("pup") + pe("pdown")) / 2));
    return { cx: w / 2 + (pe("pleft") - pe("pright")) * R / 2, cy: (top + bot) / 2 + (pe("pup") - pe("pdown")) * R / 2 * (f.wide ? 0 : 1), R };
  }
  const x1 = (layout.panel ? layout.panel.left : w) - 16, x0 = 14, top = 70, bot = h - 10, card = layout.card, T = f.frac * h, ar = f.ar || 1;
  const box = (cx, cy, R) => cx + ext("right") * R <= x1 && (f.wide || cx - ext("left") * R >= x0) && (f.wide || cy - ext("up") * R >= top) && (f.wide || cy + ext("down") * R <= bot);
  const clearCard = (cx, cy, R) => { if (!card) return true; const dx = Math.max(card.left - 8 - cx, 0, cx - (card.right + 8)), dy = Math.max(card.top - 8 - cy, 0, cy - (card.bottom + 8)); return Math.hypot(dx / R, dy / (R * ar)) >= 1; };
  const midFree = ((card ? card.right + 16 : x0) + x1) / 2, midAll = (x0 + x1) / 2, cys = [0.47, 0.44, 0.5, 0.41, 0.38, 0.53, 0.35];
  const tryAt = (R, cover) => { const cxs = cover ? [Math.min(midAll, x1 - ext("right") * R), Math.min(midFree, x1 - ext("right") * R)] : [Math.min(midFree, x1 - ext("right") * R), x1 - ext("right") * R];
    for (const cx of cxs) for (const k of cys) { const cy = f.wide ? h * 0.5 : Math.max(top + ext("up") * R, Math.min(bot - ext("down") * R, h * k)); if (box(cx, cy, R) && (cover || clearCard(cx, cy, R))) return { cx, cy, R }; } return null; };
  for (let R = T; R >= T * 0.95; R -= 2) { const p = tryAt(R, false); if (p) return p; }
  if (f.cover) for (let R = T; R >= T * 0.6; R -= 2) { const p = tryAt(R, true); if (p) return p; }
  for (let R = T * 0.9; R >= 20; R -= 2) { const p = tryAt(R, false); if (p) return p; }
  return { cx: midAll, cy: h * 0.47, R: T * 0.5 };
}
let heroRegion = null;
const bv = new THREE.Vector3(), bo = new THREE.Vector3();
/** Put the scale bar at a free screen spot: under the hero, right of the H-R card on desktop, just above the sheet on phone. */
function placeBar(bar) {
  const R = heroRegion; camera.updateMatrixWorld(); bo.set(0, 0, 0); world.localToWorld(bo); const p0 = bo.clone().project(camera);
  const ppu = (() => { const e = bo.clone().add(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(world.scale.x)).project(camera); return Math.abs(e.x - p0.x) / 2 * layout.w; })();
  const half = bar.units * ppu / 2; let sx, sy;
  if (layout.phone) { sx = Math.min(layout.w - 16 - half, Math.max(16 + half, R.cx)); sy = (layout.free ? layout.free.bottom : layout.h * 0.5) - 34; }
  else { const x0 = layout.card ? layout.card.right + 24 + half : 30 + half, x1 = (layout.panel ? layout.panel.left : layout.w) - 24 - half; sx = Math.min(x1, Math.max(x0, R.cx)); sy = Math.min(layout.h * 0.9, R.cy + R.maxR + 36); }
  bv.set(sx / layout.w * 2 - 1, 1 - sy / layout.h * 2, p0.z).unproject(camera); world.worldToLocal(bv); sbar.position.copy(bv);
}
function sceneRegion(sc) {
  const f = sc && sc.fit && !renderer.xr.isPresenting ? sc.fit() : null;
  const want = sc && !f && sc.centered !== false && !layout.phone && layout.card && layout.panel && !document.body.classList.contains("sl-has-sheet");
  let off = layout.off0 || [0, 0], region = null;
  // phone: the free strip between the top bar and the bottom sheet (the sheet's height follows its content, so read it each frame)
  if (layout.phone) { const pe = $("slPanel"), te = $("slTop"); const pr = pe && !pe.hidden ? pe.getBoundingClientRect() : null; const top = te ? te.getBoundingClientRect().bottom : 0;
    if (pr && pr.height) { const bottom = Math.max(top + layout.h * 0.2, pr.top); layout.free = { top, bottom }; off = [0, layout.h / 2 - (top + bottom) / 2]; if (sc) region = { cx: layout.w / 2, cy: (top + bottom) / 2, maxR: Math.max(50, Math.min(layout.w / 2 - 10, (bottom - top) / 2 - 10)) }; } }
  if (f && !document.body.classList.contains("sl-has-sheet") && (layout.phone ? layout.free : layout.panel)) { const p = heroPlace(f); region = { cx: p.cx, cy: p.cy, maxR: p.R, hero: p, f }; off = [layout.w / 2 - p.cx, layout.h / 2 - p.cy]; }
  if (want) { const x0 = layout.card.right + 16, x1 = layout.panel.left - 16; const cx = (x0 + x1) / 2; const cy = layout.h * 0.47; region = { cx, cy, maxR: Math.max(80, Math.min((x1 - x0) / 2 - 8, layout.h * 0.40)) }; off = [layout.w / 2 - cx, layout.h / 2 - cy]; }
  if (!sc && !layout.phone && layout.card && layout.panel) off = [off[0], layout.h / 2 - (64 + layout.card.top) / 2];   // hub: the orbs sit above the H-R card
  // the life world: centred in the free view (right of the H-R card, left of the panel on desktop; the strip above the sheet on
  // phone). One frame unit is avail / 0.52 px, so a star at the top of its band (with its halo) stays inside the free view.
  if (sc && sc === life) {
    if (layout.phone && layout.free) { const top = layout.free.top, bottom = layout.free.bottom, cy = (top + bottom) / 2; const avail = Math.max(40, Math.min(layout.w / 2 - 8, (bottom - top) / 2 - 6)); region = { cx: layout.w / 2, cy, maxR: avail / 0.52, avail }; off = [0, layout.h / 2 - cy]; }
    else if (!layout.phone && layout.panel && !document.body.classList.contains("sl-has-sheet")) { const x0 = layout.card ? layout.card.right + 12 : 14, x1 = layout.panel.left - 12, cx = (x0 + x1) / 2, cy = (64 + layout.h - 10) / 2; const avail = Math.max(60, Math.min((x1 - x0) / 2, (layout.h - 74) / 2)); region = { cx, cy, maxR: avail / 0.52, avail }; off = [layout.w / 2 - cx, layout.h / 2 - cy]; }
  }
  const k = off.map((v) => Math.round(v * 2) / 2).join(","); if (k !== layout.offKey) { layout.offKey = k; camera.setViewOffset(layout.w, layout.h, off[0], off[1], layout.w, layout.h); camera.updateProjectionMatrix(); }
  heroRegion = region && region.hero ? region : null;
  return region;
}
// ---------------- 3D labels: never smaller than 18 pt (24 px) on desktop, 18 px on phone, 56 px in the headset ----------------
const lp = new THREE.Vector3(), cp = new THREE.Vector3(), ps = new THREE.Vector3();
const LABEL_EM = 76 / 256;   // the main line's font size as a share of the label sprite's height
// after a clamp shift, re-project and scale the move until the label lands where the clamp asked (a few passes)
function fixShift(o, g, step, sx, sy, dx, dy) {
  const tot = step.clone(), big = Math.abs(dx) >= Math.abs(dy), want = big ? dx : dy;
  for (let i = 0; i < 4; i++) {
    g.updateWorldMatrix(true, true); o.getWorldPosition(lp); sp2.copy(lp).project(camera);
    const got = big ? (sp2.x + 1) / 2 * layout.w - sx : (1 - sp2.y) / 2 * layout.h - sy;
    if (Math.abs(want - got) < 1 || Math.abs(got) < 0.5 || got * want < 0) return;
    const f = Math.min(4, want / got); g.position.addScaledVector(tot, f - 1); tot.multiplyScalar(f);
  }
}
function sizeLabels(cam, xr) {
  let vpH = layout.h, minPx = layout.phone ? 18 : 24, tanH = Math.tan(camera.fov * Math.PI / 360);
  if (xr) { const sub = cam.cameras && cam.cameras[0]; if (sub) { vpH = sub.viewport ? sub.viewport.w : 1800; tanH = 1 / sub.projectionMatrix.elements[5]; } minPx = 56; }
  if (!xr) camera.updateMatrixWorld(); cam.getWorldPosition(cp); cam.getWorldQuaternion(lq);
  // on screen, a label plate is kept inside the free view: below the top bar, left of the side panel, clear of the H-R card
  const xMax = !xr && !layout.phone && layout.panel ? layout.panel.left - 10 : layout.w - 8, yMin = layout.phone && layout.free ? layout.free.top + 4 : 62, yMax = layout.phone && layout.free ? layout.free.bottom - 4 : layout.h - 8, card = !xr ? layout.card : null;
  scene.traverseVisible((o) => { const d = o.userData; if (!o.isSprite || !d.label || !d.base) return;
    o.getWorldPosition(lp); o.parent.getWorldScale(ps); const dist = Math.max(1e-6, lp.distanceTo(cp));
    const ppw = vpH / (2 * dist * tanH); const lam = xr ? 1 : viewLam; const px = d.base[1] * ps.y * LABEL_EM * ppw * lam; const mp = !xr && d.minPx != null ? d.minPx : minPx; const k = px > 0 ? Math.max(1, mp / px) : 1;
    d.k = k; o.scale.set(d.base[0] * k * lam, d.base[1] * k * lam, 1);
    if (xr || !d.clamp) return;
    sp2.copy(lp).project(camera); const sx = (sp2.x + 1) / 2 * layout.w, sy = (1 - sp2.y) / 2 * layout.h; if (sp2.z > 1) return;
    const W = o.scale.x * ps.x * ppw, H = o.scale.y * ps.y * ppw, cx = o.center.x;
    const L = sx + (d.x0 - cx) * W, Rr = sx + (d.x1 - cx) * W, hh = H * (d.ph || 0.6) / 2, top = sy - hh, bot = sy + hh;
    let dx = 0, dy = 0; const xm = d.moveGroup ? layout.w - 8 : xMax; if (Rr > xm) dx = xm - Rr; if (L + dx < 18) dx = 18 - L; if (top < yMin) dy = yMin - top; else if (bot > yMax) dy = yMax - bot;   // xm: the bar is centred under the star, so the side panel (which slides) never pushes it
    if (card && L + dx < card.right + 8 && bot + dy > card.top - 8) { const up = card.top - 8 - bot; const right = card.right + 8 - (L + dx); if (-up < right) dy = up; else dx += right; }
    if (!dx && !dy) return;
    if (d.moveGroup) { const g = d.moveGroup, sw = new THREE.Vector3(dx / ppw, -dy / ppw, 0).applyQuaternion(lq); g.parent.getWorldQuaternion(wq2).invert(); sw.applyQuaternion(wq2).divide(g.parent.getWorldScale(new THREE.Vector3())); g.position.add(sw);
      fixShift(o, g, sw, sx, sy, dx, dy);
      return; }
    const shift = new THREE.Vector3(dx / ppw, -dy / ppw, 0).applyQuaternion(lq); o.parent.getWorldQuaternion(wq2).invert(); shift.applyQuaternion(wq2).divide(ps);
    o.position.add(shift);
    fixShift(o, o, shift, sx, sy, dx, dy);   // the px-to-world guess is off when the view is offset or zoomed, so measure and correct
    if (d.line) { d.line.setXYZ(d.lineIdx != null ? d.lineIdx : 1, o.position.x, o.position.y, o.position.z); d.line.needsUpdate = true; } });
  // the scale bar keeps the same margin from the bottom edge in every scene (desktop: 7 percent of the height; phone: just above the sheet)
  if (!xr && sbar.visible) {
    sbarLab.position.set(0, -(sbarLab.scale.y * (sbarLab.userData.ph || 0.45) * 0.5 + sbarBody.scale.y * 0.5 + sbarLab.scale.y * 0.06), 0);
    const o = sbarLab, d = o.userData; o.getWorldPosition(lp); o.parent.getWorldScale(ps); const dist = Math.max(1e-6, lp.distanceTo(cp)), ppw = vpH / (2 * dist * tanH);
    sp2.copy(lp).project(camera); const sy = (1 - sp2.y) / 2 * layout.h, hh = o.scale.y * ps.y * ppw * (d.ph || 0.45) / 2, bot = sy + hh, yMax = layout.phone && layout.free ? layout.free.bottom - 6 : layout.h * 0.93;
    if (bot > yMax && sp2.z < 1) { const shift = new THREE.Vector3(0, (bot - yMax) / ppw, 0).applyQuaternion(lq); sbar.parent.getWorldQuaternion(wq2).invert(); sbar.parent.getWorldScale(ps); shift.applyQuaternion(wq2).divide(ps); sbar.position.add(shift); }
  }
}
const sp2 = new THREE.Vector3(), lq = new THREE.Quaternion(), wq2 = new THREE.Quaternion();

// ---------------- the life lanes shelf, sized in px: desktop about 70 percent of the width (inside the free view), phone with a
// 44 px starting star and lanes that scroll sideways, headset at a fixed size with 56 px names ----------------
const lanesView = { ppl: 100, top: 15, k: 1, shift: 0 };
const SHELF_XR = { centreDeg: 2, titleDeg: 26, U: 119, sy: 1.42 };   // Leo round 7, headset gallery: the round 3 rows at 85 percent (U 140 to 119) with the text kept at 56 px, centred about 2 deg up; no floating title (the lectern carries it)
function hubFrame(cam, ph, xr, tanH, vpH, dtReal, qFace) {
  const camW = cam.getWorldPosition(new THREE.Vector3()), o = hub.getWorldPosition(new THREE.Vector3()), ws = world.scale.x;
  const ppw = vpH / (2 * Math.max(1e-6, o.distanceTo(camW)) * tanH);   // px per world unit at the shelf
  const stageU = 0.34 + 3 * 1.42 + 0.62; let U, v, heroPx;
  const dH = Math.max(0.1, Math.hypot(o.x - camW.x, o.z - camW.z));   // headset: aim the shelf centre and the title by angle from the eye (settles in a frame or two)
  if (xr) hub.position.y += (camW.y + dH * Math.tan(SHELF_XR.centreDeg * D2R) - o.y) / ws; else hub.position.set(0, 0, 0);
  if (xr) { U = SHELF_XR.U; v = { labW: lanes.labelPx(SHELF.vrNamePx, true) / U + 0.05, sy: SHELF_XR.sy, rK: 1.2 }; heroPx = 300; }
  else if (ph) {   // Leo round 4: a name line, then a 300 px row per lane, no sideways scroll; the starting star is 44 px when the strip has room
    const strip = layout.free ? layout.free.bottom - layout.free.top : layout.h * 0.45, laneH = (strip - 24 - 30 - SHELF.phoneClearPx) / 5,   /* each lane: its name line (20 px) and its row; 30 px at the bottom so the tapped lane can open for its stage names, and the 40 px the sheet gave back stays clear above it */ starPx = Math.max(18, Math.min(SHELF.phoneStarPx, (laneH - 24) / 1.4));
    U = starPx / 0.32; v = { sy: laneH / U, rowW: SHELF.phoneRowPx / U, left: (-layout.w / 2 + 12) / U, nameH: 20 / U, namesH: 30 / U, rs: 0.16, rowR: 0.16 * 1.2, dt: dtReal }; heroPx = strip * 0.32; }
  else { const right = (layout.panel ? layout.panel.left : layout.w) - 16, wpx = Math.min(SHELF.widthFrac * layout.w, right - 30), labPx = lanes.labelPx(SHELF.namePx);
    U = Math.min((wpx - labPx) / stageU, (layout.h - 70 - 24) / (5 * 1.12 + 1.0)) * lanesView.k; v = { labW: labPx / U, sy: 1.12, rK: 1.2, shift: lanesView.shift }; heroPx = layout.h * 0.3; }
  lanes.place(xr ? "xr" : ph ? "phone" : "desk", v); lanesView.ppl = U;
  const S = U / (ppw * ws); lanesView.top = xr ? dH * (Math.tan(SHELF_XR.titleDeg * D2R) - Math.tan(SHELF_XR.centreDeg * D2R)) / ws : (2 * v.sy + 0.95) * S;
  lanes.update({ xrK: 1, quat: xr ? new THREE.Quaternion() : qFace, S, ppl: U, camW, vpH, tanH, time: clock, dt: dtReal, dtReal, calm, xr, phone: ph, heroPx });
  // desktop: the arc and the tilt bring the edges closer, so measure the drawn shelf and settle its size and centre inside the free view
  if (!xr && !ph && !lanes.flying) { camera.updateMatrixWorld(); hub.updateMatrixWorld(true);
    const proj = (p) => { const d = p.distanceTo(camW), q = p.clone().project(camera); return { x: (q.x + 1) / 2 * layout.w, y: (1 - q.y) / 2 * layout.h, ppw: vpH / (2 * d * tanH) }; };
    const b = lanes.bounds(proj), x0 = 18, x1 = (layout.panel ? layout.panel.left : layout.w) - 18, y0 = 72, y1 = layout.h - (layout.card ? layout.h - layout.card.top + 10 : 16);
    const kx = (x1 - x0) / Math.max(1, b.R - b.L), ky = (y1 - y0) / Math.max(1, b.B - b.T), want = Math.min(1, kx, ky);
    if (want < 0.995 || lanesView.k < 0.999) lanesView.k = Math.min(1, lanesView.k * Math.max(0.85, Math.min(1.15, want < 1 ? want : Math.min(kx, ky))));
    lanesView.shift += ((x0 + x1) / 2 - (b.L + b.R) / 2) / U * 0.8; lanesView.shift = Math.max(-3, Math.min(3, lanesView.shift)); }
}

// test hook only (?manual=1&xrsim=1): draw the headset layout from a fixed eye at 1.6 m with a 90 degree view, for review stills
const xrSim = manual && q.get("xrsim") === "1";
if (xrSim && !q.get("xr_leftDeg")) PANEL_SPAWN.leftDeg = 34;   // review stills: the journey panel turned 34 deg left keeps its whole width inside the 90 deg sim view
if (xrSim) { for (const k of ["centreDeg", "U", "sy"]) if (q.get("xr_" + k)) SHELF_XR[k] = +q.get("xr_" + k); for (const k of ["downDeg", "tiltDeg"]) if (q.get("xr_" + k)) PANEL_SPAWN.lectern[k] = +q.get("xr_" + k); if (q.get("xr_stageDown")) XR_STAGE.downDeg = +q.get("xr_stageDown"); if (q.get("xr_leftDeg")) PANEL_SPAWN.leftDeg = +q.get("xr_leftDeg"); }
// the headset shows the caption, readouts and H-R card on its lectern panel, and the page copies never update while the sim draws
// the headset view (they stayed on "Loading the stars"): hide them so the still is what a headset shows
if (xrSim) for (const sel of [".sl-panel", ".sl-hrcard"]) { const el = document.querySelector(sel); if (el) el.style.display = "none"; }
const SIM_EYE = xrSim && q.get("xr_eye") ? +q.get("xr_eye") : 1.6;   // test hook only: the sim eye height (1.2 m for a seated viewer)
const SIM_FOV = xrSim && q.get("xr_fov") ? +q.get("xr_fov") : 90;   // test hook only: the sim view angle (a Quest eye sees about 100 deg)
const SIM_PITCH = xrSim && q.get("xr_pitch") ? +q.get("xr_pitch") : 0;   // test hook only: look down this many degrees (review stills of the lectern)
function simHead() { camera.clearViewOffset(); camera.fov = SIM_FOV; camera.position.set(0, SIM_EYE, 0); camera.lookAt(0, SIM_EYE - 2.3 * Math.tan(SIM_PITCH * Math.PI / 180), -2.3); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); if (!simHead.on) { simHead.on = true; placeForXr(true); } return camera; }
// ---------------- frame loop ----------------
const tmp = new THREE.Vector3(), camLocal = new THREE.Vector3(), qW = new THREE.Quaternion(), qL = new THREE.Quaternion(), wq = new THREE.Quaternion();
const MOTION_FPS = 8;   /* the boil cadence (strokeVert: floor(uBoilT * 8)) */
let prev = 0, clock = 0, flowT = 0, boilT = 0, viewHalfH = 20, viewLam = 1, lifePpu = 300;
const stats = { frames: 0, acc: 0, fps: 0, ms: 0, cpu: 0, cpuAcc: 0, samples: [] };
function frame(now) {
  const dt = (prev && !manual) ? Math.min(0.1, (now - prev) / 1000) : (manual ? manualDt : 0); prev = now; clock += dt;
  if (!calm) boilT += dt; flowT += dt * (calm ? 0.35 : 1);
  /* round 7: one rhythm. Transform motion (stage time, scene motion, flow uniforms) advances in the same 8 steps per second as the
     line boil, so paint and motion change together. Calm lines turns off both: no boil, and motion runs smooth and slower. */
  const sdt = calm ? dt : (Math.floor(clock * MOTION_FPS + 1e-6) - Math.floor((clock - dt) * MOTION_FPS + 1e-6)) / MOTION_FPS;
  const flowS = calm ? flowT : Math.floor(flowT * MOTION_FPS + 1e-6) / MOTION_FPS;
  uni.uBoilT.value = boilT; uni.uFlowT.value = flowS; uni.uBreathT.value = flowS;
  if (!flow) { renderer.render(scene, camera); return; }
  const before = flow.st.phase; flow.tick(sdt); if (flow.st.phase !== before) uiDirty = true;
  { const fs = flow.st, stg = fs.screen === "stage" ? flow.stage() : null;
    sound.update({ screen: fs.screen, stage: stg, next: stg ? fs.stages[fs.si + 1] : null, t: fs.t, speed: fs.speed || 1, playing: !!fs.playing, phase: fs.phase, holding: fs.hold > 0, calm }); }
  if (flow.st.screen === "compare") { const s0 = flow.cmp.c.step; flow.cmp.tick(sdt); if (flow.cmp.c.step !== s0) { uiDirty = hrDirty = true; if (flow.cmp.c.step === "done") flow.compareDone(); } }
  const v = flow.st.screen === "stage" ? flow.view() : null;
  const sc = sceneFor(v); showScene(sc);
  const presenting = renderer.xr.isPresenting || xrSim;
  // XR placement: the scene floats about 2.3 m ahead at eye height, sized so the scene fills a comfortable view
  if (presenting) {
    const xc = xrSim ? simHead() : renderer.xr.getCamera(); xc.getWorldPosition(tmp);
    if (!placed) { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(xc.getWorldQuaternion(wq)); const yaw = Math.atan2(-d.x, -d.z); xrPlace.pos.set(tmp.x - Math.sin(yaw) * XR_STAGE.dist, Math.max(1.2, tmp.y) - XR_STAGE.dist * Math.tan(XR_STAGE.downDeg * D2R), tmp.z - Math.cos(yaw) * XR_STAGE.dist); xrPlace.yaw = yaw; xrPlace.eyeY = tmp.y; placed = true; }
    xrPanelFrame(xc);
    // the life world is a fixed size in the room (0.9 m per frame unit): the dolly scales the star world, so the room, horizon and panel stay still
    const dist = sc ? sc.camDist : 80; world.scale.setScalar(sc === life ? XR_UNIT_M : 1.9 / dist); world.position.copy(xrPlace.pos); world.rotation.set(0, xrPlace.yaw || 0, 0);
  } else {
    const fit = layout.phone ? Math.max(1.15, 0.95 / Math.max(0.3, camera.aspect)) : camera.aspect < 1.2 ? 1.2 : 1;   // portrait: fit the scene across the narrow width
    // style B framing: scenes with a fit (radius in world units and its share of the frame height in Leo's 1080 px frames)
    // are sized to match, centred in the free area right of the H-R card so nothing sits under it (desktop)
    const region = sceneRegion(sc); let dist = (sc ? sc.camDist : 80) * view.zoom * fit;
    if (region && region.hero) { const tanH = Math.tan(camera.fov * Math.PI / 360); dist = region.f.r / (2 * tanH * region.hero.R / layout.h) * view.zoom; }
    if (sc === life) { const tanH = Math.tan(camera.fov * Math.PI / 360); const maxR = region ? region.maxR : layout.h * 0.4; dist = layout.h / (2 * tanH * maxR) * view.zoom; lifePpu = maxR / view.zoom; }   // one frame unit = the free view's radius
    viewLam = sc && sc.lamRef && region && region.hero ? dist / view.zoom / ((sc.camDist || 80) * fit) : 1;
    viewHalfH = dist * Math.tan(camera.fov * Math.PI / 360) * (region ? Math.min(1, 2 * region.maxR / layout.h + 0.1) : 1);
    const cp = Math.cos(view.pitch);
    camera.position.set(Math.sin(view.yaw) * cp, Math.sin(view.pitch), Math.cos(view.yaw) * cp).multiplyScalar(dist); camera.lookAt(0, 0, 0);
    // a pushed giant is further along the 16 degree ray, so lookAt is applied again after life.update (see lookTarget below)
  }
  const cam = presenting && !xrSim ? renderer.xr.getCamera() : camera;
  world.updateMatrixWorld(true); cam.getWorldPosition(tmp); camLocal.copy(tmp); world.worldToLocal(camLocal);
  cam.getWorldQuaternion(qW); world.getWorldQuaternion(wq); qL.copy(wq).invert().multiply(qW);
  uni.uCamLocal.value.copy(camLocal); uni.uCosElev.value = Math.max(0.25, Math.hypot(camLocal.x, camLocal.z) / (camLocal.length() || 1));
  bg.root.position.copy(camLocal);   // the sky stays at infinity
  const extra = {};
  if (sc) sc.update({ frameK: presenting || layout.phone ? 1 : Math.min(1, (layout.h / 2) / Math.max(1, lifePpu)), ppu: presenting ? 320 : lifePpu, worldScale: world.scale.x, xr: presenting, v, st: flow.st, help: flow.st.help, calm, now: performance.now(), time: clock, dt: sdt, flowT: flowS, flowSmooth: flowT, camLocal, camQuatLocal: qL, extra, phone: layout.phone && !presenting, lam: presenting ? 1 : viewLam, eyeRef: presenting ? { h: XR_STAGE.dist / XR_UNIT_M, y: XR_STAGE.dist * Math.tan(XR_STAGE.downDeg * D2R) / XR_UNIT_M } : null, halfH: presenting ? (sc ? sc.camDist * 0.45 : 20) : viewHalfH });
  if (!presenting && sc === life && life.push > 0) { camera.lookAt(life.root.getWorldPosition(tmp)); camera.updateMatrixWorld(); }
  // Dec 2026 fix: the shelf shows on the gallery and during a lane's fly-in only. Decided every frame, not once per scene switch:
  // a lane starts its life (onPlay) part-way through the fly, so the switch to the journey happened while lanes.flying was still
  // true and left the whole gallery drawn over the running star (in the headset and on desktop) once the fly-in ended
  const hubOn = hubShown(sc, lanes.flying);
  if (hubOn) { const ph = layout.phone && !presenting; let tanH = Math.tan(camera.fov * Math.PI / 360), vpH = layout.h;
    if (presenting) { const sub = cam.cameras && cam.cameras[0]; vpH = sub && sub.viewport ? sub.viewport.w : 1800; tanH = sub ? 1 / sub.projectionMatrix.elements[5] : 1; }
    hubFrame(cam, ph, presenting, tanH, vpH, dt, qL);
    hubTitle.visible = !ph || flow.st.hubStep !== "pick"; hubTitle.position.copy(new THREE.Vector3(0, ph ? 40 : lanesView.top, 0).applyQuaternion(presenting ? new THREE.Quaternion() : qL)); }
  hub.visible = hubShown(sc, lanes.flying);
  hubTitle.quaternion.copy(qL); scenes.setLabel(hubTitle, flow.st.screen === "compare" ? (flow.cmp.c.step === "setup" ? "Pick two masses" : "") : flow.st.hubStep === "pins" ? PIN_TITLE : flow.st.predict ? "Pick a starting mass" : layout.phone ? GALLERY_TITLE : "");   // desktop and headset: the panel (the lectern in the headset) already says it
  // scale bar and zoom labels (labelled zoom changes, never a fake scale)
  const km = sc && sc.kmPerUnit ? sc.kmPerUnit() : null;
  // lastKm is the scale of the last label (or of the scene's start), so slow drifts add up and small steps never label
  if (km && lastKm) { let t = zoomText(lastKm, km); if (t && sc === life) t = t.replace("Watch the scale bar.", "The new scale is on the panel."); if (t) { transient.zoom = t; transient.zoomUntil = clock + 4; uiDirty = true; lastKm = km; } }
  if (km && !lastKm) lastKm = km;
  const bar = km ? scaleBar(km, sc.barMax || (sc.radius || 10) * 0.8) : null; sbar.visible = !!bar && sc !== life && !(sc && (sc.kind === "twopaths"));   // the journey has no floating scale bar: the scale is on the panel
  { const want = sc === life ? 0.042 : 1.4; if (sbarLab.userData.size !== want) { sbarLab.userData.size = want; sbarLab.userData.text = null; } }
  const tick = sc === life ? 0.035 : Math.max(0.6 * viewLam, ((sc && sc.radius) || 10) * 0.05);
  if (bar) { sbarBody.scale.set(bar.units, tick, 1); scenes.setLabel(sbarLab, bar.label); sbar.quaternion.copy(qL); sbar.position.copy((sc.barAt ? new THREE.Vector3(...sc.barAt, 0) : new THREE.Vector3(0, -((sc.radius || 10) * 1.3 + 4 * viewLam), 0)).applyQuaternion(qL)); sbarLab.position.set(0, -(sbarLab.scale.y * (sbarLab.userData.ph || 0.45) * 0.5 + tick * 0.5 + sbarLab.scale.y * 0.06), 0);   /* the label clears the bar at any label size */ }
  if (bar && heroRegion && !sc.barAt && !presenting) placeBar(bar);
  if (transient.zoom && clock > transient.zoomUntil) { transient.zoom = null; uiDirty = true; }
  sizeLabels(cam, presenting);
  if (transient.skip && clock > transient.skipUntil) { transient.skip = null; uiDirty = true; }
  // UI
  if (flow.st.phase === "play" || uiDirty || cmpRunning()) {
    const M = uiModel(flow, { lectern: presenting && panel.pose === "lectern", view: v || undefined, calm, sound: sound.state, zoom: transient.zoom, skip: transient.skip, sceneChips: sc && sc.chips, sceneInfo: sc === life ? life.info : null, stageSpan: v ? stageSpan() : null });
    if (M.masses) M.masses.forEach((m) => { const c = scenes.T && temperatureCss(m.teff); m.css = c; });
    if (!presenting) renderUI(M); else panel.draw(M, hrModel(v || {}), performance.now(), uiDirty);
    uiDirty = false; window.__stellarUI = M;
  }
  { const shelf = lanesLive() && !presenting; if (document.body.classList.contains("sl-shelf") !== shelf) { document.body.classList.toggle("sl-shelf", shelf); resize(); } }
  if (!presenting && hrG && (hrDirty || flow.st.phase === "play" || cmpRunning())) { const dpr = sizeHR(); const m = hrModel(v || {}); const k = JSON.stringify([m.dot, m.dots, m.zones && 1, m.trail && m.trail.map((t) => t.pts.length), m.pins, m.view, m.help, hrCanvas.width, hrCanvas.height, m.ghosts.length, m.noDot, m.fork]); if (k !== hrKey || hrDirty) { const hrR = drawHR(hrG, hrCanvas.width, hrCanvas.height, m, dpr * (layout.phone ? 0.82 : 1)); window.__stellarHRLabels = hrR && hrR.labels; hrKey = k; } hrDirty = false; }
  if (presenting && !xrSim) xin.update(dt);
  mpFrame(dt, cam, presenting);
  const t0 = performance.now(); renderer.render(scene, camera); const cpu = performance.now() - t0;
  const dtf = dt * 1000; stats.frames++; stats.acc += dtf; stats.cpuAcc += cpu; if (dtf > 0 && dtf < 1000) stats.samples.push(dtf);
  if (stats.acc >= 500) { stats.ms = stats.acc / stats.frames; stats.fps = 1000 / stats.ms; stats.cpu = stats.cpuAcc / stats.frames; stats.frames = 0; stats.acc = 0; stats.cpuAcc = 0; }
}
function stageSpan() {
  const st = flow.st; const r = st.ranges[st.si]; if (!r) return null; const tr = tracks[st.mass]; const a = atEEP(tr, r[0]).age, b = atEEP(tr, r[1]).age; return b > a ? fmtYears(b - a) : null;
}

function temperatureCss(T) { const c = temperatureToSRGB(T).map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255)); return `rgb(${c[0]},${c[1]},${c[2]})`; }

let manualDt = 0;
async function boot() {
  try {
    const [tj, sj] = await Promise.all([fetch("stellar-life/data/tracks.json?v=1").then((r) => r.json()), fetch("stellar-life/data/stages.json?v=2").then((r) => r.json())]);
    tracks = prepareTracks(tj); flow = createFlow(sj, tracks, { help: 0, lockHelp: q.get("lock") === "1", tier: tierQ });
    if (helpQ) flow.setHelp(helpQ, true); else if (tierQ === 1) flow.setHelp(1, true); syncHelp();
    resize(); if (statusEl) statusEl.hidden = true;
    if (!manual) renderer.setAnimationLoop(frame); else frame(0);
  } catch (e) { console.error(e); fail("Could not load the star data. Check your connection and reload."); }
}
checkXr(); resize(); boot();

// ---------------- test hook (headless checks; no effect on students) ----------------
const stellarHook = {
  THREE_REVISION: THREE.REVISION,
  get flow() { return flow; }, get camera() { return camera; }, act, setCalm, setNarration, setMusic, get sound() { return sound; }, view, scenes, uni, life, lanes,
  /** Jump straight to a stage (by id) of a mass at fraction t, answering any predictions with the first choice. */
  goto(mass, id, t = 1, opts = {}) {
    flow.toHub(); flow.st.skipFormation = false; flow.pickMass(mass); flow.answerHub("white dwarf"); [[3.74, 0.3], [3.56, 2.6], [4.45, -2.2]].forEach(([logT, logL]) => flow.addPin({ logT, logL })); flow.start();
    const i = flow.st.stages.findIndex((s) => s.id === id); if (i < 0) throw new Error("no stage " + id); flow.enter(i);
    let p; let guard = 0; while ((p = flow.pending()) && guard++ < 6) flow.commit(p.i, p.a.kind === "massMeter" ? (p.a.min + p.a.max) / 2 : (p.a.choices || ["Explode first"])[0]);
    flow.setT(t); flow.st.playing = false; uiDirty = hrDirty = true; lastKm = null; transient.zoom = null; if (opts.snap !== false) life.reset(); return flow.view();
  },
  /** COMPARE straight to fraction t for a pair, answering the three picks with the first choice. */
  compare(pair, t = 1) {
    flow.toHub(); if (!flow.st.runs.length) flow.st.runs.push("1"); flow.openCompare(); const C = flow.cmp; for (const m of pair) C.toggle(m); C.begin();
    let q; let guard = 0; while ((q = C.pending()) && guard++ < 5) C.pick(q.id, q.choices[0]); C.c.t = t; C.c.step = t >= 1 ? "done" : "run"; C.c.playing = false; if (t >= 1) flow.compareDone(); uiDirty = hrDirty = true; lastKm = null;
  },
  openCard() { if (!flow.st.runs.length) flow.st.runs.push("1"); flow.openCard(); uiDirty = true; }, openTicket() { flow.openTicket(); uiDirty = true; },
  renderAt(tSec, dt = 1 / 60) { manualDt = dt; flowT = tSec; boilT = calm ? boilT : tSec; frame(tSec * 1000); },
  info: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, scene: cur ? cur.kind : "hub", strokes: (cur ? cur.strokes : 0) + bg.strokes, sceneStrokes: cur ? cur.strokes : 0, skyStrokes: bg.strokes, memTextures: renderer.info.memory.textures }),
  frameStats: () => ({ ...stats, samples: stats.samples.length }),
  /** Draw calls and texture memory as the GPU holds them (w x h x 4, a third more with a mip chain), Class Session layer apart. */
  sceneStats() {
    renderer.render(scene, camera);
    const info = renderer.info, seen = new Set(), mpG = scene.getObjectByName("vr-mp"); let bytes = 0;
    scene.traverse((o) => { if (mpG && (o === mpG || o.parent === mpG)) return; for (const m of [].concat(o.material || [])) for (const t of [m.map, m.uniforms && m.uniforms.map && m.uniforms.map.value]) if (t && t.image && !seen.has(t)) { seen.add(t); const mip = t.generateMipmaps && t.minFilter !== THREE.LinearFilter && t.minFilter !== THREE.NearestFilter; bytes += (t.image.width || 0) * (t.image.height || 0) * 4 * (mip ? 4 / 3 : 1); } });
    const mp = mpXr ? mpXr.stats() : null;
    return { drawCalls: info.render.calls, triangles: info.render.triangles, textureMB: +(bytes / 1048576).toFixed(2), mp, totalTextureMiB: +((bytes + (mp ? mp.vramBytes : 0)) / 1048576).toFixed(2) };
  },
  get mpXr() { return mpXr; },
  canvas, renderer, camera, world, get panel() { return panel; },
  /** Screen boxes (CSS px) of every visible 3D label's plate, for the overlap check. */
  labelRects() {
    const out = []; const r = canvas.getBoundingClientRect(); scene.updateMatrixWorld(); camera.updateMatrixWorld();
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion), up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    scene.traverseVisible((o) => {
      if (!o.isSprite || !o.userData.label || !o.userData.text || o.userData.text === "|" || o.material.opacity < 0.05) return; const d = o.userData;
      const p = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), sc = new THREE.Vector3().setFromMatrixScale(o.matrixWorld);
      const xs = [(d.x0 ?? 0) - o.center.x, (d.x1 ?? 1) - o.center.x].map((k) => k * sc.x), ys = [0.5 - (d.ph || 1) / 2 - o.center.y, 0.5 + (d.ph || 1) / 2 - o.center.y].map((k) => k * sc.y);
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (const ax of xs) for (const ay of ys) { const q = p.clone().addScaledVector(right, ax).addScaledVector(up, ay).project(camera); const X = r.left + (q.x + 1) / 2 * r.width, Y = r.top + (1 - q.y) / 2 * r.height; x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
      out.push({ text: d.text.replace(/\|$/, ""), x: x0, y: y0, w: x1 - x0, h: y1 - y0 });
    });
    return out;
  },
  /** CSS px per world unit at the scene origin (for the framing check), and the hero placement used this frame. */
  pxPerUnit() { sceneRegion(cur); camera.updateMatrixWorld(); const r = canvas.getBoundingClientRect(); const o = new THREE.Vector3(0, 0, 0); world.localToWorld(o); const q = camera.quaternion; const e = o.clone().add(new THREE.Vector3(1, 0, 0).applyQuaternion(q).multiplyScalar(world.scale.x));
    const a = o.clone().project(camera), b = e.project(camera); return { ppu: Math.hypot((b.x - a.x) / 2 * r.width, (b.y - a.y) / 2 * r.height), x: r.left + (a.x + 1) / 2 * r.width, y: r.top + (1 - a.y) / 2 * r.height }; },
  /** CSS px of the current star body's centre, plus the Teff the scene is drawing (for the hue check). */
  centerOf() {
    sceneRegion(cur); camera.updateMatrixWorld();   // a resize (screenshots fire one) resets the view offset until the next frame
    const b = cur && cur.body ? cur.body : cur ? cur.root : hub; let wp = b.getWorldPosition(new THREE.Vector3()), rpx = null, mu = null; const r = canvas.getBoundingClientRect();
    if (cur === life && life.star.visible) {   // the journey's star: the point of its surface nearest the camera (the disc centre when it fits; on a looming giant, the surface under the view)
      life.star.updateMatrixWorld(); const c = life.star.getWorldPosition(new THREE.Vector3()), rw = life.star.getWorldScale(new THREE.Vector3()).x, cp = camera.getWorldPosition(new THREE.Vector3());
      wp = c.clone().add(cp.clone().sub(c).normalize().multiplyScalar(rw * 0.999)); const a = c.clone().project(camera), e = c.clone().add(new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(rw)).project(camera); rpx = Math.hypot((e.x - a.x) / 2 * r.width, (e.y - a.y) / 2 * r.height);
      mu = 1; if (life.push > 0 && wp.clone().project(camera).y < -0.93) {   // only if the face-on point is below the view (a leftover of the old downward drop; a front-facing giant should already be in frame)
        const sx = Math.max(-0.9, Math.min(0.9, a.x)); for (let ny = -0.93; ny < 0.9; ny += 0.02) { const pt = new THREE.Vector3(sx, ny, 0.5).unproject(camera), d = pt.sub(cp).normalize(), oc = cp.clone().sub(c), bq = oc.dot(d), disc = bq * bq - (oc.lengthSq() - rw * rw);
          if (disc > 0 && -bq - Math.sqrt(disc) > 0) { wp = cp.clone().addScaledVector(d, -bq - Math.sqrt(disc)); break; } } }
      mu = wp.clone().sub(c).normalize().dot(cp.clone().sub(wp).normalize()); }   // mu: the view angle there (1 face-on); limb darkening reddens an oblique look
    const p = wp.project(camera);
    const v = flow && flow.st.screen === "stage" ? flow.view() : null; const row = v ? (v.cooling || v.row) : null;
    return { x: r.left + (p.x + 1) / 2 * r.width, y: r.top + (1 - p.y) / 2 * r.height, teff: row ? Math.pow(10, row.logT) : null, radiusPx: cur && cur.radius ? cur.radius : null, starPx: rpx, mu, scene: cur ? cur.kind : "hub" };
  },
};
// ---------------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp= or ?mplocal=1 ----------------
let mpLab = null, mpXr = null, mpXrLoading = false, xrMode = null, arGuard = null;
const mpLock = { on: false, reason: "" };
const MP_TIMELINE = /^(mass|start|play|restart|speed|finish|scrub|hub|skipForm)$/;   // predictions, pins, help, sound and the card stay the student's
const mpAnch = { si: 0, t: 0, ep: 0, at: 0 };   // the timeline anchor: stage and fraction at the last timeline action, its epoch and wall clock
function mpMark() { if (!flow) return; mpAnch.si = flow.st.si; mpAnch.t = Math.round(flow.st.t * 1e4) / 1e4; mpAnch.ep++; mpAnch.at = Date.now(); }
/** True (and says why) while the Class Session holds the timeline: Demo Lock, Observer or Freeze. */
function mpSay() { if (!mpLock.on) return false; transient.skip = mpLock.reason || "Teacher is driving"; transient.skipUntil = clock + 3; uiDirty = true; return true; }
function mpState() {
  const st = flow.st, on = st.screen === "stage";
  return { screen: on ? "stage" : "hub", mass: on ? st.mass : "", skip: on && !!st.skipped, si: mpAnch.si, t: mpAnch.t, playing: !!st.playing, speed: st.speed || 1, ep: mpAnch.ep, at: mpAnch.at };
}
// the seat: where the viewer stood when the stage was placed, facing it
function mpAnchor() { const d = XR_STAGE.dist, y = xrPlace.yaw || 0; return { x: xrPlace.pos.x + Math.sin(y) * d, y: xrPlace.eyeY || 1.6, z: xrPlace.pos.z + Math.cos(y) * d, yaw: y }; }
const mpEnvironment = () => [bg.root];
async function ensureMpXr() {
  if (!mpLab || mpXr || mpXrLoading || !mpLab.boot.rt) return;
  mpXrLoading = true;
  try {
    mpXr = await mpLab.attachXr(THREE, {
      renderer, scene, camera, anchor: mpAnchor, environment: mpEnvironment, peerRing: mpLab.adapter.peerRing, backdropColor: "#050a1e",
      // the strip sits low, just right of centre under the star (30 deg down, 10 deg right), clear of the panel on the left, the
      // classmates on the right and the screen edge, tilted up to the eye
      hudFollow: () => { const a = mpAnchor(), c = Math.cos(a.yaw), sn = Math.sin(a.yaw), lx = 0.15, lz = -0.85; return { pos: [a.x + lx * c + lz * sn, a.y - 0.5, a.z - lx * sn + lz * c], yaw: a.yaw - 0.17, pitch: -0.5 }; },
      isAr: () => xrMode === "immersive-ar", reducedMotion: () => calm,
      hands: () => [0, 1].map((i) => { const st = xin.ctrl[i]; return st && st.source ? gripWorld(i) : null; })
    });
  } catch (e) { console.warn("Stellar Life: Class Session layer unavailable", e); }
  mpXrLoading = false;
}
function mpFrame(dt, cam, presenting) {
  if (!arGuard && xrMode === "immersive-ar" && mpLab) arGuard = mpLab.arGuard(THREE, scene);
  if (arGuard) arGuard(xrMode === "immersive-ar" && !mpXr);   // AR without the presence layer: an opaque room, never a bare camera feed
  if (!mpXr) return;
  const g = scene.getObjectByName("vr-mp"); if (g) g.visible = presenting;
  if (presenting) mpXr.frame(dt, cam);
  else if (mpXr.passthrough.on) mpXr.passthrough.setPassthrough(false);
  if (!renderer.xr.isPresenting && !mpXr.passthrough.on && renderer.getClearAlpha() !== 0) renderer.setClearAlpha(0);   // the page: the sl.css wash shows through, as solo
}
if (["board", "teacher", "mp", "mplocal"].some((k) => q.has(k))) {
  (async () => {
    for (let waited = 0; !flow && waited < 30000; waited += 50) await new Promise((r) => setTimeout(r, 50));   // the star data first: the adapter's first state needs the flow
    if (!flow) throw new Error("star data did not load within 30 s");
    const { startSlMp } = await import("./sl-mp.js?v=20261212a");
    mpLab = await startSlMp({
      state: mpState, masses: () => Object.keys(tracks || {}), run: () => ({ screen: flow.st.screen, mass: flow.st.mass }),
      toHub() { flow.toHub(); onStageChange(); },
      startRun(m, skip) { flow.pickMass(m); flow.start({ skip }); onStageChange(); },
      jump(si, t, playing, speed, secs) {
        const st = flow.st; flow.setSpeed(speed);
        if (si != null) { flow.jump(si, t); st.playing = playing; if (playing && secs > 0 && st.phase === "play") flow.tick(secs); onStageChange(); }
        else if (st.phase === "play") st.playing = playing;
        uiDirty = hrDirty = true;
      },
      adopt(s) { mpAnch.si = s.si; mpAnch.t = s.t; mpAnch.ep = s.ep; mpAnch.at = s.at; },
      setLockedUI(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; document.body.classList.toggle("sl-mp-locked", mpLock.on); uiDirty = true; },
      anchor: mpAnchor, environment: mpEnvironment, sceneStats: () => stellarHook.sceneStats(), applyPassthrough: () => { if (mpXr) mpXr.applyPolicy(); },
      hostStyle: {}
    });
    if (mpLab) { const play0 = lanes.play.bind(lanes); lanes.play = (i) => { if (!mpSay()) play0(i); }; }   // a locked student's lane never flies in
    if (mpLab && xrSim) ensureMpXr();
  })().catch((e) => console.warn("Stellar Life: Class Session unavailable", e));
}

/* manual (test) mode: the baked star textures are fetched first, so a headless check never samples a texture that has not arrived; live mode loads them one stage early */
window.__stellar = stellarHook;
