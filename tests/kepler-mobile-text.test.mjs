// Walk every visible Kepler text node at 390x844 and require a 14 px floor.
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { serve, chromePath } from "./responsive-lib.mjs";

const require = createRequire(new URL("./package.json", import.meta.url));

let puppeteer = null;
try { puppeteer = require("puppeteer-core"); } catch {}
const exe = chromePath();
const skip = !puppeteer || !exe ? "needs puppeteer-core and Chrome" : false;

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
    const overflowHidden = cs.overflowX === "hidden" || cs.overflow === "hidden" || cs.textOverflow === "ellipsis";
    if (overflowHidden && el.scrollWidth > el.clientWidth + 1) {
      clipped.push({ text: text.slice(0, 80), scrollWidth: el.scrollWidth, clientWidth: el.clientWidth });
    }
  }
  return {
    bad,
    clipped,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  };
}

test("Kepler mobile text stays at or above 14 px at 390x844", { skip, timeout: 60000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({
    executablePath: exe,
    headless: true,
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(base + "/study-kepler.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);

    const views = ["default"];
    let report = await page.evaluate(collectVisibleText);
    assert.equal(report.bad.length, 0, "default view text under 14 px: " + JSON.stringify(report.bad));
    assert.equal(report.clipped.length, 0, "default view clipped text: " + JSON.stringify(report.clipped));
    assert.equal(report.overflow, false, "default view overflows 390 px");

    for (const id of ["propertiesBtn", "lawToolsBtn", "extrasBtn", "tutorialBtn"]) {
      await page.click("#" + id);
      await new Promise((resolve) => setTimeout(resolve, 200));
      report = await page.evaluate(collectVisibleText);
      views.push(id);
      assert.equal(report.bad.length, 0, id + " text under 14 px: " + JSON.stringify(report.bad));
      assert.equal(report.clipped.length, 0, id + " clipped text: " + JSON.stringify(report.clipped));
      assert.equal(report.overflow, false, id + " overflows 390 px");
      await page.keyboard.press("Escape");
    }
    assert.equal(views.length, 5);
  } finally {
    await browser.close();
    server.close();
  }
});
