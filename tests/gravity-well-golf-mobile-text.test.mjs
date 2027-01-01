// Walk every visible Gravity Well Golf text node at 390x844 and require a 14 px floor.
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
  const title = document.querySelector(".hud .title");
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

test("Gravity Well Golf mobile text stays at or above 14 px across every view", { timeout: 90000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ ...chrome, headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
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
    const title = await page.evaluate(() => document.querySelector(".hud .title").textContent.trim());
    assert.equal(title, "Gravity Well Golf");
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
