// Headless browser E2E verification for Remote Telescope Simulator (Open Observatory Sandbox).
// Serves public/ on a local port, runs desktop (1280x800) + mobile (390x844), checks 0 console/page errors,
// verifies .glb pivot nodes, open sandbox workflow, .glb 404 SVG fallback, reduced motion, and link/asset 200s.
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
const SHOTS_DIR = process.env.RTS_SHOTS_DIR || "/workspace/rts-verify-shots";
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
const port = server.address().port;
const baseUrl = `http://127.0.0.1:${port}`;

const chromePath = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const browser = await puppeteer.launch({
  executablePath: chromePath,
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
  // 1. Desktop 1280x800 Launch + Open Sandbox happy path
  await runCase("Desktop 1280x800: launch screen, .glb pivots, open sandbox flow, stretch viewer, 0 errors", async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    const errors = [];
    const badResponses = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(`console.error: ${msg.text()}`);
    });
    page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
    page.on("response", (res) => {
      if (res.status() >= 400 && !res.url().includes("missing-test.glb")) {
        badResponses.push(`${res.status()} ${res.url()}`);
      }
    });

    await page.goto(`${baseUrl}/study-remote-telescope.html`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__RTS_DEBUG__.loaded === true, { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 450));

    const dbg = await page.evaluate(() => ({
      mode: window.__RTS_DEBUG__.mode(),
      usingFallback: window.__RTS_DEBUG__.usingFallback(),
      pivotsFound: window.__RTS_DEBUG__.pivotsFound,
      missingPivots: window.__RTS_DEBUG__.missingPivots,
      hasCanvas: !!document.querySelector("#rtsStage canvas"),
    }));
    assert.strictEqual(dbg.mode, "preview");
    assert.strictEqual(dbg.usingFallback, false, "expected WebGL + GLB loaded on desktop");
    assert.strictEqual(dbg.hasCanvas, true);
    assert.strictEqual(dbg.missingPivots.length, 0, `missing pivots: ${dbg.missingPivots.join(", ")}`);
    assert.strictEqual(dbg.pivotsFound.length, 6, `expected 6 pivots, got ${dbg.pivotsFound.length}`);

    await page.screenshot({ path: join(SHOTS_DIR, "desktop-launch.png") });

    // Enter Observatory
    await page.click('[data-testid="enter-observatory-btn"]');
    await page.waitForSelector('[data-testid="sandbox-hud"]');

    // Switch site to KP then back to MK, switch target via catalog picker
    await page.click('[data-action="select-site"][data-site="KP"]');
    await page.click('[data-action="select-site"][data-site="MK"]');
    await page.click('[data-testid="target-pill"]');
    await page.waitForSelector('[data-testid="target-picker"]');
    const targetCount = await page.$$eval(".rts-target-row", (els) => els.length);
    assert.strictEqual(targetCount, 12, "all 12 catalog targets must be open immediately");
    await page.click('[data-action="select-target"][data-target="M42"]');

    // Open Dome -> Slew -> Select filter -> Expose
    await page.click('[data-testid="toggle-dome-btn"]');
    await page.click('[data-testid="slew-btn"]');
    await page.click('[data-action="select-filter"][data-filter="Ha"]');
    await new Promise((r) => setTimeout(r, 450));
    await page.screenshot({ path: join(SHOTS_DIR, "desktop-sim.png") });

    // Expose & Queue -> auto-opens stretch viewer
    await page.click('[data-testid="expose-btn"]');
    await page.waitForSelector('[data-testid="stretch-viewer"]', { timeout: 5000 });
    await page.click('[data-testid="auto-stretch-btn"]');
    await new Promise((r) => setTimeout(r, 150));
    await page.click('[data-action="close-viewer"]');

    assert.deepStrictEqual(badResponses, [], `HTTP errors: ${badResponses.join("; ")}`);
    assert.deepStrictEqual(errors, [], `Console/page errors: ${errors.join("; ")}`);
    await page.close();
  });

  // 2. Mobile 390x844 Launch + Open Sandbox bottom sheet
  await runCase("Mobile 390x844: launch screen, 4-tab bottom sheet, no horizontal overflow, 0 errors", async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const errors = [];
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto(`${baseUrl}/study-remote-telescope.html`, { waitUntil: "networkidle0" });
    await page.waitForFunction(() => window.__RTS_DEBUG__ && window.__RTS_DEBUG__.loaded === true, { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 350));
    await page.screenshot({ path: join(SHOTS_DIR, "mobile-launch.png") });

    await page.click('[data-testid="enter-observatory-btn"]');
    await page.waitForSelector(".rts-mobile-sheet");
    for (const tab of ["airmass", "filter", "expose", "slew"]) {
      await page.click(`[data-action="mobile-tab"][data-tab="${tab}"]`);
    }
    await page.click('[data-action="mobile-tab"][data-tab="expose"]');
    await new Promise((r) => setTimeout(r, 300));
    await page.screenshot({ path: join(SHOTS_DIR, "mobile-sim.png") });

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert.strictEqual(overflow, false, "mobile layout has horizontal overflow");
    assert.deepStrictEqual(errors, [], `Mobile errors: ${errors.join("; ")}`);
    await page.close();
  });

  // 3. GLB 404 fallback renders 2D SVG with 0 unhandled errors
  await runCase("GLB 404 fallback renders 2D SVG observatory with 0 page errors", async () => {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto(`${baseUrl}/study-remote-telescope.html?mode=sim&fallback=1`, { waitUntil: "networkidle0" });
    await page.waitForSelector(".rts-svg-fallback", { timeout: 5000 });
    const fb = await page.evaluate(() => window.__RTS_DEBUG__.usingFallback());
    assert.strictEqual(fb, true);
    assert.deepStrictEqual(pageErrors, [], `Fallback page errors: ${pageErrors.join("; ")}`);
    await page.close();
  });

  // 4. prefers-reduced-motion snaps cleanly
  await runCase("prefers-reduced-motion snaps state machine immediately with 0 errors", async () => {
    const page = await browser.newPage();
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));

    await page.goto(`${baseUrl}/study-remote-telescope.html?mode=sim`, { waitUntil: "networkidle0" });
    await page.waitForSelector('[data-testid="slew-btn"]');
    await page.click('[data-testid="slew-btn"]');
    const smState = await page.evaluate(() => window.__RTS_DEBUG__.sm().state);
    assert.ok(smState === "TRACKING" || smState === "IDLE_OPEN", `expected snapped state, got ${smState}`);
    assert.deepStrictEqual(errors, []);
    await page.close();
  });

  // 5. Study page keeps remote-telescope unlisted until Dimitry approves
  await runCase("study.html keeps remote-telescope unlisted in public gallery", async () => {
    const page = await browser.newPage();
    await page.goto(`${baseUrl}/study.html`, { waitUntil: "networkidle0" });
    const shown = await page.evaluate(() => document.body.innerText.includes("Remote Telescope Simulator"));
    assert.strictEqual(shown, false, "remote-telescope should remain unlisted in study.html");
    await page.close();
  });

  console.log(`ALL ${passed} BROWSER E2E CASES PASSED`);
} finally {
  await browser.close();
  server.close();
}
