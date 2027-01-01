import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, statSync, readFileSync } from "node:fs";
import { extname, join, normalize, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findChrome, CHROME_ARGS } from "./hrdiagram-vr-launch.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

async function withPage(urlPath, viewport, fn) {
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = normalize(join(root, "public", url === "/" ? "study-hrdiagram.html" : url));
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
    await page.setViewport(viewport);
    await page.goto("http://127.0.0.1:" + port + urlPath, { waitUntil: "domcontentloaded", timeout: 45000 });
    await fn(page);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

test("Enter VR without WebXR opens the preview, and re-entry renders again", async () => {
  await withPage("/study-hrdiagram.html", { width: 1280, height: 800 }, async (page) => {
    await page.click("#vrEnterBtn");
    await page.waitForFunction(() => window.__hrVR && window.__hrVR.drawCalls > 0, { timeout: 15000 });
    const first = await page.evaluate(() => window.__hrVR.drawCalls);
    assert.ok(first > 0);
    await page.click("#hrVrExitBtn");
    await page.waitForFunction(() => window.__hrVR.exited(), { timeout: 5000 });
    await page.click("#vrEnterBtn");
    await new Promise((r) => setTimeout(r, 800));
    const second = await page.evaluate(() => ({
      calls: window.__hrVR.drawCalls,
      overlay: document.getElementById("hrVrOverlay").style.display,
    }));
    assert.equal(second.overlay, "flex");
    assert.ok(second.calls > 0, "re-entry rendered nothing");
  });
});

test("phone preview, viewpoints, hidden panels, and angular size stay readable", async () => {
  await withPage("/study-hrdiagram.html?xrsim=1", { width: 390, height: 844, isMobile: true, hasTouch: true }, async (page) => {
    await page.waitForFunction(() => window.__hrVR && window.__hrVR.drawCalls > 0, { timeout: 15000 });
    await new Promise((r) => setTimeout(r, 600));
    const phone = await page.evaluate(() => window.__hrVR.framing());
    assert.equal(phone.allInFrame, true, JSON.stringify(phone.panels));
  });
  await withPage("/study-hrdiagram.html?xrsim=1", { width: 1280, height: 800 }, async (page) => {
    await page.waitForFunction(() => window.__hrVR && window.__hrVR.drawCalls > 0, { timeout: 15000 });
    for (let i = 0; i < 3; i++) {
      const report = await page.evaluate(async () => {
        window.__hrVR.selectControl("cycle-view");
        await new Promise((r) => setTimeout(r, 400));
        return {
          framing: window.__hrVR.framing(),
          clear: window.__hrVR.panelClear(),
          strip: window.__hrVR.stripClearance(),
          rows: window.__hrVR.legibility(),
        };
      });
      assert.equal(report.clear, true, "panel occluded after viewpoint");
      assert.equal(report.strip.allClear, true, JSON.stringify(report.strip.chips));
      assert.ok(report.rows.length > 0);
      for (const row of report.rows) {
        assert.ok(row.deg >= 1.35, row.name + " " + row.text + " angular " + row.deg);
        if (row.kind === "sprite") assert.ok(row.effective >= 56, row.name + " effective " + row.effective);
      }
    }
    const hidden = await page.evaluate(async () => {
      window.__hrVR.setHudVisible(false);
      await new Promise((r) => setTimeout(r, 300));
      const before = window.__hrVR.state.branchFilter;
      window.__hrVR.aimKit(0, "filter-main");
      window.__vrKitTarget0.dispatchEvent({ type: "selectstart" });
      return { before, after: window.__hrVR.state.branchFilter };
    });
    assert.equal(hidden.after, hidden.before);
    const turned = await page.evaluate(async () => {
      const before = window.__hrVR.panelPose();
      window.__hrVR.rotateHead(30);
      await new Promise((r) => setTimeout(r, 400));
      return { before, after: window.__hrVR.panelPose() };
    });
    const same = (a, b) => a.every((v, i) => Math.abs(v - b[i]) < 1e-6);
    assert.equal(same(turned.before.console, turned.after.console), true, "console moved after a head turn");
    assert.equal(same(turned.before.board, turned.after.board), true, "board moved after a head turn");
    turned.before.chips.forEach((chip, i) => {
      assert.equal(same(chip, turned.after.chips[i]), true, "chip moved after a head turn");
    });
  });
});
