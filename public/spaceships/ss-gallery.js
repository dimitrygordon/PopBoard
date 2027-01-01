import { forwardStudyQuery } from "../board-return.js?v=20261022a";
import { loadFleet, listedCraft, assetUrl, matchesQuery, galleryQuery } from "./ss-data.js";
import { MODE_LINE, STARTER_IDS, immersiveVrSupported } from "./ss-vr-model.js";

const $ = (id) => document.getElementById(id);

$("studyBackBtn").addEventListener("click", (e) => {
  e.preventDefault();
  const qs = forwardStudyQuery(location.search).toString();
  location.href = "study.html" + (qs ? "?" + qs : "");
});

$("searchForm").addEventListener("submit", (e) => e.preventDefault());

const TAG_ORDER = [
  "crewed", "observatory", "earth-observer", "probe", "rover", "lander", "rotorcraft",
  "heliophysics", "comms", "cubesat", "crew-gear", "tools", "hubble-servicing",
  "instruments", "robots", "rockets", "ground", "concept", "commercial", "planets-moons", "small-bodies"
];
const TAG_LABELS = {
  "crewed": "Crewed",
  "observatory": "Observatory",
  "earth-observer": "Earth Observers",
  "probe": "Probes",
  "rover": "Rovers",
  "lander": "Landers",
  "rotorcraft": "Rotorcraft",
  "heliophysics": "Heliophysics",
  "comms": "Comms",
  "cubesat": "CubeSats",
  "crew-gear": "Crew Gear",
  "tools": "Tools",
  "hubble-servicing": "Hubble Servicing",
  "instruments": "Instruments",
  "robots": "Robots",
  "rockets": "Rockets",
  "ground": "Ground",
  "concept": "Concepts",
  "commercial": "Commercial",
  "planets-moons": "Planets & Moons",
  "small-bodies": "Asteroids"
};

const modes = $("modes");
if (modes) modes.textContent = MODE_LINE;

const fleet = await loadFleet();
const all = listedCraft(fleet);
const tags = TAG_ORDER.filter((t) => all.some((c) => (c.tags || []).includes(t)));

let activeTag = "";
let query = "";

const stillFallback = assetUrl(fleet.placeholderStill || "stills/_placeholder.webp");
const detailSearch = galleryQuery(location.search);

function cardHref(id) {
  const params = new URLSearchParams(detailSearch.startsWith("?") ? detailSearch.slice(1) : detailSearch);
  params.set("id", id);
  return "study-spaceship.html?" + params.toString();
}

// Landing Enter VR button (Rehoboam baseline): visible when navigator.xr supports immersive-vr.
const galleryVrBtn = $("galleryVrBtn");
if (galleryVrBtn) {
  immersiveVrSupported().then((ok) => {
    galleryVrBtn.hidden = !ok;
  });
  galleryVrBtn.addEventListener("click", () => {
    location.href = cardHref("apollo-lunar-module");
  });
}

function makeCard(craft) {
  const a = document.createElement("a");
  a.className = "card";
  a.href = cardHref(craft.id);
  a.dataset.id = craft.id;
  const img = document.createElement("img");
  img.src = assetUrl(craft.still) || stillFallback;
  img.alt = craft.name;
  img.loading = "lazy";
  img.decoding = "async";
  img.width = 960;
  img.height = 720;
  img.addEventListener("error", () => { img.src = stillFallback; }, { once: true });
  const meta = document.createElement("div");
  meta.className = "meta";
  const h2 = document.createElement("h2");
  h2.textContent = craft.name;
  meta.append(h2);
  if (craft.tags && craft.tags[0]) {
    const tag = document.createElement("p");
    tag.className = "tag";
    tag.textContent = TAG_LABELS[craft.tags[0]] || craft.tags[0];
    meta.append(tag);
  }
  if (craft.placeholder) {
    const ph = document.createElement("p");
    ph.className = "ph";
    ph.textContent = "Placeholder";
    meta.append(ph);
  }
  a.append(img, meta);
  return a;
}

function renderStarters() {
  const section = $("starterSection");
  const row = $("starterRow");
  if (!section || !row) return;
  const show = !activeTag && !query.trim();
  section.hidden = !show;
  if (!show || row.dataset.rendered) return;
  row.replaceChildren();
  const byId = new Map(all.map((c) => [c.id, c]));
  for (const id of STARTER_IDS) {
    const craft = byId.get(id);
    if (craft) row.append(makeCard(craft));
  }
  row.dataset.rendered = "1";
  updateStarterCue();
}

function updateStarterCue() {
  const row = $("starterRow");
  const cue = $("starterCue");
  if (!row) return;
  const scrollable = row.scrollWidth > row.clientWidth + 4 || window.innerWidth < 960;
  row.classList.toggle("is-scrollable", scrollable);
  if (cue) cue.textContent = scrollable ? "8 classroom favorites, scroll for more" : "8 classroom favorites";
}
window.addEventListener("resize", updateStarterCue);

function renderFilters() {
  const bar = $("filters");
  bar.replaceChildren();
  const make = (value, label) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.setAttribute("aria-pressed", value === activeTag ? "true" : "false");
    btn.addEventListener("click", () => {
      activeTag = value === activeTag ? "" : value;
      render();
    });
    return btn;
  };
  bar.append(make("", "All"));
  for (const tag of tags) bar.append(make(tag, TAG_LABELS[tag] || tag));
}

function render() {
  renderFilters();
  renderStarters();
  const grid = $("grid");
  grid.replaceChildren();
  const rows = all.filter((c) => {
    if (activeTag && !(c.tags || []).includes(activeTag)) return false;
    return matchesQuery(c, query);
  });
  $("empty").hidden = rows.length > 0;
  // Start here already shows the 8 favorites, so do not repeat them in the main grid.
  const startersShown = !activeTag && !query.trim();
  for (const craft of rows) {
    if (startersShown && STARTER_IDS.includes(craft.id)) continue;
    grid.append(makeCard(craft));
  }
}

$("search").addEventListener("input", (e) => {
  query = e.target.value;
  render();
});

render();
