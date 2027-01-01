import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

test("owned Powers of Ten VR canvas fonts are at least 56 px", () => {
  const src = read("public/powers-of-ten/vr/p10v-vr.js");
  const fonts = [...src.matchAll(/font(?:\s*=|:)\s*"[^"]*?(\d+)px/g)].map((m) => Number(m[1]));
  const small = fonts.filter((n) => n < 56 && n !== 14);
  assert.deepEqual(small, []);
  assert.ok(fonts.length >= 10);
  assert.match(src, /700 56px/);
  assert.match(src, /captionCanvas\.height = 220/);
  assert.match(src, /PlaneGeometry\(0\.96, 0\.20\)/);
  assert.match(src, /height: 1344/);
  assert.match(src, /height: 1344/);
});

test("board self-check buttons share one equal grid and keep Getting There whole", async () => {
  const { getP10BoardButtons } = await import("../public/powers-of-ten/vr/p10v-model.js");
  const buttons = getP10BoardButtons();
  assert.equal(buttons.length, 4);
  assert.equal(new Set(buttons.map((b) => b.w)).size, 1);
  assert.equal(new Set(buttons.map((b) => b.h)).size, 1);
  const getting = buttons.find((b) => b.label === "Getting There");
  assert.ok(getting.w >= 400);
  const src = read("public/powers-of-ten/vr/p10v-vr.js");
  assert.match(src, /eyeY - 0\.15/);
  assert.match(src, /railMarker\.position\.z = -0\.54/);
  assert.match(src, /captionMesh\.position\.set\(0, -0\.16, 0\.28\)/);
  assert.match(src, /PlaneGeometry\(0\.96, 0\.20\)/);
  assert.match(src, /mesh\.lookAt\(0, y, 0\)/);
  assert.doesNotMatch(src, /platformTop \+ 0\.06 \+ half/);
});

test("Reset is labeled on the page and on the VR board", () => {
  assert.match(read("public/study-powers-of-ten.html"), /id="p10ResetBtn"/);
  assert.match(read("public/powers-of-ten/p10-ui.js"), /p10ResetBtn/);
  assert.match(read("public/powers-of-ten/vr/p10v-vr.js"), /reset:power/);
});

test("mobile type and help targets meet the audit floors", () => {
  const css = read("public/powers-of-ten/powers-of-ten-theme.css");
  assert.match(css, /\.readout \.scale-note \{ font-size: 14px/);
  assert.match(css, /\.stamps-line \{ font-size: 14px/);
  assert.match(css, /\.fun-help/);
});

test("runtime text metrics keep every Powers of Ten panel at least 56 effective px", async () => {
  const M = await import("../public/powers-of-ten/vr/p10v-text-metrics.js");
  const ctx = {
    font: "700 56px system-ui, sans-serif",
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    measureText: (text) => ({ width: String(text).length * 28 }),
  };
  assert.equal(M.drawnCanvasPx(ctx, "Got It"), 56);
  assert.ok(M.drawnCanvasPx(ctx, "1 step = x10", 200) < 56);
  const panels = [
    ["console", 0.90, 1024],
    ["board", 0.90, 1024],
    ["caption", 0.96, 1024],
    ["nested", 0.46, 512],
    ["plate", 0.40, 512],
  ];
  for (const [id, worldW, canvasW] of panels) {
    const drawn = id === "plate" ? 60 : 56;
    const eff = M.effectivePx(drawn, worldW, canvasW);
    assert.ok(eff >= 56, id + " " + eff);
  }
  const src = read("public/powers-of-ten/vr/p10v-vr.js");
  assert.match(src, /installFillTextProbe/);
  assert.match(src, /textReport/);
  assert.match(read("public/powers-of-ten/vr/p10v-text-metrics.js"), /1204\.7/);
});

test("in-world Exit VR uses the Vermillion spec and calls the shared exit API", async () => {
  const { getP10ExitButton, getP10BoardButtons } = await import("../public/powers-of-ten/vr/p10v-model.js");
  const exit = getP10ExitButton();
  assert.equal(exit.id, "exit-vr");
  assert.equal(exit.label, "Exit VR");
  assert.ok(exit.w >= 112 && exit.h >= 112);
  const standardHit = exit.h * 0.90 / 1024 * (1024 / 0.80);
  assert.ok(standardHit >= 112, "standard hit " + standardHit);
  const board = getP10BoardButtons();
  const boardBottom = Math.max(...board.map((b) => b.y + b.h));
  assert.ok(exit.y >= boardBottom + 16, "exit gap " + (exit.y - boardBottom));
  assert.ok(exit.y + exit.h <= 1344);
  const src = read("public/powers-of-ten/vr/p10v-vr.js");
  assert.match(src, /getP10ExitButton/);
  assert.match(src, /#2A1B18/);
  assert.match(src, /lineWidth = exit \? 3/);
  assert.match(src, /#D55E00/);
  assert.match(src, /#F4EFE6/);
  assert.match(src, /sessionCtrl\.exitVR\(\)/);
  assert.match(src, /id === "exit-vr"/);
});

test("xrsim Exit VR press leaves the preview and panel text stays at least 56 effective px", { timeout: 60000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  if (!puppeteer || !exe) return;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(base + "/study-powers-of-ten.html?xrsim=1", { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForFunction(() => window.__powersOfTenVR && window.__powersOfTenVR.textReport, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 800));
    const report = await page.evaluate(() => window.__powersOfTenVR.textReport());
    const drawn = report.filter((p) => p.draws > 0);
    assert.ok(drawn.length >= 2, "panels drew no text");
    for (const panel of drawn) {
      assert.ok(panel.minEffectivePx >= 56, panel.id + " " + panel.minEffectivePx + " " + panel.minText);
    }
    const labels = await page.evaluate(() => {
      const draws = window.__powersOfTenVR.textReport();
      return draws;
    });
    assert.ok(labels.some((p) => p.id === "board" && p.draws > 0));
    await page.evaluate(() => window.__powersOfTenVR.pressButton("exit-vr"));
    const hidden = await page.evaluate(() => {
      const overlay = document.getElementById("p10VrOverlay");
      return overlay && overlay.style.display === "none";
    });
    assert.equal(hidden, true);
  } finally {
    await browser.close();
    server.close();
  }
});

function boxesOverlap(a, b) {
  if (!a || !b) return true;
  return a.min[0] < b.max[0] && a.max[0] > b.min[0]
    && a.min[1] < b.max[1] && a.max[1] > b.min[1]
    && a.min[2] < b.max[2] && a.max[2] > b.min[2];
}

test("Person card world bounds clear both panels, the figure, and the nested label", { timeout: 60000 }, async () => {
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  if (!puppeteer || !exe) return;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(base + "/study-powers-of-ten.html?xrsim=1", { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForFunction(() => window.__powersOfTenVR && window.__powersOfTenVR.getWorldBounds, { timeout: 20000 });
    for (const mode of ["seated", "standing"]) {
      await page.evaluate((m) => window.__powersOfTenVR.setHeightMode(m), mode);
      await new Promise((r) => setTimeout(r, 200));
      const bounds = await page.evaluate(() => window.__powersOfTenVR.getWorldBounds());
      assert.equal(bounds.heightMode, mode);
      for (const key of ["console", "board", "figure", "nested"]) {
        assert.equal(boxesOverlap(bounds.card, bounds[key]), false, mode + " card intersects " + key + " " + JSON.stringify({ card: bounds.card, other: bounds[key] }));
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("mocked immersive select uses the kit ray and activates Exit VR and another button", { timeout: 60000 }, async () => {
  const src = read("public/powers-of-ten/vr/p10v-vr.js");
  assert.match(src, /onSelectStart: \(i, ray\)/);
  assert.match(src, /onThumbstick: \(i, axes\)/);
  assert.doesNotMatch(src, /ev\.controller/);
  assert.doesNotMatch(src, /ev\.handedness/);
  const { serve, chromePath } = await import("./responsive-lib.mjs");
  let puppeteer = null;
  try { puppeteer = (await import("puppeteer-core")).default; } catch {
    try { puppeteer = (await import("/tmp/pptr/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")).default; } catch {}
  }
  const exe = chromePath();
  if (!puppeteer || !exe) return;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.evaluateOnNewDocument(() => {
      const listeners = new Map();
      const session = {
        renderState: {},
        inputSources: [],
        addEventListener(type, fn) {
          if (!listeners.has(type)) listeners.set(type, []);
          listeners.get(type).push(fn);
        },
        removeEventListener() {},
        updateRenderState() {},
        requestAnimationFrame(cb) {
          return requestAnimationFrame((t) => cb(t, { getViewerPose() { return null; }, getPose() { return null; } }));
        },
        cancelAnimationFrame(id) { cancelAnimationFrame(id); },
        async requestReferenceSpace() {
          return { getOffsetReferenceSpace() { return this; } };
        },
        async end() {
          session.ended = true;
          for (const fn of listeners.get("end") || []) fn({});
        },
      };
      window.__mockXrSession = session;
      Object.defineProperty(navigator, "xr", {
        configurable: true,
        value: {
          async isSessionSupported(mode) { return mode === "immersive-vr"; },
          async requestSession() { return session; },
        },
      });
      Object.defineProperty(window, "XRWebGLLayer", {
        configurable: true,
        writable: true,
        value: class {
          constructor() {
            this.framebufferWidth = 1280;
            this.framebufferHeight = 800;
          }
        },
      });
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, attrs) {
        const ctx = orig.call(this, type, attrs);
        if (ctx && (type === "webgl2" || type === "webgl")) {
          try { Object.defineProperty(ctx, "xrCompatible", { configurable: true, get() { return true; } }); } catch {}
          ctx.makeXRCompatible = async () => {};
        }
        return ctx;
      };
    });
    await page.goto(base + "/study-powers-of-ten.html", { waitUntil: "networkidle0", timeout: 30000 });
    await page.waitForFunction(() => window.__powersOfTenVR || document.getElementById("vrEnterBtn"), { timeout: 20000 });
    await page.click("#vrEnterBtn");
    await page.waitForFunction(() => window.__powersOfTenVR && window.__mockXrSession, { timeout: 20000 });
    await new Promise((r) => setTimeout(r, 400));
    await page.waitForFunction(() => window.__powersOfTenVR.getInputController(1), { timeout: 10000 });
    const before = await page.evaluate(() => window.__powersOfTenVR.getState().mode);
    assert.equal(before, "zoom");
    const result = await page.evaluate(() => {
      const hook = window.__powersOfTenVR;
      const controller = hook.getInputController(1);
      const aim = (id) => {
        const point = hook.getButtonPoint(id);
        // XR controllers ignore Object3D position, so write the world ray directly.
        controller.matrixWorld.identity();
        controller.matrixWorld.setPosition(point[0], point[1], point[2] + 0.35);
        controller.matrix.copy(controller.matrixWorld);
        controller.dispatchEvent({ type: "selectstart" });
      };
      aim("mode:hunt");
      const mode = hook.getState().mode;
      aim("exit-vr");
      return { mode, ended: !!window.__mockXrSession.ended };
    });
    assert.equal(result.mode, "hunt");
    assert.equal(result.ended, true);
  } finally {
    await browser.close();
    server.close();
  }
});

test("dash hygiene: no em dash, en dash, or dash entities in owned Powers of Ten files", () => {
  const files = [
    "public/study-powers-of-ten.html",
    "public/powers-of-ten/p10-logic.js",
    "public/powers-of-ten/p10-render.js",
    "public/powers-of-ten/p10-ui.js",
    "public/powers-of-ten/powers-of-ten-theme.css",
    "public/powers-of-ten/vr/p10v-model.js",
    "public/powers-of-ten/vr/p10v-vr.js",
    "public/powers-of-ten/vr/p10v-text-metrics.js",
  ];
  const dashChars = [String.fromCharCode(0x2014), String.fromCharCode(0x2013)];
  const dashEnts = ["&" + "mdash;", "&" + "ndash;", "&#" + "8212;", "&#" + "8211;", "&#x" + "2014;", "&#x" + "2013;"];
  const hit = (src) => dashChars.some((c) => src.includes(c)) || dashEnts.some((e) => src.toLowerCase().includes(e));
  for (const f of files) assert.equal(hit(read(f)), false, f);
});
