import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as L from "../public/atom-builder/vr/ab-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");

test("P2-2: concise wrapped callouts replace clipped left-panel lines", () => {
  assert.equal(L.SCALE_CALLOUT, "Not to scale: nucleus is ~1/100,000 atom width");
  assert.equal(L.SHELL_CALLOUT, "4th shell cap (4) simplifies Z <= 20");
  assert.equal(L.CAPTION_FONT_PX, 56);
  const board = L.boardLayout();
  assert.equal(board.captionFontPx, 56);
  assert.equal(board.captions[0].text, L.SCALE_CALLOUT);
  assert.equal(board.captions[1].text, L.SHELL_CALLOUT);
  const panels = pub("atom-builder/vr/ab-vr-panels.js");
  assert.match(panels, /SCALE_CALLOUT/);
  assert.match(panels, /SHELL_CALLOUT/);
  assert.doesNotMatch(panels, /SCALE_DISCLAIMER\.slice/);
  assert.match(panels, /fillWrapped/);
});

test("P2-2: bins sit at bench height and panels use the 1.20 m arc", () => {
  const scene = pub("atom-builder/vr/ab-vr-scene.js");
  assert.match(scene, /eyeY - 0\.52/);
  assert.match(scene, /-0\.78/);
  assert.match(scene, /34 \* Math\.PI \/ 180/);
  assert.match(scene, /radius = 1\.20/);
  assert.match(scene, /eyeY - 0\.15/);
  assert.match(scene, /consoleMesh\.lookAt\(eyeX, panelY, eyeZ\)/);
  assert.match(scene, /PANEL_WORLD_H/);
});

test("CC-2 is owned by shared vr-kit; Atom Builder keeps the existing VRInput parent", () => {
  const src = pub("atom-builder/vr/ab-vr.js");
  assert.match(src, /new VRInput\(THREE, renderer, S\.scene,/);
});

test("console keeps 56 px captions, 112 px hits, Exit VR, and no overlap", () => {
  const con = L.consoleLayout();
  assert.deepEqual(L.layoutIssues(con), []);
  assert.ok(con.buttons.some((b) => b.id === "exit-vr" && b.label === "Exit VR"));
  assert.ok(con.captionFontPx >= 56);
  for (const b of con.buttons) {
    assert.ok(b.w >= 112 && b.h >= 112, b.id);
    assert.ok((b.fontPx || 56) >= 56, b.id);
  }
});

test("telemetry charge value is drawn once, at label size, on the label baseline", () => {
  const panels = pub("atom-builder/vr/ab-vr-panels.js");
  const vr = pub("atom-builder/vr/ab-vr.js");
  assert.match(panels, /drawTelemetryRow\(ctx, "Charge", state\.chargeLine \|\| "0 H"/);
  assert.match(panels, /600 56px/);
  assert.doesNotMatch(vr, /chargeLine: badge\.text/);
  assert.match(vr, /badge\.ion \|\| "neutral"/);
  const scene = pub("atom-builder/vr/ab-vr-scene.js");
  assert.match(scene, /PANEL_WORLD_H/);
  assert.match(scene, /panelY/);
});

test("mobile CSS raises locator cells, help, and type to the audit floors", () => {
  const living = pub("atom-builder/ab-living.css");
  const theme = pub("atom-builder/atom-builder-theme.css");
  assert.match(living, /grid-template-columns: repeat\(18, 44px\)/);
  assert.match(living, /min-width: 44px; min-height: 44px/);
  assert.match(theme, /\.fun-help/);
  assert.match(theme, /min-width: var\(--ab-hit\)/);
  const html = pub("study-atom-builder.html");
  assert.match(html, /if \(xrsim && btn\) btn\.hidden = true/);
});

test("every Atom Builder VR button label fits inside its button with padding", () => {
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
      for (const word of line.split(" ")) assert.ok(b.label.split(" ").includes(word), word);
    }
  }
  const panels = pub("atom-builder/vr/ab-vr-panels.js");
  assert.match(panels, /fitTextLines/);
  assert.doesNotMatch(panels, /fillText\(b\.label/);
  for (let i = 0; i < con.buttons.length; i++) {
    for (let j = i + 1; j < con.buttons.length; j++) {
      const a = con.buttons[i];
      const b = con.buttons[j];
      assert.equal(L.rectsOverlap(a, b), false, a.id + " overlaps " + b.id);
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

test("runtime text metrics keep every Atom Builder panel at least 56 effective px", async () => {
  const M = await import("../public/atom-builder/vr/ab-vr-text-metrics.js");
  const boardW = L.PANEL_WORLD_H * L.BOARD_W / L.BOARD_H;
  assert.ok(M.effectivePx(56, L.PANEL_WORLD_W, L.CON_W) >= 56);
  assert.ok(M.effectivePx(56, boardW, L.BOARD_W) >= 56);
  const squeezed = M.drawnCanvasPx({
    font: "600 56px system-ui, sans-serif",
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    measureText: () => ({ width: 800 }),
  }, "Stable nucleus", 400);
  assert.ok(squeezed < 56);
  const vr = pub("atom-builder/vr/ab-vr.js");
  assert.match(vr, /installFillTextProbe/);
  assert.match(vr, /textReport/);
  assert.match(vr, /Exit VR Preview/);
  assert.match(vr, /font:700 14px/);
});

test("mobile 390x844 visible text is at least 14 px and the page does not overflow", { timeout: 60000 }, async () => {
  const theme = pub("atom-builder/atom-builder-theme.css");
  const living = pub("atom-builder/ab-living.css");
  assert.match(theme, /\.fun-chip, \.canvas-box \.fun-chip \{[^}]*font-size: 14px !important/);
  assert.match(living, /\.ab-charge, \.ab-massno \{ font-size: 14px/);
  assert.match(living, /\.ab-meter \{[^}]*font-size: 14px/);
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
    await page.goto(base + "/study-atom-builder.html", { waitUntil: "networkidle0", timeout: 30000 });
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
        let px = parseFloat(cs.fontSize);
        const svg = el.ownerSVGElement;
        if (svg) {
          const vb = svg.viewBox && svg.viewBox.baseVal;
          const rect = svg.getBoundingClientRect();
          if (vb && vb.width > 0) px = px * (rect.width / vb.width);
        }
        if (px < min) min = px;
        if (px < 14) small.push({ view, px, text: text.slice(0, 48) });
      }
      return { min, small, overflow: document.documentElement.scrollWidth > innerWidth + 1 };
    }, label);
    const seen = [];
    const visit = async (label) => {
      await new Promise((r) => setTimeout(r, 250));
      const scan = await scanView(label);
      seen.push(scan);
      assert.equal(scan.overflow, false, label);
      assert.deepEqual(scan.small, [], label + " " + JSON.stringify(scan.small));
      assert.ok(scan.min >= 14, label + " min mobile px " + scan.min);
    };
    await visit("build");
    await page.click('[data-mode="sandbox"]');
    await page.evaluate(() => {
      const sheet = document.getElementById("controls");
      if (sheet) sheet.dataset.snap = "full";
      document.querySelectorAll("details").forEach((d) => { d.open = true; });
    });
    await visit("sandbox");
    await page.click('[data-mode="table"]');
    await visit("table");
    await page.click('[data-mode="build"]');
    await visit("build-return");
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
    await page.goto(base + "/study-atom-builder.html?xrsim=1", { waitUntil: "networkidle0", timeout: 30000 });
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
  const standardHit = exit.h * L.PANEL_WORLD_W / L.CON_W * (1024 / 0.80);
  assert.ok(standardHit >= 112, "standard hit " + standardHit);
  assert.ok((exit.fontPx || 56) >= 56);
  const panels = pub("atom-builder/vr/ab-vr-panels.js");
  assert.match(panels, /#2A1B18/);
  assert.match(panels, /lineWidth = exit \? 3/);
  assert.match(panels, /#D55E00/);
  assert.match(panels, /#F4EFE6/);
  const vr = pub("atom-builder/vr/ab-vr.js");
  assert.match(vr, /session\.exitVR\(\)/);
  assert.match(vr, /id === "exit-vr"/);
});

test("every proton and neutron combo up to Z 10 keeps VR fillText inside a 28 px margin", { timeout: 180000 }, async () => {
  const living = pub("atom-builder/ab-living.css");
  assert.match(living, /\.ab-particle\.has-svg text \{ display: none; \}/);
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
        buckets.get(this.canvas).push({
          text: label, left, right: left + w, top, bottom: top + ascent + descent,
        });
        return fillText.call(this, text, x, y, maxWidth);
      };
      window.__canvasText = () => [...document.querySelectorAll("canvas")].map((canvas) => {
        const ctx = canvas.getContext("2d");
        return ctx && buckets.has(canvas) ? { w: canvas.width, h: canvas.height, draws: buckets.get(canvas) } : null;
      }).filter(Boolean);
    });
    await page.goto(base + "/study-atom-builder.html", { waitUntil: "networkidle0", timeout: 30000 });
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
      aim("clear");
      check("empty");
      for (let p = 0; p <= 10; p++) {
        if (p > 0) aim("p-plus");
        const nMax = 30;
        for (let n = 0; n <= nMax; n++) {
          if (n > 0) aim("n-plus");
          check("Z" + p + " N" + n);
          if (found.length > 8) return found.slice(0, 8);
        }
        for (let n = 0; n < nMax; n++) aim("n-minus");
      }
      for (const id of ["tgt-h1", "tgt-he4", "tgt-c12", "tgt-c14"]) {
        aim(id);
        check(id);
      }
      return found.slice(0, 8);
    });
    assert.deepEqual(issues, []);
  } finally {
    await browser.close();
    server.close();
  }
});

test("mobile sheet scrolls every expanded decay chain into view", { timeout: 60000 }, async () => {
  const theme = pub("atom-builder/atom-builder-theme.css");
  assert.match(theme, /\.controls\.fun-sheet-on \{[^}]*overflow-y: auto/);
  assert.match(theme, /\.controls\.fun-sheet-on \{[^}]*max-height: 88dvh/);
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
    await page.goto(base + "/study-atom-builder.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.click('[data-mode="sandbox"]');
    await page.evaluate(() => {
      document.querySelectorAll("details").forEach((d) => { d.open = true; });
    });
    for (let i = 0; i < 3; i++) {
      const snap = await page.evaluate(() => document.getElementById("controls")?.dataset.snap);
      if (snap === "full") break;
      await page.click("#sheetHandle");
      await new Promise((r) => setTimeout(r, 350));
    }
    await new Promise((r) => setTimeout(r, 400));
    const report = await page.evaluate(() => {
      const sheet = document.getElementById("controls");
      const chains = [...document.querySelectorAll(".decay-chain")];
      const last = chains.at(-1);
      sheet.scrollTop = sheet.scrollHeight;
      const sr = sheet.getBoundingClientRect();
      const lr = last.getBoundingClientRect();
      return {
        chains: chains.length,
        overflowY: getComputedStyle(sheet).overflowY,
        scrollable: sheet.scrollHeight > sheet.clientHeight + 1,
        visible: lr.top >= sr.top - 1 && lr.bottom <= sr.bottom + 1 && lr.height > 0,
        lastBottom: lr.bottom,
        sheetBottom: sr.bottom,
      };
    });
    assert.ok(report.chains >= 3, "expected the natural decay chains");
    assert.equal(report.overflowY, "auto");
    assert.equal(report.scrollable, true);
    assert.equal(report.visible, true, JSON.stringify(report));
  } finally {
    await browser.close();
    server.close();
  }
});

test("dash hygiene: no em dash, en dash, or dash entities in owned Atom Builder files", () => {
  const files = [
    "study-atom-builder.html",
    "atom-builder/ab-decay.js",
    "atom-builder/ab-living.css",
    "atom-builder/ab-model.js",
    "atom-builder/ab-scene.js",
    "atom-builder/ab-ui.js",
    "atom-builder/atom-builder-theme.css",
    "atom-builder/vr/ab-vr-clouds.js",
    "atom-builder/vr/ab-vr-nucleus.js",
    "atom-builder/vr/ab-vr-panel-layout.js",
    "atom-builder/vr/ab-vr-panels.js",
    "atom-builder/vr/ab-vr-scene.js",
    "atom-builder/vr/ab-vr.js",
    "atom-builder/vr/ab-vr-text-metrics.js",
  ];
  const dashChars = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];
  const dashEnts = ["&" + "mdash;", "&" + "ndash;", "&#" + "8212;", "&#" + "8211;", "&#x" + "2014;", "&#x" + "2013;"];
  const hit = (src) => dashChars.some((c) => src.includes(c)) || dashEnts.some((e) => src.toLowerCase().includes(e));
  for (const f of files) assert.equal(hit(pub(f)), false, f);
  assert.equal(hit(readFileSync(fileURLToPath(import.meta.url), "utf8")), false);
});
