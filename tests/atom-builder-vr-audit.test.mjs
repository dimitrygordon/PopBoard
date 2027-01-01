import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import * as L from "../public/atom-builder/vr/ab-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");

test("P2-2: concise wrapped callouts replace clipped left-panel lines", () => {
  assert.equal(L.SCALE_CALLOUT, "Not to scale: nucleus is ~1/100,000 atom width");
  assert.equal(L.SHELL_CALLOUT, "4th shell cap (4) simplifies Z <= 20");
  assert.equal(L.CAPTION_FONT_PX, 56);
  const board = L.boardLayout();
  assert.equal(board.captionFontPx, 56);
  assert.equal(board.captions[0].text, L.SCALE_CALLOUT);
  assert.equal(board.captions[1].text, L.SHELL_CALLOUT);
  const panels = pub("atom-builder/vr/ab-vr-panels.js");
  assert.match(panels, /SCALE_CALLOUT/);
  assert.match(panels, /SHELL_CALLOUT/);
  assert.doesNotMatch(panels, /SCALE_DISCLAIMER\.slice/);
  assert.match(panels, /fillWrapped/);
});

test("P2-2: bins sit at bench height and panels use the 1.20 m arc", () => {
  const scene = pub("atom-builder/vr/ab-vr-scene.js");
  assert.match(scene, /eyeY - 0\.52/);
  assert.match(scene, /-0\.78/);
  assert.match(scene, /34 \* Math\.PI \/ 180/);
  assert.match(scene, /radius = 1\.20/);
  assert.match(scene, /eyeY - 0\.15/);
  assert.match(scene, /consoleMesh\.lookAt\(eyeX, panelY, eyeZ\)/);
  assert.match(scene, /PANEL_WORLD_H/);
});

test("CC-2 is owned by shared vr-kit; Atom Builder keeps the existing VRInput parent", () => {
  const src = pub("atom-builder/vr/ab-vr.js");
  assert.match(src, /new VRInput\(THREE, renderer, S\.scene,/);
});

test("console keeps 56 px captions, 112 px hits, Exit VR, and no overlap", () => {
  const con = L.consoleLayout();
  assert.deepEqual(L.layoutIssues(con), []);
  assert.ok(con.buttons.some((b) => b.id === "exit-vr" && b.label === "Exit VR"));
  assert.ok(con.captionFontPx >= 56);
  for (const b of con.buttons) {
    assert.ok(b.w >= 112 && b.h >= 112, b.id);
    assert.ok((b.fontPx || 56) >= 56, b.id);
  }
});

test("telemetry charge value is drawn once, at label size, on the label baseline", () => {
  const panels = pub("atom-builder/vr/ab-vr-panels.js");
  const vr = pub("atom-builder/vr/ab-vr.js");
  assert.match(panels, /drawTelemetryRow\(ctx, "Charge", state\.chargeLine \|\| "0 H"/);
  assert.match(panels, /600 56px/);
  assert.doesNotMatch(vr, /chargeLine: badge\.text/);
  assert.match(vr, /badge\.ion \|\| "neutral"/);
  const scene = pub("atom-builder/vr/ab-vr-scene.js");
  assert.match(scene, /PANEL_WORLD_H/);
  assert.match(scene, /panelY/);
});

test("mobile CSS raises locator cells, help, and type to the audit floors", () => {
  const living = pub("atom-builder/ab-living.css");
  const theme = pub("atom-builder/atom-builder-theme.css");
  assert.match(living, /grid-template-columns: repeat\(18, 44px\)/);
  assert.match(living, /min-width: 44px; min-height: 44px/);
  assert.match(theme, /\.fun-help/);
  assert.match(theme, /min-width: var\(--ab-hit\)/);
  const html = pub("study-atom-builder.html");
  assert.match(html, /if \(xrsim && btn\) btn\.hidden = true/);
});

test("every Atom Builder VR button label fits inside its button with padding", () => {
  const con = L.consoleLayout();
  for (const b of con.buttons) {
    const maxW = b.w - L.BUTTON_PAD_X * 2;
    assert.ok(maxW > 0, b.id);
    assert.equal(L.buttonLabelFits(b), true, b.label + " width " + L.measureLabel(b.label) + " max " + maxW);
    const fit = L.fitTextLines(b.label, maxW, 56, L.measureLabel, { allowWrap: b.h >= 56 * 2.2, maxLines: 2 });
    assert.equal(fit.clipped, false, b.label);
    assert.ok(fit.fontPx >= 56, b.label);
    for (const line of fit.lines) {
      assert.ok(L.measureLabel(line, fit.fontPx) <= maxW, b.label + " line " + line);
      for (const word of line.split(" ")) assert.ok(b.label.split(" ").includes(word), word);
    }
  }
  const panels = pub("atom-builder/vr/ab-vr-panels.js");
  assert.match(panels, /fitTextLines/);
  assert.doesNotMatch(panels, /fillText\(b\.label/);
  for (let i = 0; i < con.buttons.length; i++) {
    for (let j = i + 1; j < con.buttons.length; j++) {
      const a = con.buttons[i];
      const b = con.buttons[j];
      assert.equal(L.rectsOverlap(a, b), false, a.id + " overlaps " + b.id);
      const sameRow = Math.abs(a.y - b.y) < 8;
      const sameCol = Math.abs(a.x - b.x) < 8;
      if (sameRow) {
        const left = a.x < b.x ? a : b;
        const right = left === a ? b : a;
        assert.ok(right.x - (left.x + left.w) >= 16, left.id + " gap " + right.id);
      }
      if (sameCol) {
        const top = a.y < b.y ? a : b;
        const bot = top === a ? b : a;
        assert.ok(bot.y - (top.y + top.h) >= 16, top.id + " gap " + bot.id);
      }
    }
  }
});

test("runtime text metrics keep every Atom Builder panel at least 56 effective px", async () => {
  const M = await import("../public/atom-builder/vr/ab-vr-text-metrics.js");
  const boardW = L.PANEL_WORLD_H * L.BOARD_W / L.BOARD_H;
  assert.ok(M.effectivePx(56, L.PANEL_WORLD_W, L.CON_W) >= 56);
  assert.ok(M.effectivePx(56, boardW, L.BOARD_W) >= 56);
  const squeezed = M.drawnCanvasPx({
    font: "600 56px system-ui, sans-serif",
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    measureText: () => ({ width: 800 }),
  }, "Stable nucleus", 400);
  assert.ok(squeezed < 56);
  const vr = pub("atom-builder/vr/ab-vr.js");
  assert.match(vr, /installFillTextProbe/);
  assert.match(vr, /textReport/);
  assert.match(vr, /Exit VR Preview/);
  assert.match(vr, /font:700 14px/);
});

test("dash hygiene: no em dash, en dash, or dash entities in owned Atom Builder files", () => {
  const files = [
    "study-atom-builder.html",
    "atom-builder/ab-decay.js",
    "atom-builder/ab-living.css",
    "atom-builder/ab-model.js",
    "atom-builder/ab-scene.js",
    "atom-builder/ab-ui.js",
    "atom-builder/atom-builder-theme.css",
    "atom-builder/vr/ab-vr-clouds.js",
    "atom-builder/vr/ab-vr-nucleus.js",
    "atom-builder/vr/ab-vr-panel-layout.js",
    "atom-builder/vr/ab-vr-panels.js",
    "atom-builder/vr/ab-vr-scene.js",
    "atom-builder/vr/ab-vr.js",
    "atom-builder/vr/ab-vr-text-metrics.js",
  ];
  const dashChars = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];
  const dashEnts = ["&" + "mdash;", "&" + "ndash;", "&#" + "8212;", "&#" + "8211;", "&#x" + "2014;", "&#x" + "2013;"];
  const hit = (src) => dashChars.some((c) => src.includes(c)) || dashEnts.some((e) => src.toLowerCase().includes(e));
  for (const f of files) assert.equal(hit(pub(f)), false, f);
  assert.equal(hit(readFileSync(fileURLToPath(import.meta.url), "utf8")), false);
});
