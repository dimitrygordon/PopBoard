// Unit tests for PopBoard VR NASA Space Image Visualizer:
// proxy allowlist & SSRF guards, dual NASA sources, metadata cleaner, fallback manifest,
// curved panel geometry/aspect preservation, and vr-mp multiplayer adapter/lock guards.

import { test } from "node:test";
import assert from "node:assert/strict";

import { validateImageProxyParams, handleImageProxy } from "../workers/nasa-image-proxy/src/proxy.js";
import { handleRequest } from "../workers/nasa-image-proxy/src/index.js";
import {
  SHELVES,
  FALLBACK_ITEMS,
  WAVELENGTH_LABELS,
  PRESET_COMPARE_PAIRS,
  getFallbackByShelf,
} from "../public/nasa-visualizer/nasa-manifest.js";
import {
  cleanNasaText,
  buildProxyImageUrl,
  resolveTextureUrl,
  pickImageLibraryTiers,
  normalizeImageLibraryItem,
  mergeImageLibraryMetadata,
  normalizeNasaScienceItem,
  rankScienceFirst,
  searchNasaImages,
} from "../public/nasa-visualizer/nasa-sources.js";
import {
  defaultArcForAspect,
  computePanelLayout,
  sampleCurvedSurface,
  computeSideBySideOffsets,
  computeZoomUV,
  PASSTHROUGH_MIN_BOTTOM_M,
} from "../public/nasa-visualizer/nasa-geom.js";
import {
  MP_KEYS,
  PRIVATE_KEYS,
  sanitizeNasaMpState,
  createNasaAdapter,
} from "../public/nasa-visualizer/nasa-mp.js";

// --- 1. Proxy Worker Allowlist & SSRF Security ---

test("proxy allows valid images-assets.nasa.gov JPEG/PNG paths", () => {
  const sp = new URLSearchParams({ path: "image/carina_nebula/carina_nebula~large.jpg" });
  const r = validateImageProxyParams(sp);
  assert.equal(r.ok, true);
  assert.equal(r.upstreamUrl, "https://images-assets.nasa.gov/image/carina_nebula/carina_nebula~large.jpg");

  const sp2 = new URLSearchParams({ path: "image/webb_first_deep_field/webb_first_deep_field~orig.png" });
  assert.equal(validateImageProxyParams(sp2).ok, true);
});

test("proxy rejects SSRF hosts, path traversal, encoded dots, .tif, and metadata.json", () => {
  const badCases = [
    new URLSearchParams({ host: "169.254.169.254", path: "image/a/b.jpg" }),
    new URLSearchParams({ host: "localhost", path: "image/a/b.jpg" }),
    new URLSearchParams({ host: "evil.example.com", path: "image/a/b.jpg" }),
    new URLSearchParams({ path: "image/../../etc/passwd.jpg" }),
    new URLSearchParams({ path: "image/carina/%2e%2e/secret.jpg" }),
    new URLSearchParams({ path: "image/carina/carina~orig.tif" }),
    new URLSearchParams({ path: "image/carina/carina~orig.tiff" }),
    new URLSearchParams({ path: "image/carina/metadata.json" }),
    new URLSearchParams({ path: "image/carina/a.jpg?foo=1" }),
    new URLSearchParams({ path: "image/carina/a.jpg#frag" }),
    new URLSearchParams({ path: "https://evil.com/image/a/b.jpg" }),
    new URLSearchParams({ path: "video/a/b.mp4" }),
  ];
  for (const sp of badCases) {
    const r = validateImageProxyParams(sp);
    assert.equal(r.ok, false, "Expected rejection for: " + sp.toString());
  }
});

test("proxy worker enforces methods, content-type, size limit, redirect block, and CORS headers", async () => {
  const opt = await handleRequest(new Request("https://popboard.us/api/nasa-image", { method: "OPTIONS" }));
  assert.equal(opt.status, 204);
  assert.equal(opt.headers.get("Access-Control-Allow-Origin"), "*");

  const post = await handleRequest(new Request("https://popboard.us/api/nasa-image?path=image/a/b.jpg", { method: "POST" }));
  assert.equal(post.status, 405);

  const redir = await handleImageProxy(
    new Request("https://popboard.us/api/nasa-image?path=image/a/b.jpg"),
    {},
    { fetchImpl: async () => new Response(null, { status: 302, headers: { Location: "http://127.0.0.1/" } }) }
  );
  assert.equal(redir.status, 502);

  const htmlRes = await handleImageProxy(
    new Request("https://popboard.us/api/nasa-image?path=image/a/b.jpg"),
    {},
    { fetchImpl: async () => new Response("<html></html>", { status: 200, headers: { "Content-Type": "text/html" } }) }
  );
  assert.equal(htmlRes.status, 415);

  const huge = await handleImageProxy(
    new Request("https://popboard.us/api/nasa-image?path=image/a/b.jpg"),
    { MAX_IMAGE_BYTES: "1024" },
    { fetchImpl: async () => new Response("x", { status: 200, headers: { "Content-Type": "image/jpeg", "Content-Length": "4096" } }) }
  );
  assert.equal(huge.status, 413);

  const okRes = await handleImageProxy(
    new Request("https://popboard.us/api/nasa-image?path=image/carina_nebula/carina_nebula~large.jpg"),
    {},
    { fetchImpl: async () => new Response(new Uint8Array([0xff, 0xd8, 0xff]), { status: 200, headers: { "Content-Type": "image/jpeg", "Content-Length": "3" } }) }
  );
  assert.equal(okRes.status, 200);
  assert.equal(okRes.headers.get("Access-Control-Allow-Origin"), "*");
  assert.equal(okRes.headers.get("Cache-Control"), "public, max-age=86400");
  assert.equal(okRes.headers.get("X-Content-Type-Options"), "nosniff");
});

// --- 2. Fallback Manifest Integrity ---

test("bundled fallback manifest populates all 6 shelves and Roman Dec 7 2026 science images", () => {
  assert.equal(SHELVES.length, 6);
  for (const sh of SHELVES) {
    const items = getFallbackByShelf(sh.id);
    assert.ok(items.length >= 4, "Shelf " + sh.id + " should have at least 4 pinned items");
  }
  const roman = getFallbackByShelf("roman");
  assert.equal(roman.length, 6);
  for (const it of roman) {
    assert.equal(it.source, "nasa-science");
    assert.match(it.displayUrl, /^https:\/\/assets\.science\.nasa\.gov\/dynamicimage\/.+\?w=4096$/);
    assert.match(it.detailUrl, /^https:\/\/assets\.science\.nasa\.gov\/content\/dam\/science\/missions\/rst\//);
    assert.doesNotMatch(it.title, /press conference|briefing|encapsulation/i);
  }
  for (const it of FALLBACK_ITEMS) {
    assert.ok(it.credit && it.credit.length > 0, "Missing credit on " + it.key);
    assert.ok(it.aspect > 0.2 && it.aspect < 6, "Invalid aspect on " + it.key);
    assert.doesNotMatch(it.title + it.description + it.credit, /\u2014/);
  }
  assert.ok(Object.keys(WAVELENGTH_LABELS).length >= 5);
  assert.ok(PRESET_COMPARE_PAIRS.length >= 3);
});

// --- 3. NASA Source Parsing, Metadata Cleaner, and Science-First Ranker ---

test("cleanNasaText removes URLs, HTML tags, em-dashes, and preserves paragraphs", () => {
  const raw = "<p>Hello &rsquo;space&rsquo; \u2014 visit https://nasa.gov/foo now.</p><p>Second   line\nwith\tspaces.</p>";
  const out = cleanNasaText(raw);
  assert.equal(out, "Hello 'space' - visit now.\n\nSecond line with spaces.");
  assert.doesNotMatch(out, /\u2014/);
});

test("pickImageLibraryTiers rewrites http to https, skips .tif, and adapts to missing ~large", () => {
  const tiers = pickImageLibraryTiers([
    { href: "http://images-assets.nasa.gov/image/PIA24422/PIA24422~orig.tif" },
    { href: "http://images-assets.nasa.gov/image/PIA24422/PIA24422~orig.jpg" },
    { href: "http://images-assets.nasa.gov/image/PIA24422/PIA24422~medium.jpg" },
    { href: "http://images-assets.nasa.gov/image/PIA24422/PIA24422~thumb.jpg" },
  ]);
  assert.equal(tiers.thumbUrl, "https://images-assets.nasa.gov/image/PIA24422/PIA24422~thumb.jpg");
  assert.equal(tiers.previewUrl, "https://images-assets.nasa.gov/image/PIA24422/PIA24422~medium.jpg");
  assert.equal(tiers.displayUrl, "https://images-assets.nasa.gov/image/PIA24422/PIA24422~orig.jpg");
  assert.doesNotMatch(tiers.detailUrl, /\.tif$/i);
});

test("resolveTextureUrl loads NASA Science directly and routes Image Library via proxy", () => {
  const sci = FALLBACK_ITEMS[0];
  assert.match(resolveTextureUrl(sci, "display", { proxyBase: "" }), /^https:\/\/assets\.science\.nasa\.gov\//);

  const lib = FALLBACK_ITEMS.find((x) => x.source === "images-api");
  assert.equal(resolveTextureUrl(lib, "display", { proxyBase: "" }), null);
  const proxied = resolveTextureUrl(lib, "display", { proxyBase: "https://popboard.us/api/nasa-image" });
  assert.match(proxied, /^https:\/\/popboard\.us\/api\/nasa-image\?path=image%2F/);
  assert.equal(buildProxyImageUrl("https://evil.com/image/a/b.jpg", "/api/nasa-image"), null);
});

test("normalizeNasaScienceItem filters out non-stma and wrong mission permalinks", () => {
  assert.equal(normalizeNasaScienceItem({ postType: "post", permalink: "/asset/hubble/foo/" }, "hubble"), null);
  assert.equal(normalizeNasaScienceItem({ postType: "stma", permalink: "/asset/webb/foo/" }, "hubble"), null);
  const valid = normalizeNasaScienceItem({
    postType: "stma",
    permalink: "https://science.nasa.gov/asset/webb/custom-target/",
    title: "Custom Webb Target",
    excerpt: "Infrared stars.",
    publishDate: "2026-12-10",
    thumbnailImg: { url: "https://assets.science.nasa.gov/dynamicimage/assets/test.jpg?w=300", width: 2000, height: 1000 },
  }, "webb");
  assert.ok(valid);
  assert.equal(valid.key, "nasa-science:webb/custom-target");
  assert.match(valid.displayUrl, /w=4096/);
});

test("mergeImageLibraryMetadata extracts XMP credit, instrument, spectralBand, and ImageSize", () => {
  const item = normalizeImageLibraryItem({
    data: [{ nasa_id: "PIA06908", title: "Kepler", description: "X-ray view", center: "JPL", date_created: "2004-10-06T00:00:00Z" }],
    links: [{ href: "https://images-assets.nasa.gov/image/PIA06908/PIA06908~thumb.jpg", width: 640, height: 640 }],
  });
  const merged = mergeImageLibraryMetadata(item, {
    "XMP:Credit": "NASA/CXC/NCSU",
    "XMP:Instrument": "ACIS",
    "XMP:SpectralBand": "X-Ray",
    "Composite:ImageSize": "2400x2400",
  });
  assert.equal(merged.credit, "NASA/CXC/NCSU");
  assert.equal(merged.instrument, "ACIS");
  assert.equal(merged.spectralBand, "X-Ray");
  assert.equal(merged.width, 2400);
  assert.equal(merged.aspect, 1);
});

test("rankScienceFirst demotes press briefings and artist concepts without hiding them", () => {
  const list = [
    { key: "images-api:1", source: "images-api", title: "Roman Press Conference Briefing", description: "Stage photo" },
    { key: "images-api:2", source: "images-api", title: "Carina Nebula", description: "Telescope observation", spectralBand: "Infrared" },
    { key: "images-api:3", source: "images-api", title: "Exoplanet", description: "Artist's concept illustration" },
  ];
  const ranked = rankScienceFirst(list, true);
  assert.equal(ranked.length, 3);
  assert.equal(ranked[0].key, "images-api:2");
  assert.equal(ranked[2].key, "images-api:1");
});

test("searchNasaImages returns local manifest hits even when offline", async () => {
  const res = await searchNasaImages("Orion", { fetchImpl: null });
  assert.ok(res.science.some((x) => x.id === "roman/orion-nebula"));
});

// --- 4. Curved Panel Geometry & Aspect Preservation ---

test("defaultArcForAspect follows spec aspect bands and clamps at 210 deg", () => {
  assert.ok(defaultArcForAspect(0.8) >= 65 && defaultArcForAspect(0.8) <= 80);
  assert.ok(defaultArcForAspect(1.6) >= 80 && defaultArcForAspect(1.6) <= 110);
  assert.ok(defaultArcForAspect(2.8) >= 110 && defaultArcForAspect(2.8) <= 160);
  assert.ok(defaultArcForAspect(4.2) >= 160 && defaultArcForAspect(4.2) <= 210);
  assert.equal(defaultArcForAspect(9.0), 210);
});

test("computePanelLayout preserves aspect ratio at every curve 0..210 and enforces passthrough clearance", () => {
  for (const aspect of [0.85, 1.0, 1.6, 3.39]) {
    for (const curveDeg of [0, 45, 90, 150, 210]) {
      const layout = computePanelLayout({ aspect, curveDeg, heightM: 3.0, radiusM: 4.0 });
      assert.ok(Math.abs(layout.arcWidthM / layout.heightM - aspect) < 1e-6);
      const center = sampleCurvedSurface(layout, 0, 0);
      assert.ok(Math.abs(center.x) < 1e-6);
      assert.ok(Math.abs(center.z - -4.0) < 1e-6);
    }
  }
  const pt = computePanelLayout({ aspect: 1.5, curveDeg: 90, heightM: 6.0, radiusM: 4.0, passthrough: true });
  assert.ok(pt.bottomY >= PASSTHROUGH_MIN_BOTTOM_M - 1e-6);

  const a = computePanelLayout({ aspect: 1.5, curveDeg: 60, heightM: 2.5, radiusM: 4.0 });
  const b = computePanelLayout({ aspect: 1.0, curveDeg: 60, heightM: 2.5, radiusM: 4.0 });
  const off = computeSideBySideOffsets(a, b);
  assert.ok(off.left.x < 0 && off.right.x > 0);

  const uv = computeZoomUV({ zoom: 4, panX: 10, panY: -10 });
  assert.equal(uv.zoom, 4);
  assert.ok(Math.abs(uv.panX - 0.375) < 1e-6);
  assert.ok(Math.abs(uv.panY - -0.375) < 1e-6);
});

// --- 5. Multiplayer Adapter & Lock Guards ---

test("sanitizeNasaMpState clamps values and rejects hostile payloads", () => {
  const clean = sanitizeNasaMpState({
    imgA: "nasa-science:roman/orion-nebula",
    imgB: "javascript:alert(1)",
    compareMode: "bogus",
    wipe: 99,
    overlay: -5,
    curveDeg: 999,
    heightM: 0.01,
    radiusM: 500,
    infoLocked: "yes",
    spotlightSeq: -3,
    headPose: [1, 2, 3],
  });
  assert.equal(clean.imgA, "nasa-science:roman/orion-nebula");
  assert.equal(clean.imgB, "");
  assert.equal(clean.compareMode, "off");
  assert.equal(clean.wipe, 0.95);
  assert.equal(clean.overlay, 0);
  assert.equal(clean.curveDeg, 210);
  assert.equal(clean.heightM, 1.0);
  assert.equal(clean.radiusM, 8.0);
  assert.equal(clean.infoLocked, false);
  assert.equal(clean.spotlightSeq, 0);
  assert.equal("headPose" in clean, false);
});

test("createNasaAdapter strips private keys and enforces Demo Lock state", () => {
  const lab = {
    imgA: "nasa-science:roman/orion-nebula",
    imgB: "",
    imgC: "",
    compareMode: "off",
    wipe: 0.5,
    overlay: 0.5,
    curveDeg: 78,
    heightM: 3.0,
    radiusM: 4.0,
    infoLocked: true,
    spotlightSeq: 1,
    headPose: [0, 1.6, 0],
    searchHistory: ["nebula"],
  };
  let lockFlag = false;
  const adapter = createNasaAdapter({
    getState: () => lab,
    applyState: (c) => Object.assign(lab, c),
    lock: (on) => { lockFlag = on; },
    toast: () => {},
    anchor: () => ({ x: 0, y: 0, z: 0, yaw: 0 }),
    environment: () => [],
    sceneStats: () => ({ drawCalls: 4 }),
  });

  const snap = adapter.getState();
  for (const k of MP_KEYS) assert.ok(k in snap);
  for (const p of PRIVATE_KEYS) assert.equal(p in snap, false);

  adapter.setLocked(true, "Teacher demo");
  assert.equal(lockFlag, true);
  assert.equal(adapter.locked, true);

  adapter.applyState({ imgA: "nasa-science:roman/fornax-a", curveDeg: 110, infoLocked: false, spotlightSeq: 2, headPose: [9, 9, 9] });
  assert.equal(lab.imgA, "nasa-science:roman/fornax-a");
  assert.equal(lab.curveDeg, 110);
  assert.equal(lab.infoLocked, false);
  assert.equal(lab.spotlightSeq, 2);
  assert.deepEqual(lab.headPose, [0, 1.6, 0]);
});
