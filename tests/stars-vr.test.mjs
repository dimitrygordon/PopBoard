import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import * as phys from "../public/stars/stars-physics.js";
import * as vr from "../public/stars/vr/stars-vr-model.js";

test("Stars VR: display size clamping 0.12 to 0.42 m on main sequence and up to 0.55 m for giants", () => {
  const sun = vr.displayRadiusMeters(1.0, "main-sequence");
  assert.equal(sun.radiusM, 0.30);
  assert.equal(sun.clamped, false);

  const tiny = vr.displayRadiusMeters(0.15, "main-sequence");
  assert.equal(tiny.radiusM, 0.12);
  assert.equal(tiny.clamped, true);
  assert.equal(tiny.label, "Size clamped for display");

  const huge = vr.displayRadiusMeters(15, "main-sequence");
  assert.equal(huge.radiusM, 0.42);
  assert.equal(huge.clamped, true);
  assert.equal(huge.label, "Size clamped for display");

  const giant = vr.displayRadiusMeters(100, "red-giant");
  assert.ok(giant.radiusM <= 0.55 && giant.radiusM > 0.30);
  assert.equal(giant.clamped, true);
  assert.equal(giant.label, "Giant sizes compressed");
});

test("Stars VR: Tesla-verified cutaway shell boundaries for red dwarf, Sun-like, and massive stars", () => {
  // M < 0.35: fully convective with distinct 0..0.25 R fusion core
  const red = vr.cutawayShells(0.2);
  assert.equal(red.kind, "fully-convective");
  assert.equal(red.shells.length, 2);
  assert.equal(red.shells[0].outer, 0.25);
  assert.equal(red.shells[1].outer, 1.0);

  // 0.35 <= M <= 1.3: Sun-like 0..0.25 core, 0.25..0.71 radiative, 0.71..1.00 convective
  const sun = vr.cutawayShells(1.0);
  assert.equal(sun.kind, "radiative-core");
  assert.equal(sun.shells.length, 3);
  assert.equal(sun.shells[0].outer, 0.25);
  assert.equal(sun.shells[1].outer, 0.71);
  assert.equal(sun.shells[2].outer, 1.0);

  // M > 1.3: massive convective fusion core 0..0.25..0.30 R, radiative envelope to 1.00 R
  const massive = vr.cutawayShells(10.0);
  assert.equal(massive.kind, "convective-core");
  assert.equal(massive.shells.length, 2);
  assert.ok(massive.shells[0].outer >= 0.25 && massive.shells[0].outer <= 0.30);
  assert.equal(massive.shells[1].outer, 1.0);
});

test("Stars VR: hydrostatic equilibrium, HR coordinates, and remnant thresholds match stars-physics.js", () => {
  const m = vr.createStarsVRState();
  m.setMass(1.0);
  const snap = m.getSnapshot();
  assert.deepEqual(snap.mainSequence, phys.mainSequence(1.0, phys.Z_SUN, phys.Y_SUN));
  assert.equal(snap.forces.gravity, snap.forces.pressure);

  // Squeeze the star: pressure beats gravity when compressed
  m.triggerSqueeze();
  const squeezed = m.getSnapshot();
  assert.ok(squeezed.xPerturb < 0);
  assert.ok(squeezed.forces.pressure > squeezed.forces.gravity);

  // HR plot: hotter stars are to the LEFT (smaller x) and more luminous stars are HIGHER (larger y)
  const hrSun = vr.hrPlotCoords(1, 5772);
  const hrHot = vr.hrPlotCoords(1000, 25000);
  const hrCool = vr.hrPlotCoords(0.01, 3200);
  assert.ok(hrHot.x < hrSun.x && hrSun.x < hrCool.x);
  assert.ok(hrHot.y > hrSun.y && hrSun.y > hrCool.y);

  // Remnant thresholds: 0.5, 8, 20, 40 M_sun
  assert.equal(vr.fate(0.3).remnant, "white-dwarf");
  assert.equal(vr.fate(1.0).remnant, "white-dwarf");
  assert.ok(vr.whiteDwarfMass(1.0) < vr.CHANDRASEKHAR);
  assert.equal(vr.fate(12).remnant, "neutron-star");
  assert.equal(vr.fate(25).remnant, "black-hole");
  assert.equal(vr.fate(45, 0.001).direct, true);
});

test("xrsim effective px stays at least 56 for student facing panel labels", async () => {
  const { createServer } = await import("node:http");
  const root = path.resolve(".");
  const pubRoot = path.resolve("public");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(pubRoot, url === "/" ? "study-stars.html" : url));
    if (!file.startsWith(pubRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://127.0.0.1:" + port + "/study-stars.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2800));
    const report = await page.evaluate(() => window.__starsVR.effective());
    for (const panel of [report.console, report.telemetry, report.hr]) {
      assert.ok(panel.samples > 0, panel.panel + " drew labels");
      assert.ok(panel.minEffectivePx >= 56, panel.panel + " min " + panel.minEffectivePx + " for " + panel.worstText);
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Exit VR uses Vermillion paint, shared exitVR, and 112 px standard hits", () => {
  const layout = vr.layoutStarsPanel([{ id: "m_sun", label: "1.0 Msun" }], 1);
  assert.ok(layout.buttons.some((b) => b.id === vr.EXIT_VR_ID && b.label === "Exit VR"));
  const model = fs.readFileSync(path.resolve("public/stars/vr/stars-vr-model.js"), "utf8");
  const src = fs.readFileSync(path.resolve("public/stars/vr/stars-vr.js"), "utf8");
  assert.match(model, /#2A1B18/);
  assert.match(model, /#D55E00/);
  assert.match(model, /#F4EFE6/);
  assert.match(src, /EXIT_VR_FILL/);
  assert.match(src, /vrSession\.exitVR\(\)/);
  assert.match(src, /getWorldQuaternion/);
  assert.equal(vr.layoutStarsPanel([{ id: "got_it", label: "Got It" }], 1, false).buttons.some((b) => b.id === vr.EXIT_VR_ID), false);
  const worldW = (56.5 * vr.STARS_PANEL_W) / (vr.STARS_PANEL_FONT * 1204.7);
  for (const b of layout.buttons) {
    assert.ok(b.height >= 112, b.id);
    assert.ok(vr.hitPxAtStandardScale(b.height, vr.STARS_PANEL_W, worldW) >= 112, b.id);
  }
});

test("portrait xrsim keeps every panel in frame at 1832x1920", async () => {
  const { createServer } = await import("node:http");
  const pubRoot = path.resolve("public");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(pubRoot, url === "/" ? "study-stars.html" : url));
    if (!file.startsWith(pubRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1832, height: 1920 });
    await page.goto("http://127.0.0.1:" + port + "/study-stars.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2800));
    const framing = await page.evaluate(() => window.__starsVR.framing());
    assert.equal(framing.allInFrame, true, JSON.stringify(framing));
    const buttons = await page.evaluate(() => window.__starsVR.buttons());
    assert.ok(buttons.minStandardPx >= 112, "min button " + buttons.minStandardPx);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("mobile study page text stays at least 14 px", async () => {
  const { createServer } = await import("node:http");
  const pubRoot = path.resolve("public");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(pubRoot, url === "/" ? "study-stars.html" : url));
    if (!file.startsWith(pubRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto("http://127.0.0.1:" + port + "/study-stars.html", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 1200));
    const minPx = await page.evaluate(async () => {
      const measure = () => {
        let min = Infinity;
        const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node = walk.nextNode();
        while (node) {
          const text = (node.textContent || "").trim();
          const el = node.parentElement;
          if (text && el) {
            const style = getComputedStyle(el);
            if (style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) !== 0) {
              const px = parseFloat(style.fontSize);
              if (px < min) min = px;
            }
          }
          node = walk.nextNode();
        }
        return min;
      };
      let min = measure();
      const openers = [...document.querySelectorAll("button, summary, [role=tab], .tab")];
      for (const el of openers) {
        if (el.id === "studyBackBtn" || el.id === "vrEnterBtn" || el.closest("[data-study-back]")) continue;
        if (el.hidden || el.disabled) continue;
        el.click();
        min = Math.min(min, measure());
      }
      return min;
    });
    assert.ok(minPx >= 14, "min mobile text " + minPx);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("telemetry label and value pairs share a fillText baseline within 2 px", async () => {
  const { createServer } = await import("node:http");
  const pubRoot = path.resolve("public");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(pubRoot, url === "/" ? "study-stars.html" : url));
    if (!file.startsWith(pubRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__fillPairs = [];
      const orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y, maxWidth) {
        if (this.canvas && this.canvas.width === 1024) {
          window.__fillPairs.push({ text: String(text), y, align: this.textAlign, font: this.font, w: this.canvas.width });
        }
        if (maxWidth == null) return orig.call(this, text, x, y);
        return orig.call(this, text, x, y, maxWidth);
      };
    });
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://127.0.0.1:" + port + "/study-stars.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2800));
    const pairs = [
      ["T_eff", "5772 K"],
      ["R", "1.00 Rsun"],
      ["Core T_c", "15.7 MK"],
      ["Self-Check", "none"],
    ];
    const fills = await page.evaluate(() => window.__fillPairs.slice(-50));
    for (const [label, value] of pairs) {
      const left = [...fills].reverse().find((f) => f.text === label && f.align === "left");
      const right = [...fills].reverse().find((f) => f.text === value && f.align === "right");
      assert.ok(left && right, label + " / " + value);
      assert.ok(Math.abs(left.y - right.y) <= 2, label + " y " + left.y + " vs " + value + " y " + right.y);
      assert.equal(left.font, right.font);
    }
    const getting = fills.filter((f) => f.text === "Getting" || f.text === "There" || f.text === "Getting There");
    assert.ok(getting.length >= 1, "Getting There drawn");
    assert.equal(new Set(getting.map((f) => f.font)).size, 1);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("mocked immersive select fires kit args at Exit VR and another button", async () => {
  const { createServer } = await import("node:http");
  const pubRoot = path.resolve("public");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(pubRoot, url === "/" ? "study-stars.html" : url));
    if (!file.startsWith(pubRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://127.0.0.1:" + port + "/study-stars.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2800));
    const result = await page.evaluate(() => {
      const diag = window.__starsVR;
      const other = diag.selectRay(0, diag.rayAtButton("m_mass"));
      const mass = diag.state.mass;
      const exit = diag.selectRay(1, diag.rayAtButton("exit-vr"));
      return { other: other && other.id, mass, exit: exit && exit.id, exited: diag.exited() };
    });
    assert.equal(result.other, "m_mass");
    assert.equal(result.mass, 10);
    assert.equal(result.exit, "exit-vr");
    assert.equal(result.exited, true);
    const vr = fs.readFileSync(path.resolve("public/stars/vr/stars-vr.js"), "utf8");
    assert.match(vr, /onSelectStart: \(handIndex, ray\) => handleControllerSelect\(handIndex, ray\)/);
    assert.match(vr, /onThumbstick: \(handIndex, axes\) =>/);
    assert.doesNotMatch(vr, /ev\.controller/);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Stars panel text bounds stay clear and button labels keep 16 px padding", async () => {
  const { createServer } = await import("node:http");
  const pubRoot = path.resolve("public");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(pubRoot, url === "/" ? "study-stars.html" : url));
    if (!file.startsWith(pubRoot) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": mime[path.extname(file)] || "application/octet-stream" });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__textBoxes = [];
      let canvasSeq = 0;
      const orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y, maxWidth) {
        if (this.canvas && this.canvas.width === 1024) {
          if (!this.canvas.__boxId) this.canvas.__boxId = ++canvasSeq;
          const metrics = this.measureText(String(text));
          const width = metrics.width;
          const ascent = metrics.actualBoundingBoxAscent || 50;
          const descent = metrics.actualBoundingBoxDescent || 14;
          let left = x;
          if (this.textAlign === "center") left = x - width / 2;
          if (this.textAlign === "right" || this.textAlign === "end") left = x - width;
          const top = this.textBaseline === "top" ? y : y - ascent;
          window.__textBoxes.push({
            text: String(text),
            canvasId: this.canvas.__boxId,
            left,
            right: left + width,
            top,
            bottom: top + ascent + descent,
          });
        }
        if (maxWidth == null) return orig.call(this, text, x, y);
        return orig.call(this, text, x, y, maxWidth);
      };
    });
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://127.0.0.1:" + port + "/study-stars.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2800));
    const vr = await import("../public/stars/vr/stars-vr-model.js");
    const consoleButtons = vr.layoutStarsPanel([
      { id: "m_red", label: "0.2 Msun" },
      { id: "m_sun", label: "1.0 Msun" },
      { id: "m_mass", label: "10 Msun" },
      { id: "m_down", label: "Mass -" },
      { id: "m_up", label: "Mass +" },
      { id: "squeeze", label: "Squeeze" },
      { id: "cutaway", label: "Cutaway" },
      { id: "life", label: "Play Life" },
      { id: "view", label: "Viewpoint" },
      { id: "height", label: "Stand/Sit" },
    ], 5, true).buttons;
    const telemetryButtons = vr.layoutStarsPanel([
      { id: "mode_next", label: "Next Mode" },
      { id: "explode", label: "Explode" },
      { id: "got_it", label: "Got It" },
      { id: "getting_there", label: "Getting There" },
    ], 4, false).buttons;
    const boxes = await page.evaluate(() => window.__textBoxes.slice(-60));
    const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const scale = boxes.find((item) => item.text === "1:1 solar");
    assert.ok(scale, "Scale value drawn");
    const lum = boxes.find((item) => item.text === "1.00 Lsun");
    assert.ok(lum, "Sun luminosity reads 1.00 Lsun");
    const getting = boxes.filter((item) => item.text === "Getting There" || item.text === "Getting" || item.text === "There");
    assert.equal(getting.length, 1);
    assert.equal(getting[0].text, "Getting There");
    const groups = new Map();
    for (const box of boxes) {
      if (!groups.has(box.canvasId)) groups.set(box.canvasId, []);
      groups.get(box.canvasId).push(box);
    }
    assert.equal(groups.size, 2);
    const panels = [...groups.values()].map((group) => ({
      group,
      buttons: group.some((item) => item.text === "Exit VR") ? consoleButtons : telemetryButtons,
    }));
    for (const panel of panels) {
      for (const box of panel.group) {
        const owner = panel.buttons.find((b) => box.left >= b.x && box.right <= b.x + b.width && box.top >= b.y && box.bottom <= b.y + b.height);
        if (!owner) {
          for (const b of panel.buttons) {
            const rect = { left: b.x, right: b.x + b.width, top: b.y, bottom: b.y + b.height };
            assert.equal(hits(box, rect), false, box.text + " intersects button " + b.id);
          }
          continue;
        }
        assert.ok(box.left - owner.x >= 16, owner.id + " left pad " + (box.left - owner.x));
        assert.ok(owner.x + owner.width - box.right >= 16, owner.id + " right pad");
      }
      for (let i = 0; i < panel.group.length; i++) {
        for (let j = i + 1; j < panel.group.length; j++) {
          assert.equal(hits(panel.group[i], panel.group[j]), false, panel.group[i].text + " intersects " + panel.group[j].text);
        }
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Stars VR: zero em dashes and vendored Three.js only", () => {
  const files = [
    "public/stars/vr/stars-vr-model.js",
    "public/stars/vr/stars-vr.js",
    "public/study-stars.html",
  ];
  for (const rel of files) {
    const src = fs.readFileSync(path.resolve(rel), "utf8");
    assert.equal(src.includes("\u2014"), false, "Em dash found in " + rel);
    assert.equal(/https?:\/\/cdn|unpkg\.com|esm\.sh/.test(src), false, "External CDN in " + rel);
  }
});
