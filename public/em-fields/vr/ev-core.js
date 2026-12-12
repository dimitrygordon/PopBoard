// E&M Fields: the DOM-free controller shared by the desktop page (emfields-ui.js) and the VR bench (ev-vr.js).
// Lifted verbatim from the old emfields-ui.js closures (state builder, presets, limits, slider tables, sandbox
// driver, selector, cyclotron and the readout text). tests/ev-core.test.mjs proves trace equivalence with the old
// closures, so desktop and VR share one set of rules and zero duplicated physics.
// The only additions are VR-only: "3D rules" for the sandbox (emfields-3d.js) and the share hash.
import {
  NC, PARTICLES, eField, eFieldFrom, potential, bField, bFieldFrom, wireForcePerLength,
  cyclotronRadius, cyclotronPeriod, cyclotronFrequency, selectorSpeed, kineticEnergyEV, advance, selectorPath,
  CHARGE_R, VIEW, PRESETS, WIRE_PRESETS, clonePreset, MODES, fromSlider, toSlider,
  fmt, fmtSpeed, fmtLength, angleDeg, EQUIPOTENTIAL_STEP_V, lorentz, SLIDERS
} from "../emfields-physics.js";
import { advance3, eField3, wiresB3, wireDistance, lorentz3, helix } from "../emfields-3d.js";

export const MAX_CHARGES = 8, MAX_WIRES = 6, TRAIL_MAX = 4000;
export const CYC_SLOWMO = 1e-6;   // 1 s on screen = 1 microsecond
export const SEL_SLOWMO = 1e-5;   // 1 s on screen = 10 microseconds
/** Circles and Selector offer proton and alpha only (Tesla override 1, matching the desktop); electrons in Sandbox only. */
export const PARTICLES_FOR = Object.freeze({ cyc: ["proton", "alpha"], sel: ["proton", "alpha"], box: ["proton", "alpha", "electron"] });
export const particleAllowed = (which, id) => (PARTICLES_FOR[which] || []).includes(id);

export const NOTES = {
  field: "Drag the charges or the test charge. Each charge makes its own field E = kq/r\u00b2, pointing away from + and toward \u2212. The net field is the vector sum (superposition). Dashed arrows: each charge's part; solid arrow: the net field. Field lines start on + charges and end on - charges, or run off to far away. Where they crowd together the field is stronger. Arrow length is not to scale. Longer means stronger, but not in proportion.",
  potential: "Potential adds as plain numbers, V = \u03a3 kq/r, with no directions. Red lines are positive potential, blue lines negative. The field points from high to low potential and crosses every equipotential at a right angle. Moving a charge along an equipotential takes no work.",
  magnetic: "Each long straight wire runs into or out of the page. Its field circles the wire (right-hand rule: thumb along the current, fingers curl along B) with B = \u03bc\u2080I/(2\u03c0r). Compass needles line up with the net field; their red end points along B. These compasses feel only the wires; Earth's own field (roughly 25 to 65 \u00b5T) is left out. Parallel currents attract; opposite currents repel. Arrow length is not to scale. Longer means stronger, but not in proportion.",
  cyclotron: "A magnetic force is always at right angles to the motion, so it bends the path into a circle but never changes the speed. Faster particles make bigger circles, but the time for one lap does not depend on speed. That is the idea behind the cyclotron.",
  selector: "Between the plates, the electric force pushes one way and the magnetic force the other. They cancel only when v = E/B, so only particles at that speed go straight through the slit. The answer does not depend on the particle's charge or mass.",
  sandbox: "Free play. Pick a tool and tap the field to place charges or wires, set uniform fields, then Run. Wire fields lie in the page, so for a particle moving in the page they push straight into or out of the page; this flat view follows motion in the page only, so wires do not steer the particle here. Only the uniform B (into or out of the page) bends it."
};
export const HINTS = {
  field: "Drag a charge or the test charge (dashed ring).", potential: "Drag a charge or the test charge (dashed ring).",
  magnetic: "Drag a wire or the probe (dashed ring).", cyclotron: "", selector: "Top plate +, bottom plate \u2212. B points into the page.",
  sandboxMove: "Drag charges, wires or the launch point (dashed ring).", sandboxTool: "Tap the field to use the selected tool."
};
// ---------- exact VR wording (Tesla override 5) ----------
export const VR_TEXT = Object.freeze({
  speed: "A magnetic force is always perpendicular to the motion, so it never changes the speed. An electric field can speed a particle up or slow it down.",
  electromagnet: "schematic electromagnet",
  landscape: "Height is potential, clamped near the charges",
  electronRule: "Use the right-hand rule as for a positive charge, then reverse the force direction.",
  flatRules: "Flat rules: motion stays in the page, as on the screen. Wires do not steer the particle.",
  rules3d: "3D rules: a +q moving along +I is pulled toward the wire. Moving against +I, it is pushed away. Electrons do the opposite. Motion along B makes a helix.",
  uniform3d: "In 3D rules, the uniform B fills the whole bench volume. The magnet is a schematic picture.",
  electronTag: "Electron: F reversed",
  parallel: "v is nearly along B: almost no magnetic force."
});

export const SLIDER_FMT = {
  charge: (v) => fmt(v, "C"), testCharge: (v) => fmt(v, "C"), current: (v) => fmt(v, "A"),
  cycB: (v) => fmt(v, "T"), cycV: fmtSpeed, selE: (v) => fmt(v, "V/m"), selB: (v) => fmt(v, "T"), selV: fmtSpeed,
  boxE: (v) => fmt(v, "V/m"), boxB: (v) => fmt(v, "T"), boxV: fmtSpeed,
  slowmo: (v) => "1 s on screen = " + fmt(v, "s")
};
/** Which log sliders each mode shows (the desktop panels). */
export const MODE_SLIDERS = Object.freeze({
  field: ["charge", "testCharge"], potential: ["charge", "testCharge"], magnetic: ["current"],
  cyclotron: ["cycB", "cycV"], selector: ["selE", "selB", "selV"], sandbox: ["boxE", "boxB", "boxV", "slowmo"]
});

export const qLabel = (c) => (c.q > 0 ? "+" : "\u2212") + (+(Math.abs(c.q) / NC).toPrecision(2)) + " nC";

/** Build the desktop's initial state from parseQuery() output. Identical to the old emfields-ui.js literal. */
export function createState(q, reducedMotion) {
  const st = {
    mode: q.mode,
    charges: clonePreset(PRESETS[PRESETS[q.preset] ? q.preset : "dipole"]),
    test: { x: 0, y: 0.05, q: 1 * NC },
    sel: null,
    wires: clonePreset(WIRE_PRESETS[WIRE_PRESETS[q.preset] ? q.preset : "parallel"]),
    selWire: null,
    probe: { x: 0, y: 0.06 },
    show: { lines: true, vectors: false, parts: true, blines: true, compass: true, equip: false, potLines: false },
    cyc: { part: q.particle && q.particle !== "electron" ? q.particle : "proton", B: 0.05, v: 3e5, dir: -1, running: !reducedMotion, t: 0 },
    selr: { part: q.particle && q.particle !== "electron" ? q.particle : "proton", E: 2e4, B: 0.1, v: 1.5e5, t0: 0, path: null },
    box: {
      tool: "move", charges: [{ x: -0.08, y: 0.04, q: 2 * NC }, { x: 0.06, y: -0.03, q: -2 * NC }], wires: [{ x: 0.1, y: 0.07, I: 10 }],
      Eon: false, Edir: 270, E: 1e4, Bon: true, Bdir: -1, B: 0.02, part: q.particle || "proton", v: 2e5, vdir: 0,
      slowmo: 2e-7, launch: { x: -0.14, y: -0.06 }, p: null, trail: [], running: false, status: ""
    }
  };
  st.sel = st.charges[0];
  st.selWire = st.wires[0];
  return st;
}

export function freeSpot(list, rnd = Math.random) {
  for (const [x, y] of [[0, 0], [0.08, 0.06], [-0.08, 0.06], [0.08, -0.06], [-0.08, -0.06], [0, 0.08], [0, -0.08], [0.13, 0], [-0.13, 0]]) {
    if (!list.some((o) => Math.hypot(o.x - x, o.y - y) < 0.03)) return { x, y };
  }
  return { x: (rnd() - 0.5) * 0.2, y: (rnd() - 0.5) * 0.14 };
}

// ---------- readouts: pure text builders (same strings as the desktop) ----------
export function readField(st) {
  const t = st.test, lines = [];
  for (const c of st.charges.slice(0, 5)) {
    const e = eFieldFrom(c, t.x, t.y);
    lines.push("E from " + qLabel(c) + ": " + fmt(Math.hypot(e.x, e.y), "N/C") + " at " + angleDeg(e.x, e.y) + "\u00b0");
  }
  if (st.charges.length > 5) lines.push("(+" + (st.charges.length - 5) + " more charges)");
  const E = eField(st.charges, t.x, t.y), m = Math.hypot(E.x, E.y);
  lines.push("Net E (sum of vectors): " + fmt(m, "N/C") + " at " + angleDeg(E.x, E.y) + "\u00b0");
  lines.push("F = q\u2080E = " + fmt(t.q * m, "N") + " at " + angleDeg(E.x, E.y) + "\u00b0");
  return lines.join("\n");
}
export function readPotential(st) {
  const t = st.test, V = potential(st.charges, t.x, t.y);
  return [
    "V at test charge: " + fmt(V, "V"),
    "U = q\u2080V = " + fmt(t.q * V, "J"),
    "Drawn lines: every " + EQUIPOTENTIAL_STEP_V + " V"
  ].join("\n");
}
export function readMagnetic(st) {
  const p = st.probe, lines = [];
  for (const w of st.wires) {
    const b = bFieldFrom(w, p.x, p.y);
    lines.push("B from " + (+Math.abs(w.I).toPrecision(2)) + " A " + (w.I > 0 ? "out" : "in") + ": " + fmt(Math.hypot(b.x, b.y), "T"));
  }
  const B = bField(st.wires, p.x, p.y);
  lines.push("Net B at probe: " + fmt(Math.hypot(B.x, B.y), "T") + " at " + angleDeg(B.x, B.y) + "\u00b0");
  if (st.wires.length === 2) {
    const [a, b] = st.wires, d = Math.hypot(a.x - b.x, a.y - b.y);
    const f = wireForcePerLength(a.I, b.I, d);
    lines.push("Wires " + fmtLength(d) + " apart: " + fmt(f.perMeter, "N") + " per meter, " + (f.attract ? "attract" : "repel"));
  }
  return lines.join("\n");
}
export function readCyc(st) {
  const P = PARTICLES[st.cyc.part], c = st.cyc;
  const T0 = cyclotronPeriod(P.m, P.q, c.B);
  return [
    "r = mv/(|q|B) = " + fmtLength(cyclotronRadius(P.m, P.q, c.v, c.B)),
    "T = 2\u03c0m/(|q|B) = " + fmt(T0, "s"),
    "f = 1/T = " + fmt(cyclotronFrequency(P.m, P.q, c.B), "Hz"),
    "Kinetic energy: " + fmt(kineticEnergyEV(P.m, c.v), "eV") + " (stays constant)",
    "Slow motion: 1 s on screen = " + fmt(CYC_SLOWMO, "s")
  ].join("\n");
}
export function readSel(st) {
  const P = PARTICLES[st.selr.part], s = st.selr, path = s.path;
  const fe = Math.abs(P.q) * s.E, fb = Math.abs(P.q) * s.v * s.B;
  return [
    "Electric force |q|E = " + fmt(fe, "N"),
    "Magnetic force |q|vB = " + fmt(fb, "N"),
    "Balanced speed v = E/B = " + fmtSpeed(selectorSpeed(s.E, s.B)),
    path ? (path.passes ? "Result: passes through the slit" : path.hit ? "Result: hits a plate" : "Result: misses the slit") : "",
    "Slow motion: 1 s on screen = " + fmt(SEL_SLOWMO, "s")
  ].join("\n");
}
/** fieldsAt: the box field function (boxFields(st)). rules3d adds the 3D lines; flat output equals the desktop exactly. */
export function readBox(st, rules3d = false) {
  const b = st.box, P = PARTICLES[b.part], p = b.p;
  if (!p) return "";
  if (rules3d && p.vz !== undefined) {
    const f = boxFields3(st)(p.x, p.y, p.z), v = Math.hypot(p.vx, p.vy, p.vz);
    const F = lorentz3(P.q, { x: p.vx, y: p.vy, z: p.vz }, { x: f.Ex, y: f.Ey, z: f.Ez }, { x: f.Bx, y: f.By, z: f.Bz });
    const out = [
      P.name + ": speed " + fmtSpeed(v),
      "Kinetic energy: " + fmt(kineticEnergyEV(P.m, v), "eV"),
      "Net force: " + fmt(Math.hypot(F.x, F.y, F.z), "N")
    ];
    if (b.Bon) {
      const hx = helix(P, { x: p.vx, y: p.vy, z: p.vz }, { x: 0, y: 0, z: b.Bdir * b.B });
      out.push("Helix in uniform B (no E): radius " + fmtLength(hx.radius) + ", pitch " + (Number.isFinite(hx.pitch) ? fmtLength(hx.pitch) : "none"));
    }
    if (b.status) out.push(b.status);
    return out.join("\n");
  }
  const f = boxFields(st)(p.x, p.y), v = Math.hypot(p.vx, p.vy);
  const F = lorentz(P.q, p.vx, p.vy, f.Ex, f.Ey, f.Bz);
  const out = [
    P.name + ": speed " + fmtSpeed(v),
    "Kinetic energy: " + fmt(kineticEnergyEV(P.m, v), "eV"),
    "Net force: " + fmt(Math.hypot(F.x, F.y), "N")
  ];
  if (b.Bon) out.push("Circle radius in uniform B (no E): " + fmtLength(cyclotronRadius(P.m, P.q, v, b.B)));
  if (b.status) out.push(b.status);
  return out.join("\n");
}
export function readouts(st, rules3d = false) {
  return { field: readField, potential: readPotential, magnetic: readMagnetic, cyclotron: readCyc, selector: readSel, sandbox: (s) => readBox(s, rules3d) }[st.mode](st);
}

// ---------- fields and motion ----------
export function boxFields(st) {
  const b = st.box, rad = b.Edir * Math.PI / 180;
  const Eu = b.Eon ? { x: b.E * Math.cos(rad), y: b.E * Math.sin(rad) } : { x: 0, y: 0 };
  const Bz = b.Bon ? b.Bdir * b.B : 0;
  return (x, y) => { const e = eField(b.charges, x, y); return { Ex: e.x + Eu.x, Ey: e.y + Eu.y, Bz }; };
}
/** 3D rules: the same uniform fields plus the wires' own B (full 3D, emfields-3d.js). Equals boxFields at z = 0 with no wires. */
export function boxFields3(st) {
  const b = st.box, rad = b.Edir * Math.PI / 180;
  const Eu = b.Eon ? { x: b.E * Math.cos(rad), y: b.E * Math.sin(rad) } : { x: 0, y: 0 };
  const Bz = b.Bon ? b.Bdir * b.B : 0;
  return (x, y, z) => {
    const e = eField3(b.charges, x, y, z), w = wiresB3(b.wires, x, y, z);
    return { Ex: e.x + Eu.x, Ey: e.y + Eu.y, Ez: e.z, Bx: w.x, By: w.y, Bz: Bz + w.z };
  };
}
export function cycState(st) {
  const P = PARTICLES[st.cyc.part], c = st.cyc;
  const r = cyclotronRadius(P.m, P.q, c.v, c.B);
  const sgn = Math.sign(P.q) * (c.dir < 0 ? 1 : -1);  // +1 means counterclockwise
  const w = sgn * 2 * Math.PI / cyclotronPeriod(P.m, P.q, c.B);
  const a = -Math.PI / 2 * sgn + w * c.t;
  return { P, r, x: r * Math.cos(a), y: r * Math.sin(a), vx: -r * w * Math.sin(a), vy: r * w * Math.cos(a) };
}

/** opts: { query (parseQuery output), reduced (bool), now () => ms, rnd () => [0,1) } */
export function createCore(opts) {
  const reducedMotion = !!opts.reduced, now = opts.now || (() => performance.now()), rnd = opts.rnd || Math.random;
  const st = createState(opts.query, reducedMotion);
  const listeners = new Set();
  const core = {
    st, reducedMotion, rules: "flat", vtilt: 0,
    boxSel: st.box.charges[0], boxSelWire: st.box.wires[0],
    on(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    emit(e) { for (const fn of listeners) fn(e); },
    get rules3d() { return core.rules === "3d"; },

    sceneCharges: () => (st.mode === "sandbox" ? st.box.charges : st.charges),
    sceneWires: () => (st.mode === "sandbox" ? st.box.wires : st.wires),
    selCharge: () => (st.mode === "sandbox" ? core.boxSel : st.sel),
    selWire: () => (st.mode === "sandbox" ? core.boxSelWire : st.selWire),
    setSelCharge(c) { if (st.mode === "sandbox") core.boxSel = c; else st.sel = c; },
    setSelWire(w) { if (st.mode === "sandbox") core.boxSelWire = w; else st.selWire = w; },

    // ---------- the desktop's button handlers ----------
    applyPreset(id) { st.charges = clonePreset(PRESETS[id]); st.sel = st.charges[0]; },
    applyWirePreset(id) { st.wires = clonePreset(WIRE_PRESETS[id]); st.selWire = st.wires[0]; },
    addCharge(sign) {
      const list = core.sceneCharges(); if (list.length >= MAX_CHARGES) return null;
      const c = { ...freeSpot(list, rnd), q: Number(sign) * 2 * NC }; list.push(c); core.setSelCharge(c); return c;
    },
    flipCharge() { const c = core.selCharge(); if (c) c.q = -c.q; },
    removeCharge(c = core.selCharge()) {
      const list = core.sceneCharges(); if (!c || list.indexOf(c) < 0) return;
      list.splice(list.indexOf(c), 1); if (core.selCharge() === c || !core.selCharge()) core.setSelCharge(list[0] || null);
    },
    addWire(sign) {
      const list = core.sceneWires(); if (list.length >= MAX_WIRES) return null;
      const w = { ...freeSpot(list, rnd), I: Number(sign) * 10 }; list.push(w); core.setSelWire(w); return w;
    },
    flipWire() { const w = core.selWire(); if (w) w.I = -w.I; },
    removeWire(w = core.selWire()) {
      const list = core.sceneWires(); if (!w || list.indexOf(w) < 0) return;
      list.splice(list.indexOf(w), 1); if (core.selWire() === w || !core.selWire()) core.setSelWire(list[0] || null);
    },
    toggle(k) {
      if (k === "boxEOn") { st.box.Eon = !st.box.Eon; core.resetBox(); }
      else if (k === "boxBOn") { st.box.Bon = !st.box.Bon; core.resetBox(); }
      else if (k === "lines" && st.mode === "potential") st.show.potLines = !st.show.potLines;
      else st.show[k] = !st.show[k];
    },
    toggleOn(k) { return k === "boxEOn" ? st.box.Eon : k === "boxBOn" ? st.box.Bon : k === "lines" && st.mode === "potential" ? st.show.potLines : st.show[k]; },
    setCycDir(d) { st.cyc.dir = Number(d); core.restartCyc(); },
    setEdir(d) { st.box.Edir = Number(d); st.box.Eon = true; core.resetBox(); },
    setBoxBdir(d) { st.box.Bdir = Number(d); st.box.Bon = true; core.resetBox(); },
    setVdir(d) { st.box.vdir = Number(d); core.resetBox(); },
    setTool(t) { st.box.tool = t; },
    setParticle(which, id) {
      if (!particleAllowed(which, id)) return false;                 // override 1: no electron in Circles or Selector
      if (which === "cyc") { st.cyc.part = id; core.restartCyc(); }
      else if (which === "sel") { st.selr.part = id; core.fireSel(); }
      else { st.box.part = id; core.resetBox(); }
      return true;
    },
    run() {
      if (st.mode === "cyclotron") st.cyc.running = !st.cyc.running;
      else if (st.mode === "sandbox") {
        if (!st.box.p || st.box.status) core.resetBox();
        st.box.running = !st.box.running;
      }
    },
    reset() { if (st.mode === "cyclotron") core.restartCyc(); else if (st.mode === "selector") core.fireSel(); else core.resetBox(); },
    clearAll() { st.box.charges = []; st.box.wires = []; core.boxSel = core.boxSelWire = null; st.box.Eon = false; st.box.Bon = false; core.resetBox(); },
    matchSel() {
      const v = selectorSpeed(st.selr.E, st.selr.B);
      st.selr.v = Math.min(fromSlider("selV", 200), Math.max(fromSlider("selV", 0), v));
      core.fireSel();
    },
    // sandbox tool taps (desktop pick() without the pixels)
    eraseAt(c, w) {
      const b = st.box;
      if (c) { b.charges.splice(b.charges.indexOf(c), 1); if (core.boxSel === c) core.boxSel = b.charges[0] || null; }
      else if (w) { b.wires.splice(b.wires.indexOf(w), 1); if (core.boxSelWire === w) core.boxSelWire = b.wires[0] || null; }
    },
    placeAt(tool, x, y) {
      const b = st.box;
      if (tool === "launch") { b.launch.x = x; b.launch.y = y; core.resetBox(); return { o: b.launch, launch: true }; }
      if ((tool === "plus" || tool === "minus") && b.charges.length < MAX_CHARGES) {
        const n = { x, y, q: (tool === "plus" ? 1 : -1) * 2 * NC }; b.charges.push(n); core.boxSel = n; core.resetBox(); return { o: n };
      }
      if ((tool === "out" || tool === "in") && b.wires.length < MAX_WIRES) {
        const n = { x, y, I: (tool === "out" ? 1 : -1) * 10 }; b.wires.push(n); core.boxSelWire = n; return { o: n };
      }
      return null;
    },

    // ---------- sliders (all log, 200 steps) ----------
    sliderGet: {
      charge: () => Math.abs(core.selCharge()?.q || 2 * NC), testCharge: () => st.test.q, current: () => Math.abs(core.selWire()?.I || 10),
      cycB: () => st.cyc.B, cycV: () => st.cyc.v, selE: () => st.selr.E, selB: () => st.selr.B, selV: () => st.selr.v,
      boxE: () => st.box.E, boxB: () => st.box.B, boxV: () => st.box.v, slowmo: () => st.box.slowmo
    },
    sliderSet: {
      charge: (v) => { const c = core.selCharge(); if (c) c.q = Math.sign(c.q) * v; },
      testCharge: (v) => { st.test.q = v; },
      current: (v) => { const w = core.selWire(); if (w) w.I = Math.sign(w.I) * v; },
      cycB: (v) => { st.cyc.B = v; core.restartCyc(); }, cycV: (v) => { st.cyc.v = v; core.restartCyc(); },
      selE: (v) => { st.selr.E = v; core.fireSel(); }, selB: (v) => { st.selr.B = v; core.fireSel(); }, selV: (v) => { st.selr.v = v; core.fireSel(); },
      boxE: (v) => { st.box.E = v; st.box.Eon = true; core.resetBox(); }, boxB: (v) => { st.box.B = v; st.box.Bon = true; core.resetBox(); },
      boxV: (v) => { st.box.v = v; core.resetBox(); }, slowmo: (v) => { st.box.slowmo = v; }
    },
    sliderFmt: SLIDER_FMT,
    sliderStep: (k) => toSlider(k, core.sliderGet[k]()),
    sliderDisabled: (k) => (k === "charge" && !core.selCharge()) || (k === "current" && !core.selWire()),
    setSliderStep(k, step) { if (core.sliderDisabled(k)) return; core.sliderSet[k](fromSlider(k, step)); },

    // ---------- motion ----------
    restartCyc() { st.cyc.t = 0; st.cyc.trail = []; },
    cycState: () => cycState(st),
    fireSel() { const s = st.selr; s.path = selectorPath(PARTICLES[s.part], s.v, s.E, s.B); s.t0 = now(); },
    boxFields: () => boxFields(st),
    boxFields3: () => boxFields3(st),
    resetBox() {
      const b = st.box, rad = b.vdir * Math.PI / 180;
      if (core.rules3d) {
        const el = core.vtilt * Math.PI / 180, c = Math.cos(el);
        b.p = { x: b.launch.x, y: b.launch.y, z: b.launch.z || 0, vx: b.v * c * Math.cos(rad), vy: b.v * c * Math.sin(rad), vz: b.v * Math.sin(el) };
        b.trail = [{ x: b.p.x, y: b.p.y, z: b.p.z }];
      } else {
        b.p = { x: b.launch.x, y: b.launch.y, vx: b.v * Math.cos(rad), vy: b.v * Math.sin(rad) };
        b.trail = [{ x: b.p.x, y: b.p.y }];
      }
      b.running = false; b.status = "";
    },
    /** Desktop: stepBox(dt). VR passes { maxSteps: 1500, carry: true } and keeps the unfinished time for the next frame. */
    stepBox(dtReal, o = {}) {
      const b = st.box, P = PARTICLES[b.part];
      const time = dtReal * b.slowmo + (o.carry ? core.carry : 0);
      if (core.rules3d && b.p.vz !== undefined) {
        const near = (x, y, z) => Math.min(Infinity, ...b.charges.map((c) => Math.hypot(x - c.x, y - c.y, z - (c.z || 0))), ...b.wires.map((w) => wireDistance(w, x, y, z)));
        const res = advance3(b.p, P, time, boxFields3(st), { near, maxSteps: o.maxSteps || 6000 });
        b.p = res.p; core.carry = o.carry ? (res.left || 0) : 0;
        b.trail.push({ x: b.p.x, y: b.p.y, z: b.p.z });
        if (b.trail.length > TRAIL_MAX) b.trail.splice(0, b.trail.length - TRAIL_MAX);
        const nc = Math.min(Infinity, ...b.charges.map((c) => Math.hypot(b.p.x - c.x, b.p.y - c.y, b.p.z - (c.z || 0))));
        const nw = Math.min(Infinity, ...b.wires.map((w) => wireDistance(w, b.p.x, b.p.y, b.p.z)));
        if (nc < CHARGE_R) { b.status = "The particle reached a charge."; b.running = false; }
        else if (nw < 0.004) { b.status = "The particle reached a wire."; b.running = false; }
        else if (Math.abs(b.p.x) > VIEW || Math.abs(b.p.y) > VIEW || Math.abs(b.p.z) > VIEW) { b.status = "The particle left the view."; b.running = false; }
        return res;
      }
      const near = (x, y) => Math.min(Infinity, ...b.charges.map((c) => Math.hypot(x - c.x, y - c.y)));
      const res = advance(b.p, P, time, boxFields(st), { near, maxSteps: o.maxSteps || 6000 });
      b.p = res.p;
      core.carry = o.carry ? (res.left || 0) : 0;
      b.trail.push({ x: b.p.x, y: b.p.y });
      if (b.trail.length > TRAIL_MAX) b.trail.splice(0, b.trail.length - TRAIL_MAX);
      if (near(b.p.x, b.p.y) < CHARGE_R) { b.status = "The particle reached a charge."; b.running = false; }
      else if (Math.abs(b.p.x) > VIEW || Math.abs(b.p.y) > VIEW) { b.status = "The particle left the view."; b.running = false; }
      return res;
    },
    carry: 0,
    precomputeBox() {
      core.resetBox();
      for (let i = 0; i < 600 && !st.box.status; i++) core.stepBox(1 / 30);
      st.box.running = false;
    },
    setMode(m) {
      st.mode = MODES.includes(m) ? m : "field";
      if (st.mode === "selector") core.fireSel();
      if (st.mode === "sandbox" && !st.box.p) { core.resetBox(); if (reducedMotion) core.precomputeBox(); }
    },
    /** One frame of the desktop loop's motion (the page checks document.hidden first). */
    tick(dt, o = {}) {
      let moved = false;
      if (!reducedMotion) {
        if (st.mode === "cyclotron" && st.cyc.running) { st.cyc.t += dt * CYC_SLOWMO; moved = true; }
        if (st.mode === "sandbox" && st.box.running) { core.stepBox(dt, o); moved = true; }
      } else if (st.mode === "sandbox" && st.box.running) { core.precomputeBox(); moved = true; }
      return moved;
    },
    /** VR only. Switching rules mid-run resets the particle safely (no mixed 2D and 3D state). */
    setRules(r) { const next = r === "3d" ? "3d" : "flat"; if (next === core.rules) return; core.rules = next; core.carry = 0; if (st.box.p) core.resetBox(); },
    setTilt(deg) { core.vtilt = Math.max(-60, Math.min(60, Number(deg) || 0)); if (core.rules3d) core.resetBox(); },
    readouts: () => readouts(st, core.rules3d),

    // ---------- share hash: a headset session continues on a laptop ----------
    shareState() {
      const pick = (o, ks) => Object.fromEntries(ks.map((k) => [k, o[k]]));
      const pt = (list, k) => list.map((o) => ({ x: +o.x.toFixed(4), y: +o.y.toFixed(4), [k]: o[k] }));
      return {
        v: 1, mode: st.mode, charges: pt(st.charges, "q"), wires: pt(st.wires, "I"), test: pick(st.test, ["x", "y", "q"]), probe: pick(st.probe, ["x", "y"]),
        show: { ...st.show }, cyc: pick(st.cyc, ["part", "B", "v", "dir"]), selr: pick(st.selr, ["part", "E", "B", "v"]),
        box: { ...pick(st.box, ["tool", "Eon", "Edir", "E", "Bon", "Bdir", "B", "part", "v", "vdir", "slowmo"]), launch: { ...st.box.launch }, charges: pt(st.box.charges, "q"), wires: pt(st.box.wires, "I") }
      };
    },
    shareHash: () => "#ev=" + encodeURIComponent(JSON.stringify(core.shareState())),
    applyShare(s) { return applyShare(core, s); }
  };
  return core;
}

// ---------- share decoding (clamped, unknown values ignored) ----------
const num = (v, a, b, d) => (typeof v === "number" && Number.isFinite(v) ? Math.max(a, Math.min(b, v)) : d);
const sl = (k, v, d) => num(v, SLIDERS[k].min, SLIDERS[k].max, d);
const inView = (o) => ({ x: num(o && o.x, -VIEW, VIEW, 0), y: num(o && o.y, -VIEW, VIEW, 0) });
function list(arr, k, max, lo, hi) {
  if (!Array.isArray(arr)) return null;
  return arr.slice(0, max).filter((o) => o && typeof o[k] === "number" && Number.isFinite(o[k]) && o[k] !== 0)
    .map((o) => ({ ...inView(o), [k]: Math.sign(o[k]) * Math.max(lo, Math.min(hi, Math.abs(o[k]))) }));
}
export function decodeShare(hash) {
  if (typeof hash !== "string" || !hash.startsWith("#ev=")) return null;
  try { const s = JSON.parse(decodeURIComponent(hash.slice(4))); return s && s.v === 1 ? s : null; } catch (e) { return null; }
}
export function applyShare(core, s) {
  if (!s || s.v !== 1) return false;
  const st = core.st, b = st.box;
  const ch = list(s.charges, "q", MAX_CHARGES, SLIDERS.charge.min, SLIDERS.charge.max); if (ch) { st.charges = ch; st.sel = ch[0] || null; }
  const wi = list(s.wires, "I", MAX_WIRES, SLIDERS.current.min, SLIDERS.current.max); if (wi) { st.wires = wi; st.selWire = wi[0] || null; }
  if (s.test) Object.assign(st.test, inView(s.test), { q: sl("testCharge", s.test.q, st.test.q) });
  if (s.probe) Object.assign(st.probe, inView(s.probe));
  if (s.show) for (const k of Object.keys(st.show)) if (typeof s.show[k] === "boolean") st.show[k] = s.show[k];
  if (s.cyc) { if (particleAllowed("cyc", s.cyc.part)) st.cyc.part = s.cyc.part; st.cyc.B = sl("cycB", s.cyc.B, st.cyc.B); st.cyc.v = sl("cycV", s.cyc.v, st.cyc.v); if (s.cyc.dir === 1 || s.cyc.dir === -1) st.cyc.dir = s.cyc.dir; }
  if (s.selr) { if (particleAllowed("sel", s.selr.part)) st.selr.part = s.selr.part; st.selr.E = sl("selE", s.selr.E, st.selr.E); st.selr.B = sl("selB", s.selr.B, st.selr.B); st.selr.v = sl("selV", s.selr.v, st.selr.v); }
  if (s.box) {
    const x = s.box;
    if (["plus", "minus", "out", "in", "launch", "erase", "move"].includes(x.tool)) b.tool = x.tool;
    if (typeof x.Eon === "boolean") b.Eon = x.Eon; if ([0, 90, 180, 270].includes(x.Edir)) b.Edir = x.Edir; b.E = sl("boxE", x.E, b.E);
    if (typeof x.Bon === "boolean") b.Bon = x.Bon; if (x.Bdir === 1 || x.Bdir === -1) b.Bdir = x.Bdir; b.B = sl("boxB", x.B, b.B);
    if (particleAllowed("box", x.part)) b.part = x.part; b.v = sl("boxV", x.v, b.v); if ([0, 45, 90, 135, 180, 225, 270, 315].includes(x.vdir)) b.vdir = x.vdir;
    b.slowmo = sl("slowmo", x.slowmo, b.slowmo);
    if (x.launch) Object.assign(b.launch, inView(x.launch));
    const bc = list(x.charges, "q", MAX_CHARGES, SLIDERS.charge.min, SLIDERS.charge.max); if (bc) { b.charges = bc; core.boxSel = bc[0] || null; }
    const bw = list(x.wires, "I", MAX_WIRES, SLIDERS.current.min, SLIDERS.current.max); if (bw) { b.wires = bw; core.boxSelWire = bw[0] || null; }
  }
  if (MODES.includes(s.mode)) st.mode = s.mode;
  core.restartCyc(); core.fireSel(); core.resetBox();
  return true;
}
