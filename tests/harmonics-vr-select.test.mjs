// Mocked immersive session: kit selectstart delivers (i, ray) and both Exit VR and another button run.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = new URL("../public/", import.meta.url).pathname;
const PAGE = "study-harmonics.html";
const SRC = readFileSync(join(ROOT, "harmonics/vr/hm-vr.js"), "utf8");
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".webp": "image/webp"
};

const MOCK = `(() => {
  const listeners = new Map();
  const session = {
    renderState: {},
    inputSources: [],
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    removeEventListener(type, fn) { listeners.set(type, (listeners.get(type) || []).filter((f) => f !== fn)); },
    updateRenderState(state) { Object.assign(this.renderState, state || {}); },
    requestAnimationFrame(cb) { return window.requestAnimationFrame((t) => cb(t, { session })); },
    cancelAnimationFrame(id) { window.cancelAnimationFrame(id); },
    async requestReferenceSpace() { const space = { getOffsetReferenceSpace() { return space; } }; return space; },
    async end() { window.__mockXrEnded = true; for (const fn of listeners.get("end") || []) fn({ type: "end", session }); }
  };
  window.__mockXrEnded = false;
  Object.defineProperty(navigator, "xr", { configurable: true, value: {
    async isSessionSupported(mode) { return mode === "immersive-vr"; },
    async requestSession() { return session; }
  }});
  window.XRWebGLLayer = class { constructor() { this.framebufferWidth = 1280; this.framebufferHeight = 800; this.framebuffer = null; } };
  const orig = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function(type, attrs) {
    const ctx = orig.call(this, type, attrs);
    if (ctx) ctx.makeXRCompatible = async () => {};
    return ctx;
  };
})();`;

function resolvePath(urlPath) {
  let p = decodeURIComponent(urlPath.split("?")[0]);
  if (p.endsWith("/")) p += "index.html";
  const direct = join(ROOT, p);
  if (existsSync(direct)) return direct;
  const html = join(ROOT, p + ".html");
  if (existsSync(html)) return html;
  return direct;
}

function startServer() {
  const server = http.createServer((req, res) => {
    try {
      const file = resolvePath(new URL(req.url, "http://127.0.0.1").pathname);
      const body = readFileSync(file);
      res.writeHead(200, { "content-type": types[extname(file)] || "application/octet-stream" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("missing");
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function cdp(ws, method, params = {}) {
  const id = cdp.seq = (cdp.seq || 0) + 1;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    const onMsg = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== id) return;
      ws.removeEventListener("message", onMsg);
      if (msg.error) reject(new Error(method + " " + JSON.stringify(msg.error)));
      else resolve(msg.result);
    };
    ws.addEventListener("message", onMsg);
  });
}

function buttonCenter(layout, id) {
  const items = (layout && (layout.items || layout.buttons)) || [];
  const it = items.find((b) => b.id === id);
  if (!it) return null;
  const r = it.rect || it;
  return { x: r.x + (r.w || r.width) / 2, y: r.y + (r.h || r.height) / 2 };
}

test("harmonics select uses kit (i, ray) and thumbstick (i, axes)", () => {
  assert.match(SRC, /onSelectStart:\s*\(i,\s*ray\)/);
  assert.match(SRC, /onThumbstick:\s*\(i,\s*axes\)/);
  assert.doesNotMatch(SRC, /ev\.controller/);
  assert.doesNotMatch(SRC, /onSelect:\s*\(/);
});

test("mocked immersive session fires kit select at Play and Exit VR", async () => {
  const server = await startServer();
  const port = server.address().port;
  const userDir = mkdtempSync(join(tmpdir(), "hm-select-"));
  const chrome = spawn("google-chrome", [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
    "--enable-unsafe-swiftshader", "--use-gl=angle", "--use-angle=swiftshader",
    "--remote-debugging-port=0", "--user-data-dir=" + userDir, "about:blank"
  ], { stdio: ["ignore", "pipe", "pipe"] });
  const portReady = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("chrome debug port timeout")), 20000);
    chrome.stderr.on("data", (buf) => {
      const m = String(buf).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
      if (m) { clearTimeout(timer); resolve(Number(m[1])); }
    });
    chrome.on("exit", (code) => { clearTimeout(timer); reject(new Error("chrome exited " + code)); });
  });
  try {
    const debugPort = await portReady;
    const targets = await fetch("http://127.0.0.1:" + debugPort + "/json/list").then((r) => r.json());
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener("open", resolve); ws.addEventListener("error", reject); });
    await cdp(ws, "Page.enable");
    await cdp(ws, "Page.addScriptToEvaluateOnNewDocument", { source: MOCK });
    await cdp(ws, "Runtime.enable");
    await cdp(ws, "Page.navigate", { url: "http://127.0.0.1:" + port + "/" + PAGE + "?xrsim=1" });
    let handleReady = false;
    for (let n = 0; n < 40 && !handleReady; n++) {
      await new Promise((r) => setTimeout(r, 250));
      const ready = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "!!(window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.enterVR)" });
      handleReady = !!ready.result.value;
    }
    assert.equal(handleReady, true, "xrsim handle missing");
    const entered = await cdp(ws, "Runtime.evaluate", {
      awaitPromise: true,
      returnByValue: true,
      expression: "window.__POPBOARD_XRSIM__.enterVR().then(() => window.__POPBOARD_XRSIM__.sessionActive()).catch((e) => String(e && e.message || e))"
    });
    assert.equal(entered.result.value, true, "mock session " + JSON.stringify(entered.result.value));

    const before = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "window.__POPBOARD_XRSIM__.state.playing" });
    const layout = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "window.__POPBOARD_XRSIM__.panels.console" });
    const play = buttonCenter(layout.result.value, "play");
    assert.ok(play, "play button");
    await cdp(ws, "Runtime.evaluate", { expression: `window.__POPBOARD_XRSIM__.aimController(0, ${play.x}, ${play.y}); window.__POPBOARD_XRSIM__.fireKitSelect(0);` });
    await new Promise((r) => setTimeout(r, 200));
    const after = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "window.__POPBOARD_XRSIM__.state.playing" });
    assert.equal(after.result.value, !before.result.value, "play action " + before.result.value + " -> " + after.result.value);

    const afterLayout = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "window.__POPBOARD_XRSIM__.panels.console" });
    const exit = buttonCenter(afterLayout.result.value, "exit");
    assert.ok(exit, "exit button");
    await cdp(ws, "Runtime.evaluate", { expression: `window.__POPBOARD_XRSIM__.aimController(0, ${exit.x}, ${exit.y}); window.__POPBOARD_XRSIM__.fireKitSelect(0);` });
    let ended = false;
    for (let n = 0; n < 20 && !ended; n++) {
      await new Promise((r) => setTimeout(r, 150));
      const flag = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "!!window.__mockXrEnded && !window.__POPBOARD_XRSIM__.sessionActive()" });
      ended = !!flag.result.value;
    }
    assert.equal(ended, true, "Exit VR did not end the mock session");
    ws.close();
  } finally {
    chrome.kill("SIGKILL");
    server.close();
  }
});
