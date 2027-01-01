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
  assert.ok(labels["view-2"].x - (labels["view-1"].x + labels["view-1"].w) >= 16);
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
  assert.match(panels, /Table sizes enlarged\./);
  assert.match(panels, /<< BLUE/);
  assert.doesNotMatch(panels, /<< BLUE \(v < 0\)/);
  assert.equal(L.BOARD_H, 800);
  assert.equal(L.BOARD_FONT, 74);
  const sand = L.layoutConsole({ mode: "sandbox", equationsOpen: false, trueK: true, playing: true, showHZ: true });
  const next = sand.buttons.find((b) => b.id === "next-star");
  assert.ok(next.x + next.w <= sand.width - 32);
  const widths = new Set(sand.buttons.map((b) => b.w));
  const heights = new Set(sand.buttons.map((b) => b.h));
  assert.equal(widths.size, 1);
  assert.equal(heights.size, 1);
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /radius = 1\.20/);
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
  const panels = [-24, 24].map((azDeg) => {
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
    { name: "console", canvasW: 1600, canvasH: 800, worldW: 1.02, paint(ctx) { paintConsole(ctx, { mode: "sandbox", equationsOpen: true, trueK: false, playing: true, showHZ: true, presetId: "hot-jupiter", showNoise: false, incDeg: 90 }, null); } },
    { name: "board", canvasW: 1600, canvasH: 800, worldW: 1.02, paint(ctx) { paintBoard(ctx, { incDeg: 90, kind: "planet" }, derived, samples); } },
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
  assert.equal(sand.buttons.length % 4, 0);
  assert.equal(sand.buttons.length, 20);
});

test("Exoplanet xrsim keeps one owned Exit VR Preview control", () => {
  const vr = pub("exoplanets/vr/exo-vr.js");
  assert.match(vr, /exoVrExitWrap/);
  assert.match(vr, /vr-kit-exit-preview/);
  assert.match(vr, /heroScale = 1\.45/);
  assert.match(vr, /bits\.root\.position\.set\(0, bits\.cy \* \(1 - heroScale\) - 0\.68, bits\.cz \* \(1 - heroScale\) - 0\.36\)/);
});
