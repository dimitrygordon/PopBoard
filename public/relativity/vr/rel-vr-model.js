// Relativity Sandbox VR: pure special-relativity model. No DOM, no Lightspeed Ride.
// Stationary tabletop Light Clock, Length Contraction, Simultaneity, Minkowski.

export const C = 299792458;
export const TEACHER_NOTE =
  "Teacher note: train length is Lorentz L = L_0 / gamma, measured simultaneously in the lab frame, not Terrell-Penrose optical rotation.";

export const BENCHES = Object.freeze(["clock", "length", "simultaneity", "minkowski"]);

export function gamma(beta) {
  const b2 = beta * beta;
  if (!(b2 < 1)) return Infinity;
  return 1 / Math.sqrt(1 - b2);
}

export function dilatedTime(deltaTau, beta) {
  return gamma(beta) * deltaTau;
}

export function lengthContract(L0, beta) {
  const g = gamma(beta);
  return { L_parallel: L0 / g, L_perp: L0, gamma: g };
}

export function velocityAddition(u, v, c = C) {
  return (u + v) / (1 + (u * v) / (c * c));
}

export function minkowskiSlope(beta) {
  return beta;
}

export function interval(x, t, c = C) {
  return (c * t) * (c * t) - x * x;
}

export function twinParadox(beta, stationYears) {
  const g = gamma(beta);
  return {
    beta,
    gamma: g,
    stationYears,
    travelerYears: stationYears / g,
  };
}

export function lightClock(heightM, beta) {
  const g = gamma(beta);
  const properTime = (2 * heightM) / C;
  const coordinateTime = g * properTime;
  return { gamma: g, properTime, coordinateTime, heightM };
}

export function simultaneity(L0, beta) {
  const g = gamma(beta);
  const v = beta * C;
  const dtShipIfStationSimultaneous = (g * v * (L0 / g)) / (C * C);
  return {
    gamma: g,
    contractedL: L0 / g,
    dtShip: dtShipIfStationSimultaneous,
  };
}

export function defaultState() {
  return {
    bench: "clock",
    beta: 0.8,
    L0: 10,
    clockHeight: 1,
    uBeta: 0.5,
    equationsOpen: false,
    consolePage: "main",
    viewIndex: 0,
    playing: true,
  };
}

export function derived(state) {
  const beta = state.beta;
  const g = gamma(beta);
  const twin = twinParadox(beta, 10);
  const len = lengthContract(state.L0, beta);
  const clock = lightClock(state.clockHeight, beta);
  const sim = simultaneity(state.L0, beta);
  const u = state.uBeta * C;
  const v = beta * C;
  const uprime = velocityAddition(u, v);
  return {
    c: C,
    beta,
    gamma: g,
    twin,
    length: len,
    clock,
    simultaneity: sim,
    uPrimeBeta: uprime / C,
    tanAlpha: minkowskiSlope(beta),
    teacherNote: TEACHER_NOTE,
  };
}

export function formatFixed(n, digits) {
  return Number(n).toFixed(digits);
}
