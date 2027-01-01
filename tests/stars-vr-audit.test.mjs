import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(root, "..", rel), "utf8");

test("Stars VR canvas text stays at least 56 px", () => {
  const vr = read("public/stars/vr/stars-vr.js");
  assert.doesNotMatch(vr, /(?:^|[^\d])(22|28)px system-ui/);
  assert.match(vr, /700 56px Inter/);
  assert.match(vr, /600 56px Inter/);
});

test("Stars page exposes a Reset control and wraps the mobile title", () => {
  const html = read("public/study-stars.html");
  const css = read("public/stars/stars-theme.css");
  const ui = read("public/stars/stars-ui.js");
  assert.match(html, /id="resetBtn"/);
  assert.match(ui, /resetBtn/);
  assert.match(css, /white-space:\s*normal/);
  assert.match(css, /\.caption \{[^}]*overflow-wrap:\s*anywhere/);
  assert.match(css, /\.bar h1 \.sub \{ display: inline; \}/);
  assert.match(css, /#resetBtn \{ border-color: #D55E00; \}/);
});

test("Stars VR side panels sit on the 1.20 m arc at plus and minus 34 deg", () => {
  const vr = read("public/stars/vr/stars-vr.js");
  assert.match(vr, /arcR = 1\.20/);
  assert.match(vr, /34 \* Math\.PI \/ 180/);
  assert.match(vr, /eye\.y - 0\.15/);
  assert.match(vr, /lookAt\(eye\.x, panelY, eye\.z\)/);
  assert.match(vr, /hrPlot\.mesh\.position\.set\(0\.62,/);
  assert.match(vr, /#D55E00/);
  assert.doesNotMatch(vr, /position\.set\(0\.88/);
  assert.doesNotMatch(vr, /position\.set\(-0\.88/);
});

async function fitLabelsInChrome(buttons, pad) {
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const chrome = ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find((p) => {
    try { fs.readFileSync(p); return true; } catch { return false; }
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
    return await page.evaluate((buttons, pad) => {
      const ctx = document.getElementById("c").getContext("2d");
      ctx.font = "700 56px system-ui, -apple-system, Segoe UI, Roboto, sans-serif";
      return buttons.map((b) => ({
        id: b.id,
        label: b.label,
        width: ctx.measureText(b.label).width,
        maxW: b.width - pad * 2,
        words: b.label.split(/\s+/).map((word) => ({ word, width: ctx.measureText(word).width })),
      }));
    }, buttons, pad);
  } finally {
    await browser.close();
  }
}

test("every Stars VR button label fits its button with padding", async () => {
  const { createVRPanel } = await import("../public/shared/vr-kit/panel.js");
  const panels = [
    createVRPanel({
      title: "Build a Star",
      width: 1280,
      height: 1240,
      buttons: [
        { id: "m_red", label: "0.2 Msun" },
        { id: "m_sun", label: "1.0 Msun" },
        { id: "m_mass", label: "10 Msun" },
        { id: "m_down", label: "Mass -" },
        { id: "m_up", label: "Mass +" },
        { id: "squeeze", label: "Squeeze" },
        { id: "cutaway", label: "Cutaway" },
        { id: "life", label: "Play Life" },
        { id: "view", label: "Viewpoint" },
        { id: "height", label: "Stand/Sit" },
      ],
    }),
    createVRPanel({
      title: "Interior and Fate",
      width: 1280,
      height: 980,
      buttons: [
        { id: "mode_next", label: "Next Mode" },
        { id: "explode", label: "Explode" },
        { id: "got_it", label: "Got It" },
        { id: "getting_there", label: "Getting There" },
      ],
    }),
  ];
  for (const panel of panels) {
    const layout = panel.getLayout();
    assert.ok(layout.fontPx >= 56);
    assert.equal(new Set(layout.buttons.map((b) => b.width)).size, 1);
    assert.equal(new Set(layout.buttons.map((b) => b.height)).size, 1);
    const fitted = await fitLabelsInChrome(layout.buttons, 16);
    for (const row of fitted) {
      assert.ok(row.width <= row.maxW, row.id + " " + row.label + " " + row.width.toFixed(1));
      for (const word of row.words) assert.ok(word.width <= row.maxW, "word cut off: " + word.word);
    }
  }
});

test("Stars VR buttons keep a 16 px gap and never overlap", async () => {
  const { createVRPanel } = await import("../public/shared/vr-kit/panel.js");
  const panel = createVRPanel({
    title: "Build a Star",
    width: 1280,
    height: 1240,
    buttons: [
      { id: "m_red", label: "0.2 Msun" },
      { id: "m_sun", label: "1.0 Msun" },
      { id: "m_mass", label: "10 Msun" },
      { id: "m_down", label: "Mass -" },
      { id: "m_up", label: "Mass +" },
      { id: "squeeze", label: "Squeeze" },
      { id: "cutaway", label: "Cutaway" },
      { id: "life", label: "Play Life" },
      { id: "view", label: "Viewpoint" },
      { id: "height", label: "Stand/Sit" },
    ],
  });
  const buttons = panel.getLayout().buttons;
  for (let i = 0; i < buttons.length; i++) {
    for (let j = i + 1; j < buttons.length; j++) {
      const a = buttons[i];
      const b = buttons[j];
      const overlap = a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
      assert.equal(overlap, false, a.id + " overlaps " + b.id);
      const gapX = Math.max(a.x, b.x) - Math.min(a.x + a.width, b.x + b.width);
      const gapY = Math.max(a.y, b.y) - Math.min(a.y + a.height, b.y + b.height);
      assert.ok(Math.max(gapX, gapY) >= 16, a.id + " gap " + b.id);
    }
  }
  const vr = read("public/stars/vr/stars-vr.js");
  assert.match(vr, /telemetryPanel\.mesh\.lookAt\(eye\.x, panelY, eye\.z\)/);
  assert.match(vr, /consolePanel\.mesh\.lookAt\(eye\.x, panelY, eye\.z\)/);
  assert.match(vr, /arcR = 1\.20/);
});

test("Stars owned files have zero em dashes", () => {
  for (const f of [
    "public/study-stars.html",
    "public/stars/stars-theme.css",
    "public/stars/stars-ui.js",
    "public/stars/stars-render.js",
    "public/stars/vr/stars-vr.js",
  ]) {
    assert.equal(read(f).includes("\u2014"), false, f);
    assert.equal(read(f).includes("\u2013"), false, f);
  }
});
