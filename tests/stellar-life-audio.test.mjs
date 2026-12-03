// Stellar Life sound: Narration (pre-recorded Grok Leo clips) and Music (Web Audio score), both off by default.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { SOUND_DEFAULTS, STAGE_IDS, STAGE_MOOD, MOODS, SN_PEAK, PULSE_HZ, clipUrl, narrationTarget, applyRate, musicState, snEnvelope, moodFor, createStellarAudio } from "../public/stellar-life/sl-audio.js";
import { uiModel } from "../public/stellar-life/sl-ui.js";
import { createFlow } from "../public/stellar-life/sl-flow.js";
import { prepareTracks } from "../public/stellar-life/sl-data.js";
import { soundToggles } from "../public/stellar-life/sl-xrpanel.js";
import { PULSAR_SPIN, PULSAR_SPIN_CALM } from "../public/stellar-life/sl-world.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PUB = join(ROOT, "public");
const S = JSON.parse(readFileSync(join(PUB, "stellar-life/data/stages.json"), "utf8"));
const STAGES = [...S.formation, ...Object.values(S.tracks).flat()];
const byId = Object.fromEntries(STAGES.map((s) => [s.id, s]));

/** A stand-in for HTMLAudioElement: records play/pause/seek, can be made to fail like a missing file. */
function fakeAudioClass(failIds = new Set()) {
  const made = [];
  class FakeAudio {
    constructor() { this.paused = true; this.currentTime = 0; this.duration = 9; this.playbackRate = 1; this.preservesPitch = false; this.ls = {}; made.push(this); }
    addEventListener(k, f) { (this.ls[k] ||= []).push(f); }
    set src(v) { this._src = v; const id = v.match(/([A-Z]\d)\.mp3$/)[1]; if (failIds.has(id)) (this.ls.error || []).forEach((f) => f()); }
    get src() { return this._src; }
    play() { this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
    removeAttribute() {}
  }
  return { FakeAudio, made };
}
const frame = (id, t, o = {}) => ({ screen: "stage", stage: byId[id], next: null, t, speed: 1, playing: true, phase: "play", holding: false, calm: false, ...o });

test("both sound toggles default OFF, in the controller, the page and the headset panel", () => {
  assert.deepEqual({ ...SOUND_DEFAULTS }, { narration: false, music: false });
  const a = createStellarAudio({ AudioImpl: fakeAudioClass().FakeAudio, AudioContextImpl: null });
  assert.equal(a.state.narration, false); assert.equal(a.state.music, false);
  const html = readFileSync(join(PUB, "study-stellar-life.html"), "utf8");
  for (const id of ["slNarr", "slMusic"]) assert.match(html, new RegExp(`id="${id}"[^>]*aria-pressed="false"`));
  // they sit in the same top bar as Numbers and Calm lines, right after Calm lines
  const top = html.slice(html.indexOf('id="slTop"'), html.indexOf("</header>"));
  assert.ok(top.indexOf('id="slHelp"') < top.indexOf('id="slCalm"') && top.indexOf('id="slCalm"') < top.indexOf('id="slNarr"') && top.indexOf('id="slNarr"') < top.indexOf('id="slMusic"'));
  const T = soundToggles({ calm: false });
  assert.deepEqual(T.map((t) => [t.id, t.label, t.on]), [["calm", "Calm lines", false], ["narration", "Narration", false], ["music", "Music", false]]);
});

test("the toggles are independent", () => {
  const a = createStellarAudio({ AudioImpl: fakeAudioClass().FakeAudio, AudioContextImpl: null });
  a.setNarration(true); assert.deepEqual({ ...a.state }, { narration: true, music: false });
  a.setMusic(true); a.setNarration(false); assert.deepEqual({ ...a.state }, { narration: false, music: true });
  const T = soundToggles({ calm: true, sound: { narration: false, music: true } });
  assert.deepEqual(T.map((t) => t.on), [true, false, true]); assert.equal(T[2].label, "Music: on");
});

test("uiModel carries the sound state to the headset panel", () => {
  const flow = createFlow(S, prepareTracks(JSON.parse(readFileSync(join(PUB, "stellar-life/data/tracks.json"), "utf8"))));
  const M = uiModel(flow, { calm: false, sound: { narration: true, music: false } });
  assert.deepEqual(M.sound, { narration: true, music: false });
  assert.deepEqual(uiModel(flow, {}).sound, { narration: false, music: false });
});

test("speed sync: the same recording plays at 0.5x, 1x, 2x and 4x with pitch kept", () => {
  for (const sp of [0.5, 1, 2, 4]) {
    const el = { playbackRate: 1, preservesPitch: false, mozPreservesPitch: false, webkitPreservesPitch: false };
    assert.equal(applyRate(el, sp), sp); assert.equal(el.playbackRate, sp);
    assert.equal(el.preservesPitch, true); assert.equal(el.mozPreservesPitch, true); assert.equal(el.webkitPreservesPitch, true);
  }
  const { FakeAudio, made } = fakeAudioClass(); const a = createStellarAudio({ AudioImpl: FakeAudio, AudioContextImpl: null });
  a.setNarration(true);
  for (const sp of [0.5, 1, 2, 4]) { a.update(frame("H5", 0.25, { speed: sp })); assert.equal(made[0].playbackRate, sp); assert.equal(made[0].preservesPitch, true); }
});

test("narration follows the stage clock: t * dur, pause, scrub, restart, hold and hub exit", () => {
  const { FakeAudio, made } = fakeAudioClass(); const a = createStellarAudio({ AudioImpl: FakeAudio, AudioContextImpl: null });
  a.update(frame("F1", 0.1)); assert.equal(made.length, 0, "off by default: nothing loads");
  a.setNarration(true);
  a.update(frame("F1", 0.5, { next: byId.F2 })); const el = made[0];
  assert.match(el.src, /audio\/F1\.mp3$/); assert.equal(made[1] && made[1].src.endsWith("F2.mp3"), true, "next clip preloaded");
  assert.equal(el.paused, false); assert.ok(Math.abs(el.currentTime - 4.5) < 1e-9, "9 s stage at t=0.5 is 4.5 s in");
  a.update(frame("F1", 0.5, { playing: false })); assert.equal(el.paused, true, "pause");
  a.update(frame("F1", 0.2, { playing: false })); assert.ok(Math.abs(el.currentTime - 4.5) < 1e-9, "scrub while paused does not seek yet (Dec 2026: resume places it once)");
  a.update(frame("F1", 0.8)); assert.ok(Math.abs(el.currentTime - 7.2) < 1e-9, "resume after a scrub seeks once to the new spot"); assert.equal(el.paused, false);
  a.update(frame("F1", 0, {})); assert.equal(el.currentTime, 0, "restart");
  a.update(frame("F1", 0.3, { holding: true })); assert.equal(el.paused, true, "the S7-style hold pauses the voice");
  a.update(frame("F2", 0.05)); assert.equal(el.paused, true); assert.equal(a.currentId, "F2");
  a.update({ screen: "hub", stage: null }); assert.ok(made.every((m) => m.paused), "hub exit stops it");
  assert.equal(narrationTarget({ dur: 12 }, 0.5), 6); assert.equal(narrationTarget({ dur: 12 }, 2), 12);
});

test("all 33 stages map to a clip, and every clip is present and fits its stage", () => {
  assert.equal(STAGE_IDS.length, 33); assert.deepEqual([...STAGE_IDS].sort(), STAGES.map((s) => s.id).sort());
  for (const id of STAGE_IDS) {
    assert.equal(clipUrl(id), `audio/${id}.mp3`);
    const f = join(PUB, "stellar-life/audio", id + ".mp3"); assert.ok(existsSync(f), `missing ${f}`);
    const b = readFileSync(f); assert.ok(b.length > 4000 && b.length < 200 * 1024, `${id}.mp3 is ${b.length} bytes`);
  }
});

test("missing audio files fail silently and are not retried", () => {
  const { FakeAudio, made } = fakeAudioClass(new Set(["H5"])); const a = createStellarAudio({ AudioImpl: FakeAudio, AudioContextImpl: null });
  a.setNarration(true);
  assert.doesNotThrow(() => { a.update(frame("H5", 0.2)); a.update(frame("H5", 0.3)); });
  assert.ok(a.missing.has("H5")); assert.equal(made.length, 1, "no retry");
  const none = createStellarAudio({ AudioImpl: null, AudioContextImpl: null }); none.setNarration(true); none.setMusic(true);
  assert.doesNotThrow(() => none.update(frame("F1", 0.5)));
});

test("scene to music mood: every stage has a mood from Dimitry's brief", () => {
  for (const id of STAGE_IDS) assert.ok(MOODS[STAGE_MOOD[id]], id);
  const want = { cloud: ["F1", "F2", "F3", "F4"], ignite: ["F5"], giant: ["S2", "S5", "T2", "T5", "H2", "V2"], collapse: ["H4", "V4"], nebula: ["S6", "T6"], wd: ["S7", "R3"], pulsar: ["H6"], bh: ["V6"] };
  for (const [mood, ids] of Object.entries(want)) for (const id of ids) assert.equal(moodFor(id), mood, id);
  for (const id of ["S1", "T1", "H1", "V1", "R1"]) assert.match(moodFor(id), /^ms/);
  assert.equal(moodFor("H1"), "msDeep"); assert.equal(moodFor("S1"), "msWarm");
  // formation brightens as the protostar contracts
  const c = ["F1", "F2", "F3", "F4"].map((id) => musicState(byId[id], 0.5).cutoff); for (let i = 1; i < c.length; i++) assert.ok(c[i] > c[i - 1]);
  // core collapse tension rises toward t = 1
  assert.ok(musicState(byId.H4, 0.9).tension > musicState(byId.H4, 0.4).tension); assert.equal(musicState(byId.H4, 0).tension, 0);
  // pulsar pulse matches the two beams' sweep rate
  assert.equal(PULSE_HZ.normal, 2 * PULSAR_SPIN); assert.equal(PULSE_HZ.calm, 2 * PULSAR_SPIN_CALM);
  assert.equal(musicState(byId.H6, 0.5).pulseHz, 1); assert.equal(musicState(byId.H6, 0.5, { calm: true }).pulseHz, 0.1); assert.equal(musicState(byId.S1, 0.5).pulseHz, 0);
});

test("the supernova swell peaks on the flash and fades into a calm tail", () => {
  const p = SN_PEAK.H5; assert.equal(snEnvelope("H5", p), 1);
  assert.ok(snEnvelope("H5", p / 2) < 1 && snEnvelope("H5", 0.5) < 0.35 && snEnvelope("H5", 0.95) < 0.05);
  const at = (t) => musicState(byId.H5, t);
  assert.ok(at(p).level > at(0.6).level && at(p).cutoff > at(0.6).cutoff && at(p).sub > at(0.6).sub);
  // the peak is the loudest moment of the whole score
  const peak = at(p).level; for (const id of STAGE_IDS) for (const t of [0, 0.25, 0.5, 0.75, 1]) assert.ok(musicState(byId[id], t).level <= peak + 1e-9, id + t);
  assert.ok(snEnvelope("V5", SN_PEAK.V5) < 1, "the 40 Sun ghost shell is gentler"); assert.equal(snEnvelope("S1", 0.5), 0);
  // nothing harsh: the brightest filter stays warm
  for (const m of Object.values(MOODS)) assert.ok(m.cut[1] <= 3000);
});

test("the browser never calls text-to-speech or carries a key", () => {
  const src = readFileSync(join(PUB, "stellar-life/sl-audio.js"), "utf8");
  assert.doesNotMatch(src, /api\.x\.ai|XAI_API_KEY|speechSynthesis/);
  assert.match(readFileSync(join(ROOT, "tools/gen-stellar-life-audio.mjs"), "utf8"), /process\.env\.XAI_API_KEY/);
});
