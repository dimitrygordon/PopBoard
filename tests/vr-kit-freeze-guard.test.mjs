// Regression tests for the Quest 3S freeze fixes in public/shared/vr-kit/.
import test from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/vendor/three/three.module.min.js";
import {
  createVRPanel,
  MAX_CANVAS_WIDTH,
  MAX_CANVAS_HEIGHT,
  VRInput,
  updateHandJointSpheres,
  createVRSession,
  guardAnimationLoop,
  installGuardedAnimationLoop,
} from "../public/shared/vr-kit/index.js";

function makeMockCanvas(w = 1024, h = 768) {
  let fillCalls = 0;
  let measureCalls = 0;
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "middle",
    clearRect() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    bezierCurveTo() {},
    closePath() {},
    fill() { fillCalls++; },
    stroke() {},
    fillRect() {},
    fillText() { fillCalls++; },
    save() {},
    restore() {},
    translate() {},
    scale() {},
    measureText(str) {
      measureCalls++;
      const m = /(\d+)px/.exec(this.font);
      const px = m ? Number(m[1]) : 56;
      return { width: String(str).length * px * 0.56 };
    },
  };
  return {
    width: w,
    height: h,
    getContext: () => ctx,
    get stats() { return { fillCalls, measureCalls }; },
    resetStats() { fillCalls = 0; measureCalls = 0; },
  };
}

test("panel: bounds canvas to MAX_CANVAS_WIDTH/HEIGHT and fixes exponential PlaneGeometry scaling", () => {
  const canvas = makeMockCanvas(1024, 768);
  const longWord = "SupercalifragilisticexpialidociousLongWordThatForcesPanelWidthGrowth";
  const manyReadouts = Array.from({ length: 40 }, (_, i) => ({
    id: "r" + i,
    label: "Readout " + i,
    value: "Value " + i + " m/s^2",
  }));

  const panel = createVRPanel({
    title: "Stress Panel",
    width: 1024,
    height: 768,
    worldWidth: 1.0,
    readouts: manyReadouts,
    buttons: [{ id: "b1", label: longWord }],
    canvas,
    THREE,
  });

  assert.ok(panel.canvas.width <= MAX_CANVAS_WIDTH, "canvas width capped at MAX_CANVAS_WIDTH");
  assert.ok(panel.canvas.height <= MAX_CANVAS_HEIGHT, "canvas height capped at MAX_CANVAS_HEIGHT");
  const expectedWorldW = 1.0 * (panel.canvas.width / 1024);
  const expectedWorldH = 1.0 * (panel.canvas.height / 1024);
  assert.ok(Math.abs(panel.mesh.geometry.parameters.width - expectedWorldW) < 1e-6);
  assert.ok(Math.abs(panel.mesh.geometry.parameters.height - expectedWorldH) < 1e-6);

  // Trigger another resize on height and confirm world width does NOT multiply exponentially.
  const panel2 = createVRPanel({
    title: "Growth Check",
    width: 1024,
    height: 512,
    worldWidth: 1.0,
    buttons: [{ id: "b1", label: "WideUnbreakableToken123456789012345" }],
    canvas: makeMockCanvas(1024, 512),
    THREE,
  });
  const wAfterFirst = panel2.mesh.geometry.parameters.width;
  panel2.setReadouts(Array.from({ length: 12 }, (_, i) => ({ id: "x" + i, label: "Row " + i, value: "1.23" })));
  const wAfterSecond = panel2.mesh.geometry.parameters.width;
  assert.ok(Math.abs(wAfterSecond - wAfterFirst) < 1e-6, "world width must not grow exponentially on subsequent height resizes");
  panel.dispose();
  panel2.dispose();
});

test("panel: skips layout and GPU upload when setters receive unchanged values or panel is clean", () => {
  const canvas = makeMockCanvas(1024, 768);
  const panel = createVRPanel({
    title: "Telemetry",
    readouts: [{ id: "v", label: "Speed", value: "2.40 m/s" }],
    buttons: [{ id: "go", label: "Go", active: false }],
    canvas,
    THREE,
  });

  const first = panel.render();
  assert.equal(first.rendered, true);
  assert.equal(panel.dirty, false);

  canvas.resetStats();
  const second = panel.render();
  assert.equal(second.rendered, false, "clean panel skips redraw and texture upload");
  assert.equal(canvas.stats.fillCalls, 0);
  assert.equal(canvas.stats.measureCalls, 0);

  // Identical setters keep panel clean.
  panel.setTitle("Telemetry");
  panel.setReadouts([{ id: "v", label: "Speed", value: "2.40 m/s" }]);
  panel.setButtons([{ id: "go", label: "Go", active: false }]);
  panel.setButtonState("go", { active: false });
  assert.equal(panel.dirty, false);
  assert.equal(panel.render().rendered, false);
  assert.equal(canvas.stats.measureCalls, 0);

  // Changing active state marks dirty without re-measuring text.
  panel.setButtonState("go", { active: true });
  assert.equal(panel.dirty, true);
  assert.equal(panel.render().rendered, true);
  assert.equal(canvas.stats.measureCalls, 0, "button state toggle does not re-measure text");

  // Force render still works when explicitly requested.
  assert.equal(panel.render({ force: true }).rendered, true);
  panel.dispose();
});

test("input: caches rig resolution across frames, reuses ray vectors, and disposes reticle", () => {
  const scene = new THREE.Scene();
  for (let i = 0; i < 50; i++) scene.add(new THREE.Group());
  scene.add(new THREE.PerspectiveCamera());

  let traverseCalls = 0;
  const origTraverse = scene.traverse.bind(scene);
  scene.traverse = (fn) => {
    traverseCalls++;
    return origTraverse(fn);
  };

  const controllers = [new THREE.Group(), new THREE.Group()];
  const grips = [new THREE.Group(), new THREE.Group()];
  const hands = [new THREE.Group(), new THREE.Group()];
  const renderer = {
    xr: {
      getController: (i) => controllers[i],
      getControllerGrip: (i) => grips[i],
      getHand: (i) => hands[i],
    },
    setAnimationLoop() {},
  };

  const input = new VRInput(THREE, renderer, scene, {});
  const afterInit = traverseCalls;
  for (let f = 0; f < 500; f++) {
    input.update(1 / 72);
  }
  assert.equal(traverseCalls, afterInit, "steady-state update() performs zero scene traversals");

  // rayOf reuses scratch vectors.
  const r1 = input.rayOf(0);
  const r2 = input.rayOf(0);
  assert.strictEqual(r1.origin, r2.origin);
  assert.strictEqual(r1.dir, r2.dir);

  // updateHandJointSpheres fast-exits when no joints are visible.
  const joints = input.ctrl[0].joints;
  assert.equal(updateHandJointSpheres(THREE, joints, { joints: {} }), 0);

  // dispose disposes reticle dot & ring geometries and materials.
  const st0 = input.ctrl[0];
  let disposed = 0;
  for (const part of [st0.reticleDot, st0.reticleRing]) {
    const origG = part.geometry.dispose.bind(part.geometry);
    const origM = part.material.dispose.bind(part.material);
    part.geometry.dispose = () => { disposed++; origG(); };
    part.material.dispose = () => { disposed++; origM(); };
  }
  input.dispose();
  assert.equal(disposed, 4, "reticle dot and ring geometry/material are disposed");
});

test("session: guarded animation loop catches errors, logs once, and keeps frames running", () => {
  let scheduledCb = null;
  const renderer = {
    xr: { enabled: false },
    setAnimationLoop(cb) { scheduledCb = cb; },
  };

  const errors = [];
  const origErr = console.error;
  let consoleErrCalls = 0;
  console.error = () => { consoleErrCalls++; };

  try {
    installGuardedAnimationLoop(renderer, {
      label: "test-sim",
      onError: (e, info) => errors.push({ msg: e.message, info }),
    });

    let ran = 0;
    renderer.setAnimationLoop((t) => {
      ran++;
      if (ran === 2 || ran === 3) throw new Error("boom");
    });

    // Simulate Three.js WebGLAnimation: callback runs BEFORE next requestAnimationFrame.
    let nextRafScheduled = 0;
    for (let i = 0; i < 6; i++) {
      scheduledCb(i * 16, null);
      nextRafScheduled++;
    }

    assert.equal(ran, 6, "loop keeps executing after thrown errors");
    assert.equal(nextRafScheduled, 6, "RAF scheduling is never aborted");
    assert.equal(errors.length, 2);
    assert.equal(consoleErrCalls, 1, "identical error message is logged only once");
  } finally {
    console.error = origErr;
  }
});

test("session: handles webglcontextlost/restored and XR visibilitychange cleanly", async () => {
  const domListeners = new Map();
  const sessionListeners = new Map();
  let ended = false;

  const mockSession = {
    visibilityState: "visible",
    addEventListener(type, fn) { sessionListeners.set(type, fn); },
    removeEventListener(type, fn) { if (sessionListeners.get(type) === fn) sessionListeners.delete(type); },
    async end() {
      ended = true;
      const fn = sessionListeners.get("end");
      if (fn) fn();
    },
  };

  const renderer = {
    domElement: {
      addEventListener(type, fn) { domListeners.set(type, fn); },
      removeEventListener(type, fn) { if (domListeners.get(type) === fn) domListeners.delete(type); },
    },
    xr: {
      enabled: false,
      setReferenceSpaceType() {},
      setFramebufferScaleFactor() {},
      setFoveation() {},
      async setSession() {},
    },
    setAnimationLoop() {},
  };

  const nav = {
    xr: {
      async isSessionSupported() { return true; },
      async requestSession() { return mockSession; },
    },
  };

  const visEvents = [];
  let lostCount = 0;
  let restoredCount = 0;
  const sc = createVRSession({
    renderer,
    nav,
    onVisibilityChange: (v) => visEvents.push(v),
    onContextLost: () => lostCount++,
    onContextRestored: () => restoredCount++,
  });

  await sc.enterVR();
  assert.equal(sc.isActive(), true);
  assert.equal(sc.getVisibilityState(), "visible");

  mockSession.visibilityState = "visible-blurred";
  sessionListeners.get("visibilitychange")();
  assert.equal(sc.getVisibilityState(), "visible-blurred");
  assert.deepEqual(visEvents, ["visible-blurred"]);

  let prevented = false;
  domListeners.get("webglcontextlost")({ preventDefault() { prevented = true; } });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(prevented, true, "webglcontextlost calls preventDefault()");
  assert.equal(sc.isContextLost(), true);
  assert.equal(lostCount, 1);
  assert.equal(ended, true, "active XR session ends cleanly on context loss");
  assert.equal(sc.isActive(), false);
  assert.equal(sessionListeners.has("visibilitychange"), false, "visibilitychange listener removed on cleanup");

  domListeners.get("webglcontextrestored")({});
  assert.equal(sc.isContextLost(), false);
  assert.equal(restoredCount, 1);

  await sc.dispose();
  assert.equal(domListeners.size, 0, "DOM context listeners removed on dispose");
});
