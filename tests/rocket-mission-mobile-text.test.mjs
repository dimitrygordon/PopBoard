// Walk every visible Rocket Mission text node at 390x844 and require a 14 px floor.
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
  const title = document.querySelector(".title");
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

function hookCanvasText() {
  window.__canvasDraws = [];
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (str, x, y, maxW) {
    const canvas = this.canvas;
    if (!canvas || canvas.id !== "scene") return orig.call(this, str, x, y, maxW);
    const rect = canvas.getBoundingClientRect();
    const transform = this.getTransform();
    const userW = canvas.width / (transform.a || 1);
    const cssPerUser = userW ? rect.width / userW : 1;
    const match = String(this.font).match(/(\d+(?:\.\d+)?)px/);
    const fontPx = match ? Number(match[1]) : 0;
    window.__canvasDraws.push({
      text: String(str),
      font: this.font,
      fontPx,
      cssPx: fontPx * cssPerUser,
    });
    return orig.call(this, str, x, y, maxW);
  };
}

test("Rocket mobile text stays at or above 14 px across every view", { timeout: 120000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ ...chrome, headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(base + "/study-rocket-mission.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    await assertFloor(page, "default");
    const title = await page.evaluate(() => document.querySelector(".title").textContent.replace(/\s+/g, " ").trim());
    assert.equal(title, "Rocket Science & Space Mission");
    for (const name of ["thrust", "equation", "staging", "launch", "orbits", "hohmann", "sandbox"]) {
      await page.click('.tool[data-show="' + name + '"]');
      await new Promise((r) => setTimeout(r, 200));
      await assertFloor(page, name);
    }
    await page.click("#themeBtn");
    await new Promise((r) => setTimeout(r, 200));
    await assertFloor(page, "theme");
    await page.goto(base + "/study-rocket-mission.html?mode=mars-lander", { waitUntil: "networkidle0", timeout: 30000 });
    await page.evaluate(() => document.fonts.ready);
    await assertFloor(page, "mars lander");
    await page.click('.ml-tabs [data-mode="sandbox"]');
    await new Promise((r) => setTimeout(r, 200));
    await assertFloor(page, "lander sandbox");
    const about = await page.$("#mlHelp");
    if (about) {
      await about.click();
      await new Promise((r) => setTimeout(r, 200));
      await assertFloor(page, "lander about flyout");
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("Rocket canvas labels stay at or above 14 CSS px at 390x844", { timeout: 60000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ ...chrome, headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(hookCanvasText);
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(base + "/study-rocket-mission.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.click('.tool[data-show="thrust"]');
    await new Promise((r) => setTimeout(r, 400));
    const report = await page.evaluate(() => {
      const draws = window.__canvasDraws || [];
      const wanted = draws.filter((d) => /^thrust /.test(d.text) || /^weight /.test(d.text) || /exhaust/.test(d.text));
      const under = draws.filter((d) => !(d.cssPx >= 14));
      return { wanted, under, count: draws.length };
    });
    assert.ok(report.wanted.length >= 3, "missing thrust, weight, or exhaust labels: " + JSON.stringify(report.wanted));
    for (const draw of report.wanted) {
      assert.ok(draw.cssPx >= 14, draw.text + " css px " + draw.cssPx);
    }
    assert.equal(report.under.length, 0, "canvas text under 14 CSS px: " + JSON.stringify(report.under.slice(0, 12)));
  } finally {
    await browser.close();
    server.close();
  }
});

test("Rocket mobile Staging legend boxes stay clear of the axis labels", { timeout: 60000 }, async () => {
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ ...chrome, headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__sceneDraws = [];
      const orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (str, x, y, maxW) {
        const canvas = this.canvas;
        if (canvas && canvas.id === "scene") {
          const match = String(this.font).match(/(\d+(?:\.\d+)?)px/);
          const fontPx = match ? Number(match[1]) : 0;
          const width = this.measureText(String(str)).width;
          let left = x;
          if (this.textAlign === "center") left = x - width / 2;
          if (this.textAlign === "right") left = x - width;
          const top = this.textBaseline === "middle" ? y - fontPx / 2 : y - fontPx;
          const bottom = this.textBaseline === "middle" ? y + fontPx / 2 : y;
          window.__sceneDraws.push({ text: String(str), left, right: left + width, top, bottom });
        }
        return orig.call(this, str, x, y, maxW);
      };
    });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.goto(base + "/study-rocket-mission.html", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.click('.tool[data-show="staging"]');
    await new Promise((r) => setTimeout(r, 400));
    const overlap = await page.evaluate(() => {
      const draws = window.__sceneDraws || [];
      const legend = draws.filter((d) => d.text === "payload" || d.text === "structure" || d.text === "fuel");
      const axis = draws.filter((d) => d.text === "1 stage" || d.text === "2 stages" || d.text === "orbit" || d.text === "Δv (km/s)" || /^[0-9]+$/.test(d.text));
      const hits = [];
      const intersects = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
      for (const a of legend) for (const b of axis) if (intersects(a, b)) hits.push({ legend: a, axis: b });
      return { legend: legend.length, axis: axis.length, hits };
    });
    assert.ok(overlap.legend >= 3, "missing staging legend " + JSON.stringify(overlap));
    assert.ok(overlap.axis >= 3, "missing staging axis labels " + JSON.stringify(overlap));
    assert.equal(overlap.hits.length, 0, "staging legend overlaps axis labels: " + JSON.stringify(overlap.hits));
  } finally {
    await browser.close();
    server.close();
  }
});
