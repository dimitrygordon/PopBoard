import test from "node:test";
import assert from "node:assert/strict";

import { createVRComfort } from "../public/shared/vr-kit/comfort.js";
import { computeSeismicModel, arrivalsAtDistance } from "../public/seismic-waves/sw-rays.js";
import { angularDistanceDeg, defaultStationsForMode } from "../public/seismic-waves/sw-triangulation.js";
import {
  createVRState,
  applyVRAction,
  exportVRParitySnapshot,
  SEATED_TABLE_HEIGHT_M,
  STANDING_TABLE_HEIGHT_M,
  MAX_DRAW_CALLS,
  MAX_TRIANGLES,
} from "../public/seismic-waves/vr/swv-core.js";
import {
  HUD_TYPOGRAPHY,
  CONSOLE_BUTTONS,
  hitTestConsoleUV,
} from "../public/seismic-waves/vr/swv-layout.js";
import { createSeismicVRHud } from "../public/seismic-waves/vr/swv-hud.js";
import { createSeismicVRInput } from "../public/seismic-waves/vr/swv-input.js";

test("VR HUD typography and button geometry meet Quest 3S minimums (>=72px titles, >=56px body, >=112px buttons)", () => {
  assert.ok(HUD_TYPOGRAPHY.titlePx >= 72);
  assert.ok(HUD_TYPOGRAPHY.bodyPx >= 56);
  assert.ok(HUD_TYPOGRAPHY.buttonPx >= 56);
  assert.ok(HUD_TYPOGRAPHY.captionPx >= 44);
  for (const btn of CONSOLE_BUTTONS) {
    assert.ok(btn.w >= 112, `Button ${btn.id} width ${btn.w} < 112`);
    assert.ok(btn.h >= 112, `Button ${btn.id} height ${btn.h} < 112`);
  }
  // UV hit-test lands on depth_10 button
  const hit = hitTestConsoleUV(180 / 1024, 1 - 200 / 768);
  assert.equal(hit.id, "depth_10");
});

test("VR HUD dirty-flag skips redundant CanvasTexture redraws when state is unchanged", () => {
  const hud = createSeismicVRHud(null);
  const state = createVRState({ mode: "guided", depthKm: 10 });
  hud.updateAll(state, null);
  assert.equal(hud.consoleBoard.redrawCount, 1);
  assert.equal(hud.seismogramBoard.redrawCount, 1);
  assert.equal(hud.telemetryBoard.redrawCount, 1);

  // Repeat with identical state -> zero extra redraws
  hud.updateAll(state, null);
  hud.updateAll(state, null);
  assert.equal(hud.consoleBoard.redrawCount, 1);
  assert.equal(hud.seismogramBoard.redrawCount, 1);
  assert.equal(hud.telemetryBoard.redrawCount, 1);

  // Change depth -> console, seismogram, and telemetry redraw exactly once
  applyVRAction(state, "depth_600");
  hud.updateAll(state, null);
  assert.equal(hud.consoleBoard.redrawCount, 2);
  assert.equal(hud.seismogramBoard.redrawCount, 2);
  assert.equal(hud.telemetryBoard.redrawCount, 2);
});

test("VR runtime contract: positional VRInput + update(dt), comfort.setViewpoint + processThumbstick", () => {
  // Minimal THREE + WebXR renderer mock to exercise real VRInput & createVRComfort
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    setFromMatrixPosition() { return this; }
    transformDirection() { return this; }
  }
  class Obj {
    constructor() {
      this.position = new Vec3();
      this.rotation = { x: 0, y: 0, z: 0 };
      this.scale = new Vec3(1, 1, 1);
      this.visible = true;
      this.matrixWorld = {};
      this.children = [];
      this._ev = new Map();
    }
    add(...items) { this.children.push(...items); }
    remove() {}
    addEventListener(type, fn) { this._ev.set(type, fn); }
    removeEventListener(type) { this._ev.delete(type); }
    emit(type, payload) { const fn = this._ev.get(type); if (fn) fn(payload); }
  }
  const THREE = {
    Vector3: Vec3,
    Quaternion: class {},
    Matrix4: class { compose() {} },
    BufferGeometry: class { setFromPoints() { return this; } dispose() {} },
    LineBasicMaterial: class { dispose() {} },
    Line: class extends Obj {},
    SphereGeometry: class { dispose() {} },
    MeshBasicMaterial: class { dispose() {} },
    Mesh: class extends Obj {},
    InstancedMesh: class extends Obj { setMatrixAt() {} },
    Raycaster: class { set() {} intersectObjects() { return []; } },
  };
  const ctrls = [new Obj(), new Obj()];
  const renderer = {
    xr: {
      getController: (i) => ctrls[i],
      getControllerGrip: () => new Obj(),
      getHand: () => new Obj(),
    },
  };
  const rig = new Obj();
  const blinkLog = [];
  const comfort = createVRComfort({
    snapAngleDeg: 30,
    rig,
    viewpoints: [
      { id: "seated", position: [0, 0, 0], yawDeg: 0 },
      { id: "standing", position: [0, 0.3, 0], yawDeg: 0 },
    ],
    initialViewpointId: "seated",
    onBlink: (ev) => blinkLog.push(ev.phase),
  });
  const state = createVRState();
  const hud = createSeismicVRHud(null);
  const input = createSeismicVRInput({
    THREE,
    renderer,
    rig,
    comfort,
    state,
    hud,
    diorama: null,
  });

  // Connect right controller with thumbstick pushed right (> 0.7) -> triggers 30-deg snap turn!
  const rightSource = {
    handedness: "right",
    gamepad: { axes: [0, 0, 0.9, 0], buttons: [{}, {}, {}, {}, {}, { pressed: false }] },
  };
  ctrls[0].emit("connected", { data: rightSource });
  input.update(0.016);
  assert.equal(comfort.yawDeg, -30, "Right thumbstick X should trigger 30-degree snap turn via processThumbstick");
  assert.equal(comfort.allowSmoothYaw, false);

  // Connect left controller with thumbstick pushed -> left thumbstick must NEVER snap-turn
  const leftSource = {
    handedness: "left",
    gamepad: { axes: [0, 0, 0.9, 0], buttons: [{}, {}, {}, {}, {}, { pressed: false }] },
  };
  ctrls[1].emit("connected", { data: leftSource });
  input.update(0.016);
  assert.equal(comfort.yawDeg, -30, "Left thumbstick must NEVER snap-turn");

  // Press left Y button -> toggles seated/standing via comfort.setViewpoint({ blink: true })
  leftSource.gamepad.buttons[5].pressed = true;
  input.update(0.016);
  assert.equal(state.heightMode, "standing");
  assert.equal(comfort.getViewpoint().id, "standing");
  assert.ok(blinkLog.includes("start") && blinkLog.includes("end"));
  input.dispose();
});

test("Desktop-VR shared-engine parity across 1,000+ grid cases (depths x lat/lon x modes)", () => {
  const depths = [10, 150, 600];
  const modes = ["guided", "explore", "mystery"];
  let cases = 0;

  for (const depthKm of depths) {
    const refModel = computeSeismicModel(depthKm);
    for (let lat = -45; lat <= 45; lat += 15) {
      for (let lon = -160; lon <= 160; lon += 20) {
        for (const mode of modes) {
          const st = createVRState({ mode, depthKm });
          if (mode !== "mystery") {
            st.epicenter = { lat, lon };
            const expectedStations = defaultStationsForMode(mode, st.epicenter);
            st.stations = expectedStations.map((s) => {
              const d = angularDistanceDeg(st.epicenter, s);
              return { ...s, deltaDeg: d, arrivals: arrivalsAtDistance(depthKm, d, { includePkikp: st.showPkikp }) };
            });
          }
          const snap = exportVRParitySnapshot(st, { calls: 24, triangles: 12000 });
          assert.ok(snap.drawCalls <= MAX_DRAW_CALLS);
          assert.ok(snap.triangles <= MAX_TRIANGLES);
          if (mode !== "mystery") {
            assert.equal(snap.shadowEdges.pShadowStartDeg, refModel.shadowEdges.pShadowStartDeg);
            assert.equal(snap.shadowEdges.sShadowStartDeg, refModel.shadowEdges.sShadowStartDeg);
            assert.equal(snap.shadowEdges.pkpCausticDeg, refModel.shadowEdges.pkpCausticDeg);
          }
          cases++;
        }
      }
    }
  }
  assert.ok(cases >= 1000, `Expected >= 1000 parity cases, ran ${cases}`);
  assert.equal(SEATED_TABLE_HEIGHT_M, 0.95);
  assert.equal(STANDING_TABLE_HEIGHT_M, 1.25);
});
