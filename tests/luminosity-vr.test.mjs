import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as M from "../public/luminosity/vr/lum-vr-model.js";
import * as L from "../public/luminosity/vr/lum-vr-panel-layout.js";
import { SHELL_RADII, TILE_COUNTS } from "../public/luminosity/vr/lum-vr-shells.js";
import { paintBoard } from "../public/luminosity/vr/lum-vr-panels.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);
const rel = (a, b, tol, msg) => assert.ok(Math.abs(a - b) / Math.max(Math.abs(b), 1e-30) <= tol, (msg || "") + " " + a + " vs " + b);

test("desktop parity: fluxRel, absMagFromL, appMag, ratioFromDeltaM", () => {
  near(M.fluxRel(1, 10), 1, 1e-12);
  near(M.fluxRel(1, 20), 0.25, 1e-12);
  near(M.fluxRel(25.4, 2.64), 25.4 / Math.pow(2.64 / 10, 2), 1e-12);
  near(M.absMagFromL(1), 4.83, 1e-12);
  near(M.absMagFromL(25.4), 4.83 - 2.5 * Math.log10(25.4), 1e-12);
  near(M.appMag(4.83, 10), 4.83, 1e-12);
  near(M.ratioFromDeltaM(5), 0.01, 1e-12);
  near(1 / M.ratioFromDeltaM(5), 100, 1e-12);
  near(M.ratioFromDeltaM(1), Math.pow(10, -0.4), 1e-12);
  near(M.distanceModulus(10), 0, 1e-12);
});

test("starDerived uses catalog M_V for presets and total light otherwise", () => {
  const html = pub("study-luminosity.html");
  assert.match(html, /function starDerived\(s\)\{ var mag=magnitudeReadout\(s\)/);
  assert.match(html, /catalogPreset/);
  for (const star of M.REAL_STARS) {
    const custom = M.starDerived({ L: star.L, d: star.d });
    near(custom.M, 4.83 - 2.5 * Math.log10(star.L), 1e-12, star.name);
    near(custom.m, custom.M + 5 * Math.log10(star.d) - 5, 1e-12, star.name);
    assert.equal(custom.catalog, false);
    assert.equal(custom.magLabel, "Magnitude from total light");
    const preset = M.derivedStar({ name: star.name, preset: star.name, L: star.L, d: star.d, A: 0 });
    near(preset.M, star.M, 1e-12, star.name + " catalog M_V");
    near(preset.m, star.M + 5 * Math.log10(star.d) - 5, 1e-12, star.name);
    assert.equal(preset.catalog, true);
    assert.equal(preset.magLabel, "M_V");
  }
  near(M.absMagFromL(0.0017), 11.747, 0.01, "Proxima magnitude from total light");
  near(M.absMagFromL(90000), -7.555, 0.01, "Betelgeuse magnitude from total light");
  near(M.derivedStar({ name: "Proxima Centauri", preset: "Proxima Centauri", L: 0.0017, d: 1.3, A: 0 }).M, 15.60, 1e-12);
  near(M.derivedStar({ name: "Betelgeuse", preset: "Betelgeuse", L: 90000, d: 168, A: 0 }).M, -5.85, 1e-12);
  assert.match(M.BOLOMETRIC_CAPTION, /visible M_V is fainter/);
  assert.match(M.BOLOMETRIC_CAPTION, /15\.60/);
});

test("presets use catalog temperature and R = sqrt(L) * (5772/T)^2", () => {
  const state = M.defaultState();
  for (const star of M.REAL_STARS) {
    M.applyPreset(state, star.name);
    assert.equal(state.starA.T, star.T, star.name);
    near(state.starA.R, Math.sqrt(star.L) * Math.pow(5772 / star.T, 2), 1e-12, star.name);
    assert.equal(state.starA.preset, star.name);
  }
  assert.notEqual(M.REAL_STARS.find((s) => s.name === "Proxima Centauri").T, 5772);
  assert.notEqual(M.REAL_STARS.find((s) => s.name === "Betelgeuse").T, 5772);
});

test("shell radii stay in the 1:2:3 ratio and areas stay 1:4:9", () => {
  assert.equal(SHELL_RADII.length, 3);
  near(SHELL_RADII[1] / SHELL_RADII[0], 2, 1e-12);
  near(SHELL_RADII[2] / SHELL_RADII[0], 3, 1e-12);
  near((SHELL_RADII[1] * SHELL_RADII[1]) / (SHELL_RADII[0] * SHELL_RADII[0]), 4, 1e-12);
  near((SHELL_RADII[2] * SHELL_RADII[2]) / (SHELL_RADII[0] * SHELL_RADII[0]), 9, 1e-12);
  assert.deepEqual(TILE_COUNTS, [1, 4, 9]);
});

function stubBoardContext(calls) {
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    textAlign: "left",
    textBaseline: "alphabetic",
    fillRect() {},
    strokeRect() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    arcTo() {},
    rect() {},
    clip() {},
    stroke() {},
    fill() {},
    save() {},
    restore() {},
    setLineDash() {},
    measureText(text) {
      const px = Number((String(ctx.font).match(/([0-9.]+)px/) || [])[1] || 56);
      return { width: String(text).length * px * 0.52 };
    },
    fillText(text) { calls.push(String(text)); },
  };
  return ctx;
}

test("VR board draws the cool star caveat with fillText", () => {
  const presetState = M.defaultState();
  presetState.captionOpen = true;
  const presetCalls = [];
  paintBoard(stubBoardContext(presetCalls), presetState);
  const presetDrawn = presetCalls.join(" ");
  assert.match(presetDrawn, /catalog visible M_V/);
  assert.match(presetDrawn, /mostly infrared/);
  assert.match(presetDrawn, /fainter than a magnitude from total light/);
  assert.doesNotMatch(presetDrawn, /This magnitude is calculated from the star's total light/);

  const builder = M.defaultState();
  builder.starA.preset = null;
  builder.starA.name = "Custom";
  builder.starA.L = 2;
  builder.captionOpen = true;
  const builderCalls = [];
  paintBoard(stubBoardContext(builderCalls), builder);
  const builderDrawn = builderCalls.join(" ");
  assert.match(builderDrawn, /This magnitude is calculated from the star's total light/);
  assert.match(builderDrawn, /15\.60/);
  assert.match(builderDrawn, /4\.74/);
  assert.doesNotMatch(builderDrawn, /catalog visible M_V/);

  const html = pub("study-luminosity.html");
  assert.match(html, /This table shows each star's catalog visible M_V\. Proxima's visible M_V is 15\.60\. Its total luminosity is 0\.0017 times the Sun's, so a magnitude computed from total light is much brighter than 15\.60\./);

  const panels = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(panels, /fillText/);
  assert.match(panels, /CATALOG_MV_CAPTION/);
  assert.match(panels, /BOLOMETRIC_CAPTION/);
  assert.match(panels, /A\.catalog \? CATALOG_MV_CAPTION : BOLOMETRIC_CAPTION/);
  assert.match(panels, /captionOpen/);
});

test("xrsim effective px stays at least 56 for student facing panel labels", async () => {
  const { createServer } = await import("node:http");
  const { readFileSync, existsSync, statSync } = await import("node:fs");
  const { extname, join, normalize } = await import("node:path");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = normalize(join(root, "public", url === "/" ? "study-luminosity.html" : url));
    if (!file.startsWith(join(root, "public")) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end("missing");
      return;
    }
    res.writeHead(200, { "content-type": mime[extname(file)] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  const puppeteerMod = await import("puppeteer-core").catch(() =>
    import("/tmp/pb-verify/node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js")
  );
  const puppeteer = puppeteerMod.default || puppeteerMod;
  const browser = await puppeteer.launch({
    executablePath: "/usr/local/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-gpu", "--use-gl=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"],
  });
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1280, height: 800 });
    await page.goto("http://127.0.0.1:" + port + "/study-luminosity.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2500));
    const shots = [];
    shots.push(await page.evaluate(() => window.__POPBOARD_XRSIM__.effective()));
    for (const id of ["eq-toggle", "page-adjust", "page-distance", "page-stars", "page-main", "caption-toggle", "mode-builder"]) {
      await page.evaluate((control) => window.__POPBOARD_XRSIM__.selectControl(control), id);
      await new Promise((r) => setTimeout(r, 350));
      shots.push(await page.evaluate(() => window.__POPBOARD_XRSIM__.effective()));
    }
    for (const report of shots) {
      for (const panel of [report.console, report.board]) {
        assert.ok(panel.samples > 0, panel.panel + " drew labels");
        assert.ok(panel.minEffectivePx >= 56, panel.panel + " min " + panel.minEffectivePx + " for " + panel.worstText);
      }
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("IAU 2015 T_sun = 5772 K in Module 28 (Tesla Q2)", () => {
  assert.equal(M.T_SUN, 5772);
  near(M.stefanBoltzmannL(1, 5772), 1, 1e-12);
  near(M.stefanBoltzmannL(2, 5772), 4, 1e-12);
  const Lwatts = M.luminosityWatts(1, 5772);
  rel(Lwatts, M.L_SUN, 0.01, "solar luminosity watts");
});

test("F_rel primary and F_SI scientific notation (Tesla Q3)", () => {
  const Fsi = M.fluxSI_Wm2(1, 10);
  rel(Fsi, 3.199e-10, 0.002, "Sun at 10 pc");
  assert.equal(M.formatFluxSI(Fsi), "3.20e-10 W/m^2");
  near(M.fluxRel(1, 10), 1, 1e-12);
  const html = pub("luminosity/vr/lum-vr-panels.js");
  assert.match(html, /F_rel/);
  assert.match(html, /FsiLabel/);
});

test("inverse-square shell ratios 1/4 at 2d and 1/9 at 3d", () => {
  near(M.shellFluxRatio(1), 1, 1e-15);
  near(M.shellFluxRatio(2), 0.25, 1e-15);
  near(M.shellFluxRatio(3), 1 / 9, 1e-15);
  near(M.fluxRel(1, 2) / M.fluxRel(1, 1), 0.25, 1e-12);
  near(M.fluxRel(1, 3) / M.fluxRel(1, 1), 1 / 9, 1e-12);
});

test("dust A = +1.0 mag mimics 10^(1/5) = 1.58x distance overestimate", () => {
  near(M.dustDistanceFactor(1), Math.pow(10, 0.2), 1e-12);
  near(M.dustDistanceFactor(1), 1.5849, 0.001);
  const Mabs = M.absMagFromL(1);
  const mDust = M.appMag(Mabs, 10, 1);
  const dGuess = M.distFromModulus(mDust - Mabs);
  near(dGuess / 10, M.dustDistanceFactor(1), 1e-12);
});

test("Stefan-Boltzmann L = 4 pi R^2 sigma T^4 to < 1e-9 relative", () => {
  const R = 1.7, T = 6200;
  const a = M.luminosityWatts(R, T);
  const b = 4 * Math.PI * Math.pow(R * M.R_SUN, 2) * M.SIGMA_SB * Math.pow(T, 4);
  rel(a, b, 1e-9);
  rel(M.stefanBoltzmannL(R, T), R * R * Math.pow(T / M.T_SUN, 4), 1e-12);
});

test("REAL_STARS catalog matches desktop values", () => {
  const html = pub("study-luminosity.html");
  assert.match(html, /name:"Sirius", L:25.4, d:2.64, M:1.42, T:9940/);
  assert.match(html, /name:"Deneb", L:200000, d:802, M:-8.5/);
  assert.equal(M.REAL_STARS.length, 7);
  assert.equal(M.REAL_STARS[0].L, 25.4);
  assert.equal(M.REAL_STARS[6].d, 802);
});

test("HUD layout: font >= 56, hits >= 112, zero overlap, equations collapsed", () => {
  const closed = L.layoutConsole({ equationsOpen: false, consolePage: "main" });
  const stars = L.layoutConsole({ equationsOpen: false, consolePage: "stars" });
  assert.equal(closed.equationsOpen, false);
  assert.ok(L.layoutMeetsFloors(closed));
  assert.ok(L.layoutMeetsFloors(stars));
  assert.ok(closed.fontPx >= 56);
  assert.equal(L.MIN_TEXT, 56);
  assert.equal(L.MIN_HIT, 112);
  assert.equal(M.defaultState().equationsOpen, false);
  assert.ok(closed.buttons.some((b) => b.id === L.EXIT_VR_ID && b.label === "Exit VR"));
  assert.ok(L.layoutBoard().buttons.some((b) => b.id === L.EXIT_VR_ID));
});

test("Quest 3S budget, snap turn, HTML Enter VR hook", () => {
  assert.equal(L.DRAW_CALL_BUDGET, 80);
  assert.equal(L.TRIANGLE_BUDGET, 50000);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  const html = pub("study-luminosity.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /luminosity\/vr\/lum-vr\.js/);
  assert.match(html, /xrsim/);
  const vr = pub("luminosity/vr/lum-vr.js");
  assert.match(vr, /__POPBOARD_XRSIM__/);
  assert.match(vr, /allowSmoothYaw/);
  assert.match(vr, /createVRComfort/);
  assert.match(vr, /shared\/vr-kit/);
});

test("hygiene: zero em dashes in Track J luminosity files", () => {
  const files = [
    "study-luminosity.html",
    ...readdirSync(join(root, "public", "luminosity", "vr")).map((n) => "luminosity/vr/" + n),
  ];
  for (const f of files) {
    if (f === "study-luminosity.html") {
      const html = pub(f);
      const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
      assert.ok(btn, "Enter VR button");
      assert.doesNotMatch(btn[0], /\u2014/, "Enter VR button");
      const hook = html.slice(html.lastIndexOf("<script type=\"module\">"));
      assert.doesNotMatch(hook, /\u2014/, "Enter VR loader");
    } else {
      assert.doesNotMatch(pub(f), /\u2014/, f);
    }
  }
  const testSrc = readFileSync(fileURLToPath(import.meta.url), "utf8");
  assert.doesNotMatch(testSrc, /\u2014/);
});
