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
  assert.match(vr, /radius = 1\.20/);
  assert.match(vr, /panelY = eye\.y - 0\.15/);
  assert.match(vr, /mesh\.rotation\.set\(0, Math\.atan2\(dx, dz\), 0\)/);
  assert.match(vr, /rig\.add\(infoPanel\.mesh\)/);
  assert.match(panels, /MIN_TEXT = 56/);
  assert.match(panels, /PANEL_FONT = 108/);
  assert.match(panels, /VALUE_CAP = 0\.58/);
  assert.match(panels, /wrapValueLines/);
  assert.match(vr, /getPanelFacing/);
});

test("Gravity Well Golf panel normals face the eye within 5 degrees", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const eye = { x: 0, y: 1.62, z: 0.78 };
  const panelY = eye.y - 0.15;
  const radius = 1.20;
  for (const azDeg of [-24, 24]) {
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
  for (const azDeg of [-24, 24]) {
    const az = (azDeg * Math.PI) / 180;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(panels.PANEL_WORLD_W, panels.PANEL_WORLD_H));
    mesh.position.set(eye.x + radius * Math.sin(az), panelY, eye.z - radius * Math.cos(az));
    mesh.rotation.set(0, Math.atan2(eye.x - mesh.position.x, eye.z - mesh.position.z), 0);
    mesh.updateMatrixWorld(true);
    const hw = panels.PANEL_WORLD_W / 2;
    const hh = panels.PANEL_WORLD_H / 2;
    for (const [x, y] of [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]]) {
      const v = new THREE.Vector3(x, y, 0).applyMatrix4(mesh.matrixWorld).project(camera);
      assert.ok(v.x >= -1 && v.x <= 1 && v.y >= -1 && v.y <= 1, "panel corner " + v.x + "," + v.y);
    }
  }
});
