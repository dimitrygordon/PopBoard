import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const PAGE = "/study-relative-velocity.html";
const PORT = 8794;
const OTHER_BUTTON = "action:playPause";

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

test("relative velocity VR gate: runtime draws, buttons, contrast, mobile text, and portrait fit", async (t) => {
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
    const camera = preview.camera;
    camera.updateMatrixWorld(true);
    const frameW = window.innerWidth;
    const frameH = window.innerHeight;
    const subjectUnion = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    preview.subjectRoot.traverse((obj) => {
      if (!obj.isMesh || !obj.visible || panelSet.has(obj) || !obj.geometry) return;
      const mat = obj.material;
      if (mat && mat.transparent && mat.opacity < 0.05) return;
      obj.updateWorldMatrix(true, false);
      if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
      const bb = obj.geometry.boundingBox.clone().applyMatrix4(obj.matrixWorld);
      if (bb.max.x - bb.min.x > 8 || bb.max.y - bb.min.y > 8 || bb.max.z - bb.min.z > 8) return;
      const dims = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].sort((a, b) => a - b);
      if (dims[0] < 0.02 && dims[1] < 0.03) return;
      subjectUnion.minX = Math.min(subjectUnion.minX, bb.min.x); subjectUnion.maxX = Math.max(subjectUnion.maxX, bb.max.x);
      subjectUnion.minY = Math.min(subjectUnion.minY, bb.min.y); subjectUnion.maxY = Math.max(subjectUnion.maxY, bb.max.y);
      subjectUnion.minZ = Math.min(subjectUnion.minZ, bb.min.z); subjectUnion.maxZ = Math.max(subjectUnion.maxZ, bb.max.z);
    });
    let sMinX = Infinity, sMinY = Infinity, sMaxX = -Infinity, sMaxY = -Infinity;
    for (const x of [subjectUnion.minX, subjectUnion.maxX]) {
      for (const y of [subjectUnion.minY, subjectUnion.maxY]) {
        for (const z of [subjectUnion.minZ, subjectUnion.maxZ]) {
          const v = camera.position.clone().set(x, y, z).project(camera);
          const sx = (v.x * 0.5 + 0.5) * frameW;
          const sy = (-v.y * 0.5 + 0.5) * frameH;
          sMinX = Math.min(sMinX, sx); sMaxX = Math.max(sMaxX, sx);
          sMinY = Math.min(sMinY, sy); sMaxY = Math.max(sMaxY, sy);
        }
      }
    }
    const panelQuads = preview.panels.map((mesh) => {
      mesh.updateWorldMatrix(true, false);
      const hw = mesh.geometry.parameters.width / 2;
      const hh = mesh.geometry.parameters.height / 2;
      return [[-hw, -hh, 0], [hw, -hh, 0], [hw, hh, 0], [-hw, hh, 0]].map((corner) => {
        const v = mesh.position.clone().set(corner[0], corner[1], corner[2]).applyMatrix4(mesh.matrixWorld).project(camera);
        return { x: (v.x * 0.5 + 0.5) * frameW, y: (-v.y * 0.5 + 0.5) * frameH };
      });
    });
    const inQuad = (px, py, quad) => {
      let sign = 0;
      for (let i = 0; i < quad.length; i++) {
        const a = quad[i];
        const b = quad[(i + 1) % quad.length];
        const cross = (b.x - a.x) * (py - a.y) - (b.y - a.y) * (px - a.x);
        if (Math.abs(cross) < 1e-6) continue;
        const next = cross > 0 ? 1 : -1;
        if (!sign) sign = next;
        else if (next !== sign) return false;
      }
      return true;
    };
    const clipMinX = Math.max(0, sMinX);
    const clipMinY = Math.max(0, sMinY);
    const clipMaxX = Math.min(frameW, sMaxX);
    const clipMaxY = Math.min(frameH, sMaxY);
    let covered = 0;
    let samples = 0;
    for (let y = clipMinY; y <= clipMaxY; y += 4) {
      for (let x = clipMinX; x <= clipMaxX; x += 4) {
        samples++;
        if (panelQuads.some((quad) => inQuad(x, y, quad))) covered++;
      }
    }
    const subjectArea = Math.max(0, clipMaxX - clipMinX) * Math.max(0, clipMaxY - clipMinY);
    const unoccluded = samples ? subjectArea * (1 - covered / samples) : 0;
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
      heroFrac: unoccluded / (frameW * frameH),
      heroClear: covered === 0,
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
  assert.ok(runtime.heroFrac >= 0.15, "subject hero fraction " + runtime.heroFrac);
  assert.equal(runtime.heroClear, true, "subject unoccluded by panels");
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

test("relative velocity VR gate: mocked immersive select fires Exit VR and another button", async (t) => {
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
  await page.click("#vrEnterBtn");
  await page.waitForFunction(() => window.__vrSessionApi && window.__vrSessionApi.isSessionActive() && window.__vrSessionApi.input, { timeout: 15000 });
  const before = await page.evaluate(() => window.__vrSessionApi.getState());
  const other = await page.evaluate((id) => {
    const api = window.__vrSessionApi;
    const ray = api.rayForButton(id);
    api.input.cb.onSelectStart(0, ray, null);
    return { ray: !!ray, state: api.getState() };
  }, OTHER_BUTTON);
  assert.equal(other.ray, true, "ray for other button");
  assert.notEqual(other.state.paused, before.paused, "other button ran");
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
