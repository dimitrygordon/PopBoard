// Optional Cloudflare Worker API client (?api=https://...) with zero-error static fallback.

export function getApiBase() {
  if (typeof window === "undefined") return "";
  const params = new URLSearchParams(window.location.search);
  const fromParam = params.get("api");
  const fromGlobal = window.RTS_API_BASE || "";
  return (fromParam || fromGlobal).replace(/\/+$/, "");
}

export async function fetchLiveWeatherAll(apiBase = getApiBase(), fetchImpl = globalThis.fetch) {
  if (!apiBase || typeof fetchImpl !== "function") return null;
  try {
    const res = await fetchImpl(`${apiBase}/api/weather/all`, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const data = await res.json();
    return data && data.sites ? data.sites : null;
  } catch {
    return null;
  }
}

export async function fetchCutoutFits({ apiBase = getApiBase(), ra, dec, fov = 0.25, width = 256, height = 256, survey = "CDS/P/DSS2/red" }, fetchImpl = globalThis.fetch) {
  if (!apiBase || typeof fetchImpl !== "function") return null;
  try {
    const qs = new URLSearchParams({
      ra: String(ra),
      dec: String(dec),
      fov: String(fov),
      width: String(width),
      height: String(height),
      survey,
    });
    const res = await fetchImpl(`${apiBase}/api/cutout?${qs}`);
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

export async function postQueueBid(payload, apiBase = getApiBase(), fetchImpl = globalThis.fetch) {
  if (!apiBase || typeof fetchImpl !== "function") return null;
  try {
    const res = await fetchImpl(`${apiBase}/api/queue`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
