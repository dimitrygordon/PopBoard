// Headless Chromium soak test for PopBoard shared vr-kit Quest 3S freeze fixes.
// Proves: bounded canvas sizes, zero steady-state scene traversal, dirty-gated panel uploads,
// and that a thrown error inside setAnimationLoop does not stop rendering in Three.js r170.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUB = path.resolve(__dirname, "../public");

function loadBrowserLib() {
  const candidates = [
    path.join(__dirname, "package.json"),
    "/tmp/turing/milkmarks-verify/package.json",
    "/tmp/pw-tools/package.json",
  ];
  for (const pkg of candidates) {
    if (!fs.existsSync(pkg)) continue;
    const req = createRequire(pkg);
    for (const mod of ["playwright-core", "playwright", "puppeteer-core"]) {
      try {
        return { kind: mod.startsWith("playwright") ? "pw" : "pptr", lib: req(mod) };
      } catch {}
    }
  }
  throw new Error("Neither playwright-core nor puppeteer-core found");
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".jpg": "image/jpeg",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

const HARNESS_HTML = `<!doctype html>
<html><head><meta charset="utf-8"><title>vr-kit soak harness</title></head>
<body>
<script type="module">
import * as THREE from "/vendor/three/three.module.min.js";
import { createVRSession, VRInput, createVRPanel, MAX_CANVAS_WIDTH, MAX_CANVAS_HEIGHT } from "/shared/vr-kit/index.js";

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setSize(320, 240);
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
for (let i = 0; i < 80; i++) scene.add(new THREE.Group());
const camera = new THREE.PerspectiveCamera(70, 320 / 240, 0.1, 100);
scene.add(camera);

let traverseCalls = 0;
const origTraverse = scene.traverse.bind(scene);
scene.traverse = (fn) => { traverseCalls++; return origTraverse(fn); };

let loopErrors = 0;
const session = createVRSession({
  renderer,
  onLoopError: () => { loopErrors++; },
});

const vrInput = new VRInput(THREE, renderer, scene, {});
const panel = createVRPanel({
  title: "Soak Panel",
  width: 1024,
  height: 768,
  readouts: [{ id: "f", label: "Frame", value: "0" }],
  buttons: [{ id: "b1", label: "SuperLongUnbreakableSoakButtonLabel1234567890" }],
  THREE,
});
scene.add(panel.mesh);
vrInput.syncRigParent(true);

const traverseAfterInit = traverseCalls;
let frames = 0;
let renderedUploads = 0;
let maxW = 0;
let maxH = 0;
const TARGET_FRAMES = 300;

window.__soakDone = new Promise((resolve) => {
  renderer.setAnimationLoop((now) => {
    frames++;
    // Inject thrown errors on frames 10, 50, and 150 to prove Three.js WebGLAnimation survives.
    if (frames === 10 || frames === 50 || frames === 150) {
      throw new Error("injected-soak-fault");
    }
    vrInput.update(1 / 72);
    const bucket = Math.floor(frames / 50);
    panel.setReadouts([{ id: "f", label: "Bucket", value: String(bucket) }]);
    const r = panel.render();
    if (r.rendered) renderedUploads++;
    if (panel.canvas.width > maxW) maxW = panel.canvas.width;
    if (panel.canvas.height > maxH) maxH = panel.canvas.height;
    renderer.render(scene, camera);

    if (frames >= TARGET_FRAMES) {
      renderer.setAnimationLoop(null);
      resolve({
        frames,
        loopErrors,
        renderedUploads,
        traverseDelta: traverseCalls - traverseAfterInit,
        maxW,
        maxH,
        maxCapW: MAX_CANVAS_WIDTH,
        maxCapH: MAX_CANVAS_HEIGHT,
        worldW: panel.mesh.geometry.parameters.width,
        worldH: panel.mesh.geometry.parameters.height,
      });
    }
  });
});
</script>
</body></html>`;

const server = http.createServer((req, res) => {
  const urlPath = (req.url || "/").split("?")[0];
  if (urlPath === "/__vr_kit_soak__.html") {
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(HARNESS_HTML);
    return;
  }
  let rel = decodeURIComponent(urlPath);
  if (rel.endsWith("/")) rel += "index.html";
  const full = path.join(PUB, rel);
  if (!full.startsWith(PUB) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }
  const ext = path.extname(full);
  res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream" });
  fs.createReadStream(full).pipe(res);
});

await new Promise((r) => server.listen(0, "127.0.0.1", r));
const port = server.address().port;

const { kind, lib } = loadBrowserLib();
const launchArgs = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-unsafe-swiftshader",
  "--no-sandbox",
  "--disable-dev-shm-usage",
];
const browser = kind === "pw"
  ? await lib.chromium.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: launchArgs })
  : await lib.launch({ executablePath: "/usr/bin/google-chrome", headless: true, args: launchArgs });

try {
  // 1. Synthetic Three.js r170 WebGLAnimation soak + injected exception test
  const page = kind === "pw" ? await browser.newPage() : await browser.newPage();
  const harnessErrors = [];
  page.on("pageerror", (e) => harnessErrors.push(e.message));
  await page.goto(`http://127.0.0.1:${port}/__vr_kit_soak__.html`, { waitUntil: "domcontentloaded", timeout: 20000 });
  const soak = await page.evaluate(() => window.__soakDone);
  console.log("SOAK HARNESS:", JSON.stringify(soak));

  assert.equal(harnessErrors.length, 0, "no uncaught pageerrors despite injected faults");
  assert.equal(soak.frames, 300, "all 300 frames completed after injected exceptions");
  assert.equal(soak.loopErrors, 3, "all 3 injected errors caught by guarded loop");
  assert.equal(soak.traverseDelta, 0, "zero steady-state scene traversals across 300 frames");
  assert.ok(soak.renderedUploads <= 10, "dirty-gated panel only uploaded when readouts changed (got " + soak.renderedUploads + ")");
  assert.ok(soak.maxW <= soak.maxCapW && soak.maxH <= soak.maxCapH, "panel canvas bounded below MAX_CANVAS caps");
  await page.close();

  // 2. Real sim soak checks (friction-lab, kepler-circles, orbit-lab, quantum)
  const sims = [
    ["friction-lab", "/study-friction.html"],
    ["kepler-circles", "/study-kepler-circles.html"],
    ["orbit-lab", "/study-orbit-lab.html"],
    ["quantum", "/study-quantum.html"],
  ];

  const simRows = [];
  for (const [name, p] of sims) {
    const sp = await browser.newPage();
    if (kind === "pw") await sp.setViewportSize({ width: 1280, height: 720 });
    else await sp.setViewport({ width: 1280, height: 720 });
    const pageErrors = [];
    sp.on("pageerror", (e) => pageErrors.push(e.message));
    const initFn = () => {
      window.__prof = { canvasResizes: 0, maxW: 0, maxH: 0, measureText: 0, texUploads: 0, frames: 0 };
      const ow = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width");
      const oh = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "height");
      Object.defineProperty(HTMLCanvasElement.prototype, "width", {
        get() { return ow.get.call(this); },
        set(v) { window.__prof.canvasResizes++; if (v > window.__prof.maxW) window.__prof.maxW = v; return ow.set.call(this, v); },
      });
      Object.defineProperty(HTMLCanvasElement.prototype, "height", {
        get() { return oh.get.call(this); },
        set(v) { window.__prof.canvasResizes++; if (v > window.__prof.maxH) window.__prof.maxH = v; return oh.set.call(this, v); },
      });
      const om = CanvasRenderingContext2D.prototype.measureText;
      CanvasRenderingContext2D.prototype.measureText = function (...a) { window.__prof.measureText++; return om.apply(this, a); };
      for (const P of [WebGLRenderingContext, WebGL2RenderingContext].filter(Boolean)) {
        const ot = P.prototype.texImage2D;
        P.prototype.texImage2D = function (...a) { window.__prof.texUploads++; return ot.apply(this, a); };
        const os = P.prototype.texSubImage2D;
        P.prototype.texSubImage2D = function (...a) { window.__prof.texUploads++; return os.apply(this, a); };
      }
      const oraf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = (cb) => oraf((t) => { window.__prof.frames++; return cb(t); });
    };
    if (kind === "pw") await sp.addInitScript(initFn);
    else await sp.evaluateOnNewDocument(initFn);

    await sp.goto(`http://127.0.0.1:${port}${p}?xrsim=1`, { waitUntil: "domcontentloaded", timeout: 20000 });
    await new Promise((r) => setTimeout(r, 1400));
    const start = await sp.evaluate(() => ({ ...window.__prof }));
    await new Promise((r) => setTimeout(r, 2500));
    const end = await sp.evaluate(() => ({ ...window.__prof }));

    const row = {
      sim: name,
      deltaFrames: end.frames - start.frames,
      deltaMeasureText: end.measureText - start.measureText,
      deltaTexUploads: end.texUploads - start.texUploads,
      deltaCanvasResizes: end.canvasResizes - start.canvasResizes,
      maxCanvas: `${end.maxW}x${end.maxH}`,
      pageErrors: pageErrors.length,
    };
    simRows.push(row);
    assert.equal(pageErrors.length, 0, name + " had pageerrors: " + pageErrors.join("; "));
    assert.equal(row.deltaCanvasResizes, 0, name + " had steady-state canvas resize thrash");
    assert.ok(end.maxW <= 2048 && end.maxH <= 2048, name + " exceeded 2048 canvas bound: " + row.maxCanvas);
    await sp.close();
  }
  console.table(simRows);
  console.log("ALL SOAK CHECKS PASSED");
} finally {
  await browser.close();
  server.close();
}
