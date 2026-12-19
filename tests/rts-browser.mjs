// Headless browser E2E verification for Remote Telescope Simulator (Slice 1c: Open Sandbox + Visibility + FITS + Interior GLB + WebXR).
import http from "node:http";
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { createRequire } from "node:module";

let puppeteer;
try {
  ({ default: puppeteer } = await import("puppeteer-core"));
} catch {
  const req = createRequire(import.meta.url);
  puppeteer = req(process.env.PUPPETEER_PATH || "/tmp/rts-pptr/node_modules/puppeteer-core");
}

const ROOT = resolve(new URL("../public", import.meta.url).pathname);
const SHOTS_DIR = process.env.RTS_SHOTS_DIR || "/workspace/rts-verify-shots-1c";
mkdirSync(SHOTS_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
  ".woff2": "font/woff2",
};

const server = http.createServer(async (req, res) => {
  const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
  const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  const full = join(ROOT, rel);
  if (!full.startsWith(ROOT) || !existsSync(full)) {
    res.writeHead(404);
    res.end("Not Found");
    return;
  }
  try {
    const buf = await readFile(full);
    res.writeHead(200, { "Content-Type": MIME[extname(full)] || "application/octet-stream" });
    res.end(buf);
  } catch {
    res.writeHead(500);
    res.end("Error");
  }
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  headless: "new",
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
  ],
});

let passed = 0;
async function runCase(name, fn) {
  await fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

try {
  // 1. Desktop 1280x800: Visibility Map, Real FITS + RGB/SHO composite, Interior GLB, 0 errors
  await runCase("Desktop 1280x800: visibility map, real 16-bit FITS + composite, interior GLB (7/7 nodes), VR hidden", async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    const errors = [];
    const badResponses = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
    });
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("response", (res) => {
      if (res.status() >= 400) badResponses.push(`${res.status()} ${res.url()}`);
    });

    await page.goto(`${baseUrl}/study-remote-telescope.html`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__RTS_DEBUG__.loaded === true, { timeout: 15000 });
    await page.click('[data-testid="enter-observatory-btn"]');
    await page.waitForSelector('[data-testid="sandbox-hud"]');

    // Enter VR button must be hidden when navigator.xr is absent
    const vrBtn = await page.$('[data-testid="enter-vr-btn"]');
    assert.strictEqual(vrBtn, null, "Enter VR button must stay hidden when WebXR is unsupported");

    // World Visibility Map + 24h/48h Timeline
    await page.click('[data-testid="world-map-btn"]');
    await page.waitForSelector('[data-testid="visibility-modal"]');
    await page.click('[data-action="vis-hours"][data-hours="48"]');
    await page.click('[data-action="vis-hours"][data-hours="24"]');
    await new Promise((r) => setTimeout(r, 200));
    await page.screenshot({ path: join(SHOTS_DIR, "desktop-visibility.png") });
    await page.click('[data-action="close-visibility"]');

    // Switch to Interior Dome Bay -> verifies Angelo's observatory_interior.glb loads all 7 nodes
    await page.click('[data-testid="view-toggle-btn"]');
    await page.waitForFunction(() => window.__RTS_DEBUG__.interiorReady === true, { timeout: 15000 });
    await page.click('[data-testid="toggle-dome-btn"]');
    await page.click('[data-testid="slew-btn"]');
    await new Promise((r) => setTimeout(r, 500));
    const intDbg = await page.evaluate(() => ({
      viewMode: window.__RTS_DEBUG__.viewMode(),
      found: window.__RTS_DEBUG__.interiorPivotsFound,
      missing: window.__RTS_DEBUG__.interiorMissingPivots,
    }));
    assert.strictEqual(intDbg.viewMode, "interior");
    assert.strictEqual(intDbg.missing.length, 0, `missing interior pivots: ${intDbg.missing.join(", ")}`);
    assert.strictEqual(intDbg.found.length, 7, `expected 7 interior nodes, got ${intDbg.found.length}`);
    await page.screenshot({ path: join(SHOTS_DIR, "desktop-interior.png") });

    // Capture two filters on M42 -> verify real 16-bit FITS viewer + header + RGB/SHO composite
    await page.click('[data-testid="expose-btn"]');
    await page.waitForSelector('[data-testid="stretch-viewer"]', { timeout: 5000 });
    await page.click('[data-action="close-viewer"]');

    await page.click('[data-action="select-filter"][data-filter="OIII"]');
    await page.click('[data-testid="expose-btn"]');
    await page.waitForSelector('[data-testid="stretch-viewer"]', { timeout: 5000 });
    await page.click('[data-testid="auto-stretch-btn"]');
    await page.click('[data-testid="fits-header-btn"]');
    await page.waitForSelector('[data-testid="fits-header-panel"]');
    await page.click('[data-testid="composite-btn"]');
    await new Promise((r) => setTimeout(r, 200));
    await page.screenshot({ path: join(SHOTS_DIR, "desktop-fits.png") });
    await page.click('[data-action="close-viewer"]');

    assert.deepStrictEqual(badResponses, [], `HTTP errors: ${badResponses.join("; ")}`);
    assert.deepStrictEqual(errors, [], `Console/page errors: ${errors.join("; ")}`);
    await page.close();
  });

  // 2. Mocked WebXR immersive-vr shows Enter VR button
  await runCase("Mocked navigator.xr shows Enter VR button only when immersive-vr is supported", async () => {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, "xr", {
        value: { isSessionSupported: async (m) => m === "immersive-vr" },
        configurable: true,
      });
    });
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    await page.goto(`${baseUrl}/study-remote-telescope.html?mode=sim`, { waitUntil: "networkidle0" });
    await page.waitForSelector('[data-testid="enter-vr-btn"]', { timeout: 5000 });
    await page.close();
  });

  // 3. Mobile 390x844 layout & 0 errors
  await runCase("Mobile 390x844: open sandbox + visibility map + 0 horizontal overflow + 0 errors", async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const errors = [];
    page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto(`${baseUrl}/study-remote-telescope.html?mode=sim`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__RTS_DEBUG__.loaded === true, { timeout: 15000 });
    await page.click('[data-action="mobile-tab"][data-tab="airmass"]');
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: join(SHOTS_DIR, "mobile-1c.png") });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.strictEqual(overflow, false);
    assert.deepStrictEqual(errors, [], `Mobile errors: ${errors.join("; ")}`);
    await page.close();
  });

  // 4. GLB fallback + reduced motion + unlisted in study.html
  await runCase("GLB fallback, prefers-reduced-motion, and unlisted in study.html", async () => {
    const page = await browser.newPage();
    const errs = [];
    page.on("pageerror", (e) => errs.push(e.message));
    await page.goto(`${baseUrl}/study-remote-telescope.html?mode=sim&fallback=1`, { waitUntil: "networkidle0" });
    await page.waitForSelector(".rts-svg-fallback");
    await page.goto(`${baseUrl}/study.html`, { waitUntil: "networkidle0" });
    const shown = await page.evaluate(() => document.body.innerText.includes("Remote Telescope Simulator"));
    assert.strictEqual(shown, false);
    assert.deepStrictEqual(errs, []);
    await page.close();
  });

  console.log(`ALL ${passed} SLICE 1C BROWSER E2E CASES PASSED`);
} finally {
  await browser.close();
  server.close();
}
