import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as P from "../public/em-fields/emfields-physics.js";
import { createCore } from "../public/em-fields/vr/ev-core.js";

const ui = readFileSync(new URL("../public/em-fields/emfields-ui.js", import.meta.url), "utf8");

test("header Reset restores the current mode in every mode", () => {
  const start = ui.indexOf('document.getElementById("resetBtn")');
  assert.ok(start >= 0);
  const end = ui.indexOf('for (const b of $$("[data-wpreset]"))', start);
  assert.ok(end > start);
  for (const mode of P.MODES) {
    const core = createCore({ query: P.parseQuery("?mode=" + mode), reduced: true, now: () => 100 });
    const st = core.st;
    let click;
    let synced = 0;
    const document = { getElementById: (id) => id === "resetBtn" ? { addEventListener: (_, fn) => { click = fn; } } : null };
    new Function("document", "core", "st", "sync", ui.slice(start, end))(document, core, st, () => { synced++; });
    core.applyPreset("three");
    core.applyWirePreset("opposite");
    st.cyc.t = 1; st.cyc.trail = [{}];
    st.selr.t0 = -1;
    core.resetBox();
    st.box.p.x = 0.1; st.box.running = true;
    assert.doesNotThrow(() => click(), mode);
    assert.equal(st.mode, mode);
    assert.equal(synced, 1, mode);
    if (mode === "field" || mode === "potential") assert.deepEqual(st.charges, P.PRESETS.dipole);
    if (mode === "magnetic") assert.deepEqual(st.wires, P.WIRE_PRESETS.parallel);
    if (mode === "cyclotron") { assert.equal(st.cyc.t, 0); assert.deepEqual(st.cyc.trail, []); }
    if (mode === "selector") { assert.equal(st.selr.t0, 100); assert.ok(st.selr.path); }
    if (mode === "sandbox") { assert.equal(st.box.p.x, st.box.launch.x); assert.equal(st.box.running, false); }
  }
});
