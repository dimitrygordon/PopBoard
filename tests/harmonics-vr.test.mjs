import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import * as M from "../public/harmonics/vr/hm-vr-model.js";
import * as L from "../public/harmonics/vr/hm-vr-panel-layout.js";
import { createHarmonicsAudio } from "../public/harmonics/vr/hm-vr-audio.js";
import { createVRComfort } from "../public/shared/vr-kit/index.js";

const pub = new URL("../public/", import.meta.url);
const read = (n) => readFileSync(new URL(n, pub), "utf8");
const close = (a, b, tol = 1e-9) => Math.abs(a - b) <= tol;

test("string and air equations match HarmonicsSandbox defaults", () => {
  assert.ok(close(M.stringSpeed(100, 0.01), 100));
  assert.ok(close(M.stringFundamental(1, 100, 0.01), 50));
  assert.ok(close(M.stringHarmonic(3, 1, 100, 0.01), 150));
  assert.ok(close(M.stringWavelength(3, 1), 2 / 3));
  assert.ok(close(M.soundSpeed(20), 343));
  assert.ok(close(M.airFrequency("openopen", 1, 0.85, 20), 343 / (2 * 0.85)));
  assert.ok(close(M.airFrequency("openclosed", 1, 0.85, 20), 343 / (4 * 0.85)));
  assert.equal(M.airHarmonicNumber("openclosed", 2), 3);
  assert.ok(M.resonanceResponse(50, 50, 18) > 0.99);
});

test("Correction 1 / Q4: pressure in phase in time, 90 deg shifted in space", () => {
  const peaks = M.temporalPeakTimes();
  assert.ok(Math.abs(peaks.tXi - peaks.tP) < 1e-9, "pressure and displacement peak at the same t");
  for (const t of [0, 0.12, 0.4, 0.77]) {
    const xi = M.displacementAt("openopen", 1, 0, t);
    const p = M.pressureAt("openopen", 1, 0.5, t);
    const phaseXi = Math.cos(2 * Math.PI * M.VISUAL_HZ * t);
    assert.ok(close(xi, M.displacementShape("openopen", 1, 0) * phaseXi));
    assert.ok(close(p, M.pressureShape("openopen", 1, 0.5) * phaseXi));
  }
  assert.ok(Math.abs(M.displacementShape("openopen", 1, 0)) > 0.99);
  assert.ok(Math.abs(M.pressureShape("openopen", 1, 0)) < 1e-12);
  assert.ok(Math.abs(M.displacementShape("openclosed", 1, 0)) < 1e-12);
  assert.ok(Math.abs(M.pressureShape("openclosed", 1, 0)) > 0.99);
  assert.ok(Math.abs(M.displacementShape("openclosed", 1, 1)) > 0.99);
  assert.ok(Math.abs(M.pressureShape("openclosed", 1, 1)) < 1e-12);
  const src = read("harmonics/vr/hm-vr-model.js");
  assert.doesNotMatch(src, /pressureAt[\s\S]{0,200}Math\.sin\(2 \* Math\.PI \* visualHz/);
});

test("Q3 clarinet preset is 6 partials matching A1..A6", () => {
  assert.deepEqual(M.CLARINET_PRESET, [1, 0, 0.55, 0, 0.3, 0]);
  assert.equal(M.applyPreset("clarinet").length, 6);
  assert.deepEqual(M.applyPreset("pure"), [1, 0, 0, 0, 0, 0]);
  assert.equal(M.PRESETS.bright.length, 6);
});

test("Q5 visual cadence is about 0.9 Hz and audio boots muted", () => {
  assert.equal(M.VISUAL_HZ, 0.9);
  assert.ok(M.DISCLAIMERS[0].includes("0.9 Hz"));
  const st = M.defaultHarmonicsState();
  assert.equal(st.audioMuted, true);
  const audio = createHarmonicsAudio();
  assert.equal(audio.muted, true);
  audio.mute();
  assert.equal(audio.muted, true);
});

test("HUD layout, snap turn, budgets, Enter VR, mute-by-default source", () => {
  const state = M.defaultHarmonicsState();
  for (const mode of ["string", "air", "timbre"]) {
    const st = { ...state, mode, harmonics: M.PRESETS.string.slice() };
    const con = L.harmonicsConsoleLayout(st);
    assert.equal(L.undersizedHits(con).length, 0, mode);
    assert.equal(L.overlappingHits(con).length, 0, mode + " " + JSON.stringify(L.overlappingHits(con)));
    const maxY = Math.max(...con.items.map((it) => it.rect.y + it.rect.h));
    assert.ok(maxY <= L.CON_H, mode + " overflow " + maxY);
  }
  const closed = L.harmonicsConsoleLayout({ ...state, mode: "air", airType: "openclosed", airMode: 1 });
  assert.ok(closed.items.some((it) => it.id === "airn:7"));
  assert.equal(closed.items.some((it) => it.id === "airn:2"), false);
  const comfort = createVRComfort({});
  assert.equal(comfort.allowSmoothYaw, false);
  assert.equal(L.SNAP_TURN_DEG, 30);
  assert.ok(L.DRAW_CALL_BUDGET <= 80);
  const html = read("study-harmonics.html");
  assert.match(html, /id="enterVrBtn"/);
  assert.match(html, /harmonics\/vr\/hm-vr\.js/);
  const vr = read("harmonics/vr/hm-vr.js");
  assert.match(vr, /audioMuted = true/);
  assert.match(read("harmonics/vr/hm-vr-panel-layout.js"), /MUTED/);
  assert.match(vr, /__POPBOARD_XRSIM__/);
  const audioSrc = read("harmonics/vr/hm-vr-audio.js");
  assert.match(audioSrc, /muted = true/);
  assert.match(audioSrc, /12000/);
});

test("hygiene: zero em dashes in Track H harmonics VR files", () => {
  const files = [...readdirSync(new URL("harmonics/vr/", pub)).map((n) => "harmonics/vr/" + n)];
  for (const f of files) assert.doesNotMatch(read(f), /\u2014/, f);
  const html = read("study-harmonics.html");
  const btn = html.match(/<button id="enterVrBtn"[\s\S]*?<\/button>/);
  const loader = html.slice(html.lastIndexOf("<style>"));
  assert.ok(btn, "Enter VR button present");
  assert.doesNotMatch(btn[0] + loader, /\u2014/, "new Enter VR markup");
  assert.doesNotMatch(readFileSync(new URL("./harmonics-vr.test.mjs", import.meta.url), "utf8"), /\u2014/);
});
