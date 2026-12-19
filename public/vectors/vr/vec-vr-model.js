// Vectors and Forces VR: force-table equilibrium, resultants, 3D cross product.

export const PRESETS = Object.freeze({
  right345: Object.freeze({
    id: "right345",
    label: "3-4-5 Right",
    forces: Object.freeze([
      Object.freeze({ mag: 30, deg: 0 }),
      Object.freeze({ mag: 40, deg: 90 }),
    ]),
  }),
  symmetric120: Object.freeze({
    id: "symmetric120",
    label: "120-deg Symmetric",
    forces: Object.freeze([
      Object.freeze({ mag: 20, deg: 0 }),
      Object.freeze({ mag: 20, deg: 120 }),
      Object.freeze({ mag: 20, deg: 240 }),
    ]),
  }),
  asymmetric: Object.freeze({
    id: "asymmetric",
    label: "Asymmetric Lab",
    forces: Object.freeze([
      Object.freeze({ mag: 20, deg: 20 }),
      Object.freeze({ mag: 35, deg: 135 }),
    ]),
  }),
});

export function deg2rad(d) {
  return (d * Math.PI) / 180;
}

export function rad2deg(r) {
  return (r * 180) / Math.PI;
}

export function normAngle(deg) {
  let a = deg % 360;
  if (a < 0) a += 360;
  return a;
}

export function components(mag, deg) {
  const r = deg2rad(deg);
  return { x: mag * Math.cos(r), y: mag * Math.sin(r) };
}

export function sumForces(forces) {
  let x = 0;
  let y = 0;
  for (const f of forces) {
    const c = components(f.mag, f.deg);
    x += c.x;
    y += c.y;
  }
  const mag = Math.hypot(x, y);
  const deg = mag < 1e-12 ? 0 : normAngle(rad2deg(Math.atan2(y, x)));
  return { x, y, mag, deg };
}

export function equilibrant(forces) {
  const s = sumForces(forces);
  return { mag: s.mag, deg: s.mag < 1e-12 ? 0 : normAngle(s.deg + 180), x: -s.x, y: -s.y };
}

export function dot(A, B) {
  return A.x * B.x + A.y * B.y;
}

export function crossZ(A, B) {
  return A.x * B.y - A.y * B.x;
}

export function lockTolerance(forces) {
  const maxF = forces.reduce((m, f) => Math.max(m, Math.abs(f.mag)), 0);
  return Math.max(0.2, 0.005 * maxF);
}

export function isLocked(forces, extra) {
  const all = extra ? forces.concat([extra]) : forces;
  return sumForces(all).mag <= lockTolerance(forces);
}

export function parallelogramArea(A, B) {
  return Math.abs(crossZ(A, B));
}

export function defaultState() {
  return {
    preset: "right345",
    forces: PRESETS.right345.forces.map((f) => ({ ...f })),
    extra: null,
    equationsOpen: false,
    viewIndex: 0,
    playing: false,
  };
}

export function applyPreset(state, id) {
  const p = PRESETS[id] || PRESETS.right345;
  state.preset = p.id;
  state.forces = p.forces.map((f) => ({ ...f }));
  state.extra = null;
  return state;
}

export function derived(state) {
  const sum = sumForces(state.forces);
  const eq = equilibrant(state.forces);
  const A = components(state.forces[0].mag, state.forces[0].deg);
  const B = state.forces[1] ? components(state.forces[1].mag, state.forces[1].deg) : { x: 0, y: 0 };
  const locked = isLocked(state.forces, state.extra);
  return {
    sum,
    equilibrant: eq,
    A,
    B,
    dot: dot(A, B),
    cross: crossZ(A, B),
    area: parallelogramArea(A, B),
    tolerance: lockTolerance(state.forces),
    locked,
  };
}

export function formatN(n, digits = 4) {
  return Number(n).toFixed(digits);
}

export function formatDeg(n) {
  return Number(n).toFixed(2);
}
