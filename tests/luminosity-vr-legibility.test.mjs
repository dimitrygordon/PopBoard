import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, statSync, readFileSync } from "node:fs";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, CHROME_ARGS } from "./luminosity-vr-launch.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("luminosity panel text stays at least 1.35 degrees at the real camera distance", async () => {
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
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://127.0.0.1:" + port + "/study-luminosity.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await page.waitForFunction(() => window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.drawCalls > 0, { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 500));
    const rows = await page.evaluate(() => window.__POPBOARD_XRSIM__.legibility());
    assert.ok(rows.length > 0);
    for (const row of rows) assert.ok(row.deg >= 1.35, row.text + " angular " + row.deg + " at " + row.dist);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
