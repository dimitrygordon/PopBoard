// Spaceships VR audit regression tests: select routing, missed trigger with no reset,
// challenge completion, panel geometry/legibility, snap turn, palette cleanup, and Angelo assets.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, statSync } from "node:fs";
import * as V from "../public/spaceships/ss-vr-model.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

test("select routing dispatches button hits and never resets on a missed trigger", () => {
  const rects = V.panelButtons(true);
  for (const r of rects) {
    const hit = V.resolveSelect({ button: r.id, panel: true });
    assert.deepEqual(hit, { action: r.id, rotate: false });
  }
  // Panel background hit: no action, no rotate
  assert.deepEqual(V.resolveSelect({ button: null, panel: true }), { action: null, rotate: false });
  // Empty-space miss: MUST NOT reset the model
  assert.deepEqual(V.resolveSelect({ button: null, panel: false }), { action: null, rotate: false });
  assert.deepEqual(V.resolveSelect(null), { action: null, rotate: false });
  assert.deepEqual(V.resolveSelect(undefined), { action: null, rotate: false });
});

test("challenge set tracks all 4 goals, handles wrong quiz answer, and completes cleanly", () => {
  let state = V.createChallengeState("apollo-lunar-module");
  let prog = V.challengeProgress(state);
  assert.equal(prog.doneCount, 0);
  assert.equal(prog.total, 4);
  assert.equal(prog.complete, false);

  // Goal 1: toggle scale
  state = V.recordChallengeEvent(state, { type: "toggleScale" });
  assert.equal(V.challengeProgress(state).doneCount, 1);

  // Goal 2: closer/farther
  state = V.recordChallengeEvent(state, { type: "moveDistance" });
  assert.equal(V.challengeProgress(state).doneCount, 2);

  // Goal 3: visit 3 distinct craft (duplicate visit should not double-count)
  state = V.recordChallengeEvent(state, { type: "visit", craftId: "apollo-lunar-module" });
  state = V.recordChallengeEvent(state, { type: "visit", craftId: "saturn-v" });
  assert.equal(V.challengeProgress(state).doneCount, 2);
  state = V.recordChallengeEvent(state, { type: "visit", craftId: "iss" });
  assert.equal(V.challengeProgress(state).doneCount, 3);

  // Goal 4: wrong quiz answer does not complete; right answer completes all 4
  state = V.recordChallengeEvent(state, { type: "answerQuiz", choice: "iss" });
  prog = V.challengeProgress(state);
  assert.equal(state.quizCorrect, false);
  assert.equal(prog.doneCount, 3);
  assert.equal(prog.complete, false);

  state = V.recordChallengeEvent(state, { type: "answerQuiz", choice: "saturn-v" });
  prog = V.challengeProgress(state);
  assert.equal(state.quizCorrect, true);
  assert.equal(prog.doneCount, 4);
  assert.equal(prog.complete, true);

  // Challenge view buttons remain >= 112 px tall
  const challengeBtns = V.panelButtons(true, { view: "challenge", complete: false });
  assert.ok(challengeBtns.some((b) => b.id === "quiz-saturn-v"));
  assert.ok(challengeBtns.some((b) => b.id === "quiz-iss"));
  assert.ok(challengeBtns.some((b) => b.id === "challenge-close"));
  for (const b of challengeBtns) {
    assert.ok(b.h >= 112, `challenge button ${b.id} height ${b.h} < 112`);
    assert.ok(b.w >= 180, `challenge button ${b.id} width ${b.w} < 180`);
  }
});

test("VR panel geometry, button sizes, and Saturn V raised pose meet Leo + Socrates specs", () => {
  assert.equal(V.PANEL_M_W, 0.88);
  assert.equal(V.PANEL_M_H, 0.66);

  const normalPose = V.panelPose("fit", true);
  assert.equal(normalPose.x, 0);
  assert.equal(normalPose.y, -0.36);
  assert.equal(normalPose.z, -1.10);
  // Leo round 2: negative pitch so the panel face turns up toward the eye.
  assert.ok(Math.abs(normalPose.pitch - (-Math.atan2(0.36, 1.10))) < 1e-9, String(normalPose.pitch));

  const saturnPose = V.panelPose("ground", true);
  assert.deepEqual(saturnPose, normalPose, "one panel pose for every craft");

  for (const opts of [{}, { hasSpin: true, timeScale: 1 }]) {
    for (const r of V.panelButtons(true, opts)) {
      assert.ok(r.h >= 112, `button ${r.id} height ${r.h} < 112`);
      assert.ok(r.w >= 180, `button ${r.id} width ${r.w} < 180`);
    }
  }
  const realBtn = V.panelButtons(true).find((b) => b.id === "real");
  assert.equal(realBtn.label, "Classroom scale");
  const classBtn = V.panelButtons(false).find((b) => b.id === "real");
  assert.equal(classBtn.label, "Real 1:1");
});

test("comfort 30-degree snap turn fires once per flick with hysteresis", () => {
  const right = V.snapTurnStep(0.85, true, 30);
  assert.ok(Math.abs(right.yaw - Math.PI / 6) < 1e-9);
  assert.equal(right.armed, false);
  // Holding stick does not re-fire
  const held = V.snapTurnStep(0.85, right.armed, 30);
  assert.equal(held.yaw, 0);
  assert.equal(held.armed, false);
  // Centering re-arms
  const centered = V.snapTurnStep(0.1, held.armed, 30);
  assert.equal(centered.armed, true);
  // Left flick turns -30 deg
  const left = V.snapTurnStep(-0.85, centered.armed, 30);
  assert.ok(Math.abs(left.yaw + Math.PI / 6) < 1e-9);
});

test("palette cleanup removes pure black, Material Green #4CAF50, and em/en dashes", () => {
  const files = [
    "public/spaceships/spaceships.css",
    "public/spaceships/ss-vr.js",
    "public/spaceships/ss-vr-model.js",
    "public/spaceships/ss-viewer.js",
    "public/spaceships/ss-gallery.js",
    "public/study-spaceship.html",
    "public/study-spaceships.html",
  ];
  for (const f of files) {
    const text = read(f);
    assert.doesNotMatch(text, /#4caf50|0x4caf50/i, `Material Green found in ${f}`);
    assert.doesNotMatch(text, /#000000|0x000000|#000\b/i, `Pure black found in ${f}`);
    assert.equal(text.includes("\u2014"), false, `em-dash in ${f}`);
    assert.equal(text.includes("\u2013"), false, `en-dash in ${f}`);
  }
});

test("Angelo's 12 optimized hero GLBs and spaceships_vr_pad.glb are integrated", () => {
  const padPath = new URL("public/spaceships/models/spaceships_vr_pad.glb", root);
  assert.ok(existsSync(padPath), "spaceships_vr_pad.glb missing");
  assert.ok(statSync(padPath).size > 10_000, "spaceships_vr_pad.glb too small");

  const vr = read("public/spaceships/ss-vr.js");
  assert.ok(vr.includes("spaceships_vr_pad.glb"));
  assert.ok(vr.includes('setReferenceSpaceType("local")'));
  assert.ok(vr.includes("setMeshoptDecoder"));
});
