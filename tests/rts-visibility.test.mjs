import test from "node:test";
import assert from "node:assert/strict";
import { SITES } from "../public/remote-telescope/rts-sites.js";
import { CATALOG } from "../public/remote-telescope/rts-catalog.js";
import { computeSubsolarPoint, computeSiteTimeline, computeNetworkVisibility, renderVisibilityPanelHtml } from "../public/remote-telescope/rts-visibility.js";

test("computeSubsolarPoint returns valid solar declination and longitude", () => {
  const decSolstice = computeSubsolarPoint(Date.UTC(2026, 11, 21, 12, 0, 0));
  assert.ok(decSolstice.latDeg < -22.5 && decSolstice.latDeg > -24.0, `Dec solstice lat=${decSolstice.latDeg}`);
  assert.ok(decSolstice.lonDeg >= -180 && decSolstice.lonDeg <= 180);
});

test("computeNetworkVisibility covers all 5 observatories with 24h and 48h horizons", () => {
  const m42 = CATALOG.find((t) => t.id === "M42");
  const net24 = computeNetworkVisibility(m42, Date.UTC(2026, 11, 19, 0, 0, 0), { hours: 24, stepMin: 30 });
  assert.strictEqual(net24.timelines.length, 5);
  assert.strictEqual(net24.timelines[0].points.length, 49);
  const net48 = computeNetworkVisibility(m42, Date.UTC(2026, 11, 19, 0, 0, 0), { hours: 48, stepMin: 60 });
  assert.strictEqual(net48.timelines[0].points.length, 49);
});

test("47 Tucanae shows 0 observable hours at Kitt Peak and >0 at Paranal", () => {
  const kp = SITES.find((s) => s.id === "KP");
  const pa = SITES.find((s) => s.id === "PA");
  const tuc = CATALOG.find((t) => t.id === "NGC104");
  const tlKp = computeSiteTimeline(kp, tuc, Date.UTC(2026, 11, 19, 0, 0, 0), { hours: 24, stepMin: 30 });
  const tlPa = computeSiteTimeline(pa, tuc, Date.UTC(2026, 11, 19, 0, 0, 0), { hours: 24, stepMin: 30 });
  assert.strictEqual(tlKp.observableHours, 0);
  assert.ok(tlPa.observableHours >= 2, `expected >=2h above 30 deg at Paranal, got ${tlPa.observableHours}`);
});

test("renderVisibilityPanelHtml outputs terminator SVG and all 5 site pins", () => {
  const m42 = CATALOG.find((t) => t.id === "M42");
  const html = renderVisibilityPanelHtml({ target: m42, activeSiteId: "MK", simMs: Date.UTC(2026, 11, 19, 8, 0, 0) });
  for (const id of ["KP", "MK", "LP", "PA", "HST"]) {
    assert.ok(html.includes(`data-site="${id}"`), `missing site pin ${id}`);
  }
  assert.ok(html.includes("rts-world-map-svg"));
});
