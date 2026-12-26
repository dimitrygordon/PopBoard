// Interactive FITS Stretch Viewer, Colormaps, Pixel Inspector, and RGB / Narrowband SHO Compositor.

function percentile(sorted, p) {
  const idx = Math.max(0, Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1))));
  return sorted[idx];
}

export function computePercentileClip(pixels, lowP = 0.02, highP = 0.995) {
  const step = Math.max(1, Math.floor(pixels.length / 4096));
  const sample = [];
  for (let i = 0; i < pixels.length; i += step) sample.push(pixels[i]);
  sample.sort((a, b) => a - b);
  return {
    low: percentile(sample, lowP),
    high: Math.max(percentile(sample, lowP) + 1, percentile(sample, highP)),
  };
}

function applyStretch(norm, stretch) {
  const x = Math.max(0, Math.min(1, norm));
  if (stretch === "log") return Math.log1p(x * 18) / Math.log1p(18);
  if (stretch === "asinh") return Math.asinh(x * 12) / Math.asinh(12);
  return x;
}

function mapColor(v, colormap) {
  if (colormap === "heat") {
    const r = Math.min(255, Math.round(v * 3 * 255));
    const g = Math.min(255, Math.max(0, Math.round((v * 3 - 1) * 255)));
    const b = Math.min(255, Math.max(0, Math.round((v * 3 - 2) * 255)));
    return [r, g, b];
  }
  if (colormap === "dusk") {
    // Twilight plum -> dusty peach -> warm cream
    const r = Math.round(21 + v * (245 - 21));
    const g = Math.round(17 + Math.pow(v, 1.15) * (236 - 17));
    const b = Math.round(36 + Math.pow(v, 0.85) * (216 - 36));
    return [r, g, b];
  }
  const c = Math.round(v * 255);
  return [c, c, c];
}

/** Paint a single parsed FITS image onto a 2D canvas with stretch, clip percentiles, invert, and colormap. */
export function renderFitsToCanvas(canvas, parsed, opts = {}) {
  const {
    stretch = "asinh",
    blackPct = 0.02,
    whitePct = 0.995,
    invert = false,
    colormap = "gray",
  } = opts;
  const { width, height, pixels } = parsed;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(width, height);
  const out = img.data;

  // Raw display: linear stretch with the default full clip is the unstretched frame.
  // Map the full 16-bit detector range and apply a gamma curve so nebulosity stays
  // nearly black until the student stretches. Display mapping only; photon math is unchanged.
  const rawDisplay = stretch === "linear" && blackPct <= 0.005 && whitePct >= 0.995;
  const { low, high } = rawDisplay ? { low: 0, high: 65535 } : computePercentileClip(pixels, blackPct, whitePct);
  const span = Math.max(1e-6, high - low);

  for (let i = 0; i < pixels.length; i++) {
    const raw = pixels[i];
    const clipped = raw >= 65500 && !rawDisplay;
    let v = applyStretch((raw - low) / span, stretch);
    if (rawDisplay) v = Math.pow(Math.max(0, Math.min(1, v)), 3.2);
    if (invert) v = 1 - v;
    const p = i * 4;
    if (clipped && !invert) {
      out[p] = 224;
      out[p + 1] = 122;
      out[p + 2] = 122;
    } else {
      const [r, g, b] = mapColor(v, colormap);
      out[p] = r;
      out[p + 1] = g;
      out[p + 2] = b;
    }
    out[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** Render an RGB or Narrowband SHO composite from up to 3 parsed FITS frames of matching dimensions. */
export function renderCompositeToCanvas(canvas, { rFrame, gFrame, bFrame }, opts = {}) {
  const ref = rFrame || gFrame || bFrame;
  if (!ref) return;
  const { width, height } = ref;
  const { stretch = "asinh", blackPct = 0.03, whitePct = 0.995 } = opts;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  const img = ctx.createImageData(width, height);
  const out = img.data;

  const prep = (f) => {
    if (!f) return null;
    const { low, high } = computePercentileClip(f.pixels, blackPct, whitePct);
    return { pixels: f.pixels, low, span: Math.max(1e-6, high - low) };
  };
  const chR = prep(rFrame);
  const chG = prep(gFrame);
  const chB = prep(bFrame);

  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    out[p] = chR ? Math.round(applyStretch((chR.pixels[i] - chR.low) / chR.span, stretch) * 255) : 0;
    out[p + 1] = chG ? Math.round(applyStretch((chG.pixels[i] - chG.low) / chG.span, stretch) * 255) : 0;
    out[p + 2] = chB ? Math.round(applyStretch((chB.pixels[i] - chB.low) / chB.span, stretch) * 255) : 0;
    out[p + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}

/** Trigger browser download of a valid standard .fits binary file. */
export function downloadFitsBuffer(buffer, filename = "observation.fits") {
  const blob = new Blob([buffer], { type: "application/fits" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
