import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const read = (rel) => fs.readFileSync(path.join(root, "..", rel), "utf8");
const DASH = new RegExp("[\\u2014\\u2013]|&m" + "dash;|&n" + "dash;|&" + "#8212;|&" + "#8211;", "i");

test("H-R VR canvas text stays at least 56 px", () => {
  const vr = read("public/hrdiagram/vr/hr-vr.js");
  assert.doesNotMatch(vr, /(?:^|[^\d])(22|24)px system-ui/);
  assert.match(vr, /700 56px Inter/);
  assert.match(vr, /600 56px Inter/);
  assert.match(vr, /sprite\.scale\.set\(0\.11, 0\.11, 1\)/);
});

test("H-R preview hides the desktop Enter VR button", () => {
  const vr = read("public/hrdiagram/vr/hr-vr.js");
  assert.match(vr, /enterBtn\.hidden = true/);
  assert.match(vr, /enterBtn\.hidden = false/);
});

test("owned H-R files have zero dash characters and entities", () => {
  for (const f of ["public/study-hrdiagram.html", "public/hrdiagram/vr/hr-vr.js", "public/hrdiagram/vr/hr-vr-model.js"]) {
    assert.doesNotMatch(read(f), DASH, f);
  }
});

test("H-R mobile header keeps Enter VR and Pause apart", () => {
  const html = read("public/study-hrdiagram.html");
  assert.match(html, /@media \(max-width:520px\)\{[\s\S]*#pauseBtn\{margin-left:auto;\}/);
  assert.match(html, /\.bar button#clearBtn\{border-color:#D55E00;\}/);
  const vr = read("public/hrdiagram/vr/hr-vr.js");
  assert.match(vr, /arcR = 1\.20/);
  assert.match(vr, /34 \* Math\.PI \/ 180/);
  assert.match(vr, /#D55E00/);
  assert.match(vr, /valueMax/);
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
      const fonts = ["700 56px system-ui, sans-serif", "700 56px Inter, system-ui, sans-serif"];
      const results = [];
      for (const font of fonts) {
        ctx.font = font;
        for (const b of buttons) {
          const maxW = b.width - pad * 2;
          const words = b.label.split(/\s+/);
          results.push({
            font,
            id: b.id,
            label: b.label,
            width: b.width,
            wordWidths: words.map((word) => ({ word, width: ctx.measureText(word).width, maxW })),
            labelWidth: ctx.measureText(b.label).width,
            maxW,
          });
        }
      }
      return results;
    }, buttons, pad);
  } finally {
    await browser.close();
  }
}

test("every H-R VR button label fits its button with padding", async () => {
  const { createVRPanel } = await import("../public/shared/vr-kit/panel.js");
  const { getHRPanelButtons, createHRVRState } = await import("../public/hrdiagram/vr/hr-vr-model.js");
  const states = [
    createHRVRState(),
    { ...createHRVRState(), branchFilter: "supergiants", showIsoPlanes: true, showSBPlane: true, flatten2D: true, comparePair: "betelgeuse-siriusb", seated: true },
  ];
  for (const state of states) {
    const panel = createVRPanel({
      title: "3D H-R Controls",
      width: 1024,
      height: 1024,
      columns: 2,
      buttons: getHRPanelButtons(state),
    });
    const layout = panel.getLayout();
    assert.ok(layout.fontPx >= 56);
    assert.equal(new Set(layout.buttons.map((b) => b.width)).size, 1);
    assert.equal(new Set(layout.buttons.map((b) => b.height)).size, 1);
    const fitted = await fitLabelsInChrome(layout.buttons, 16);
    for (const row of fitted) {
      for (const word of row.wordWidths) {
        assert.ok(word.width <= word.maxW, row.font + " word cut off: " + word.word);
      }
      if (row.labelWidth > row.maxW) {
        assert.ok(row.label.includes(" "), row.id + " single word must fit");
      }
    }
  }
  const vr = read("public/hrdiagram/vr/hr-vr.js");
  assert.doesNotMatch(vr, /slice\(0, -1\)/);
  assert.match(vr, /600 56px Inter/);
});

test("H-R VR buttons keep a 16 px gap and never overlap", async () => {
  const { createVRPanel } = await import("../public/shared/vr-kit/panel.js");
  const { getHRPanelButtons, createHRVRState } = await import("../public/hrdiagram/vr/hr-vr-model.js");
  const panel = createVRPanel({
    title: "3D H-R Controls",
    width: 1024,
    height: 1024,
    columns: 2,
    buttons: getHRPanelButtons(createHRVRState()),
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
  const vr = read("public/hrdiagram/vr/hr-vr.js");
  assert.match(vr, /panel\.mesh\.lookAt\(camera\.position\.x, panelY, camera\.position\.z\)/);
  assert.match(vr, /telemetry\.mesh\.lookAt\(camera\.position\.x, panelY, camera\.position\.z\)/);
  assert.match(vr, /sprite\.scale\.set\(0\.11, 0\.11, 1\)/);
  assert.match(vr, /const x = -0\.42 \+ i \* 0\.14/);
});

test("H-R mobile CSS and canvas text stay at least 12 px", () => {
  const html = read("public/study-hrdiagram.html");
  const sizes = [...html.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(Math.min(...sizes) >= 12, "min css " + Math.min(...sizes));
  const canvas = [...html.matchAll(/ctx\.font = "(?:600 )?([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(canvas.length > 3);
  assert.ok(Math.min(...canvas) >= 12, "min canvas " + Math.min(...canvas));
});
