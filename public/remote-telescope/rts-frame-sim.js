// Procedural astronomy frame synthesizer & interactive stretch viewer (Slice 1b preview; real FITS in Slice 1c).

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Synthesize a normalized [0..1] raw monochrome science frame (dark by default, like real FITS). */
export function synthesizeFrame({ target, filterId, exptimeSec, stackCount, airmassX, size = 256 }) {
  const data = new Float32Array(size * size);
  const hash = (target.id + filterId).split("").reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17);
  const rand = mulberry32(hash + Math.round(exptimeSec) * 7 + stackCount * 13);

  const ext = airmassX === null ? 1 : Math.pow(10, -0.4 * 0.25 * airmassX);
  const gainScale = Math.min(2.6, (exptimeSec / 120) * ext);
  const noiseAmp = 0.018 / Math.sqrt(Math.max(1, stackCount));
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Base sky + morphology
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / (size * 0.38);
      const dy = (y - cy) / (size * 0.38);
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      let flux = 0.014; // dark sky background

      if (target.morphology === "spiral") {
        const tiltX = dx * 0.85 + dy * 0.52;
        const tiltY = (-dx * 0.52 + dy * 0.85) * 1.9;
        const er = Math.hypot(tiltX, tiltY);
        const arm = Math.cos(2 * (Math.atan2(tiltY, tiltX) - er * 4.2));
        flux += 0.34 * Math.exp(-er * er * 8.5) + 0.09 * Math.max(0, arm) * Math.exp(-er * 2.1);
      } else if (target.morphology === "ring") {
        const ring = Math.exp(-Math.pow((r - 0.36) / 0.1, 2));
        flux += 0.26 * ring + 0.07 * Math.exp(-r * r * 14);
      } else if (target.morphology === "globular") {
        flux += 0.38 * Math.exp(-r * r * 9.0) + 0.08 * Math.exp(-r * 3.0);
      } else if (target.morphology === "filament") {
        const web = 0.5 + 0.5 * Math.sin(dx * 11 + Math.cos(dy * 9)) * Math.cos(dy * 10 - Math.sin(dx * 7));
        flux += 0.18 * web * Math.exp(-r * r * 3.2);
      } else if (target.morphology === "cluster") {
        flux += 0.04 * Math.exp(-r * r * 2.4);
      } else {
        // emission nebula (M42, M27, NGC7000, Carina)
        const cloud = 0.55 + 0.45 * Math.sin(ang * 3 + r * 4.5) * Math.cos(dx * 4.2 - dy * 3.1);
        const core = 0.38 * Math.exp(-r * r * 11.0);
        const halo = 0.14 * cloud * Math.exp(-r * 2.2);
        flux += core + halo;
      }

      // Poisson + read noise approximation
      const g1 = (rand() + rand() + rand() - 1.5) * noiseAmp;
      const val = Math.max(0, flux * gainScale + g1);
      data[y * size + x] = Math.min(1.0, val);
    }
  }

  // Foreground field stars
  const starCount = target.morphology === "cluster" ? 42 : target.morphology === "globular" ? 130 : 58;
  for (let i = 0; i < starCount; i++) {
    let sx, sy, peak;
    if (target.morphology === "globular") {
      const rad = Math.pow(rand(), 1.8) * size * 0.38;
      const th = rand() * Math.PI * 2;
      sx = cx + Math.cos(th) * rad;
      sy = cy + Math.sin(th) * rad;
      peak = (0.18 + rand() * 0.5) * gainScale;
    } else if (target.morphology === "cluster" && i < 9) {
      sx = cx + (rand() - 0.5) * size * 0.55;
      sy = cy + (rand() - 0.5) * size * 0.55;
      peak = (0.65 + rand() * 0.65) * gainScale;
    } else {
      sx = rand() * size;
      sy = rand() * size;
      peak = (0.08 + Math.pow(rand(), 3) * 0.55) * gainScale;
    }
    const sigma = peak > 0.55 ? 2.1 : 1.15;
    const radPx = Math.ceil(sigma * 3.5);
    const x0 = Math.max(0, Math.floor(sx - radPx));
    const x1 = Math.min(size - 1, Math.ceil(sx + radPx));
    const y0 = Math.max(0, Math.floor(sy - radPx));
    const y1 = Math.min(size - 1, Math.ceil(sy + radPx));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d2 = (x - sx) * (x - sx) + (y - sy) * (y - sy);
        data[y * size + x] = Math.min(1.0, data[y * size + x] + peak * Math.exp(-d2 / (2 * sigma * sigma)));
      }
    }
  }

  return { data, size };
}

/** Paint stretched frame onto a 2D canvas. */
export function renderStretchedFrame(canvas, frame, { stretch = "asinh", black = 0.08, white = 0.92 } = {}) {
  const { data, size } = frame;
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(size, size);
  const out = img.data;
  const span = Math.max(0.02, white - black);

  for (let i = 0; i < data.length; i++) {
    const raw = data[i];
    const clipped = raw >= 0.995;
    let x = Math.max(0, Math.min(1, (raw - black) / span));
    if (stretch === "log") {
      x = Math.log1p(x * 18) / Math.log1p(18);
    } else if (stretch === "asinh") {
      x = Math.asinh(x * 12) / Math.asinh(12);
    }
    const v = Math.round(x * 255);
    const p = i * 4;
    if (clipped) {
      // Coral-rose saturation highlight (deuteranomaly-safe)
      out[p] = 224;
      out[p + 1] = 122;
      out[p + 2] = 122;
    } else {
      out[p] = v;
      out[p + 1] = Math.round(v * 0.985);
      out[p + 2] = Math.round(v * 0.95);
    }
    out[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
