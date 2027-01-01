import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, statSync, readFileSync } from "node:fs";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, CHROME_ARGS } from "./luminosity-vr-launch.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("luminosity walk keeps every mode, view, preset, and star inside the canvas", async () => {
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = normalize(join(root, "public", url === "/" ? "study-luminosity.html" : url));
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
      window.__draws = [];
      const orig = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function(text, x, y, maxWidth) {
        if (this.canvas && this.canvas.width >= 900 && String(this.font).includes("72px")) {
          const metrics = this.measureText(String(text));
          const width = metrics.width;
          const ascent = metrics.actualBoundingBoxAscent || 56;
          const descent = metrics.actualBoundingBoxDescent || 16;
          let left = x;
          if (this.textAlign === "center") left = x - width / 2;
          if (this.textAlign === "right" || this.textAlign === "end") left = x - width;
          const top = y - ascent;
          if (!this.canvas.__drawId) this.canvas.__drawId = String(this.canvas.width) + "x" + String(Math.random());
          window.__draws.push({
            id: this.canvas.__drawId,
            w: this.canvas.width,
            h: this.canvas.height,
            text: String(text),
            left, right: left + width, top, bottom: top + ascent + descent,
          });
        }
        if (maxWidth == null) return orig.call(this, text, x, y);
        return orig.call(this, text, x, y, maxWidth);
      };
    });
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://127.0.0.1:" + port + "/study-luminosity.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2200));
    const steps = [
      "page-main", "eq-toggle", "page-stars", "preset-proxima", "preset-betelgeuse", "preset-deneb",
      "page-adjust", "page-distance", "page-main", "mode-compare", "caption-toggle", "caption-toggle",
      "view-1", "view-2", "view-3",
    ];
    for (const id of steps) {
      const report = await page.evaluate(async (step) => {
        const diag = window.__POPBOARD_XRSIM__;
        diag.selectControl(step);
        await new Promise((r) => setTimeout(r, 250));
        const draws = window.__draws.splice(0);
        const latest = new Map();
        for (const d of draws) {
          if (!latest.has(d.id)) latest.set(d.id, []);
          latest.get(d.id).push(d);
        }
        const boxes = [...latest.values()].flatMap((group) => {
          const first = group[0] && group[0].text;
          let start = 0;
          for (let i = 1; i < group.length; i++) if (group[i].text === first) start = i;
          return group.slice(start);
        });
        const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        const problems = [];
        for (const box of boxes) {
          if (box.left < 28 || box.top < 28 || box.right > box.w - 28 || box.bottom > box.h - 28) {
            problems.push(step + " margin " + box.text + " " + JSON.stringify(box));
          }
        }
        for (let i = 0; i < boxes.length; i++) {
          for (let j = i + 1; j < boxes.length; j++) {
            if (boxes[i].id !== boxes[j].id) continue;
            if (hits(boxes[i], boxes[j])) problems.push(step + " overlap " + boxes[i].text + " / " + boxes[j].text);
          }
        }
        if (step.startsWith("view-") && !diag.panelClear()) problems.push(step + " panel occluded");
        return problems;
      }, id);
      assert.deepEqual(report, [], report.join(" | "));
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
