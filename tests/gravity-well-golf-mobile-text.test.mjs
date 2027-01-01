// Walk every visible Gravity Well Golf text node at 390x844 and require a 14 px floor.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { serve } from "./responsive-lib.mjs";

const require = createRequire(new URL("./package.json", import.meta.url));
let puppeteer = null;
try { puppeteer = require("puppeteer-core"); } catch {}
const exe = "/usr/local/bin/google-chrome";
const skip = !puppeteer ? "needs puppeteer-core and Chrome" : false;

function collectVisibleText() {
  const bad = [];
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
  }
  return { bad, overflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
}

async function assertFloor(page, label) {
  const report = await page.evaluate(collectVisibleText);
  assert.equal(report.bad.length, 0, label + " text under 14 px: " + JSON.stringify(report.bad));
  assert.equal(report.overflow, false, label + " overflows 390 px");
}

test("Gravity Well Golf mobile text stays at or above 14 px across every view", { skip, timeout: 90000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(base + "/study-gravity-well-golf.html", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector("#controls", { timeout: 15000 });
    await page.evaluate(() => document.fonts.ready);
    await new Promise((r) => setTimeout(r, 400));
    const caveatOpen = await page.evaluate(() => { const el = document.getElementById("caveat"); return !!(el && !el.hidden); });
    if (caveatOpen) {
      await assertFloor(page, "caveat flyout");
      await page.click("#caveatOk");
      await new Promise((r) => setTimeout(r, 200));
    }
    await assertFloor(page, "course");
    await page.click('.tabs [data-mode="sandbox"]');
    await new Promise((r) => setTimeout(r, 250));
    await assertFloor(page, "sandbox tab");
    await page.click('.tabs [data-mode="course"]');
    await new Promise((r) => setTimeout(r, 250));
    await assertFloor(page, "course tab");
    await page.click("#helpBtn");
    await new Promise((r) => setTimeout(r, 200));
    await assertFloor(page, "help drawer");
    await page.click("#caveatOk");
    await page.click("#sheetHandle");
    await new Promise((r) => setTimeout(r, 250));
    await assertFloor(page, "controls drawer");
    await page.click("#themeBtn");
    await new Promise((r) => setTimeout(r, 200));
    await assertFloor(page, "theme");
  } finally {
    await browser.close();
    server.close();
  }
});
