// Main application controller for PopBoard VR NASA Space Image Visualizer.
// Coordinates curved WebXR viewer, dual NASA sources, Compare Mode, Notice & Wonder drawer,
// Passthrough (solo + Class Session), VR keyboard, voice search, and public/vr-mp/ multiplayer.

import { applyThemeTokens, ICONS } from "./nasa-tokens.js";
import {
  SHELVES,
  WAVELENGTH_LABELS,
  TOPIC_CHIPS,
  NOTICE_WONDER_PROMPTS,
  PRESET_COMPARE_PAIRS,
  FALLBACK_ITEMS,
  findFallbackByKey,
} from "./nasa-manifest.js";
import { fetchShelfItems, searchNasaImages } from "./nasa-sources.js";
import { defaultArcForAspect, defaultHeightForAspect, clamp } from "./nasa-geom.js";
import { NasaGalleryScene } from "./nasa-scene.js";
import { hasClassContext, requestLabSession, attachLabXr } from "../vr-mp/vr-mp-lab.js";
import { startNasaMp } from "./nasa-mp.js";

applyThemeTokens();

const params = new URLSearchParams(location.search);
const XRSIM = params.get("xrsim") === "1";
const PROXY_BASE = params.get("proxy") || window.POPBOARD_NASA_PROXY || "";

const state = {
  activeShelf: "roman",
  itemA: FALLBACK_ITEMS[0],
  itemB: FALLBACK_ITEMS.find((x) => x.key === "images-api:carina_nebula") || FALLBACK_ITEMS[1],
  compareMode: "off", // off | side | wipe | overlay
  wipe: 0.5,
  overlay: 0.5,
  linkZoom: true,
  curveDeg: defaultArcForAspect(FALLBACK_ITEMS[0].aspect),
  heightM: defaultHeightForAspect(FALLBACK_ITEMS[0].aspect),
  radiusM: 4.0,
  zoom: 1.0,
  infoOpen: false, // SPEC: Info drawer starts closed for Notice and Wonder
  infoLocked: false,
  shelfOpen: false,
  searchOpen: false,
  kbdOpen: false,
  passthrough: false,
  passthroughForced: false,
  demoLocked: false,
  spotlightSeq: 0,
  scienceFirst: true,
  searchScope: "both",
  shelfItems: new Map(),
  itemIndex: new Map(FALLBACK_ITEMS.map((it) => [it.key, it])),
  recentSearches: [],
};

const $ = (id) => document.getElementById(id);
const canvas = $("nvCanvas");
const scene = new NasaGalleryScene(canvas, {
  proxyBase: PROXY_BASE,
  xrsim: XRSIM,
  onStateChange: () => syncSlidersFromScene(),
});

let mpBoot = null;
let mpAdapter = null;
let toastTimer = null;

function showToast(msg) {
  const el = $("nvToast");
  if (!el || !msg) return;
  el.textContent = msg;
  el.classList.remove("nv-hidden");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add("nv-hidden"), 3200);
}

function setStatus(msg) {
  const el = $("nvStatusPill");
  if (!el) return;
  if (!msg) {
    el.classList.add("nv-hidden");
    el.textContent = "";
  } else {
    el.textContent = msg;
    el.classList.remove("nv-hidden");
  }
}

function updateArcIcon(deg) {
  const path = $("nvArcIconPath");
  if (!path) return;
  const bend = Math.round((clamp(deg, 0, 210) / 210) * 9);
  path.setAttribute("d", `M2 ${11 + Math.round(bend * 0.25)} Q11 ${11 - bend} 20 ${11 + Math.round(bend * 0.25)}`);
}

function syncSlidersFromScene() {
  state.curveDeg = Math.round(scene.view.curveDeg);
  state.heightM = Math.round(scene.view.heightM * 100) / 100;
  state.radiusM = Math.round(scene.view.radiusM * 100) / 100;
  state.zoom = Math.round(scene.view.zoom * 10) / 10;

  $("nvCurveSlider").value = String(state.curveDeg);
  $("nvCurveVal").textContent = `${state.curveDeg} deg`;
  updateArcIcon(state.curveDeg);

  $("nvHeightSlider").value = String(state.heightM);
  $("nvHeightVal").textContent = `${state.heightM.toFixed(1)} m`;

  $("nvRadiusSlider").value = String(state.radiusM);
  $("nvRadiusVal").textContent = `${state.radiusM.toFixed(1)} m`;

  $("nvZoomSlider").value = String(state.zoom);
  $("nvZoomVal").textContent = `${state.zoom.toFixed(1)}x`;

  const zp = $("nvZoomPill");
  if (state.zoom > 1.05) {
    zp.textContent = `Zoom ${state.zoom.toFixed(1)}x`;
    zp.classList.remove("nv-hidden");
  } else {
    zp.classList.add("nv-hidden");
  }

  // Trigger detail tier on deep zoom (>2x)
  if (state.zoom >= 2.0 && state.itemA) {
    scene.textures.loadDetailForSlot("A", state.itemA, {
      onTexture: ({ texture, aspect }) => scene.setTextureA(texture, aspect),
      onStatus: setStatus,
    });
  }
}

function renderInfoDrawer() {
  const it = state.itemA;
  if (!it) return;
  $("nvInfoTitle").textContent = it.title || "NASA Space Image";
  $("nvInfoMission").textContent = [it.mission, it.instrument].filter(Boolean).join(" / ") || it.center || "NASA";
  $("nvInfoBand").textContent = it.spectralBand || "Not specified";
  $("nvInfoDate").textContent = it.dateCreated || "Unknown";
  $("nvInfoSize").textContent = it.width && it.height ? `${it.width} x ${it.height} px` : "High resolution";
  $("nvInfoId").textContent = it.id;
  $("nvInfoDesc").textContent = it.description || "Explore this NASA observation closely.";

  const bandNote = $("nvBandNote");
  const explanation = WAVELENGTH_LABELS[it.spectralBand];
  if (explanation) {
    bandNote.textContent = `Wavelength: ${explanation}`;
    bandNote.classList.remove("nv-hidden");
  } else {
    bandNote.classList.add("nv-hidden");
  }

  const kwWrap = $("nvInfoKeywords");
  kwWrap.innerHTML = "";
  for (const kw of (it.keywords || []).slice(0, 10)) {
    const chip = document.createElement("span");
    chip.className = "nv-chip";
    chip.textContent = kw;
    kwWrap.appendChild(chip);
  }

  $("nvInfoCredit").textContent = it.credit || "NASA";
  const link = $("nvInfoSourceLink");
  link.href = it.pageUrl || "https://science.nasa.gov/";
  link.textContent = "Open on NASA";

  // Notice & Wonder pill state
  const pill = $("nvNwPill");
  if (state.infoLocked) {
    pill.classList.add("is-locked");
    pill.innerHTML = `${ICONS.lock} <span>Notice & Wonder (Captions held by teacher)</span>`;
  } else {
    pill.classList.remove("is-locked");
    pill.innerHTML = `${ICONS.info} <span>${state.infoOpen ? "Hide Image Info" : "Notice & Wonder: Open Info"}</span>`;
  }
}

function setInfoOpen(open) {
  if (open && state.infoLocked) {
    showToast("Captions are locked by teacher for Notice and Wonder");
    return;
  }
  state.infoOpen = !!open;
  $("nvInfoDrawer").classList.toggle("nv-hidden", !state.infoOpen);
  $("nvBtnInfo").setAttribute("aria-pressed", String(state.infoOpen));
  renderInfoDrawer();
}

function openItem(item, slot = "A", { resetGeometry = true } = {}) {
  if (!item) return;
  state.itemIndex.set(item.key, item);
  if (slot === "A") {
    state.itemA = item;
    if (resetGeometry) {
      const arc = defaultArcForAspect(item.aspect);
      const h = defaultHeightForAspect(item.aspect);
      scene.updateView({ aspectA: item.aspect, curveDeg: arc, heightM: h, zoom: 1.0, panX: 0, panY: 0 });
      syncSlidersFromScene();
    } else {
      scene.updateView({ aspectA: item.aspect });
    }
    scene.textures.loadForSlot("A", item, {
      onTexture: ({ texture, aspect, unavailable }) => {
        scene.setTextureA(texture, aspect);
        if (unavailable) showToast("Image Library proxy not active; showing preview canvas");
      },
      onStatus: setStatus,
    });
    renderInfoDrawer();
  } else {
    state.itemB = item;
    scene.updateView({ aspectB: item.aspect });
    scene.textures.loadForSlot("B", item, {
      onTexture: ({ texture, aspect }) => scene.setTextureB(texture, aspect),
      onStatus: setStatus,
    });
    if (state.compareMode === "off") setCompareMode("side");
  }
  renderActiveShelfCards();
}

function setCompareMode(mode) {
  const valid = ["off", "side", "wipe", "overlay"].includes(mode) ? mode : "off";
  state.compareMode = valid;
  scene.updateView({ compareMode: valid });
  for (const btn of document.querySelectorAll("[data-compare-mode]")) {
    btn.setAttribute("aria-pressed", String(btn.dataset.compareMode === valid));
  }
  $("nvCompareBar").classList.toggle("nv-hidden", valid === "off" && !$("nvBtnCompare").classList.contains("is-open"));
  $("nvWipeWrap").classList.toggle("nv-hidden", valid !== "wipe");
  $("nvOverlayWrap").classList.toggle("nv-hidden", valid !== "overlay");
  $("nvBtnCompare").setAttribute("aria-pressed", String(valid !== "off"));

  if (valid !== "off" && state.itemB) {
    scene.textures.loadForSlot("B", state.itemB, {
      onTexture: ({ texture, aspect }) => scene.setTextureB(texture, aspect),
      onStatus: setStatus,
    });
  }
}

function createImageCard(item) {
  const card = document.createElement("div");
  card.className = "nv-card" + (state.itemA && state.itemA.key === item.key ? " is-selected" : "");
  card.dataset.itemKey = item.key;

  const img = document.createElement("img");
  img.className = "nv-card-thumb";
  img.loading = "lazy";
  img.alt = item.altText || item.title;
  img.src = item.thumbUrl;
  img.onerror = () => {
    img.style.background = "linear-gradient(135deg, #162447, #0b0f17)";
    img.removeAttribute("src");
  };
  scene.textures.recordThumbAccess(item.key, item.thumbUrl);

  const title = document.createElement("div");
  title.className = "nv-card-title";
  title.textContent = item.title;

  const meta = document.createElement("div");
  meta.className = "nv-card-meta";
  meta.innerHTML = `<span>${item.spectralBand || item.center || "NASA"}</span><span>${item.width}x${item.height}</span>`;

  const actions = document.createElement("div");
  actions.className = "nv-card-actions";
  const btnA = document.createElement("button");
  btnA.type = "button";
  btnA.className = "nv-mini-btn";
  btnA.textContent = "Open";
  btnA.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state.demoLocked) { showToast("Teacher is demoing"); return; }
    openItem(item, "A");
  });

  const btnB = document.createElement("button");
  btnB.type = "button";
  btnB.className = "nv-mini-btn";
  btnB.textContent = "Compare B";
  btnB.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state.demoLocked) { showToast("Teacher is demoing"); return; }
    openItem(item, "B");
  });

  actions.append(btnA, btnB);
  card.append(img, title, meta, actions);
  card.addEventListener("click", () => {
    if (state.demoLocked) { showToast("Teacher is demoing"); return; }
    openItem(item, "A");
  });
  return card;
}

function renderActiveShelfCards() {
  const grid = $("nvShelfGrid");
  if (!grid) return;
  const items = state.shelfItems.get(state.activeShelf) || [];
  grid.innerHTML = "";
  for (const it of items) {
    grid.appendChild(createImageCard(it));
  }
}

async function selectShelf(shelfId) {
  state.activeShelf = shelfId;
  for (const tab of document.querySelectorAll("[data-shelf-tab]")) {
    tab.setAttribute("aria-selected", String(tab.dataset.shelfTab === shelfId));
  }
  const items = await fetchShelfItems(shelfId);
  state.shelfItems.set(shelfId, items);
  for (const it of items) state.itemIndex.set(it.key, it);
  renderActiveShelfCards();
}

function setLeftDrawer(mode) {
  // mode: "shelf" | "search" | "none"
  state.shelfOpen = mode === "shelf";
  state.searchOpen = mode === "search";
  $("nvShelfDrawer").classList.toggle("nv-hidden", !state.shelfOpen);
  $("nvSearchDrawer").classList.toggle("nv-hidden", !state.searchOpen);
  $("nvBtnShelf").setAttribute("aria-pressed", String(state.shelfOpen));
  $("nvBtnSearch").setAttribute("aria-pressed", String(state.searchOpen));
}

async function runSearch(query) {
  const q = String(query || "").trim();
  const out = $("nvSearchResults");
  if (!q) {
    out.innerHTML = '<div class="nv-meta-val">Pick a topic chip or type a NASA target above.</div>';
    return;
  }
  if (!state.recentSearches.includes(q)) {
    state.recentSearches = [q, ...state.recentSearches].slice(0, 6);
  }
  out.innerHTML = '<div class="nv-meta-val">Searching NASA archives...</div>';
  const res = await searchNasaImages(q, {
    scope: state.searchScope,
    scienceFirst: state.scienceFirst,
  });
  out.innerHTML = "";
  const total = res.science.length + res.library.length;
  if (!total) {
    out.innerHTML = `<div class="nv-meta-val">No results for "${q}". Try another topic or open a curated shelf.</div>`;
    return;
  }
  const appendGroup = (heading, list) => {
    if (!list.length) return;
    const h = document.createElement("div");
    h.className = "nv-meta-label";
    h.textContent = `${heading} (${list.length})`;
    out.appendChild(h);
    const grid = document.createElement("div");
    grid.className = "nv-card-grid";
    for (const it of list.slice(0, 18)) {
      state.itemIndex.set(it.key, it);
      grid.appendChild(createImageCard(it));
    }
    out.appendChild(grid);
  };
  appendGroup("Telescope Galleries (NASA Science)", res.science);
  appendGroup("All NASA Images (Image Library)", res.library);
}

function buildVrKeyboard() {
  const host = $("nvVrKeyboard");
  const rows = [
    ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
    ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
    ["Z", "X", "C", "V", "B", "N", "M", "Space", "Back", "Go"],
  ];
  host.innerHTML = "";
  for (const r of rows) {
    const rowEl = document.createElement("div");
    rowEl.className = "nv-kbd-row";
    for (const k of r) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "nv-kbd-key";
      b.textContent = k;
      b.addEventListener("click", () => {
        const inp = $("nvSearchInput");
        if (k === "Space") inp.value += " ";
        else if (k === "Back") inp.value = inp.value.slice(0, -1);
        else if (k === "Go") runSearch(inp.value);
        else inp.value += k.toLowerCase();
        inp.focus();
      });
      rowEl.appendChild(b);
    }
    host.appendChild(rowEl);
  }
}

function applyPassthroughState(on) {
  const effective = state.passthroughForced ? true : !!on;
  state.passthrough = effective;
  scene.setPassthrough(effective);
  const btn = $("nvBtnPassthrough");
  btn.setAttribute("aria-pressed", String(effective));
  btn.title = state.passthroughForced ? "Passthrough required by teacher" : "Toggle classroom passthrough";
}

async function enterXr() {
  if (!navigator.xr) {
    showToast("WebXR not available in this browser; desktop 3D active");
    return;
  }
  const opts = { optionalFeatures: ["local-floor", "bounded-floor", "hand-tracking"] };
  try {
    let session;
    if (mpBoot) {
      const res = await requestLabSession(navigator.xr, mpBoot, opts);
      session = res.session;
    } else if (state.passthrough && (await navigator.xr.isSessionSupported("immersive-ar"))) {
      session = await navigator.xr.requestSession("immersive-ar", opts);
    } else {
      session = await navigator.xr.requestSession("immersive-vr", opts);
    }
    await scene.renderer.xr.setSession(session);
    if (mpBoot && !scene._mpXr) {
      const mpXr = await attachLabXr(scene.getTHREE(), {
        boot: mpBoot,
        renderer: scene.renderer,
        scene: scene.scene,
        camera: scene.camera,
        anchor: () => scene.anchor(),
        environment: () => scene.environment(),
        isAr: () => state.passthrough,
      });
      scene.setMpXr(mpXr);
    }
  } catch {
    showToast("Could not start VR session on this device");
  }
}

function wireUi() {
  // Inject icons into buttons
  $("nvBtnShelf").innerHTML = `${ICONS.shelf}<span>Shelves</span>`;
  $("nvBtnSearch").innerHTML = `${ICONS.search}<span>Search</span>`;
  $("nvBtnCompare").innerHTML = `${ICONS.compare}<span>Compare</span>`;
  $("nvBtnPassthrough").innerHTML = `${ICONS.passthrough}<span>See My Room</span>`;
  $("nvBtnRecenter").innerHTML = `${ICONS.recenter}<span>Reset</span>`;
  $("nvBtnInfo").innerHTML = `${ICONS.info}<span>Info</span>`;
  $("nvBtnKbd").innerHTML = ICONS.keyboard;
  $("nvBtnVoice").innerHTML = ICONS.mic;

  // Build shelf tabs
  const tabsEl = $("nvShelfTabs");
  for (const sh of SHELVES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "nv-tab";
    b.dataset.shelfTab = sh.id;
    b.setAttribute("role", "tab");
    b.setAttribute("aria-selected", String(sh.id === state.activeShelf));
    b.textContent = sh.label;
    b.addEventListener("click", () => selectShelf(sh.id));
    tabsEl.appendChild(b);
  }

  // Build topic chips
  const chipsEl = $("nvTopicChips");
  for (const topic of TOPIC_CHIPS) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "nv-chip";
    b.textContent = topic;
    b.addEventListener("click", () => {
      $("nvSearchInput").value = topic;
      runSearch(topic);
    });
    chipsEl.appendChild(b);
  }

  // Build Notice & Wonder prompts
  const promptList = $("nvNwPromptsList");
  for (const p of NOTICE_WONDER_PROMPTS) {
    const li = document.createElement("li");
    li.textContent = p;
    promptList.appendChild(li);
  }

  // Build preset compare pairs
  const pairSel = $("nvPresetPair");
  for (const pr of PRESET_COMPARE_PAIRS) {
    const opt = document.createElement("option");
    opt.value = pr.id;
    opt.textContent = pr.label;
    pairSel.appendChild(opt);
  }
  pairSel.addEventListener("change", () => {
    const pr = PRESET_COMPARE_PAIRS.find((x) => x.id === pairSel.value);
    if (!pr) return;
    const a = findFallbackByKey(pr.imgA);
    const b = findFallbackByKey(pr.imgB);
    if (a) openItem(a, "A", { resetGeometry: true });
    if (b) openItem(b, "B", { resetGeometry: false });
    setCompareMode(pr.defaultMode || "side");
  });

  buildVrKeyboard();

  // Wrist strip buttons
  $("nvBtnShelf").addEventListener("click", () => setLeftDrawer(state.shelfOpen ? "none" : "shelf"));
  $("nvBtnSearch").addEventListener("click", () => setLeftDrawer(state.searchOpen ? "none" : "search"));
  $("nvBtnCloseShelf").addEventListener("click", () => setLeftDrawer("none"));
  $("nvBtnCloseSearch").addEventListener("click", () => setLeftDrawer("none"));

  $("nvBtnInfo").addEventListener("click", () => setInfoOpen(!state.infoOpen));
  $("nvNwPill").addEventListener("click", () => setInfoOpen(!state.infoOpen));
  $("nvBtnCloseInfo").addEventListener("click", () => setInfoOpen(false));

  $("nvBtnCompare").addEventListener("click", () => {
    const bar = $("nvCompareBar");
    const opening = bar.classList.contains("nv-hidden");
    $("nvBtnCompare").classList.toggle("is-open", opening);
    bar.classList.toggle("nv-hidden", !opening);
    if (opening && state.compareMode === "off") setCompareMode("side");
  });

  for (const btn of document.querySelectorAll("[data-compare-mode]")) {
    btn.addEventListener("click", () => {
      if (state.demoLocked) { showToast("Teacher is demoing"); return; }
      setCompareMode(btn.dataset.compareMode);
    });
  }

  $("nvWipeSlider").addEventListener("input", (e) => {
    state.wipe = Number(e.target.value);
    scene.updateView({ wipe: state.wipe });
  });
  $("nvOverlaySlider").addEventListener("input", (e) => {
    state.overlay = Number(e.target.value);
    scene.updateView({ overlay: state.overlay });
  });
  $("nvLinkZoom").addEventListener("change", (e) => {
    state.linkZoom = !!e.target.checked;
    scene.updateView({ linkZoom: state.linkZoom });
  });

  // Geometry & inspection sliders
  $("nvCurveSlider").addEventListener("input", (e) => {
    if (state.demoLocked) return;
    scene.updateView({ curveDeg: Number(e.target.value) });
    syncSlidersFromScene();
  });
  $("nvHeightSlider").addEventListener("input", (e) => {
    if (state.demoLocked) return;
    scene.updateView({ heightM: Number(e.target.value) });
    syncSlidersFromScene();
  });
  $("nvRadiusSlider").addEventListener("input", (e) => {
    if (state.demoLocked) return;
    scene.updateView({ radiusM: Number(e.target.value) });
    syncSlidersFromScene();
  });
  $("nvZoomSlider").addEventListener("input", (e) => {
    scene.updateView({ zoom: Number(e.target.value) });
    syncSlidersFromScene();
  });

  $("nvBtnRecenter").addEventListener("click", () => {
    const it = state.itemA;
    scene.updateView({
      curveDeg: defaultArcForAspect(it.aspect),
      heightM: defaultHeightForAspect(it.aspect),
      radiusM: 4.0,
      zoom: 1.0,
      panX: 0,
      panY: 0,
    });
    scene.recenter();
    syncSlidersFromScene();
  });

  $("nvBtnPassthrough").addEventListener("click", () => {
    if (state.passthroughForced) {
      showToast("Passthrough is required by your teacher");
      return;
    }
    applyPassthroughState(!state.passthrough);
  });

  $("nvBtnVr").addEventListener("click", () => enterXr());

  // Search handlers
  $("nvSearchForm").addEventListener("submit", (e) => {
    e.preventDefault();
    runSearch($("nvSearchInput").value);
  });
  $("nvSearchScope").addEventListener("change", (e) => {
    state.searchScope = e.target.value;
    if ($("nvSearchInput").value.trim()) runSearch($("nvSearchInput").value);
  });
  $("nvScienceFirst").addEventListener("change", (e) => {
    state.scienceFirst = !!e.target.checked;
    if ($("nvSearchInput").value.trim()) runSearch($("nvSearchInput").value);
  });
  $("nvBtnKbd").addEventListener("click", () => {
    state.kbdOpen = !state.kbdOpen;
    $("nvVrKeyboard").classList.toggle("nv-hidden", !state.kbdOpen);
  });

  // Optional Web Speech voice search (never required)
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    $("nvBtnVoice").classList.add("nv-hidden");
  } else {
    $("nvBtnVoice").addEventListener("click", () => {
      try {
        const rec = new SpeechRec();
        rec.lang = "en-US";
        rec.onresult = (ev) => {
          const text = ev.results && ev.results[0] && ev.results[0][0] ? ev.results[0][0].transcript : "";
          if (text) {
            $("nvSearchInput").value = text;
            runSearch(text);
          }
        };
        rec.start();
        showToast("Listening for NASA target...");
      } catch {
        showToast("Voice search unavailable");
      }
    });
  }

  // Desktop keyboard shortcuts (SPEC 4.2)
  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "SELECT")) return;
    if (e.key === "[") {
      scene.updateView({ curveDeg: Math.max(0, scene.view.curveDeg - 10) });
      syncSlidersFromScene();
    } else if (e.key === "]") {
      scene.updateView({ curveDeg: Math.min(210, scene.view.curveDeg + 10) });
      syncSlidersFromScene();
    } else if (e.key === "r" || e.key === "R") {
      $("nvBtnRecenter").click();
    } else if (e.key === "c" || e.key === "C") {
      const order = ["off", "side", "wipe", "overlay"];
      const next = order[(order.indexOf(state.compareMode) + 1) % order.length];
      setCompareMode(next);
    } else if (e.key === "ArrowLeft" || e.key === "a" || e.key === "A") {
      scene.view.yaw = Math.min(1.6, scene.view.yaw + 0.08);
    } else if (e.key === "ArrowRight" || e.key === "d" || e.key === "D") {
      scene.view.yaw = Math.max(-1.6, scene.view.yaw - 0.08);
    } else if (e.key === "ArrowUp" || e.key === "w" || e.key === "W") {
      scene.view.pitch = Math.min(0.7, scene.view.pitch + 0.06);
    } else if (e.key === "ArrowDown" || e.key === "s" || e.key === "S") {
      scene.view.pitch = Math.max(-0.7, scene.view.pitch - 0.06);
    }
  });
}

async function initMultiplayerIfRequested() {
  if (!hasClassContext()) return;
  const bridge = {
    getState: () => ({
      imgA: state.itemA ? state.itemA.key : "",
      imgB: state.itemB ? state.itemB.key : "",
      imgC: "",
      compareMode: state.compareMode,
      wipe: state.wipe,
      overlay: state.overlay,
      curveDeg: Math.round(scene.view.curveDeg),
      heightM: Math.round(scene.view.heightM * 100) / 100,
      radiusM: Math.round(scene.view.radiusM * 100) / 100,
      infoLocked: state.infoLocked,
      spotlightSeq: state.spotlightSeq,
    }),
    applyState(clean) {
      if (clean.imgA && (!state.itemA || state.itemA.key !== clean.imgA)) {
        const found = state.itemIndex.get(clean.imgA) || findFallbackByKey(clean.imgA);
        if (found) openItem(found, "A", { resetGeometry: false });
      }
      if (clean.imgB && (!state.itemB || state.itemB.key !== clean.imgB)) {
        const found = state.itemIndex.get(clean.imgB) || findFallbackByKey(clean.imgB);
        if (found) openItem(found, "B", { resetGeometry: false });
      }
      if (clean.compareMode !== undefined) setCompareMode(clean.compareMode);
      const patch = {};
      if (clean.wipe !== undefined) { state.wipe = clean.wipe; patch.wipe = clean.wipe; }
      if (clean.overlay !== undefined) { state.overlay = clean.overlay; patch.overlay = clean.overlay; }
      if (clean.curveDeg !== undefined) patch.curveDeg = clean.curveDeg;
      if (clean.heightM !== undefined) patch.heightM = clean.heightM;
      if (clean.radiusM !== undefined) patch.radiusM = clean.radiusM;
      if (Object.keys(patch).length) {
        scene.updateView(patch);
        syncSlidersFromScene();
      }
      if (clean.infoLocked !== undefined) {
        state.infoLocked = !!clean.infoLocked;
        if (state.infoLocked && state.infoOpen) setInfoOpen(false);
        renderInfoDrawer();
      }
      if (clean.spotlightSeq !== undefined && clean.spotlightSeq > state.spotlightSeq) {
        state.spotlightSeq = clean.spotlightSeq;
        showToast("Teacher pushed a new NASA spotlight image");
      }
    },
    lock(on, reason) {
      state.demoLocked = !!on;
      if (on && reason) showToast(reason);
    },
    toast: showToast,
    anchor: () => scene.anchor(),
    environment: () => scene.environment(),
    sceneStats: () => scene.sceneStats(),
    applyPassthrough() {
      const forced = !!(mpBoot && mpBoot.rt && mpBoot.rt.st && mpBoot.rt.st.passthroughForced);
      state.passthroughForced = forced;
      if (forced) applyPassthroughState(true);
    },
  };

  const res = await startNasaMp(bridge);
  mpAdapter = res.adapter;
  mpBoot = res.boot;
}

// Expose deterministic test and verification hook
window.__nasaVis = {
  state,
  scene,
  openItem,
  selectShelf,
  setCompareMode,
  setInfoOpen,
  applyPassthroughState,
  runSearch,
  sceneStats: () => scene.sceneStats(),
  getAdapter: () => mpAdapter,
};

wireUi();
selectShelf("roman");
openItem(FALLBACK_ITEMS[0], "A", { resetGeometry: true });
initMultiplayerIfRequested();
