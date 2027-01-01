import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const PAGE = "/study-projectile.html";
const PORT = 8793;
const OTHER_BUTTON = "angle_up";

function contrast(fg, bg) {
  const lum = (hex) => {
    const n = hex.replace("#", "");
    const ch = [0, 2, 4].map((i) => {
      const c = parseInt(n.slice(i, i + 2), 16) / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
  };
  const a = lum(fg);
  const b = lum(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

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

function installMockXr() {
  class FakeLayer {
    constructor() {
      this.framebuffer = null;
      this.framebufferWidth = 1280;
      this.framebufferHeight = 800;
    }
    getViewport() { return { x: 0, y: 0, width: 1280, height: 800 }; }
  }
  class FakeBinding {
    getReflectionCubeMap() { return null; }
    createProjectionLayer() { return new FakeLayer(); }
  }
  window.XRWebGLLayer = FakeLayer;
  window.XRWebGLBinding = FakeBinding;
  for (const Ctor of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (Ctor && Ctor.prototype) Ctor.prototype.makeXRCompatible = function () { return Promise.resolve(); };
  }
  const listeners = {};
  const session = {
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    removeEventListener(type, fn) { listeners[type] = (listeners[type] || []).filter((f) => f !== fn); },
    async requestReferenceSpace() { return { getOffsetReferenceSpace() { return this; } }; },
    requestAnimationFrame(cb) {
      return window.requestAnimationFrame((t) => cb(t, { getViewerPose() { return null; } }));
    },
    cancelAnimationFrame(id) { window.cancelAnimationFrame(id); },
    updateRenderState(state) { this.renderState = { ...this.renderState, ...state }; },
    async end() { for (const fn of listeners.end || []) fn({ session }); },
    inputSources: [],
    renderState: {},
  };
  Object.defineProperty(navigator, "xr", {
    configurable: true,
    value: {
      isSessionSupported: async (mode) => mode === "immersive-vr",
      requestSession: async () => session,
    },
  });
}

async function measureMobileMin(page) {
  return page.evaluate(() => {
    let min = Infinity;
    const walk = (el) => {
      if (!el || el.nodeType !== 1) return;
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) return;
      if (el.classList && el.classList.contains("sr-only")) return;
      const text = [...el.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent.trim()).join("");
      if (text) min = Math.min(min, parseFloat(style.fontSize) || 0);
      for (const child of el.children) walk(child);
    };
    walk(document.body);
    return min;
  });
}

test("projectile VR gate: runtime draws, buttons, contrast, mobile text, and portrait fit", async (t) => {
  const puppeteer = await loadPuppeteer();
  if (!puppeteer || !existsSync(CHROME)) {
    t.skip("needs puppeteer-core and Chrome");
    return;
  }
  const server = spawn("python3", ["-m", "http.server", String(PORT), "--bind", "127.0.0.1"], {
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
  await page.goto("http://127.0.0.1:" + PORT + PAGE + "?xrsim=1", { waitUntil: "networkidle0", timeout: 60000 });
  await new Promise((resolve) => setTimeout(resolve, 2200));
  const runtime = await page.evaluate(() => {
    const preview = window.__vrPreview;
    const draws = (window.__vrFillDraws || []).filter((draw) => draw.canvas && draw.text);
    const latest = new Map();
    for (const draw of draws) latest.set(draw.canvas.width + ":" + draw.text, draw);
    const canvasDraws = (canvas) => {
      const map = new Map();
      for (const draw of draws) {
        if (draw.canvas === canvas) map.set(draw.text + "@" + Math.round(draw.y), draw);
      }
      return [...map.values()];
    };
    const telemetry = canvasDraws(preview.telemetryCanvas);
    const pairs = [];
    for (const label of telemetry) {
      const value = telemetry.find((other) => other !== label && Math.abs(other.y - label.y) <= 2 && other.left > label.right + 8);
      if (value) pairs.push({ label: label.text, value: value.text, dy: Math.abs(value.y - label.y) });
    }
    const buttons = preview.getControlButtons();
    const grid = buttons.filter((button) => button.id !== "exit");
    const exit = buttons.find((button) => button.id === "exit");
    const controlDraws = canvasDraws(preview.controlCanvas);
    const buttonFonts = [...new Set(controlDraws.filter((draw) => buttons.some((button) => button.label === draw.text)).map((draw) => draw.fontPx))];
    const gridWidths = [...new Set(grid.map((button) => button.width))];
    const contentBottom = (canvas) => canvasDraws(canvas).reduce((max, draw) => Math.max(max, draw.y + draw.fontPx * 0.35), 0);
    function panelBox(mesh) {
      mesh.updateWorldMatrix(true, false);
      const hw = mesh.geometry.parameters.width / 2;
      const hh = mesh.geometry.parameters.height / 2;
      const box = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
      for (const corner of [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]]) {
        const v = mesh.position.clone().set(corner[0], corner[1], corner[2]).applyMatrix4(mesh.matrixWorld);
        box.minX = Math.min(box.minX, v.x); box.maxX = Math.max(box.maxX, v.x);
        box.minY = Math.min(box.minY, v.y); box.maxY = Math.max(box.maxY, v.y);
        box.minZ = Math.min(box.minZ, v.z); box.maxZ = Math.max(box.maxZ, v.z);
      }
      return box;
    }
    function overlaps(a, b) {
      return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY && a.minZ <= b.maxZ && a.maxZ >= b.minZ;
    }
    const panelSet = new Set(preview.panels);
    const hits = [];
    preview.subjectRoot.traverse((obj) => {
      if (!obj.isMesh || !obj.visible || panelSet.has(obj) || !obj.geometry) return;
      const mat = obj.material;
      if (mat && mat.transparent && mat.opacity < 0.05) return;
      obj.updateWorldMatrix(true, false);
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      const bb = obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld);
      if (bb.max.x - bb.min.x > 8 || bb.max.y - bb.min.y > 8 || bb.max.z - bb.min.z > 8) return;
      if (bb.max.x - bb.min.x < 0.03 && bb.max.y - bb.min.y < 0.03 && bb.max.z - bb.min.z < 0.03) return;
      const subject = { minX: bb.min.x, minY: bb.min.y, minZ: bb.min.z, maxX: bb.max.x, maxY: bb.max.y, maxZ: bb.max.z };
      for (const mesh of preview.panels) {
        if (overlaps(panelBox(mesh), subject)) hits.push(subject);
      }
    });
    const exitDraws = canvasDraws(preview.controlCanvas).filter((draw) => draw.text === "Exit VR");
    const belowExit = exit ? canvasDraws(preview.controlCanvas).filter((draw) => draw.y > exit.y + exit.height) : [];
    return {
      draws: [...latest.values()].map((draw) => ({
        text: draw.text,
        left: draw.left,
        right: draw.right,
        canvasWidth: draw.canvasWidth,
        drawn: draw.drawn,
      })),
      effective: window.__vrEffectiveText || null,
      buttons: window.__vrButtons || null,
      contrast: window.__vrContrastPairs || [],
      exit: exitDraws.length === 1,
      pairs,
      buttonFonts,
      gridWidths,
      exitFullWidth: !!(exit && exit.x <= 36 && exit.x + exit.width >= preview.controlCanvas.width - 36),
      exitIsBottom: !!(exit && grid.every((button) => exit.y >= button.y + button.height - 1) && belowExit.length === 0),
      hits: hits.length,
      fill: [
        contentBottom(preview.telemetryCanvas) / preview.telemetryCanvas.height,
        contentBottom(preview.controlCanvas) / preview.controlCanvas.height,
      ],
    };
  });
  assert.ok(runtime.draws.length > 0, "runtime fillText draws");
  for (const draw of runtime.draws) {
    assert.ok(draw.left >= -0.5, draw.text + " left " + draw.left);
    assert.ok(draw.right <= draw.canvasWidth + 0.5, draw.text + " right " + draw.right + " canvas " + draw.canvasWidth);
  }
  assert.ok(runtime.effective && runtime.effective.minEffective >= 56, "min effective px");
  assert.ok(runtime.buttons && runtime.buttons.standardPx >= 112, "button standard px " + (runtime.buttons && runtime.buttons.standardPx));
  assert.equal(runtime.exit, true, "Exit VR drawn");
  assert.ok(runtime.pairs.length >= 4, "telemetry pairs " + runtime.pairs.length);
  for (const pair of runtime.pairs) assert.ok(pair.dy <= 2, pair.label + " baseline " + pair.dy);
  assert.equal(runtime.buttonFonts.length, 1, "one button font " + runtime.buttonFonts.join(","));
  assert.equal(runtime.gridWidths.length, 1, "equal grid widths");
  assert.equal(runtime.exitFullWidth, true, "Exit VR full width");
  assert.equal(runtime.exitIsBottom, true, "Exit VR bottom row");
  assert.equal(runtime.hits, 0, "panel intersects subject");
  for (const fill of runtime.fill) assert.ok(fill >= 0.72, "panel fill " + fill);
  let minContrast = Infinity;
  for (const [fg, bg] of runtime.contrast) minContrast = Math.min(minContrast, contrast(fg, bg));
  assert.ok(minContrast >= 4.5, "min contrast " + minContrast);
  await page.close();

  const mobile = await browser.newPage();
  await mobile.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
  await mobile.goto("http://127.0.0.1:" + PORT + PAGE, { waitUntil: "networkidle0", timeout: 60000 });
  await new Promise((resolve) => setTimeout(resolve, 800));
  let mobileMin = await measureMobileMin(mobile);
  const opened = await mobile.evaluate(async () => {
    const seen = [];
    const clickables = [...document.querySelectorAll('[role="tab"], .tab, .rv-tab, .tool, [data-show], [data-scene], [aria-expanded], #sheetHandle, #controlsJumpBtn, #noteHelp, .intro-more, .status-toggle, summary, [data-frame]')];
    for (const el of clickables) {
      if (el.closest("[hidden]")) continue;
      el.click();
      seen.push(el.id || el.getAttribute("data-show") || el.getAttribute("data-scene") || el.textContent.trim());
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
    return seen;
  });
  mobileMin = Math.min(mobileMin, await measureMobileMin(mobile));
  for (const label of opened) {
    mobileMin = Math.min(mobileMin, await measureMobileMin(mobile));
  }
  const revisit = await mobile.$$('[role="tab"], .tab, .rv-tab, .tool, [data-show], [data-scene], [aria-expanded], #sheetHandle, #controlsJumpBtn, #noteHelp, .intro-more, .status-toggle, summary, [data-frame]');
  for (const handle of revisit) {
    await handle.click().catch(() => {});
    await new Promise((resolve) => setTimeout(resolve, 40));
    mobileMin = Math.min(mobileMin, await measureMobileMin(mobile));
  }
  assert.ok(opened.length > 0, "mobile walk opened views");
  assert.ok(mobileMin >= 14, "mobile min px " + mobileMin);
  await mobile.close();

  const portrait = await browser.newPage();
  await portrait.setViewport({ width: 1832, height: 1920, deviceScaleFactor: 1 });
  await portrait.goto("http://127.0.0.1:" + PORT + PAGE + "?xrsim=1", { waitUntil: "networkidle0", timeout: 60000 });
  await new Promise((resolve) => setTimeout(resolve, 2200));
  const fit = await portrait.evaluate(() => {
    const preview = window.__vrPreview;
    if (!preview || !preview.camera) return { ok: false, reason: "missing preview" };
    const camera = preview.camera;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const misses = [];
    for (const mesh of preview.panels) {
      mesh.updateWorldMatrix(true, false);
      const hw = mesh.geometry.parameters.width / 2;
      const hh = mesh.geometry.parameters.height / 2;
      for (const corner of [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]]) {
        const v = camera.position.clone().set(corner[0], corner[1], corner[2]);
        v.applyMatrix4(mesh.matrixWorld);
        v.project(camera);
        const x = (v.x * 0.5 + 0.5) * w;
        const y = (-v.y * 0.5 + 0.5) * h;
        if (x < 0 || y < 0 || x > w || y > h) misses.push({ x, y });
      }
    }
    return { ok: misses.length === 0, misses };
  });
  assert.equal(fit.ok, true, "portrait panels in frame " + JSON.stringify(fit.misses || fit.reason));
  await portrait.close();
});

test("projectile VR gate: ball and trajectory marks stay off Exit VR through max flights", async (t) => {
  const puppeteer = await loadPuppeteer();
  if (!puppeteer || !existsSync(CHROME)) {
    t.skip("needs puppeteer-core and Chrome");
    return;
  }
  const server = spawn("python3", ["-m", "http.server", String(PORT + 20), "--bind", "127.0.0.1"], {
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

  for (const viewport of [{ width: 1280, height: 800 }, { width: 1832, height: 1920 }]) {
    const page = await browser.newPage();
    await page.setViewport({ ...viewport, deviceScaleFactor: 1 });
    await page.goto("http://127.0.0.1:" + (PORT + 20) + PAGE + "?xrsim=1", { waitUntil: "networkidle0", timeout: 60000 });
    await new Promise((resolve) => setTimeout(resolve, 1600));
    const result = await page.evaluate(() => {
      const api = window.__pmVR;
      const preview = window.__vrPreview;
      const camera = preview.camera;
      function exitRect() {
        const mesh = preview.controlMesh;
        const canvas = preview.controlCanvas;
        const exit = preview.getControlButtons().find((button) => button.id === "exit");
        mesh.updateWorldMatrix(true, false);
        camera.updateMatrixWorld(true);
        const corners = [
          [exit.x, exit.y],
          [exit.x + exit.width, exit.y],
          [exit.x + exit.width, exit.y + exit.height],
          [exit.x, exit.y + exit.height],
        ].map(([cx, cy]) => {
          const u = cx / canvas.width;
          const v = 1 - cy / canvas.height;
          const local = camera.position.clone().set(
            (u - 0.5) * mesh.geometry.parameters.width,
            (v - 0.5) * mesh.geometry.parameters.height,
            0
          );
          const ndc = local.applyMatrix4(mesh.matrixWorld).project(camera);
          return { x: (ndc.x * 0.5 + 0.5) * window.innerWidth, y: (-ndc.y * 0.5 + 0.5) * window.innerHeight };
        });
        return {
          minX: Math.min(...corners.map((corner) => corner.x)),
          maxX: Math.max(...corners.map((corner) => corner.x)),
          minY: Math.min(...corners.map((corner) => corner.y)),
          maxY: Math.max(...corners.map((corner) => corner.y)),
        };
      }
      const hits = [];
      for (const standing of [false, true]) {
        for (const mode of ["launch", "components", "drag", "target", "planets", "sandbox"]) {
          for (const worldId of ["earth", "moon", "mars", "jupiter"]) {
            for (const ballId of ["cannonball", "basketball", "soccer"]) {
              for (const site of ["ground", "cliff", "tower"]) {
                for (const angle of [5, 25, 45, 65, 85]) {
                  api.setFlight({
                    mode,
                    worldId,
                    ballId,
                    site,
                    h: site === "ground" ? 0 : 100,
                    angle,
                    speed: 60,
                    standing,
                  });
                  const rect = exitRect();
                  for (const sample of api.sampleFlight(16)) {
                    for (const point of [sample.ball, ...sample.marks]) {
                      const projected = camera.position.clone().set(point[0], point[1], point[2]).project(camera);
                      const screen = {
                        x: (projected.x * 0.5 + 0.5) * window.innerWidth,
                        y: (-projected.y * 0.5 + 0.5) * window.innerHeight,
                      };
                      if (screen.x >= rect.minX && screen.x <= rect.maxX && screen.y >= rect.minY && screen.y <= rect.maxY) {
                        hits.push({ standing, mode, worldId, ballId, site, angle, screen });
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
      return { hits: hits.length, first: hits[0] || null };
    });
    assert.equal(result.hits, 0, viewport.width + "x" + viewport.height + " Exit overlap " + JSON.stringify(result.first));
    await page.close();
  }
});

test("projectile VR gate: mocked immersive select fires Exit VR and another button", async (t) => {
  const puppeteer = await loadPuppeteer();
  if (!puppeteer || !existsSync(CHROME)) {
    t.skip("needs puppeteer-core and Chrome");
    return;
  }
  const server = spawn("python3", ["-m", "http.server", String(PORT + 10), "--bind", "127.0.0.1"], {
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
  await page.evaluateOnNewDocument(installMockXr);
  await page.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
  await page.goto("http://127.0.0.1:" + (PORT + 10) + PAGE, { waitUntil: "networkidle0", timeout: 60000 });
  await new Promise((resolve) => setTimeout(resolve, 800));
  await page.click(".vr-kit-btn");
  await page.waitForFunction(() => window.__vrSessionApi && window.__vrSessionApi.isSessionActive() && window.__vrSessionApi.input, { timeout: 15000 });
  const before = await page.evaluate(() => window.__vrSessionApi.getState());
  const other = await page.evaluate((id) => {
    const api = window.__vrSessionApi;
    const ray = api.rayForButton(id);
    api.input.cb.onSelectStart(0, ray, null);
    return { ray: !!ray, state: api.getState() };
  }, OTHER_BUTTON);
  assert.equal(other.ray, true, "ray for other button");
  assert.notEqual(other.state.angle, before.angle, "other button ran");
  const exit = await page.evaluate(() => {
    const api = window.__vrSessionApi;
    const ray = api.rayForButton("exit");
    api.input.cb.onSelectStart(0, ray, null);
    return { ray: !!ray, state: api.getState() };
  });
  assert.equal(exit.ray, true, "ray for Exit VR");
  assert.equal(exit.state.exited, true, "Exit VR ran");
  await page.close();
});
