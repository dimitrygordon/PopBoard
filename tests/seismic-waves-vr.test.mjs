import test from "node:test";
import assert from "node:assert/strict";

import { createVRComfort } from "../public/shared/vr-kit/comfort.js";
import { computeSeismicModel, arrivalsAtDistance } from "../public/seismic-waves/sw-rays.js";
import {
  angularDistanceDeg,
  spLagToDeltaDeg,
  defaultStationsForMode,
  generateMysteryQuake,
} from "../public/seismic-waves/sw-triangulation.js";
import {
  createVRState,
  applyVRAction,
  placeVRMysteryGuess,
  exportVRParitySnapshot,
  shouldHideVRShadowSpoilers,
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
  const hit = hitTestConsoleUV(180 / 1024, 1 - 200 / 768);
  assert.equal(hit.id, "depth_10");
});

test("VR Guided anti-spoiler, unspoiled Mystery mode (0 pre-drawn rings), Exit Ticket, and calm Step mode", () => {
  const g = createVRState({ mode: "guided", depthKm: 10 });
  assert.equal(shouldHideVRShadowSpoilers(g), true, "Guided Step 1 must hide shadow spoilers");

  // Switch to Mystery: must start with 0 pre-drawn rings and hidden distances!
  const m = createVRState({ mode: "mystery" });
  assert.equal(m.mysteryRingCount, 0);
  assert.ok(m.stations.every((s) => s.ringVisible === false && s.deltaDeg === null));

  // Student adds rings 1, 2, 3 via step_next and places guess
  applyVRAction(m, "step_next");
  assert.equal(m.mysteryRingCount, 1);
  assert.equal(m.stations[0].ringVisible, true);
  assert.equal(m.stations[1].ringVisible, false);

  applyVRAction(m, "step_next");
  applyVRAction(m, "step_next");
  assert.equal(m.mysteryRingCount, 3);
  const res = placeVRMysteryGuess(m, { lat: m.mystery.epicenter.lat + 0.5, lon: m.mystery.epicenter.lon });
  assert.equal(res.rubric, "Got It");

  // Exit Ticket toggles cleanly
  applyVRAction(m, "toggle_exit");
  assert.equal(m.exitOpen, true);
  applyVRAction(m, "step_next");
  assert.equal(m.exitSelfRating, "Got It");

  // Calm / reduced-motion Step mode advances wavefront manually without continuous play
  const calm = createVRState({ mode: "explore", calm: true });
  assert.equal(calm.playing, false);
  const tBefore = calm.modelTimeSec;
  applyVRAction(calm, "play_pause");
  assert.ok(calm.modelTimeSec > tBefore);
});

test("VR HUD dirty-flag skips redundant CanvasTexture redraws when state is unchanged", () => {
  const hud = createSeismicVRHud(null);
  const state = createVRState({ mode: "explore", depthKm: 10 });
  hud.updateAll(state, null);
  assert.equal(hud.consoleBoard.redrawCount, 1);
  assert.equal(hud.seismogramBoard.redrawCount, 1);
  assert.equal(hud.telemetryBoard.redrawCount, 1);

  hud.updateAll(state, null);
  hud.updateAll(state, null);
  assert.equal(hud.consoleBoard.redrawCount, 1);
  assert.equal(hud.seismogramBoard.redrawCount, 1);
  assert.equal(hud.telemetryBoard.redrawCount, 1);

  applyVRAction(state, "depth_600");
  hud.updateAll(state, null);
  assert.equal(hud.consoleBoard.redrawCount, 2);
  assert.equal(hud.seismogramBoard.redrawCount, 2);
  assert.equal(hud.telemetryBoard.redrawCount, 2);
});

test("VR runtime contract: positional VRInput + update(dt), Left X wave toggle, comfort.setViewpoint + processThumbstick", () => {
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
    removeEventListener(type, fn) { this._ev.delete(type); }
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
  const input = createSeismicVRInput({ THREE, renderer, rig, comfort, state, hud, diorama: null });

  const rightSource = {
    handedness: "right",
    gamepad: { axes: [0, 0, 0.9, 0], buttons: [{}, {}, {}, {}, {}, { pressed: false }] },
  };
  ctrls[0].emit("connected", { data: rightSource });
  input.update(0.016);
  assert.equal(comfort.yawDeg, -30);
  assert.equal(comfort.allowSmoothYaw, false);

  // Left controller: thumbstick never turns; Left X (buttons[4]) toggles P/S/Both; Left Y (buttons[5]) toggles height
  const leftSource = {
    handedness: "left",
    gamepad: { axes: [0, 0, 0.9, 0], buttons: [{}, {}, {}, {}, { pressed: true }, { pressed: false }] },
  };
  ctrls[1].emit("connected", { data: leftSource });
  input.update(0.016);
  assert.equal(comfort.yawDeg, -30, "Left thumbstick must NEVER snap-turn");
  assert.equal(state.waveDisplay, "P", "Left X button must toggle waveDisplay both -> P");

  leftSource.gamepad.buttons[4].pressed = false;
  leftSource.gamepad.buttons[5].pressed = true;
  input.update(0.016);
  assert.equal(state.heightMode, "standing");
  assert.equal(comfort.getViewpoint().id, "standing");
  assert.ok(blinkLog.includes("start") && blinkLog.includes("end"));
  input.dispose();
});

test("True Desktop-vs-VR shared-engine parity across 1,000+ grid cases including Mystery lat/lon epicenters", () => {
  const depths = [10, 150, 600];
  const modes = ["guided", "explore", "mystery"];
  let cases = 0;

  for (const depthKm of depths) {
    const refModel = computeSeismicModel(depthKm);
    for (let lat = -45; lat <= 45; lat += 15) {
      for (let lon = -160; lon <= 160; lon += 20) {
        for (const mode of modes) {
          const seed = 3000 + cases;
          const vrState = createVRState({ mode, depthKm, epicenter: { lat, lon }, mysterySeed: seed });
          if (mode === "mystery") {
            // Unlock all 3 rings to verify VR ring radii match Desktop S-P inversion
            applyVRAction(vrState, "step_next");
            applyVRAction(vrState, "step_next");
            applyVRAction(vrState, "step_next");
            const desktopMq = generateMysteryQuake(seed);
            const snap = exportVRParitySnapshot(vrState, { calls: 32, triangles: 14000 });
            for (let i = 0; i < 3; i++) {
              const deskDelta = spLagToDeltaDeg(desktopMq.stations[i].spLagSec, desktopMq.depthKm);
              assert.ok(Math.abs(snap.stations[i].deltaDeg - deskDelta) < 0.01);
              assert.ok(Math.abs(snap.stations[i].tP - desktopMq.stations[i].tP) < 0.05);
              assert.ok(Math.abs(snap.stations[i].tS - desktopMq.stations[i].tS) < 0.05);
            }
          } else {
            const deskStations = defaultStationsForMode(mode, { lat, lon }).map((s) => {
              const d = angularDistanceDeg({ lat, lon }, s);
              return { d, arr: arrivalsAtDistance(depthKm, d, { includePkikp: mode === "explore" }) };
            });
            const snap = exportVRParitySnapshot(vrState, { calls: 32, triangles: 14000 });
            assert.equal(snap.shadowEdges.pShadowStartDeg, refModel.shadowEdges.pShadowStartDeg);
            assert.equal(snap.shadowEdges.sShadowStartDeg, refModel.shadowEdges.sShadowStartDeg);
            assert.equal(snap.shadowEdges.pkpCausticDeg, refModel.shadowEdges.pkpCausticDeg);
            for (let i = 0; i < 3; i++) {
              assert.ok(Math.abs(snap.stations[i].deltaDeg - deskStations[i].d) < 0.01);
              assert.equal(snap.stations[i].tP, deskStations[i].arr.tP);
              assert.equal(snap.stations[i].tS, deskStations[i].arr.tS);
            }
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
