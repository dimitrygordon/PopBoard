// Controller select for Waves and Gravity Well. Simulates a trigger press against the
// handlers in wv-vr.js and gw-main.js, using the real panel hit test and comfort viewpoints.
//   node --test tests/gw-waves-controller.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createVRPanel } from "../public/shared/vr-kit/panel.js";
import { createVRComfort } from "../public/shared/vr-kit/comfort.js";

const read = (n) => readFileSync(new URL("../public/" + n, import.meta.url), "utf8");

function mockCanvas() {
  const ctx = new Proxy({}, {
    get: (_t, k) => {
      if (k === "measureText") return (s) => ({ width: String(s).length * 28 });
      if (k === "canvas") return canvas;
      return () => {};
    },
    set: () => true,
  });
  const canvas = { width: 1024, height: 1080, getContext: () => ctx };
  return canvas;
}

function extractArrow(src, marker) {
  const at = src.indexOf(marker);
  assert.ok(at >= 0, "missing " + marker);
  const start = src.indexOf("=>", at);
  assert.ok(start >= 0);
  let i = start + 2;
  while (src[i] === " ") i++;
  if (src[i] !== "{") {
    const end = src.indexOf(",", i);
    return src.slice(i, end).trim();
  }
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth++;
    else if (src[j] === "}") {
      depth--;
      if (depth === 0) return src.slice(i, j + 1);
    }
  }
  throw new Error("unclosed handler " + marker);
}

test("Waves controller select uses hitTestUV and presses the console button", () => {
  const src = read("waves/vr/wv-vr.js");
  assert.equal(src.includes("consolePanel.hitTest("), false, "hitTest is not a panel method");
  assert.match(src, /consolePanel\.hitTestUV\(/);
  assert.equal(src.includes("comfort.cycleViewpoint"), false);
  assert.match(src, /comfort\.nextViewpoint\(/);
  assert.match(src, /consolePanel\.mesh\.position\.set\(1\.16,/);

  const panel = createVRPanel({
    canvas: mockCanvas(),
    title: "Waves & Interference",
    width: 1024,
    height: 1080,
    worldWidth: 0.86,
    fontPx: 56,
    buttonHeight: 112,
    columns: 2,
    buttons: [
      { id: "mode_sandbox", label: "Sandbox" },
      { id: "exit_vr", label: "Exit VR", colSpan: 2, variant: "danger" },
    ],
  });
  assert.equal(typeof panel.hitTest, "undefined");
  assert.equal(typeof panel.hitTestUV, "function");
  const layout = panel.getLayout();
  const exit = layout.buttons.find((b) => b.id === "exit_vr");
  assert.ok(exit, "Exit VR is laid out");
  const u = (exit.x + exit.width / 2) / 1024;
  const v = 1 - (exit.y + exit.height / 2) / panel.height;
  const hit = panel.hitTestUV(u, v);
  assert.equal(hit && hit.id, "exit_vr");

  const pressed = [];
  const body = extractArrow(src, "onSelectStart:");
  const onSelectStart = new Function("vrInput", "consolePanel", "handleAction", "return (_index, ray) => " + body)(
    { hitTest: () => [{ uv: { x: u, y: v } }] },
    panel,
    (id) => pressed.push(id),
  );
  onSelectStart(0, { origin: {}, dir: {} });
  assert.deepEqual(pressed, ["exit_vr"]);
});

test("Waves viewpoint buttons call nextViewpoint", () => {
  const comfort = createVRComfort({
    viewpoints: [
      { id: "oblique", position: [0, 0, 0], yawDeg: 0 },
      { id: "front", position: [0, 0, 0], yawDeg: 20 },
    ],
    initialViewpointId: "oblique",
  });
  assert.equal(typeof comfort.cycleViewpoint, "undefined");
  assert.equal(comfort.getViewpoint().id, "oblique");
  comfort.nextViewpoint();
  assert.equal(comfort.getViewpoint().id, "front");
});

test("Gravity Well controller select presses a panel button, and release and scrub are wired", () => {
  const src = read("gravity-well/gw-main.js");
  const optsAt = src.indexOf("new XRInput(");
  assert.ok(optsAt >= 0);
  const opts = src.slice(optsAt, src.indexOf("}) : null;", optsAt));
  assert.match(opts, /onSelectEnd:\s*\(i\)\s*=>\s*xrRelease\(i\)/);
  assert.match(opts, /onScrubHours:\s*\(\)\s*=>\s*\{\}/);
  assert.equal(/\/\/[^\n]*onSelectEnd/.test(opts), false, "onSelectEnd must not be commented out");

  const panel = createVRPanel({
    canvas: mockCanvas(),
    title: "Launch Controls",
    width: 1024,
    height: 620,
    worldWidth: 0.86,
    fontPx: 56,
    buttonHeight: 112,
    columns: 2,
    buttons: [
      { id: "launch", label: "Launch Marble", colSpan: 2 },
      { id: "exit", label: "Exit VR", variant: "danger" },
    ],
  });
  const layout = panel.getLayout();
  const exit = layout.buttons.find((b) => b.id === "exit");
  assert.ok(exit);
  const u = (exit.x + exit.width / 2) / 1024;
  const v = 1 - (exit.y + exit.height / 2) / panel.height;
  assert.equal(panel.hitTestUV(u, v).id, "exit");

  const pressed = [];
  const grabbed = [];
  const released = [];
  class Raycaster {
    constructor(origin, dir) { this.origin = origin; this.dir = dir; }
    intersectObject() { return [{ uv: { x: u, y: v } }]; }
  }
  const body = extractArrow(opts, "onSelectStart:");
  const onSelectStart = new Function(
    "mpLayer", "mpRay", "gwVrRig", "vrCtrl", "THREE", "handleVrButton", "xrGrab",
    "return (i, r) => " + body,
  )(
    null,
    null,
    { visible: true },
    { mesh: {}, hitTestUV: (uu, vv) => panel.hitTestUV(uu, vv) },
    { Raycaster },
    (id) => { pressed.push(id); return true; },
    (i) => grabbed.push(i),
  );
  onSelectStart(0, { origin: { x: 0, y: 1, z: 0 }, dir: { x: 0, y: 0, z: -1 } });
  assert.deepEqual(pressed, ["exit"]);
  assert.deepEqual(grabbed, [], "a panel press does not also grab");

  const endBody = extractArrow(opts, "onSelectEnd:");
  const onSelectEnd = new Function("xrRelease", "return (i) => " + endBody)((i) => released.push(i));
  onSelectEnd(1);
  assert.deepEqual(released, [1]);

  const scrubBody = extractArrow(opts, "onScrubHours:");
  const onScrubHours = new Function("return (dh) => " + scrubBody)();
  assert.doesNotThrow(() => onScrubHours(0.2));
});
