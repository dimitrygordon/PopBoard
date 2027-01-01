import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import * as M from "../public/spectra/vr/sp-vr-model.js";
import * as L from "../public/spectra/vr/sp-vr-panel-layout.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const pub = (f) => readFileSync(join(root, "public", f), "utf8");
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);

test("desktop parity: planckRel, wienPeakNm(5778) ~ 501.6 nm, stefan, evFromNm, shifted", () => {
  assert.equal(M.T_SUN, 5778);
  near(M.wienPeakNm(5778), 501.6, 0.05);
  near(M.stefan(5778), M.SIGMA * Math.pow(5778, 4), 1e-6);
  near(M.evFromNm(620), 2, 1e-12);
  near(M.shifted(656.3, 0.1), 656.3 * 1.1, 1e-12);
  const a = M.planckRel(500, 5778);
  const b = M.planckRel(500, 4000);
  assert.ok(a > 0 && b > 0);
});

test("ELEMENTS laboratory air wavelengths and line counts (Tesla Q6)", () => {
  assert.deepEqual(M.ELEMENTS.H.lines.map((L) => L[0]), [656.3, 486.1, 434.0, 410.2]);
  assert.equal(M.ELEMENTS.H.lines.length, 4);
  assert.equal(M.ELEMENTS.He.lines.length, 6);
  assert.equal(M.ELEMENTS.Na.lines.length, 2);
  assert.equal(M.ELEMENTS.Ca.lines.length, 3);
  assert.equal(M.ELEMENTS.Mg.lines.length, 3);
  assert.equal(M.ELEMENTS.Fe.lines.length, 4);
  assert.equal(M.ELEMENTS.Ne.lines.length, 3);
  const html = pub("study-spectra.html");
  assert.match(html, /\[656\.3,1\.0,"H-alpha"\]/);
  assert.equal(M.BOHR_EV, 13.6);
  assert.equal(M.HC_EV_NM, 1240);
  near(M.bohrLambdaNm(3, 2), 656.5, 0.05);
  assert.equal(M.BOHR_FOOTNOTE, "Laboratory air wavelengths; Bohr model rounded to 13.6 eV and hc = 1240 eV nm");
});

test("continuumAt absorption dips at shifted line centers", () => {
  const T = 5778;
  const open = M.continuumAt(656.3, T, [], 55, 40, 0);
  const dip = M.continuumAt(656.3, T, ["H"], 55, 40, 0);
  assert.ok(dip < open * 0.7);
  const shiftedDip = M.continuumAt(656.3 * 1.04, T, ["H"], 55, 40, 0.04);
  assert.ok(shiftedDip < M.continuumAt(656.3 * 1.04, T, [], 55, 40, 0.04) * 0.75);
});

test("Doppler v ~ zc primary and v_rel at |z| > 0.05 (Tesla Q7)", () => {
  near(M.velocityNonRelKms(0.1), 29979.2458, 0.01);
  near(M.velocityRelKms(0.1), 28487, 1);
  const text = M.formatVelocityReadout(0.1);
  assert.match(text, /29,979 km\/s/);
  assert.match(text, /v_rel = 28,487 km\/s/);
  const low = M.formatVelocityReadout(0.02);
  assert.doesNotMatch(low, /v_rel/);
  assert.match(M.lowZWarning(0.1), /Low-z approx/);
  assert.equal(M.lowZWarning(0.01), "");
});

test("default grating linear fan; prism bends violet more than red (Tesla Q8)", () => {
  assert.equal(M.defaultState().opticType, "grating");
  const gV = M.gratingAngle(380);
  const gR = M.gratingAngle(750);
  assert.ok(gR > gV, "grating: red bent more than violet");
  const pV = M.prismAngle(380);
  const pR = M.prismAngle(750);
  assert.equal(pV, -gV);
  assert.equal(pR, -gR);
  assert.ok(pV > pR, "prism: violet bent more than red");
  assert.equal(M.dispersionAngle(500, "grating"), M.gratingAngle(500));
  assert.equal(M.dispersionAngle(500, "prism"), M.prismAngle(500));
});

test("colorblind-safe Doppler badges and nm labels exist", () => {
  assert.match(M.dopplerBadge(-0.01).label, /<< BLUE/);
  assert.match(M.dopplerBadge(0.04).label, /RED >>/);
  const panels = pub("spectra/vr/sp-vr-panels.js");
  const model = pub("spectra/vr/sp-vr-model.js");
  assert.match(panels, /nm/);
  assert.match(panels, /H-alpha|L\[2\]/);
  assert.match(model, /<< BLUE/);
  assert.match(model, /RED >>/);
  assert.match(panels, /dopplerBadge/);
});

test("HUD layout floors, snap turn, budget, HTML hook", () => {
  const main = L.layoutConsole({ consolePage: "main", equationsOpen: false, chamberIn: false });
  const elem = L.layoutConsole({ consolePage: "elem", equationsOpen: false });
  assert.ok(L.layoutMeetsFloors(main), "main console");
  assert.ok(L.layoutMeetsFloors(elem), "element console");
  assert.equal(main.equationsOpen, false);
  assert.equal(M.defaultState().equationsOpen, false);
  assert.equal(L.MIN_TEXT, 56);
  assert.equal(L.MIN_HIT, 112);
  assert.ok(main.buttons.some((b) => b.id === L.EXIT_VR_ID && b.label === "Exit VR"));
  assert.ok(L.layoutBoard().buttons.some((b) => b.id === L.EXIT_VR_ID));
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.equal(L.ALLOW_SMOOTH_YAW, false);
  assert.equal(L.DRAW_CALL_BUDGET, 80);
  const html = pub("study-spectra.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /spectra\/vr\/sp-vr\.js/);
  const vr = pub("spectra/vr/sp-vr.js");
  assert.match(vr, /__POPBOARD_XRSIM__/);
  assert.match(vr, /opticType/);
});

test("xrsim effective px stays at least 56 for student facing panel labels", async () => {
  const { createServer } = await import("node:http");
  const { existsSync, statSync } = await import("node:fs");
  const { extname, join, normalize } = await import("node:path");
  const mime = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".json": "application/json", ".woff2": "font/woff2" };
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const file = normalize(join(root, "public", url === "/" ? "study-spectra.html" : url));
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
    await page.goto("http://127.0.0.1:" + port + "/study-spectra.html?xrsim=1", { waitUntil: "domcontentloaded", timeout: 45000 });
    await new Promise((r) => setTimeout(r, 2500));
    const shots = [];
    shots.push(await page.evaluate(() => window.__POPBOARD_XRSIM__.effective()));
    for (const id of ["eq-toggle", "page-tune", "page-elem", "page-main", "mode-absorption"]) {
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

test("hygiene: zero em dashes in Track J spectra files", () => {
  for (const n of readdirSync(join(root, "public", "spectra", "vr"))) {
    assert.doesNotMatch(pub("spectra/vr/" + n), /\u2014/, n);
  }
  const html = pub("study-spectra.html");
  const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
  assert.ok(btn, "Enter VR button");
  assert.doesNotMatch(btn[0], /\u2014/);
  const hook = html.slice(html.lastIndexOf("<script type=\"module\">"));
  assert.doesNotMatch(hook, /\u2014/);
  assert.doesNotMatch(readFileSync(fileURLToPath(import.meta.url), "utf8"), /\u2014/);
});
