import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as M from "../public/luminosity/vr/lum-vr-model.js";
import * as L from "../public/luminosity/vr/lum-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const DASH = new RegExp("[\\u2014\\u2013]|&m" + "dash;|&n" + "dash;|&" + "#8212;|&" + "#8211;|&" + "#x2014;|&" + "#x2013;", "i");

test("CC-2 call site stays unchanged; kit PR owns rig attach", () => {
  const vr = pub("luminosity/vr/lum-vr.js");
  assert.match(vr, /const rig = new THREE\.Group\(\)/);
  assert.match(vr, /new VRInput\(THREE, renderer, scene,/);
});

test("desktop and VR keep classroom M_V = 4.83 and explain bolometric 4.74", () => {
  assert.equal(M.M_SUN, 4.83);
  assert.equal(M.M_BOL_SUN, 4.74);
  assert.match(M.BOLOMETRIC_CAPTION, /4\.83/);
  assert.match(M.BOLOMETRIC_CAPTION, /4\.74/);
  assert.match(M.BOLOMETRIC_CAPTION, /visible M_V is fainter/);
  const html = pub("study-luminosity.html");
  assert.match(html, /Sun's 4\.83/);
  assert.match(html, /M_bol,Sun = 4\.74/);
  assert.match(html, /catalog visible M_V/);
  assert.match(html, /This table shows each star's catalog visible M_V\. Proxima's visible M_V is 15\.60\. Its total luminosity is 0\.0017 times the Sun's, so a magnitude computed from total light is much brighter than 15\.60\./);
  assert.match(M.CATALOG_MV_CAPTION, /catalog visible M_V/);
  assert.match(M.CATALOG_MV_CAPTION, /mostly infrared/);
  assert.doesNotMatch(html, /differ slightly/);
  const panels = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(panels, /BOLOMETRIC_CAPTION/);
  assert.match(panels, /CATALOG_MV_CAPTION/);
  assert.match(panels, /A\.catalog \? CATALOG_MV_CAPTION : BOLOMETRIC_CAPTION/);
  assert.doesNotMatch(panels, /44px/);
});

test("VR captions and layout floors stay at 56 px with padded buttons", () => {
  const closed = L.layoutConsole({ equationsOpen: false, consolePage: "main" });
  const stars = L.layoutConsole({ equationsOpen: true, consolePage: "stars" });
  const mainEq = L.layoutConsole({ equationsOpen: true, consolePage: "main" });
  assert.ok(closed.captionPx >= 56);
  assert.ok(L.layoutBoard().captionPx >= 56);
  assert.ok(L.layoutMeetsFloors(closed));
  assert.ok(L.layoutMeetsFloors(stars));
  assert.ok(L.layoutMeetsFloors(mainEq));
  assert.ok(closed.buttons.some((b) => b.label === "Builder"));
  assert.ok(closed.buttons.some((b) => b.label === "Compare"));
  assert.ok(closed.buttons.some((b) => b.label === "View 2"));
  assert.ok(closed.buttons.some((b) => b.label === "Equations"));
  assert.ok(stars.buttons.some((b) => b.label === "Betelgeuse"));
  assert.ok(mainEq.buttons.some((b) => b.label === "Hide equations"));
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

test("every Luminosity VR button label fits its button with padding", async () => {
  const layouts = [
    L.layoutConsole({ consolePage: "main", equationsOpen: false }),
    L.layoutConsole({ consolePage: "main", equationsOpen: true, graphLog: true }),
    L.layoutConsole({ consolePage: "stars", equationsOpen: false }),
    L.layoutConsole({ consolePage: "stars", equationsOpen: true }),
    L.layoutConsole({ consolePage: "adjust", equationsOpen: false }),
    L.layoutConsole({ consolePage: "adjust", equationsOpen: true }),
    L.layoutConsole({ consolePage: "distance", equationsOpen: false }),
  ];
  for (const layout of layouts) {
    const widths = new Set(layout.buttons.map((b) => b.w));
    assert.equal(widths.size, 1, "equal column width");
    assert.ok(layout.fontPx >= 56);
    const fitted = await fitLabelsInChrome(layout.buttons, L.BTN_PAD);
    for (const row of fitted) {
      assert.equal(row.lines.join(" "), row.label, row.id + " keeps every word");
      for (const word of row.wordWidths) {
        assert.ok(word.width <= word.maxW, row.font + " word cut off: " + word.word + " " + word.width.toFixed(1));
      }
      for (const line of row.lineWidths) {
        assert.ok(line.width <= line.maxW, row.font + " " + row.id + " '" + line.text + "' " + line.width.toFixed(1) + " > " + line.maxW);
      }
    }
  }
  const panels = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(panels, /wrapLabelLines/);
  assert.doesNotMatch(panels, /slice\(0, -1\)/);
  assert.doesNotMatch(panels, /44px/);
  assert.doesNotMatch(pub("luminosity/vr/lum-vr.js"), /createVRPanel/);
});

test("Luminosity VR buttons keep a 16 px gap and never overlap", () => {
  for (const state of [
    { consolePage: "main", equationsOpen: false },
    { consolePage: "main", equationsOpen: true },
    { consolePage: "stars", equationsOpen: false },
    { consolePage: "stars", equationsOpen: true },
    { consolePage: "adjust", equationsOpen: false },
    { consolePage: "adjust", equationsOpen: true },
    { consolePage: "distance", equationsOpen: false },
  ]) {
    const layout = L.layoutConsole(state);
    assert.equal(L.layoutHasOverlap(layout.buttons), false);
    assert.ok(L.minButtonGap(layout.buttons) >= 16, "gap " + L.minButtonGap(layout.buttons));
    assert.ok(L.GRID_GAP >= 16);
    assert.ok(L.layoutMeetsFloors(layout));
  }
});

test("2LEO grid, telemetry rows, reset outline, and arc placement", () => {
  const closed = L.layoutConsole({ consolePage: "main" });
  const widths = new Set(closed.buttons.map((b) => b.w));
  const heights = new Set(closed.buttons.map((b) => b.h));
  assert.equal(widths.size, 1);
  assert.equal(heights.size, 1);
  assert.ok([...heights][0] >= 112);
  assert.ok(closed.buttons.some((b) => b.id === "reset"));
  const board = L.layoutBoard();
  assert.ok(board.valueMaxFrac <= 0.48);
  assert.ok(board.labelValueGap >= 24);
  const panels = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(panels, /#D55E00/);
  assert.match(panels, /valueMaxFrac/);
  assert.doesNotMatch(panels, /\[<>\]/);
  const vr = pub("luminosity/vr/lum-vr.js");
  assert.match(vr, /ARC_R = 1\.20/);
  assert.match(vr, /30 \* Math\.PI \/ 180/);
  assert.match(vr, /PANEL_Y_OFF = -0\.15/);
  assert.match(vr, /ARC_R = 1\.20/);
  assert.match(vr, /con\.mesh\.lookAt\(eye\.x, panelY, eye\.z\)/);
  assert.match(vr, /board\.mesh\.lookAt\(eye\.x, panelY, eye\.z\)/);
  assert.match(vr, /TARGET_EFFECTIVE = 56\.5/);
  assert.match(vr, /worldHeightForCanvas/);
  assert.match(vr, /con\.mesh\.lookAt\(eye\.x, panelY, eye\.z\)/);
  assert.match(vr, /board\.mesh\.lookAt\(eye\.x, panelY, eye\.z\)/);
  const panelsSrc = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(panelsSrc, /PANEL_FONT/);
  assert.doesNotMatch(panelsSrc, /slice\(0, -1\)/);
  const scene = pub("luminosity/vr/lum-vr-scene.js");
  assert.doesNotMatch(scene, /plinth/);
  const html = pub("study-luminosity.html");
  assert.match(html, /rgba\(19,27,38,\.94\)/);
  assert.match(html, /#D55E00/);
  assert.match(html, /border-radius:999px/);
});

test("owned luminosity files have zero em dashes, en dashes, and dash entities", () => {
  const files = [
    "study-luminosity.html",
    ...readdirSync(join(root, "public", "luminosity", "vr")).map((n) => "luminosity/vr/" + n),
  ];
  for (const f of files) assert.doesNotMatch(pub(f), DASH, f);
  assert.doesNotMatch(readFileSync(fileURLToPath(import.meta.url), "utf8"), /[\u2014\u2013]/);
});

test("mobile CSS and canvas text stay at least 12 px", () => {
  const html = pub("study-luminosity.html");
  const sizes = [...html.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 8);
  assert.ok(Math.min(...sizes) >= 12, "min css font " + Math.min(...sizes));
  const canvas = [...html.matchAll(/ctx\.font="(?:700 )?([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(canvas.length > 4);
  assert.ok(Math.min(...canvas) >= 12, "min canvas font " + Math.min(...canvas));
  assert.match(html, /Brightness falls as 1\/d/);
  assert.match(html, /min-height:44px/);
});
