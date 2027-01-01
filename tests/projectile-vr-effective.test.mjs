import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";

async function loadPuppeteer() {
  try {
    return (await import("puppeteer-core")).default;
  } catch {
    try {
      return (await import("/tmp/vr-audit/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default;
    } catch {
      return null;
    }
  }
}

test("projectile VR audit: xrsim fillText effective px is at least 56 per panel", async (t) => {
  const puppeteer = await loadPuppeteer();
  if (!puppeteer || !existsSync(CHROME)) {
    t.skip("needs puppeteer-core and Chrome");
    return;
  }
  const port = 8791;
  const server = spawn("python3", ["-m", "http.server", String(port), "--bind", "127.0.0.1"], {
    cwd: join(ROOT, "public"),
    stdio: "ignore",
  });
  t.after(() => server.kill());
  await new Promise((resolve) => setTimeout(resolve, 400));
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: "new",
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--no-sandbox"],
  });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.goto("http://127.0.0.1:" + port + "/study-projectile.html?xrsim=1", { waitUntil: "networkidle0", timeout: 60000 });
  await new Promise((resolve) => setTimeout(resolve, 2800));
  const report = await page.evaluate(() => window.__vrEffectiveText || null);
  assert.ok(report && Array.isArray(report.panels) && report.panels.length >= 2, "runtime fillText report");
  for (const panel of report.panels) {
    assert.ok(panel.labels.length > 0, panel.id + " drew labels");
    assert.ok(panel.minEffective >= 56, panel.id + " min effective " + panel.minEffective);
  }
  const exitPx = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((el) => /Exit VR Preview/.test(el.textContent || ""));
    return btn ? parseFloat(getComputedStyle(btn).fontSize) : 0;
  });
  assert.ok(exitPx >= 14, "Exit VR Preview font " + exitPx);
});
