// Gravity Well Sandbox VR: the lap chimes (Law 3). WebAudio, one master gain, resumed on the first gesture and muted
// while paused. Each chime is a small struck-bar voice: a fundamental, a soft octave and an inharmonic shimmer.
import { CHIME } from "./gw-config.js";

export class Chimes {
  constructor() { this.ctx = null; this.master = null; this.muted = false; this.voices = 0; }
  /** Call from a user gesture (pointerdown, keydown, Enter VR). Safe to call many times. */
  unlock() {
    const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
    if (!AC) return false;
    if (!this.ctx) {
      try {
        this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.gain.value = this.muted ? 0 : CHIME.master;
        const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
        this.master.connect(comp); comp.connect(this.ctx.destination);
      } catch (e) { console.info("Gravity Well: audio unavailable", e); this.ctx = null; return false; }
    }
    if (this.ctx.state === "suspended" && !this.muted) this.ctx.resume().catch(() => {});
    return true;
  }
  /** Pause mutes (and suspends the context); resume restores the master gain. */
  setMuted(m) {
    this.muted = !!m; if (!this.ctx) return;
    const t = this.ctx.currentTime; this.master.gain.cancelScheduledValues(t); this.master.gain.setTargetAtTime(this.muted ? 0 : CHIME.master, t, 0.03);
    if (this.muted) setTimeout(() => { if (this.muted && this.ctx) this.ctx.suspend().catch(() => {}); }, 200);
    else this.ctx.resume().catch(() => {});
  }
  /** One soft chime. pan in -1..1 (left to right of the sheet). */
  play(freq, pan = 0, level = 1) {
    if (!this.ctx || this.muted || this.ctx.state !== "running" || this.voices > 10 || !(freq > 0) || !Number.isFinite(freq)) return false;
    const c = this.ctx, t = c.currentTime + 0.005, out = c.createGain();
    let dest = out;
    if (c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); out.connect(p); p.connect(this.master); } else out.connect(this.master);
    out.gain.value = 0.22 * level;
    const partials = [[1, 1, CHIME.decay], [2, 0.28, CHIME.decay * 0.55], [2.76, 0.12, CHIME.decay * 0.35], [5.4, 0.04, CHIME.decay * 0.2]];
    for (const [k, amp, dec] of partials) {
      const o = c.createOscillator(), g = c.createGain(); o.type = "sine"; o.frequency.value = freq * k;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(amp, t + CHIME.attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dec);
      o.connect(g); g.connect(dest); o.start(t); o.stop(t + dec + 0.05);
    }
    this.voices++; setTimeout(() => { this.voices--; }, CHIME.decay * 1000);
    return true;
  }
}
