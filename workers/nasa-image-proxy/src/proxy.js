// Allowlisted, CORS-safe streaming proxy for NASA Image & Video Library assets.
// Strictly permits only images-assets.nasa.gov JPEG/PNG paths under image/{nasa_id}/{file}.
// Streams upstream bodies without buffering huge originals in memory.

export const ALLOWED_HOSTS = Object.freeze(["images-assets.nasa.gov"]);
export const ALLOWED_PATH_RE = /^image\/[A-Za-z0-9._\-]+\/[A-Za-z0-9._~\-]+\.(jpg|jpeg|png)$/i;
export const ALLOWED_CONTENT_TYPES = Object.freeze(["image/jpeg", "image/png"]);
export const DEFAULT_MAX_BYTES = 50 * 1024 * 1024; // 50 MB guard

export const CORS_HEADERS = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Accept, Range",
});

function hasTraversalOrEncodingTrick(raw) {
  if (typeof raw !== "string" || !raw.length || raw.length > 512) return true;
  if (raw.includes("..") || raw.includes("\\") || raw.includes("?") || raw.includes("#")) return true;
  if (raw.includes("@") || raw.includes("://") || raw.includes("\0")) return true;
  // Reject percent-encoded slashes, dots, or control chars
  if (/%2e|%2f|%5c|%00|%0a|%0d/i.test(raw)) return true;
  return false;
}

/**
 * Validate ?path=image/{nasa_id}/{file} (or optional explicit ?host=images-assets.nasa.gov).
 * Returns { ok: true, host, path, upstreamUrl } or { ok: false, status, error }.
 */
export function validateImageProxyParams(searchParams) {
  const rawPath = (searchParams.get("path") || "").trim();
  const rawHost = (searchParams.get("host") || "images-assets.nasa.gov").trim().toLowerCase();

  if (!ALLOWED_HOSTS.includes(rawHost)) {
    return { ok: false, status: 403, error: "Host not allowlisted" };
  }
  if (hasTraversalOrEncodingTrick(rawPath)) {
    return { ok: false, status: 400, error: "Invalid image path" };
  }
  const normalizedPath = rawPath.replace(/^\/+/, "");
  if (!ALLOWED_PATH_RE.test(normalizedPath)) {
    return { ok: false, status: 400, error: "Only NASA image JPEG/PNG paths are allowed" };
  }
  // Construct canonical URL and re-verify parsed origin/pathname against SSRF tricks
  let parsed;
  try {
    parsed = new URL(`https://${rawHost}/${normalizedPath}`);
  } catch {
    return { ok: false, status: 400, error: "Malformed upstream URL" };
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== rawHost || parsed.port !== "") {
    return { ok: false, status: 403, error: "Upstream origin mismatch" };
  }
  if (parsed.pathname !== `/${normalizedPath}` || parsed.search !== "" || parsed.hash !== "") {
    return { ok: false, status: 400, error: "Unexpected URL components" };
  }
  return {
    ok: true,
    host: rawHost,
    path: normalizedPath,
    upstreamUrl: parsed.toString(),
  };
}

export function isAllowedContentType(contentType) {
  if (!contentType || typeof contentType !== "string") return false;
  const base = contentType.split(";")[0].trim().toLowerCase();
  return ALLOWED_CONTENT_TYPES.includes(base);
}

/**
 * Handle a GET/HEAD request to /api/nasa-image.
 * Streams upstream response body directly with CORS and 24h public cache headers.
 */
export async function handleImageProxy(request, env = {}, deps = {}) {
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json; charset=utf-8", Allow: "GET, HEAD, OPTIONS", ...CORS_HEADERS },
    });
  }

  const url = new URL(request.url);
  const check = validateImageProxyParams(url.searchParams);
  if (!check.ok) {
    return new Response(JSON.stringify({ error: check.error }), {
      status: check.status,
      headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
    });
  }

  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const maxBytes = Number(env.MAX_IMAGE_BYTES) || deps.maxBytes || DEFAULT_MAX_BYTES;

  let upstream;
  try {
    upstream = await fetchImpl(check.upstreamUrl, {
      method: request.method,
      redirect: "manual",
      headers: { Accept: "image/jpeg, image/png;q=0.9" },
      cf: { cacheEverything: true, cacheTtl: 86400 },
    });
  } catch {
    return new Response(JSON.stringify({ error: "Upstream fetch failed" }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
    });
  }

  // Reject redirects to prevent open-redirect SSRF off the allowlisted host
  if (upstream.status >= 300 && upstream.status < 400) {
    return new Response(JSON.stringify({ error: "Upstream redirect blocked" }), {
      status: 502,
      headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
    });
  }

  if (!upstream.ok) {
    return new Response(JSON.stringify({ error: "NASA image not found", upstreamStatus: upstream.status }), {
      status: upstream.status === 404 ? 404 : 502,
      headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
    });
  }

  const ct = upstream.headers.get("content-type") || "";
  if (!isAllowedContentType(ct)) {
    return new Response(JSON.stringify({ error: "Disallowed upstream content type" }), {
      status: 415,
      headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
    });
  }

  const lenHeader = upstream.headers.get("content-length");
  if (lenHeader !== null) {
    const bytes = Number(lenHeader);
    if (Number.isFinite(bytes) && bytes > maxBytes) {
      return new Response(JSON.stringify({ error: "Upstream image exceeds size limit" }), {
        status: 413,
        headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
      });
    }
  }

  const outHeaders = new Headers({
    "Content-Type": ct.split(";")[0].trim().toLowerCase(),
    "Cache-Control": "public, max-age=86400",
    "X-Content-Type-Options": "nosniff",
    ...CORS_HEADERS,
  });
  if (lenHeader) outHeaders.set("Content-Length", lenHeader);
  const etag = upstream.headers.get("etag");
  if (etag) outHeaders.set("ETag", etag);

  return new Response(request.method === "HEAD" ? null : upstream.body, {
    status: 200,
    headers: outHeaders,
  });
}
