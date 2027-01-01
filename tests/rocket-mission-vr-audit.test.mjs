import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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

test("Rocket owned audit files have zero banned dashes", () => {
  const needles = dashNeedles();
  for (const f of [
    "study-rocket-mission.html",
    "rocket-mission/rocket-theme.css",
    "rocket-mission/lander/lander-theme.css",
    "rocket-mission/vr/rocket-vr-entry.js",
    "rocket-mission/vr/rocket-vr.js",
    "rocket-mission/vr/rocket-vr-panels.js",
    "rocket-mission/vr/rocket-vr-text-meter.js",
  ]) {
    const text = pub(f);
    for (const n of needles) assert.equal(text.includes(n), false, f);
  }
});

test("Rocket VR Preview launcher hides while xrsim is active", () => {
  const entry = pub("rocket-mission/vr/rocket-vr-entry.js");
  assert.match(entry, /if \(xrsim\) \{[\s\S]*btn\.hidden = true/);
  assert.doesNotMatch(entry, /btn\.textContent = "VR Preview"/);
  assert.match(pub("rocket-mission/vr/rocket-vr.js"), /Exit VR Preview/);
});

test("Rocket launch pad and telemetry panel keep clearance from the nosecone", () => {
  const vr = pub("rocket-mission/vr/rocket-vr.js");
  assert.match(vr, /dioramaRoot\.position\.set\(0\.30, eyeY - 0\.50, -1\.62\)/);
  assert.match(vr, /rig\.add\(dioramaRoot\)/);
  assert.match(vr, /PANEL_AZ_DEG/);
  assert.match(vr, /PANEL_RADIUS/);
  assert.match(vr, /panelY = eye\.y - 0\.15/);
  assert.match(vr, /createRocketTelemetryPanel/);
  assert.match(vr, /mesh\.rotation\.set\(0, Math\.atan2\(dx, dz\), 0\)/);
  assert.match(vr, /rig\.add\(telemetryPanel\.mesh\)/);
  const panels = pub("rocket-mission/vr/rocket-vr-panels.js");
  assert.match(panels, /TELEMETRY_FONT = 80/);
  assert.match(panels, /CONSOLE_FONT = 76/);
  assert.match(panels, /MIN_TEXT = 56/);
  assert.match(panels, /VALUE_CAP = 0\.42/);
  assert.match(panels, /PANEL_RADIUS = 1\.36/);
  assert.match(panels, /PANEL_AZ_DEG = 28/);
  assert.doesNotMatch(vr, /telemetryPanel\.mesh\.position\.set\(0, 1\.54, -1\.82\)/);
  assert.match(vr, /getPanelFacing/);
});

test("Rocket panel normals face the eye within 5 degrees", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const eye = { x: 0.18, y: 1.50, z: 0.72 };
  const panelY = eye.y - 0.15;
  const radius = 1.20;
  for (const azDeg of [-28, 28]) {
    const az = (azDeg * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.370));
    mesh.position.set(eye.x + radius * Math.sin(az), panelY, eye.z - radius * Math.cos(az));
    const dx = eye.x - mesh.position.x;
    const dz = eye.z - mesh.position.z;
    mesh.rotation.set(0, Math.atan2(dx, dz), 0);
    mesh.updateMatrixWorld(true);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));
    const toEye = new THREE.Vector3(eye.x - mesh.position.x, 0, eye.z - mesh.position.z).normalize();
    const flat = new THREE.Vector3(normal.x, 0, normal.z).normalize();
    const angleDeg = Math.acos(Math.min(1, Math.max(-1, flat.dot(toEye)))) * 180 / Math.PI;
    assert.ok(angleDeg <= 5, "panel normal " + angleDeg);
    assert.equal(mesh.position.y, panelY);
  }
});

function makeMockCtx(canvas) {
  return {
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
}

test("Rocket runtime fillText meter keeps each panel at 56 effective px or more", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") return {};
      const canvas = { width: 0, height: 0, getContext() { return makeMockCtx(canvas); } };
      return canvas;
    },
  };
  const panels = await import("../public/rocket-mission/vr/rocket-vr-panels.js");
  const meter = await import("../public/rocket-mission/vr/rocket-vr-text-meter.js");
  const telemetry = panels.createRocketTelemetryPanel(THREE);
  telemetry.setTitle("Mission Telemetry");
  telemetry.setReadouts([
    { label: "Thrust F = mdot * ve", value: "900 kN" },
    { label: "Weight m * g0", value: "588 kN" },
    { label: "TWR", value: "1.53 [OK] Lifts off" },
    { label: "Note", value: "Rocket not to scale." },
  ]);
  telemetry.render();
  const consolePanel = panels.createRocketConsolePanel(THREE, [
    { id: "mode_next", label: "Mode: equation" },
    { id: "mode_hohmann", label: "To Mars" },
    { id: "mode_lander", label: "Mars Lander" },
    { id: "play_pause", label: "Pause" },
    { id: "param_down", label: "Param -" },
    { id: "param_up", label: "Param +" },
    { id: "viewpoint", label: "Viewpoint" },
    { id: "self_check", label: "Got It" },
  ]);
  consolePanel.render();
  for (const [name, panel] of [["telemetry", telemetry], ["console", consolePanel]]) {
    const report = meter.panelEffectiveReport(THREE, panel);
    assert.ok(report.draws > 0, name + " drew labels");
    assert.ok(report.minEffectivePx >= 56, name + " min effective " + report.minEffectivePx);
  }
  assert.match(pub("rocket-mission/vr/rocket-vr.js"), /getEffectiveText/);
  assert.match(pub("rocket-mission/vr/rocket-vr-panels.js"), /instrumentFillText/);
});

test("Rocket fillText widths fit each cell and panel text boxes do not overlap", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") return {};
      const canvas = { width: 0, height: 0, getContext() { return makeMockCtx(canvas); } };
      return canvas;
    },
  };
  const panels = await import("../public/rocket-mission/vr/rocket-vr-panels.js");
  const meter = await import("../public/rocket-mission/vr/rocket-vr-text-meter.js");
  const telemetry = panels.createRocketTelemetryPanel(THREE);
  telemetry.setTitle("Thrust & Newton's 3rd Law");
  telemetry.setReadouts([
    { id: "force", label: "Thrust", value: "900 kN" },
    { id: "weight", label: "Weight", value: "588 kN" },
    { id: "twr", label: "TWR", value: "1.53 lifts" },
    { id: "scale", label: "Note", value: "Rocket not to scale." },
  ]);
  telemetry.render();
  const consolePanel = panels.createRocketConsolePanel(THREE, [
    { id: "mode_next", label: "equation" },
    { id: "mode_hohmann", label: "To Mars" },
    { id: "mode_lander", label: "Mars Lander" },
    { id: "play_pause", label: "Pause" },
    { id: "param_down", label: "Param -" },
    { id: "param_up", label: "Param +" },
    { id: "viewpoint", label: "Viewpoint" },
    { id: "self_check", label: "Got It" },
  ]);
  consolePanel.render();
  for (const [name, panel] of [["telemetry", telemetry], ["console", consolePanel]]) {
    const report = meter.panelTextLayoutReport(panel.ctx);
    assert.equal(report.missingCell.length, 0, name + " missing cell " + report.missingCell.join(", "));
    assert.equal(report.overflow.length, 0, name + " overflow " + report.overflow.join(", "));
    assert.equal(report.overlaps.length, 0, name + " overlap " + JSON.stringify(report.overlaps));
  }
});

test("Rocket xrsim keeps one owned Exit VR Preview control", () => {
  const vr = pub("rocket-mission/vr/rocket-vr.js");
  assert.match(vr, /rmVrExitWrap/);
  assert.match(vr, /vr-kit-exit-preview/);
  assert.match(vr, /nextMode === "mars-lander" \? "Lander" : nextMode/);
});

test("Rocket console Exit VR uses the kit exit API and Vermillion paint", () => {
  const vr = pub("rocket-mission/vr/rocket-vr.js");
  const panels = pub("rocket-mission/vr/rocket-vr-panels.js");
  assert.match(vr, /id: "exit_vr", label: "Exit VR"/);
  assert.match(vr, /sessionController\.exitVR/);
  assert.match(panels, /#2A1B18/);
  assert.match(panels, /#D55E00/);
  assert.match(panels, /#F4EFE6/);
});

test("Rocket button hits stay at least 112 px at the standard panel scale", async () => {
  const panels = await import("../public/rocket-mission/vr/rocket-vr-panels.js");
  assert.ok(panels.MIN_HIT >= 112);
  assert.ok(panels.buttonStdPx(panels.MIN_HIT) >= 112);
});

test("Rocket portrait preview keeps both panels inside 1832 by 1920", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const panels = await import("../public/rocket-mission/vr/rocket-vr-panels.js");
  const eye = new THREE.Vector3(0.18, 1.50, 0.72);
  const panelY = eye.y - 0.15;
  const radius = 1.20;
  const camera = new THREE.PerspectiveCamera(104, 1832 / 1920, 0.05, 60);
  camera.position.copy(eye);
  camera.lookAt(0.16, 1.15, -0.95);
  camera.updateMatrixWorld(true);
  const specs = [
    { az: -28, w: panels.TELEMETRY_WORLD_W, h: panels.TELEMETRY_WORLD_W * (panels.TELEMETRY_H / panels.TELEMETRY_W) },
    { az: 28, w: panels.CONSOLE_WORLD_W, h: panels.CONSOLE_WORLD_W * (panels.CONSOLE_H / panels.CONSOLE_W) },
  ];
  for (const spec of specs) {
    const az = (spec.az * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h));
    mesh.position.set(eye.x + panels.PANEL_RADIUS * Math.sin(az), panelY, eye.z - panels.PANEL_RADIUS * Math.cos(az));
    mesh.rotation.set(0, Math.atan2(eye.x - mesh.position.x, eye.z - mesh.position.z), 0);
    mesh.updateMatrixWorld(true);
    const hw = spec.w / 2;
    const hh = spec.h / 2;
    for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      const v = new THREE.Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld).project(camera);
      assert.ok(v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1, "panel corner " + v.x + "," + v.y);
    }
  }
});

test("Rocket VRInput still receives the moving rig", () => {
  assert.match(pub("rocket-mission/vr/rocket-vr.js"), /new VRInput\(THREE, renderer, rig,/);
});

test("Rocket 2D Reset label remains available", () => {
  assert.match(pub("rocket-mission/rocket-ui.js"), /\["reset", "Reset"\]/);
});

test("Rocket kit select and thumbstick use the kit argument lists", () => {
  const vr = pub("rocket-mission/vr/rocket-vr.js");
  assert.match(vr, /onSelectStart: \(index, ray\) => \{ selectFromKit\(index, ray\); \}/);
  assert.match(vr, /onThumbstick: \(index, axes\) =>/);
  assert.doesNotMatch(vr, /ev\.controller/);
});

test("Rocket fillText pairs share a baseline and button labels share one font", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") return {};
      const canvas = { width: 0, height: 0, getContext() { return makeMockCtx(canvas); } };
      return canvas;
    },
  };
  const panels = await import("../public/rocket-mission/vr/rocket-vr-panels.js");
  const telemetry = panels.createRocketTelemetryPanel(THREE);
  telemetry.setTitle("Thrust & Newton's 3rd Law");
  const rows = [
    { id: "force", label: "Thrust", value: "900 kN" },
    { id: "weight", label: "Weight", value: "588 kN" },
    { id: "twr", label: "TWR", value: "1.53 lifts" },
    { id: "scale", label: "Note", value: "Rocket not to scale." },
  ];
  telemetry.setReadouts(rows);
  telemetry.render();
  const draws = telemetry.ctx.__textMeter.draws;
  const fontPx = (draw) => {
    const m = String(draw.font).match(/(\d+(?:\.\d+)?)px/);
    return m ? Number(m[1]) : 0;
  };
  assert.equal(new Set(draws.map(fontPx)).size, 1, "telemetry fonts " + draws.map((d) => d.font).join(" | "));
  for (const draw of draws) assert.equal(draw.drawnPx, fontPx(draw), draw.text);
  for (const row of rows.filter((r) => r.id !== "scale")) {
    const label = draws.find((d) => d.text === row.label);
    const value = draws.find((d) => d.text === row.value);
    assert.ok(label && value, row.label);
    assert.equal(fontPx(label), fontPx(value), row.label + " font");
    assert.equal(label.align, "left", row.label + " align");
    assert.equal(value.align, "right", row.value + " align");
    assert.ok(Math.abs(label.y - value.y) <= 2, row.label + " y " + label.y + " vs " + value.y);
    assert.ok(value.left - label.right >= 24, row.label + " gap " + (value.left - label.right));
  }
  const buttons = [
    { id: "mode_next", label: "equation" },
    { id: "mode_hohmann", label: "To Mars" },
    { id: "mode_lander", label: "Mars Lander" },
    { id: "play_pause", label: "Pause" },
    { id: "param_down", label: "Param -" },
    { id: "param_up", label: "Param +" },
    { id: "viewpoint", label: "Viewpoint" },
    { id: "self_check", label: "Got It" },
    { id: "exit_vr", label: "Exit VR" },
  ];
  const consolePanel = panels.createRocketConsolePanel(THREE, buttons);
  consolePanel.render();
  const consoleDraws = consolePanel.ctx.__textMeter.draws;
  assert.equal(new Set(consoleDraws.map(fontPx)).size, 1, "console fonts " + consoleDraws.map((d) => d.font).join(" | "));
  for (const draw of consoleDraws) assert.equal(draw.drawnPx, fontPx(draw), draw.text);
});

test("Rocket panel world bounds stay clear of the rocket bounds", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const panels = await import("../public/rocket-mission/vr/rocket-vr-panels.js");
  const eye = new THREE.Vector3(0.18, 1.50, 0.72);
  const panelY = eye.y - 0.15;
  const subject = new THREE.Box3(new THREE.Vector3(-0.16, 0.72, -1.60), new THREE.Vector3(0.48, 1.82, -0.96));
  const specs = [
    { az: -panels.PANEL_AZ_DEG, w: panels.TELEMETRY_WORLD_W, h: panels.TELEMETRY_WORLD_W * (panels.TELEMETRY_H / panels.TELEMETRY_W) },
    { az: panels.PANEL_AZ_DEG, w: panels.CONSOLE_WORLD_W, h: panels.CONSOLE_WORLD_W * (panels.CONSOLE_H / panels.CONSOLE_W) },
  ];
  for (const spec of specs) {
    const az = (spec.az * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(spec.w, spec.h));
    mesh.position.set(eye.x + panels.PANEL_RADIUS * Math.sin(az), panelY, eye.z - panels.PANEL_RADIUS * Math.cos(az));
    mesh.rotation.set(0, Math.atan2(eye.x - mesh.position.x, eye.z - mesh.position.z), 0);
    mesh.updateMatrixWorld(true);
    const panel = new THREE.Box3().setFromObject(mesh);
    assert.equal(panel.intersectsBox(subject), false, "panel az " + spec.az);
  }
});

test("Rocket mocked immersive session fires kit select at Exit VR and Pause", { timeout: 60000 }, async () => {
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
    await page.goto(base + "/study-rocket-mission.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction("window.__rmVR && window.__rmVR.ready && window.__rmVR.selectFromKit", { timeout: 25000 });
    await page.evaluate(() => { window.__POPBOARD_VR_TEST__ = true; window.__VR_EXIT_COUNT__ = 0; });
    const before = await page.evaluate(() => window.__rmVR.getState().paused);
    const result = await page.evaluate(async () => {
      const THREE = await import("/vendor/three/three.module.min.js");
      const { VRInput } = await import("/shared/vr-kit/input.js");
      const api = window.__rmVR;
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
      new VRInput(THREE, renderer, scene, { onSelectStart: (i, ray) => api.selectFromKit(i, ray) });
      function fire(id) {
        const aim = api.getButtonAim(id);
        const origin = new THREE.Vector3().fromArray(aim.origin);
        const target = new THREE.Vector3().fromArray(aim.target);
        const matrix = new THREE.Matrix4();
        matrix.lookAt(origin, target, new THREE.Vector3(0, 1, 0));
        matrix.setPosition(origin);
        controllers[0].matrixWorld.copy(matrix);
        controllers[0].dispatch("selectstart");
      }
      fire("play_pause");
      const pausedAfter = api.getState().paused;
      fire("exit_vr");
      return { pausedAfter, exitCount: window.__VR_EXIT_COUNT__ || 0 };
    });
    assert.equal(result.pausedAfter, !before);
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

test("Rocket viewpoint controls call nextViewpoint", () => {
  const vr = pub("rocket-mission/vr/rocket-vr.js");
  assert.equal(vr.includes("comfort.cycleViewpoint"), false);
  assert.match(vr, /comfort\.nextViewpoint\(\)/);
  assert.match(vr, /cycleViewpoint: \(\) => comfort\.nextViewpoint\(\)/);
});

test("Rocket fillText boxes stay inside each canvas in every mode and view", { timeout: 120000 }, async () => {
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
    await page.goto(base + "/study-rocket-mission.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction("window.__rmVR && window.__rmVR.getCanvasSize", { timeout: 25000 });
    const modes = ["thrust", "equation", "staging", "launch", "orbits", "hohmann", "sandbox", "mars-lander"];
    for (const mode of modes) {
      await page.evaluate((m) => window.__rmVR.setMode(m), mode);
      if (mode === "hohmann") {
        for (const target of ["target_venus", "target_mars", "target_jupiter"]) {
          await page.evaluate((id) => window.__rmVR.pressButton(id), target);
          await new Promise((r) => setTimeout(r, 200));
        }
      }
      for (let view = 0; view < 3; view++) {
        if (view) await page.evaluate(() => window.__rmVR.cycleViewpoint());
        await new Promise((r) => setTimeout(r, 200));
        const bad = await page.evaluate(() => {
          const api = window.__rmVR;
          const draws = api.getTextDraws();
          const size = api.getCanvasSize();
          const out = [];
          for (const [name, list] of Object.entries(draws)) {
            const box = size[name];
            for (const d of list) {
              if (d.left < 0 || d.top < 0 || d.right > box.width || d.bottom > box.height) {
                out.push({ name, text: d.text, left: d.left, right: d.right, top: d.top, bottom: d.bottom, box });
              }
            }
          }
          return out;
        });
        assert.equal(bad.length, 0, mode + " view " + view + " " + JSON.stringify(bad));
      }
    }
  } finally {
    await browser.close();
    server.close();
  }
});

test("Rocket page session enters and exits twice", { timeout: 90000 }, async () => {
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
    await page.goto(base + "/study-rocket-mission.html", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForSelector(".vr-kit-btn:not([hidden])", { timeout: 20000 });
    await page.click(".vr-kit-btn");
    await page.waitForFunction("window.__rmVR && window.__rmVR.sessionController && window.__rmVR.getCanvasSize", { timeout: 25000 });
    const result = await page.evaluate(async () => {
      const session = window.__rmVR.sessionController;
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
