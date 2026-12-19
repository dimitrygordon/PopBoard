// PopBoard NASA Image Library CORS Proxy Worker (scaffold; do NOT deploy without Dimitry's approval).
import { CORS_HEADERS, handleImageProxy } from "./proxy.js";

export async function handleRequest(request, env = {}, deps = {}) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (url.pathname === "/api/nasa-image") {
    return handleImageProxy(request, env, deps);
  }
  if (request.method === "GET" && url.pathname === "/api/health") {
    return new Response(JSON.stringify({ ok: true, service: "popboard-nasa-image-proxy" }), {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
    });
  }
  return new Response(JSON.stringify({ error: "Not found" }), {
    status: 404,
    headers: { "Content-Type": "application/json; charset=utf-8", ...CORS_HEADERS },
  });
}

export default {
  fetch(request, env) {
    return handleRequest(request, env);
  },
};
