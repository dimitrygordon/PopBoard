import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";

import {
  VR_KIT_VERSION,
  OKABE_ITO,
  OKABE_ITO_HEX,
  VR_HUD_PALETTE,
  VR_HUD_HEX,
  SERIES_COLORS,
  hexToInt,
  contrastRatio,
  meetsAAA,
  meetsAA,
  DEFAULT_REFERENCE_SPACE,
  DEFAULT_FOVEATION,
  DEFAULT_OPTIONAL_FEATURES,
  isWebXRSupported,
  createVRSession,
  createVRButton,
  DEFAULT_DEADZONE,
  applyDeadzone,
  buildHandJointSpheres,
  updateHandJointSpheres,
  VRInput,
  MIN_FONT_PX,
  MIN_BUTTON_PX,
  clampFontPx,
  clampButtonSize,
  uvToCanvasCoords,
  createVRPanel,
  SNAP_TURN_DEG,
  createVRComfort,
} from "../public/shared/vr-kit/index.js";

// Minimal Three.js mock for headless Node unit tests (no DOM or WebGL required).
function createMockTHREE() {
  class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    setFromMatrixPosition(m) {
      const e = (m && m.elements) || [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
      this.x = e[12]; this.y = e[13]; this.z = e[14];
      return this;
    }
    transformDirection(m) {
      const e = (m && m.elements) || [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
      const x = this.x, y = this.y, z = this.z;
      this.x = e[0] * x + e[4] * y + e[8] * z;
      this.y = e[1] * x + e[5] * y + e[9] * z;
      this.z = e[2] * x + e[6] * y + e[10] * z;
      const len = Math.hypot(this.x, this.y, this.z) || 1;
      this.x /= len; this.y /= len; this.z /= len;
      return this;
    }
  }
  class Quaternion { constructor() { this.x = 0; this.y = 0; this.z = 0; this.w = 1; } }
  class Matrix4 {
    constructor() { this.elements = [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
    compose(pos) { this.elements[12] = pos.x; this.elements[13] = pos.y; this.elements[14] = pos.z; return this; }
  }
  class BufferGeometry {
    constructor() { this.disposed = false; }
    setFromPoints(pts) { this.points = pts; return this; }
    dispose() { this.disposed = true; }
  }
  class SphereGeometry {
    constructor(r) { this.radius = r; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class PlaneGeometry {
    constructor(w, h) { this.width = w; this.height = h; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class LineBasicMaterial {
    constructor(opts) { Object.assign(this, opts); this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class MeshBasicMaterial {
    constructor(opts) { Object.assign(this, opts); this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class Line {
    constructor(geo, mat) { this.geometry = geo; this.material = mat; this.scale = { x: 1, y: 1, z: 1 }; this.visible = true; }
  }
  class Mesh {
    constructor(geo, mat) { this.geometry = geo; this.material = mat; this.visible = true; }
  }
  class InstancedMesh {
    constructor(geo, mat, max) {
      this.geometry = geo;
      this.material = mat;
      this.max = max;
      this.count = 0;
      this.matrices = [];
      this.instanceMatrix = { needsUpdate: false };
    }
    setMatrixAt(idx, mat) { this.matrices[idx] = [...mat.elements]; }
  }
  class CanvasTexture {
    constructor(canvas) { this.image = canvas; this.needsUpdate = false; this.disposed = false; }
    dispose() { this.disposed = true; }
  }
  class Raycaster {
    constructor() { this.origin = null; this.dir = null; }
    set(origin, dir) { this.origin = origin; this.dir = dir; }
    intersectObjects(targets) {
      return targets
        .filter((t) => t && t._mockHit)
        .map((t) => ({ object: t, ...t._mockHit }))
        .sort((a, b) => a.distance - b.distance);
    }
  }
  return {
    Vector3,
    Quaternion,
    Matrix4,
    BufferGeometry,
    SphereGeometry,
    PlaneGeometry,
    LineBasicMaterial,
    MeshBasicMaterial,
    Line,
    Mesh,
    InstancedMesh,
    CanvasTexture,
    Raycaster,
    LinearFilter: 1006,
    SRGBColorSpace: "srgb",
  };
}

function createEventTarget() {
  const map = new Map();
  return {
    children: [],
    matrixWorld: { elements: [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,1.2,-0.5,1] },
    add(child) { this.children.push(child); },
    addEventListener(type, fn) {
      if (!map.has(type)) map.set(type, new Set());
      map.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (map.has(type)) map.get(type).delete(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of map.get(type) || []) fn(event);
    },
    listenerCount(type) {
      return (map.get(type) || new Set()).size;
    },
  };
}

// ---------------------------------------------------------------------------
// 1. Palette & WCAG contrast tests
// ---------------------------------------------------------------------------

test("palette: Okabe-Ito tokens, numeric hex values, and WCAG AAA HUD contrast (>= 7:1)", () => {
  assert.equal(VR_KIT_VERSION, "0.1.0");
  assert.equal(OKABE_ITO.orange, "#E69F00");
  assert.equal(OKABE_ITO.skyBlue, "#56B4E9");
  assert.equal(OKABE_ITO.bluishGreen, "#009E73");
  assert.equal(OKABE_ITO.yellow, "#F0E442");
  assert.equal(OKABE_ITO.blue, "#0072B2");
  assert.equal(OKABE_ITO.vermillion, "#D55E00");
  assert.equal(OKABE_ITO.reddishPurple, "#CC79A7");

  assert.equal(OKABE_ITO_HEX.orange, 0xe69f00);
  assert.equal(VR_HUD_HEX.panelBg, 0x0e141b);
  assert.equal(hexToInt("#F4EFE6"), 0xf4efe6);
  assert.throws(() => hexToInt("not-a-hex"));

  assert.ok(SERIES_COLORS.length >= 7);

  // Primary and muted HUD text on dark panel background must meet WCAG AAA (>= 7:1).
  const primaryRatio = contrastRatio(VR_HUD_PALETTE.textPrimary, VR_HUD_PALETTE.panelBg);
  const mutedRatio = contrastRatio(VR_HUD_PALETTE.textMuted, VR_HUD_PALETTE.panelBg);
  const surfaceRatio = contrastRatio(VR_HUD_PALETTE.textPrimary, VR_HUD_PALETTE.panelSurface);
  const activeRatio = contrastRatio(VR_HUD_PALETTE.activeText, VR_HUD_PALETTE.active);
  const focusRatio = contrastRatio(VR_HUD_PALETTE.focus, VR_HUD_PALETTE.panelBg);

  assert.ok(primaryRatio >= 7.0, "primary text ratio " + primaryRatio.toFixed(2) + " must be >= 7");
  assert.ok(mutedRatio >= 7.0, "muted text ratio " + mutedRatio.toFixed(2) + " must be >= 7");
  assert.ok(surfaceRatio >= 7.0, "surface text ratio " + surfaceRatio.toFixed(2) + " must be >= 7");
  assert.ok(activeRatio >= 7.0, "active button text ratio " + activeRatio.toFixed(2) + " must be >= 7");
  assert.ok(focusRatio >= 7.0, "focus ring ratio " + focusRatio.toFixed(2) + " must be >= 7");
  assert.equal(meetsAAA(VR_HUD_PALETTE.textPrimary, VR_HUD_PALETTE.panelBg), true);
  assert.equal(meetsAA("#FFFFFF", "#000000"), true);
  assert.equal(Math.round(contrastRatio("#FFFFFF", "#000000")), 21);
});

// ---------------------------------------------------------------------------
// 2. Session lifecycle tests
// ---------------------------------------------------------------------------

test("session: onBuildRig runs strictly BEFORE renderer.xr.setSession, sets local-floor & foveation 1", async () => {
  const order = [];
  let requestedMode = null;
  let requestedInit = null;
  let refSpace = null;
  let foveation = null;
  let fbScale = null;
  let endCount = 0;

  const mockSession = {
    ...createEventTarget(),
    async end() {
      order.push("session.end");
      this.dispatch("end");
    },
  };

  const mockNav = {
    xr: {
      async isSessionSupported(mode) { return mode === "immersive-vr"; },
      async requestSession(mode, init) {
        requestedMode = mode;
        requestedInit = init;
        order.push("requestSession");
        return mockSession;
      },
    },
  };

  const mockRenderer = {
    xr: {
      enabled: false,
      setReferenceSpaceType(t) { refSpace = t; order.push("setReferenceSpaceType"); },
      setFramebufferScaleFactor(s) { fbScale = s; order.push("setFramebufferScaleFactor"); },
      setFoveation(f) { foveation = f; order.push("setFoveation"); },
      async setSession(s) { order.push("setSession"); this._session = s; },
    },
  };

  const ctrl = createVRSession({
    renderer: mockRenderer,
    nav: mockNav,
    onBuildRig: () => { order.push("onBuildRig"); },
    onSessionStart: () => { order.push("onSessionStart"); },
    onSessionEnd: () => { endCount++; order.push("onSessionEnd"); },
  });

  assert.equal(ctrl.isActive(), false);
  const s = await ctrl.enterVR();
  assert.equal(s, mockSession);
  assert.equal(ctrl.isActive(), true);
  assert.equal(mockRenderer.xr.enabled, true);
  assert.equal(requestedMode, "immersive-vr");
  assert.deepEqual(requestedInit.optionalFeatures, Array.from(DEFAULT_OPTIONAL_FEATURES));
  assert.equal(refSpace, DEFAULT_REFERENCE_SPACE);
  assert.equal(foveation, DEFAULT_FOVEATION);
  assert.equal(fbScale, 1.0);

  // Verify strict ordering: onBuildRig MUST occur before setSession!
  const rigIdx = order.indexOf("onBuildRig");
  const setIdx = order.indexOf("setSession");
  assert.ok(rigIdx >= 0 && setIdx >= 0 && rigIdx < setIdx, "Expected onBuildRig before setSession, got: " + order.join(" -> "));

  await ctrl.exitVR();
  assert.equal(ctrl.isActive(), false);
  assert.equal(ctrl.getSession(), null);
  assert.equal(endCount, 1);
});

test("session: graceful no-XR fallback and conditional VR button", async () => {
  const noNav = await isWebXRSupported(null);
  assert.equal(noNav.supported, false);
  assert.equal(noNav.reason, "no-navigator");

  const noXr = await isWebXRSupported({});
  assert.equal(noXr.supported, false);
  assert.equal(noXr.reason, "no-xr");

  let caughtErr = null;
  const mockRenderer = { xr: { enabled: false, setSession: async () => {} } };
  const ctrl = createVRSession({
    renderer: mockRenderer,
    nav: {},
    onError: (e) => { caughtErr = e; },
  });
  const res = await ctrl.enterVR();
  assert.equal(res, null);
  assert.ok(caughtErr instanceof Error);

  // Conditional button stays hidden and disabled when unsupported
  const listeners = new Map();
  const fakeBtn = {
    type: "",
    className: "",
    disabled: false,
    hidden: false,
    textContent: "",
    addEventListener(t, fn) { listeners.set(t, fn); },
    removeEventListener(t) { listeners.delete(t); },
  };
  const fakeDoc = { createElement: () => fakeBtn };
  const { button, ready, destroy } = createVRButton({
    sessionController: ctrl,
    nav: {},
    doc: fakeDoc,
  });
  await ready;
  assert.equal(button.disabled, true);
  assert.equal(button.hidden, true);
  destroy();
  assert.equal(listeners.size, 0);
});

// ---------------------------------------------------------------------------
// 3. Input wrapper tests
// ---------------------------------------------------------------------------

test("input: deadzone filtering, B/Y button edge detection, select/squeeze/ray hit-testing, hand joints", () => {
  assert.equal(DEFAULT_DEADZONE, 0.2);
  assert.equal(applyDeadzone(0.19, 0.2), 0);
  assert.equal(applyDeadzone(-0.1, 0.2), 0);
  assert.equal(applyDeadzone(1.0, 0.2), 1);
  assert.equal(applyDeadzone(-1.0, 0.2), -1);
  assert.ok(Math.abs(applyDeadzone(0.6, 0.2) - 0.5) < 1e-9);

  const THREE = createMockTHREE();
  const controllers = [createEventTarget(), createEventTarget()];
  const grips = [createEventTarget(), createEventTarget()];
  const hands = [
    { joints: { thumb: { visible: true, position: new THREE.Vector3(0.1, 1.1, -0.3) } } },
    { joints: {} },
  ];
  const sceneObjects = new Set();
  const scene = {
    add(...objs) { objs.forEach((o) => sceneObjects.add(o)); },
    remove(...objs) { objs.forEach((o) => sceneObjects.delete(o)); },
  };
  const renderer = {
    xr: {
      getController: (i) => controllers[i],
      getControllerGrip: (i) => grips[i],
      getHand: (i) => hands[i],
    },
  };

  const events = [];
  const input = new VRInput(THREE, renderer, scene, {
    onSelectStart: (i) => events.push("selectstart:" + i),
    onSelectEnd: (i) => events.push("selectend:" + i),
    onSqueezeStart: (i) => events.push("squeezestart:" + i),
    onSqueezeEnd: (i) => events.push("squeezeend:" + i),
    onThumbstick: (i, axes) => events.push({ type: "stick", i, x: axes.x, y: axes.y }),
    onSecondaryButton: (i, handedness) => events.push("secondary:" + i + ":" + handedness),
    onTogglePanel: (i) => events.push("toggle:" + i),
  });

  // Connect controller 0 with gamepad (Quest Touch axes at [2, 3], B/Y at buttons[5])
  const gamepad = {
    axes: [0, 0, 0.15, -0.6],
    buttons: Array.from({ length: 6 }, () => ({ pressed: false })),
  };
  controllers[0].dispatch("connected", { data: { handedness: "right", gamepad, hand: null } });

  // Trigger select and squeeze events
  controllers[0].dispatch("selectstart");
  controllers[0].dispatch("selectend");
  controllers[0].dispatch("squeezestart");
  controllers[0].dispatch("squeezeend");

  assert.deepEqual(events.slice(0, 4), ["selectstart:0", "selectend:0", "squeezestart:0", "squeezeend:0"]);

  // Frame 1: x=0.15 inside deadzone -> 0; y=-0.6 outside deadzone -> -0.5; B/Y pressed -> edge fires
  gamepad.buttons[5].pressed = true;
  input.update(0.016);

  // Frame 2: B/Y held down -> must NOT fire again!
  input.update(0.016);

  // Frame 3: B/Y released then pressed again -> fires second time
  gamepad.buttons[5].pressed = false;
  input.update(0.016);
  gamepad.buttons[5].pressed = true;
  input.update(0.016);

  const stickEvents = events.filter((e) => typeof e === "object" && e.type === "stick");
  assert.equal(stickEvents[0].x, 0);
  assert.ok(Math.abs(stickEvents[0].y - -0.5) < 1e-9);

  const secondaryEvents = events.filter((e) => e === "secondary:0:right");
  const toggleEvents = events.filter((e) => e === "toggle:0");
  assert.equal(secondaryEvents.length, 2, "B/Y must be edge-triggered");
  assert.equal(toggleEvents.length, 2);

  // Hand joint spheres helper
  const jointsMesh = buildHandJointSpheres(THREE);
  const count = updateHandJointSpheres(THREE, jointsMesh, hands[0]);
  assert.equal(count, 1);
  assert.equal(jointsMesh.count, 1);
  assert.equal(jointsMesh.instanceMatrix.needsUpdate, true);

  // Ray hit-testing
  const targetFar = { id: "far", _mockHit: { distance: 2.5, uv: { x: 0.5, y: 0.5 } } };
  const targetNear = { id: "near", _mockHit: { distance: 1.1, uv: { x: 0.25, y: 0.75 } } };
  const hits = input.hitTest(input.rayOf(0), [targetFar, targetNear]);
  assert.equal(hits.length, 2);
  assert.equal(hits[0].object.id, "near");

  // Clean disposal
  input.dispose();
  assert.equal(controllers[0].listenerCount("selectstart"), 0);
  assert.equal(sceneObjects.size, 0);
});

// ---------------------------------------------------------------------------
// 4. Panel helper tests
// ---------------------------------------------------------------------------

test("panel: enforces MIN_FONT_PX >= 56 and MIN_BUTTON_PX >= 112, UV hit-testing, state updates", () => {
  assert.equal(MIN_FONT_PX, 56);
  assert.equal(MIN_BUTTON_PX, 112);
  assert.equal(clampFontPx(24), 56);
  assert.equal(clampFontPx(72), 72);
  assert.deepEqual(clampButtonSize(40, 60), { width: 112, height: 112 });

  const uvTopLeft = uvToCanvasCoords(0, 1, 1024, 768);
  assert.deepEqual(uvTopLeft, { x: 0, y: 0 });
  const uvBottomRight = uvToCanvasCoords(1, 0, 1024, 768);
  assert.deepEqual(uvBottomRight, { x: 1024, y: 768 });

  const panel = createVRPanel({
    title: "Orbit Lab",
    width: 1024,
    height: 768,
    fontPx: 20, // intentionally below floor; must be clamped to 56
    titleFontPx: 30, // intentionally below floor; must be clamped to 56
    buttonHeight: 48, // intentionally below floor; must be clamped to 112
    readouts: [{ id: "alt", label: "Altitude", value: "408 km" }],
    buttons: [
      { id: "play", label: "Play", width: 50, height: 50 },
      { id: "reset", label: "Reset", disabled: true },
    ],
  });

  const layout = panel.getLayout();
  assert.ok(layout.fontPx >= 56);
  assert.ok(layout.titleFontPx >= 56);
  for (const btn of layout.buttons) {
    assert.ok(btn.width >= 112, "button width must be >= 112");
    assert.ok(btn.height >= 112, "button height must be >= 112");
  }

  // Hit-test center of "play" button via UV
  const playRect = layout.buttons[0];
  const centerU = (playRect.x + playRect.width / 2) / 1024;
  const centerV = 1 - (playRect.y + playRect.height / 2) / 768;
  const hitPlay = panel.hitTestUV(centerU, centerV);
  assert.ok(hitPlay);
  assert.equal(hitPlay.id, "play");

  // Disabled "reset" button must not register as hit
  const resetRect = layout.buttons[1];
  const resetU = (resetRect.x + resetRect.width / 2) / 1024;
  const resetV = 1 - (resetRect.y + resetRect.height / 2) / 768;
  assert.equal(panel.hitTestUV(resetU, resetV), null);

  // State updates mark dirty and enable button
  panel.setButtonState("play", { active: true, label: "Pause" });
  panel.setButtonState("reset", { disabled: false });
  assert.equal(panel.dirty, true);
  assert.equal(panel.hitTestUV(centerU, centerV).active, true);
  assert.equal(panel.hitTestUV(resetU, resetV).id, "reset");
});

// ---------------------------------------------------------------------------
// 5. Comfort helper tests
// ---------------------------------------------------------------------------

test("comfort: 30-deg snap turn with hysteresis/cooldown, zero smooth yaw, fixed viewpoints & clamping", () => {
  assert.equal(SNAP_TURN_DEG, 30);

  const rig = { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0.5, y: 0, z: 0.2 } };
  const blinks = [];
  const turns = [];
  const comfort = createVRComfort({
    rig,
    viewpoints: [
      { id: "desk", label: "Desk", position: [0, 0, 1.2], yawDeg: 0 },
      { id: "orbit", label: "Orbit", position: [0, 0.5, 3.0], yawDeg: 90 },
    ],
    onSnapTurn: (e) => turns.push(e),
    onBlink: (e) => blinks.push(e.phase + ":" + e.viewpoint.id),
  });

  // Zero smooth artificial yaw/pitch enforced by design
  assert.equal(comfort.allowSmoothYaw, false);
  assert.equal(comfort.allowSmoothPitch, false);
  assert.equal(rig.rotation.x, 0);
  assert.equal(rig.rotation.z, 0);

  // Push stick right (>= 0.7) at t=1000 -> turns -30 deg
  const r1 = comfort.processThumbstick(0.85, 1000);
  assert.equal(r1.turned, true);
  assert.equal(r1.deltaDeg, -30);
  assert.equal(comfort.yawDeg, -30);

  // Hold stick right at t=1500 (never released below 0.35) -> must NOT re-trigger
  const r2 = comfort.processThumbstick(0.9, 1500);
  assert.equal(r2.turned, false);
  assert.equal(comfort.yawDeg, -30);

  // Release to 0.1 at t=1510, then push left at t=1600 (within 280 ms cooldown of 1000? 1600-1000=600 >= 280 -> turns!)
  comfort.processThumbstick(0.1, 1510);
  const r3 = comfort.processThumbstick(-0.8, 1600);
  assert.equal(r3.turned, true);
  assert.equal(r3.deltaDeg, 30);
  assert.equal(comfort.yawDeg, 0);

  // Release immediately and push again within cooldown (1650 - 1600 = 50 < 280) -> blocked by cooldown
  comfort.processThumbstick(0, 1620);
  const r4 = comfort.processThumbstick(-0.85, 1650);
  assert.equal(r4.turned, false);
  assert.equal(turns.length, 2);

  // Fixed viewpoints & blink callbacks
  assert.equal(comfort.getViewpoint().id, "desk");
  const vp2 = comfort.nextViewpoint();
  assert.equal(vp2.id, "orbit");
  assert.equal(comfort.yawDeg, 90);
  assert.deepEqual(blinks, ["start:orbit", "end:orbit"]);
  assert.equal(rig.position.z, 3.0);

  // Height offset clamping (local-floor safe)
  assert.equal(comfort.setHeightOffset(5.0), 0.8);
  assert.equal(comfort.setHeightOffset(-5.0), -0.6);
  assert.equal(comfort.getHeightOffset(), -0.6);
  assert.ok(Math.abs(rig.position.y - (0.5 - 0.6)) < 1e-9);
});

// ---------------------------------------------------------------------------
// 6. Hygiene check: zero em dashes in public/shared/vr-kit/
// ---------------------------------------------------------------------------

test("hygiene: zero em dashes in public/shared/vr-kit/", () => {
  const kitDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public", "shared", "vr-kit");
  for (const name of readdirSync(kitDir)) {
    const src = readFileSync(join(kitDir, name), "utf8");
    assert.doesNotMatch(src, /\u2014/, name + " must not contain em dashes");
  }
});
