// Chart labels stay 14 px, inside the chart, unclipped, and rendered text contrast is at least 4.5:1.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { spawn, execSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = new URL("../public/", import.meta.url).pathname;
const PAGE = "study-induction-motors.html";
const MODES = "[data-show]";
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".webp": "image/webp"
};

function findChrome() {
  if (process.env.CHROME_PATH && existsSync(process.env.CHROME_PATH)) return process.env.CHROME_PATH;
  for (const name of ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"]) {
    try {
      const found = execSync("command -v " + name, { encoding: "utf8" }).trim();
      if (found && existsSync(found)) return found;
    } catch {}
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
  if (window.__chartHooked) return;
  window.__chartHooked = true;
  window.__chartDraws = [];
  const ids = new WeakMap();
  const gens = new WeakMap();
  let next = 1;
  const origClear = CanvasRenderingContext2D.prototype.clearRect;
  const origFill = CanvasRenderingContext2D.prototype.fillRect;
  function bump(canvas) { if (canvas) gens.set(canvas, (gens.get(canvas) || 0) + 1); }
  CanvasRenderingContext2D.prototype.clearRect = function() {
    bump(this.canvas);
    return origClear.apply(this, arguments);
  };
  CanvasRenderingContext2D.prototype.fillRect = function(x, y, w, h) {
    if (this.canvas && w >= this.canvas.width * 0.8 && h >= this.canvas.height * 0.8) bump(this.canvas);
    return origFill.call(this, x, y, w, h);
  };
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function(text, x, y, maxWidth) {
    const label = String(text == null ? "" : text);
    const chart = this.canvas && (this.canvas.classList.contains("view") || this.canvas.id === "la-sky" || /canvas|scene|graph/i.test(this.canvas.id || ""));
    if (label.trim() && chart && this.canvas.dataset.vrPanel !== "1") {
      if (!ids.has(this.canvas)) ids.set(this.canvas, next++);
      const px = Number((/(\\d+(?:\\.\\d+)?)px/.exec(this.font) || [])[1] || 0);
      const width = this.measureText(label).width;
      let left = x;
      if (this.textAlign === "center") left -= width / 2;
      else if (this.textAlign === "right" || this.textAlign === "end") left -= width;
      let top = y;
      if (this.textBaseline === "middle") top -= px / 2;
      else if (this.textBaseline !== "top" && this.textBaseline !== "hanging") top -= px * 0.8;
      window.__chartDraws.push({
        text: label, px, left, top, width, height: px,
        canvasW: this.canvas.width, canvasH: this.canvas.height, canvasId: ids.get(this.canvas),
        fill: this.fillStyle,
        gen: gens.get(this.canvas) || 0
      });
    }
    return maxWidth == null ? orig.call(this, text, x, y) : orig.call(this, text, x, y, maxWidth);
  };
})()`;

const AUDIT = `(() => {
  function parse(c) {
    const m = String(c).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
  }
  function lum(rgb) {
    const f = rgb.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2];
  }
  function contrast(a, b) {
    const L1 = lum(a), L2 = lum(b);
    return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
  }
  function bgOf(el) {
    let n = el;
    while (n && n !== document.documentElement) {
      const cs = getComputedStyle(n);
      const rgb = parse(cs.backgroundColor);
      const alpha = cs.backgroundColor.startsWith("rgba") ? Number(cs.backgroundColor.split(",").pop()) : 1;
      if (rgb && alpha > 0.85) return rgb;
      n = n.parentElement;
    }
    return [5, 6, 10];
  }
  const bad = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    const text = node.textContent.trim();
    if (!text) continue;
    const el = node.parentElement;
    if (!el) continue;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) continue;
    const fg = parse(cs.color);
    if (!fg) continue;
    const ratio = contrast(fg, bgOf(el));
    if (ratio < 4.5) bad.push({ text: text.slice(0, 60), ratio: Number(ratio.toFixed(2)), color: cs.color });
  }
  const latest = new Map();
  for (const d of window.__chartDraws || []) latest.set(d.canvasId, Math.max(latest.get(d.canvasId) || 0, d.gen));
  const draws = (window.__chartDraws || []).filter((d) => d.gen === latest.get(d.canvasId));
  const labelIssues = [];
  for (const d of draws) {
    if (d.px < 14) labelIssues.push("small " + d.text + " " + d.px);
    if (d.left < -1 || d.top < -1 || d.left + d.width > d.canvasW + 1 || d.top + d.height > d.canvasH + 1) {
      labelIssues.push("clip " + d.text);
    }
  }
  for (let i = 0; i < draws.length; i++) {
    for (let j = i + 1; j < draws.length; j++) {
      const a = draws[i], b = draws[j];
      if (a.canvasId !== b.canvasId) continue;
      const hit = a.left < b.left + b.width - 1 && a.left + a.width > b.left + 1 && a.top < b.top + b.height - 1 && a.top + a.height > b.top + 1;
      if (hit) labelIssues.push("overlap " + a.text + " / " + b.text);
    }
  }
  return { bad: bad.slice(0, 8), labelIssues: labelIssues.slice(0, 8), draws: draws.length };
})()`;

async function open(ws, url, width, height) {
  await cdp(ws, "Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 500 });
  await cdp(ws, "Page.navigate", { url });
  await new Promise((r) => setTimeout(r, 1400));
}

test("chart labels and text contrast hold at 1280x800 and 390x844", async () => {
  const server = await startServer();
  const port = server.address().port;
  const userDir = mkdtempSync(join(tmpdir(), "chart-"));
  const chrome = spawn(findChrome(), [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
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
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      await open(ws, "http://127.0.0.1:" + port + "/" + PAGE, width, height);
      const count = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "document.querySelectorAll(" + JSON.stringify(MODES) + ").length" });
      const modes = Math.max(1, count.result.value || 1);
      for (let i = 0; i < modes; i++) {
        await cdp(ws, "Runtime.evaluate", { expression: "window.__chartDraws = []; document.querySelectorAll(" + JSON.stringify(MODES) + ")[" + i + "] && document.querySelectorAll(" + JSON.stringify(MODES) + ")[" + i + "].click();" });
        await new Promise((r) => setTimeout(r, 350));
        const result = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: AUDIT });
        const value = result.result.value;
        assert.equal(value.labelIssues.length, 0, width + " mode " + i + " " + JSON.stringify(value.labelIssues));
        assert.equal(value.bad.length, 0, width + " mode " + i + " contrast " + JSON.stringify(value.bad));
      }
    }
    ws.close();
  } finally {
    chrome.kill("SIGKILL");
    server.close();
  }
});
