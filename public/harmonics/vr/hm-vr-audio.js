// Harmonics VR classroom audio. Boots MUTED for 22-headset etiquette.
export const MASTER_GAIN_CAP = 0.12;
export const AUTO_MUTE_MS = 12000;

export function createHarmonicsAudio() {
  let ctx = null;
  let master = null;
  let nodes = [];
  let muted = true;
  let playing = false;
  let timeoutId = 0;

  function stopNodes() {
    for (const n of nodes) {
      try { n.o.stop(); } catch { /* already stopped */ }
    }
    nodes = [];
    playing = false;
  }

  function mute() {
    muted = true;
    stopNodes();
    if (timeoutId) {
      clearTimeout(timeoutId);
      timeoutId = 0;
    }
    if (master) master.gain.value = 0;
  }

  async function ensure() {
    if (ctx) return ctx;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    return ctx;
  }

  async function unmuteAndPlay(harmonics, f1) {
    muted = false;
    const audioCtx = await ensure();
    if (!audioCtx || muted) return;
    if (audioCtx.state === "suspended") await audioCtx.resume();
    stopNodes();
    master.gain.value = MASTER_GAIN_CAP;
    harmonics.forEach((a, i) => {
      if (a <= 0.001) return;
      const o = audioCtx.createOscillator();
      o.type = "sine";
      o.frequency.value = (i + 1) * f1;
      const g = audioCtx.createGain();
      g.gain.value = a * 0.22;
      o.connect(g);
      g.connect(master);
      o.start();
      nodes.push({ o, g });
    });
    playing = true;
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(() => mute(), AUTO_MUTE_MS);
  }

  function toggle(harmonics, f1) {
    if (!muted) {
      mute();
      return false;
    }
    unmuteAndPlay(harmonics, f1);
    return true;
  }

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) mute();
    });
  }

  return {
    get muted() { return muted; },
    get playing() { return playing; },
    mute,
    toggle,
    unmuteAndPlay,
    dispose() {
      mute();
      if (ctx) {
        try { ctx.close(); } catch { /* ignore */ }
      }
      ctx = null;
    }
  };
}
