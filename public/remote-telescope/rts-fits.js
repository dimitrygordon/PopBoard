// Zero-dependency standard FITS (2880-byte block) reader and writer (BITPIX 16 and -32).

const BLOCK = 2880;
const CARD = 80;

function padCard(str) {
  if (str.length >= CARD) return str.slice(0, CARD);
  return str + " ".repeat(CARD - str.length);
}

function formatCard(key, value, comment = "") {
  const k = key.toUpperCase().slice(0, 8).padEnd(8, " ");
  let vStr;
  if (typeof value === "boolean") {
    vStr = (value ? "T" : "F").padStart(20, " ");
  } else if (typeof value === "number") {
    const raw = Number.isInteger(value) ? String(value) : value.toFixed(6).replace(/\.?0+$/, "");
    vStr = raw.padStart(20, " ");
  } else {
    const escaped = String(value).replace(/'/g, "''").slice(0, 64);
    vStr = `'${escaped.padEnd(8, " ")}'`;
  }
  const cmt = comment ? ` / ${comment}` : "";
  return padCard(`${k}= ${vStr}${cmt}`);
}

/** Build a standard 2880-byte aligned FITS ArrayBuffer from Float32Array pixels.
 *  bitpix: 16 (unsigned 0..65535 via BZERO=32768, BSCALE=1) or -32 (IEEE 754 float32). */
export function writeFits({ width, height, pixels, bitpix = 16, meta = {} }) {
  const n = width * height;
  if (pixels.length !== n) {
    throw new Error(`writeFits: expected ${n} pixels, got ${pixels.length}`);
  }

  const cards = [
    formatCard("SIMPLE", true, "Standard FITS format"),
    formatCard("BITPIX", bitpix, bitpix === 16 ? "16-bit integer (unsigned via BZERO)" : "32-bit IEEE float"),
    formatCard("NAXIS", 2, "2D image"),
    formatCard("NAXIS1", width, "Image width in pixels"),
    formatCard("NAXIS2", height, "Image height in pixels"),
  ];
  if (bitpix === 16) {
    cards.push(formatCard("BZERO", 32768, "Offset for unsigned 16-bit ADU"));
    cards.push(formatCard("BSCALE", 1, "Linear scale factor"));
  }
  if (meta.object) cards.push(formatCard("OBJECT", meta.object, "Target name"));
  if (meta.telescop) cards.push(formatCard("TELESCOP", meta.telescop, "Observatory telescope"));
  if (meta.instrume) cards.push(formatCard("INSTRUME", meta.instrume, "Science instrument"));
  if (meta.filter) cards.push(formatCard("FILTER", meta.filter, "Optical filter"));
  if (typeof meta.exptime === "number") cards.push(formatCard("EXPTIME", meta.exptime, "Exposure time (s)"));
  if (typeof meta.airmass === "number" && Number.isFinite(meta.airmass)) {
    cards.push(formatCard("AIRMASS", Number(meta.airmass.toFixed(4)), "Kasten-Young (1989) airmass"));
  }
  if (meta.site) cards.push(formatCard("SITE", meta.site, "Observatory site code"));
  if (meta.dateObs) cards.push(formatCard("DATE-OBS", meta.dateObs, "UTC observation timestamp"));
  if (typeof meta.ra === "number") cards.push(formatCard("RA", Number(meta.ra.toFixed(6)), "J2000 Right Ascension (deg)"));
  if (typeof meta.dec === "number") cards.push(formatCard("DEC", Number(meta.dec.toFixed(6)), "J2000 Declination (deg)"));
  if (typeof meta.nexp === "number") cards.push(formatCard("NEXP", meta.nexp, "Stacked exposure count"));
  if (meta.source) cards.push(formatCard("ORIGIN", meta.source, "PopBoard Remote Telescope Simulator"));
  cards.push(padCard("END"));

  const headerStr = cards.join("");
  const headerBytesLen = Math.ceil(headerStr.length / BLOCK) * BLOCK;
  const bytesPerPx = bitpix === 16 ? 2 : 4;
  const rawDataLen = n * bytesPerPx;
  const dataBytesLen = Math.ceil(rawDataLen / BLOCK) * BLOCK;

  const buffer = new ArrayBuffer(headerBytesLen + dataBytesLen);
  const bytes = new Uint8Array(buffer);
  bytes.fill(0x20, 0, headerBytesLen); // ASCII space padding
  for (let i = 0; i < headerStr.length; i++) {
    bytes[i] = headerStr.charCodeAt(i) & 0x7f;
  }

  const view = new DataView(buffer, headerBytesLen, rawDataLen);
  if (bitpix === 16) {
    for (let i = 0; i < n; i++) {
      const adu = Math.max(0, Math.min(65535, Math.round(pixels[i])));
      view.setInt16(i * 2, adu - 32768, false); // big-endian
    }
  } else {
    for (let i = 0; i < n; i++) {
      view.setFloat32(i * 4, pixels[i], false); // big-endian
    }
  }

  return buffer;
}

/** Parse a standard 2D FITS ArrayBuffer (BITPIX 8, 16, 32, or -32). */
export function parseFits(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (bytes.length < BLOCK) {
    throw new Error("Invalid FITS buffer: shorter than 2880 bytes");
  }

  const header = {};
  let offset = 0;
  let foundEnd = false;

  while (offset + BLOCK <= bytes.length && !foundEnd) {
    for (let c = 0; c < BLOCK; c += CARD) {
      let line = "";
      for (let j = 0; j < CARD; j++) line += String.fromCharCode(bytes[offset + c + j]);
      const key = line.slice(0, 8).trim();
      if (key === "END") {
        foundEnd = true;
        break;
      }
      if (!key || line.slice(8, 10) !== "= ") continue;
      let valPart = line.slice(10);
      let val;
      if (valPart.trimStart().startsWith("'")) {
        const start = valPart.indexOf("'");
        let end = start + 1;
        let str = "";
        while (end < valPart.length) {
          if (valPart[end] === "'") {
            if (valPart[end + 1] === "'") {
              str += "'";
              end += 2;
              continue;
            }
            break;
          }
          str += valPart[end];
          end += 1;
        }
        val = str.trim();
      } else {
        const slash = valPart.indexOf("/");
        const token = (slash >= 0 ? valPart.slice(0, slash) : valPart).trim();
        if (token === "T") val = true;
        else if (token === "F") val = false;
        else {
          const num = Number(token);
          val = Number.isNaN(num) ? token : num;
        }
      }
      header[key] = val;
    }
    offset += BLOCK;
  }

  if (!foundEnd) throw new Error("Invalid FITS header: missing END card");
  const bitpix = Number(header.BITPIX);
  const width = Number(header.NAXIS1);
  const height = Number(header.NAXIS2);
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) {
    throw new Error(`Invalid FITS dimensions: ${width}x${height}`);
  }

  const bzero = typeof header.BZERO === "number" ? header.BZERO : 0;
  const bscale = typeof header.BSCALE === "number" ? header.BSCALE : 1;
  const n = width * height;
  const pixels = new Float32Array(n);
  const view = new DataView(arrayBuffer, offset);

  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    let raw;
    if (bitpix === 16) raw = view.getInt16(i * 2, false);
    else if (bitpix === -32) raw = view.getFloat32(i * 4, false);
    else if (bitpix === 8) raw = view.getUint8(i);
    else if (bitpix === 32) raw = view.getInt32(i * 4, false);
    else throw new Error(`Unsupported BITPIX: ${bitpix}`);
    const v = raw * bscale + bzero;
    pixels[i] = Number.isFinite(v) ? v : 0;
    if (pixels[i] < min) min = pixels[i];
    if (pixels[i] > max) max = pixels[i];
  }

  return { width, height, bitpix, header, pixels, min, max };
}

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

/** Generate a realistic physics-simulated 16-bit FITS science frame (ADU 1000..65535). */
export function synthesizeFitsFrame({
  site,
  target,
  filterId,
  exptimeSec = 120,
  stackCount = 1,
  binning = "2x2",
  airmassX = 1.2,
  obsDateIso = new Date().toISOString(),
  size = 256,
}) {
  const pixels = new Float32Array(size * size);
  const hash = (target.id + filterId + site.id).split("").reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 17);
  const rand = mulberry32(hash + Math.round(exptimeSec) * 13 + stackCount * 29);

  const isNarrow = filterId === "Ha" || filterId === "OIII" || filterId === "SII";
  const k = site.isSpace ? 0 : 0.25;
  const X = site.isSpace || airmassX === null ? 0 : airmassX;
  const ext = Math.pow(10, -0.4 * k * X);
  const apertureScale = Math.pow(site.apertureM / 3.5, 2);
  const binScale = binning === "2x2" ? 2.0 : 1.0;
  const filterScale = isNarrow ? 0.55 : 1.0;
  const signalScale = (exptimeSec / 120) * ext * Math.min(2.4, Math.sqrt(apertureScale)) * filterScale * binScale;

  const biasAdu = 1000;
  const skyAdu = (isNarrow ? 180 : 520) * (exptimeSec / 120) * binScale;
  const readNoiseAdu = (site.readNoiseE || 5.0) / (site.gainEPerAdu || 1.5);
  const invSqrtN = 1 / Math.sqrt(Math.max(1, stackCount));

  const cx = size * 0.5;
  const cy = size * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / (size * 0.36);
      const dy = (y - cy) / (size * 0.36);
      const r = Math.hypot(dx, dy);
      const ang = Math.atan2(dy, dx);
      let src = 0;

      if (target.morphology === "spiral") {
        const tx = dx * 0.85 + dy * 0.52;
        const ty = (-dx * 0.52 + dy * 0.85) * 1.9;
        const er = Math.hypot(tx, ty);
        const arm = Math.cos(2 * (Math.atan2(ty, tx) - er * 4.2));
        src = 24000 * Math.exp(-er * er * 8.5) + 6500 * Math.max(0, arm) * Math.exp(-er * 2.1);
      } else if (target.morphology === "ring") {
        src = 19000 * Math.exp(-Math.pow((r - 0.36) / 0.1, 2)) + 4500 * Math.exp(-r * r * 14);
      } else if (target.morphology === "globular") {
        src = 28000 * Math.exp(-r * r * 9.0) + 5200 * Math.exp(-r * 3.0);
      } else if (target.morphology === "filament") {
        const web = 0.5 + 0.5 * Math.sin(dx * 11 + Math.cos(dy * 9)) * Math.cos(dy * 10 - Math.sin(dx * 7));
        src = 13500 * web * Math.exp(-r * r * 3.2);
      } else if (target.morphology === "cluster") {
        src = 2800 * Math.exp(-r * r * 2.4);
      } else {
        const cloud = 0.55 + 0.45 * Math.sin(ang * 3 + r * 4.5) * Math.cos(dx * 4.2 - dy * 3.1);
        src = 27000 * Math.exp(-r * r * 11.0) + 9800 * cloud * Math.exp(-r * 2.2);
      }

      const meanSignal = src * signalScale + skyAdu;
      const sigma = Math.sqrt(Math.max(1, meanSignal) + readNoiseAdu * readNoiseAdu) * invSqrtN * 4.5;
      const gauss = (rand() + rand() + rand() - 1.5) * 1.633; // ~N(0,1)
      pixels[y * size + x] = Math.max(0, Math.min(65535, biasAdu + meanSignal + gauss * sigma));
    }
  }

  // Add foreground stars
  const starCount = target.morphology === "cluster" ? 42 : target.morphology === "globular" ? 120 : 54;
  for (let i = 0; i < starCount; i++) {
    let sx, sy, peak;
    if (target.morphology === "globular") {
      const rad = Math.pow(rand(), 1.8) * size * 0.36;
      const th = rand() * Math.PI * 2;
      sx = cx + Math.cos(th) * rad;
      sy = cy + Math.sin(th) * rad;
      peak = (11000 + rand() * 34000) * signalScale;
    } else if (target.morphology === "cluster" && i < 9) {
      sx = cx + (rand() - 0.5) * size * 0.52;
      sy = cy + (rand() - 0.5) * size * 0.52;
      peak = (38000 + rand() * 36000) * signalScale;
    } else {
      sx = rand() * size;
      sy = rand() * size;
      peak = (5000 + Math.pow(rand(), 3) * 38000) * signalScale;
    }
    const sigma = peak > 30000 ? 2.1 : 1.15;
    const radPx = Math.ceil(sigma * 3.5);
    const x0 = Math.max(0, Math.floor(sx - radPx));
    const x1 = Math.min(size - 1, Math.ceil(sx + radPx));
    const y0 = Math.max(0, Math.floor(sy - radPx));
    const y1 = Math.min(size - 1, Math.ceil(sy + radPx));
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const d2 = (x - sx) * (x - sx) + (y - sy) * (y - sy);
        pixels[y * size + x] = Math.min(65535, pixels[y * size + x] + peak * Math.exp(-d2 / (2 * sigma * sigma)));
      }
    }
  }

  const buffer = writeFits({
    width: size,
    height: size,
    pixels,
    bitpix: 16,
    meta: {
      object: `${target.code} ${target.name}`,
      telescop: site.telescope,
      instrume: site.instrument,
      filter: filterId,
      exptime: exptimeSec,
      airmass: site.isSpace ? 0 : airmassX ?? 0,
      site: site.id,
      dateObs: obsDateIso,
      ra: target.raDeg,
      dec: target.decDeg,
      nexp: stackCount,
      source: "PopBoard RTS",
    },
  });

  return { buffer, parsed: parseFits(buffer) };
}
