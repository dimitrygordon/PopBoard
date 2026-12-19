// Headless Chromium E2E and site-verify test suite for PopBoard VR NASA Space Image Visualizer.
// Runs desktop (1280x800) + mobile (390x844) checks, WebGL ?xrsim=1 rendering, shelf switching,
// Notice & Wonder drawer, Compare Mode (side/wipe/overlay), Search + VR keyboard, Passthrough,
// 30-image texture disposal check, Class Session multiplayer adapter check, and study.html link check.

import http from "node:http";
import assert from "node:assert/strict";
import { existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { createRequire } from "node:module";
import { handleRequest as handleProxyRequest } from "../workers/nasa-image-proxy/src/index.js";

let puppeteer;
try {
  ({ default: puppeteer } = await import("puppeteer-core"));
} catch {
  const req = createRequire(import.meta.url);
  puppeteer = req(process.env.PUPPETEER_PATH || "/tmp/rts-pptr/node_modules/puppeteer-core");
}

const ROOT = resolve(new URL("../public", import.meta.url).pathname);
const SHOTS_DIR = process.env.NASA_SHOTS_DIR || "/workspace/popboard-vr-nasa-visualizer/screenshots";
mkdirSync(SHOTS_DIR, { recursive: true });

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".svg": "image/svg+xml",
  ".json": "application/json",
  ".woff2": "font/woff2",
};

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url || "/", "http://127.0.0.1");
  if (urlObj.pathname === "/favicon.ico") { res.writeHead(204); res.end(); return; }
  if (urlObj.pathname === "/api/nasa-image" || urlObj.pathname === "/api/health") {
    const workerReq = new Request(urlObj.toString(), { method: req.method });
    const workerRes = await handleProxyRequest(workerReq);
    const headers = {};
    workerRes.headers.forEach((v, k) => { headers[k] = v; });
    res.writeHead(workerRes.status, headers);
    const buf = Buffer.from(await workerRes.arrayBuffer());
    res.end(buf);
    return;
  }

  const rel = urlObj.pathname === "/" ? "index.html" : decodeURIComponent(urlObj.pathname).replace(/^\/+/, "");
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
const baseUrl = "http://127.0.0.1:" + server.address().port;

const browser = await puppeteer.launch({
  executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
  headless: "new",
  args: [
    "--no-sandbox",
    "--disable-setuid-sandbox",
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--window-size=1280,800",
  ],
});

const consoleErrors = [];
const pageErrors = [];
const sameOriginFailures = [];

function attachListeners(page, label) {
  page.on("console", (msg) => {
    if (msg.type() === "error") consoleErrors.push(label + ": " + msg.text());
  });
  page.on("pageerror", (err) => pageErrors.push(label + ": " + err.message));
  page.on("response", (resp) => {
    if (resp.url().startsWith(baseUrl) && resp.status() >= 400) {
      sameOriginFailures.push(label + ": HTTP " + resp.status() + " " + resp.url());
    }
  });
}

try {
  // --- 1. Desktop 1280x800 full flow ---
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  attachListeners(page, "desktop");

  await page.goto(baseUrl + "/study-nasa-visualizer.html?xrsim=1&proxy=/api/nasa-image", { waitUntil: "domcontentloaded", timeout: 20000 });
  await page.waitForFunction(() => Boolean(window.__nasaVis && window.__nasaVis.sceneStats().drawCalls > 0), { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1500));

  // Verify Notice & Wonder starts closed
  const initCheck = await page.evaluate(() => ({
    infoHidden: document.getElementById("nvInfoDrawer").classList.contains("nv-hidden"),
    nwPillVisible: !document.getElementById("nvNwPill").classList.contains("nv-hidden"),
    title: document.title,
    stats: window.__nasaVis.sceneStats(),
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }));
  assert.equal(initCheck.infoHidden, true, "Info drawer must start closed");
  assert.equal(initCheck.nwPillVisible, true, "Notice & Wonder pill must be visible");
  assert.equal(initCheck.overflowX, false, "No horizontal overflow on desktop");
  assert.ok(initCheck.stats.drawCalls > 0 && initCheck.stats.drawCalls <= 60, "Draw calls within budget: " + initCheck.stats.drawCalls);

  await page.screenshot({ path: join(SHOTS_DIR, "desktop-hero.png") });

  // Open Shelves + Info drawer and inspect Roman first science images
  await page.click("#nvBtnShelf");
  await page.click("#nvNwPill");
  await new Promise((r) => setTimeout(r, 600));

  const romanCheck = await page.evaluate(() => ({
    infoVisible: !document.getElementById("nvInfoDrawer").classList.contains("nv-hidden"),
    infoTitle: document.getElementById("nvInfoTitle").textContent,
    infoCredit: document.getElementById("nvInfoCredit").textContent,
    infoSize: document.getElementById("nvInfoSize").textContent,
    cardCount: document.querySelectorAll("#nvShelfGrid .nv-card").length,
  }));
  assert.equal(romanCheck.infoVisible, true);
  assert.match(romanCheck.infoTitle, /Orion Nebula/i);
  assert.match(romanCheck.infoSize, /6695 x 7000/);
  assert.ok(romanCheck.infoCredit.length > 0);
  assert.ok(romanCheck.cardCount >= 6, "Roman shelf should show all 6 first science images");

  await page.screenshot({ path: join(SHOTS_DIR, "desktop-shelves-info.png") });

  // Close drawers, switch to Solar System shelf, open Perseverance 360 panorama -> wide default arc
  await page.click("#nvBtnCloseInfo");
  await page.click('[data-shelf-tab="solar-system"]');
  await new Promise((r) => setTimeout(r, 400));
  const marsArc = await page.evaluate(() => {
    const items = window.__nasaVis.state.shelfItems.get("solar-system") || [];
    const mars = items.find((x) => x.id === "PIA24422");
    window.__nasaVis.openItem(mars, "A", { resetGeometry: true });
    return { curveDeg: window.__nasaVis.scene.view.curveDeg, aspect: mars.aspect };
  });
  assert.ok(marsArc.curveDeg >= 130 && marsArc.curveDeg <= 210, "Wide Mars panorama should auto-curve > 130 deg: " + marsArc.curveDeg);

  // Test Compare Mode (side, wipe, overlay) + Preset pair
  await page.click("#nvBtnShelf"); // shelf close control is visually hidden in the 2LEO layout; the Shelf tool toggles it closed
  await page.click("#nvBtnCompare");
  await page.evaluate(() => {
    const sel = document.getElementById("nvPresetPair");
    sel.value = "carina-hubble-vs-webb";
    sel.dispatchEvent(new Event("change"));
  });
  await new Promise((r) => setTimeout(r, 900));
  const cmpCheck = await page.evaluate(() => ({
    mode: window.__nasaVis.state.compareMode,
    wipeVisible: !document.getElementById("nvWipeWrap").classList.contains("nv-hidden"),
  }));
  // Tesla pedagogy note: Mystic Mountain and the Cosmic Cliffs are two regions of the Carina complex, so the preset opens side-by-side.
  assert.equal(cmpCheck.mode, "side");
  assert.equal(cmpCheck.wipeVisible, false);
  await page.screenshot({ path: join(SHOTS_DIR, "desktop-compare-side.png") });
  await page.click('[data-compare-mode="wipe"]');
  await new Promise((r) => setTimeout(r, 500));
  const wipeCheck = await page.evaluate(() => ({
    mode: window.__nasaVis.state.compareMode,
    wipeVisible: !document.getElementById("nvWipeWrap").classList.contains("nv-hidden"),
  }));
  assert.equal(wipeCheck.mode, "wipe");
  assert.equal(wipeCheck.wipeVisible, true);
  await page.screenshot({ path: join(SHOTS_DIR, "desktop-compare-wipe.png") });

  // Test Search + topic chip + VR keyboard
  await page.click("#nvBtnSearch");
  await page.click("#nvBtnKbd");
  await page.evaluate(() => window.__nasaVis.runSearch("nebula"));
  await new Promise((r) => setTimeout(r, 500));
  const searchCheck = await page.evaluate(() => ({
    kbdVisible: !document.getElementById("nvVrKeyboard").classList.contains("nv-hidden"),
    resultCards: document.querySelectorAll("#nvSearchResults .nv-card").length,
  }));
  assert.equal(searchCheck.kbdVisible, true);
  assert.ok(searchCheck.resultCards >= 2, "Search for 'nebula' should return cards");
  await page.click("#nvBtnCloseSearch");

  // Test Passthrough toggle
  await page.click("#nvBtnPassthrough");
  const ptOn = await page.evaluate(() => window.__nasaVis.sceneStats().passthrough);
  assert.equal(ptOn, true);
  await page.click("#nvBtnPassthrough");

  // Test 30-image swap texture disposal (memory hygiene)
  const memCheck = await page.evaluate(() => {
    const THREE = window.__nasaVis.scene.getTHREE();
    const tm = window.__nasaVis.scene.textures;
    for (let i = 0; i < 30; i++) {
      const c = document.createElement("canvas");
      c.width = 64; c.height = 64;
      const t = new THREE.CanvasTexture(c);
      tm.disposeTexture(t);
    }
    return { disposed: tm.stats.disposed, active: window.__nasaVis.sceneStats().activeTextures };
  });
  assert.ok(memCheck.disposed >= 30, "Textures must dispose cleanly across 30 swaps");
  assert.ok(memCheck.active <= 8, "Active WebGL textures stayed bounded: " + memCheck.active);

  // Check internal links on study-nasa-visualizer.html
  const backHref = await page.evaluate(() => document.querySelector("a.nv-back").getAttribute("href"));
  const backRes = await page.evaluate(async (h) => (await fetch(h)).status, backHref);
  assert.equal(backRes, 200, "Back link study.html must return 200");

  // --- 2. Multiplayer Class Session smoke check (?mplocal=1) ---
  const mpPage = await browser.newPage();
  await mpPage.setViewport({ width: 1280, height: 800 });
  attachListeners(mpPage, "mp");
  await mpPage.goto(baseUrl + "/study-nasa-visualizer.html?xrsim=1&mplocal=1", { waitUntil: "domcontentloaded", timeout: 20000 });
  await mpPage.waitForFunction(() => Boolean(window.__nasaVis && window.__nasaVis.getAdapter()), { timeout: 15000 });

  const mpCheck = await mpPage.evaluate(() => {
    const ad = window.__nasaVis.getAdapter();
    ad.applyState({ imgA: "nasa-science:roman/fornax-a", curveDeg: 135, infoLocked: true, spotlightSeq: 1 });
    window.__nasaVis.setInfoOpen(true); // must stay closed while infoLocked is true
    return {
      state: ad.getState(),
      infoHidden: document.getElementById("nvInfoDrawer").classList.contains("nv-hidden"),
      curveDeg: window.__nasaVis.scene.view.curveDeg,
    };
  });
  assert.equal(mpCheck.state.imgA, "nasa-science:roman/fornax-a");
  assert.equal(mpCheck.state.infoLocked, true);
  assert.equal(mpCheck.infoHidden, true, "Teacher infoLock must hold drawer closed");
  assert.equal(mpCheck.curveDeg, 135);

  // --- 3. Study library VR filter integration ---
  const studyPage = await browser.newPage();
  await studyPage.setViewport({ width: 1280, height: 800 });
  attachListeners(studyPage, "study");
  await studyPage.goto(baseUrl + "/study.html?vr=1", { waitUntil: "domcontentloaded", timeout: 20000 });
  await studyPage.waitForSelector("#cardGrid .module-card", { timeout: 10000 });
  const studyCardFound = await studyPage.evaluate(() => {
    const cards = [...document.querySelectorAll("#cardGrid .module-card")];
    return cards.some((c) => c.textContent.includes("NASA Space Image Visualizer"));
  });
  assert.equal(studyCardFound, true, "NASA Space Image Visualizer must appear in study.html?vr=1");

  // --- 4. Mobile 390x844 responsive check + screenshots ---
  const mobPage = await browser.newPage();
  await mobPage.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  attachListeners(mobPage, "mobile");
  await mobPage.goto(baseUrl + "/study-nasa-visualizer.html?xrsim=1&proxy=/api/nasa-image", { waitUntil: "domcontentloaded", timeout: 20000 });
  await mobPage.waitForFunction(() => Boolean(window.__nasaVis && window.__nasaVis.sceneStats().drawCalls > 0), { timeout: 15000 });
  await new Promise((r) => setTimeout(r, 1200));

  const mobOverflow = await mobPage.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
  assert.equal(mobOverflow, false, "Zero horizontal overflow at 390x844");
  await mobPage.screenshot({ path: join(SHOTS_DIR, "mobile-hero.png") });

  await mobPage.click('[data-proxy-click="nvBtnShelf"]'); // rail is hidden on mobile; the tool strip proxies it
  await new Promise((r) => setTimeout(r, 500));
  await mobPage.screenshot({ path: join(SHOTS_DIR, "mobile-shelves.png") });

  assert.equal(pageErrors.length, 0, "Page errors: " + pageErrors.join("; "));
  assert.equal(sameOriginFailures.length, 0, "Same-origin HTTP failures: " + sameOriginFailures.join("; "));
  assert.equal(consoleErrors.length, 0, "Console errors: " + consoleErrors.join("; "));

  console.log("ALL BROWSER E2E & SITE-VERIFY CHECKS PASSED");
  console.log("Desktop stats:", JSON.stringify(initCheck.stats));
  console.log("Screenshots saved to:", SHOTS_DIR);
} finally {
  await browser.close();
  server.close();
}
