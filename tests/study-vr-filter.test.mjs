// Study library: VR capable badge on module cards, and a VR-only filter next to search.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const html = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "..", "public", "study.html"),
  "utf8"
);

// Remote Telescope Simulator is unlisted in the normal grid but flagged vr for VR mode.
// Phase 1 immersive VR (14) + Phase 2 VR expansion (41 entries: the 40 listed modules,
// with Pendulum and Double Pendulum as separate entries) + Phase 3 dual-mode sims (5).
const VR_IDS = [
  "space-sandbox", "eclipses", "friction", "vectors", "kepler", "moon-phases",
  "luminosity", "spectra", "harmonics", "springs", "pendulum", "machines",
  "relativity", "tides", "rbmk", "hrdiagram", "mechanics", "orbits",
  "orbit-lab", "newtons-cannonball-fire", "kepler-circles", "spaceships", "exoplanets", "seasons-eclipses",
  "double-pendulum", "em-spectrum", "stars", "night-sky", "stellar-life", "gravity-force",
  "gravity-sandbox", "gravity-well", "black-hole", "planet-forge", "projectile", "relative-velocity",
  "em-fields", "waves", "gas-thermo", "momentum-collisions", "optics", "quantum",
  "climate", "induction-motors", "rocket-mission", "fourth-dimension", "plate-tectonics", "gravity-well-golf",
  "powers-of-ten", "ripple-tank", "remote-telescope", "moving-front-tank", "nasa-visualizer", "atom-builder", "periodic-table-studio",
  "circuit-builder", "seismic-waves", "radiometric-dating", "buoyancy", "coriolis-winds", "rock-cycle"
];

function builtinsRegion() {
  const start = html.indexOf("var BUILTIN_MODULES = [");
  const end = html.indexOf("\n];", start);
  assert.ok(start > 0 && end > start, "BUILTIN_MODULES missing");
  return { start, end, block: html.slice(start, end) };
}

function builtinBlock(id) {
  const { start: regionStart, end: regionEnd, block } = builtinsRegion();
  const token = `id: "${id}"`;
  const local = block.indexOf(token);
  assert.ok(local > 0, "missing builtin " + id);
  const start = regionStart + local;
  const next = html.indexOf('id: "', start + token.length);
  const end = next > 0 && next < regionEnd ? next : regionEnd;
  return html.slice(start, end);
}

function allBuiltinIds() {
  return [...builtinsRegion().block.matchAll(/id:\s*"([^"]+)"/g)].map((m) => m[1]);
}

test("VR capability is an explicit vr flag on each module, not a name match", () => {
  for (const id of VR_IDS) {
    const block = builtinBlock(id);
    assert.match(block, new RegExp(`id: "${id}"[\\s\\S]*\\bvr:\\s*true\\b`));
    assert.match(block, /kind: "builtin"/);
    assert.match(block, /file: "study-/);
  }
  assert.equal((html.match(/\bvr:\s*true\b/g) || []).length, VR_IDS.length);
});

test("only the sixty-one VR modules are flagged (Phase 1 + Phase 2 + Phase 3 + Remote Telescope)", () => {
  const flagged = [];
  for (const id of allBuiltinIds()) {
    if (/\bvr:\s*true\b/.test(builtinBlock(id))) flagged.push(id);
  }
  assert.deepEqual(flagged.sort(), [...VR_IDS].sort());
  assert.match(builtinBlock("night-sky"), /file: "study-night-sky\.html"/);
  assert.match(builtinBlock("spaceships"), /file: "study-spaceships\.html"/);
  assert.match(builtinBlock("fourth-dimension"), /file: "study-fourth-dimension\.html"/);
  assert.match(builtinBlock("stellar-life"), /file: "study-stellar-life\.html"/);
  assert.match(builtinBlock("gravity-force"), /file: "study-gravity-force\.html"/);
  assert.match(builtinBlock("gravity-sandbox"), /file: "study-gravity-sandbox\.html"/);
  assert.match(builtinBlock("gravity-well"), /file: "study-gravity-well\.html"/);
  assert.match(builtinBlock("seasons-eclipses"), /file: "study-seasons-eclipses\.html"/);
  assert.match(builtinBlock("planet-forge"), /file: "study-planet-forge\.html"/);
  assert.match(builtinBlock("plate-tectonics"), /file: "study-plate-tectonics\.html"/);
  assert.match(builtinBlock("ripple-tank"), /file: "study-ripple-tank\.html"/);
  assert.match(builtinBlock("em-fields"), /file: "study-em-fields\.html"/);
  assert.match(builtinBlock("moving-front-tank"), /file: "study-moving-front-tank\.html"/);
  assert.match(builtinBlock("nasa-visualizer"), /file: "study-nasa-visualizer\.html"/);
  assert.equal(VR_IDS.length, 61);
  assert.doesNotMatch(builtinBlock("natural-selection"), /\bvr:\s*true\b/);
  assert.doesNotMatch(builtinBlock("energy-lab"), /\bvr:\s*true\b/);
  assert.doesNotMatch(builtinBlock("patoka-valley"), /\bvr:\s*true\b/);
});

test("VR only toggle sits next to the module name search", () => {
  const rowStart = html.indexOf('class="search-row"');
  const grid = html.indexOf('id="cardGrid"');
  const search = html.indexOf('id="searchInput"');
  const btn = html.indexOf('id="vrFilterBtn"');
  assert.ok(rowStart > 0 && rowStart < search && search < btn && btn < grid);
  const row = html.slice(rowStart, grid);
  assert.match(row, /placeholder="Search modules\.\.\."/);
  assert.match(row, /id="vrFilterLabel">VR only</);
  assert.match(row, /aria-label="Show only VR modules"/);
  assert.match(row, /aria-pressed="false"/);
  assert.doesNotMatch(row, /\u2014|\u2013/);
  const courses = html.indexOf('id="coursesBand"');
  assert.ok(courses > 0 && courses < rowStart);
});

test("cards get a compact VR capable badge; the filter combines with name search and ?vr=1", () => {
  assert.match(html, /badge\.className = "vr-badge"/);
  assert.match(html, /badge\.setAttribute\("aria-label", "VR capable"\)/);
  assert.match(html, /vr: !!m\.vr/);
  assert.match(html, /if \(vrOnly && !m\.vr\) return false;/);
  assert.match(
    html,
    /m\.name\.toLowerCase\(\)\.indexOf\(ft\) !== -1 \|\| m\.description\.toLowerCase\(\)\.indexOf\(ft\) !== -1/
  );
  assert.match(html, /\.get\("vr"\) === "1"/);
  assert.match(html, /searchParams\.set\("vr", "1"\)/);
  assert.match(html, /searchParams\.delete\("vr"\)/);
  assert.match(html, /history\.replaceState/);
  assert.match(html, /applyVrFilter\(vrFilterFromSearch\(location\.search\), false\)/);
  assert.match(html, /COURSE_IDS\.indexOf\(m\.id\) === -1/);
});

test("badge and filter styles match the existing pill language", () => {
  assert.match(html, /\.vr-badge\{/);
  assert.match(html, /\.vr-filter-btn\{/);
  assert.match(html, /\.vr-filter-btn\[aria-pressed="true"\]\{/);
  assert.match(html, /\.module-card:has\(\.vr-badge\) \.fun-badges/);
});

test("Remote Telescope is flagged VR but stays unlisted outside VR mode", () => {
  const block = builtinBlock("remote-telescope");
  assert.match(block, /unlisted:\s*true/);
  assert.match(block, /\bvr:\s*true\b/);
  assert.match(html, /!m\.unlisted \|\| \(vrOnly && m\.vr\)/);
});

test("VR mode: heading, quick start, subject chips, same-tab links, Beyond 3D VR link", () => {
  assert.match(html, /id="vrModeHeading" class="vr-mode-heading">VR lessons for Meta Quest</);
  assert.match(html, /Put on the headset, open this page in the Quest browser, pick a lesson, then press Enter VR\./);
  assert.match(html, /body\.vr-mode #coursesBand\{ display:none; \}/);
  assert.match(html, /id="vrChipRow"/);
  for (const label of ["All VR", "Flagship Worlds", "Astronomy & Space", "Physics", "Earth Science", "Chemistry"]) {
    assert.ok(html.includes('label: "' + label + '"'), label);
  }
  assert.match(html, /card = document\.createElement\(teacherControls \? "div" : "a"\)/);
  assert.match(html, /function opensSameTab\(\) \{\s*return vrOnly \|\| xrImmersive;/);
  assert.match(html, /if \(vrOnly && m\.id === "fourth-dimension"\) file = "study-fourth-dimension-vr\.html";/);
  assert.match(html, /cleanHubCopy\(m\.description\)/);
});

test("VR mode copy and redirects carry no em or en dashes", async () => {
  const { readFileSync } = await import("node:fs");
  const redirects = readFileSync(new URL("../public/_redirects", import.meta.url), "utf8");
  assert.match(redirects, /^\/vr\s+\/study\.html\?vr=1\s+302$/m);
  assert.match(redirects, /^\/vr\/\s+\/study\.html\?vr=1\s+302$/m);
  assert.ok(redirects.indexOf("/vr ") < redirects.indexOf("/*    /index.html"));
  const intro = html.slice(html.indexOf('id="vrModeIntro"'), html.indexOf('id="cardGrid"'));
  assert.doesNotMatch(intro, /[\u2013\u2014]/);
});
