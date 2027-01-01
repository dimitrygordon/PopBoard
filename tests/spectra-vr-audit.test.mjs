import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as L from "../public/spectra/vr/sp-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const DASH = new RegExp("[\\u2014\\u2013]|&m" + "dash;|&n" + "dash;|&" + "#8212;|&" + "#8211;|&" + "#x2014;|&" + "#x2013;", "i");

test("CC-2 call site stays unchanged; kit PR owns rig attach", () => {
  const vr = pub("spectra/vr/sp-vr.js");
  assert.match(vr, /const rig = new THREE\.Group\(\)/);
  assert.match(vr, /new VRInput\(THREE, renderer, scene,/);
});

test("CC-3: Spectra VR canvas text stays at least 56 px", () => {
  const panels = pub("spectra/vr/sp-vr-panels.js");
  assert.doesNotMatch(panels, /(?:^|[^\d])(22|28|44)px/);
  assert.match(panels, /PANEL_FONT/);
  assert.ok(L.layoutConsole().captionPx >= 56);
  assert.ok(L.layoutMeetsFloors(L.layoutConsole({ consolePage: "main" })));
  assert.ok(L.layoutMeetsFloors(L.layoutConsole({ consolePage: "elem" })));
});

test("owned spectra files have zero dash characters and entities", () => {
  const files = [
    "study-spectra.html",
    ...readdirSync(join(root, "public", "spectra", "vr")).map((n) => "spectra/vr/" + n),
  ];
  for (const f of files) assert.doesNotMatch(pub(f), DASH, f);
});

test("2LEO grid, telemetry rows, reset outline, and arc placement", () => {
  const main = L.layoutConsole({ consolePage: "main" });
  const grid = main.buttons.filter((b) => b.id !== L.EXIT_VR_ID);
  const widths = new Set(grid.map((b) => b.w));
  const heights = new Set(grid.map((b) => b.h));
  assert.equal(widths.size, 1);
  assert.equal(heights.size, 1);
  assert.ok([...heights][0] >= 112);
  assert.ok(main.buttons.some((b) => b.id === "reset"));
  assert.ok(main.buttons.some((b) => b.id === L.EXIT_VR_ID));
  const board = L.layoutBoard();
  assert.ok(board.valueMaxFrac <= 0.48);
  assert.ok(board.labelValueGap >= 24);
  const panels = pub("spectra/vr/sp-vr-panels.js");
  assert.match(panels, /#D55E00/);
  assert.match(panels, /valueMaxFrac/);
  assert.doesNotMatch(panels, /\[<>\]|\[!\]/);
  const vr = pub("spectra/vr/sp-vr.js");
  assert.match(vr, /ARC_R = 1\.20/);
  assert.match(vr, /30 \* Math\.PI \/ 180/);
  assert.match(vr, /y - 0\.15/);
  const html = pub("study-spectra.html");
  assert.match(html, /rgba\(19,27,38,\.94\)/);
  assert.match(html, /#D55E00/);
  assert.match(html, /border-radius:999px/);
});

async function fitLabelsInChrome(buttons, pad) {
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const chrome = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => {
    try { readFileSync(p); return true; } catch { return false; }
  });
  assert.ok(chrome, "Chrome is required to measure VR button labels");
  const browser = await puppeteer.launch({
    executablePath: chrome,
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    const page = await browser.newPage();
    await page.setContent("<canvas id='c' width='8' height='8'></canvas>");
    return await page.evaluate((buttons, pad, fontPx) => {
      const ctx = document.getElementById("c").getContext("2d");
      const fonts = ["700 " + fontPx + "px Inter, system-ui, sans-serif", "700 " + fontPx + "px system-ui, sans-serif"];
      const results = [];
      for (const font of fonts) {
        ctx.font = font;
        for (const b of buttons) {
          const maxW = b.w - pad * 2;
          const words = b.label.split(/\s+/);
          const lines = [];
          let line = "";
          for (const word of words) {
            const next = line ? line + " " + word : word;
            if (line && ctx.measureText(next).width > maxW) {
              lines.push(line);
              line = word;
            } else line = next;
          }
          if (line) lines.push(line);
          results.push({
            font,
            id: b.id,
            label: b.label,
            lines,
            wordWidths: words.map((word) => ({ word, width: ctx.measureText(word).width, maxW })),
            lineWidths: lines.map((text) => ({ text, width: ctx.measureText(text).width, maxW })),
          });
        }
      }
      return results;
    }, buttons, pad, L.PANEL_FONT);
  } finally {
    await browser.close();
  }
}

test("every Spectra VR button label fits its button with padding", async () => {
  const layouts = [
    L.layoutConsole({ consolePage: "main", equationsOpen: false, chamberIn: false }),
    L.layoutConsole({ consolePage: "main", equationsOpen: true, chamberIn: true }),
    L.layoutConsole({ consolePage: "elem", equationsOpen: false }),
    L.layoutConsole({ consolePage: "elem", equationsOpen: true }),
    L.layoutConsole({ consolePage: "tune", equationsOpen: false }),
    L.layoutConsole({ consolePage: "tune", equationsOpen: true, chamberIn: true }),
  ];
  for (const layout of layouts) {
    assert.equal(new Set(layout.buttons.filter((b) => b.id !== L.EXIT_VR_ID).map((b) => b.w)).size, 1);
    assert.ok(layout.fontPx >= 56);
    const fitted = await fitLabelsInChrome(layout.buttons, L.BTN_PAD);
    for (const row of fitted) {
      assert.equal(row.lines.join(" "), row.label, row.id + " keeps every word");
      for (const word of row.wordWidths) {
        assert.ok(word.width <= word.maxW, row.font + " word cut off: " + word.word);
      }
      for (const line of row.lineWidths) {
        assert.ok(line.width <= line.maxW, row.font + " " + row.id + " " + line.text);
      }
    }
  }
  const panels = pub("spectra/vr/sp-vr-panels.js");
  assert.match(panels, /wrapLabelLines/);
  assert.doesNotMatch(panels, /slice\(0, -1\)/);
  assert.doesNotMatch(pub("spectra/vr/sp-vr.js"), /createVRPanel/);
});

test("Spectra VR buttons keep a 16 px gap and never overlap", () => {
  for (const state of [
    { consolePage: "main", equationsOpen: false },
    { consolePage: "main", equationsOpen: true },
    { consolePage: "elem", equationsOpen: false },
    { consolePage: "elem", equationsOpen: true },
    { consolePage: "tune", equationsOpen: false },
    { consolePage: "tune", equationsOpen: true },
  ]) {
    const layout = L.layoutConsole(state);
    assert.equal(L.layoutHasOverlap(layout.buttons), false);
    assert.ok(L.minButtonGap(layout.buttons) >= 16);
    assert.ok(L.layoutMeetsFloors(layout));
  }
  const vr = pub("spectra/vr/sp-vr.js");
  assert.match(vr, /ARC_R = 1\.20/);
  assert.match(vr, /con\.mesh\.lookAt\(eye\.x, panelY, eye\.z\)/);
  assert.match(vr, /board\.mesh\.lookAt\(eye\.x, panelY, eye\.z\)/);
  assert.match(vr, /TARGET_EFFECTIVE = 56\.5/);
  assert.match(vr, /worldHeightForCanvas/);
});

test("spectra mobile CSS and canvas text stay at least 14 px", () => {
  const html = pub("study-spectra.html");
  const sizes = [...html.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...sizes) >= 14, "min css " + Math.min(...sizes));
  const canvas = [...html.matchAll(/ctx\.font="(?:600 )?([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...canvas) >= 14, "min canvas " + Math.min(...canvas));
  assert.match(html, /min-height:44px/);
  assert.doesNotMatch(html, /font-size:13px/);
});

test("Exit VR uses Vermillion paint, shared exitVR, and 112 px standard hits", () => {
  const layout = pub("spectra/vr/sp-vr-panel-layout.js");
  const panels = pub("spectra/vr/sp-vr-panels.js");
  assert.match(layout, /#2A1B18/);
  assert.match(layout, /#D55E00/);
  assert.match(layout, /#F4EFE6/);
  assert.match(panels, /EXIT_VR_FILL/);
  assert.match(panels, /lineWidth = exit \? 3/);
  const vr = pub("spectra/vr/sp-vr.js");
  assert.match(vr, /session\.exitVR\(\)/);
  assert.match(vr, /EXIT_VR_ID/);
  const main = L.layoutConsole({ consolePage: "main" });
  const board = L.layoutBoard();
  assert.ok(board.buttons.some((b) => b.id === L.EXIT_VR_ID));
  const worldW = (56.5 * L.CONSOLE_W) / (L.PANEL_FONT * 1204.7);
  for (const b of main.buttons.concat(board.buttons)) {
    assert.ok(b.h >= 112, b.id);
    const px = L.hitPxAtStandardScale(b.h, b.id === L.EXIT_VR_ID && board.buttons.includes(b) ? L.BOARD_W : L.CONSOLE_W, b.id === L.EXIT_VR_ID && board.buttons.includes(b) ? (56.5 * L.BOARD_W) / (L.PANEL_FONT * 1204.7) : worldW);
    assert.ok(px >= 112, b.id + " " + px);
  }
});

test("portrait xrsim keeps every panel in frame at 1832x1920", async () => {
  const { createServer } = await import("node:http");
  const { existsSync, statSync } = await import("node:fs");
  const { extname, join, normalize } = await import("node:path");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = normalize(join(root, "public", url === "/" ? "study-spectra.html" : url));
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
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1832, height: 1920 });
    await page.goto("http://127.0.0.1:" + port + "/study-spectra.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2500));
    const framing = await page.evaluate(() => window.__POPBOARD_XRSIM__.framing());
    assert.equal(framing.allInFrame, true, JSON.stringify(framing));
    const buttons = await page.evaluate(() => window.__POPBOARD_XRSIM__.buttons());
    assert.ok(buttons.minStandardPx >= 112, "min button " + buttons.minStandardPx);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("mobile study page text stays at least 14 px", async () => {
  const { createServer } = await import("node:http");
  const { existsSync, statSync } = await import("node:fs");
  const { extname, join, normalize } = await import("node:path");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = normalize(join(root, "public", url === "/" ? "study-spectra.html" : url));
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
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
    await page.goto("http://127.0.0.1:" + port + "/study-spectra.html", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 1200));
    const minPx = await page.evaluate(() => {
      let min = Infinity;
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node = walk.nextNode();
      while (node) {
        const text = (node.textContent || "").trim();
        const el = node.parentElement;
        if (text && el) {
          const style = getComputedStyle(el);
          if (style.display !== "none" && style.visibility !== "hidden" && Number(style.opacity) !== 0) {
            const px = parseFloat(style.fontSize);
            if (px < min) min = px;
          }
        }
        node = walk.nextNode();
      }
      return min;
    });
    assert.ok(minPx >= 14, "min mobile text " + minPx);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
