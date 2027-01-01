// Constellation labels on the harmonics sky must not intersect the header or subtitle.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import puppeteer from "puppeteer";

const ROOT = new URL("../public/", import.meta.url).pathname;
const PAGE = "study-harmonics.html";
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".webp": "image/webp"
};

function resolvePath(urlPath) {
  let p = decodeURIComponent(urlPath.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const direct = join(ROOT, p);
  if (existsSync(direct)) return direct;
  const html = join(ROOT, p + ".html");
  if (existsSync(html)) return html;
  return direct;
}

function startServer() {
  const server = http.createServer((req, res) => {
    const file = resolvePath(req.url || "/");
    if (!existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function launchBrowser() {
  const options = {
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
  };
  if (process.env.PUPPETEER_EXECUTABLE_PATH) options.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
  return puppeteer.launch(options);
}

const HOOK = `(() => {
  window.__skyLabels = [];
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
    if (this.canvas && this.canvas.id === "la-sky") {
      const metrics = this.measureText(String(text));
      let left = x;
      if (this.textAlign === "center") left = x - metrics.width / 2;
      else if (this.textAlign === "right" || this.textAlign === "end") left = x - metrics.width;
      const ascent = metrics.actualBoundingBoxAscent || 14;
      const descent = metrics.actualBoundingBoxDescent || 3;
      const sky = this.canvas.getBoundingClientRect();
      window.__skyLabels.push({
        text: String(text),
        left: sky.left + left,
        right: sky.left + left + metrics.width,
        top: sky.top + y - ascent,
        bottom: sky.top + y + descent
      });
    }
    return orig.call(this, text, x, y, maxWidth);
  };
})();`;

test("harmonics sky labels do not intersect the header or subtitle", async () => {
  const server = await startServer();
  const port = server.address().port;
  const browser = await launchBrowser();
  try {
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      const page = await browser.newPage();
      await page.setViewport({ width, height, deviceScaleFactor: 1 });
      await page.evaluateOnNewDocument(HOOK);
      await page.goto("http://127.0.0.1:" + port + "/" + PAGE, { waitUntil: "networkidle0", timeout: 30000 });
      await page.waitForFunction(() => window.__laSky && document.getElementById("la-sky"), { timeout: 15000 });
      await page.evaluate(() => {
        window.__skyLabels = [];
        window.__laSky.setMode("astro");
        window.__laSky.frame(performance.now(), 0);
      });
      await new Promise((resolve) => setTimeout(resolve, 400));
      const result = await page.evaluate(() => {
        const headers = [...document.querySelectorAll(".bar, .title, .title p")].map((el) => {
          const r = el.getBoundingClientRect();
          return { name: el.className || el.tagName, left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        }).filter((r) => r.right > r.left && r.bottom > r.top);
        const labels = window.__skyLabels || [];
        const hits = [];
        for (const lab of labels) {
          for (const header of headers) {
            if (lab.left < header.right && lab.right > header.left && lab.top < header.bottom && lab.bottom > header.top) {
              hits.push(lab.text + " intersects " + header.name);
            }
          }
        }
        return { labels: labels.length, hits };
      });
      assert.ok(result.labels > 0, width + "x" + height + " drew no sky labels");
      assert.deepEqual(result.hits, [], width + "x" + height + " " + JSON.stringify(result.hits));
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
});
