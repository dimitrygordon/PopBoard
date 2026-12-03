// Stellar Life sound: two optional layers, both OFF until the student turns them on.
//  1. Narration: one pre-recorded clip per stage (Grok "Leo" voice, audio/<stageId>.mp3), locked to the stage clock (t * dur).
//     Speed changes play the same recording faster or slower (playbackRate, pitch preserved), so words stay with the pictures.
//  2. Music: a quiet ambient score made live with the Web Audio API. Warm, slow, low-passed pads in the spirit of a calm
//     meditation piece; no samples, nothing to license. The mood follows the scene, and the supernova swell lands on its flash.
// Missing audio files fail silently: the clip is marked missing and never retried.

export const SOUND_DEFAULTS = Object.freeze({ narration: false, music: false });
export const STAGE_IDS = Object.freeze(["F1", "F2", "F3", "F4", "F5", "R1", "R2", "R3", "S1", "S2", "S3", "S4", "S5", "S6", "S7",
  "T1", "T2", "T3", "T4", "T5", "T6", "H1", "H2", "H3", "H4", "H5", "H6", "V1", "V2", "V3", "V4", "V5", "V6"]);
export const DUCK_DB = -4;          // the score dips this much while the narrator speaks
export const MUSIC_LEVEL = 0.11;    // master gain: quiet under everything
/** The stage-time of the supernova flash (sl-world: the 15 Sun star's flash peaks inside t 0.02 to 0.12; the 40 Sun ghost shell is gentler). */
export const SN_PEAK = Object.freeze({ H5: 0.06, V5: 0.1 });
/** Beam sweeps per second: two beams on a rig turning PULSAR_SPIN (0.5 rev/s) or PULSAR_SPIN_CALM (0.05 rev/s) in sl-world. */
export const PULSE_HZ = Object.freeze({ normal: 1.0, calm: 0.1 });

/** Narration sync (Dec 2026): seek only to place a clip; a drift fix needs this much drift (s, times the speed) and this long between fixes. */
export const DRIFT_MAX_S = 1.5, DRIFT_COOLDOWN_MS = 6000, SEEK_EPS_S = 0.25, STAGE_JUMP_S = 1.0;
/** The light hall (seconds, feedback): three feedback delays instead of a long convolution impulse. */
export const VERB_TAPS = Object.freeze([[0.137, 0.6], [0.191, 0.56], [0.263, 0.52]]);
/** The score updates its sound settings this often (s), and only the ones that moved. */
export const SCORE_STEP_S = 0.25, IDLE_SUSPEND_MS = 2500;
export const clipUrl = (id, base = "audio/") => `${base}${id}.mp3`;
/** Where the narration should be, in seconds into the clip, for stage progress t (0..1) of a stage lasting dur seconds at 1x. */
export const narrationTarget = (stage, t) => Math.max(0, Math.min(1, t || 0)) * ((stage && stage.dur) || 10);
/** Play the same recording faster or slower without a pitch change. */
export function applyRate(el, speed) {
  const r = Math.max(0.25, Math.min(4, +speed || 1));
  if (!el) return r;
  if (el._slRate === r) return r; el._slRate = r;
  if ("preservesPitch" in el || !("mozPreservesPitch" in el || "webkitPreservesPitch" in el)) el.preservesPitch = true;
  if ("mozPreservesPitch" in el) el.mozPreservesPitch = true;
  if ("webkitPreservesPitch" in el) el.webkitPreservesPitch = true;
  if (el.playbackRate !== r) el.playbackRate = r;
  return r;
}

// ---------------- the score: moods, all in D (MIDI note numbers) ----------------
// Voicings stay open and consonant: sus2, add9, maj7/maj9, 6/9. Two chords per mood alternate slowly with the stage clock.
const D = { D2: 38, A2: 45, D3: 50, E3: 52, Fs3: 54, G3: 55, A3: 57, B3: 59, Cs4: 61, D4: 62, E4: 64, Fs4: 66, G4: 67, A4: 69, B4: 71, Cs5: 73, D5: 74, E5: 76, Fs5: 78, A5: 81, B5: 83 };
const G2 = 43, B2 = 47, E2 = 40;
export const MOODS = Object.freeze({
  cloud:     { chords: [[D.D3, D.A3, D.E4, D.A4], [D.D3, D.A3, D.E4, D.B4]], cut: [500, 1400], level: 0.55, shimmer: 0.25, period: 10 },
  ignite:    { chords: [[D.D3, D.A3, D.Fs4, D.Cs5, D.E5], [D.D3, D.A3, D.Fs4, D.A4, D.E5]], cut: [1200, 2600], level: 0.8, shimmer: 0.5, period: 8 },
  msWarm:    { chords: [[D.G3, D.D4, D.Fs4, D.A4, D.B4], [D.D3, D.A3, D.E4, D.Fs4, D.A4]], cut: [1100, 1500], level: 0.65, shimmer: 0.2, period: 9 },
  msMid:     { chords: [[D.D3, D.A3, D.Cs4, D.E4, D.Fs4], [G2, D.D3, D.B3, D.Fs4, D.A4]], cut: [1000, 1400], level: 0.65, shimmer: 0.2, period: 9 },
  msDeep:    { chords: [[D.D2, D.A2, D.Fs3, D.Cs4, D.E4], [G2, D.D3, D.Fs3, D.B3, D.E4]], cut: [800, 1200], level: 0.7, shimmer: 0.15, period: 10 },
  interior:  { chords: [[D.D3, D.A3, D.E4], [D.D3, D.G3, D.D4, D.E4]], cut: [700, 1000], level: 0.5, shimmer: 0.1, period: 8 },
  giant:     { chords: [[B2, D.Fs3, D.A3, D.Cs4, D.D4], [G2, D.D3, D.Fs3, D.B3, D.A4]], cut: [650, 1100], level: 0.75, shimmer: 0.12, period: 12 },
  collapse:  { chords: [[D.D2, D.A2, D.D3, D.E3], [D.D2, D.A2, D.D3, D.E3]], cut: [450, 1300], level: 0.55, shimmer: 0, period: 99 },
  supernova: { chords: [[D.D2, D.A2, D.Fs3, D.A3, D.E4, D.Fs4, D.Cs5], [G2, D.D3, D.B3, D.D4, D.Fs4, D.A4, D.E5]], cut: [900, 2600], level: 0.95, shimmer: 0.6, period: 12, sn: true },
  twopaths:  { chords: [[D.D2, D.A2, D.Fs3, D.E4, D.A4], [B2, D.Fs3, D.D4, D.A4]], cut: [700, 2000], level: 0.75, shimmer: 0.35, period: 12, sn: true },
  nebula:    { chords: [[D.D3, D.A4, D.E5, D.Fs5, D.B5], [D.D3, D.G4, D.D5, D.E5, D.A5]], cut: [2200, 3000], level: 0.45, shimmer: 0.55, period: 10 },
  wd:        { chords: [[D.D4, D.A4, D.E5], [D.D4, D.A4, D.Fs5]], cut: [1800, 2200], level: 0.32, shimmer: 0.3, period: 12 },
  pulsar:    { chords: [[E2, D.B3, D.D4, D.Fs4, D.A4], [E2, D.B3, D.D4, D.G4, D.B4]], cut: [900, 1300], level: 0.5, shimmer: 0.1, period: 10, pulse: D.B5 },
  bh:        { chords: [[D.D2, D.A2, D.E4], [D.D2, D.A2, D.D3]], cut: [380, 600], level: 0.55, shimmer: 0, period: 14 },
});
/** Which mood each of the 33 stages wears (Dimitry's brief, plus the cutaways and late main sequence filled in quietly). */
export const STAGE_MOOD = Object.freeze({
  F1: "cloud", F2: "cloud", F3: "cloud", F4: "cloud", F5: "ignite",
  R1: "msWarm", R2: "msWarm", R3: "wd",
  S1: "msWarm", S2: "giant", S3: "interior", S4: "giant", S5: "giant", S6: "nebula", S7: "wd",
  T1: "msMid", T2: "giant", T3: "interior", T4: "giant", T5: "giant", T6: "nebula",
  H1: "msDeep", H2: "giant", H3: "interior", H4: "collapse", H5: "supernova", H6: "pulsar",
  V1: "msDeep", V2: "giant", V3: "interior", V4: "collapse", V5: "twopaths", V6: "bh",
});
const SCENE_MOOD = { cloud: "cloud", collapse: "cloud", disk: "cloud", ignite: "ignite", star: "msWarm", cutaway: "interior", supernova: "supernova", twopaths: "twopaths", nebula: "nebula", wd: "wd", ns: "pulsar", bh: "bh" };
export const moodFor = (id, scene) => STAGE_MOOD[id] || SCENE_MOOD[scene] || "msWarm";
const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** The supernova swell: rises over the last moments before the flash, peaks on it, then a long calm tail (0..1). */
export function snEnvelope(id, t) {
  const p = SN_PEAK[id]; if (p == null) return 0;
  const gentle = id === "V5" ? 0.6 : 1;
  const up = sm(0, p, t), down = Math.exp(-Math.max(0, t - p) * 4);
  return gentle * (t <= p ? up : down);
}

/**
 * The whole score as numbers, from the stage alone (pure; tested). stageSec = t * dur, so scrubbing lands on the right chord.
 * Returns { mood, chordIdx, chord, cutoff, level, shimmer, sub, tension, pulseHz, pulseNote, peak }.
 */
export function musicState(stage, t = 0, { calm = false, formationIndex = null } = {}) {
  const id = stage && stage.id, scene = stage && stage.scene, mood = moodFor(id, scene), m = MOODS[mood];
  const dur = (stage && stage.dur) || 10, tt = Math.max(0, Math.min(1, t)), sec = tt * dur;
  const chordIdx = Math.floor(sec / m.period) % 2;
  let k = tt;                                                  // brightness progress inside the mood
  if (mood === "cloud") { const fi = formationIndex != null ? formationIndex : Math.max(0, ["F1", "F2", "F3", "F4"].indexOf(id)); k = (fi + tt) / 4; }   // slowly brightening as the protostar contracts
  if (mood === "ignite") k = sm(0, 0.6, tt);
  let cutoff = m.cut[0] + (m.cut[1] - m.cut[0]) * (mood === "cloud" || mood === "ignite" || mood === "collapse" ? k : 0.5 + 0.5 * Math.sin(sec / m.period * Math.PI) * 0.5);
  let level = m.level * (mood === "ignite" ? 0.6 + 0.4 * k : 1), shimmer = m.shimmer, sub = 0, tension = 0, peak = 0;
  if (mood === "collapse") { tension = sm(0, 1, tt) * sm(0, 1, tt); level = m.level * (0.6 + 0.5 * tension); }
  if (m.sn) {
    peak = snEnvelope(id, tt);
    cutoff = m.cut[0] + (m.cut[1] - m.cut[0]) * peak; level = m.level * (0.55 + 0.45 * peak); shimmer = m.shimmer * (0.3 + 0.7 * peak);
    const p = SN_PEAK[id]; sub = (id === "V5" ? 0.45 : 0.8) * sm(p - 0.02, p, tt) * Math.exp(-Math.max(0, tt - p) * 6);   // a soft deep bloom on the flash, not a hit
  }
  if (calm) shimmer *= 0.5;
  const pulseHz = m.pulse ? (calm ? PULSE_HZ.calm : PULSE_HZ.normal) : 0;
  return { mood, chordIdx, chord: m.chords[chordIdx], cutoff: Math.round(cutoff), level, shimmer, sub, tension, pulseHz, pulseNote: m.pulse || 0, peak };
}
export const midiHz = (n) => 440 * Math.pow(2, (n - 69) / 12);

// ---------------- the controller ----------------
/**
 * createStellarAudio({ base, AudioImpl, AudioContextImpl }): call update(frame) every frame with
 * { screen, stage, next, t, speed, playing, phase, holding, calm, formationIndex }. Toggle with setNarration / setMusic
 * (call them from a click or select so the browser lets sound start).
 */
export function createStellarAudio(o = {}) {
  const base = o.base || "audio/";
  const AudioImpl = o.AudioImpl || (typeof Audio === "function" ? Audio : null);
  const CtxImpl = o.AudioContextImpl || (typeof window !== "undefined" ? (window.AudioContext || window.webkitAudioContext) : null);
  const S = { narration: SOUND_DEFAULTS.narration, music: SOUND_DEFAULTS.music };
  const clips = new Map(), missing = new Set(); let cur = null, curId = null, speaking = false;
  const api = { state: S, missing, get speaking() { return speaking; }, get currentId() { return curId; } };

  function clip(id) {
    if (!AudioImpl || !id || missing.has(id)) return null;
    let el = clips.get(id); if (el) return el;
    try {
      el = new AudioImpl(); el.preload = "auto";
      const gone = () => { missing.add(id); clips.delete(id); if (cur === el) { cur = null; speaking = false; } };
      if (el.addEventListener) { el.addEventListener("error", gone); el.addEventListener("ended", () => { if (cur === el) speaking = false; }); }
      el.src = clipUrl(id, base); clips.set(id, el);
      for (const k of clips.keys()) if (clips.size > 3 && k !== id && k !== curId) { const old = clips.get(k); try { old.pause(); old.removeAttribute && old.removeAttribute("src"); } catch (e) { /* ignore */ } clips.delete(k); }
      return el;
    } catch (e) { missing.add(id); return null; }
  }
  const quietPlay = (el) => { try { const p = el.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* blocked or missing: stay quiet */ } };
  function stopNarration() { if (cur) { try { cur.pause(); } catch (e) { /* ignore */ } } speaking = false; }

  // Dec 2026 (Quest: the voice cut in and out and repeated a phrase while the view stuttered): the old sync compared the clip
  // with the stage clock on EVERY frame and seeked whenever they were 0.35 s apart. On the headset an <audio> seek takes 50 to 300 ms
  // (currentTime does not move while it decodes), and any frame hitch slows the stage clock (its step is capped at 0.1 s) while the
  // clip keeps playing in real time, so the drift tripped again and again: each seek replayed the same words and stalled the main
  // thread, which caused the next hitch. Now the clip plays on its own at playbackRate = speed. It is placed (one seek) only when a
  // clip starts, on a restart or scrub (resync, or the stage clock jumping), and on resume after a pause. If the picture hitches and
  // the voice gets more than DRIFT_MAX_S ahead, the voice simply waits (pause, no seek) for the picture to catch up, so words are never
  // replayed; if it falls that far behind, it skips ahead, never while a seek is running or it is buffering, and once per DRIFT_COOLDOWN_MS.
  const nowMs = o.now || (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  let needSeek = true, wasRun = false, lastT = null, lastSeekAt = -Infinity, waiting = false;
  api.seeks = 0;
  function seekTo(el, target) { try { el.currentTime = target; api.seeks++; lastSeekAt = nowMs(); } catch (e) { /* not seekable yet: stays pending */ return false; } return true; }
  /** A restart, scrub or stage jump: place the clip once on the next frame. */
  api.resync = () => { needSeek = true; };

  function narrate(f) {
    const on = S.narration && f.screen === "stage" && f.stage;
    if (!on) { stopNarration(); wasRun = false; lastT = null; return; }
    const id = f.stage.id;
    if (id !== curId) { stopNarration(); curId = id; cur = clip(id); if (f.next) clip(f.next.id); needSeek = true; wasRun = false; lastT = null; }
    if (!cur) return;
    const rate = applyRate(cur, f.speed), target = narrationTarget(f.stage, f.t), len = isFinite(cur.duration) && cur.duration > 0 ? cur.duration : Infinity;
    const dur = (f.stage && f.stage.dur) || 10, t = Math.max(0, Math.min(1, f.t || 0));
    if (lastT != null) { const jump = (t - lastT) * dur; if (jump < -SEEK_EPS_S || jump > STAGE_JUMP_S * Math.max(1, rate)) needSeek = true; }   // restart or scrub inside the stage
    lastT = t;
    const run = f.playing && f.phase === "play" && !f.holding;
    if (target >= len - 0.05) { if (!cur.paused) try { cur.pause(); } catch (e) { /* ignore */ } speaking = false; wasRun = run; return; }
    if (!run) { if (!cur.paused) try { cur.pause(); } catch (e) { /* ignore */ } speaking = false; wasRun = false; return; }   // no seeking while paused: resume places it
    if (!wasRun) needSeek = true;   // resume after a pause, a hold or a question
    wasRun = true;
    const drift = (cur.currentTime || 0) - target, ready = !cur.seeking && (cur.readyState == null || cur.readyState >= 1);
    if (needSeek) { waiting = false; if (ready) { if (Math.abs(drift) > SEEK_EPS_S && !seekTo(cur, target)) return; needSeek = false; } }
    else if (waiting || (!cur.seeking && drift > DRIFT_MAX_S * Math.max(1, rate))) {   // the voice is ahead (the picture hitched): wait for it, never replay words
      waiting = drift > 0.05; if (waiting) { if (!cur.paused) try { cur.pause(); } catch (e) { /* ignore */ } speaking = false; return; }
    }
    else if (!cur.seeking && !cur.paused && (cur.readyState == null || cur.readyState >= 3) && -drift > DRIFT_MAX_S * Math.max(1, rate) && nowMs() - lastSeekAt > DRIFT_COOLDOWN_MS) seekTo(cur, target);   // behind: skip ahead, rarely
    if (cur.ended && !needSeek) { speaking = false; return; }   // the voice ran a touch ahead and finished: play() now would start it over from the top
    if (cur.paused) quietPlay(cur);
    speaking = true;
  }

  // ---- Web Audio score ----
  let ctx = null, out = null, duck = null, filt = null, wet = null, verb = null, layer = null, layerKey = "", shim = null, subOsc = null, subG = null, tens = null, pulse = null, lastAt = -1;
  function ensureCtx() {
    if (ctx || !CtxImpl) return ctx;
    try {
      ctx = new CtxImpl();
      out = ctx.createGain(); out.gain.value = 0; duck = ctx.createGain(); duck.gain.value = 1;
      filt = ctx.createBiquadFilter(); filt.type = "lowpass"; filt.frequency.value = 900; filt.Q.value = 0.4;
      verb = makeVerb(); wet = ctx.createGain(); wet.gain.value = 0.55;
      const dry = ctx.createGain(); dry.gain.value = 0.6;
      filt.connect(dry); filt.connect(verb.input); verb.output.connect(wet); dry.connect(out); wet.connect(out); out.connect(duck); duck.connect(ctx.destination);
      shim = makeShimmer(); subG = ctx.createGain(); subG.gain.value = 0; subG.connect(out); for (const [n, a] of [[26, 1], [38, 0.45]]) { subOsc = ctx.createOscillator(); subOsc.type = "sine"; subOsc.frequency.value = midiHz(n); const sa = ctx.createGain(); sa.gain.value = a; subOsc.connect(sa); sa.connect(subG); subOsc.start(); }   // D1 with a soft D2 so small speakers still feel it
      tens = ctx.createGain(); tens.gain.value = 0; const to = ctx.createOscillator(); to.type = "triangle"; to.frequency.value = midiHz(45); const tf = ctx.createBiquadFilter(); tf.type = "lowpass"; tf.frequency.value = 320; to.connect(tf); tf.connect(tens); tens.connect(filt); to.start(); tens._f = tf;
      pulse = makePulse();
    } catch (e) { ctx = null; }
    return ctx;
  }
  // Dec 2026 (Quest stutter): the hall was a ConvolverNode with a 4.5 s stereo impulse (about 430,000 samples per channel at 48 kHz),
  // heavy for the headset's phone-class CPU on top of a 72 to 90 Hz render. Three short feedback delays through a dark low-pass
  // give the same soft tail (about 2.5 s) for a tiny fraction of the work.
  function makeVerb() {
    const input = ctx.createGain(), output = ctx.createGain(); output.gain.value = 0.5;
    for (const [sec, fb] of VERB_TAPS) {
      const d = ctx.createDelay(1); d.delayTime.value = sec; const lp = ctx.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 2000; const g = ctx.createGain(); g.gain.value = fb;
      input.connect(d); d.connect(lp); lp.connect(g); g.connect(d); lp.connect(output);
    }
    return { input, output };
  }
  function makeLayer(chord) {   // each note: a sine and a soft triangle a few cents apart, slow independent swells
    const g = ctx.createGain(); g.gain.value = 0; g.connect(filt); const parts = [];
    chord.forEach((n, i) => {
      const f = midiHz(n), v = ctx.createGain(); v.gain.value = (n < 48 ? 0.22 : 0.16) / Math.sqrt(chord.length); v.connect(g);
      for (const [type, cents, amp] of [["sine", -4, 1], ["triangle", 5, 0.35]]) {
        const osc = ctx.createOscillator(); osc.type = type; osc.frequency.value = f; osc.detune.value = cents; const a = ctx.createGain(); a.gain.value = amp; osc.connect(a); a.connect(v); osc.start(); parts.push(osc);
      }
      const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.05 + 0.023 * i; lg.gain.value = v.gain.value * 0.35; lfo.connect(lg); lg.connect(v.gain); lfo.start(); parts.push(lfo);
    });
    return { g, parts };
  }
  function dropLayer(L, tc) { if (!L) return; const now = ctx.currentTime; L.g.gain.cancelScheduledValues(now); L.g.gain.setTargetAtTime(0, now, tc); setTimeout(() => { for (const p of L.parts) try { p.stop(); } catch (e) { /* ignore */ } try { L.g.disconnect(); } catch (e) { /* ignore */ } }, tc * 6000 + 200); }
  function makeShimmer() {   // airy high partials breathing in and out very slowly
    const g = ctx.createGain(); g.gain.value = 0; const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 1500; g.connect(hp); hp.connect(verb.input);
    const parts = [];
    for (const [n, r] of [[D.A5, 0.031], [D.E5 + 12, 0.043], [D.Fs5 + 12, 0.027]]) { const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = midiHz(n); const a = ctx.createGain(); a.gain.value = 0.012; const l = ctx.createOscillator(); l.frequency.value = r; const lg = ctx.createGain(); lg.gain.value = 0.011; l.connect(lg); lg.connect(a.gain); o.connect(a); a.connect(g); o.start(); l.start(); l._base = r; parts.push(l); }
    return { g, lfos: parts };
  }
  function makePulse() {   // one faint glassy harmonic, its level rocked by a slow sine at the beam rate
    const g = ctx.createGain(); g.gain.value = 0; const o = ctx.createOscillator(); o.type = "sine"; o.frequency.value = midiHz(D.B5); const am = ctx.createGain(); am.gain.value = 0.5;
    const l = ctx.createOscillator(); l.frequency.value = PULSE_HZ.normal; const lg = ctx.createGain(); lg.gain.value = 0.5; l.connect(lg); lg.connect(am.gain); o.connect(am); am.connect(g); g.connect(filt); o.start(); l.start();
    return { g, lfo: l };
  }

  // Dec 2026 (Quest stutter): the idle branch used to queue a new gain ramp on EVERY frame (72 to 90 a second) for as long as the
  // context lived, and the active branch re-queued every setting 10 times a second whether it moved or not. Now a setting is only
  // touched when it changes, the score steps SCORE_STEP_S apart, and a score that has been silent for IDLE_SUSPEND_MS suspends the
  // audio context so its oscillators cost nothing while Music is off or the life is paused.
  let idle = true, idleSince = 0;
  const glide = (param, v, tc, now) => { if (param._v != null && Math.abs(v - param._v) <= Math.max(1e-4, Math.abs(v) * 0.01)) return; param._v = v; param.setTargetAtTime(v, now, tc); };
  api.scoreRamps = 0;
  function score(f) {
    if (!ctx) return;
    const now = ctx.currentTime, speed = Math.max(0.5, Math.min(4, +f.speed || 1)), pace = Math.sqrt(speed);
    const active = S.music && f.screen === "stage" && f.stage && f.playing && f.phase === "play";
    if (!active) {
      if (!idle) { idle = true; idleSince = nowMs(); out.gain._v = 0; out.gain.setTargetAtTime(0, now, 0.8); api.scoreRamps++; lastAt = -1; }
      else if (ctx.state === "running" && ctx.suspend && nowMs() - idleSince > IDLE_SUSPEND_MS) ctx.suspend().catch(() => {});
      return;
    }
    if (idle) { idle = false; if (ctx.state === "suspended" && ctx.resume) ctx.resume().catch(() => {}); }
    if (lastAt >= 0 && now - lastAt < SCORE_STEP_S) return; lastAt = now;
    const m = musicState(f.stage, f.t, { calm: f.calm, formationIndex: f.formationIndex });
    const key = m.mood + ":" + m.chordIdx;
    const fade = 2.4 / pace;   // envelopes move faster at 2x or 4x, but pitches never bend
    if (key !== layerKey) { dropLayer(layer, fade); layer = makeLayer(m.chord); layer.g.gain.setTargetAtTime(1, now, fade); layerKey = key; }
    const r0 = api.scoreRamps, g = (param, v, tc) => { const was = param._v; glide(param, v, tc, now); if (param._v !== was || was == null) api.scoreRamps++; };
    g(out.gain, MUSIC_LEVEL * m.level, m.peak > 0.05 ? 0.25 : 1.2 / pace);
    g(filt.frequency, m.cutoff, m.peak > 0.05 ? 0.3 : 1.5 / pace);
    g(shim.g.gain, m.shimmer, 1.5 / pace);
    for (const l of shim.lfos) g(l.frequency, l._base * pace, 1);
    g(subG.gain, m.sub * 0.9, m.sub > 0.1 ? 0.12 : 0.9);
    g(tens.gain, m.tension * 0.5, 0.4); g(tens._f.frequency, 260 + 500 * m.tension, 0.4);
    g(pulse.lfo.frequency, m.pulseHz || PULSE_HZ.normal, 0.2); g(pulse.g.gain, m.pulseHz ? 0.05 : 0, 1.2);
    g(duck.gain, speaking && S.narration ? Math.pow(10, DUCK_DB / 20) : 1, 0.35);
    return api.scoreRamps - r0;
  }

  api.setNarration = (on) => { S.narration = !!on; if (!S.narration) { stopNarration(); curId = null; cur = null; } return S.narration; };
  api.setMusic = (on) => { S.music = !!on; if (S.music) { ensureCtx(); if (ctx && ctx.state === "suspended" && ctx.resume) ctx.resume().catch(() => {}); } else if (ctx) { out.gain._v = 0; out.gain.setTargetAtTime(0, ctx.currentTime, 0.6); if (!idle) { idle = true; idleSince = nowMs(); } } return S.music; };
  /** Call from any click or select: resumes a suspended context (Quest and Safari start it suspended). */
  api.unlock = () => { if (S.music && ctx && ctx.state === "suspended" && ctx.resume) ctx.resume().catch(() => {}); };   // a context resting while Music is off stays asleep
  api.update = (f) => { narrate(f); score(f); };
  api.stopAll = () => { stopNarration(); if (ctx) { out.gain._v = 0; out.gain.setTargetAtTime(0, ctx.currentTime, 0.4); } };
  return api;
}
