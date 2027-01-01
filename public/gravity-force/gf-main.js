// Gravity Force Lab VR: entry point. Renderer, the five scenes, the page panel and WebXR (Quest 3 controllers and hands).
// Flat screens (phone, tablet, Chromebook, laptop) get the same scenes with an HTML panel; every scene is completable
// without a headset (spec T17). Headset: Enter VR shows only when immersive-vr is supported, like Night Sky.
import * as THREE from "../vendor/three/three.module.min.js";
import { XRInput } from "../night-sky/ns-input.js";
import { parseState, serializeState, canSetHelp } from "./gf-state.js";
import { renderPanel, helpButtons } from "./gf-panel.js";
import { createLab, sceneModel, controlsFor, act, SCENE_ORDER, S1, clampDist, SORT_CARDS, tabsFor, TAB_ORDER, VIEWS_OF, pretty, s3MoveTo, s3Walk, padCenter, S3_WALK } from "./gf-scenes.js";
import { LabView, VIEWS } from "./gf-view.js";
import { XRPanel, readPads, panelInputAt, panelPoseReady, rigTeleport, rigGlide, rigOrigin } from "./gf-xr.js";

const $ = (id) => document.getElementById(id);
const q = new URLSearchParams(location.search);
const statusEl = $("gfStatus");
const fail = (msg) => { if (statusEl) { statusEl.hidden = false; statusEl.textContent = msg; } };
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const lab = createLab(parseState(location.search));
{ const v = q.get("view"); if (v && VIEWS_OF[v] === lab.url.scene) lab.view = v; }
lab.calm = q.get("calm") === "1" || (typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
const canvas = $("gfCanvas");
let renderer;
// Class Session (multiplayer) only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1. alpha only then (Class Passthrough clears to
// alpha 0); solo keeps its opaque context byte for byte. ?xrsim=1 in a class context previews classmates on the page.
const MP_CTX = ["board", "teacher", "mp", "mplocal", "mplite"].some((k) => q.has(k)), MP_PREVIEW = MP_CTX && q.get("xrsim") === "1";
// the class preview is a mono headset view: no panel, no top bar, no page HUD, the eye where a standing student's head is
const MP_EYE = { pos: [0, 1.6, 0.35], tgt: [0, 1.25, -1.5], fov: 78 };
if (MP_PREVIEW) { document.body.classList.add("gf-noui", "gf-xrsim"); const top = document.getElementById("gfTop"); if (top) top.style.display = "none"; }
const mpLock = { on: false, reason: "" }, mpRay = new THREE.Raycaster(); let mpLayer = null, mpBoot = null;
const mpToast = (m) => { if (!statusEl) return; statusEl.hidden = false; statusEl.textContent = m; clearTimeout(mpToast.t); mpToast.t = setTimeout(() => { if (statusEl.textContent === m) statusEl.hidden = true; }, 2400); };
let mpKeys = null; // the adapter's synced keys, set when it boots
const mpSnap = () => (mpKeys ? JSON.stringify(mpKeys.map((k) => lab.url[k])) : "");
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: MP_CTX, powerPreference: "high-performance", preserveDrawingBuffer: q.has("shot") }); }
catch (e) { fail("This device could not start 3D graphics (WebGL). The panel still works."); }
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(46, 1, 0.02, 200);
const view = new LabView(THREE); scene.add(view.root);
view.calm = lab.calm;
if (renderer) { renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType("local-floor"); renderer.setClearColor(0x050a1e, 1); }

// ---------------- state, URL and actions ----------------
function syncUrl() { const s = serializeState(lab.url) + (lab.view ? (serializeState(lab.url) ? "&" : "") + "view=" + lab.view : ""); history.replaceState(null, "", location.pathname + (s ? "?" + s : "")); }
function doAct(id) {
  if (!id) return; const before = lab.url.scene + lab.view;
  // Class Session lock: an action that would change a shared input is undone at once (predictions, help, views stay free)
  const keep = mpLock.on ? { snap: mpSnap(), url: { ...lab.url }, view: lab.view } : null;
  if (keep && act(lab, id, canSetHelp) && mpSnap() !== keep.snap) { Object.assign(lab.url, keep.url); lab.view = keep.view; mpToast(mpLock.reason || "Teacher is demoing"); renderPanelDom(); return; }
  if (keep) { syncUrl(); renderPanelDom(); return; }
  if (act(lab, id, canSetHelp)) { if (lab.url.scene + lab.view !== before) { viewOff.yaw = 0; viewOff.pitch = 0; } syncUrl(); renderPanelDom(); }
}
window.__gf = { lab, act: doAct, model: () => sceneModel(lab), ctr: () => controlsFor(lab), frames: 0, models: null, view, camera };
addEventListener("gf-models", (e) => { window.__gf.models = e.detail; });

// ---------------- page panel ----------------
const panelEl = $("gfPanel"); let domKey = "";
function tabsOf() { return tabsFor(lab); }
function helpsOf() { return helpButtons(lab.url).map((h) => ({ id: "help:" + h.level, label: h.label, on: h.selected, disabled: !h.enabled })); }
function dialHtml(r) {
  if (!r) return "";
  const one = (label, main, sub, unit) => `<div class="gf-dial"><p class="gf-dial-label">${esc(label)}</p><p class="gf-dial-main${String(main).length > 9 ? " long" : ""}">${esc(pretty(main))}</p>${sub ? `<p class="gf-dial-sub">${esc(sub)}</p>` : unit ? `<p class="gf-dial-unit">${esc(unit)}</p>` : ""}</div>`;
  return `<div class="gf-dials">${one(r.label, r.main, r.sub, r.unit)}${r.second ? one(r.second.label, r.second.main) : ""}</div>`;
}
function renderPanelDom(force = false) {
  const M = sceneModel(lab); const ctr = controlsFor(lab);
  const key = JSON.stringify([M.title, M.lines, M.cards, M.predict, M.reveal, M.result, M.readout, ctr, lab.url.help, lab.url.lock, M.sort, M.sortReveal, lab.whyCard, lab.wrongCard, M.link, M.tryLink, lab.massMode, M.tiles, M.pins, M.log, M.weight]);
  if (!force && key === domKey) return; domKey = key;
  const P = M.predict || { ids: [], chips: [] };
  const chips = P.ids.map((id, i) => { const lab_ = P.chips[i]; const on = P.order ? (P.progress || []).includes(lab_) : P.picked === lab_; const n = P.order && on ? `${P.progress.indexOf(lab_) + 1}. ` : "";
    return `<button type="button" class="gf-chip${on ? " on" : ""}" data-act="predict:${esc(id)}" aria-pressed="${on}"${P.order && P.picked != null ? " disabled" : ""}>${esc(n + lab_)}</button>`; }).join("");
  const reveal = M.reveal ? `<div class="gf-reveal"><p><span>You picked</span>${esc(M.reveal.picked)}</p><p><span>The model</span>${esc(M.reveal.model)}</p>${M.result ? `<p class="gf-result">${esc(M.result)}</p>` : ""}${M.followUp ? `<p class="gf-follow">${esc(M.followUp)}</p>` : ""}</div>` : "";
  const groups = {}; for (const c of ctr.filter((c) => !/^sort:/.test(c.id))) { const g = c.group || (c.id === "reset" || c.id === "next" ? "nav" : "main"); (groups[g] = groups[g] || []).push(c); }
  const btns = (list) => list.map((c) => `<button type="button" class="gf-btn${c.on ? " on" : ""}${c.primary ? " primary" : ""}" data-act="${esc(c.id)}"${c.disabled ? " disabled" : ""} aria-pressed="${!!c.on}">${esc(c.label)}</button>`).join("");
  const wt = M.weight ? `<label class="gf-wt"><span>Your Earth ${M.weight.unit === "kg" ? "mass" : "weight"}</span><input id="gfWt" type="number" inputmode="numeric" min="${M.weight.min}" max="${M.weight.max}" step="1" placeholder="${M.weight.unit === "kg" ? "e.g. 60" : "e.g. 130"}" value="${M.weight.value == null ? "" : M.weight.value}" aria-label="Your Earth weight in ${M.weight.unit === "kg" ? "kilograms" : "pounds"}"><span>${M.weight.unit}</span></label>` : "";
  const whoHtml = groups.who ? `<div class="gf-controls" data-group="who">${wt}${btns(groups.who)}</div>` : "";   // S3: weight entry and Use robot, near the top
  const ctrHtml = ["a", "b", "main", "nav"].filter((g) => groups[g]).map((g) => `<div class="gf-controls" data-group="${g}">${g === "a" || g === "b" ? `<span class="gf-glabel">${g.toUpperCase()}</span>` : ""}${btns(groups[g])}</div>`).join("");
  const log = M.log && M.log.rows.length ? `<div class="gf-log"><p class="gf-cardtitle">${esc(M.log.title)}</p><table>${M.log.rows.map((r) => `<tr><th>${esc(r.name)}</th><td>${esc(r.main)}</td><td>${esc(r.sub)}</td></tr>`).join("")}</table></div>` : "";
  const why = lab.whyCard && M.why ? `<div class="gf-card"><p>${esc(M.why.text)}</p><p class="gf-foot">${esc(M.why.foot)}</p></div>` : "";
  const wrong = (lab.wrongCard || M.view === "sort") && M.wrong ? `<div class="gf-card"><p class="gf-cardtitle">What the picture gets wrong</p><ol>${M.wrong.map((w) => `<li>${esc(w)}</li>`).join("")}</ol></div>` : "";
  const sort = M.view === "sort" ? `<div class="gf-sort"><p class="gf-cardtitle">${esc(M.sub)}</p>${M.sort.map((c) => { const r = M.sortReveal.find((x) => x.id === c.id);
    return `<div class="gf-sortrow"><p>${esc(c.text)}</p><div class="gf-bins"><button type="button" class="gf-chip${c.picked === "real" ? " on" : ""}" data-act="sort:${c.id}:real">Real</button><button type="button" class="gf-chip${c.picked === "model" ? " on" : ""}" data-act="sort:${c.id}:model">Model</button></div>${r ? `<p class="gf-why">You picked ${esc(r.picked)}. ${esc(r.why)}</p>` : ""}</div>`; }).join("")}</div>` : "";
  const notes = (M.notes || []).length ? `<details class="gf-notes"><summary>Honest notes</summary>${M.notes.map((n) => `<p>${esc(n)}</p>`).join("")}</details>` : "";
  const link = M.link ? `<p><a class="gf-link" href="${esc(M.link.href)}">${esc(M.link.label)}</a></p>` : "";
  const tryL = M.tryLink && lab.issStep !== "ride" ? `<p><a class="gf-link" href="${esc(M.tryLink.href)}">${esc(M.tryLink.label)}: Newton's Cannonball Fire</a></p>` : "";
  const tabs = tabsOf().map((t) => `<button type="button" class="gf-tab${t.on ? " on" : ""}" data-act="${t.id}"${t.disabled ? " disabled" : ""} aria-pressed="${t.on}">${esc(t.label)}</button>`).join("");
  panelEl.innerHTML = `<nav class="gf-tabs" aria-label="Scenes">${tabs}</nav>
    <p class="gf-kicker">${esc(M.kicker)}</p><h2 class="gf-title">${esc(M.title)}</h2>
    ${(M.cards || []).map((c) => `<p class="gf-cardline">${esc(c)}</p>`).join("")}${whoHtml}
    ${M.predict ? `<div class="gf-q"><p class="gf-qtext">Predict: ${esc(P.text)}</p><div class="gf-chips">${chips}</div></div>` : ""}${reveal}${M.view === "sort" && M.result ? `<p class="gf-result">${esc(M.result)}</p>` : ""}
    ${dialHtml(M.readout)}${log}${eqHtml(M)}
    <div class="gf-lines">${(M.lines || []).map((l) => `<p>${esc(l)}</p>`).join("")}</div>${why}${M.view === "sort" ? "" : wrong}${link}${tryL}
    ${M.view === "sort" ? sort + wrong + ctrHtml : ctrHtml + sort}
    <div class="gf-eqwrap${lab.eqHidden || M.view ? " hidden" : ""}"><p class="gf-cardtitle">${lab.url.help >= 1 ? "Equation" : "Help level"}</p>${M.eqNote && lab.url.help >= 2 ? `<p class="gf-foot">${esc(M.eqNote)}</p>` : ""}<div id="gfEq"></div></div>${notes}`;
  renderPanel($("gfEq"), { ...M.eq, help: lab.url.help, lock: lab.url.lock, previous: lab.prevEq && lab.prevEq.scene === M.scene ? lab.prevEq : undefined });
  lab.prevEq = { ...M.eq, scene: M.scene };
  if (mpLock.on) { const n = document.createElement("p"); n.className = "mp-lock-note"; n.setAttribute("role", "status"); n.textContent = mpLock.reason || "Teacher is demoing"; panelEl.prepend(n); } // Class Session: predictions stay open, shared inputs are held
}
/** S6: the live equation tiles and the Pin it graph (Leo's round 8 frame). */
function eqHtml(M) {
  if (!M.tiles) return "";
  const tile = (t) => `<div class="gf-etile${t.glow ? " glow" : ""}"><span class="gf-esym">${esc(pretty(t.sym))}</span><span class="gf-eval">${esc(pretty(t.val))}</span><span class="gf-eunit">${esc(pretty(t.unit))}</span></div>`;
  const [G, m1, m2, r] = M.tiles;
  const pins = M.pins.map((p, i) => { const x = 34 + 236 * p.dist / 4, y = 150 - 130 * Math.min(1.2, p.pull) / 1.2; return `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="9" fill="#E8A85A"/><text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#2A2420">${i + 1}</text></g>`; }).join("");
  const ticks = [1, 2, 3, 4].map((d) => `<text x="${34 + 236 * d / 4}" y="168" text-anchor="middle">${d}</text>`).join("") + [[1, "1"], [0.5, "1/2"], [0.25, "1/4"]].map(([v, l]) => `<text x="28" y="${(150 - 130 * v / 1.2 + 4).toFixed(1)}" text-anchor="end">${l}</text>`).join("");
  return `<div class="gf-eqlive"><p class="gf-cardtitle">The equation</p>
    <div class="gf-erow"><span class="gf-ef">F =</span>${tile(G)}<span class="gf-eop">\u00D7</span><div class="gf-efrac"><div class="gf-enum">${tile(m1)}<span class="gf-eop">\u00D7</span>${tile(m2)}</div><div class="gf-eden">${tile(r)}${r.bubble ? `<span class="gf-bubble">${esc(pretty(r.bubble))}</span>` : ""}</div></div></div>
    <p class="gf-eresult">F = ${esc(pretty(M.force))}, ${esc(M.forceSub)}</p>
    <div class="gf-pin"><p class="gf-cardtitle">${esc(M.pinTitle)} <span>${M.pins.length} ${M.pins.length === 1 ? "pin" : "pins"}</span></p>
    <svg viewBox="0 0 290 196" role="img" aria-label="${esc(M.pinY)} against ${esc(M.pinX)}"><path d="M34 20 V150 H274" fill="none" stroke="#6B6158" stroke-width="2"/>${ticks}<text x="154" y="190" text-anchor="middle">${esc(M.pinX)}</text>${pins}</svg></div></div>`;
}
panelEl.addEventListener("change", (e) => { if (e.target && e.target.id === "gfWt") { const v = e.target.value.trim(); doAct(v === "" ? "wt:clear" : "wt:set:" + v); renderPanelDom(true); } });
panelEl.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target && e.target.id === "gfWt") e.target.blur(); });
panelEl.addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  if (b.dataset.act) doAct(b.dataset.act); else if (b.dataset.helpLevel != null) doAct("help:" + b.dataset.helpLevel);
});

// ---------------- flat camera, drag and keys ----------------
const viewOff = { yaw: 0, pitch: 0 }; const layout = { w: 1, h: 1, phone: false };
function resize() {
  layout.phone = innerWidth < 760 && innerHeight > innerWidth * 0.9;
  document.body.classList.toggle("gf-phone", layout.phone);
  const r = canvas.getBoundingClientRect(); layout.w = Math.max(1, r.width); layout.h = Math.max(1, r.height);
  if (!renderer || renderer.xr.isPresenting) return;
  renderer.setSize(layout.w, layout.h, false); camera.aspect = layout.w / layout.h;
  const pr = !layout.phone ? panelEl.getBoundingClientRect() : null;
  if (pr && pr.width) { const free = pr.left; camera.setViewOffset(layout.w, layout.h, (layout.w - free) / 2, 0, layout.w, layout.h); } else camera.clearViewOffset();
  camera.updateProjectionMatrix();
}
addEventListener("resize", resize);
const camEase = { pos: new THREE.Vector3(), tgt: new THREE.Vector3(), fov: 44, ready: false };
function flatCamera(dt) {
  if (MP_PREVIEW) { camera.position.set(...MP_EYE.pos); camera.fov = MP_EYE.fov; camera.lookAt(...MP_EYE.tgt); camera.updateProjectionMatrix(); return; }
  const sc = lab.url.scene; let V = VIEWS[sc]; if (sc === "iss" && lab.issStep === "station") V = VIEWS.issStation; if (lab.view === "sort" && sc === "well") V = VIEWS.sort;
  const tgt = new THREE.Vector3(...V.target), pos = new THREE.Vector3(...V.pos);
  if (sc === "weigh") { const on = lab.url.who === "robot" ? lab.url.world : lab.s3.on; const x = on ? padCenter(on).x : Math.max(-1.24, Math.min(1.24, lab.s3.pos.x)); tgt.x += x; pos.x += x * 0.85; }
  const pr = !layout.phone ? panelEl.getBoundingClientRect() : null;
  const visW = pr && pr.width ? pr.left : layout.w;
  const effAspect = visW / layout.h;
  const ride = sc === "iss" && lab.issStep !== "station";
  const base = layout.phone ? (sc === "weigh" ? 1.85 : sc === "pull" ? 2.05 : ride ? 1.35 : 1.7) : 1.6;
  const pull = Math.min(2.35, Math.max(1, base / Math.max(0.3, effAspect)));
  const fovBump = (effAspect < 1.05 && !ride) ? (layout.phone ? 1.14 : 1.08) : 1;
  const fov = Math.min(64, V.fov * fovBump);
  const off = pos.clone().sub(tgt).multiplyScalar(pull); const sph = new THREE.Spherical().setFromVector3(off); sph.theta += viewOff.yaw; sph.phi = Math.min(Math.PI * 0.49, Math.max(0.2, sph.phi + viewOff.pitch));
  const goalPos = tgt.clone().add(new THREE.Vector3().setFromSpherical(sph));
  if (!camEase.ready) { camEase.pos.copy(goalPos); camEase.tgt.copy(tgt); camEase.fov = fov; camEase.ready = true; }
  else { const k = 1 - Math.exp(-8 * Math.max(0.001, dt || 0.016)); camEase.pos.lerp(goalPos, k); camEase.tgt.lerp(tgt, k); camEase.fov += (fov - camEase.fov) * k; }
  camera.position.copy(camEase.pos); camera.fov = camEase.fov; camera.lookAt(camEase.tgt); camera.updateProjectionMatrix();
}
const ray = new THREE.Raycaster(); let drag = null;
function ndc(e) { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
canvas.style.touchAction = "none";
canvas.addEventListener("pointerdown", (e) => {
  canvas.setPointerCapture(e.pointerId); ray.setFromCamera(ndc(e), camera);
  if (MP_PREVIEW && mpLayer && mpLayer.select({ origin: ray.ray.origin.clone(), dir: ray.ray.direction.clone() }, mpRay)) return; // the Class Session strip in the preview
  let hit = ray.intersectObjects(view.pickables(lab.url.scene), false)[0];
  if (hit && mpLock.on && lab.url.scene === "pull") { mpToast(mpLock.reason || "Teacher is demoing"); hit = null; } // the Moon distance is shared
  drag = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false, what: hit ? (lab.url.scene === "pull" ? "moon" : lab.url.scene === "weigh" ? "pad" : "start") : "look", pad: hit && hit.object.userData.world, yaw: viewOff.yaw, pitch: viewOff.pitch };
});
canvas.addEventListener("pointermove", (e) => {
  if (!drag || e.pointerId !== drag.id) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 5) drag.moved = true;
  if (drag.what === "moon") { ray.setFromCamera(ndc(e), camera); const p = new THREE.Vector3(); if (ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -view.s1.z), p)) moveMoon(p.x); }
  else if (drag.what === "look" && drag.moved) { viewOff.yaw = Math.max(-0.5, Math.min(0.5, drag.yaw - dx * 0.004)); viewOff.pitch = Math.max(-0.3, Math.min(0.3, drag.pitch - dy * 0.004)); }
});
const endDrag = (e) => { if (!drag || e.pointerId !== drag.id) return; if (drag.what === "moon") syncUrl(); if (drag.what === "pad" && !drag.moved && drag.pad && e.type === "pointerup") doAct("world:" + drag.pad); if (lab.view !== "sort" && (drag.what === "start" || (!drag.moved && lab.url.scene === "well"))) doAct("flick"); drag = null; renderPanelDom(); };
canvas.addEventListener("pointerup", endDrag); canvas.addEventListener("pointercancel", endDrag);
let lastTick = Math.round(lab.url.dist);
function moveMoon(x) {
  const d = clampDist((x - view.s1.x0) / S1.startM); if (d === lab.url.dist) return; lab.url.dist = d;
  const t = Math.round(d); if (Math.abs(d - t) < 0.04 && t !== lastTick) { lastTick = t; tick(); } renderPanelDom();
}
// S3 "my weight": WASD or the arrow keys walk you around the pads (held keys, read every frame)
const WALK_KEYS = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };
const held = new Set();
const walking = () => lab.url.scene === "weigh" && lab.url.who !== "robot" && !lab.view;
addEventListener("keyup", (e) => { held.delete(String(e.key).toLowerCase()); });
addEventListener("blur", () => held.clear());
function walkFrame(dt) {
  if (!held.size || !walking()) return; let dx = 0, dz = 0;
  for (const k of held) { const v = WALK_KEYS[k]; if (v) { dx += v[0]; dz += v[1]; } }
  const l = Math.hypot(dx, dz); if (!l) return; const st = S3_WALK.speed * dt / l;
  if (s3Walk(lab, dx * st, dz * st)) { syncUrl(); renderPanelDom(); }
}
addEventListener("keydown", (e) => {
  if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
  if (walking() && WALK_KEYS[String(e.key).toLowerCase()] && !e.metaKey && !e.ctrlKey && !e.altKey) { held.add(String(e.key).toLowerCase()); e.preventDefault(); return; } if (e.target && e.target.closest && e.target.closest("button") && (e.key === " " || e.key === "Enter")) return;
  const sc = lab.url.scene;
  if (/^[1-7]$/.test(e.key)) { const [s2, v2] = TAB_ORDER[+e.key - 1]; doAct(v2 ? "view:" + v2 : "scene:" + s2); }
  else if (sc === "pull" && (e.key === "ArrowRight" || e.key === "ArrowLeft")) { doAct(e.key === "ArrowRight" ? "dist:farther" : "dist:closer"); e.preventDefault(); }
  else if (e.key === " ") { doAct(sc === "pull" ? "pin" : sc === "well" && lab.view !== "sort" ? "flick" : ""); e.preventDefault(); }
  else if (e.key === "c" || e.key === "C") doAct("calm");
  else if ((e.key === "e" || e.key === "E") && lab.url.help >= 1) { lab.eqHidden = !lab.eqHidden; renderPanelDom(true); }
});

// ---------------- WebXR ----------------
let xrSession = null; const vrBtn = $("gfVR"), vrNote = $("gfVRNote");
const panel = new XRPanel(THREE); scene.add(panel.mesh); window.__gf.panel = panel;   // scene child, world-locked; never parented to the camera
window.__gf.drawPanel = () => { const M = sceneModel(lab); M.whyOpen = lab.whyCard; M.wrongOpen = lab.wrongCard; panel.draw(M, controlsFor(lab), tabsOf(), helpsOf(), true); };
async function checkXr() {
  let ok = false; if (navigator.xr && navigator.xr.isSessionSupported) { try { ok = await navigator.xr.isSessionSupported("immersive-vr"); } catch { ok = false; } }
  if (vrBtn) vrBtn.hidden = !ok; if (vrNote) vrNote.hidden = ok;
}
let placed = false; let xrPoseFrames = 0; let lastSceneKey = "";
// S3 walking in the headset: real steps always count; the rig offset (teleport to a pad, right-stick glide) lets a small
// room reach every pad. world = room + rig. Leaving S3 puts the rig back to 0.
let baseRef = null; let rig = { x: 0, z: 0 }; let rigKey = "0,0";
function applyRig() {
  const k = rig.x.toFixed(4) + "," + rig.z.toFixed(4); if (k === rigKey || !baseRef || typeof XRRigidTransform === "undefined") return; rigKey = k;
  try { renderer.xr.setReferenceSpace(baseRef.getOffsetReferenceSpace(new XRRigidTransform(rigOrigin(rig)))); } catch (err) { console.warn(err); }
}
window.__gf.rig = () => ({ ...rig });
if (vrBtn) vrBtn.addEventListener("click", async () => {
  if (xrSession) { await xrSession.end(); return; }
  try {
    // immersive-ar (passthrough) only inside a live Class Session on a capable headset, one immersive-vr retry; solo stays immersive-vr
    const opts = { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] };
    let session = null; gfXrMode = "immersive-vr";
    if (mpBoot && mpBoot.arOk && mpBoot.rt && mpBoot.rt.st.live) { try { session = await navigator.xr.requestSession("immersive-ar", opts); gfXrMode = "immersive-ar"; } catch (e) { console.warn("Gravity Force: immersive-ar refused, using immersive-vr", e); } }
    if (!session) session = await navigator.xr.requestSession("immersive-vr", opts);
    xrSession = session; placed = false; xrPoseFrames = 0; lastSceneKey = ""; panel.userMoved = false; panelGrab = null; pokePrev[0] = pokePrev[1] = null;
    session.addEventListener("end", () => { xrSession = null; baseRef = null; rig = { x: 0, z: 0 }; rigKey = "0,0"; panel.mesh.visible = false; vrBtn.querySelector(".lbl").textContent = "Enter VR"; resize(); });
    camera.clearViewOffset(); await renderer.xr.setSession(session); vrBtn.querySelector(".lbl").textContent = "In VR";
    baseRef = renderer.xr.getReferenceSpace(); rig = { x: 0, z: 0 };
  } catch (err) { xrSession = null; console.warn(err); fail("Could not start VR: " + (err && err.message ? err.message : err)); }
});
const xdrag = [null, null]; let paused = false;
function tick(src) { const srcs = src ? [src] : (xrSession ? [...xrSession.inputSources] : []); for (const s of srcs) { const h = s && s.gamepad && s.gamepad.hapticActuators && s.gamepad.hapticActuators[0]; if (h && h.pulse) h.pulse(0.4, 25); } }
const xin = renderer ? new XRInput(THREE, renderer, scene, {
  onSelectStart: (i, r) => {
    if (mpLayer && mpLayer.select(r, mpRay)) return; // the Class Session strip sits in front of the lab
    const ev = panelInputAt(panel, r.origin, r.dir, null, "select");
    if (ev.grab) { tryPanelGrab(i, r, "pinch"); return; }
    if (ev.click) { doAct(ev.click); return; } if (ev.id === "panel") return;
    const hit = new THREE.Raycaster(r.origin, r.dir).intersectObjects(view.pickables(lab.url.scene), false)[0];
    if (hit && mpLock.on && lab.url.scene === "pull") { mpToast(mpLock.reason || "Teacher is demoing"); return; }
    if (hit) xdrag[i] = lab.url.scene === "pull" ? "moon" : "start";
    else if (lab.url.scene === "well" && lab.view !== "sort") xdrag[i] = "start";
  },
  onSelectEnd: (i) => { if (xdrag[i] === "start") doAct("flick"); if (xdrag[i] === "moon") syncUrl(); xdrag[i] = null; },
  onScrubHours: (dh) => { if (panelGrab || paused || lab.url.scene !== "pull" || mpLock.on) return; lab.url.dist = clampDist(lab.url.dist + dh * 2); renderPanelDom(); },
  onTogglePanel: () => { panel.mesh.visible = !panel.mesh.visible; },
  onHover: (i, r) => {
    const id = panel.pick(r.origin, r.dir); if (i === 1 || id) panel.hover = id && id !== "panel" ? id : null;
    if (xdrag[i] === "moon") { const p = new THREE.Vector3(); if (new THREE.Ray(r.origin, r.dir).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), view.s1.z * -1), p)) moveMoon(p.x); }
  },
}) : null;
const padPrev = {};
let panelGrab = null; const pokePrev = [null, null];
function pokePanel() {
  if (!xin) return;
  for (let i = 0; i < 2; i++) {
    const st = xin.ctrl[i]; let id = null;
    const tip = st && st.handInput && st.hand && st.hand.joints && st.hand.joints["index-finger-tip"];
    if (tip && !panelGrab && !st.selecting) {
      const p = tip.getWorldPosition ? tip.getWorldPosition(new THREE.Vector3()) : null;
      id = p ? panel.poke(p) : null;
      if (id && id !== "panel" && id !== pokePrev[i]) doAct(id);
    }
    pokePrev[i] = id && id !== "panel" ? id : null;
  }
}
function headYawOf(xc) { const d = new THREE.Vector3(0, 0, -1).applyQuaternion(xc.getWorldQuaternion(new THREE.Quaternion())); return Math.atan2(-d.x, -d.z); }
function gripWorld(i) { const st = xin && xin.ctrl[i]; if (!st) return null; const obj = st.grip || st.c; obj.updateMatrixWorld(); return obj.getWorldPosition(new THREE.Vector3()); }
function tryPanelGrab(i, r, why) {
  const st = xin && xin.ctrl[i]; if (!st || panelGrab) return false;
  const ev = panelInputAt(panel, r && r.origin, r && r.dir, gripWorld(i), why === "pinch" ? "select" : "grip");
  if (!ev.grab) return false;
  const obj = st.c; panel.beginGrab(obj); panelGrab = { i, obj }; return true;
}
function updatePanelGrab(hp, yaw) {
  if (!xin) return;
  for (let i = 0; i < 2; i++) {
    const st = xin.ctrl[i]; if (!st) continue;
    const squeezing = !!st.squeeze; const pinching = !!(st.selecting && st.handInput);
    if (panelGrab && panelGrab.i === i) {
      if (!squeezing && !pinching) { panel.pinInWorld(hp); panelGrab = null; }
      else panel.followGrab(panelGrab.obj);
      return;
    }
    if (squeezing && !panelGrab) tryPanelGrab(i, xin.rayOf(i), "grip");
  }
}
function headQuatOf(xc) { return xc.getWorldQuaternion(new THREE.Quaternion()); }
function sceneKeyOf() { return (lab.url.scene || "") + ":" + (lab.view || ""); }
function spawnPanel(hp, hq) { panel.spawnInView(hp, hq); panel.mesh.visible = true; placed = true; }
let xrDt = 0.016;
function xrWalk(hp, hq, xc, ev) {
  const s3 = lab.s3;
  if (lab.url.scene !== "weigh" || lab.view) { s3.teleport = null; if (rig.x || rig.z) { hp.x -= rig.x; hp.z -= rig.z; rig = { x: 0, z: 0 }; applyRig(); } return; }
  if (lab.url.who === "robot") { s3.teleport = null; return; }
  if (s3.teleport) {   // a Step on button, the left stick, Step off or Reset: land the head on the spot, keep real steps after
    const t = s3.teleport; s3.teleport = null;
    const next = t.home ? { x: 0, z: 0 } : rigTeleport(rig, hp, t); hp.x += next.x - rig.x; hp.z += next.z - rig.z; rig = next; applyRig();
    if (!panel.userMoved) spawnPanel(hp, hq);
    return;
  }
  if (!panelGrab && (ev.stickX || ev.stickY)) { const r = rigGlide(rig, ev.stickX, ev.stickY, headYawOf(xc), xrDt); if (r !== rig) { rig = r; applyRig(); } }
  if (s3MoveTo(lab, hp.x, hp.z)) { syncUrl(); renderPanelDom(); tick(); }
}
function xrFrame() {
  const xc = renderer.xr.getCamera(); const hp = new THREE.Vector3(); xc.getWorldPosition(hp);
  const hq = headQuatOf(xc);
  xrPoseFrames++;
  if (!placed && panelPoseReady(hp, xrPoseFrames)) spawnPanel(hp, hq);
  updatePanelGrab(hp, headYawOf(xc));
  // World-locked: do not move the panel with the head. Only spawn, grab, or "bring panel here" may change it.
  pokePanel();
  const ev = readPads(xrSession ? [...xrSession.inputSources] : [], padPrev);
  paused = ev.pause; view.paused = paused;
  xrWalk(hp, hq, xc, ev);
  if (ev.fire && lab.url.scene === "well" && lab.view !== "sort") doAct("flick");
  if (ev.nextScene) doAct("next");
  if (ev.bringPanel) spawnPanel(hp, hq);
  if (ev.chip) { const ctr = controlsFor(lab).filter((c) => /^(obj|world|alt|speed):/.test(c.id) && !c.disabled); if (ctr.length) { const cur = ctr.findIndex((c) => c.on); const n = ctr[(Math.max(0, cur) + ev.chip + ctr.length) % ctr.length]; doAct(n.id); } }
  const key = sceneKeyOf();
  if (placed && key !== lastSceneKey && !panel.userMoved) spawnPanel(hp, hq);
  lastSceneKey = key;
  const M = sceneModel(lab); M.whyOpen = lab.whyCard; M.wrongOpen = lab.wrongCard;
  panel.draw(M, controlsFor(lab), tabsOf(), helpsOf());
  return hp;
}

// ---------------- loop ----------------
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  const presenting = renderer.xr.isPresenting; let camPos;
  xrDt = dt;
  if (presenting) camPos = xrFrame(); else {
    lab.s3.teleport = null; walkFrame(dt); flatCamera(dt); camPos = camera.position;
    if (xrsimOn) {
      const aspect = layout.w / Math.max(1, layout.h);
      const xrFov = aspect < 1.1 ? 84 : 74;
      if (camera.fov !== xrFov) { camera.fov = xrFov; camera.updateProjectionMatrix(); }
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
      panel.mesh.position.copy(camera.position).addScaledVector(fwd, 1.44).addScaledVector(right, aspect < 1.1 ? 0.36 : 0.50);
      panel.mesh.position.y -= 0.02;
      panel.mesh.scale.setScalar(1);
      panel.mesh.lookAt(camera.position);
      panel.mesh.visible = true;
      const Mx = sceneModel(lab); Mx.whyOpen = lab.whyCard; Mx.wrongOpen = lab.wrongCard;
      panel.draw(Mx, controlsFor(lab), tabsOf(), helpsOf());
    } else if (panel.mesh.scale.x !== 1) {
      panel.mesh.scale.setScalar(1);
    }
  }
  if (xin) xin.update(dt);
  let cam;
  if (presenting) { const xc = renderer.xr.getCamera(); cam = { pos: camPos, quat: xc.getWorldQuaternion(new THREE.Quaternion()), fov: 90, xr: true }; view.U.uRes.value.set(1700, 1700); }
  else { const pr2 = (!layout.phone && !xrsimOn) ? panelEl.getBoundingClientRect() : null; cam = { pos: camera.position, quat: camera.quaternion, fov: camera.fov, hCss: layout.h, wCss: layout.w, visibleW: pr2 && pr2.width ? pr2.left : layout.w, phone: layout.phone, camera, xrsim: xrsimOn }; view.U.uRes.value.set(layout.w, layout.h); }
  const M = sceneModel(lab); view.update(M, lab, dt, cam);
  if (!presenting && lab.url.scene === "well" && !lab.view && lab.marbles.some((m) => !m.done)) renderPanelDom();
  if (mpLayer) { const g = scene.getObjectByName("vr-mp"), on = presenting || MP_PREVIEW; if (g) g.visible = on; if (on) mpLayer.frame(dt, presenting ? renderer.xr.getCamera() : camera); } // classmates only in the headset (or the class preview)
  renderer.render(scene, camera); window.__gf.frames++;
}
if (statusEl) statusEl.hidden = true;
renderPanelDom(true); checkXr(); resize();

// ?xrsim=1 desktop VR cockpit preview: mount 3D VR panel in view and hide 2D desktop overlays
let xrsimOn = new URLSearchParams(location.search).get("xrsim") === "1";
let xrsimExitBtn = null, xrsimHintEl = null;
function setXrsim(on) {
  xrsimOn = !!on;
  document.documentElement.classList.toggle("gf-xrsim", xrsimOn);
  if (xrsimOn) {
    if (!xrsimExitBtn) {
      xrsimExitBtn = document.createElement("button");
      xrsimExitBtn.type = "button";
      xrsimExitBtn.className = "gf-xrsim-exit";
      xrsimExitBtn.textContent = "Exit VR Preview";
      xrsimExitBtn.addEventListener("click", () => setXrsim(false));
      document.body.appendChild(xrsimExitBtn);
    }
    if (!xrsimHintEl) {
      xrsimHintEl = document.createElement("div");
      xrsimHintEl.className = "gf-xrsim-hint";
      xrsimHintEl.textContent = "Grab either sphere or click the 3D console to test Newton's inverse-square law";
      document.body.appendChild(xrsimHintEl);
    }
    panel.mesh.visible = true;
  } else {
    if (xrsimExitBtn) { xrsimExitBtn.remove(); xrsimExitBtn = null; }
    if (xrsimHintEl) { xrsimHintEl.remove(); xrsimHintEl = null; }
    if (!renderer.xr.isPresenting) panel.mesh.visible = false;
  }
  resize();
}
if (xrsimOn && renderer) {
  setXrsim(true);
  canvas.addEventListener("pointerdown", (e) => {
    if (!xrsimOn || renderer.xr.isPresenting) return;
    if (xrsimHintEl) xrsimHintEl.style.opacity = "0";
    const r = canvas.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const rc = new THREE.Raycaster();
    rc.setFromCamera(ndc, camera);
    const ev = panelInputAt(panel, rc.ray.origin, rc.ray.direction, null, "select");
    if (ev.click) { doAct(ev.click); e.stopImmediatePropagation(); }
  }, true);
}

if (renderer) renderer.setAnimationLoop(frame);
// ---------- Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp=, ?mplocal=1 or ?mplite=1 ----------
let gfXrMode = "immersive-vr";
if (MP_CTX) {
  const env = () => ["gf-dome", "gf-stars", "floor", "floorRing"].map((n) => view.root.getObjectByName(n)).filter(Boolean);
  const anchor = () => ({ x: 0, y: 1.0, z: -1.2, yaw: 0 });
  const bridge = {
    lab, env, anchor,
    refresh() { syncUrl(); renderPanelDom(); },
    lock(on, reason) { mpLock.on = !!on; mpLock.reason = reason || ""; if (on) { drag = null; xdrag[0] = xdrag[1] = null; } renderPanelDom(); },
    toast: mpToast, sceneStats: () => (mpLayer ? { ...mpLayer.stats(), calls: renderer ? renderer.info.render.calls : 0 } : null),
    applyPassthrough: () => { if (mpLayer) mpLayer.applyPolicy(); }
  };
  import("./gf-mp.js?v=20261212f").then(async ({ startGravityForceMp, MP_KEYS, MP_HUD_POSE, PEER_RING }) => {
    mpKeys = MP_KEYS;
    const { boot } = await startGravityForceMp(bridge, { hdr: $("gfTop"), controls: $("gfPanel"), stage: canvas.parentElement });
    if (!boot || !renderer) return;
    mpBoot = boot;
    const { attachLabXr } = await import("../vr-mp/vr-mp-lab.js");
    mpLayer = await attachLabXr(THREE, { boot, renderer, scene, camera, anchor, environment: env, hudPose: MP_HUD_POSE, peerRing: PEER_RING, isAr: () => gfXrMode === "immersive-ar" && !!xrSession, reducedMotion: () => lab.calm, backdropColor: "#050a1e" });
    window.__gf.mp = mpLayer;
  }).catch((e) => console.warn("Gravity Force: Class Session unavailable", e));
}
if (lab.url.ui === false) document.body.classList.add("gf-noui");
export { lab, SORT_CARDS };
