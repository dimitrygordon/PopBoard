// Live Open-Meteo observatory weather proxy with edge cache + HST space fallback.

export const WORKER_SITES = {
  KP:  { id: "KP",  lat: 31.9575,   lon: -111.601,   elev: 2096, isSpace: false },
  MK:  { id: "MK",  lat: 19.823806, lon: -155.46906, elev: 4213, isSpace: false },
  LP:  { id: "LP",  lat: 28.76234,  lon: -17.87925,  elev: 2363, isSpace: false },
  PA:  { id: "PA",  lat: -24.62722, lon: -70.40417,  elev: 2635, isSpace: false },
  HST: { id: "HST", lat: null,      lon: null,       elev: null, isSpace: true  },
};

const CACHE_TTL_MS = 10 * 60 * 1000; // 10 min
const memCache = new Map();

export function parseOpenMeteoCurrent(json) {
  const cur = (json && json.current) || {};
  const tempC = Number(cur.temperature_2m ?? 8);
  const dewC = Number(cur.dew_point_2m ?? tempC - 8);
  return {
    cloudPct: Math.round(Number(cur.cloud_cover ?? 15)),
    humidityPct: Math.round(Number(cur.relative_humidity_2m ?? 40)),
    windMs: Number(Number(cur.wind_gusts_10m ?? cur.wind_speed_10m ?? 5).toFixed(1)),
    tempC: Number(tempC.toFixed(1)),
    dewSpreadC: Number((tempC - dewC).toFixed(1)),
    precipMm: Number(cur.precipitation ?? 0),
    source: "open-meteo",
  };
}

export async function fetchSiteWeather(siteId, { fetchImpl = globalThis.fetch, nowMs = Date.now(), bypassCache = false } = {}) {
  const site = WORKER_SITES[siteId];
  if (!site) return null;
  if (site.isSpace) {
    return { siteId: "HST", isSpace: true, weather: null, status: "SPACE_CLEAR", fetchedAt: nowMs };
  }

  const cached = !bypassCache && memCache.get(siteId);
  if (cached && nowMs - cached.fetchedAt < CACHE_TTL_MS) {
    return { ...cached, cached: true };
  }

  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${site.lat}&longitude=${site.lon}&elevation=${site.elev}` +
    "&current=temperature_2m,relative_humidity_2m,dew_point_2m,precipitation,cloud_cover,wind_speed_10m,wind_gusts_10m&wind_speed_unit=ms";

  try {
    const res = await fetchImpl(url);
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    const json = await res.json();
    const record = {
      siteId,
      isSpace: false,
      weather: parseOpenMeteoCurrent(json),
      status: "OK",
      fetchedAt: nowMs,
      cached: false,
    };
    memCache.set(siteId, record);
    return record;
  } catch {
    return {
      siteId,
      isSpace: false,
      weather: { cloudPct: 18, humidityPct: 42, windMs: 5.5, tempC: 7.0, dewSpreadC: 9.0, precipMm: 0, source: "fallback" },
      status: "WEATHER_UNAVAILABLE",
      fetchedAt: nowMs,
      cached: false,
    };
  }
}

export function clearWeatherCache() {
  memCache.clear();
}
