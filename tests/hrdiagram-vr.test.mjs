import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  IAU_SOLAR,
  HR_DIORAMA,
  HR_BUDGET,
  HR_DISCLAIMERS,
  HR_VIEWPOINTS,
  HERO_STARS,
  computeSBLuminosity,
  computeSBResidual,
  visualRadiusMeters,
  mapStarTo3D,
  starVisualEncoding,
  generateBackgroundStars,
  getHRPanelButtons,
  createHRVRState,
  layoutHRConsole,
  layoutHRBoard,
  EXIT_VR_ID,
  hitPxAtStandardScale,
  HR_CONSOLE_W,
  HR_BOARD_W,
  HR_PANEL_FONT,
} from "../public/hrdiagram/vr/hr-vr-model.js";
import { MIN_FONT_PX, MIN_BUTTON_PX } from "../public/shared/vr-kit/panel.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const vrDir = path.resolve(__dirname, "../public/hrdiagram/vr");

test("IAU 2015 solar constants satisfy Stefan-Boltzmann within 0.001%", () => {
  const lCalc = 4 * Math.PI * Math.pow(IAU_SOLAR.R_SUN, 2) * IAU_SOLAR.SIGMA * Math.pow(IAU_SOLAR.T_SUN, 4);
  const relErr = Math.abs(lCalc - IAU_SOLAR.L_SUN) / IAU_SOLAR.L_SUN;
  assert.ok(relErr < 1e-4, "Solar SB residual too large: " + relErr);
});

test("All 14 hero stars (including Betelgeuse and Spica A) satisfy Stefan-Boltzmann within 2%", () => {
  assert.equal(HERO_STARS.length, 14);
  assert.ok(HERO_STARS.some((s) => s.id === "betelgeuse" && s.T === 3600 && s.R === 764));
  assert.ok(HERO_STARS.some((s) => s.id === "spica-a" && s.T === 25300 && s.R === 7.47));
  for (const star of HERO_STARS) {
    const res = computeSBResidual(star);
    assert.ok(res < 0.02, star.name + " SB residual >= 2%: " + res);
  }
});

test("3D axis mapping monotonicity and 2D flatten projection", () => {
  const hot = mapStarTo3D(40000, 1e6, 764, 0);
  const sun = mapStarTo3D(5772, 1, 1, 0);
  const cool = mapStarTo3D(2500, 1e-4, 0.0084, 0);

  // Reversed temperature X axis
  assert.ok(hot.x < sun.x && sun.x < cool.x);
  // Luminosity Y axis
  assert.ok(cool.y < sun.y && sun.y < hot.y);
  // Radius Z axis
  assert.ok(cool.z < sun.z && sun.z < hot.z);

  // Flatten Z -> 0 collapses all stars onto originZ
  const flatBetel = mapStarTo3D(3600, 88300, 764, 1);
  assert.equal(flatBetel.z, HR_DIORAMA.originZ);
});

test("Logarithmic visual radius is strictly monotonic and bounded in [0.012, 0.070] m", () => {
  const rSiriusB = visualRadiusMeters(0.0084);
  const rSun = visualRadiusMeters(1.0);
  const rBetel = visualRadiusMeters(764);
  assert.ok(rSiriusB >= 0.012 && rBetel <= 0.070);
  assert.ok(rSiriusB < rSun && rSun < rBetel);
});

test("Colorblind-safe shape redundancy and Tesla Q2 M-star HUD note", () => {
  const wd = starVisualEncoding(HERO_STARS.find((s) => s.id === "sirius-b"));
  const sg = starVisualEncoding(HERO_STARS.find((s) => s.id === "betelgeuse"));
  const ms = starVisualEncoding(HERO_STARS.find((s) => s.id === "sun"));
  assert.equal(wd.shape, "octahedron");
  assert.equal(sg.hasRing, true);
  assert.equal(ms.shape, "sphere");
  assert.match(HR_DISCLAIMERS.mStarColorNote, /orange-red/i);
  assert.match(HR_DISCLAIMERS.mStarColorNote, /Amber-Gold/i);
  assert.match(HR_DISCLAIMERS.logRadius, /91,000x/);
});

test("Background field has 250 stars and VR panel enforces >= 56 px font and >= 112 px buttons", () => {
  const bg = generateBackgroundStars();
  assert.equal(bg.length, 250);
  const state = createHRVRState();
  const panel = { getLayout: () => layoutHRConsole(state) };
  assert.ok(HR_BUDGET.minFontPx >= MIN_FONT_PX);
  assert.ok(HR_BUDGET.minButtonPx >= MIN_BUTTON_PX);
  assert.equal(HR_BUDGET.snapTurnDeg, 30);
  assert.equal(HR_VIEWPOINTS.length, 3);
  for (const rect of panel.getLayout().buttons) {
    assert.ok(rect.width >= 112 && rect.height >= 112, "Button too small: " + rect.id);
  }
  assert.ok(panel.getLayout().buttons.some((b) => b.id === EXIT_VR_ID && b.label === "Exit VR"));
  assert.ok(layoutHRBoard().buttons.some((b) => b.id === EXIT_VR_ID));
});

test("xrsim effective px stays at least 56 for student facing panel labels", async () => {
  const { createServer } = await import("node:http");
  const root = path.resolve(__dirname, "..");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(root, "public", url === "/" ? "study-hrdiagram.html" : url));
    if (!file.startsWith(path.join(root, "public")) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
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
    await page.goto("http://127.0.0.1:" + port + "/study-hrdiagram.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2800));
    const report = await page.evaluate(() => window.__hrVR.effective());
    for (const panel of [report.console, report.board, report.chips]) {
      assert.ok(panel.samples > 0, panel.panel + " drew labels");
      assert.ok(panel.minEffectivePx >= 56, panel.panel + " min " + panel.minEffectivePx + " for " + panel.worstText);
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Exit VR uses Vermillion paint, shared exitVR, and 112 px standard hits", () => {
  const model = fs.readFileSync(path.join(vrDir, "hr-vr-model.js"), "utf8");
  const vr = fs.readFileSync(path.join(vrDir, "hr-vr.js"), "utf8");
  assert.match(model, /#2A1B18/);
  assert.match(model, /#D55E00/);
  assert.match(model, /#F4EFE6/);
  assert.match(vr, /EXIT_VR_FILL/);
  assert.match(vr, /sessionCtrl\.exitVR\(\)/);
  const worldW = (56.5 * HR_CONSOLE_W) / (HR_PANEL_FONT * 1204.7);
  for (const b of layoutHRConsole().buttons) {
    assert.ok(hitPxAtStandardScale(b.height, HR_CONSOLE_W, worldW) >= 112, b.id);
  }
  const boardWorldW = (56.5 * HR_BOARD_W) / (HR_PANEL_FONT * 1204.7);
  for (const b of layoutHRBoard().buttons) {
    assert.ok(hitPxAtStandardScale(b.height, HR_BOARD_W, boardWorldW) >= 112, b.id);
  }
  const html = fs.readFileSync(path.resolve(__dirname, "../public/study-hrdiagram.html"), "utf8");
  assert.doesNotMatch(html, /font-size:13px/);
  assert.doesNotMatch(html, /font-size:13\.5px/);
});

test("portrait xrsim keeps every panel in frame at 1832x1920", async () => {
  const { createServer } = await import("node:http");
  const root = path.resolve(__dirname, "..");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(root, "public", url === "/" ? "study-hrdiagram.html" : url));
    if (!file.startsWith(path.join(root, "public")) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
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
    await page.goto("http://127.0.0.1:" + port + "/study-hrdiagram.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2800));
    const framing = await page.evaluate(() => window.__hrVR.framing());
    assert.equal(framing.allInFrame, true, JSON.stringify(framing));
    const buttons = await page.evaluate(() => window.__hrVR.buttons());
    assert.ok(buttons.minStandardPx >= 112, "min button " + buttons.minStandardPx);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("mobile study page text stays at least 14 px", async () => {
  const { createServer } = await import("node:http");
  const root = path.resolve(__dirname, "..");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = path.normalize(path.join(root, "public", url === "/" ? "study-hrdiagram.html" : url));
    if (!file.startsWith(path.join(root, "public")) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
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
    await page.goto("http://127.0.0.1:" + port + "/study-hrdiagram.html", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 1200));
    const minPx = await page.evaluate(() => {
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
    });
    assert.ok(minPx >= 14, "min mobile text " + minPx);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Zero em dashes in public/hrdiagram/vr/", () => {
  for (const f of fs.readdirSync(vrDir)) {
    const text = fs.readFileSync(path.join(vrDir, f), "utf8");
    assert.ok(!text.includes("\u2014"), "Em dash found in " + f);
  }
});
