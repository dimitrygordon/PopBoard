// Round 2 behavioral tests for Socrates' PR #298 review: items 1, 3, 4 and 6.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as V from "../public/spaceships/ss-vr-model.js";

const root = new URL("../", import.meta.url);
const read = (p) => readFileSync(new URL(p, root), "utf8");

function memoryStorage() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}

test("item 1: size check choices carry no measurements, feedback explains the sizes", () => {
  for (const c of V.SIZE_QUIZ.choices) assert.doesNotMatch(c.label, /\d/, c.label);
  assert.doesNotMatch(V.SIZE_QUIZ.question, /\d/);
  const btns = V.panelButtons(true, { view: "challenge", complete: false });
  const choices = btns.filter((b) => b.id.startsWith("quiz-"));
  assert.equal(choices.length, 2);
  for (const b of choices) assert.doesNotMatch(b.label, /\d/, b.label);
  assert.match(V.SIZE_QUIZ.explain, /110\.6 m/);
  assert.match(V.SIZE_QUIZ.explain, /109 m/);
  const html = read("public/study-spaceship.html");
  const sat = html.match(/id="quizSaturnBtn"[^>]*>([^<]*)</)[1];
  const iss = html.match(/id="quizIssBtn"[^>]*>([^<]*)</)[1];
  assert.doesNotMatch(sat, /\d/);
  assert.doesNotMatch(iss, /\d/);
});

test("item 2: every goal asks the student to observe or compare", () => {
  for (const list of [V.CHALLENGE_GOALS, V.CHALLENGE_GOALS_DESKTOP]) {
    assert.equal(list.length, 4);
    for (const g of list) assert.match(g.label, /compare|find|decide|answer|view/i, g.label);
  }
});

test("item 3: mission progress persists across craft pages and completes on desktop", () => {
  const store = memoryStorage();
  // Page 1: Lunar Module. Desktop scale toggle, Closer, wrong then right quiz answer.
  let s = V.loadChallengeState(store, "apollo-lunar-module");
  s = V.recordChallengeEvent(s, { type: "toggleScale" });
  s = V.recordChallengeEvent(s, { type: "moveDistance" });
  s = V.recordChallengeEvent(s, { type: "answerQuiz", choice: "iss" });
  V.saveChallengeState(store, s);

  // Page 2: Saturn V. Progress carries over and the visit is added.
  s = V.loadChallengeState(store, "saturn-v");
  let prog = V.challengeProgress(s, { desktop: true });
  assert.equal(prog.doneCount, 2, "scale and closer survive navigation; wrong answer does not count");
  assert.deepEqual(s.visited, ["apollo-lunar-module", "saturn-v"]);

  // Page 3: ISS completes the 3-craft goal, then the correct answer finishes the mission.
  V.saveChallengeState(store, s);
  s = V.loadChallengeState(store, "iss");
  s = V.recordChallengeEvent(s, { type: "answerQuiz", choice: "saturn-v" });
  V.saveChallengeState(store, s);
  prog = V.challengeProgress(V.loadChallengeState(store, "iss"), { desktop: true });
  assert.equal(prog.doneCount, 4);
  assert.equal(prog.complete, true);

  V.clearChallengeState(store);
  assert.equal(V.challengeProgress(V.loadChallengeState(store, "iss")).doneCount, 0);

  // Corrupt storage falls back to a fresh state.
  store.setItem(V.CHALLENGE_STORE_KEY, "{not json");
  assert.deepEqual(V.loadChallengeState(store, null), V.createChallengeState(null));

  const viewer = read("public/spaceships/ss-viewer.js");
  assert.match(viewer, /sessionStorage/);
  assert.match(viewer, /type: "toggleScale"/);
  assert.match(viewer, /type: "moveDistance"/);
  assert.match(read("public/spaceships/ss-vr.js"), /loadChallengeState\(store/);
});

test("item 4: a wrong choice never gets a check mark", () => {
  let s = V.createChallengeState("iss");
  assert.equal(V.quizChoiceMark("saturn-v", s), "");
  assert.equal(V.quizChoiceMark("iss", s), "");
  const wrong = V.recordChallengeEvent(s, { type: "answerQuiz", choice: "iss" });
  assert.equal(V.quizChoiceMark("iss", wrong), "wrong");
  assert.equal(V.quizChoiceMark("saturn-v", wrong), "");
  const right = V.recordChallengeEvent(wrong, { type: "answerQuiz", choice: "saturn-v" });
  assert.equal(V.quizChoiceMark("saturn-v", right), "correct");
  assert.equal(V.quizChoiceMark("iss", right), "");
  assert.match(V.SIZE_QUIZ.retry, /Try again/);
  const vr = read("public/spaceships/ss-vr.js");
  assert.match(vr, /mark === "wrong" \? \("✕ " \+ r\.label\)/);
  assert.match(read("public/spaceships/spaceships.css"), /data-mark="wrong"\]::before \{ content: "\\2715/);
});

test("item 6: the xrsim preview reports craft changes so the header title follows Next and Prev", () => {
  const vr = read("public/spaceships/ss-vr.js");
  const viewer = read("public/spaceships/ss-viewer.js");
  assert.match(vr, /viewer\.setOnCraft\(opts\.onCraft \|\| null\)/);
  const sim = viewer.slice(viewer.indexOf("async function startXrsim"));
  assert.match(sim, /onCraft: async \(next\) =>/);
  assert.match(sim, /paintCraft\(next\)/);
  const paint = viewer.slice(viewer.indexOf("function paintCraft"), viewer.indexOf("function applyCameraAttrs"));
  assert.match(paint, /\$\("hudTitle"\)\.textContent = craft\.name/);
  assert.match(paint, /document\.title = craft\.name/);
});

test("item 9: xrsim does not load model-viewer, so only one three.js loads", () => {
  const html = read("public/study-spaceship.html");
  assert.doesNotMatch(html, /<script type="module" src="vendor\/model-viewer\/model-viewer\.min\.js">/);
  assert.match(html, /get\("xrsim"\) !== "1"/);
});
