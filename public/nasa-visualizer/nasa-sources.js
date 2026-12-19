// Dual NASA image source client:
//   1. NASA Science (science.nasa.gov/wp-json/smd/v1/content-list + assets.science.nasa.gov, CORS enabled)
//   2. NASA Image & Video Library (images-api.nasa.gov + allowlisted PopBoard proxy for images-assets.nasa.gov)
// Includes student-friendly metadata cleaning, "Science images first" ranking, and bundled fallback support.

import { FALLBACK_ITEMS, getFallbackByShelf, findFallbackByKey } from "./nasa-manifest.js";

export const NASA_SCIENCE_ENDPOINT = "https://science.nasa.gov/wp-json/smd/v1/content-list";
export const NASA_IMAGES_API_BASE = "https://images-api.nasa.gov";

// Live-verified NASA Science gallery query configs (Dec 18, 2026)
export const NASA_SCIENCE_GALLERIES = Object.freeze({
  roman: {
    requesting_id: 1534201,
    science_org: "26318,22809,26319,26253",
    permalinkPrefix: "/asset/roman/",
    mission: "Nancy Grace Roman Space Telescope",
  },
  webb: {
    requesting_id: 51307,
    science_org: "20138",
    permalinkPrefix: "/asset/webb/",
    mission: "James Webb Space Telescope",
  },
  hubble: {
    requesting_id: 100097,
    science_org: "9380,9379,9369",
    permalinkPrefix: "/asset/hubble/",
    mission: "Hubble Space Telescope",
  },
});

const DEMOTE_TITLE_RE = /\b(logo|briefing|encapsulation|clean\s*room|hardware|poster|press\s*conference|town\s*hall|media\s*day|infographic|patch|insignia)\b/i;
const DEMOTE_DESC_RE = /\b(artist(?:'s)?\s*(?:concept|impression|illustration|rendering)|clean\s*room|briefing)\b/i;

/**
 * Strip HTML tags, decode common HTML entities, remove bare URLs, collapse extra spaces,
 * and preserve clean paragraph breaks for students.
 */
export function cleanNasaText(raw) {
  if (!raw || typeof raw !== "string") return "";
  let s = raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&rsquo;|&#8217;|&#039;/g, "'")
    .replace(/&lsquo;|&#8216;/g, "'")
    .replace(/&ldquo;|&rdquo;|&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .replace(/\u2014|\u2013/g, " - ")
    .replace(/https?:\/\/\S+/gi, "");

  const paras = s
    .split(/\n\s*\n+/)
    .map((p) => p.replace(/[ \t\r\n]+/g, " ").trim())
    .filter(Boolean);
  return paras.join("\n\n");
}

export function rewriteHttps(url) {
  if (!url || typeof url !== "string") return "";
  return url.trim().replace(/^http:\/\//i, "https://");
}

/**
 * Convert an images-assets.nasa.gov URL into the allowlisted PopBoard proxy URL when proxyBase is configured.
 * Returns null if URL is not an allowed JPEG/PNG path on images-assets.nasa.gov.
 */
export function buildProxyImageUrl(assetUrl, proxyBase = "") {
  const clean = rewriteHttps(assetUrl);
  if (!clean) return null;
  let parsed;
  try {
    parsed = new URL(clean);
  } catch {
    return null;
  }
  if (parsed.hostname !== "images-assets.nasa.gov") return null;
  const relPath = parsed.pathname.replace(/^\/+/, "");
  if (!/^image\/[A-Za-z0-9._\-]+\/[A-Za-z0-9._~\-]+\.(jpg|jpeg|png)$/i.test(relPath)) {
    return null;
  }
  if (!proxyBase) return null;
  const base = proxyBase.replace(/\/+$/, "");
  return `${base}?path=${encodeURIComponent(relPath)}`;
}

/**
 * Resolve the actual WebGL texture URL for any normalized item and tier ("thumb" | "preview" | "display" | "detail").
 * NASA Science items load directly with CORS; Image Library items require proxyBase for WebGL textures.
 */
export function resolveTextureUrl(item, tier = "display", { proxyBase = "" } = {}) {
  if (!item) return null;
  const raw =
    tier === "thumb" ? item.thumbUrl
    : tier === "preview" ? item.previewUrl || item.displayUrl
    : tier === "detail" ? item.detailUrl || item.displayUrl
    : item.displayUrl || item.previewUrl;

  if (!raw) return null;
  if (item.source === "nasa-science") {
    return rewriteHttps(raw);
  }
  return buildProxyImageUrl(raw, proxyBase);
}

/**
 * Pick image tier URLs from an Image Library /asset/{nasa_id} items list.
 * Rewrites http:// to https:// and skips .tif/.tiff files. Never assumes a fixed set of variants.
 */
export function pickImageLibraryTiers(hrefs = []) {
  const urls = hrefs
    .map((h) => rewriteHttps(typeof h === "string" ? h : h && h.href))
    .filter((u) => u && /\.(jpg|jpeg|png)$/i.test(u) && !/\.(tif|tiff)$/i.test(u));

  const unique = [...new Set(urls)];
  const findBy = (re) => unique.find((u) => re.test(u)) || "";
  const thumb = findBy(/~thumb\.(jpg|jpeg|png)$/i) || findBy(/~small\.(jpg|jpeg|png)$/i) || unique[0] || "";
  const medium = findBy(/~medium\.(jpg|jpeg|png)$/i) || findBy(/~small\.(jpg|jpeg|png)$/i) || thumb;
  const large = findBy(/~large\.(jpg|jpeg|png)$/i) || "";
  const orig = findBy(/~orig\.(jpg|jpeg|png)$/i) || large || medium;

  return {
    thumbUrl: thumb,
    previewUrl: medium || large || orig,
    displayUrl: large || orig || medium,
    detailUrl: orig || large || medium,
  };
}

/**
 * Normalize one item from NASA Image & Video Library /search response.
 */
export function normalizeImageLibraryItem(raw, shelf = "search") {
  const data = (raw && raw.data && raw.data[0]) || {};
  const id = String(data.nasa_id || "").trim();
  if (!id) return null;

  const links = Array.isArray(raw.links) ? raw.links : [];
  const imgLinks = links.filter((l) => l && l.href && /\.(jpg|jpeg|png)$/i.test(l.href));
  const pickLink = (relOrRe) => imgLinks.find((l) => relOrRe.test(l.href || "")) || null;

  const origLink = pickLink(/~orig\./i) || pickLink(/~large\./i) || pickLink(/~medium\./i) || imgLinks[0];
  const thumbLink = pickLink(/~thumb\./i) || pickLink(/~small\./i) || imgLinks[0];
  const medLink = pickLink(/~medium\./i) || pickLink(/~large\./i) || origLink;
  const largeLink = pickLink(/~large\./i) || origLink;

  const width = Number((origLink && origLink.width) || (medLink && medLink.width)) || 1600;
  const height = Number((origLink && origLink.height) || (medLink && medLink.height)) || 1000;

  return {
    key: `images-api:${id}`,
    source: "images-api",
    id,
    shelf,
    title: cleanNasaText(data.title || id),
    description: cleanNasaText(data.description || data.description_508 || ""),
    altText: cleanNasaText(data.description_508 || data.title || id),
    dateCreated: data.date_created ? String(data.date_created).slice(0, 10) : "",
    center: data.center || "NASA",
    keywords: Array.isArray(data.keywords) ? data.keywords.map((k) => String(k).trim()).filter(Boolean).slice(0, 12) : [],
    credit: cleanNasaText(data.secondary_creator || data.photographer || data.center || "NASA"),
    mission: "",
    instrument: "",
    spectralBand: "",
    pageUrl: `https://images.nasa.gov/details/${encodeURIComponent(id)}`,
    thumbUrl: rewriteHttps(thumbLink ? thumbLink.href : ""),
    previewUrl: rewriteHttps(medLink ? medLink.href : ""),
    displayUrl: rewriteHttps(largeLink ? largeLink.href : ""),
    detailUrl: rewriteHttps(origLink ? origLink.href : ""),
    width,
    height,
    aspect: Math.round((width / height) * 1000) / 1000,
  };
}

/**
 * Merge rich XMP/EXIF fields from images-assets.nasa.gov/.../metadata.json (which sends CORS: *).
 */
export function mergeImageLibraryMetadata(item, meta) {
  if (!item || !meta || typeof meta !== "object") return item;
  const credit = cleanNasaText(meta["XMP:Credit"] || meta["IPTC:Credit"] || meta["EXIF:Artist"] || item.credit);
  const instrument = cleanNasaText(meta["XMP:Instrument"] || item.instrument);
  const spectralBand = cleanNasaText(meta["XMP:SpectralBand"] || item.spectralBand);
  const mission = cleanNasaText(meta["XMP:Mission"] || meta["XMP:Facility"] || item.mission);
  let width = item.width;
  let height = item.height;
  const sizeStr = String(meta["Composite:ImageSize"] || "");
  const m = sizeStr.match(/^(\d+)x(\d+)$/);
  if (m) {
    width = Number(m[1]) || width;
    height = Number(m[2]) || height;
  }
  return {
    ...item,
    credit: credit || item.credit || "NASA",
    instrument,
    spectralBand,
    mission,
    width,
    height,
    aspect: Math.round((width / height) * 1000) / 1000,
  };
}

/**
 * Normalize one item from NASA Science wp-json/smd/v1/content-list response.
 * Client-side filters strictly to postType === "stma" and matching /asset/{mission}/ permalink.
 */
export function normalizeNasaScienceItem(raw, galleryKey = "roman") {
  if (!raw || typeof raw !== "object") return null;
  const cfg = NASA_SCIENCE_GALLERIES[galleryKey];
  const permalink = String(raw.permalink || "");
  if (raw.postType && raw.postType !== "stma") return null;
  if (cfg && !permalink.includes(cfg.permalinkPrefix)) return null;

  const slugMatch = permalink.match(/\/asset\/([^/?#]+\/[^/?#]+)/);
  const id = slugMatch ? slugMatch[1] : String(raw.id || "");
  if (!id) return null;

  // Prefer bundled verified high-res URLs if this item is already in our curated manifest
  const pinned = findFallbackByKey(`nasa-science:${id}`);
  if (pinned) return pinned;

  const thumb = raw.thumbnailImg || {};
  const rawThumbUrl = rewriteHttps(thumb.url || "");
  if (!rawThumbUrl) return null;

  // Upgrade dynamicimage width params when present
  const withWidth = (u, w) => {
    if (u.includes("dynamicimage/")) {
      try {
        const parsed = new URL(u);
        parsed.searchParams.set("w", String(w));
        parsed.searchParams.delete("h");
        return parsed.toString();
      } catch {
        return u;
      }
    }
    return u;
  };

  const width = Number(thumb.width) || 2048;
  const height = Number(thumb.height) || 1365;
  return {
    key: `nasa-science:${id}`,
    source: "nasa-science",
    id,
    shelf: galleryKey,
    title: cleanNasaText(raw.title || id),
    description: cleanNasaText(raw.excerpt || thumb.caption || ""),
    altText: cleanNasaText(thumb.alt || raw.title || id),
    dateCreated: raw.publishDate ? String(raw.publishDate).slice(0, 10) : "",
    center: "NASA Science",
    keywords: [galleryKey, "NASA Science"],
    credit: cleanNasaText(thumb.credits || "NASA Science"),
    mission: cfg ? cfg.mission : "NASA Science",
    instrument: "",
    spectralBand: galleryKey === "webb" || galleryKey === "roman" ? "Infrared" : "",
    pageUrl: permalink.startsWith("http") ? permalink : `https://science.nasa.gov${permalink}`,
    thumbUrl: withWidth(rawThumbUrl, 640),
    previewUrl: withWidth(rawThumbUrl, 2048),
    displayUrl: withWidth(rawThumbUrl, 4096),
    detailUrl: withWidth(rawThumbUrl, 4096),
    width,
    height,
    aspect: Math.round((width / height) * 1000) / 1000,
  };
}

/**
 * Rank science telescope/planetary imagery ahead of hardware, press briefings, logos, or artist concepts.
 * Never removes results so students can still inspect mission hardware photos if they wish.
 */
export function rankScienceFirst(items, enabled = true) {
  if (!enabled || !Array.isArray(items)) return items || [];
  const score = (it) => {
    let s = 0;
    if (it.source === "nasa-science") s += 3;
    if (it.spectralBand) s += 1;
    if (DEMOTE_TITLE_RE.test(it.title || "")) s -= 5;
    if (DEMOTE_DESC_RE.test(it.description || "")) s -= 3;
    return s;
  };
  return items
    .map((item, idx) => ({ item, idx, score: score(item) }))
    .sort((a, b) => (b.score - a.score) || (a.idx - b.idx))
    .map((x) => x.item);
}

/**
 * Build NASA Science content-list query URL (fetched with credentials: "omit").
 */
export function buildNasaScienceUrl(galleryKey, { searchQuery = "", page = 1, count = 24 } = {}) {
  const cfg = NASA_SCIENCE_GALLERIES[galleryKey];
  if (!cfg) return null;
  const params = new URLSearchParams({
    response_format: "json",
    requesting_id: String(cfg.requesting_id),
    current_page: String(page),
    number_of_items: String(count),
    order: "DESC",
    orderby: "date",
    base_terms: JSON.stringify({ category: "", "science-org": cfg.science_org, "internal-terms": "", "news-tags": "" }),
  });
  if (searchQuery) params.set("search_query", searchQuery);
  return `${NASA_SCIENCE_ENDPOINT}?${params.toString()}`;
}

/**
 * Fetch curated shelf items: starts with pinned verified items, then merges live API items when online.
 */
export async function fetchShelfItems(shelfId, { fetchImpl = globalThis.fetch, signal } = {}) {
  const pinned = getFallbackByShelf(shelfId);
  if (typeof fetchImpl !== "function") return pinned;

  const seen = new Set(pinned.map((it) => it.key));
  const merged = [...pinned];

  try {
    if (NASA_SCIENCE_GALLERIES[shelfId]) {
      const url = buildNasaScienceUrl(shelfId, { count: 18 });
      const res = await fetchImpl(url, { credentials: "omit", signal });
      if (res && res.ok) {
        const json = await res.json();
        const content = (json && json.type && Array.isArray(json.type.content)) ? json.type.content : [];
        for (const raw of content) {
          const norm = normalizeNasaScienceItem(raw, shelfId);
          if (norm && !seen.has(norm.key)) {
            seen.add(norm.key);
            merged.push(norm);
          }
        }
      }
    }
  } catch {
    // Graceful fallback: bundled manifest stays complete even if NASA Science endpoint is unreachable
  }
  return merged;
}

/**
 * Open search across NASA Image & Video Library and/or NASA Science galleries.
 * scope: "both" | "images-api" | "nasa-science"
 */
export async function searchNasaImages(query, {
  scope = "both",
  scienceFirst = true,
  fetchImpl = globalThis.fetch,
  signal,
} = {}) {
  const q = String(query || "").trim();
  if (!q) return { science: [], library: [], error: null };

  // Local instant matches from bundled manifest so offline/CI searches always have clean hits
  const ql = q.toLowerCase();
  const localHits = FALLBACK_ITEMS.filter((it) =>
    it.title.toLowerCase().includes(ql) ||
    it.description.toLowerCase().includes(ql) ||
    (it.keywords || []).some((k) => k.toLowerCase().includes(ql))
  );

  const science = [];
  const library = [];
  const seenSci = new Set();
  const seenLib = new Set();

  for (const hit of localHits) {
    if (hit.source === "nasa-science" && scope !== "images-api") {
      seenSci.add(hit.key);
      science.push(hit);
    } else if (hit.source === "images-api" && scope !== "nasa-science") {
      seenLib.add(hit.key);
      library.push(hit);
    }
  }

  let error = null;
  if (typeof fetchImpl === "function") {
    const tasks = [];
    if (scope === "both" || scope === "nasa-science") {
      for (const gk of ["roman", "webb", "hubble"]) {
        const url = buildNasaScienceUrl(gk, { searchQuery: q, count: 12 });
        tasks.push(
          fetchImpl(url, { credentials: "omit", signal })
            .then((r) => (r && r.ok ? r.json() : null))
            .then((json) => {
              const list = (json && json.type && Array.isArray(json.type.content)) ? json.type.content : [];
              for (const raw of list) {
                const norm = normalizeNasaScienceItem(raw, gk);
                if (norm && !seenSci.has(norm.key)) {
                  seenSci.add(norm.key);
                  science.push(norm);
                }
              }
            })
            .catch(() => {})
        );
      }
    }
    if (scope === "both" || scope === "images-api") {
      const url = `${NASA_IMAGES_API_BASE}/search?q=${encodeURIComponent(q)}&media_type=image&page_size=36`;
      tasks.push(
        fetchImpl(url, { signal })
          .then((r) => (r && r.ok ? r.json() : null))
          .then((json) => {
            const list = (json && json.collection && Array.isArray(json.collection.items)) ? json.collection.items : [];
            for (const raw of list) {
              const norm = normalizeImageLibraryItem(raw, "search");
              if (norm && !seenLib.has(norm.key)) {
                seenLib.add(norm.key);
                library.push(norm);
              }
            }
          })
          .catch((e) => {
            if (!science.length && !library.length) error = e && e.message ? e.message : "Search unavailable";
          })
      );
    }
    await Promise.all(tasks);
  }

  return {
    science: rankScienceFirst(science, scienceFirst),
    library: rankScienceFirst(library, scienceFirst),
    error,
  };
}
