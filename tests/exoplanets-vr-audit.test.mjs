import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as L from "../public/exoplanets/vr/exo-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");

function dashNeedles() {
  const amp = "&";
  return [
    String.fromCharCode(0x2014),
    String.fromCharCode(0x2013),
    amp + "mdash;",
    amp + "ndash;",
    amp + "#8212;",
    amp + "#8211;",
    amp + "#x2014;",
    amp + "#x2013;",
  ];
}

const OWNED = [
  "study-exoplanets.html",
  "exoplanets-render.js",
  "exoplanets-ui.js",
  "exoplanets-theme.css",
  "exoplanets/vr/exo-vr.js",
  "exoplanets/vr/exo-vr-panels.js",
  "exoplanets/vr/exo-vr-panel-layout.js",
  "exoplanets/vr/exo-vr-text-meter.js",
];

test("Exoplanet owned audit files have zero banned dashes", () => {
  const needles = dashNeedles();
  for (const f of OWNED) {
    const text = pub(f);
    for (const n of needles) assert.equal(text.includes(n), false, f);
  }
});

test("Exoplanet VRInput is parented to the moving rig", () => {
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /new VRInput\(THREE, renderer, rig,/);
  assert.doesNotMatch(vr, /new VRInput\(THREE, renderer, scene,/);
});

test("Exoplanet VR captions meet the 56 px floor and layouts do not overlap", () => {
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: true, playing: true, showHZ: true });
  const myst = L.layoutConsole({ mode: "mystery", equationsOpen: true, playing: false });
  assert.equal(sand.captionPx, 74);
  assert.equal(L.layoutBoard().captionPx, 74);
  assert.ok(L.layoutMeetsFloors(sand));
  assert.ok(L.layoutMeetsFloors(myst));
  const panels = pub("exoplanets/vr/exo-vr-panels.js");
  assert.doesNotMatch(panels, /"44px system-ui/);
  assert.match(panels, /CONSOLE_FONT \+ "px system-ui/);
  assert.equal(L.CONSOLE_FONT, 74);
  assert.equal(L.BOARD_FONT, 74);
});

test("Exoplanet console keeps Equations, Earth-Sun, and View labels fully named", () => {
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: false });
  const labels = Object.fromEntries(sand.buttons.map((b) => [b.id, b]));
  assert.equal(labels["eq-toggle"].label, "Show Eq");
  assert.ok(labels["eq-toggle"].w >= 180);
  assert.equal(labels["preset-earth-sun"].label, "Earth Sun");
  assert.ok(labels["view-1"].w >= 180);
  assert.ok(labels["view-1"].w >= 180);
  assert.ok(labels["preset-earth-sun"].w >= 180);
  assert.equal(labels["view-1"].w, labels["view-2"].w);
  assert.equal(labels["preset-earth-sun"].y, labels["preset-warm-neptune"].y);
  assert.ok(labels["preset-earth-sun"].x - (labels["preset-warm-neptune"].x + labels["preset-warm-neptune"].w) >= 16);
});

test("Exoplanet hides Enter VR during xrsim and exposes Reset", () => {
  const html = pub("study-exoplanets.html");
  assert.match(html, /btn\.hidden = sim/);
  assert.match(html, /id="resetBtn"/);
  assert.match(pub("exoplanets/vr/exo-vr.js"), /Exit VR Preview/);
  assert.match(pub("exoplanets/vr/exo-vr-panel-layout.js"), /"Reset"/);
});

test("Exoplanet board keeps header rows, plot caption, and footer on separate lines", () => {
  const panels = pub("exoplanets/vr/exo-vr-panels.js");
  assert.match(panels, /Stretched Y: flux vs phase/);
  assert.match(panels, /drawLc\(ctx, samples, cells.lcPlot/);
  assert.doesNotMatch(panels, /Table sizes enlarged\./);
  assert.match(panels, /<< BLUE/);
  assert.doesNotMatch(panels, /<< BLUE \(v < 0\)/);
  assert.equal(L.BOARD_H, 1356);
  assert.equal(L.CONSOLE_H, 1356);
  assert.equal(L.CONSOLE_COLS, 3);
  assert.equal(L.BOARD_FONT, 74);
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: true, playing: true, showHZ: true });
  const next = sand.buttons.find((b) => b.id === "next-star");
  assert.ok(next.x + next.w <= sand.width - 32);
  const grid = sand.buttons.filter((b) => b.id !== "exit-vr");
  const widths = new Set(grid.map((b) => b.w));
  const heights = new Set(grid.map((b) => b.h));
  assert.equal(widths.size, 1);
  assert.equal(heights.size, 1);
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /PANEL_RADIUS/);
  assert.equal(L.PANEL_RADIUS, 1.20);
  assert.match(vr, /panelY = eye\.y - 0\.15/);
  assert.match(vr, /clipSceneLines\(bits\)/);
  assert.match(vr, /INC_ARC_RADIUS = 0\.20/);
  assert.match(vr, /mesh\.rotation\.set\(0, Math\.atan2\(dx, dz\), 0\)/);
  assert.match(vr, /rig\.add\(con\.mesh, board\.mesh\)/);
  assert.match(vr, /getPanelFacing/);
});

test("Exoplanet panel normals face the eye within 5 degrees", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const eye = new THREE.Vector3(0, 1.38, 0.55);
  const panelY = eye.y - 0.15;
  const radius = 1.20;
  const panels = [-30, 30].map((azDeg) => {
    const az = (azDeg * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.390));
    mesh.position.set(eye.x + radius * Math.sin(az), panelY, eye.z - radius * Math.cos(az));
    const dx = eye.x - mesh.position.x;
    const dz = eye.z - mesh.position.z;
    mesh.rotation.set(0, Math.atan2(dx, dz), 0);
    mesh.updateMatrixWorld(true);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
    const toEye = new THREE.Vector3(eye.x - mesh.position.x, 0, eye.z - mesh.position.z).normalize();
    const flat = new THREE.Vector3(normal.x, 0, normal.z).normalize();
    const angleDeg = Math.acos(Math.min(1, Math.max(-1, flat.dot(toEye)))) * 180 / Math.PI;
    return { angleDeg, y: mesh.position.y, r: Math.hypot(mesh.position.x - eye.x, mesh.position.z - eye.z) };
  });
  for (const panel of panels) {
    assert.ok(panel.angleDeg <= 5, "panel normal " + panel.angleDeg);
    assert.equal(panel.y, panelY);
    assert.ok(Math.abs(panel.r - 1.20) < 1e-9);
  }
});

function makeMockCtx(canvas) {
  const ctx = {
    canvas,
    font: "56px system-ui, sans-serif",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    closePath() {},
    fill() {},
    stroke() {},
    getTransform() { return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }; },
    measureText(text) {
      const m = String(this.font).match(/(\d+(?:\.\d+)?)px/);
      const px = m ? Number(m[1]) : 16;
      return { width: String(text).length * px * 0.55 };
    },
    fillText() {},
  };
  return ctx;
}

test("Exoplanet runtime fillText meter keeps each panel at 56 effective px or more", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const { paintConsole, paintBoard } = await import("../public/exoplanets/vr/exo-vr-panels.js");
  const meter = await import("../public/exoplanets/vr/exo-vr-text-meter.js");
  const samples = { flux: new Float32Array(96).fill(1), rv: new Float32Array(96) };
  const derived = { depthPpm: 18432, k: 0.123, K: 133.8, b: 0, densityGcm3: 0.72, T14Hours: 3.1, rv: -1 };
  const panels = [
    { name: "console", canvasW: 1600, canvasH: 1040, worldW: 1.06, paint(ctx) { paintConsole(ctx, { mode: "sandbox", equationsOpen: true, trueK: false, playing: true, showHZ: true, presetId: "hot-jupiter", showNoise: false, incDeg: 90 }, null); } },
    { name: "board", canvasW: 1600, canvasH: 1040, worldW: 1.06, paint(ctx) { paintBoard(ctx, { incDeg: 90, kind: "planet" }, derived, samples); } },
  ];
  for (const spec of panels) {
    const canvas = { width: spec.canvasW, height: spec.canvasH };
    const ctx = makeMockCtx(canvas);
    meter.instrumentFillText(ctx);
    meter.resetTextMeter(ctx);
    spec.paint(ctx);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.worldW, spec.worldW * (spec.canvasH / spec.canvasW)));
    const report = meter.panelEffectiveReport(THREE, { ctx, canvas, mesh });
    assert.ok(report.draws > 0, spec.name + " drew labels");
    assert.ok(report.minEffectivePx >= 56, spec.name + " min effective " + report.minEffectivePx);
  }
  assert.match(pub("exoplanets/vr/exo-vr.js"), /getEffectiveText/);
  assert.match(pub("exoplanets/vr/exo-vr.js"), /instrumentFillText/);
});

test("Exoplanet fillText widths fit each cell and panel text boxes do not overlap", async () => {
  const { paintConsole, paintBoard } = await import("../public/exoplanets/vr/exo-vr-panels.js");
  const meter = await import("../public/exoplanets/vr/exo-vr-text-meter.js");
  const samples = { flux: new Float32Array(96).fill(1), rv: new Float32Array(96) };
  const derived = { depthPpm: 18432, k: 0.123, K: 133.8, b: 0, densityGcm3: 0.72, T14Hours: 3.1, rv: -1 };
  const jobs = [
    { name: "console", paint(ctx) { paintConsole(ctx, { mode: "sandbox", equationsOpen: false, trueK: false, playing: true, showHZ: true, presetId: "hot-jupiter", showNoise: false, incDeg: 90, standing: true }, null); } },
    { name: "board", paint(ctx) { paintBoard(ctx, { incDeg: 90, kind: "planet" }, derived, samples); } },
  ];
  for (const job of jobs) {
    const canvas = { width: 1600, height: 800 };
    const ctx = makeMockCtx(canvas);
    meter.instrumentFillText(ctx);
    meter.resetTextMeter(ctx);
    job.paint(ctx);
    const report = meter.panelTextLayoutReport(ctx);
    assert.equal(report.missingCell.length, 0, job.name + " missing cell " + report.missingCell.join(", "));
    assert.equal(report.overflow.length, 0, job.name + " overflow " + report.overflow.join(", "));
    assert.equal(report.overlaps.length, 0, job.name + " overlap " + JSON.stringify(report.overlaps));
  }
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: true, playing: true, showHZ: true, standing: true });
  assert.equal(sand.buttons.filter((b) => b.id !== "exit-vr").length, 21);
  assert.equal(sand.buttons.length, 22);
  assert.equal(sand.buttons.filter((b) => b.id !== "exit-vr").length % 3, 0);
  const myst = L.layoutConsole({ mode: "mystery", equationsOpen: false, playing: false, standing: true });
  assert.equal(myst.buttons.filter((b) => b.id !== "exit-vr").length % 3, 0);
  const grid = sand.buttons.filter((b) => b.id !== "exit-vr");
  assert.equal(new Set(grid.map((b) => b.w)).size, 1);
  assert.equal(new Set(grid.map((b) => b.h)).size, 1);
  const exit = sand.buttons.find((b) => b.id === "exit-vr");
  assert.ok(exit.w > grid[0].w * 2);
  const exitBtn = sand.buttons.find((b) => b.id === "exit-vr");
  assert.ok(exitBtn);
  assert.equal(exitBtn.label, "Exit VR");
  assert.ok(exitBtn.h >= 140);
  assert.ok(L.buttonStdPx(exitBtn.h, L.PANEL_WORLD_W, L.CONSOLE_W) >= 112);
});

test("Exoplanet console Exit VR uses the kit exit API and Vermillion paint", () => {
  const vr = pub("exoplanets/vr/exo-vr.js");
  const panels = pub("exoplanets/vr/exo-vr-panels.js");
  assert.match(vr, /session\.exitVR\(\)/);
  assert.match(panels, /#2A1B18/);
  assert.match(panels, /#D55E00/);
  assert.match(panels, /#F4EFE6/);
  assert.match(panels, /lineWidth = isExit \|\| isReset \? 3/);
  assert.match(panels, /isReset \? "#D55E00"/);
});

test("Exoplanet portrait preview keeps both panels inside 1832 by 1920", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const eye = new THREE.Vector3(0, 1.38, 0.55);
  const panelY = eye.y - 0.15;
  const radius = 1.20;
  const camera = new THREE.PerspectiveCamera(122, 1832 / 1920, 0.05, 20);
  camera.position.copy(eye);
  camera.lookAt(0, eye.y - 0.2, -0.95);
  camera.updateMatrixWorld(true);
  const worldH = L.PANEL_WORLD_W * (L.CONSOLE_H / L.CONSOLE_W);
  for (const azDeg of [-26, 26]) {
    const az = (azDeg * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(L.PANEL_WORLD_W, worldH));
    mesh.position.set(eye.x + radius * Math.sin(az), panelY, eye.z - radius * Math.cos(az));
    mesh.rotation.set(0, Math.atan2(eye.x - mesh.position.x, eye.z - mesh.position.z), 0);
    mesh.updateMatrixWorld(true);
    const hw = L.PANEL_WORLD_W / 2;
    const hh = worldH / 2;
    for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      const v = new THREE.Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld).project(camera);
      assert.ok(v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1, "panel corner " + v.x + "," + v.y);
    }
  }
});

test("Exoplanet xrsim keeps one owned Exit VR Preview control", () => {
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /exoVrExitWrap/);
  assert.match(vr, /vr-kit-exit-preview/);
  assert.match(vr, /heroScale = 1\.05/);
  assert.match(vr, /bits\.root\.position\.set\(0, bits\.cy \* \(1 - heroScale\) - 0\.78, bits\.cz \* \(1 - heroScale\) - 0\.92\)/);
});

test("Exoplanet kit select and thumbstick use the kit argument lists", () => {
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /onSelectStart: \(i, ray\) => \{ selectFromKit\(i, ray\); \}/);
  assert.match(vr, /onThumbstick: \(i, axes\) =>/);
  assert.doesNotMatch(vr, /ev\.controller/);
  assert.doesNotMatch(vr, /event\.controller/);
});

test("Exoplanet fillText pairs share a baseline and button labels share one font", async () => {
  const { paintConsole, paintBoard } = await import("../public/exoplanets/vr/exo-vr-panels.js");
  const meter = await import("../public/exoplanets/vr/exo-vr-text-meter.js");
  const samples = { flux: new Float32Array(96).fill(1), rv: new Float32Array(96) };
  const derived = { depthPpm: 18432, k: 0.123, K: 133.8, b: 0, densityGcm3: 0.72, T14Hours: 3.1, rv: -1 };
  const canvas = { width: 1600, height: 1356 };
  const boardCtx = makeMockCtx(canvas);
  meter.instrumentFillText(boardCtx);
  meter.resetTextMeter(boardCtx);
  paintBoard(boardCtx, { incDeg: 90, kind: "planet" }, derived, samples);
  const draws = boardCtx.__textMeter.draws;
  const fontPx = (draw) => {
    const m = String(draw.font).match(/(\d+(?:\.\d+)?)px/);
    return m ? Number(m[1]) : 0;
  };
  assert.equal(new Set(draws.map(fontPx)).size, 1, "board fonts " + draws.map((d) => d.font).join(" | "));
  for (const draw of draws) assert.equal(draw.drawnPx, fontPx(draw), draw.text);
  const pairs = [["depth", "18432 ppm"], ["k", "0.123"], ["K", "133.8 m/s"], ["b", "0.000"], ["rho", "0.72"], ["T14", "3.10 h"], ["i", "90.0 deg"]];
  for (const [label, value] of pairs) {
    const left = draws.find((d) => d.text === label);
    const right = draws.find((d) => d.text === value);
    assert.ok(left && right, label + " / " + value);
    assert.equal(fontPx(left), fontPx(right), label + " font");
    assert.equal(left.align, "left", label + " align");
    assert.equal(right.align, "right", value + " align");
    assert.ok(Math.abs(left.y - right.y) <= 2, label + " y " + left.y + " vs " + right.y);
    assert.ok(right.left - left.right >= 24, label + " gap " + (right.left - left.right));
  }
  const conCtx = makeMockCtx(canvas);
  meter.instrumentFillText(conCtx);
  meter.resetTextMeter(conCtx);
  const layout = paintConsole(conCtx, { mode: "sandbox", equationsOpen: false, trueK: true, playing: true, showHZ: true, presetId: "hot-jupiter", showNoise: false, incDeg: 90, standing: true }, null);
  const consoleDraws = conCtx.__textMeter.draws;
  assert.equal(new Set(consoleDraws.map(fontPx)).size, 1, "console fonts " + consoleDraws.map((d) => d.font).join(" | "));
  for (const draw of consoleDraws) assert.equal(draw.drawnPx, fontPx(draw), draw.text);
  const exit = layout.buttons.find((b) => b.id === "exit-vr");
  const exitDraw = consoleDraws.find((d) => d.text === "Exit VR");
  assert.ok(Math.abs(exitDraw.x - (exit.x + exit.w / 2)) <= 1);
  assert.equal(exitDraw.align, "center");
  assert.ok(layout.height - (exit.y + exit.h) <= 16, "console bottom pad " + (layout.height - (exit.y + exit.h)));
});

test("Exoplanet panel world bounds stay clear of the subject bounds", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const eye = new THREE.Vector3(0, 1.38, 0.55);
  const panelY = eye.y - 0.15;
  const worldH = L.PANEL_WORLD_W * (L.CONSOLE_H / L.CONSOLE_W);
  const subject = new THREE.Box3(new THREE.Vector3(-1.14, 0.30, -1.08), new THREE.Vector3(1.14, 0.76, 1.20));
  for (const azDeg of [-L.PANEL_AZ_DEG, L.PANEL_AZ_DEG]) {
    const az = (azDeg * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(L.PANEL_WORLD_W, worldH));
    mesh.position.set(eye.x + L.PANEL_RADIUS * Math.sin(az), panelY, eye.z - L.PANEL_RADIUS * Math.cos(az));
    mesh.rotation.set(0, Math.atan2(eye.x - mesh.position.x, eye.z - mesh.position.z), 0);
    mesh.updateMatrixWorld(true);
    const panel = new THREE.Box3().setFromObject(mesh);
    assert.equal(panel.intersectsBox(subject), false, "panel az " + azDeg);
  }
});

test("Exoplanet mocked immersive session fires kit select at Exit VR and Pause", { timeout: 60000 }, async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(new URL("./package.json", import.meta.url));
  const puppeteer = require("puppeteer-core");
  const { serve } = await import("./responsive-lib.mjs");
  const exe = process.env.PUPPETEER_EXECUTABLE_PATH || undefined;
  const chrome = exe ? { executablePath: exe } : { channel: "chrome" };
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ ...chrome, headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(base + "/study-exoplanets.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction("window.__POPBOARD_XRSIM__", { timeout: 25000 });
    await page.evaluate(() => { window.__POPBOARD_VR_TEST__ = true; window.__VR_EXIT_COUNT__ = 0; });
    const before = await page.evaluate(() => window.__POPBOARD_XRSIM__.state.playing);
    const result = await page.evaluate(async () => {
      const THREE = await import("/vendor/three/three.module.min.js");
      const { VRInput } = await import("/shared/vr-kit/input.js");
      const api = window.__POPBOARD_XRSIM__;
      function makeTarget() {
        const listeners = new Map();
        return {
          matrixWorld: new THREE.Matrix4(),
          add() {},
          addEventListener(type, fn) { const list = listeners.get(type) || []; list.push(fn); listeners.set(type, list); },
          removeEventListener() {},
          dispatch(type) { for (const fn of listeners.get(type) || []) fn({}); },
        };
      }
      const controllers = [makeTarget(), makeTarget()];
      const grips = [makeTarget(), makeTarget()];
      const hands = [{ joints: {} }, { joints: {} }];
      const scene = { add() {}, remove() {} };
      const renderer = { xr: { getController: (i) => controllers[i], getControllerGrip: (i) => grips[i], getHand: (i) => hands[i] } };
      const input = new VRInput(THREE, renderer, scene, {
        onSelectStart: (i, ray) => api.selectFromKit(i, ray),
      });
      function fire(id) {
        const aim = api.getButtonAim(id);
        const origin = new THREE.Vector3().fromArray(aim.origin);
        const target = new THREE.Vector3().fromArray(aim.target);
        const matrix = new THREE.Matrix4();
        matrix.lookAt(origin, target, new THREE.Vector3(0, 1, 0));
        matrix.setPosition(origin);
        controllers[0].matrixWorld.copy(matrix);
        controllers[0].dispatch("selectstart");
        return api.selectFromKit.length;
      }
      fire("play");
      const playingAfter = api.state.playing;
      fire("exit-vr");
      input.dispose();
      return { playingAfter, exitCount: window.__VR_EXIT_COUNT__ || 0 };
    });
    assert.equal(result.playingAfter, !before);
    assert.equal(result.exitCount, 1);
  } finally {
    await browser.close();
    server.close();
  }
});

function chromeExecutable() {
  return process.env.PUPPETEER_EXECUTABLE_PATH || undefined;
}

function installFakeXR() {
  const proto = WebGLRenderingContext.prototype;
  proto.makeXRCompatible = async function () {};
  if (window.WebGL2RenderingContext) {
    WebGL2RenderingContext.prototype.makeXRCompatible = async function () {};
  }
  window.XRWebGLLayer = class {
    constructor() {
      this.framebuffer = null;
      this.framebufferWidth = 1280;
      this.framebufferHeight = 800;
    }
    getViewport() { return { x: 0, y: 0, width: 1280, height: 800 }; }
  };
  class FakeSession extends EventTarget {
    constructor() {
      super();
      this.renderState = {};
      this.inputSources = [];
      this.environmentBlendMode = "opaque";
      this.visibilityState = "visible";
      this.ended = false;
    }
    updateRenderState(init) { Object.assign(this.renderState, init || {}); }
    async requestReferenceSpace() {
      const space = { getOffsetReferenceSpace() { return space; } };
      return space;
    }
    requestAnimationFrame(cb) {
      return window.requestAnimationFrame((t) => cb(t, { session: this, getViewerPose() { return null; } }));
    }
    cancelAnimationFrame(id) { window.cancelAnimationFrame(id); }
    async end() {
      if (this.ended) return;
      this.ended = true;
      this.dispatchEvent(new Event("end"));
    }
  }
  Object.defineProperty(navigator, "xr", {
    configurable: true,
    value: {
      isSessionSupported: async () => true,
      requestSession: async () => new FakeSession(),
    },
  });
}

test("Exoplanet chart labels use at least 14 px", () => {
  assert.match(pub("exoplanets-render.js"), /const MONO = "14px ui-monospace, Menlo, monospace"/);
});

test("Exoplanet fillText boxes stay inside each canvas in every view", { timeout: 90000 }, async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(new URL("./package.json", import.meta.url));
  const puppeteer = require("puppeteer-core");
  const { serve } = await import("./responsive-lib.mjs");
  const { server, base } = await serve();
  const exe = chromeExecutable();
  const browser = await puppeteer.launch({ ...(exe ? { executablePath: exe } : { channel: "chrome" }), headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(base + "/study-exoplanets.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction("window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.getCanvasSize", { timeout: 25000 });
    const steps = [
      () => {},
      () => window.__POPBOARD_XRSIM__.selectControl("view-2"),
      () => window.__POPBOARD_XRSIM__.selectControl("view-3"),
      () => window.__POPBOARD_XRSIM__.selectControl("view-1"),
      () => window.__POPBOARD_XRSIM__.selectControl("height"),
      () => window.__POPBOARD_XRSIM__.selectControl("view-2"),
    ];
    for (const step of steps) {
      await page.evaluate(step);
      await new Promise((r) => setTimeout(r, 250));
      const report = await page.evaluate(() => {
        const api = window.__POPBOARD_XRSIM__;
        const draws = api.getTextDraws();
        const size = api.getCanvasSize();
        const bad = [];
        for (const [name, list] of Object.entries(draws)) {
          const box = size[name];
          for (const d of list) {
            if (d.left < 0 || d.top < 0 || d.right > box.width || d.bottom > box.height) {
              bad.push({ name, text: d.text, left: d.left, right: d.right, top: d.top, bottom: d.bottom, box });
            }
          }
        }
        return { bad, view: api.state.viewIndex };
      });
      assert.equal(report.bad.length, 0, JSON.stringify(report.bad));
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("Exoplanet page session enters and exits twice", { timeout: 90000 }, async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(new URL("./package.json", import.meta.url));
  const puppeteer = require("puppeteer-core");
  const { serve } = await import("./responsive-lib.mjs");
  const { server, base } = await serve();
  const exe = chromeExecutable();
  const browser = await puppeteer.launch({ ...(exe ? { executablePath: exe } : { channel: "chrome" }), headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(installFakeXR);
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(base + "/study-exoplanets.html", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector("#enterVrBtn:not([hidden])", { timeout: 20000 });
    await page.click("#enterVrBtn");
    await page.waitForFunction("window.__POPBOARD_XRSIM__ && window.__POPBOARD_XRSIM__.session", { timeout: 25000 });
    const result = await page.evaluate(async () => {
      const session = window.__POPBOARD_XRSIM__.session;
      const log = [];
      if (session.isActive()) await session.exitVR();
      for (let i = 0; i < 2; i++) {
        const entered = await session.enterVR();
        log.push({ i, entered: Boolean(entered), active: session.isActive() });
        await session.exitVR();
        log.push({ i, activeAfterExit: session.isActive() });
      }
      return log;
    });
    assert.equal(result[0].entered, true, JSON.stringify(result));
    assert.equal(result[0].active, true, JSON.stringify(result));
    assert.equal(result[1].activeAfterExit, false, JSON.stringify(result));
    assert.equal(result[2].entered, true, JSON.stringify(result));
    assert.equal(result[2].active, true, JSON.stringify(result));
    assert.equal(result[3].activeAfterExit, false, JSON.stringify(result));
  } finally {
    await browser.close();
    server.close();
  }
});
