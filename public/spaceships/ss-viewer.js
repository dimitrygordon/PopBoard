import { loadFleet, findCraft, assetUrl, galleryQuery, reducedMotion, assetExists } from "./ss-data.js";
import { immersiveVrSupported, vrControlState, MODE_LINE, VR_FAIL } from "./ss-vr-model.js";
import { installDayNightOn } from "./ss-daynight-hook.js";
import {
  TIME_SCALE_OPTIONS,
  getTimeScale,
  setTimeScale,
  initTimeScale,
  onTimeScale,
  hasSpinControl,
  findViewerGltf,
} from "./ss-timescale.js";

const AR_AUTO_TAGS = ["planets-moons", "small-bodies"];
const $ = (id) => document.getElementById(id);

$("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  location.href = "study-spaceships.html" + galleryQuery(location.search);
});
$("missingLink").href = "study-spaceships.html" + galleryQuery(location.search);

const params = new URLSearchParams(location.search);
const id = (params.get("id") || "").trim();
const fleet = await loadFleet();
const craft = findCraft(fleet, id);
const modes = $("modes");
if (modes) modes.textContent = MODE_LINE;

initTimeScale(location.search);

let current = null;
let wired = false;
let presented = 0;
// Load three.js only when this browser can open a headset, so the page viewer stays on one copy.
let vrReady = null;
let vrApi = null;
let vrGlb = "";
// Class Session (multiplayer): loads only with ?board=, ?teacher=, ?mp= or ?mplocal=1. mpYaw carries the model's turn while
// no headset view is open, so a 2D teacher still hands a VR student the last turn the class saw.
let mpLab = null, mpYaw = 0, mpLocked = false, xrPreview = null;
function loadVr() {
  if (!vrReady) vrReady = import("./ss-vr.js");
  return vrReady;
}

let dayNight = null;
let dayNightRaf = 0;

function stopDayNight() {
  dayNight = null;
  if (dayNightRaf) cancelAnimationFrame(dayNightRaf);
  dayNightRaf = 0;
}

function tickDayNight(now) {
  if (!dayNight) return;
  dayNight.update((now || performance.now()) / 1000);
  dayNightRaf = requestAnimationFrame(tickDayNight);
}

function hookSpinAndDayNight(viewer, next) {
  stopDayNight();
  if (!viewer) return;
  if ("exposure" in viewer) viewer.exposure = 1;
  if (!hasSpinControl(next)) {
    if (typeof viewer.pause === "function" && viewer.availableAnimations && viewer.availableAnimations.length) {
      try { viewer.pause(); } catch { /* nothing playing */ }
    }
    return;
  }
  const names = viewer.availableAnimations || [];
  if (names.includes("spin")) {
    viewer.animationName = "spin";
    viewer.timeScale = getTimeScale();
    if (typeof viewer.play === "function") viewer.play();
  }
  // model-viewer ignores habitat_sun, so the shader dims the night half.
  // environmentIntensity lives on the three.js Scene, not the <model-viewer>
  // element; raise it there, plus a modest exposure bump, so the day floor reads
  // as bright daylight. The shader's DAY_GAIN lifts only the day half.
  if ("exposure" in viewer) viewer.exposure = 1.15;
  try {
    const gltf = findViewerGltf(viewer);
    if (!gltf) throw new Error("model-viewer did not expose the glTF scene");
    let scene = gltf.scene;
    while (scene && scene.parent) scene = scene.parent;
    if (scene && "environmentIntensity" in scene) scene.environmentIntensity = 1.3;
    dayNight = installDayNightOn(gltf);
    dayNight.update(performance.now() / 1000);
    dayNightRaf = requestAnimationFrame(tickDayNight);
  } catch (err) {
    console.warn("Centrifugal Ship day/night hook failed: " + (err && err.message ? err.message : err));
  }
}

function paintSpeed(next) {
  const row = $("speedRow");
  if (!row) return;
  const on = hasSpinControl(next);
  row.hidden = !on;
  if (!on) return;
  const btns = $("speedBtns");
  if (btns && !btns.dataset.wired) {
    btns.replaceChildren();
    for (const n of TIME_SCALE_OPTIONS) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.scale = String(n);
      b.textContent = n + "x";
      b.addEventListener("click", () => setTimeScale(n));
      btns.append(b);
    }
    btns.dataset.wired = "1";
  }
  const cur = String(getTimeScale());
  for (const b of btns.querySelectorAll("button")) {
    b.setAttribute("aria-pressed", b.dataset.scale === cur ? "true" : "false");
  }
}

onTimeScale((n) => {
  const viewer = $("viewer");
  if (viewer && "timeScale" in viewer) viewer.timeScale = n;
  if (current) paintSpeed(current);
});

/** The open headset view: the live session, or the ?xrsim=1 preview. */
function vrView() {
  if (xrPreview) return xrPreview;
  const v = vrApi && vrApi.liveViewer && vrApi.liveViewer();
  return v && v.presenting ? v : null;
}
/** Another craft from the Class Session: the page repaints, an open headset view loads it, then takes the class's turn. */
async function mpShowCraft(next, yaw) {
  current = next;
  rememberUrl(next);
  paintCraft(next);
  const viewer = $("viewer");
  viewer.alt = "3D model of " + next.name;
  viewer.setAttribute("poster", assetUrl(next.still) || assetUrl(fleet.placeholderStill));
  const v = vrView();
  const loads = [presentModel(next).then((g) => { if (current === next) vrGlb = g; })];
  if (v) loads.push(v.showCraft(next));
  await Promise.all(loads);
  if (v && current === next) v.setYaw(yaw);
}
function startMp() {
  if (!["board", "teacher", "mp", "mplocal"].some((k) => params.has(k))) return;
  import("./ss-mp.js?v=20261212a").then(async ({ startSsMp }) => {
    mpLab = await startSsMp({
      state: () => { const v = vrView(); if (v) mpYaw = v.getYaw(); return { craft: (current || craft).id, ts: getTimeScale(), yaw: mpYaw }; },
      craftIds: () => fleet.craft.map((c) => c.id),
      apply(n, cur) {
        if (n.ts !== cur.ts) setTimeScale(n.ts);
        mpYaw = n.yaw;
        if (n.craft !== cur.craft) { const next = findCraft(fleet, n.craft); if (next) { mpShowCraft(next, n.yaw).catch(() => {}); return; } }
        const v = vrView(); if (v) v.setYaw(n.yaw);
      },
      setLockedUI(on) { mpLocked = !!on; const v = vrView() || (vrApi && vrApi.liveViewer && vrApi.liveViewer()); if (v) v.setMpLocked(mpLocked); },
      anchor: () => null, environment: () => [],
      sceneStats: () => { const v = vrView(); return v ? v.sceneStats() : null; },
      applyPassthrough: () => { const v = vrView(); if (v && v.mpXr) v.mpXr.applyPolicy(); }
    });
    if (mpLab && xrPreview) xrPreview.useMp(mpLab);
  }).catch((e) => console.warn("Spaceships: Class Session unavailable", e));
}

if (!craft) {
  $("missing").hidden = false;
  $("hudTitle").textContent = "Spaceships";
  document.title = "Spaceship not found // PopBoard";
} else {
  startMp();
  await showCraft(fleet, craft);
}

function paintCraft(craft) {
  document.title = craft.name + " // PopBoard";
  $("pageTitle").textContent = craft.name;
  $("hudTitle").textContent = craft.name;
  $("craftName").textContent = craft.name;
  $("subtitle").textContent = craft.subtitle || "";
  $("subtitle").hidden = !craft.subtitle;
  paintSpeed(craft);

  const facts = $("facts");
  facts.replaceChildren();
  for (const row of craft.facts || []) {
    const wrap = document.createElement("div");
    const dt = document.createElement("dt");
    dt.textContent = row.label || "";
    const dd = document.createElement("dd");
    dd.textContent = row.value || "";
    if (row.verified === false) {
      const mark = document.createElement("span");
      mark.className = "ph-label";
      mark.textContent = "PLACEHOLDER";
      dt.append(" ", mark);
      dd.dataset.placeholder = "true";
    }
    wrap.append(dt, dd);
    facts.append(wrap);
  }

  const sourceLabel = craft.sourceLabel || "NASA 3D Resources";
  const credit = $("credit");
  credit.replaceChildren(document.createTextNode((craft.credit || "3D model courtesy NASA") + " "));
  if (craft.sourceUrl) {
    const link = document.createElement("a");
    link.href = craft.sourceUrl;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.textContent = sourceLabel;
    credit.append(link);
  }

  const still = assetUrl(craft.still) || assetUrl(fleet.placeholderStill);
  const posterImg = $("posterImg");
  posterImg.alt = craft.name;
  if (posterImg.getAttribute("src") !== still) posterImg.src = still;
}

async function presentModel(craft) {
  const token = ++presented;
  const viewer = $("viewer");
  const arAuto = (craft.tags || []).some((t) => AR_AUTO_TAGS.includes(t));
  viewer.setAttribute("ar-scale", arAuto ? "auto" : "fixed");
  const orbit = params.get("cameraOrbit") || craft.cameraOrbit;
  const target = params.get("cameraTarget") || craft.cameraTarget;
  const fov = params.get("fov") || craft.fieldOfView;
  const orientation = params.get("orientation") || craft.orientation;
  if (orbit) viewer.setAttribute("camera-orbit", orbit);
  else viewer.removeAttribute("camera-orbit");
  if (target) viewer.setAttribute("camera-target", target);
  else viewer.removeAttribute("camera-target");
  if (fov) viewer.setAttribute("field-of-view", fov);
  else viewer.removeAttribute("field-of-view");
  if (orientation) viewer.setAttribute("orientation", orientation);
  else viewer.removeAttribute("orientation");

  const wantedGlb = assetUrl(craft.glb);
  const placeholderGlb = assetUrl(fleet.placeholderGlb || "models/_placeholder.glb");
  const glbOk = await assetExists(wantedGlb);
  if (token !== presented) return "";
  const src = glbOk ? wantedGlb : placeholderGlb;
  const usePlaceholder = (url) => (url || "").includes("_placeholder.glb");
  const markFallback = (fallback) => {
    $("fallbackBanner").hidden = !fallback;
    $("status").textContent = fallback ? "Placeholder model" : "";
  };
  markFallback(!glbOk);
  $("posterLabel").textContent = glbOk ? "Loading 3D model" : "Loading placeholder model";
  if (!glbOk && !(await assetExists(src))) {
    if (token !== presented) return "";
    $("status").textContent = "The 3D model could not be loaded.";
    return "";
  }
  if (token !== presented) return "";
  viewer.src = src;

  const usdz = assetUrl(craft.usdz);
  if (usdz && await assetExists(usdz)) {
    if (token === presented) viewer.setAttribute("ios-src", usdz);
  } else if (token === presented) viewer.removeAttribute("ios-src");
  return src;
}

function rememberUrl(craft) {
  const url = new URL(location.href);
  url.searchParams.set("id", craft.id);
  const next = url.pathname + "?" + url.searchParams.toString();
  if (next !== location.pathname + location.search) history.replaceState(history.state, "", next);
}

async function showCraft(fleet, craft) {
  current = craft;
  $("dock").hidden = false;
  const viewer = $("viewer");
  viewer.hidden = false;
  viewer.alt = "3D model of " + craft.name;
  viewer.setAttribute("camera-controls", "");
  viewer.setAttribute("touch-action", "pan-y");
  viewer.setAttribute("ar", "");
  viewer.setAttribute("ar-modes", "webxr scene-viewer quick-look");
  viewer.setAttribute("shadow-intensity", "0");
  const still = assetUrl(craft.still) || assetUrl(fleet.placeholderStill);
  viewer.setAttribute("poster", still);
  if (!reducedMotion()) viewer.setAttribute("auto-rotate", "");
  else viewer.removeAttribute("auto-rotate");
  paintCraft(craft);
  const posterImg = $("posterImg");
  posterImg.addEventListener("error", () => {
    posterImg.src = assetUrl(fleet.placeholderStill || "stills/_placeholder.webp");
  }, { once: true });

  const usePlaceholder = (url) => (url || "").includes("_placeholder.glb");
  const markFallback = (fallback) => {
    $("fallbackBanner").hidden = !fallback;
    if (fallback) $("status").textContent = "Placeholder model";
  };
  viewer.addEventListener("error", () => {
    const placeholderGlb = assetUrl(fleet.placeholderGlb || "models/_placeholder.glb");
    if (!usePlaceholder(viewer.src) && placeholderGlb) {
      markFallback(true);
      viewer.src = placeholderGlb;
    }
  });
  viewer.addEventListener("load", () => {
    markFallback(usePlaceholder(viewer.src));
    if (!usePlaceholder(viewer.src)) $("status").textContent = "";
    hookSpinAndDayNight(viewer, current);
  });

  const glbUrl = await presentModel(craft);
  wireDock(fleet, glbUrl);
  if (params.get("xrsim") === "1") await startXrsim(fleet, craft, glbUrl);
}

async function startXrsim(fleet, craft, glbUrl) {
  const stage = $("stage");
  const canvas = document.createElement("canvas");
  canvas.id = "ssXrsim";
  canvas.className = "ss-xrsim-canvas";
  canvas.setAttribute("aria-hidden", "true");
  stage.appendChild(canvas);
  if (params.get("arsim") === "1") { // ?arsim=1 stills: the painted classroom sits under the transparent canvas, as the camera feed would
    const room = document.createElement("div");
    room.className = "ss-arsim-room";
    room.setAttribute("aria-hidden", "true");
    room.style.cssText = "position:absolute;inset:0;z-index:2;pointer-events:none;background:var(--mp-room, #b9ae9c)";
    stage.insertBefore(room, canvas);
    canvas.style.setProperty("background", "none", "important");
  }
  const mono = params.get("xrview") === "mono";
  const size = () => {
    const r = stage.getBoundingClientRect();
    canvas.width = Math.max(2, Math.floor(r.width));
    canvas.height = Math.max(2, Math.floor(r.height));
  };
  size();
  $("viewer").hidden = true;
  $("dock").hidden = true;
  try {
    const mod = await loadVr();
    const classroom = params.get("classroom") === "1";
    const advance = Number(params.get("advance") || 4);
    const preview = await mod.renderSpaceshipPreview(canvas, {
      fleet,
      craft,
      glbUrl,
      classroom,
      timeScale: getTimeScale(),
      advance: Number.isFinite(advance) ? advance : 4,
    });
    xrPreview = preview;
    if (mpLab) preview.useMp(mpLab);
    let last = performance.now();
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      size();
      if (typeof preview.tick === "function") preview.tick(dt);
      preview.placePreview();
      preview.mpFrame(dt);
      if (mono) preview.renderMono();
      else preview.renderStereo();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  } catch (err) {
    console.warn("Spaceships xrsim preview failed: " + (err && err.message ? err.message : err));
    $("viewer").hidden = false;
    $("dock").hidden = false;
    canvas.remove();
  }
}

function wireDock(fleet, firstGlb) {
  if (wired) return;
  wired = true;
  vrGlb = firstGlb || "";
  const dock = $("dock");
  const sizeDock = () => {
    document.body.style.setProperty("--ss-dock", dock.offsetHeight + "px");
  };
  sizeDock();
  new ResizeObserver(sizeDock).observe(dock);

  const viewer = $("viewer");
  const arBtn = $("arBtn");
  const syncAr = () => {
    const ok = typeof viewer.canActivateAR === "boolean" ? viewer.canActivateAR : false;
    arBtn.hidden = !ok;
  };
  arBtn.addEventListener("click", () => {
    if (typeof viewer.activateAR === "function") viewer.activateAR();
  });
  viewer.addEventListener("load", syncAr);
  viewer.addEventListener("ar-status", syncAr);
  customElements.whenDefined("model-viewer").then(syncAr);
  syncAr();

  const vrBtn = $("vrBtn");
  const vrNote = $("vrNote");
  const applyVr = (supported) => {
    const state = vrControlState(supported);
    if (vrBtn) {
      vrBtn.hidden = state.buttonHidden;
      vrBtn.disabled = state.disabled;
    }
    if (vrNote) {
      vrNote.hidden = state.noteHidden;
      vrNote.textContent = state.note;
    }
  };
  immersiveVrSupported().then((ok) => {
    applyVr(ok);
    if (ok) loadVr().then((mod) => { vrApi = mod; }).catch(() => {});
  });
  if (vrBtn) {
    vrBtn.addEventListener("click", async () => {
      if (vrBtn.disabled || vrBtn.hidden) return;
      if (!vrApi) {
        try { vrApi = await loadVr(); } catch { /* handled below */ }
      }
      if (!vrApi) {
        $("status").textContent = VR_FAIL;
        return;
      }
      vrBtn.disabled = true;
      try {
        await vrApi.startSpaceshipVR({
          fleet,
          craft: current,
          glbUrl: vrGlb,
          mp: mpLab,
          mpLocked,
          onCraft: async (next) => {
            current = next;
            rememberUrl(next);
            paintCraft(next);
            viewer.alt = "3D model of " + next.name;
            const still = assetUrl(next.still) || assetUrl(fleet.placeholderStill);
            viewer.setAttribute("poster", still);
            vrGlb = await presentModel(next);
          },
        });
      } catch {
        $("status").textContent = VR_FAIL;
      }
      const supported = await immersiveVrSupported();
      applyVr(supported);
    });
  }
}
