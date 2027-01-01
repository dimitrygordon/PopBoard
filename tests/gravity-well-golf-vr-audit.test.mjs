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

test("Gravity Well Golf owned audit files have zero banned dashes", () => {
  const needles = dashNeedles();
  for (const f of [
    "study-gravity-well-golf.html",
    "gravity-well-golf/gravity-well-golf-theme.css",
    "gravity-well-golf/gwg-ui.js",
    "gravity-well-golf/vr/gwg-vr.js",
    "gravity-well-golf/vr/gwg-vr-panels.js",
    "gravity-well-golf/vr/gwg-vr-text-meter.js",
  ]) {
    const text = pub(f);
    for (const n of needles) assert.equal(text.includes(n), false, f);
  }
});

test("Gravity Well Golf hides Enter VR while preview is active", () => {
  const vr = pub("gravity-well-golf/vr/gwg-vr.js");
  assert.match(vr, /if \(enterBtn\) enterBtn\.hidden = true/);
  assert.match(vr, /Exit VR Preview/);
});

test("Gravity Well Golf preview chrome uses 14 px type and 44 px exit height", () => {
  const vr = pub("gravity-well-golf/vr/gwg-vr.js");
  assert.match(vr, /font: "600 14px\/1\.3 system-ui, sans-serif"/);
  assert.match(vr, /font: "700 14px\/1\.2 system-ui, sans-serif"/);
  assert.match(vr, /minHeight: "44px"/);
});

test("Gravity Well Golf caveat prompt is plain language and Reset is labeled", () => {
  assert.match(pub("gravity-well-golf/vr/gwg-vr.js"), /Tap Got It/);
  assert.match(pub("gravity-well-golf/gwg-ui.js"), /Reset ball/);
  assert.match(pub("gravity-well-golf/vr/gwg-vr.js"), /label: "Restart"/);
});

test("Gravity Well Golf VRInput still receives the moving rig", () => {
  assert.match(pub("gravity-well-golf/vr/gwg-vr.js"), /new VRInput\(THREE, renderer, rig,/);
});

test("Gravity Well Golf info panel faces the eye and fits its content", () => {
  const vr = pub("gravity-well-golf/vr/gwg-vr.js");
  const panels = pub("gravity-well-golf/vr/gwg-vr-panels.js");
  assert.match(vr, /PANEL_W/);
  assert.match(vr, /PANEL_H/);
  assert.match(vr, /PANEL_RADIUS/);
  assert.match(vr, /panelY = eye\.y - 0\.15/);
  assert.match(vr, /mesh\.rotation\.set\(0, Math\.atan2\(dx, dz\), 0\)/);
  assert.match(vr, /rig\.add\(infoPanel\.mesh\)/);
  assert.match(panels, /MIN_TEXT = 56/);
  assert.match(panels, /PANEL_FONT = 96/);
  assert.match(panels, /VALUE_CAP = 0\.52/);
  assert.match(panels, /wrapValueLines/);
  assert.match(vr, /getPanelFacing/);
});

test("Gravity Well Golf panel normals face the eye within 5 degrees", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const eye = { x: 0, y: 1.62, z: 0.78 };
  const panelY = eye.y - 0.15;
  const radius = 1.20;
  for (const azDeg of [-26, 26]) {
    const az = (azDeg * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.70, 0.360));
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

test("Gravity Well Golf runtime fillText meter keeps each panel at 56 effective px or more", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") return {};
      const canvas = { width: 0, height: 0, getContext() { return makeMockCtx(canvas); } };
      return canvas;
    },
  };
  const { createGwgPanel } = await import("../public/gravity-well-golf/vr/gwg-vr-panels.js");
  const meter = await import("../public/gravity-well-golf/vr/gwg-vr-text-meter.js");
  const specs = [
    { title: "Hole 1: First putt", buttons: [{ id: "putt", label: "Putt" }, { id: "restart", label: "Restart" }, { id: "prev", label: "Prev Hole" }, { id: "next", label: "Next Hole" }, { id: "view", label: "Viewpoint" }, { id: "mode", label: "Sandbox" }, { id: "caveat", label: "? Model" }, { id: "height", label: "Stand/Sit" }], readouts: [{ label: "Par / Shots", value: "1 / 0" }, { label: "Aim / Power", value: "0 deg / 45%" }, { label: "Pull", value: "Newtonian 1/r^2" }, { label: "Friction", value: "Game friction" }] },
    { title: "About This Model", buttons: [{ id: "predict_yes", label: "Sink: Yes" }, { id: "predict_no", label: "Sink: No" }, { id: "got_it", label: "Got It" }, { id: "getting_there", label: "Getting There" }], readouts: [{ label: "Status", value: "Tap Got It" }, { label: "Analogy", value: "Curved model" }, { label: "Self-Check", value: "none" }] },
  ];
  for (const spec of specs) {
    const panel = createGwgPanel({ THREE, title: spec.title, buttons: spec.buttons.concat([{ id: "exit_vr", label: "Exit VR" }]) });
    panel.setReadouts(spec.readouts);
    panel.render();
    const report = meter.panelEffectiveReport(THREE, panel);
    assert.ok(report.draws > 0, spec.title + " drew labels");
    assert.ok(report.minEffectivePx >= 56, spec.title + " min effective " + report.minEffectivePx);
  }
  assert.match(pub("gravity-well-golf/vr/gwg-vr.js"), /getEffectiveText/);
  assert.match(pub("gravity-well-golf/vr/gwg-vr-panels.js"), /instrumentFillText/);
});

test("Gravity Well Golf fillText widths fit each cell and panel text boxes do not overlap", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") return {};
      const canvas = { width: 0, height: 0, getContext() { return makeMockCtx(canvas); } };
      return canvas;
    },
  };
  const { createGwgPanel } = await import("../public/gravity-well-golf/vr/gwg-vr-panels.js");
  const meter = await import("../public/gravity-well-golf/vr/gwg-vr-text-meter.js");
  const specs = [
    { title: "Hole 1: First putt", buttons: [{ id: "putt", label: "Putt" }, { id: "restart", label: "Restart" }, { id: "prev", label: "Prev Hole" }, { id: "next", label: "Next Hole" }, { id: "view", label: "Viewpoint" }, { id: "mode", label: "Sandbox" }, { id: "caveat", label: "? Model" }, { id: "height", label: "Stand/Sit" }], readouts: [{ label: "Par / Shots", value: "1 / 0" }, { label: "Aim / Power", value: "0 deg / 45%" }, { label: "Pull", value: "Newtonian 1/r^2" }, { label: "Friction", value: "Game friction" }] },
    { title: "About This Model", buttons: [{ id: "predict_yes", label: "Sink: Yes" }, { id: "predict_no", label: "Sink: No" }, { id: "got_it", label: "Got It" }, { id: "getting_there", label: "Getting There" }], readouts: [{ label: "Status", value: "Tap Got It" }, { label: "Analogy", value: "Curved model" }, { label: "Self-Check", value: "none" }] },
  ];
  for (const spec of specs) {
    const panel = createGwgPanel({ THREE, title: spec.title, buttons: spec.buttons.concat([{ id: "exit_vr", label: "Exit VR" }]) });
    panel.setReadouts(spec.readouts);
    panel.render();
    const report = meter.panelTextLayoutReport(panel.ctx);
    assert.equal(report.missingCell.length, 0, spec.title + " missing cell " + report.missingCell.join(", "));
    assert.equal(report.overflow.length, 0, spec.title + " overflow " + report.overflow.join(", "));
    assert.equal(report.overlaps.length, 0, spec.title + " overlap " + JSON.stringify(report.overlaps));
  }
  assert.doesNotMatch(pub("gravity-well-golf/vr/gwg-vr.js"), /statusLine\.slice/);
  assert.match(pub("gravity-well-golf/vr/gwg-vr.js"), /panelY = eye\.y - 0\.15/);
});

test("Gravity Well Golf console Exit VR uses the kit exit API and Vermillion paint", () => {
  const vr = pub("gravity-well-golf/vr/gwg-vr.js");
  const panels = pub("gravity-well-golf/vr/gwg-vr-panels.js");
  assert.match(vr, /id: "exit_vr", label: "Exit VR"/);
  assert.match(vr, /vrSession\.exitVR/);
  assert.match(panels, /#2A1B18/);
  assert.match(panels, /#D55E00/);
  assert.match(panels, /#F4EFE6/);
});

test("Gravity Well Golf button hits stay at least 112 px at the standard panel scale", async () => {
  const panels = await import("../public/gravity-well-golf/vr/gwg-vr-panels.js");
  assert.ok(panels.MIN_HIT >= 112);
  assert.ok(panels.buttonStdPx(panels.MIN_HIT) >= 112);
});

test("Gravity Well Golf portrait preview keeps both panels inside 1832 by 1920", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const panels = await import("../public/gravity-well-golf/vr/gwg-vr-panels.js");
  const eye = new THREE.Vector3(0, 1.62, 0.78);
  const panelY = eye.y - 0.15;
  const radius = 1.20;
  const camera = new THREE.PerspectiveCamera(104, 1832 / 1920, 0.05, 40);
  camera.position.copy(eye);
  camera.lookAt(0, 1.47, -0.95);
  camera.updateMatrixWorld(true);
  const heights = {
    [-26]: panels.PANEL_WORLD_W * (panels.contentHeight(3, 4, false) / panels.PANEL_W),
    26: panels.PANEL_WORLD_W * (panels.contentHeight(4, 8, true) / panels.PANEL_W),
  };
  for (const azDeg of [-26, 26]) {
    const az = (azDeg * Math.PI) / 180;
    const worldH = heights[azDeg];
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(panels.PANEL_WORLD_W, worldH));
    mesh.position.set(eye.x + radius * Math.sin(az), panelY, eye.z - radius * Math.cos(az));
    mesh.rotation.set(0, Math.atan2(eye.x - mesh.position.x, eye.z - mesh.position.z), 0);
    mesh.updateMatrixWorld(true);
    const hw = panels.PANEL_WORLD_W / 2;
    const hh = worldH / 2;
    for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      const v = new THREE.Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld).project(camera);
      assert.ok(v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1, "panel corner " + v.x + "," + v.y);
    }
  }
});

test("Gravity Well Golf kit select and thumbstick use the kit argument lists", () => {
  const vr = pub("gravity-well-golf/vr/gwg-vr.js");
  assert.match(vr, /onSelectStart: \(handIndex, ray\) => \{ selectFromKit\(handIndex, ray\); \}/);
  assert.match(vr, /onThumbstick: \(handIndex, axes\) =>/);
  assert.doesNotMatch(vr, /ev\.controller/);
  assert.doesNotMatch(vr, /onSecondaryPress/);
});

test("Gravity Well Golf fillText pairs share a baseline and button labels share one font", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  globalThis.document = {
    createElement(tag) {
      if (tag !== "canvas") return {};
      const canvas = { width: 0, height: 0, getContext() { return makeMockCtx(canvas); } };
      return canvas;
    },
  };
  const { createGwgPanel } = await import("../public/gravity-well-golf/vr/gwg-vr-panels.js");
  const specs = [
    { title: "Hole 1: First putt", buttons: [{ id: "putt", label: "Putt" }, { id: "restart", label: "Restart" }, { id: "prev", label: "Prev Hole" }, { id: "next", label: "Next Hole" }, { id: "view", label: "Viewpoint" }, { id: "mode", label: "Sandbox" }, { id: "caveat", label: "? Model" }, { id: "height", label: "Stand/Sit" }, { id: "exit_vr", label: "Exit VR" }], readouts: [{ label: "Par / Shots", value: "1 / 0" }, { label: "Aim / Power", value: "0 deg / 45%" }, { label: "Pull", value: "Newtonian 1/r^2" }, { label: "Friction", value: "Game friction" }] },
    { title: "About This Model", buttons: [{ id: "predict_yes", label: "Sink: Yes" }, { id: "predict_no", label: "Sink: No" }, { id: "got_it", label: "Got It" }, { id: "getting_there", label: "Getting There" }], readouts: [{ label: "Status", value: "Tap Got It" }, { label: "Analogy", value: "Curved model" }, { label: "Self-Check", value: "none" }] },
  ];
  for (const spec of specs) {
    const panel = createGwgPanel({ THREE, title: spec.title, buttons: spec.buttons });
    panel.setReadouts(spec.readouts);
    panel.render();
    const draws = panel.ctx.__textMeter.draws;
    const fontPx = (draw) => {
      const m = String(draw.font).match(/(\d+(?:\.\d+)?)px/);
      return m ? Number(m[1]) : 0;
    };
    assert.equal(new Set(draws.map(fontPx)).size, 1, spec.title + " fonts " + draws.map((d) => d.font).join(" | "));
    for (const draw of draws) assert.equal(draw.drawnPx, fontPx(draw), draw.text);
    for (const row of spec.readouts) {
      const label = draws.find((d) => d.text === row.label);
      const value = draws.find((d) => d.text === row.value);
      assert.ok(label && value, spec.title + " " + row.label);
      assert.equal(fontPx(label), fontPx(value), row.label + " font");
      assert.equal(label.align, "left", row.label + " align");
      assert.equal(value.align, "right", row.value + " align");
      assert.ok(Math.abs(label.y - value.y) <= 2, row.label + " y " + label.y + " vs " + value.y);
      assert.ok(value.left - label.right >= 24, row.label + " gap " + (value.left - label.right));
    }
  }
});

test("Gravity Well Golf panel world bounds stay clear of the table bounds", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const panels = await import("../public/gravity-well-golf/vr/gwg-vr-panels.js");
  const eye = new THREE.Vector3(0, 1.62, 0.78);
  const panelY = eye.y - 0.15;
  const subject = new THREE.Box3(new THREE.Vector3(-0.675, 0.70, -1.372), new THREE.Vector3(0.675, 1.28, -0.528));
  const heights = [
    panels.PANEL_WORLD_W * (panels.contentHeight(3, 4, false) / panels.PANEL_W),
    panels.PANEL_WORLD_W * (panels.contentHeight(4, 8, true) / panels.PANEL_W),
  ];
  [-panels.PANEL_AZ_DEG, panels.PANEL_AZ_DEG].forEach((azDeg, i) => {
    const az = (azDeg * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(panels.PANEL_WORLD_W, heights[i]));
    mesh.position.set(eye.x + panels.PANEL_RADIUS * Math.sin(az), panelY, eye.z - panels.PANEL_RADIUS * Math.cos(az));
    mesh.rotation.set(0, Math.atan2(eye.x - mesh.position.x, eye.z - mesh.position.z), 0);
    mesh.updateMatrixWorld(true);
    const panel = new THREE.Box3().setFromObject(mesh);
    assert.equal(panel.intersectsBox(subject), false, "panel az " + azDeg);
  });
});

test("Gravity Well Golf mocked immersive session fires kit select at Exit VR and Sandbox", { timeout: 60000 }, async () => {
  const { createRequire } = await import("node:module");
  const require = createRequire(new URL("./package.json", import.meta.url));
  const puppeteer = require("puppeteer-core");
  const { serve } = await import("./responsive-lib.mjs");
  const exe = process.env.PUPPETEER_EXECUTABLE_PATH || undefined;
  const { server, base } = await serve();
  const browser = await puppeteer.launch({ ...(exe ? { executablePath: exe } : { channel: "chrome" }), headless: true, args: ["--no-sandbox", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"] });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto(base + "/study-gravity-well-golf.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 30000 });
    await page.waitForFunction("window.__gwgVR", { timeout: 25000 });
    await page.evaluate(() => { window.__POPBOARD_VR_TEST__ = true; window.__VR_EXIT_COUNT__ = 0; });
    const before = await page.evaluate(() => window.__gwgVR.snapshot().holeName || window.__gwgVR.state.mode);
    const result = await page.evaluate(async () => {
      const THREE = await import("/vendor/three/three.module.min.js");
      const { VRInput } = await import("/shared/vr-kit/input.js");
      const api = window.__gwgVR;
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
      fire("mode");
      const modeAfter = api.state.mode;
      fire("exit_vr");
      return { modeAfter, exitCount: window.__VR_EXIT_COUNT__ || 0 };
    });
    assert.equal(result.modeAfter, "sandbox");
    assert.equal(result.exitCount, 1);
    assert.ok(before);
  } finally {
    await browser.close();
    server.close();
  }
});
