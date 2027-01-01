import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, statSync, readFileSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { findChrome, CHROME_ARGS } from "./stars-vr-launch.mjs";

test("stars walk keeps every mass, view, and hidden console readable", async () => {
  const pubRoot = join(process.cwd(), "public");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = normalize(join(pubRoot, url === "/" ? "study-stars.html" : url));
    if (!file.startsWith(pubRoot) || !existsSync(file) || !statSync(file).isFile()) {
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
      window.__draws = [];
      const orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y, maxWidth) {
        if (this.canvas && this.canvas.width === 1024 && String(this.font).includes("64px")) {
          const metrics = this.measureText(String(text));
          const width = metrics.width;
          const ascent = metrics.actualBoundingBoxAscent || 50;
          const descent = metrics.actualBoundingBoxDescent || 14;
          let left = x;
          if (this.textAlign === "center") left = x - width / 2;
          if (this.textAlign === "right" || this.textAlign === "end") left = x - width;
          if (!this.canvas.__drawId) this.canvas.__drawId = String(Math.random());
          window.__draws.push({ id: this.canvas.__drawId, frame: this.canvas.__frame || 0, w: this.canvas.width, h: this.canvas.height, text: String(text), left, right: left + width, top: y - ascent, bottom: y + descent });
        }
        if (maxWidth == null) return orig.call(this, text, x, y);
        return orig.call(this, text, x, y, maxWidth);
      };
      const fill = CanvasRenderingContext2D.prototype.fillRect;
      CanvasRenderingContext2D.prototype.fillRect = function(x, y, w, h) {
        if (this.canvas && this.canvas.width === 1024 && x <= 0 && y <= 0) this.canvas.__frame = (this.canvas.__frame || 0) + 1;
        return fill.call(this, x, y, w, h);
      };
    });
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://127.0.0.1:" + port + "/study-stars.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2400));
    const steps = ["m_red", "m_sun", "m_mass", "view", "view", "view", "hide"];
    for (const id of steps) {
      const report = await page.evaluate(async (step) => {
        const diag = window.__starsVR;
        if (step === "hide") diag.hideConsole();
        else diag.pressButton(step);
        await new Promise((r) => setTimeout(r, 300));
        const draws = window.__draws.splice(0);
        const latest = new Map();
        for (const d of draws) {
          if (!latest.has(d.id)) latest.set(d.id, []);
          latest.get(d.id).push(d);
        }
        const boxes = [...latest.values()].flatMap((group) => {
          const last = Math.max(...group.map((d) => d.frame || 0));
          return group.filter((d) => (d.frame || 0) === last);
        });
        const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const problems = [];
        for (const box of boxes) {
          if (box.left < 28 || box.top < 28 || box.right > box.w - 28 || box.bottom > box.h - 28) problems.push(step + " margin " + box.text);
        }
        for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
          if (boxes[i].id === boxes[j].id && hits(boxes[i], boxes[j])) problems.push(step + " overlap " + boxes[i].text + " / " + boxes[j].text);
        }
        if (step === "hide" && !boxes.some((box) => box.text === "Exit VR")) problems.push("Exit VR hidden with console");
        if (!diag.panelClear()) problems.push(step + " panel occluded");
        return problems;
      }, id);
      assert.deepEqual(report, [], report.join(" | "));
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
