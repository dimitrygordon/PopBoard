// Ripple Tank simulation controller (DOM-free): the frame-loop body the desktop page used to keep
// inside rt-ui.js, so the screen view and the headset view step the very same grid with the same rules.
// It owns the config st, the grid g, the governor and the clocks. Drawing stays in rt-scene.js (desktop)
// and ripple-tank/vr/ (headset); both paint from this grid.
import {
  TANK_CM, WAVE_SPEED, SLOW, COURANT, LEVELS, WALL_X, SCENES,
  wavelength, settleTime, sanitizeConfig, wallRects, blockRects, analyze, createGrid, step, fillWalls, splash, createGovernor, clamp
} from "./rt-model.js";

export const f1 = (x) => (Math.round(x * 10) / 10).toFixed(1);

/** Readout text for a config, exactly as the desktop status line shows it. */
export function readoutLines(st) {
  const a = analyze(st);
  const lines = [`f = ${f1(st.f)} Hz, v = ${WAVE_SPEED} cm/s, \u03bb = v/f`];
  if (a.kind === "two-source") lines.push(`Dippers ${f1(a.d)} cm apart = ${f1(a.ratio)} \u03bb: ${a.nodal} dark line${a.nodal === 1 ? "" : "s"}`);
  else if (a.kind === "one-slit") lines.push(`Slit ${f1(st.a)} cm = ${f1(a.ratio)} \u03bb: ${a.ratio <= 1 ? "waves spread out widely" : "waves mostly go straight through"}`);
  else if (a.kind === "two-slit") lines.push(`Slits ${f1(st.a)} cm wide, ${f1(st.d)} cm apart = ${f1(a.dRatio)} \u03bb`);
  else lines.push(st.sources.length ? `${st.sources.length} dipper${st.sources.length > 1 ? "s" : ""} in step` : "Tap the water to add a dipper.");
  return { lambda: `\u03bb = ${f1(a.lambda)} cm`, lines, analysis: a };
}

/**
 * createSim({ H, st, governor }) -> the shared controller.
 * H: function returning the tank's short side in cm (the desktop reads it from the fitted view).
 */
export function createSim({ H = () => TANK_CM * 0.7, st = sanitizeConfig({}), governor = {} } = {}) {
  const sim = {
    st, g: null, gov: createGovernor(governor), simT: 0, cfgT: 0, acc: 0, cell: 0.2, dtStep: 0.004,
    avgRef: 0, gain: 1.6, behind: null, H, steps: 0,
    /** Rebuild the grid at the governor's level; keep = reuse the grid if its size did not change. */
    rebuild(keep = false) {
      const nx = LEVELS[sim.gov.level], ny = Math.max(16, Math.round(nx * H() / TANK_CM));
      if (keep && sim.g && sim.g.nx === nx && sim.g.ny === ny) return false;
      sim.g = createGrid(nx, ny); sim.cell = TANK_CM / nx; sim.dtStep = (COURANT * sim.cell) / WAVE_SPEED; sim.walls();
      return true;
    },
    walls() { if (sim.g) fillWalls(sim.g, [...wallRects(sim.st, H()), ...blockRects(sim.st)], sim.cell); },
    configChanged() { sim.cfgT = sim.simT; sim.walls(); },
    clearWater() { if (sim.g) { sim.g.u.fill(0); sim.g.prev.fill(0); sim.g.avg.fill(0); } },
    applyScene(id) {
      const s = SCENES.find((x) => x.id === id) || SCENES[0];
      sim.st = sanitizeConfig({ ...s.cfg(H()), slow: sim.st.slow }, TANK_CM, H());
      sim.clearWater(); sim.configChanged();
      return s;
    },
    setConfig(raw) { sim.st = sanitizeConfig(raw, TANK_CM, H()); sim.configChanged(); },
    settled() { return sim.simT - sim.cfgT >= settleTime(); },
    /** The event the challenge engine wants (desktop report()). */
    event() { const a = analyze(sim.st); return { type: "tank", kind: a.kind, settled: sim.settled(), nodal: a.nodal, ratio: a.ratio, dRatio: a.dRatio }; },
    /** Splash at a sim point (cm), the desktop rule: radius 0.9 cm, amplitude -1.2. */
    splashAt(X, Y) { splash(sim.g, Math.round(X / sim.cell), Math.round(Y / sim.cell), 0.9 / sim.cell); },
    /** Index of the column the straight dipper drives (about 1.5 cm from the left edge). */
    lineColumn() { return Math.max(1, Math.round(1.5 / sim.cell)); },
    /** Current drive value of the dippers, sin(2 pi f t), for bobbing props. */
    drive() { return Math.sin(2 * Math.PI * sim.st.f * sim.simT); },
    /**
     * One frame: governor sample, step count, source and line driving, step, energy average, gain, behind-wall split.
     * realDt in s (clamped to 1/20 by the caller as before), sampleMs: the number the governor judges (null = skip).
     * Returns "down" | "up" | null when the governor changed the grid level (the grid is rebuilt already).
     */
    advance(realDt, sampleMs) {
      const change = sampleMs == null ? null : sim.gov.sample(sampleMs);
      if (change) sim.rebuild();
      const { st } = sim; let g = sim.g;
      const simDt = realDt / (st.slow ? SLOW : 1);
      sim.acc += simDt; const n = Math.min(8, Math.floor(sim.acc / sim.dtStep)); sim.acc = Math.min(sim.acc - n * sim.dtStep, sim.dtStep);
      const w = 2 * Math.PI * st.f, li = sim.lineColumn(), cell = sim.cell;
      for (let s = 0; s < n; s++) {
        sim.simT += sim.dtStep; const drive = Math.sin(w * sim.simT);
        for (const p of st.sources) { const i = clamp(Math.round(p.x / cell), 1, g.nx - 2), j = clamp(Math.round(p.y / cell), 1, g.ny - 2); g.u[j * g.nx + i] = drive; }
        if (st.line) for (let j = 1; j < g.ny - 1; j++) { const k = j * g.nx + li; if (!g.wall[k]) g.u[k] = 0.35 * drive; }
        step(g);
      }
      sim.steps = n;
      // Time-averaged energy per cell (for the nodal lines) and an auto gain for the shading.
      // With a slit wall, the water past it is scaled on its own, so the weaker diffracted ripples
      // keep their contrast and the nodal tint is judged against that side's own energy.
      g = sim.g;
      const { u, avg } = g, N = u.length, split = st.barrier !== "none" ? Math.min(g.nx - 1, Math.ceil((WALL_X + 0.8) / cell)) : g.nx;
      let s0 = 0, c0 = 0, s1 = 0, c1 = 0;
      for (let k = 0; k < N; k++) { avg[k] += (u[k] * u[k] - avg[k]) * 0.04; }
      for (let k = 0; k < N; k += 7) { if (g.wall[k] || g.sponge[k] < 0.97) continue; if (k % g.nx >= split) { s1 += avg[k]; c1++; } else { s0 += avg[k]; c0++; } }
      const ref = (s, c) => (c ? (s / c) * 2.4 : 0), gn = (s, c) => clamp(0.75 / Math.sqrt(s / Math.max(1, c) + 1e-6), 0.8, 6);
      sim.avgRef = ref(s0, c0); sim.gain = gn(s0, c0);
      sim.behind = split < g.nx && c1 ? { split, gain: gn(s1, c1), avgRef: ref(s1, c1) } : null;
      return change;
    },
    lambda() { return wavelength(sim.st.f); }
  };
  return sim;
}
