import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, statSync, readFileSync } from "node:fs";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, CHROME_ARGS } from "./hrdiagram-vr-launch.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function withPage(pagePath, viewport, fn) {
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".webp": "image/webp" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = normalize(join(root, "public", url === "/" ? pagePath : url));
    if (!file.startsWith(join(root, "public")) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteerMod = await import("puppeteer-core").catch(() => import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js"));
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({ executablePath: findChrome(), headless: "new", args: CHROME_ARGS });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(() => {
      window.__chartDraws = [];
      const orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y, maxWidth) {
        const canvas = this.canvas;
        if (canvas && canvas.id && canvas.id !== "") {
          const metrics = this.measureText(String(text));
          const width = metrics.width;
          const ascent = metrics.actualBoundingBoxAscent || 11;
          const descent = metrics.actualBoundingBoxDescent || 3;
          const m = this.getTransform();
          let left0 = x;
          if (this.textAlign === "center") left0 = x - width / 2;
          if (this.textAlign === "right" || this.textAlign === "end") left0 = x - width;
          const corners = [[left0, y - ascent], [left0 + width, y - ascent], [left0, y + descent], [left0 + width, y + descent]].map(([px, py]) => ({
            x: m.a * px + m.c * py + m.e,
            y: m.b * px + m.d * py + m.f,
          }));
          const dpr = canvas.width / Math.max(1, canvas.clientWidth);
          const xs = corners.map((p) => p.x / dpr);
          const ys = corners.map((p) => p.y / dpr);
          if (!canvas.__frame) canvas.__frame = 0;
          window.__chartDraws.push({
            id: canvas.id,
            frame: canvas.__frame,
            text: String(text),
            left: Math.min(...xs),
            right: Math.max(...xs),
            top: Math.min(...ys),
            bottom: Math.max(...ys),
            w: canvas.clientWidth,
            h: canvas.clientHeight,
            fontPx: (String(this.font).match(/([0-9.]+)px/) || [0, 0])[1] * 1,
          });
        }
        if (maxWidth == null) return orig.call(this, text, x, y);
        return orig.call(this, text, x, y, maxWidth);
      };
      const fill = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function(x, y, w, h) {
        if (this.canvas && this.canvas.id && x <= 0 && y <= 0 && w >= this.canvas.clientWidth - 1 && h >= this.canvas.clientHeight - 1) {
          this.canvas.__frame = (this.canvas.__frame || 0) + 1;
        }
        return fill.call(this, x, y, w, h);
      };
      const clear = CanvasRenderingContext2D.prototype.clearRect;
      CanvasRenderingContext2D.prototype.clearRect = function(x, y, w, h) {
        if (this.canvas && this.canvas.id && x <= 0 && y <= 0 && w >= this.canvas.clientWidth - 1 && h >= this.canvas.clientHeight - 1) {
          this.canvas.__frame = (this.canvas.__frame || 0) + 1;
        }
        return clear.call(this, x, y, w, h);
      };
    });
    await page.setViewport({ ...viewport, isMobile: viewport.width < 500, hasTouch: viewport.width < 500 });
    await page.goto("http://127.0.0.1:" + port + "/" + pagePath, { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 1200));
    await fn(page);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

function assertCharts(draws, minFont) {
  const latest = new Map();
  for (const d of draws) {
    const prev = latest.get(d.id);
    if (!prev || d.frame >= prev.frame) latest.set(d.id, { frame: d.frame, boxes: [] });
    if (d.frame === latest.get(d.id).frame) latest.get(d.id).boxes.push(d);
  }
  const hits = (a, b) => a.left < b.right - 0.5 && a.right > b.left + 0.5 && a.top < b.bottom - 0.5 && a.bottom > b.top + 0.5;
  for (const [id, group] of latest) {
    for (const box of group.boxes) {
      if (minFont) assert.ok(box.fontPx + 0.1 >= minFont, id + " " + box.text + " font " + box.fontPx);
      assert.ok(box.left >= -0.5 && box.top >= -0.5 && box.right <= box.w + 0.5 && box.bottom <= box.h + 0.5, id + " clipped " + box.text + " " + JSON.stringify(box));
    }
    for (let i = 0; i < group.boxes.length; i++) {
      for (let j = i + 1; j < group.boxes.length; j++) {
        assert.equal(hits(group.boxes[i], group.boxes[j]), false, id + " overlap " + group.boxes[i].text + " / " + group.boxes[j].text);
      }
    }
  }
}

for (const viewport of [{ width: 1280, height: 800 }, { width: 390, height: 844 }]) {
  test("H-R chart labels stay inside and apart at " + viewport.width, async () => {
    await withPage("study-hrdiagram.html", viewport, async (page) => {
      await new Promise((r) => setTimeout(r, 400));
      const draws = await page.evaluate(() => window.__chartDraws.splice(0));
      assertCharts(draws.filter((d) => d.id === "stage"), 14);
      const bars = await page.evaluate(() => {
        const top = document.querySelector(".bar-top").getBoundingClientRect();
        const bot = document.querySelector(".bar-bottom").getBoundingClientRect();
        const banner = document.getElementById("statusBanner").getBoundingClientRect();
        const time = document.getElementById("timeControl").getBoundingClientRect();
        const stage = document.getElementById("stage").getBoundingClientRect();
        return { top: top.bottom, bot: bot.top, bannerTop: banner.top, timeBottom: time.bottom, stageTop: stage.top };
      });
      assert.ok(bars.bannerTop >= bars.top + 7, "status banner overlaps the top bar");
      assert.ok(bars.timeBottom <= bars.bot - 7, "time control overlaps the bottom bar");
      const stageDraws = draws.filter((d) => d.id === "stage");
      const lastFrame = Math.max(...stageDraws.map((d) => d.frame));
      const letters = stageDraws.filter((d) => d.frame === lastFrame && /^[OBAFGKM]$/.test(d.text));
      assert.ok(letters.length >= 7, "spectral letters missing");
      for (const letter of letters) {
        assert.ok(letter.top + bars.stageTop >= bars.top - 0.5, letter.text + " hidden by the top bar");
      }
    });
  });
}
