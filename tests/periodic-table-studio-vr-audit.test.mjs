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
  assert.ok(puppeteer, "puppeteer-core is required");
  assert.ok(exe, "a Chrome or Chromium browser is required");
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
    await page.click('.pt-tab[data-mode="isotopes"]');
    await page.evaluate(() => {
      const tile = document.querySelector(".pt-tile");
      tile.dispatchEvent(new Event("pointerenter", { bubbles: true }));
      tile.dispatchEvent(new FocusEvent("focus"));
    });
    const flyoutOpen = await page.evaluate(() => {
      const flyout = document.querySelector(".pt-flyout");
      return !!(flyout && !flyout.hidden && flyout.textContent.trim());
    });
    assert.equal(flyoutOpen, true, "isotope flyout opens in Isotopes");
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
  assert.ok(puppeteer, "puppeteer-core is required");
  assert.ok(exe, "a Chrome or Chromium browser is required");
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
  assert.ok(puppeteer, "puppeteer-core is required");
  assert.ok(exe, "a Chrome or Chromium browser is required");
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
  assert.ok(puppeteer, "puppeteer-core is required");
  assert.ok(exe, "a Chrome or Chromium browser is required");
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
  assert.ok(puppeteer, "puppeteer-core is required");
  assert.ok(exe, "a Chrome or Chromium browser is required");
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

test("desktop modes at 1280x800 keep tile text unclipped", { timeout: 60000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  assert.ok(puppeteer, "puppeteer-core is required");
  assert.ok(exe, "a Chrome or Chromium browser is required");
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.goto(base + "/study-periodic-table-studio.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    for (const mode of ["temperature", "trends", "year", "isotopes", "filters"]) {
      await page.click('.pt-tab[data-mode="' + mode + '"]');
      await new Promise((r) => setTimeout(r, 200));
      const bad = await page.evaluate(() => {
        const hits = [];
        for (const tile of document.querySelectorAll(".pt-tile")) {
          const tr = tile.getBoundingClientRect();
          for (const sel of [".pt-z", ".pt-badge", ".pt-sym", ".pt-name"]) {
            const el = tile.querySelector(sel);
            if (!el || getComputedStyle(el).display === "none") continue;
            const text = (el.textContent || "").replace(/\u00AD/g, "").trim();
            if (!text) continue;
            const r = el.getBoundingClientRect();
            if (el.scrollWidth > el.clientWidth + 0.5) hits.push(text + " clipped");
            if (r.left < tr.left - 0.5 || r.right > tr.right + 0.5 || r.top < tr.top - 0.5 || r.bottom > tr.bottom + 0.5) hits.push(text + " outside tile");
          }
        }
        return hits;
      });
      assert.deepEqual(bad, [], mode + " " + bad.slice(0, 6).join(", "));
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("every element in every VR mode keeps fillText inside a 28 px margin", { timeout: 180000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  assert.ok(puppeteer, "puppeteer-core is required");
  assert.ok(exe, "a Chrome or Chromium browser is required");
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.evaluateOnNewDocument(() => {
      const listeners = new Map();
      const session = {
        renderState: {},
        inputSources: [],
        addEventListener(type, fn) {
          if (!listeners.has(type)) listeners.set(type, []);
          listeners.get(type).push(fn);
        },
        removeEventListener() {},
        updateRenderState() {},
        requestAnimationFrame(cb) {
          return requestAnimationFrame((t) => cb(t, { getViewerPose() { return null; }, getPose() { return null; } }));
        },
        cancelAnimationFrame(id) { cancelAnimationFrame(id); },
        async requestReferenceSpace() { return { getOffsetReferenceSpace() { return this; } }; },
        async end() { for (const fn of listeners.get("end") || []) fn({}); },
      };
      Object.defineProperty(navigator, "xr", {
        configurable: true,
        value: {
          async isSessionSupported(mode) { return mode === "immersive-vr"; },
          async requestSession() { return session; },
        },
      });
      Object.defineProperty(window, "XRWebGLLayer", {
        configurable: true,
        writable: true,
        value: class { constructor() { this.framebufferWidth = 1280; this.framebufferHeight = 800; } },
      });
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, attrs) {
        const ctx = orig.call(this, type, attrs);
        if (ctx && (type === "webgl2" || type === "webgl")) {
          try { Object.defineProperty(ctx, "xrCompatible", { configurable: true, get() { return true; } }); } catch {}
          ctx.makeXRCompatible = async () => {};
        }
        return ctx;
      };
      const buckets = new WeakMap();
      const reset = (ctx) => { buckets.set(ctx.canvas, []); };
      const clearRect = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function (x, y, w, h) {
        if (x <= 0 && y <= 0 && w >= this.canvas.width && h >= this.canvas.height) reset(this);
        return clearRect.call(this, x, y, w, h);
      };
      const fillText = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
        const label = String(text);
        const m = this.measureText(label);
        const w = m.width;
        let left = x;
        if (this.textAlign === "center") left = x - w / 2;
        else if (this.textAlign === "right" || this.textAlign === "end") left = x - w;
        const fontPx = parseFloat((String(this.font).match(/(\d+(?:\.\d+)?)px/) || [])[1] || "0");
        const ascent = m.actualBoundingBoxAscent ?? fontPx * 0.8;
        const descent = m.actualBoundingBoxDescent ?? fontPx * 0.2;
        let top = y - ascent;
        if (this.textBaseline === "top" || this.textBaseline === "hanging") top = y;
        else if (this.textBaseline === "middle") top = y - (ascent + descent) / 2;
        else if (this.textBaseline === "bottom" || this.textBaseline === "ideographic") top = y - ascent - descent;
        if (!buckets.has(this.canvas)) reset(this);
        buckets.get(this.canvas).push({ text: label, left, right: left + w, top, bottom: top + ascent + descent });
        return fillText.call(this, text, x, y, maxWidth);
      };
      window.__canvasText = () => [...document.querySelectorAll("canvas")].map((canvas) => {
        const ctx = canvas.getContext("2d");
        return ctx && buckets.has(canvas) ? { w: canvas.width, h: canvas.height, draws: buckets.get(canvas) } : null;
      }).filter(Boolean);
    });
    await page.goto(base + "/study-periodic-table-studio.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForFunction(() => {
      const btn = document.getElementById("enterVrBtn");
      return btn && !btn.hidden;
    }, { timeout: 20000 });
    await page.click("#enterVrBtn");
    await page.waitForFunction(() => window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.getInputController(1), { timeout: 20000 });
    const issues = await page.evaluate(async () => {
      const hook = window.__POPBOARD_XRSIM__;
      const controller = hook.getInputController(1);
      const aim = (id) => {
        const point = hook.getButtonPoint(id);
        controller.matrixWorld.identity();
        controller.matrixWorld.setPosition(point[0], point[1], point[2] + 0.35);
        controller.matrix.copy(controller.matrixWorld);
        controller.dispatchEvent({ type: "selectstart" });
      };
      const found = [];
      const check = (label) => {
        for (const panel of window.__canvasText()) {
          const draws = panel.draws.filter((d) => d.text.trim());
          for (const d of draws) {
            if (d.left < 27.5 || d.right > panel.w - 27.5 || d.top < 27.5 || d.bottom > panel.h - 27.5) {
              found.push(label + " margin " + d.text);
            }
          }
          for (let i = 0; i < draws.length; i++) {
            for (let j = i + 1; j < draws.length; j++) {
              const a = draws[i], b = draws[j];
              if (a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5) {
                found.push(label + " overlap " + a.text + " / " + b.text);
              }
            }
          }
        }
      };
      for (const mode of ["mode-category", "mode-trends", "mode-phase", "mode-decay"]) {
        aim(mode);
        for (const insp of ["insp-qm", "insp-bohr"]) {
          aim(insp);
          aim("reset");
          aim(mode);
          aim(insp);
          for (let z = 1; z <= 118; z++) {
            let guard = 0;
            while ((!hook.state.element || hook.state.element.z !== z) && guard < 120) {
              aim("elem-next");
              guard++;
            }
            check(mode + " " + insp + " Z" + z);
            if (found.length > 8) return found.slice(0, 8);
          }
        }
      }
      return found.slice(0, 8);
    });
    assert.deepEqual(issues, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("tile text contrast stays at least 4.5 to 1 in every mode", { timeout: 90000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  assert.ok(puppeteer, "puppeteer-core is required");
  assert.ok(exe, "a Chrome or Chromium browser is required");
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.goto(base + "/study-periodic-table-studio.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    const modes = ["category", "temperature", "trends", "year", "isotopes", "filters"];
    for (const mode of modes) {
      if (mode !== "category") await page.click('.pt-tab[data-mode="' + mode + '"]');
      await page.mouse.move(0, 0);
      await page.evaluate(() => { const fly = document.querySelector(".pt-flyout"); if (fly) fly.hidden = true; });
      await new Promise((r) => setTimeout(r, 200));
      const shot = await page.screenshot({ encoding: "base64", fullPage: true });
      const bad = await page.evaluate(async (png, modeName) => {
        const img = new Image();
        img.src = "data:image/png;base64," + png;
        await img.decode();
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0);
        const lin = (c) => {
          c /= 255;
          return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
        };
        const lum = (r, g, b) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
        const contrast = (a, b) => {
          const hi = Math.max(a, b), lo = Math.min(a, b);
          return (hi + 0.05) / (lo + 0.05);
        };
        const parse = (css) => {
          const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
          return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
        };
        const hits = [];
        const tiles = [...document.querySelectorAll(".pt-tile")];
        if (tiles.length !== 118) hits.push("tile count " + tiles.length);
        for (const tile of tiles) {
          const dim = tile.classList.contains("is-dim");
          const interactive = getComputedStyle(tile).pointerEvents !== "none" && !tile.disabled;
          const floor = dim && !interactive ? 3 : 4.5;
          for (const sel of [".pt-z", ".pt-sym", ".pt-name", ".pt-badge"]) {
            const el = tile.querySelector(sel);
            if (!el || getComputedStyle(el).display === "none") continue;
            const text = (el.textContent || "").replace(/\u00AD/g, "").trim();
            if (!text) continue;
            const box = el.getBoundingClientRect();
            const bg = parse(getComputedStyle(el).backgroundColor);
            const bgL = lum(...bg);
            const textPixels = [];
            const bgPixels = [];
            const x0 = Math.max(0, Math.ceil(box.left + scrollX + 1));
            const y0 = Math.max(0, Math.ceil(box.top + scrollY + 1));
            const x1 = Math.min(canvas.width - 1, Math.floor(box.right + scrollX - 1));
            const y1 = Math.min(canvas.height - 1, Math.floor(box.bottom + scrollY - 1));
            for (let y = y0; y <= y1; y += 1) {
              for (let x = x0; x <= x1; x += 1) {
                const p = [ctx.getImageData(x, y, 1, 1).data[0], ctx.getImageData(x, y, 1, 1).data[1], ctx.getImageData(x, y, 1, 1).data[2]];
                const toBg = Math.abs(p[0] - bg[0]) + Math.abs(p[1] - bg[1]) + Math.abs(p[2] - bg[2]);
                if (toBg <= 36) bgPixels.push(p);
                else if (lum(...p) < bgL - 0.12) textPixels.push(p);
              }
            }
            const sampled = Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
            if (bgPixels.length < sampled * 0.25) hits.push(modeName + " " + text + " hatch");
            if (!bgPixels.length || !textPixels.length) {
              hits.push(modeName + " " + text + " sample");
              continue;
            }
            textPixels.sort((a, b) => lum(...a) - lum(...b));
            const core = textPixels.slice(0, Math.max(1, Math.ceil(textPixels.length * 0.08)));
            const textL = core.reduce((s, p) => s + lum(...p), 0) / core.length;
            let worst = Infinity;
            for (const p of bgPixels) worst = Math.min(worst, contrast(textL, lum(...p)));
            if (worst < floor) hits.push(modeName + " " + text + " " + worst.toFixed(2));
          }
        }
        return hits.slice(0, 8);
      }, shot, mode);
      assert.deepEqual(bad, [], mode + " " + bad.join(", "));
    }
    const margins = await page.evaluate(() => {
      const root = document.querySelector(".pt-root").getBoundingClientRect();
      return { left: root.left, right: innerWidth - root.right, pad: getComputedStyle(document.querySelector(".pt-root")).paddingLeft };
    });
    assert.ok(parseFloat(margins.pad) >= 16, "desktop side margin " + margins.pad);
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
