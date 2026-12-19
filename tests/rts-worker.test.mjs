import test from "node:test";
import assert from "node:assert/strict";
import { handleRequest } from "../workers/rts-api/src/index.js";
import { clearWeatherCache } from "../workers/rts-api/src/weather.js";
import { createMemoryStore, transitionBid } from "../workers/rts-api/src/queue.js";

test("Worker /api/weather parses Open-Meteo, caches, and returns SPACE_CLEAR for HST", async () => {
  clearWeatherCache();
  let calls = 0;
  const mockFetch = async () => {
    calls += 1;
    return new Response(
      JSON.stringify({
        current: { temperature_2m: 6.2, dew_point_2m: -4.1, relative_humidity_2m: 38, cloud_cover: 14, wind_gusts_10m: 5.4, precipitation: 0 },
      }),
      { status: 200 }
    );
  };

  const r1 = await handleRequest(new Request("https://rts.example/api/weather?site=KP"), {}, { fetchImpl: mockFetch });
  assert.strictEqual(r1.status, 200);
  const j1 = await r1.json();
  assert.strictEqual(j1.siteId, "KP");
  assert.strictEqual(j1.weather.cloudPct, 14);
  assert.strictEqual(j1.cached, false);

  const r2 = await handleRequest(new Request("https://rts.example/api/weather?site=KP"), {}, { fetchImpl: mockFetch });
  const j2 = await r2.json();
  assert.strictEqual(j2.cached, true);
  assert.strictEqual(calls, 1);

  const rHst = await handleRequest(new Request("https://rts.example/api/weather?site=HST"), {}, { fetchImpl: mockFetch });
  const jHst = await rHst.json();
  assert.strictEqual(jHst.isSpace, true);
  assert.strictEqual(jHst.status, "SPACE_CLEAR");
});

test("Worker /api/queue handles POST, GET, transitions, and DELETE cancel", async () => {
  const store = createMemoryStore();
  const postRes = await handleRequest(
    new Request("https://rts.example/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siteId: "MK", object: "M 42", raDeg: 83.82, decDeg: -5.39, filterId: "Ha", exptimeSec: 120, stackCount: 4 }),
    }),
    {},
    { store }
  );
  assert.strictEqual(postRes.status, 201);
  const created = await postRes.json();
  assert.strictEqual(created.state, "QUEUED");

  const checked = await transitionBid(store, created.id, "WEATHER_CHECK");
  assert.strictEqual(checked.state, "WEATHER_CHECK");
  const exposing = await transitionBid(store, created.id, "EXPOSING");
  assert.strictEqual(exposing.state, "EXPOSING");

  const listRes = await handleRequest(new Request("https://rts.example/api/queue"), {}, { store });
  const listed = await listRes.json();
  assert.strictEqual(listed.items.length, 1);

  const delRes = await handleRequest(new Request(`https://rts.example/api/queue/${created.id}`, { method: "DELETE" }), {}, { store });
  const cancelled = await delRes.json();
  assert.strictEqual(cancelled.state, "CANCELLED");

  // Invalid coordinates rejected
  const badRes = await handleRequest(
    new Request("https://rts.example/api/queue", {
      method: "POST",
      body: JSON.stringify({ siteId: "MK", raDeg: 999, decDeg: 0, exptimeSec: 60 }),
    }),
    {},
    { store }
  );
  assert.strictEqual(badRes.status, 400);
});

test("Worker /api/cutout validates params and proxies CDS hips2fits", async () => {
  const bad = await handleRequest(new Request("https://rts.example/api/cutout?ra=999&dec=0"));
  assert.strictEqual(bad.status, 400);

  const mockFetch = async () => new Response(new Uint8Array(2880), { status: 200, headers: { "Content-Type": "application/fits" } });
  const ok = await handleRequest(
    new Request("https://rts.example/api/cutout?ra=83.82&dec=-5.39&fov=0.25&width=256&height=256&survey=CDS/P/DSS2/red"),
    {},
    { fetchImpl: mockFetch }
  );
  assert.strictEqual(ok.status, 200);
  assert.strictEqual(ok.headers.get("Content-Type"), "application/fits");
});
