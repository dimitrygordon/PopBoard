// Mobile text walk for Circuit Builder at 390x844. Every visible text node must be at least 14 px.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";

const ROOT = new URL("../public/", import.meta.url).pathname;
const PAGE = "study-circuit-builder.html";
const types = {
  ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".png": "image/png", ".json": "application/json", ".svg": "image/svg+xml",
  ".woff2": "font/woff2", ".webp": "image/webp"
};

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


async function walk(ws, label) {
  const evaluated = await cdp(ws, "Runtime.evaluate", {
    returnByValue: true,
    expression: `(() => {
      const min = 14;
      const small = [];
      const overflow = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = (node.nodeValue || "").replace(/\\s+/g, " ").trim();
        if (!text) continue;
        const el = node.parentElement;
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) === 0) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        const fs = parseFloat(cs.fontSize);
        if (fs < min - 0.05) small.push({ text: text.slice(0, 80), fs, tag: el.tagName, cls: el.className });
      }
      const doc = document.documentElement;
      if (doc.scrollWidth > window.innerWidth + 1) overflow.push("document " + doc.scrollWidth);
      for (const el of document.body.querySelectorAll("*")) {
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        if (r.right > window.innerWidth + 2 || r.left < -2) {
          overflow.push((el.id || el.className || el.tagName) + " " + Math.round(r.left) + ".." + Math.round(r.right));
        }
      }
      let minPx = Infinity;
      const walker2 = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while ((node = walker2.nextNode())) {
        const text = (node.nodeValue || "").trim();
        if (!text) continue;
        const el = node.parentElement;
        if (!el) continue;
        const cs = getComputedStyle(el);
        if (cs.display === "none" || cs.visibility === "hidden") continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) continue;
        minPx = Math.min(minPx, parseFloat(cs.fontSize));
      }
      return { small, overflow: overflow.slice(0, 12), minPx };
    })()`
  });
  const result = evaluated.result.value;
  assert.equal(result.small.length, 0, label + " " + JSON.stringify(result.small));
  assert.equal(result.overflow.length, 0, label + " " + JSON.stringify(result.overflow));
  assert.ok(result.minPx >= 14, label + " min mobile px " + result.minPx);
  return result.minPx;
}

async function clickEach(ws, selector, label) {
  const countEval = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: `document.querySelectorAll(${JSON.stringify(selector)}).length` });
  const count = countEval.result.value;
  assert.ok(count > 0, label + " missing " + selector);
  let minPx = Infinity;
  for (let i = 0; i < count; i++) {
    await cdp(ws, "Runtime.evaluate", { expression: `document.querySelectorAll(${JSON.stringify(selector)})[${i}].click()` });
    await new Promise((r) => setTimeout(r, 250));
    minPx = Math.min(minPx, await walk(ws, label + " " + selector + " " + i));
  }
  return minPx;
}

test("mobile 390x844 visible text is at least 14 px and the page does not overflow", async () => {
  const html = readFileSync(join(ROOT, PAGE), "utf8");
  assert.doesNotMatch(html, /font-size:\s*13px/);
  const server = await startServer();
  const port = server.address().port;
  const userDir = mkdtempSync(join(tmpdir(), "cb-mobile-"));
  const chrome = spawn("google-chrome", [
    "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage",
    "--remote-debugging-port=0", "--user-data-dir=" + userDir, "about:blank"
  ], { stdio: ["ignore", "pipe", "pipe"] });
  let debugPort = 0;
  const portReady = new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("chrome debug port timeout")), 15000);
    chrome.stderr.on("data", (buf) => {
      const m = String(buf).match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)/);
      if (m) { clearTimeout(timer); resolve(Number(m[1])); }
    });
    chrome.on("exit", (code) => { clearTimeout(timer); reject(new Error("chrome exited " + code)); });
  });
  try {
    debugPort = await portReady;
    const targets = await fetch("http://127.0.0.1:" + debugPort + "/json/list").then((r) => r.json());
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    const ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.addEventListener("open", resolve); ws.addEventListener("error", reject); });
    await cdp(ws, "Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
    await cdp(ws, "Page.enable");
    await cdp(ws, "Page.navigate", { url: "http://127.0.0.1:" + port + "/" + PAGE });
    await new Promise((r) => setTimeout(r, 1200));

    let minSeen = await walk(ws, "initial");
    minSeen = Math.min(minSeen, await clickEach(ws, "[role=tab]", "tab"));
    await cdp(ws, "Runtime.evaluate", { expression: "document.querySelector('#helpBtn').click()" });
    await new Promise((r) => setTimeout(r, 250));
    minSeen = Math.min(minSeen, await walk(ws, "about flyout"));
    await cdp(ws, "Runtime.evaluate", { expression: "document.querySelector('#aboutOk').click()" });
    await new Promise((r) => setTimeout(r, 150));
    await cdp(ws, "Runtime.evaluate", { expression: "document.querySelector('#themeBtn').click()" });
    await new Promise((r) => setTimeout(r, 200));
    minSeen = Math.min(minSeen, await walk(ws, "theme"));
    const handle = await cdp(ws, "Runtime.evaluate", { returnByValue: true, expression: "!!document.querySelector('#sheetHandle')" });
    if (handle.result.value) {
      await cdp(ws, "Runtime.evaluate", { expression: "document.querySelector('#sheetHandle').click()" });
      await new Promise((r) => setTimeout(r, 250));
      minSeen = Math.min(minSeen, await walk(ws, "control sheet"));
    }
    assert.ok(minSeen >= 14, "min mobile px " + minSeen);

    ws.close();
  } finally {
    chrome.kill("SIGKILL");
    server.close();
  }
});
