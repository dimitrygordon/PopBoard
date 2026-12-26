import { readFileSync } from "node:fs";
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
import { pickVRMysteryOnset } from "../public/seismic-waves/vr/swv-core.js";
import { EXIT_TICKET_ITEMS, GUIDED_STEPS } from "../public/seismic-waves/sw-strings.js";
import {
  HUD_TYPOGRAPHY,
  CONSOLE_BUTTONS,
  hitTestConsoleUV,
} from "../public/seismic-waves/vr/swv-layout.js";
import {
  createSeismicVRHud,
  formatVRTelemetryLines,
  vrExitBlocks,
  vrGuidedChoiceRects,
  VR_GUIDED_CHECK_RECT,
  VR_EXIT_SUBMIT_RECT,
} from "../public/seismic-waves/vr/swv-hud.js";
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

  // Student picks P then S on stations A, B, C -> rings drawn from student picks (NOT pre-drawn)
  pickVRMysteryOnset(m, "A", m.stations[0].arrivals.tP + 0.4);
  pickVRMysteryOnset(m, "A", m.stations[0].arrivals.tS + 0.6);
  assert.equal(m.mysteryRingCount, 1);
  assert.equal(m.stations[0].ringVisible, true);
  assert.equal(m.stations[1].ringVisible, false);

  pickVRMysteryOnset(m, "B", m.stations[1].arrivals.tP);
  pickVRMysteryOnset(m, "B", m.stations[1].arrivals.tS);
  pickVRMysteryOnset(m, "C", m.stations[2].arrivals.tP);
  pickVRMysteryOnset(m, "C", m.stations[2].arrivals.tS);
  assert.equal(m.mysteryRingCount, 3);
  const hudLines = formatVRTelemetryLines(m, computeSeismicModel(m.depthKm));
  assert.ok(hudLines.every((l) => !l.includes("undefined")), "VR Mystery HUD must never contain undefined");
  assert.ok(hudLines[0].includes("3/3 RINGS"), "VR Mystery HUD must show 3/3 RINGS");
  // Placing a guess must NOT auto-score; only Check scores it!
  placeVRMysteryGuess(m, { lat: m.mystery.epicenter.lat + 0.5, lon: m.mystery.epicenter.lon });
  assert.equal(m.mysteryResult, null, "Guess placement must not auto-score before Check");
  applyVRAction(m, "check_guess");
  assert.equal(m.mysteryResult.rubric, "Got It");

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
            // Student picks P and S onsets for all 3 stations to verify VR ring radii match Desktop S-P inversion
            for (const s of vrState.stations) {
              pickVRMysteryOnset(vrState, s.id, s.arrivals.tP);
              pickVRMysteryOnset(vrState, s.id, s.arrivals.tS);
            }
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

test("VR Guided predictions, VR Exit Ticket 3/3, and Standing viewpoint y = 0", () => {
  const st = createVRState({ mode: "guided" });
  applyVRAction(st, "guided_choice_2");
  assert.equal(st.guidedChoices[0], "crust");
  applyVRAction(st, "guided_check");
  assert.equal(st.stepRevealed, true);

  applyVRAction(st, "toggle_exit");
  assert.equal(st.exitOpen, true);
  for (const item of EXIT_TICKET_ITEMS) {
    applyVRAction(st, "exit_ans_" + item.id + "_" + item.correctId);
  }
  applyVRAction(st, "exit_submit");
  const lines = formatVRTelemetryLines(st, computeSeismicModel(st.depthKm));
  assert.ok(lines.some((l) => l.includes("3/3")), "VR Exit Ticket should score 3/3");

  const entrySrc = readFileSync(new URL("../public/seismic-waves/vr/swv-entry.js", import.meta.url), "utf8");
  assert.match(entrySrc, /id: "standing"[^}]*position: \[0, 0, 0\]/, "Standing viewpoint must keep floor height y = 0");
});

test("Round 4: VR Guided Check renders full revealText on every step (never 'undefined')", () => {
  for (let step = 0; step < GUIDED_STEPS.length; step++) {
    const st = createVRState({ mode: "guided" });
    st.guidedStep = step;
    const def = GUIDED_STEPS[step];
    if (def.choices) {
      const ci = def.choices.findIndex((c) => c.id === def.correctId);
      applyVRAction(st, "guided_choice_" + ci);
    }
    applyVRAction(st, "guided_check");
    assert.ok(!String(st.callout).includes("undefined"), "step " + (step + 1) + " callout must not contain undefined");
    assert.ok(st.callout.includes(def.revealText), "step " + (step + 1) + " callout must include revealText");
  }
  const src = readFileSync(new URL("../public/seismic-waves/vr/swv-core.js", import.meta.url), "utf8");
  assert.ok(!src.includes("revealAfterCheck"), "swv-core must read step.revealText");
});

test("Round 4: VR Exit Ticket draws full choice labels and Quest controller path routes boards separately", () => {
  const hudSrc = readFileSync(new URL("../public/seismic-waves/vr/swv-hud.js", import.meta.url), "utf8");
  assert.ok(!hudSrc.includes('c.label.split(" ")'), "VR Exit Ticket must not truncate choices to two words");
  for (const item of EXIT_TICKET_ITEMS) {
    const blocks = vrExitBlocks();
    const blk = blocks.find((b) => b.item.id === item.id);
    assert.equal(blk.rects.length, item.choices.length);
    for (const r of blk.rects) assert.equal(r.label, item.choices.find((c) => c.id === r.choiceId).label);
  }
  const inputSrc = readFileSync(new URL("../public/seismic-waves/vr/swv-input.js", import.meta.url), "utf8");
  assert.ok(!/consoleTargets = \[[^\]]*seismogramBoard/.test(inputSrc), "seismogram board must not be a console ray target");
  assert.ok(!/consoleTargets = \[[^\]]*telemetryBoard/.test(inputSrc), "telemetry board must not be a console ray target");
});

test("Round 4: Quest controller trigger routes seismogram picks, telemetry choices, and console buttons without cross-firing", () => {
  class Vec3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(v) { this.x = v.x; this.y = v.y; this.z = v.z; return this; }
    clone() { return new Vec3(this.x, this.y, this.z); }
    setFromMatrixPosition() { return this; }
    transformDirection() { return this; }
  }
  class Obj {
    constructor(name) {
      this.name = name;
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
    worldToLocal(v) { return v; }
  }
  // Scripted ray hits: the test sets which board the controller ray strikes and at which UV.
  let scripted = null;
  const testedTargets = [];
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
    Raycaster: class {
      set() {}
      intersectObjects(targets) {
        testedTargets.push(targets.map((t) => t.name));
        if (!scripted) return [];
        const hit = targets.find((t) => t.name === scripted.board);
        return hit ? [{ object: hit, uv: scripted.uv, point: scripted.point || new Vec3(0, 0, 0.24) }] : [];
      }
    },
  };
  const ctrls = [new Obj("c0"), new Obj("c1")];
  const renderer = { xr: { getController: (i) => ctrls[i], getControllerGrip: () => new Obj("grip"), getHand: () => new Obj("hand") } };
  const rig = new Obj("rig");
  const comfort = createVRComfort({ snapAngleDeg: 30, rig, viewpoints: [{ id: "seated", position: [0, 0, 0], yawDeg: 0 }], initialViewpointId: "seated" });
  const state = createVRState({ mode: "guided" });
  const hud = createSeismicVRHud(null);
  hud.consoleBoard.mesh = new Obj("console");
  hud.seismogramBoard.mesh = new Obj("seismogram");
  hud.telemetryBoard.mesh = new Obj("telemetry");
  const mysterySphere = new Obj("globe");
  const diorama = { globeGroup: new Obj("globeGroup"), mysterySphere, stationPins: [] };
  const input = createSeismicVRInput({ THREE, renderer, rig, comfort, state, hud, diorama });
  const trigger = (board, u, vPix) => {
    scripted = { board, uv: { x: u, y: 1 - vPix / 768 } };
    ctrls[0].emit("selectstart");
    scripted = null;
  };
  const uvForConsole = (id) => {
    const b = CONSOLE_BUTTONS.find((x) => x.id === id);
    return [(b.x + b.w / 2) / 1024, b.y + b.h / 2];
  };

  // Guided step 1: telemetry choice 3 then Check (Check sits in the telemetry header, top right)
  const g = vrGuidedChoiceRects(GUIDED_STEPS[0])[2];
  trigger("telemetry", (g.x + g.w / 2) / 1024, g.y + g.h / 2);
  assert.equal(state.guidedChoices[0], "crust", "controller trigger on telemetry choice selects it");
  trigger("telemetry", (VR_GUIDED_CHECK_RECT.x + 40) / 1024, VR_GUIDED_CHECK_RECT.y + 40);
  assert.equal(state.stepRevealed, true, "controller trigger on telemetry Check runs guided_check");
  assert.ok(state.callout.startsWith("Correct!") && !state.callout.includes("undefined"));
  assert.equal(state.depthKm, 10);

  // Telemetry hit at a UV that WOULD be the console "600 km" button must not change depth
  const [u600, y600] = uvForConsole("depth_600");
  trigger("telemetry", u600, y600);
  assert.equal(state.depthKm, 10, "telemetry board trigger must never fire a console button");

  // Console button still works through the controller
  trigger("console", u600, y600);
  assert.equal(state.depthKm, 600, "console trigger still presses console buttons");

  // Exit Ticket via controller on telemetry board
  applyVRAction(state, "toggle_exit");
  for (const blk of vrExitBlocks()) {
    const r = blk.rects.find((x) => x.choiceId === blk.item.correctId);
    trigger("telemetry", (r.x + r.w / 2) / 1024, r.y + r.h / 2);
    assert.equal(state.exitAnswers[blk.item.id], blk.item.correctId);
  }
  trigger("telemetry", (VR_EXIT_SUBMIT_RECT.x + 40) / 1024, VR_EXIT_SUBMIT_RECT.y + 40);
  assert.equal(state.exitSubmitted, true, "controller trigger on Submit submits the Exit Ticket");
  assert.ok(formatVRTelemetryLines(state, computeSeismicModel(state.depthKm)).some((l) => l.includes("3/3")));
  applyVRAction(state, "toggle_exit");

  // Mystery: controller trigger on seismogram rows picks P then S; never fires console buttons
  applyVRAction(state, "cycle_mode");
  applyVRAction(state, "cycle_mode");
  assert.equal(state.mode, "mystery");
  const depthBefore = state.depthKm;
  const rowY = { A: 180, B: 320, C: 460 };
  for (const st of state.stations) {
    const xP = 32 + (st.arrivals.tP / 1600) * (1024 - 64);
    const xS = 32 + (st.arrivals.tS / 1600) * (1024 - 64);
    trigger("seismogram", xP / 1024, rowY[st.id]);
    trigger("seismogram", xS / 1024, rowY[st.id]);
  }
  assert.equal(state.mysteryRingCount, 3, "controller picks on the seismogram board build 3 rings");
  assert.equal(state.depthKm, depthBefore);
  trigger("seismogram", u600, y600);
  assert.equal(state.depthKm, depthBefore, "seismogram board trigger must never fire a console button");

  // Every ray query only tested the board it belongs to (no board shares the console target list)
  assert.ok(testedTargets.every((names) => names.length <= 1 || !names.includes("console") || names.every((n) => n === "console")));
  assert.ok(!testedTargets.some((names) => names.includes("console") && (names.includes("seismogram") || names.includes("telemetry"))));
  input.dispose();
});

test("Audit fixes: Recenter button on row 4, completion card on Exit submit, Step 1 goal, B/Y hint, GLB & CC-1 wiring", () => {
  const recBtn = CONSOLE_BUTTONS.find((b) => b.id === "recenter");
  assert.ok(recBtn, "Recenter button must exist in CONSOLE_BUTTONS");
  assert.ok(recBtn.w >= 112 && recBtn.h >= 112, "Recenter button must be >= 112x112");
  const hit = hitTestConsoleUV((recBtn.x + recBtn.w / 2) / 1024, 1 - (recBtn.y + recBtn.h / 2) / 768);
  assert.equal(hit.id, "recenter");

  const st = createVRState({ mode: "guided", depthKm: 10 });
  st.consoleVisible = false;
  applyVRAction(st, "recenter", 1000);
  assert.equal(st.recenterCount, 1);
  assert.equal(st.consoleVisible, true, "Recenter should restore console visibility");

  applyVRAction(st, "toggle_exit");
  applyVRAction(st, "exit_submit");
  assert.equal(st.exitSubmitted, true);

  const hudCode = readFileSync("public/seismic-waves/vr/swv-hud.js", "utf8");
  assert.ok(hudCode.includes("SHOW TEACHER - COMPLETION CARD"));
  assert.ok(hudCode.includes("Goal: find out what seismic waves reveal about Earth's layers."));
  assert.ok(hudCode.includes("Trigger: Select | Grip: Rotate globe | R-Stick: 30 deg turn | L-X: P/S | B: Hide console"));

  const sceneCode = readFileSync("public/seismic-waves/vr/swv-scene.js", "utf8");
  assert.ok(sceneCode.includes("Press B to show console"));
  assert.ok(sceneCode.includes("seismic_pedestal.glb"));
  assert.ok(sceneCode.includes("seismometer_station.glb"));
  assert.ok(sceneCode.includes("MeshoptDecoder"));
  assert.ok(sceneCode.includes("PMREMGenerator"));

  const inputCode = readFileSync("public/seismic-waves/vr/swv-input.js", "utf8");
  assert.ok(inputCode.includes("st.ray.visible = true"));
  assert.ok(inputCode.includes("\"recenter\""));
});
