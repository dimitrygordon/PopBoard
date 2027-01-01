// Every mode, view, preset, and button state: fillText margin, overlap, and viewpoint clearance.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { spawn, execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = new URL("../public/", import.meta.url).pathname;
const PAGE = "study-circuit-builder.html";
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".webp": "image/webp"
};

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"]) {
    try {
      const found = execSync("command -v " + name, { encoding: "utf8" }).trim();
      if (found && existsSync(found)) return found;
    } catch {}
  }
  for (const path of ["/usr/local/bin/google-chrome", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"]) {
    if (existsSync(path)) return path;
  }
  throw new Error("Chrome not found");
}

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

const HOOK = `(() => {
  if (window.__fillHooked) return;
  window.__fillHooked = true;
  window.__draws = [];
  const ids = new WeakMap();
  let next = 1;
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function(text, x, y, maxWidth) {
    const label = String(text == null ? "" : text);
    if (!ids.has(this.canvas)) ids.set(this.canvas, next++);
    window.__draws.push({
      text: label, x, y,
      width: this.measureText(label).width,
      font: this.font,
      textAlign: this.textAlign,
      textBaseline: this.textBaseline,
      canvasW: this.canvas.width,
      canvasH: this.canvas.height,
      vrPanel: this.canvas.dataset && this.canvas.dataset.vrPanel === "1",
      canvasId: ids.get(this.canvas)
    });
    return maxWidth == null ? orig.call(this, text, x, y) : orig.call(this, text, x, y, maxWidth);
  };
})()`;

function fontPx(font) {
  const m = /(\d+(?:\.\d+)?)px/.exec(String(font || ""));
  return m ? Number(m[1]) : 16;
}

function box(d) {
  const px = fontPx(d.font);
  let x = d.x;
  if (d.textAlign === "center") x -= d.width / 2;
  else if (d.textAlign === "right" || d.textAlign === "end") x -= d.width;
  let y = d.y;
  if (d.textBaseline === "middle") y -= px / 2;
  else if (d.textBaseline === "bottom" || d.textBaseline === "ideographic") y -= px;
  else if (d.textBaseline !== "top" && d.textBaseline !== "hanging") y -= px * 0.8;
  return { text: d.text, x, y, w: d.width, h: px, canvasId: d.canvasId, canvasW: d.canvasW, canvasH: d.canvasH };
}

function overlaps(a, b) {
  return a.x < b.x + b.w - 0.5 && a.x + a.w > b.x + 0.5 && a.y < b.y + b.h - 0.5 && a.y + a.h > b.y + 0.5;
}

function assertDraws(draws, label) {
  const panelDraws = draws.filter((d) => d.vrPanel && String(d.text).trim());
  assert.ok(panelDraws.length > 0, label + " drew no text");
  const boxes = panelDraws.map(box);
  for (const b of boxes) {
    assert.ok(b.x >= 28 - 0.5, label + " left margin " + b.text + " " + b.x);
    assert.ok(b.y >= 28 - 0.5, label + " top margin " + b.text + " " + b.y);
    assert.ok(b.x + b.w <= b.canvasW - 28 + 0.5, label + " right margin " + b.text + " " + (b.x + b.w) + "/" + b.canvasW);
    assert.ok(b.y + b.h <= b.canvasH - 28 + 0.5, label + " bottom margin " + b.text + " " + (b.y + b.h) + "/" + b.canvasH);
  }
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      if (boxes[i].canvasId !== boxes[j].canvasId) continue;
      assert.equal(overlaps(boxes[i], boxes[j]), false, label + " overlap " + boxes[i].text + " / " + boxes[j].text);
    }
  }
}

async function snapshot(ws, label) {
  const draws = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "window.__draws = []; window.__POPBOARD_XRSIM__.redrawNow(); window.__draws.slice()" });
  assertDraws(draws.result.value || [], label);
}

test("every circuit preset, view, and button keeps fillText inside 28 px with no overlap or blocked panel", async () => {
  const server = await startServer();
  const port = server.address().port;
  const userDir = mkdtempSync(join(tmpdir(), "hm-states-"));
  const chrome = spawn(findChrome(), [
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
    await cdp(ws, "Page.addScriptToEvaluateOnNewDocument", { source: HOOK });
    await cdp(ws, "Runtime.enable");
    await cdp(ws, "Page.navigate", { url: "http://127.0.0.1:" + port + "/" + PAGE + "?xrsim=1" });
    let ready = false;
    for (let n = 0; n < 40 && !ready; n++) {
      await new Promise((r) => setTimeout(r, 250));
      const flag = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "!!(window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.selectControl)" });
      ready = !!flag.result.value;
    }
    assert.equal(ready, true, "xrsim handle missing");
    await snapshot(ws, "initial");

    const idsFor = async () => {
      const layout = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "window.__POPBOARD_XRSIM__.panels().console.buttons.map((it) => it.id)" });
      return (layout.result.value || []).filter((id) => id && id !== "exit" && id !== "title");
    };

    for (const id of ["preset-series", "preset-parallel", "preset-bridge", "preset-lamp", "preset-short", "preset-clear", "toggle-flow", "toggle-switch", "reset-fuse", "cycle-probe", "toggle-eq", "cycle-view", "recenter", "reset-circuit"]) {
      await cdp(ws, "Runtime.evaluate", { expression: "window.__POPBOARD_XRSIM__.selectControl(" + JSON.stringify(id) + ")" });
      await snapshot(ws, id);
    }
    await cdp(ws, "Runtime.evaluate", { expression: "window.__POPBOARD_XRSIM__.selectControl('toggle-eq')" });
    await snapshot(ws, "equations hidden");

    const views = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "window.__POPBOARD_XRSIM__.viewpoints.length" });
    for (let i = 0; i < views.result.value; i++) {
      await cdp(ws, "Runtime.evaluate", { expression: "window.__POPBOARD_XRSIM__.setViewpoint(" + i + ")" });
      await new Promise((r) => setTimeout(r, 120));
      const blocked = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "window.__POPBOARD_XRSIM__.clearance()" });
      assert.equal((blocked.result.value || []).length, 0, "view " + i + " blocked " + JSON.stringify(blocked.result.value));
      await snapshot(ws, "view " + i);
    }
    ws.close();
  } finally {
    chrome.kill("SIGKILL");
    server.close();
  }
});
