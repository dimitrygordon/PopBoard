// PopBoard Remote Telescope Simulator Cloudflare Worker API (scaffold; not deployed).
import { WORKER_SITES, fetchSiteWeather } from "./weather.js";
import { createMemoryStore, createBid, listBids, cancelBid } from "./queue.js";
import { parseCutoutParams, proxyCutout } from "./cutout.js";

const defaultMemStore = createMemoryStore();

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS, ...extraHeaders },
  });
}

export async function handleRequest(request, env = {}, deps = {}) {
  const fetchImpl = deps.fetchImpl || globalThis.fetch;
  const store = env.RTS_KV || deps.store || defaultMemStore;
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS });
  }

  if (request.method === "GET" && path === "/api/weather/all") {
    const entries = await Promise.all(
      Object.keys(WORKER_SITES).map(async (id) => [id, await fetchSiteWeather(id, { fetchImpl })])
    );
    return jsonResponse({ sites: Object.fromEntries(entries) }, 200, { "Cache-Control": "public, max-age=600" });
  }

  if (request.method === "GET" && path === "/api/weather") {
    const siteId = (url.searchParams.get("site") || "").toUpperCase();
    const data = await fetchSiteWeather(siteId, { fetchImpl });
    if (!data) return jsonResponse({ error: "Unknown site" }, 400);
    return jsonResponse(data, 200, { "Cache-Control": "public, max-age=600" });
  }

  if (request.method === "GET" && path === "/api/queue") {
    const items = await listBids(store);
    return jsonResponse({ items });
  }

  if (request.method === "POST" && path === "/api/queue") {
    let body;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: "Invalid JSON" }, 400);
    }
    const item = await createBid(store, body);
    return jsonResponse(item, item.state === "REJECTED" ? 400 : 201);
  }

  const delMatch = request.method === "DELETE" && path.match(/^\/api\/queue\/([A-Za-z0-9_-]+)$/);
  if (delMatch) {
    const updated = await cancelBid(store, delMatch[1]);
    if (!updated) return jsonResponse({ error: "Not found" }, 404);
    return jsonResponse(updated);
  }

  if (request.method === "GET" && path === "/api/cutout") {
    const params = parseCutoutParams(url.searchParams);
    if (params.error) return jsonResponse({ error: params.error }, 400);
    const upstream = await proxyCutout(params, fetchImpl);
    if (!upstream) return jsonResponse({ error: "Archive unavailable" }, 502);
    const buf = await upstream.arrayBuffer();
    return new Response(buf, {
      status: 200,
      headers: {
        "Content-Type": "application/fits",
        "Cache-Control": "public, max-age=86400",
        ...CORS,
      },
    });
  }

  return jsonResponse({ error: "Not found" }, 404);
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
