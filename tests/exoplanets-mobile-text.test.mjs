// Walk every visible Exoplanet text node at 390x844 and require a 14 px floor.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { serve } from "./responsive-lib.mjs";

const require = createRequire(new URL("./package.json", import.meta.url));
const puppeteer = require("puppeteer-core");
const exe = process.env.PUPPETEER_EXECUTABLE_PATH || undefined;
const chrome = exe ? { executablePath: exe } : { channel: "chrome" };

function collectVisibleText() {
  const bad = [];
  const clipped = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = node.textContent.replace(/\s+/g, " ").trim();
    if (!text) continue;
    const el = node.parentElement;
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) continue;
    const px = parseFloat(cs.fontSize);
    if (!(px >= 14)) bad.push({ px, text: text.slice(0, 80), tag: el.tagName, id: el.id });
    const ellipsis = cs.textOverflow === "ellipsis" || cs.overflowX === "hidden" || cs.overflow === "hidden";
    if (ellipsis && el.scrollWidth > el.clientWidth + 1) {
      clipped.push({ text: text.slice(0, 80), id: el.id, className: el.className, scroll: el.scrollWidth, client: el.clientWidth });
    }
  }
  const title = document.getElementById("targetTitle");
  if (title && title.scrollWidth > title.clientWidth + 1) {
    clipped.push({ text: title.textContent, id: title.id, className: title.className, scroll: title.scrollWidth, client: title.clientWidth });
  }
  return { bad, clipped, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
}

async function assertFloor(page, label) {
  const report = await page.evaluate(collectVisibleText);
  assert.equal(report.bad.length, 0, label + " text under 14 px: " + JSON.stringify(report.bad));
  assert.equal(report.clipped.length, 0, label + " clipped text: " + JSON.stringify(report.clipped));
  assert.equal(report.overflow, false, label + " overflows 390 px");
}

test("Exoplanet mobile text stays at or above 14 px across every view", { timeout: 90000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ ...chrome, headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(base + "/study-exoplanets.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    await assertFloor(page, "star field");
    const star = await page.$("#fieldStars [role=option], #fieldStars button, #fieldStars .star");
    if (star) await star.click();
    else await page.evaluate(() => { const el = document.querySelector("#fieldStars *"); if (el) el.click(); });
    await new Promise((r) => setTimeout(r, 300));
    await assertFloor(page, "analysis");
    const title = await page.evaluate(() => {
      const el = document.getElementById("targetTitle");
      return { text: el.textContent, scroll: el.scrollWidth, client: el.clientWidth };
    });
    assert.ok(title.text.includes("·"), "star header " + title.text);
    assert.ok(title.scroll <= title.client + 1, "star header clipped " + JSON.stringify(title));
    for (const name of ["lightcurve", "fold", "rv", "orbit", "inclination"]) {
      await page.click('.tool[data-show="' + name + '"]');
      await new Promise((r) => setTimeout(r, 200));
      await assertFloor(page, name);
    }
    await page.click("#verdictBtn");
    await new Promise((r) => setTimeout(r, 200));
    await assertFloor(page, "verdict flyout");
    await page.click("#fieldBtn");
    await new Promise((r) => setTimeout(r, 200));
    await assertFloor(page, "field return");
  } finally {
    await browser.close();
    server.close();
  }
});

function hookFoldText() {
  window.__foldDraws = [];
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (str, x, y, maxW) {
    const canvas = this.canvas;
    if (canvas && canvas.id === "foldCanvas") {
      const match = String(this.font).match(/(\d+(?:\.\d+)?)px/);
      const fontPx = match ? Number(match[1]) : 0;
      const width = this.measureText(String(str)).width;
      let left = x;
      if (this.textAlign === "center") left = x - width / 2;
      if (this.textAlign === "right") left = x - width;
      const top = this.textBaseline === "middle" ? y - fontPx / 2 : y - fontPx;
      const bottom = this.textBaseline === "middle" ? y + fontPx / 2 : y;
      const cssW = canvas.getBoundingClientRect().width;
      const cssH = canvas.getBoundingClientRect().height;
      window.__foldDraws.push({ text: String(str), left, right: left + width, top, bottom, cssW, cssH });
    }
    return orig.call(this, str, x, y, maxW);
  };
}

async function assertFoldLabelsInside(page, label) {
  await page.evaluate(() => { window.__foldDraws = []; });
  await page.click('.tool[data-show="fold"]');
  await new Promise((r) => setTimeout(r, 300));
  const bad = await page.evaluate(() => (window.__foldDraws || []).filter((d) => d.left < -0.5 || d.top < -0.5 || d.right > d.cssW + 0.5 || d.bottom > d.cssH + 0.5));
  assert.equal(bad.length, 0, label + " fold labels clipped: " + JSON.stringify(bad));
}

test("Exoplanet Fold chart labels stay inside the canvas on desktop and mobile", { timeout: 90000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ ...chrome, headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    for (const view of [{ width: 1280, height: 800, mobile: false }, { width: 390, height: 844, mobile: true }]) {
      const page = await browser.newPage();
      await page.evaluateOnNewDocument(hookFoldText);
      await page.setViewport({ width: view.width, height: view.height, deviceScaleFactor: 1, isMobile: view.mobile, hasTouch: view.mobile });
      await page.goto(base + "/study-exoplanets.html", { waitUntil: "domcontentloaded", timeout: 30000 });
      await page.waitForSelector("#fieldStars .field-star", { timeout: 15000 });
      await page.click("#fieldStars .field-star");
      await new Promise((r) => setTimeout(r, 300));
      await assertFoldLabelsInside(page, view.mobile ? "mobile" : "desktop");
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
