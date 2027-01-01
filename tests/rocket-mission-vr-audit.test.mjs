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
  assert.match(vr, /dioramaRoot\.position\.set\(0\.16, eyeY - 0\.50, -1\.28\)/);
  assert.match(vr, /leftAz = \(-24 \* Math\.PI\) \/ 180/);
  assert.match(vr, /radius = 1\.20/);
  assert.match(vr, /panelY = eye\.y - 0\.15/);
  assert.match(vr, /createRocketTelemetryPanel/);
  assert.match(vr, /mesh\.rotation\.set\(0, Math\.atan2\(dx, dz\), 0\)/);
  assert.match(vr, /rig\.add\(telemetryPanel\.mesh\)/);
  const panels = pub("rocket-mission/vr/rocket-vr-panels.js");
  assert.match(panels, /TELEMETRY_FONT = 88/);
  assert.match(panels, /CONSOLE_FONT = 76/);
  assert.match(panels, /MIN_TEXT = 56/);
  assert.match(panels, /VALUE_CAP = 0\.46/);
  assert.doesNotMatch(vr, /telemetryPanel\.mesh\.position\.set\(0, 1\.54, -1\.82\)/);
  assert.match(vr, /getPanelFacing/);
});

test("Rocket panel normals face the eye within 5 degrees", async () => {
  const THREE = await import("../public/vendor/three/three.module.min.js");
  const eye = { x: 0.18, y: 1.50, z: 0.72 };
  const panelY = eye.y - 0.15;
  const radius = 1.20;
  for (const azDeg of [-24, 24]) {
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

test("Rocket VRInput still receives the moving rig", () => {
  assert.match(pub("rocket-mission/vr/rocket-vr.js"), /new VRInput\(THREE, renderer, rig,/);
});

test("Rocket 2D Reset label remains available", () => {
  assert.match(pub("rocket-mission/rocket-ui.js"), /\["reset", "Reset"\]/);
});
