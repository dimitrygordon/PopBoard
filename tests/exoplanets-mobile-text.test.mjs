// Walk every visible Exoplanet text node at 390x844 and require a 14 px floor.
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

test("Exoplanet mobile text stays at or above 14 px across every view", { skip, timeout: 90000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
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
