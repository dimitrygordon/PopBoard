import test from "node:test";
import assert from "node:assert/strict";
import { computeTargetGeometry, estimateExposureMetrics } from "../public/remote-telescope/rts-astro.js";
import { SITE_BY_ID } from "../public/remote-telescope/rts-sites.js";
import { TARGET_BY_ID } from "../public/remote-telescope/rts-catalog.js";
import { computeSiteTimeline } from "../public/remote-telescope/rts-visibility.js";
import {
  centuriesSinceJ2000,
  precessRaDec,
  raDecToAltAz,
  angleBetweenDeg,
} from "../public/night-sky/ns-astro.js";
import { sunPosition, moonGeocentric, moonTopocentric } from "../public/night-sky/ns-ephem.js";

test("Pogson magnitude scale: 5 magnitudes fainter gives exact 100x signal flux ratio", () => {
  const site = SITE_BY_ID.KP;
  const bright = { ...TARGET_BY_ID.M42, magV: 4.0 };
  const faint = { ...TARGET_BY_ID.M42, magV: 9.0 };
  const mBright = estimateExposureMetrics({
    site,
    target: bright,
    filterId: "r",
    exptimeSec: 60,
    stackCount: 1,
    binning: "1x1",
    airmassX: 1.2,
  });
  const mFaint = estimateExposureMetrics({
    site,
    target: faint,
    filterId: "r",
    exptimeSec: 60,
    stackCount: 1,
    binning: "1x1",
    airmassX: 1.2,
  });
  const ratio = mBright.signalE / mFaint.signalE;
  assert.ok(Math.abs(ratio - 100) < 1e-6, `Expected 100x flux ratio for 5 mag step, got ${ratio}`);
  assert.ok(mBright.snr >= 12 && mBright.snr < 500, `Typical M42 60s SNR should be sensible, got ${mBright.snr}`);
});

test("Sky background scales with aperture area and pixel solid angle (8m vs 2m ratio)", () => {
  const target = TARGET_BY_ID.M42;
  const vlt = SITE_BY_ID.PA; // 8.2 m, 0.25"/px
  const liv = SITE_BY_ID.LP; // 2.0 m, 0.15"/px
  const mVlt = estimateExposureMetrics({
    site: vlt,
    target,
    filterId: "r",
    exptimeSec: 60,
    stackCount: 1,
    binning: "1x1",
    airmassX: 1.1,
  });
  const mLiv = estimateExposureMetrics({
    site: liv,
    target,
    filterId: "r",
    exptimeSec: 60,
    stackCount: 1,
    binning: "1x1",
    airmassX: 1.1,
  });
  const expectedRatio = Math.pow(vlt.apertureM / liv.apertureM, 2) * Math.pow(vlt.pixelScaleArcsec / liv.pixelScaleArcsec, 2);
  const actualRatio = mVlt.skyE / mLiv.skyE;
  assert.ok(
    Math.abs(actualRatio - expectedRatio) < 1e-6,
    `Expected skyE ratio ${expectedRatio.toFixed(4)}, got ${actualRatio.toFixed(4)}`
  );
  // Same pixel scale 8m vs 2m gives exact 16x sky background
  const site8m = { ...liv, apertureM: 8.0, pixelScaleArcsec: 0.15 };
  const m8 = estimateExposureMetrics({
    site: site8m,
    target,
    filterId: "r",
    exptimeSec: 60,
    stackCount: 1,
    binning: "1x1",
    airmassX: 1.1,
  });
  assert.ok(Math.abs(m8.skyE / mLiv.skyE - 16) < 1e-6, `Expected 16x sky ratio for 8m vs 2m at equal pixel scale`);
});

test("Sun and Moon alt/az are not double-precessed and target is precessed to date for separation", () => {
  const unixMs = Date.UTC(2026, 11, 25, 4, 0, 0);
  const site = SITE_BY_ID.MK;
  const target = TARGET_BY_ID.M42;
  const g = computeTargetGeometry(site, target, unixMs);

  const sun = sunPosition(unixMs);
  const moon = moonTopocentric(unixMs, site.latDeg, site.lonDeg);
  const sunNoDouble = raDecToAltAz(sun.raDeg / 15, sun.decDeg, unixMs, site.latDeg, site.lonDeg, { precession: false });
  const moonNoDouble = raDecToAltAz(moon.raDeg / 15, moon.decDeg, unixMs, site.latDeg, site.lonDeg, { precession: false });

  assert.ok(Math.abs(g.sunAltDeg - sunNoDouble.alt) < 1e-9, "Sun alt must match no-double-precession value");
  assert.ok(Math.abs(g.moonAltDeg - moonNoDouble.alt) < 1e-9, "Moon alt must match no-double-precession value");
  assert.ok(Math.abs(g.moonAzDeg - moonNoDouble.az) < 1e-9, "Moon az must match no-double-precession value");

  const targetDate = precessRaDec(target.raDeg, target.decDeg, centuriesSinceJ2000(unixMs));
  const expectedSunSep = angleBetweenDeg(targetDate.raDeg, targetDate.decDeg, sun.raDeg, sun.decDeg);
  const expectedMoonSep = angleBetweenDeg(targetDate.raDeg, targetDate.decDeg, moon.raDeg, moon.decDeg);
  assert.ok(Math.abs(g.sunSepDeg - expectedSunSep) < 1e-9, "Sun separation must compare equinox-of-date target to date Sun");
  assert.ok(Math.abs(g.moonSepDeg - expectedMoonSep) < 1e-9, "Moon separation must compare equinox-of-date target to date Moon");
});

test("HST uses moonGeocentric and 50 deg Sun avoidance (including fallback)", () => {
  const unixMs = Date.UTC(2026, 5, 15, 12, 0, 0);
  const hst = SITE_BY_ID.HST;
  assert.equal(hst.sunAvoidDeg, 50.0);

  const target = TARGET_BY_ID.M42;
  const g = computeTargetGeometry(hst, target, unixMs);
  const targetDate = precessRaDec(target.raDeg, target.decDeg, centuriesSinceJ2000(unixMs));
  const moonGeo = moonGeocentric(unixMs);
  const expectedGeoSep = angleBetweenDeg(targetDate.raDeg, targetDate.decDeg, moonGeo.raDeg, moonGeo.decDeg);
  assert.ok(Math.abs(g.moonSepDeg - expectedGeoSep) < 1e-9, "HST must use geocentric Moon position");

  // Verify 50 deg fallback when sunAvoidDeg is omitted on a space site
  const sun = sunPosition(unixMs);
  const hstNoLimit = { ...hst, sunAvoidDeg: undefined };
  // Target 55 deg from Sun should be observable under 50 deg limit (would have been blocked under old 62.5 deg)
  const targetAt55 = { ...target, raDeg: (sun.raDeg + 55) % 360, decDeg: sun.decDeg };
  const g55 = computeTargetGeometry(hstNoLimit, targetAt55, unixMs);
  assert.ok(!g55.blockReason || !g55.blockReason.includes("Sun"), `Target ~55 deg from Sun should not be Sun-blocked: ${g55.blockReason}`);
});

test("Site specs, catalog magnitudes, and visibility minAltDeg consistency", () => {
  assert.equal(SITE_BY_ID.PA.apertureM, 8.2);
  assert.equal(TARGET_BY_ID.M45.magV, 1.6);
  assert.equal(TARGET_BY_ID.NGC3372.magV, 1.0);

  const startMs = Date.UTC(2026, 0, 15, 0, 0, 0);
  const tl = computeSiteTimeline(SITE_BY_ID.KP, TARGET_BY_ID.M42, startMs, { hours: 24, stepMin: 30 });
  for (const pt of tl.points) {
    if (pt.isObservable) {
      assert.ok(pt.altDeg >= (SITE_BY_ID.KP.minAltDeg ?? 30), `Observable timeline point alt ${pt.altDeg} must be >= minAltDeg`);
    }
  }
});
