// Stellar Life VR fixes (Dec 2026, Dimitry on the Quest):
//  1. picking a star left the whole star-selection gallery drawn over the running life;
//  2. the narration cut in and out and repeated itself while the view stuttered.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createStellarAudio, DRIFT_MAX_S, DRIFT_COOLDOWN_MS, SCORE_STEP_S, IDLE_SUSPEND_MS, VERB_TAPS } from "../public/stellar-life/sl-audio.js";
import { hubShown, SHELF } from "../public/stellar-life/sl-lanes.js";
import { XRPanel, PANEL_REDRAW_MS } from "../public/stellar-life/sl-xrpanel.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUB = join(ROOT, "public");
const SRC = (f) => readFileSync(join(PUB, "stellar-life", f), "utf8");
const S = JSON.parse(readFileSync(join(PUB, "stellar-life/data/stages.json"), "utf8"));
const byId = Object.fromEntries([...S.formation, ...Object.values(S.tracks).flat()].map((s) => [s.id, s]));

// ---------------- 1. the gallery never stays over a running life ----------------
test("hub: the shelf shows on the gallery and during the fly-in only", () => {
  assert.equal(hubShown(null, false), true, "gallery");
  assert.equal(hubShown(null, true), true);
  assert.equal(hubShown({ kind: "life" }, true), true, "the picked lane is still flying in");
  assert.equal(hubShown({ kind: "life" }, false), false, "the life is running: no shelf");
  // the life starts part-way through the fly-in, which is why visibility has to be decided every frame, not once per scene switch
  assert.ok(SHELF.playAt < SHELF.flySec);
});

test("hub: sl-main sets hub.visible every frame and runs the shelf only while it shows", () => {
  const src = SRC("sl-main.js");
  const show = src.slice(src.indexOf("function showScene(sc)"), src.indexOf("// ---------------- WebXR"));
  assert.doesNotMatch(show, /hub\.visible\s*=/, "showScene no longer latches the shelf on during the fly-in");
  const fr = src.slice(src.indexOf("function frame(now)"), src.indexOf("function stageSpan()"));
  assert.match(fr, /hub\.visible = hubShown\(sc, lanes\.flying\)/);
  assert.match(fr, /const hubOn = hubShown\(sc, lanes\.flying\);\s*\n\s*if \(hubOn\) \{[^\n]*\n[^\n]*\n\s*hubFrame\(/, "hubFrame is gated by the shelf, not chained to the giant push-back branch");
  assert.doesNotMatch(fr, /life\.push > 0\) \{[^\n]*\}\s*\n\s*else \{ const ph/, "the PR #217 else chain is gone");
});

// ---------------- 2. narration: no per-frame re-seek loop ----------------
/** A Quest-like <audio>: a seek takes seekFrames frames, currentTime does not move while it decodes, then playback runs in real time. */
function questAudio(seekFrames = 12) {
  const made = [];
  class QAudio {
    constructor() { Object.assign(this, { paused: true, ended: false, _t: 0, duration: 120, playbackRate: 1, preservesPitch: false, readyState: 4, seeking: false, _pend: null, _left: 0, seekCount: 0, backSeeks: 0, plays: 0 }); made.push(this); }
    addEventListener() {} removeAttribute() {}
    set src(v) { this._src = v; } get src() { return this._src; }
    get currentTime() { return this._t; }
    set currentTime(v) { this.seekCount++; if (v < this._t - 0.01) this.backSeeks++; this._pend = v; this._left = seekFrames; this.seeking = true; this.readyState = 2; this.ended = false; }
    play() { this.paused = false; this.plays++; return Promise.resolve(); }
    pause() { this.paused = true; }
    step(dt) {
      if (this.seeking) { if (--this._left <= 0) { this._t = this._pend; this.seeking = false; this.readyState = 4; } return; }
      if (!this.paused) { this._t += dt * this.playbackRate; if (this._t >= this.duration) { this._t = this.duration; this.paused = true; this.ended = true; } }
    }
  }
  return { QAudio, made };
}

test("narration: a hitching headset never starts a re-seek loop (the voice plays on at playbackRate)", () => {
  for (const speed of [1, 2, 4]) {
    let clock = 0; const { QAudio, made } = questAudio(); const a = createStellarAudio({ AudioImpl: QAudio, AudioContextImpl: null, now: () => clock * 1000 });
    a.setNarration(true);
    const st = { ...byId.H2, dur: 150 }; let t = 0;
    for (let i = 0; i < 72 * 20; i++) {   // 20 s at 72 Hz
      const real = (i % 36 === 0) ? 0.3 : 1 / 72;   // a 300 ms hitch every half second (the frame step is capped at 0.1 s, so the stage clock falls behind)
      clock += real; t = Math.min(1, t + Math.min(0.1, real) * speed / st.dur);
      a.update({ screen: "stage", stage: st, next: null, t, speed, playing: true, phase: "play", holding: false, calm: false });
      made[0].step(real);
    }
    const el = made[0];
    // the clock lost about 8 s to hitches; the old 0.35 s rule seeked 50 to 80 times in these 20 s, each one replaying words
    assert.ok(el.seekCount <= 1, `${speed}x: ${el.seekCount} seeks in 20 s`);
    assert.equal(el.backSeeks, 0, `${speed}x: the voice never jumps back to repeat words (it waits for the picture instead)`);
    assert.ok(Math.abs(el.currentTime - t * st.dur) < DRIFT_MAX_S * speed + 0.2, `${speed}x: still with the picture (${el.currentTime.toFixed(2)} vs ${(t * st.dur).toFixed(2)}, ended ${el.ended})`);
  }
});

test("narration: never seeks while a seek is still running, and seeks only on start, scrub, restart or resume", () => {
  let clock = 0; const { QAudio, made } = questAudio(30); const a = createStellarAudio({ AudioImpl: QAudio, AudioContextImpl: null, now: () => clock * 1000 });
  a.setNarration(true); const st = byId.S2; const F = (t, o = {}) => ({ screen: "stage", stage: st, next: null, t, speed: 1, playing: true, phase: "play", holding: false, calm: false, ...o });
  const run = (n, t0, o) => { let t = t0; for (let i = 0; i < n; i++) { clock += 1 / 72; a.update(F(t, o)); made[0] && made[0].step(1 / 72); t += o && o.playing === false ? 0 : 1 / 72 / st.dur; } return t; };
  let t = run(10, 0.5); const el = made[0]; assert.equal(el.seekCount, 1, "placed once at the start (t = 0.5)");
  t = run(200, t); assert.equal(el.seekCount, 1, "no re-seek while the 30-frame seek decodes or after");
  run(300, t, { playing: false }); assert.equal(el.seekCount, 1, "pause: no seeks, however long");
  run(200, 0.1, { playing: false }); assert.equal(el.seekCount, 1, "scrub while paused: waits for resume");
  run(5, 0.1); assert.equal(el.seekCount, 2, "resume places it once");
  t = run(100, 0.1); a.resync(); run(5, 0.8); assert.equal(el.seekCount, 3, "a scrub (resync) places it once");
});

test("narration: a clip that finished a touch early is not started over from the top", () => {
  let clock = 0; const { QAudio, made } = questAudio(0); const a = createStellarAudio({ AudioImpl: QAudio, AudioContextImpl: null, now: () => clock * 1000 });
  a.setNarration(true); const st = byId.S2;
  const F = (sec) => ({ screen: "stage", stage: st, t: sec / st.dur, speed: 1, playing: true, phase: "play" });
  a.update(F(19.5)); const el = made[0]; assert.equal(el.seekCount, 1, "placed at 19.5 s");
  el.seeking = false; el.readyState = 4; el.duration = 20; el._t = 20; el.paused = true; el.ended = true;   // the voice ran ahead and ended
  for (let i = 0; i < 30; i++) { clock += 1 / 72; a.update(F(19.5 + i / 72)); }
  assert.equal(el.seekCount, 1);
  assert.equal(el.plays, 1, "no replay from the top");
});

// ---------------- 2b. music: light on the headset CPU ----------------
function fakeCtx() {
  const log = { ramps: 0, convolvers: 0, delays: 0, suspends: 0, resumes: 0, nodes: 0 };
  const param = (v = 0) => ({ value: v, setTargetAtTime() { log.ramps++; }, cancelScheduledValues() {} });
  const node = (extra = {}) => { log.nodes++; return { connect() {}, disconnect() {}, start() {}, stop() {}, gain: param(1), frequency: param(440), detune: param(0), Q: param(1), delayTime: param(0), type: "", ...extra }; };
  class Ctx {
    constructor() { this.currentTime = 0; this.state = "running"; this.sampleRate = 48000; this.destination = node(); }
    createGain() { return node(); } createBiquadFilter() { return node(); } createOscillator() { return node(); }
    createDelay() { log.delays++; return node(); }
    createConvolver() { log.convolvers++; return node({ buffer: null }); }
    createBuffer() { throw new Error("no impulse buffers"); }
    suspend() { log.suspends++; this.state = "suspended"; return Promise.resolve(); }
    resume() { log.resumes++; this.state = "running"; return Promise.resolve(); }
  }
  return { Ctx, log };
}

test("music: no convolution hall, no per-frame ramps, and the context sleeps when silent", () => {
  assert.doesNotMatch(SRC("sl-audio.js"), /createConvolver|createBuffer/, "no ConvolverNode or big impulse buffer");
  assert.equal(VERB_TAPS.length, 3);
  let clock = 0; const { Ctx, log } = fakeCtx(); const a = createStellarAudio({ AudioImpl: null, AudioContextImpl: Ctx, now: () => clock * 1000 });
  a.setMusic(true); const st = byId.S1; let ctxRef = null;
  const F = (t, o = {}) => ({ screen: "stage", stage: st, t, speed: 1, playing: true, phase: "play", holding: false, calm: false, ...o });
  // 10 s playing at 72 Hz
  let r0 = log.ramps; for (let i = 0; i < 720; i++) { clock += 1 / 72; a.update(F(i / 720 * 0.5)); }
  const playing = log.ramps - r0; assert.equal(log.convolvers, 0); assert.ok(log.delays >= 3);
  assert.ok(playing < 720, `playing: ${playing} ramps in 720 frames (old code: about 1300)`);
  assert.ok(playing <= (10 / SCORE_STEP_S) * 4, `only settings that moved: ${playing}`);
  // 10 s paused: one fade, then the context suspends
  r0 = log.ramps; for (let i = 0; i < 720; i++) { clock += 1 / 72; a.update(F(0.5, { playing: false })); }
  assert.ok(log.ramps - r0 <= 1, `paused: ${log.ramps - r0} ramps in 720 frames (old code: 720)`);
  assert.equal(log.suspends, 1, `suspended after ${IDLE_SUSPEND_MS} ms of silence`);
  for (let i = 0; i < 5; i++) { clock += 1 / 72; a.update(F(0.5)); } assert.equal(log.resumes, 1, "wakes on play");
  a.setMusic(false); for (let i = 0; i < 400; i++) { clock += 1 / 72; a.update(F(0.6)); } assert.equal(log.suspends, 2, "Music off: sleeps again");
  a.unlock(); assert.equal(log.resumes, 1, "a click does not wake it while Music is off");
});

// ---------------- 2c. the headset panel does not repaint its 6 MB texture every motion step ----------------
test("XR panel: unforced repaints at most every PANEL_REDRAW_MS; hover and clicks repaint at once", () => {
  const p = Object.create(XRPanel.prototype); let draws = 0;
  Object.assign(p, { pose: "lectern", key: "", last: 0, hover: null, tex: { needsUpdate: false }, drawShort() { draws++; } });
  const M = (n) => ({ title: "x", readouts: [["Age", String(n)]] });
  let now = 1000; p.draw(M(0), null, now); assert.equal(draws, 1);
  for (let i = 1; i <= 72; i++) { now += 1000 / 72; p.draw(M(i), { live: false }, now); }   // a readout that changes every frame for 1 s
  assert.ok(draws <= 1 + Math.ceil(1000 / PANEL_REDRAW_MS), `${draws} repaints in 1 s (old: 73)`);
  const d0 = draws; p.hover = "play"; now += 5; p.draw(M(99), null, now); assert.equal(draws, d0 + 1, "hover repaints at once");
  now += 5; p.draw(M(100), null, now, true); assert.equal(draws, d0 + 2, "a click (force) repaints at once");
});
