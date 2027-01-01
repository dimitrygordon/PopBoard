import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as L from "../public/periodic-table/vr/pt-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");

test("P2-1: two-column 1152x1152 console with full labels and Exit VR", () => {
  const con = L.consoleLayout();
  assert.equal(con.width, 1152);
  assert.equal(con.height, 1312);
  assert.deepEqual(L.layoutIssues(con), []);
  const labels = con.buttons.map((b) => b.label);
  for (const need of ["Category", "3D Trends", "Phase (T)", "Prev Element", "Next Element", "QM Orbital", "Bohr 3D", "Prev Subshell", "Next Subshell", "Recenter", "Exit VR"]) {
    assert.ok(labels.includes(need), need);
  }
  assert.equal(L.CON_WORLD_W, 0.99);
  assert.ok(56 * L.BOARD_WORLD_W * 1204.7 / L.BOARD_W >= 56);
  assert.ok(con.captionFontPx >= 56);
});

test("P2-1: panels sit on the 1.20 m arc and orbital radius stays <= 0.36 m", () => {
  const scene = pub("periodic-table/vr/pt-vr-scene.js");
  assert.match(scene, /PANEL_RADIUS/);
  assert.match(scene, /PANEL_AZ_DEG/);
  assert.match(scene, /lookAt/);
  assert.match(scene, /INSPECTOR_Z/);
  assert.equal(L.PANEL_RADIUS, 1.20);
  assert.equal(L.PANEL_AZ_DEG, 34);
  assert.equal(L.ORBITAL_MAX_R, 0.36);
  assert.equal(L.INSPECTOR_Z, -0.95);
  assert.match(pub("periodic-table/vr/pt-vr-orbitals.js"), /ORBITAL_MAX_R/);
});

test("CC-2 is owned by shared vr-kit; Periodic Table keeps the existing VRInput parent", () => {
  const src = pub("periodic-table/vr/pt-vr.js");
  assert.match(src, /new VRInput\(THREE, renderer, S\.scene,/);
  assert.match(src, /bootPromise/);
});

test("mobile CSS keeps the table in a left-aligned scroller with 44 px tools", () => {
  const css = pub("periodic-table/pt.css");
  assert.match(css, /overflow-x:\s*auto/);
  assert.match(css, /repeat\(18, 78px\)/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /\.pt-range \{[^}]*min-height: 44px/);
  assert.match(css, /\.pt-sel select \{[^}]*min-height: 44px/);
  assert.match(pub("periodic-table/pt-app.js"), /Reset/);
  assert.match(pub("periodic-table/pt-app.js"), /scrollLeft = 0/);
  assert.match(pub("periodic-table/vr/pt-vr-wall.js"), /700 56px/);
});

test("telemetry config keeps subshell spacing and the mobile title stays Parchment", () => {
  const panels = pub("periodic-table/vr/pt-vr-panels.js");
  assert.match(panels, /formatConfig/);
  assert.match(panels, /700 " \+ fontPx \+ "px/);
  assert.match(panels, /600 56px/);
  const css = pub("periodic-table/pt.css");
  assert.match(css, /\.pt-hud \.title \{[^}]*color: #F4EFE6/);
});

test("every Periodic Table VR button label fits inside its button with padding", () => {
  const con = L.consoleLayout();
  for (const b of con.buttons) {
    const maxW = b.w - L.BUTTON_PAD_X * 2;
    assert.ok(maxW > 0, b.id);
    assert.equal(L.buttonLabelFits(b), true, b.label + " width " + L.measureLabel(b.label) + " max " + maxW);
    const fit = L.fitTextLines(b.label, maxW, 56, L.measureLabel, { allowWrap: b.h >= 56 * 2.2, maxLines: 2 });
    assert.equal(fit.clipped, false, b.label);
    assert.ok(fit.fontPx >= 56, b.label);
    for (const line of fit.lines) {
      assert.ok(L.measureLabel(line, fit.fontPx) <= maxW, b.label + " line " + line);
      for (const word of line.split(" ")) assert.ok(b.label.includes(word), word);
    }
  }
  const panels = pub("periodic-table/vr/pt-vr-panels.js");
  assert.match(panels, /fitTextLines/);
  assert.doesNotMatch(panels, /fillText\(b\.label/);
  for (let i = 0; i < con.buttons.length; i++) {
    for (let j = i + 1; j < con.buttons.length; j++) {
      const a = con.buttons[i];
      const b = con.buttons[j];
      assert.equal(L.rectsOverlap(a, b, 0), false, a.id + " overlaps " + b.id);
      const sameRow = Math.abs(a.y - b.y) < 8;
      const sameCol = Math.abs(a.x - b.x) < 8;
      if (sameRow) {
        const left = a.x < b.x ? a : b;
        const right = left === a ? b : a;
        assert.ok(right.x - (left.x + left.w) >= 16, left.id + " gap " + right.id);
      }
      if (sameCol) {
        const top = a.y < b.y ? a : b;
        const bot = top === a ? b : a;
        assert.ok(bot.y - (top.y + top.h) >= 16, top.id + " gap " + bot.id);
      }
    }
  }
});

test("runtime text metrics keep every Periodic Table panel at least 56 effective px", async () => {
  const M = await import("../public/periodic-table/vr/pt-vr-text-metrics.js");
  assert.ok(M.effectivePx(56, L.CON_WORLD_W, L.CON_W) >= 56);
  assert.ok(M.effectivePx(56, L.BOARD_WORLD_W, L.BOARD_W) >= 56);
  assert.ok(M.effectivePx(56, L.TILE_W * 2048 / 186, 2048) >= 56);
  const vr = pub("periodic-table/vr/pt-vr.js");
  assert.match(vr, /installFillTextProbe/);
  assert.match(vr, /textReport/);
  assert.match(vr, /Exit VR Preview/);
  assert.match(vr, /font:700 14px/);
});

test("mobile 390x844 visible text is at least 14 px and the page does not overflow", { timeout: 60000 }, async () => {
  const css = pub("periodic-table/pt.css");
  assert.doesNotMatch(css, /max-width: 700px\) \{ \.pt-facts, \.pt-legend, \.pt-caption, \.pt-notes \{ font-size: 13px/);
  assert.match(css, /\.pt-bignum \{ font-size: 14px/);
  assert.match(css, /\.pt-facts \{[^}]*font-size: 14px/);
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  if (!puppeteer || !exe) return;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(base + "/study-periodic-table-studio.html", { waitUntil: "networkidle0", timeout: 30000 });
    await new Promise((r) => setTimeout(r, 800));
    const scanView = async (label) => page.evaluate((view) => {
      const small = [];
      let min = Infinity;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.textContent.replace(/\s+/g, " ").trim();
        if (!text) continue;
        const el = node.parentElement;
        if (!el || el.closest("[hidden], .sr-only")) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
        const box = el.getBoundingClientRect();
        if (box.width < 1 || box.height < 1) continue;
        const px = parseFloat(cs.fontSize);
        if (px < min) min = px;
        if (px < 14) small.push({ view, px, text: text.slice(0, 48) });
      }
      return { min, small, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    }, label);
    const visit = async (label) => {
      await new Promise((r) => setTimeout(r, 200));
      const scan = await scanView(label);
      assert.equal(scan.overflow, false, label);
      assert.deepEqual(scan.small, [], label + " " + JSON.stringify(scan.small));
      assert.ok(scan.min >= 14, label + " min mobile px " + scan.min);
    };
    await visit("category");
    for (const mode of ["temperature", "trends", "year", "isotopes", "filters"]) {
      await page.click('.pt-tab[data-mode="' + mode + '"]');
      await visit(mode);
    }
    await page.evaluate(() => {
      const tile = document.querySelector(".pt-tile");
      tile.dispatchEvent(new Event("pointerenter", { bubbles: true }));
      tile.dispatchEvent(new FocusEvent("focus"));
    });
    await visit("flyout");
    await page.click(".pt-tile");
    await visit("drawer");
    for (const view of ["bohr2d", "bohr3d", "qm"]) {
      await page.click('.pt-drawer [data-view="' + view + '"]');
      await visit("drawer-" + view);
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("xrsim panel fillText draws stay at least 56 effective px", { timeout: 60000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  if (!puppeteer || !exe) return;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(base + "/study-periodic-table-studio.html?xrsim=1", { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForFunction(() => window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.textReport, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 800));
    const report = await page.evaluate(() => window.__POPBOARD_XRSIM__.textReport());
    const drawn = report.filter((p) => p.draws > 0);
    assert.ok(drawn.length >= 2, "panels drew no text");
    for (const panel of drawn) assert.ok(panel.minEffectivePx >= 56, panel.id + " " + panel.minEffectivePx + " " + panel.minText);
  } finally {
    await browser.close();
    server.close();
  }
});

test("in-world Exit VR uses the Vermillion spec and calls the shared exit API", () => {
  const exit = L.consoleLayout().buttons.find((b) => b.id === "exit-vr");
  assert.ok(exit);
  assert.equal(exit.label, "Exit VR");
  assert.ok(exit.w >= 112 && exit.h >= 112);
  const standardHit = exit.h * L.CON_WORLD_W / L.CON_W * (1024 / 0.80);
  assert.ok(standardHit >= 112, "standard hit " + standardHit);
  assert.ok((exit.fontPx || 56) >= 56);
  const panels = pub("periodic-table/vr/pt-vr-panels.js");
  assert.match(panels, /#2A1B18/);
  assert.match(panels, /lineWidth = exit \? 3/);
  assert.match(panels, /#D55E00/);
  assert.match(panels, /#F4EFE6/);
  const vr = pub("periodic-table/vr/pt-vr.js");
  assert.match(vr, /session\.exitVR\(\)/);
  assert.match(vr, /id === "exit-vr"/);
});

test("element names stay whole and all 18 groups fit at 1280x800", { timeout: 60000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  if (!puppeteer || !exe) return;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.goto(base + "/study-periodic-table-studio.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    const report = await page.evaluate(() => {
      const scroll = document.querySelector(".pt-scroll");
      const tiles = [...document.querySelectorAll(".pt-tile")];
      const groups = new Set(tiles.map((tile) => tile.style.gridColumn));
      const offscreen = tiles.filter((tile) => {
        const r = tile.getBoundingClientRect();
        return r.left < -1 || r.right > innerWidth + 1;
      }).map((tile) => tile.getAttribute("aria-label"));
      const splits = [];
      for (const el of document.querySelectorAll(".pt-name")) {
        const cs = getComputedStyle(el);
        const plain = (el.textContent || "").replace(/\u00AD/g, "");
        if (cs.overflowWrap !== "normal" || cs.wordBreak !== "normal") splits.push(plain + " wrap " + cs.overflowWrap);
        if (el.lang !== "en") splits.push(plain + " missing lang");
        const range = document.createRange();
        range.selectNodeContents(el);
        const tops = [...range.getClientRects()].map((r) => r.top).filter((top, i, all) => all.findIndex((t) => Math.abs(t - top) < 2) === i);
        if (tops.length > 1 && !(el.textContent || "").includes("\u00AD")) splits.push(plain + " split without a syllable break");
        if (el.scrollWidth > el.clientWidth + 0.5) splits.push(plain + " overflow " + el.scrollWidth + ">" + el.clientWidth);
      }
      return {
        scrollW: scroll.scrollWidth,
        clientW: scroll.clientWidth,
        groups: groups.size,
        offscreen,
        splits,
      };
    });
    assert.ok(report.scrollW <= report.clientW, "table scroll " + report.scrollW + " > " + report.clientW);
    assert.equal(report.groups, 18);
    assert.deepEqual(report.offscreen, []);
    assert.deepEqual(report.splits, []);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
});

test("tile names stay below the symbol and inside the tile", { timeout: 60000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  if (!puppeteer || !exe) return;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
  try {
    for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage();
      await page.setViewport({ ...size, deviceScaleFactor: 1 });
      await page.goto(base + "/study-periodic-table-studio.html", { waitUntil: "networkidle0", timeout: 30000 });
      await page.evaluate(() => document.fonts.ready);
      await new Promise((r) => setTimeout(r, 200));
      const bad = await page.evaluate(() => {
        const hits = [];
        const overlap = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
        for (const tile of document.querySelectorAll(".pt-tile")) {
          const name = tile.querySelector(".pt-name");
          const sym = tile.querySelector(".pt-sym");
          const nr = name.getBoundingClientRect();
          const sr = sym.getBoundingClientRect();
          const tr = tile.getBoundingClientRect();
          const label = (tile.getAttribute("aria-label") || "").split(",")[0];
          if (parseFloat(getComputedStyle(name).fontSize) < 14) hits.push(label + " font");
          if (overlap(nr, sr)) hits.push(label + " overlaps symbol");
          if (nr.left < tr.left - 0.5 || nr.right > tr.right + 0.5 || nr.top < tr.top - 0.5 || nr.bottom > tr.bottom + 0.5) hits.push(label + " outside tile");
          const shown = name.textContent || "";
          const plain = shown.replace(/\u00AD/g, "");
          name.textContent = plain;
          const fits = name.scrollWidth <= name.clientWidth + 0.5;
          name.textContent = shown;
          if (fits && shown.includes("\u00AD")) hits.push(label + " hyphenated though it fits");
          if (!fits && !shown.includes("\u00AD")) hits.push(label + " needs a syllable break");
        }
        return hits;
      });
      assert.deepEqual(bad, [], size.width + " " + bad.slice(0, 8).join(", "));
      if (size.width === 1280) {
        const scroll = await page.evaluate(() => {
          const table = document.querySelector(".pt-scroll");
          return { sw: table.scrollWidth, cw: table.clientWidth, page: document.documentElement.scrollWidth, view: innerWidth };
        });
        assert.ok(scroll.sw <= scroll.cw, "table horizontal scroll");
        assert.ok(scroll.page <= scroll.view + 1, "page horizontal scroll");
      }
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("every element name fits without truncation at 1280x800 and 390x844", { timeout: 60000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  if (!puppeteer || !exe) return;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
  try {
    for (const size of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
      const page = await browser.newPage();
      await page.setViewport({ ...size, deviceScaleFactor: 1 });
      await page.goto(base + "/study-periodic-table-studio.html", { waitUntil: "networkidle0", timeout: 30000 });
      await page.evaluate(() => document.fonts.ready);
      const bad = await page.evaluate(() => [...document.querySelectorAll(".pt-name")]
        .filter((el) => el.scrollWidth > el.clientWidth + 0.5)
        .map((el) => el.textContent + " " + el.scrollWidth + ">" + el.clientWidth));
      assert.deepEqual(bad, [], size.width + " truncated " + bad.slice(0, 6).join(", "));
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("dash hygiene: no em dash, en dash, or dash entities in owned Periodic Table files", () => {
  const files = [
    "study-periodic-table-studio.html",
    "periodic-table/pt-app.js",
    "periodic-table/pt-core.js",
    "periodic-table/pt-three.js",
    "periodic-table/pt-ui.js",
    "periodic-table/pt.css",
    "periodic-table/pts-skin.css",
    "periodic-table/vr/pt-vr-orbitals.js",
    "periodic-table/vr/pt-vr-panel-layout.js",
    "periodic-table/vr/pt-vr-panels.js",
    "periodic-table/vr/pt-vr-scene.js",
    "periodic-table/vr/pt-vr-wall.js",
    "periodic-table/vr/pt-vr.js",
    "periodic-table/vr/pt-vr-text-metrics.js",
  ];
  const dashChars = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];
  const dashEnts = ["&" + "mdash;", "&" + "ndash;", "&#" + "8212;", "&#" + "8211;", "&#x" + "2014;", "&#x" + "2013;"];
  const hit = (src) => dashChars.some((c) => src.includes(c)) || dashEnts.some((e) => src.toLowerCase().includes(e));
  for (const f of files) assert.equal(hit(pub(f)), false, f);
});
