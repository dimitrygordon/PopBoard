// Progressive WebGL texture pipeline for PopBoard VR NASA Space Image Visualizer.
// - Enforces max 3 concurrent downloads and cancels stale requests via AbortController.
// - Progressive tiers: preview (~2048px) -> display (min(4096, maxTextureSize)) -> detail (on >2x zoom).
// - Strict disposal: texture.dispose(), bitmap.close(), URL.revokeObjectURL() so 30+ swaps leak 0 memory.
// - LRU thumbnail cache capped at 40 entries.

import { resolveTextureUrl } from "./nasa-sources.js";

export const MAX_CONCURRENT_DOWNLOADS = 3;
export const MAX_THUMB_CACHE = 40;
export const MAX_ANISOTROPY = 8;

/**
 * Render a clean procedural cosmic preview onto an offscreen canvas when an image cannot load
 * (for example, offline headless CI or Image Library item before proxy deployment).
 */
export function makeProceduralCosmicTexture(THREE, item = {}) {
  const w = 1024;
  const h = Math.max(320, Math.min(1024, Math.round(w / Math.max(0.5, Math.min(3.5, item.aspect || 1.5)))));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Seeded deterministic cosmic nebula gradient based on item id
  const seedStr = String(item.key || item.id || "nasa");
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rng = () => {
    hash = (Math.imul(hash, 1664525) + 1013904223) >>> 0;
    return hash / 4294967296;
  };

  const bg = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.05, w * 0.5, h * 0.5, w * 0.7);
  const palette = item.shelf === "solar-system"
    ? ["#3b2416", "#161d30", "#07090d"]
    : item.shelf === "earth-historic"
    ? ["#12385c", "#0e2240", "#07090d"]
    : item.shelf === "chandra"
    ? ["#2c1c54", "#122447", "#07090d"]
    : ["#1d3557", "#231942", "#07090d"];
  bg.addColorStop(0, palette[0]);
  bg.addColorStop(0.55, palette[1]);
  bg.addColorStop(1, palette[2]);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Soft nebula clouds (cyan, amber, sky blue - colorblind-safe)
  const cloudColors = ["rgba(56, 189, 248, 0.22)", "rgba(245, 158, 11, 0.16)", "rgba(96, 165, 250, 0.18)"];
  for (let i = 0; i < 9; i++) {
    const cx = rng() * w;
    const cy = rng() * h;
    const r = (0.14 + rng() * 0.26) * w;
    const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
    g.addColorStop(0, cloudColors[i % cloudColors.length]);
    g.addColorStop(1, "rgba(7, 9, 13, 0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp stars
  for (let i = 0; i < 240; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const r = 0.6 + rng() * 1.9;
    const alpha = 0.35 + rng() * 0.65;
    ctx.fillStyle = i % 11 === 0 ? `rgba(254, 243, 199, ${alpha})` : `rgba(226, 240, 255, ${alpha})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle museum label watermark when in offline/fallback preview
  ctx.fillStyle = "rgba(7, 9, 13, 0.56)";
  ctx.fillRect(24, h - 76, Math.min(w - 48, 660), 52);
  ctx.strokeStyle = "rgba(56, 189, 248, 0.45)";
  ctx.lineWidth = 1.5;
  ctx.strokeRect(24, h - 76, Math.min(w - 48, 660), 52);
  ctx.fillStyle = "#f3f6fb";
  ctx.font = "600 18px system-ui, sans-serif";
  ctx.fillText((item.title || "NASA Space Image").slice(0, 56), 38, h - 46);
  ctx.fillStyle = "#b7c4d8";
  ctx.font = "13px system-ui, sans-serif";
  ctx.fillText((item.credit || "NASA") + " | Preview Canvas", 38, h - 30);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  tex.userData = { procedural: true, tier: "fallback", width: w, height: h };
  return tex;
}

export class NasaTextureManager {
  constructor(THREE, renderer, { proxyBase = "" } = {}) {
    this.THREE = THREE;
    this.renderer = renderer;
    this.proxyBase = proxyBase;
    this.maxTexSize = Math.min(4096, renderer && renderer.capabilities ? renderer.capabilities.maxTextureSize || 4096 : 4096);
    this.maxDetailSize = Math.min(8192, renderer && renderer.capabilities ? renderer.capabilities.maxTextureSize || 4096 : 4096);
    this.anisotropy = Math.min(MAX_ANISOTROPY, renderer && renderer.capabilities ? renderer.capabilities.getMaxAnisotropy() || 4 : 4);

    this.activeSlots = new Map(); // slot -> { abort, texture, bitmap, itemKey, tier }
    this.inflight = 0;
    this.queue = [];
    this.thumbCache = new Map(); // key -> { url, lastUsed }
    this.stats = { loaded: 0, disposed: 0, fallbackCount: 0, detailLoads: 0 };
  }

  setAnisotropyCap(cap) {
    this.anisotropy = Math.max(1, Math.min(cap, this.anisotropy));
    for (const entry of this.activeSlots.values()) {
      if (entry.texture) {
        entry.texture.anisotropy = this.anisotropy;
        entry.texture.needsUpdate = true;
      }
    }
  }

  recordThumbAccess(key, url) {
    if (this.thumbCache.has(key)) this.thumbCache.delete(key);
    this.thumbCache.set(key, { url, lastUsed: Date.now() });
    while (this.thumbCache.size > MAX_THUMB_CACHE) {
      const oldest = this.thumbCache.keys().next().value;
      this.thumbCache.delete(oldest);
    }
  }

  _enqueue(fn) {
    return new Promise((resolve, reject) => {
      const run = () => {
        this.inflight++;
        Promise.resolve()
          .then(fn)
          .then(resolve, reject)
          .finally(() => {
            this.inflight--;
            if (this.queue.length) {
              const next = this.queue.shift();
              next();
            }
          });
      };
      if (this.inflight < MAX_CONCURRENT_DOWNLOADS) run();
      else this.queue.push(run);
    });
  }

  async _fetchBitmapTexture(url, maxDim, signal) {
    const res = await fetch(url, { mode: "cors", credentials: "omit", signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    if (signal && signal.aborted) throw new DOMException("Aborted", "AbortError");

    let sourceObj = null;
    let bitmap = null;
    let width = 0;
    let height = 0;

    if (typeof createImageBitmap === "function") {
      const rawBitmap = await createImageBitmap(blob);
      width = rawBitmap.width;
      height = rawBitmap.height;
      const longSide = Math.max(width, height);
      if (longSide > maxDim) {
        const scale = maxDim / longSide;
        const rw = Math.max(1, Math.round(width * scale));
        const rh = Math.max(1, Math.round(height * scale));
        rawBitmap.close();
        bitmap = await createImageBitmap(blob, { resizeWidth: rw, resizeHeight: rh, resizeQuality: "high" });
        width = rw;
        height = rh;
      } else {
        bitmap = rawBitmap;
      }
      sourceObj = bitmap;
    } else {
      const objUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.crossOrigin = "anonymous";
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Image decode failed"));
          el.src = objUrl;
        });
        width = img.naturalWidth || img.width;
        height = img.naturalHeight || img.height;
        sourceObj = img;
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    }

    if (signal && signal.aborted) {
      if (bitmap) bitmap.close();
      throw new DOMException("Aborted", "AbortError");
    }

    const tex = new this.THREE.Texture(sourceObj);
    tex.colorSpace = this.THREE.SRGBColorSpace;
    tex.generateMipmaps = true;
    tex.minFilter = this.THREE.LinearMipmapLinearFilter;
    tex.magFilter = this.THREE.LinearFilter;
    tex.anisotropy = this.anisotropy;
    tex.wrapS = this.THREE.ClampToEdgeWrapping;
    tex.wrapT = this.THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    tex.userData = { width, height, bitmap };
    this.stats.loaded++;
    return { texture: tex, bitmap, width, height };
  }

  disposeTexture(tex) {
    if (!tex) return;
    const bmp = tex.userData && tex.userData.bitmap;
    tex.dispose();
    if (bmp && typeof bmp.close === "function") {
      try { bmp.close(); } catch { /* already closed */ }
    }
    this.stats.disposed++;
  }

  cancelSlot(slot) {
    const cur = this.activeSlots.get(slot);
    if (cur && cur.abort) cur.abort.abort();
  }

  disposeSlot(slot) {
    const cur = this.activeSlots.get(slot);
    if (!cur) return;
    if (cur.abort) cur.abort.abort();
    if (cur.texture) this.disposeTexture(cur.texture);
    this.activeSlots.delete(slot);
  }

  /**
   * Load progressive tiers for a panel slot ("A" or "B").
   * Immediately shows procedural fallback if no texture exists yet, then preview (~2048px),
   * then display (~4096px). Calls onTexture({ texture, tier, aspect, item, unavailable }) on each update.
   */
  async loadForSlot(slot, item, { onTexture, onStatus } = {}) {
    this.cancelSlot(slot);
    const abort = new AbortController();
    const prevEntry = this.activeSlots.get(slot);
    const entry = { abort, texture: prevEntry ? prevEntry.texture : null, itemKey: item.key, tier: "init" };
    this.activeSlots.set(slot, entry);

    const previewUrl = resolveTextureUrl(item, "preview", { proxyBase: this.proxyBase });
    const displayUrl = resolveTextureUrl(item, "display", { proxyBase: this.proxyBase });

    if (!previewUrl && !displayUrl) {
      // Image Library item when proxy is not configured yet
      const fallbackTex = makeProceduralCosmicTexture(this.THREE, item);
      if (entry.texture && entry.texture !== fallbackTex) this.disposeTexture(entry.texture);
      entry.texture = fallbackTex;
      entry.tier = "fallback";
      this.stats.fallbackCount++;
      if (onTexture) onTexture({ texture: fallbackTex, tier: "fallback", aspect: item.aspect, item, unavailable: true });
      if (onStatus) onStatus("Image Library proxy not active; showing preview canvas");
      return;
    }

    let gotReal = false;
    const applyLoaded = (loaded, tier) => {
      if (abort.signal.aborted) {
        this.disposeTexture(loaded.texture);
        return;
      }
      const old = entry.texture;
      entry.texture = loaded.texture;
      entry.tier = tier;
      gotReal = true;
      const aspect = loaded.width && loaded.height ? loaded.width / loaded.height : item.aspect;
      if (onTexture) onTexture({ texture: loaded.texture, tier, aspect, item, unavailable: false });
      if (old && old !== loaded.texture) this.disposeTexture(old);
    };

    try {
      if (previewUrl) {
        if (onStatus) onStatus("Loading preview...");
        const loaded = await this._enqueue(() => this._fetchBitmapTexture(previewUrl, Math.min(2048, this.maxTexSize), abort.signal));
        applyLoaded(loaded, "preview");
      }
      if (displayUrl && displayUrl !== previewUrl && !abort.signal.aborted) {
        if (onStatus) onStatus("Upgrading to high-res...");
        const loaded = await this._enqueue(() => this._fetchBitmapTexture(displayUrl, this.maxTexSize, abort.signal));
        applyLoaded(loaded, "display");
      }
      if (onStatus && !abort.signal.aborted) onStatus("");
    } catch (err) {
      if (err && err.name === "AbortError") return;
      if (!gotReal) {
        const fallbackTex = makeProceduralCosmicTexture(this.THREE, item);
        if (entry.texture && entry.texture !== fallbackTex) this.disposeTexture(entry.texture);
        entry.texture = fallbackTex;
        entry.tier = "fallback";
        this.stats.fallbackCount++;
        if (onTexture) onTexture({ texture: fallbackTex, tier: "fallback", aspect: item.aspect, item, unavailable: false });
        if (onStatus) onStatus("Offline preview active");
      }
    }
  }

  /**
   * Deep-zoom detail tier (requested when zoom > 2.0x and original exceeds display tier).
   */
  async loadDetailForSlot(slot, item, { onTexture, onStatus } = {}) {
    const entry = this.activeSlots.get(slot);
    if (!entry || entry.itemKey !== item.key || entry.tier === "detail") return;
    const detailUrl = resolveTextureUrl(item, "detail", { proxyBase: this.proxyBase });
    if (!detailUrl) return;
    const longOrig = Math.max(item.width || 0, item.height || 0);
    if (longOrig <= 4096) return;

    try {
      if (onStatus) onStatus("Loading detail...");
      const loaded = await this._enqueue(() => this._fetchBitmapTexture(detailUrl, this.maxDetailSize, entry.abort.signal));
      if (entry.abort.signal.aborted) {
        this.disposeTexture(loaded.texture);
        return;
      }
      const old = entry.texture;
      entry.texture = loaded.texture;
      entry.tier = "detail";
      this.stats.detailLoads++;
      if (onTexture) onTexture({ texture: loaded.texture, tier: "detail", aspect: loaded.width / loaded.height, item, unavailable: false });
      if (old && old !== loaded.texture) this.disposeTexture(old);
      if (onStatus) onStatus("");
    } catch {
      if (onStatus) onStatus("");
    }
  }

  disposeAll() {
    for (const slot of [...this.activeSlots.keys()]) this.disposeSlot(slot);
    this.thumbCache.clear();
  }
}
