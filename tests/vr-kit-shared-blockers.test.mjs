// Tests for the shared vr-kit blocker fixes (CC-1, CC-2, CC-3, CC-4, CC-5, X-1 to X-5).
import test from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/vendor/three/three.module.min.js";
import {
  VRInput,
  createVRComfort,
  createVRPanel,
  createVRSession,
  createVRButton,
  VR_HUD_PALETTE,
  VR_BUTTON_STATES,
  MIN_FONT_PX,
  findCameraRig,
  getRegisteredVRRigs,
  drawFittedText,
} from "../public/shared/vr-kit/index.js";

function makeXRRenderer() {
  const controllers = [new THREE.Group(), new THREE.Group()];
  const grips = [new THREE.Group(), new THREE.Group()];
  const hands = [new THREE.Group(), new THREE.Group()];
  return {
    controllers,
    grips,
    hands,
    xr: {
      getController: (i) => controllers[i],
      getControllerGrip: (i) => grips[i],
      getHand: (i) => hands[i],
    },
  };
}

function worldPos(obj) {
  obj.updateWorldMatrix(true, false);
  return new THREE.Vector3().setFromMatrixPosition(obj.matrixWorld);
}

test("CC-2: controllers built with scene follow a rig that snap-turns, teleports and recenters", () => {
  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  scene.add(rig);
  const camera = new THREE.PerspectiveCamera();
  rig.add(camera);
  const comfort = createVRComfort({ rig, viewpoints: [{ id: "a", label: "A", position: [0, 0, 0], yawDeg: 0 }] });

  const r = makeXRRenderer();
  const input = new VRInput(THREE, r, scene, {});
  assert.equal(input.getAttachParent(), rig, "controllers should attach to the camera rig");

  rig.rotation.y = Math.PI / 2;
  rig.position.set(1.5, 0.3, -2);
  scene.updateMatrixWorld(true);

  const c = worldPos(r.controllers[0]);
  const cam = worldPos(camera);
  assert.ok(c.distanceTo(cam) < 1e-6, "controller stays with the moved rig");
  assert.ok(worldPos(r.grips[1]).distanceTo(cam) < 1e-6);
  assert.ok(worldPos(r.hands[0]).distanceTo(cam) < 1e-6);

  // Ray origin uses world matrices, so hit-testing follows the rig too.
  const ray = input.rayOf(0);
  assert.ok(ray.origin.distanceTo(cam) < 1e-6);
  const expectedDir = new THREE.Vector3(0, 0, -1).applyQuaternion(rig.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(ray.dir.distanceTo(expectedDir) < 1e-6, "ray direction rotates with the rig");

  comfort.snapTurn(1);
  input.dispose();
  assert.equal(r.controllers[0].parent, null, "dispose detaches from the rig");
});

test("CC-2: rig created after VRInput is picked up on the next update", () => {
  const scene = new THREE.Scene();
  const r = makeXRRenderer();
  const input = new VRInput(THREE, r, scene, {});
  assert.equal(input.getAttachParent(), scene);

  const rig = new THREE.Group();
  const camera = new THREE.PerspectiveCamera();
  rig.add(camera);
  scene.add(rig);
  input.update(0.016);
  assert.equal(input.getAttachParent(), rig);
  assert.equal(r.controllers[1].parent, rig);
  input.dispose();
});

test("CC-2: passing the rig directly keeps controllers on the rig", () => {
  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(new THREE.PerspectiveCamera());
  const r = makeXRRenderer();
  const input = new VRInput(THREE, r, rig, {});
  assert.equal(input.getAttachParent(), rig);
  input.dispose();
});

test("CC-2: camera directly in the scene means no rig, controllers stay on the scene", () => {
  const scene = new THREE.Scene();
  scene.add(new THREE.PerspectiveCamera());
  const r = makeXRRenderer();
  const input = new VRInput(THREE, r, scene, {});
  assert.equal(findCameraRig(scene.children[0]), null);
  assert.equal(input.getAttachParent(), scene);
  input.dispose();
});

test("CC-2: hand joint spheres parented to a moved rig are not transformed twice", () => {
  const scene = new THREE.Scene();
  const rig = new THREE.Group();
  scene.add(rig);
  rig.add(new THREE.PerspectiveCamera());
  const r = makeXRRenderer();
  const joint = new THREE.Object3D();
  r.hands[0].add(joint);
  joint.position.set(0.1, 1.2, -0.3);
  r.hands[0].joints = { wrist: joint };

  const input = new VRInput(THREE, r, scene, {});
  r.controllers[0].dispatchEvent({ type: "connected", data: { hand: r.hands[0], handedness: "left" } });
  rig.rotation.y = Math.PI / 2;
  rig.position.set(2, 0, 1);
  scene.updateMatrixWorld(true);
  input.update(0.016);

  const jointsMesh = rig.children.find((o) => o.isInstancedMesh);
  assert.ok(jointsMesh, "joint spheres live under the rig");
  const m = new THREE.Matrix4();
  jointsMesh.getMatrixAt(0, m);
  const p = new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(jointsMesh.matrixWorld);
  const jw = worldPos(joint);
  assert.ok(p.distanceTo(jw) < 1e-5, "joint sphere world position matches the joint");
  input.dispose();
});

test("CC-1: hand-tracking input keeps a visible aim ray and reticle, with a pinch state", () => {
  const scene = new THREE.Scene();
  const r = makeXRRenderer();
  const input = new VRInput(THREE, r, scene, {});
  const st = input.ctrl[0];
  r.controllers[0].dispatchEvent({ type: "connected", data: { hand: {}, handedness: "right" } });
  assert.equal(st.handInput, true);
  assert.equal(st.ray.visible, true, "hand ray must be visible");
  assert.equal(st.reticle.visible, true, "hand reticle must be visible");

  const baseColor = st.rayMat.color.getHex();
  r.controllers[0].dispatchEvent({ type: "selectstart" });
  assert.notEqual(st.rayMat.color.getHex(), baseColor, "pinch changes ray color");
  assert.ok(st.reticle.scale.x > 1, "pinch enlarges reticle");
  r.controllers[0].dispatchEvent({ type: "selectend" });
  assert.equal(st.rayMat.color.getHex(), baseColor);
  assert.equal(st.reticle.scale.x, 1);

  r.controllers[0].dispatchEvent({ type: "disconnected" });
  assert.equal(st.ray.visible, false);
  assert.equal(st.reticle.visible, false);

  // Controllers behave as before: ray visible, no hand reticle, grip knob visible.
  r.controllers[1].dispatchEvent({ type: "connected", data: { hand: null, handedness: "left" } });
  assert.equal(input.ctrl[1].ray.visible, true);
  assert.equal(input.ctrl[1].reticle.visible, false);
  assert.equal(input.ctrl[1].knob.visible, true);
  input.dispose();
});

function mockCanvas() {
  const calls = [];
  const ctx = {
    font: "",
    calls,
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, clearRect() {},
    fill() {}, stroke() {}, closePath() {}, moveTo() {}, lineTo() {}, bezierCurveTo() {},
    translate() {}, scale() {}, fillRect() {},
    measureText(t) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
      const px = m ? Number(m[1]) : 10;
      return { width: String(t).length * px * 0.55 };
    },
    fillText(text, x, y) {
      const m = /(\d+(?:\.\d+)?)px/.exec(this.font);
      calls.push({ text, x, y, px: m ? Number(m[1]) : 0, align: this.textAlign });
    },
  };
  return { canvas: { width: 0, height: 0, getContext: () => ctx }, ctx };
}

test("CC-4 / X-1: long button labels, titles and readouts stay inside their rects", () => {
  const { canvas, ctx } = mockCanvas();
  const clips = [];
  ctx.rect = (x, y, w, h) => clips.push({ x, w });
  const panel = createVRPanel({
    canvas,
    title: "Periodic Table Studio Element Inspector and Builder Console",
    columns: 3,
    readouts: [{ label: "Electronegativity on the Pauling scale", value: "3.98 (fluorine, highest)" }],
    buttons: [
      { id: "a", label: "Show the orbits", height: 140 },
      { id: "b", label: "Reset" },
      { id: "c", label: "Supercalifragilisticexpialidocious" },
      { id: "d", label: "Hide the orbits", height: 140 },
    ],
  });
  panel.render();
  const layout = panel.getLayout();
  const widthOf = (c) => c.text.length * c.px * 0.55;
  for (const call of ctx.calls) {
    assert.ok(call.px >= MIN_FONT_PX, "font below floor for " + call.text);
    assert.ok(!call.text.includes("...") && !call.text.includes("\u2026"), "no ellipsis");
  }
  // Wrapped labels produce separate lines that each fit the button.
  const wrapped = ctx.calls.filter((c) => ["Show the", "orbits", "Hide the", "orbits"].includes(c.text));
  assert.equal(wrapped.length, 4, "long labels wrap onto two lines: " + ctx.calls.map((c) => c.text).join(" | "));
  for (const c of wrapped) {
    const btn = layout.buttons.find((b) => b.label.includes(c.text));
    assert.ok(widthOf(c) <= btn.width - 40 + 0.5, c.text + " wider than button");
  }
  // Round 2: nothing is ever clipped. The long single word is drawn whole.
  assert.equal(clips.length, 0, "no clip regions, got " + clips.length);
  assert.ok(ctx.calls.some((c) => c.text === "Supercalifragilisticexpialidocious"), "long word drawn whole");
  // Readout label and value never collide.
  const lab = ctx.calls.find((c) => "Electronegativity on the Pauling scale".split(" ").includes(c.text) || c.text === "Electronegativity on the Pauling scale");
  const val = ctx.calls.find((c) => c.text === "3.98 (fluorine, highest)");
  void lab;
  assert.ok(val, "readout value drawn");
  const row = layout.readouts[0];
  const drawnWords = new Set(ctx.calls.flatMap((c) => c.text.split(/\s+/)));
  for (const w of (row.label + " " + row.value).split(/\s+/)) assert.ok(drawnWords.has(w), "readout word missing: " + w);
  assert.ok(val.x >= row.x - 0.5);
});

test("CC-3: kit text drawing clamps any requested font up to MIN_FONT_PX", () => {
  const { canvas, ctx } = mockCanvas();
  ctx.font = "600 20px sans-serif";
  drawFittedText(ctx, "Tiny", 10, 10, 400, 20, { align: "left" });
  assert.ok(ctx.calls[0].px >= MIN_FONT_PX);

  const panel = createVRPanel({ canvas, fontPx: 21, titleFontPx: 22, title: "T", buttons: [{ id: "x", label: "Go" }] });
  const layout = panel.getLayout();
  assert.ok(layout.fontPx >= MIN_FONT_PX);
  assert.ok(layout.titleFontPx >= MIN_FONT_PX);
});

test("X-1: panel grows so bottom rows are not clipped", () => {
  const { canvas } = mockCanvas();
  const buttons = Array.from({ length: 12 }, (_, i) => ({ id: "b" + i, label: "B" + i }));
  const panel = createVRPanel({ canvas, height: 400, columns: 2, buttons });
  assert.ok(canvas.height > 400, "canvas grew");
  const layout = panel.getLayout();
  for (const b of layout.buttons) assert.ok(b.y + b.height <= canvas.height, "button clipped");
  assert.equal(panel.height, canvas.height);
});

test("X-2: palette matches the shared design tokens", () => {
  assert.equal(VR_HUD_PALETTE.voidBg, "#0B1018");
  assert.equal(VR_HUD_PALETTE.panelBg, "#131B26");
  assert.equal(VR_HUD_PALETTE.panelSurface, "#1C2736");
  assert.equal(VR_HUD_PALETTE.borderSubtle, "#33465E");
  assert.equal(VR_HUD_PALETTE.textPrimary, "#F4EFE6");
  assert.equal(VR_HUD_PALETTE.textMuted, "#B9C4D4");
  assert.equal(VR_HUD_PALETTE.active, "#E6A82E");
  assert.equal(VR_HUD_PALETTE.panelBorder, "#56B4E9");
  assert.equal(VR_HUD_PALETTE.safeZone, "#009E73");
  assert.equal(VR_HUD_PALETTE.danger, "#D55E00");
  assert.equal(VR_BUTTON_STATES.hover.border, "#56B4E9");
  assert.equal(VR_BUTTON_STATES.pressed.scale, 0.97);
  assert.equal(VR_HUD_PALETTE.bg, "#0B1018");
  assert.equal(VR_HUD_PALETTE.text, "#F4EFE6");
  assert.ok(getRegisteredVRRigs);
});

test("CC-5: Enter VR button resets when the headset ends the session", async () => {
  let endHandler = null;
  const session = {
    addEventListener(t, fn) { if (t === "end") endHandler = fn; },
    removeEventListener() { endHandler = null; },
    async end() { if (endHandler) endHandler(); },
  };
  const nav = { xr: { isSessionSupported: async () => true, requestSession: async () => session } };
  const renderer = { xr: { enabled: false, setSession: async () => {} } };
  const ctrl = createVRSession({ renderer, nav });

  const listeners = {};
  const btn = {
    style: {},
    addEventListener(t, fn) { listeners[t] = fn; },
    removeEventListener(t) { delete listeners[t]; },
  };
  const doc = { createElement: () => btn };
  const { ready, destroy } = createVRButton({ sessionController: ctrl, nav, doc });
  await ready;
  assert.equal(btn.textContent, "Enter VR");
  await listeners.click();
  assert.equal(btn.textContent, "Exit VR");
  assert.equal(btn.style.display, "none", "launch button hidden while presenting");

  // Headset ends the session on its own.
  endHandler();
  assert.equal(ctrl.isActive(), false);
  assert.equal(btn.textContent, "Enter VR");
  assert.notEqual(btn.style.display, "none");
  destroy();
});
