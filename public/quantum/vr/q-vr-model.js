// Quantum Physics VR: Double-Slit, 1D Infinite Square Well, Rectangular Barrier.
// CODATA 2022 / SI exact constants. Pure functions, node-testable.

export const H = 6.62607015e-34;
export const C = 299792458;
export const QE = 1.602176634e-19;
export const ME = 9.1093837139e-31;
export const HBAR = H / (2 * Math.PI);

export const BENCHES = Object.freeze(["slit", "well", "barrier"]);

export function sinc2(beta) {
  if (beta === 0) return 1;
  const s = Math.sin(beta) / beta;
  return s * s;
}

export function slitIntensity(y, lamM, d, L, watched = false, I0 = 1) {
  const a = d * 0.25;
  const s = y / Math.sqrt(y * y + L * L);
  const env = sinc2((Math.PI * a * s) / lamM);
  if (watched) return 0.5 * I0 * env;
  const al = (Math.PI * d * s) / lamM;
  return I0 * env * Math.cos(al) ** 2;
}

export function integrateSlit(lamM, d, L, half, watched, n = 4001) {
  let sum = 0;
  const dy = (2 * half) / (n - 1);
  for (let i = 0; i < n; i++) {
    const y = -half + i * dy;
    const w = i === 0 || i === n - 1 ? 0.5 : 1;
    sum += w * slitIntensity(y, lamM, d, L, watched);
  }
  return sum * dy;
}

export function wellEnergyEV(n, Lnm) {
  const L = Lnm * 1e-9;
  const EJ = (n * n * Math.PI * Math.PI * HBAR * HBAR) / (2 * ME * L * L);
  return EJ / QE;
}

export function wellPsi(n, x, L) {
  if (x <= 0 || x >= L) return 0;
  return Math.sqrt(2 / L) * Math.sin((n * Math.PI * x) / L);
}

export function barrierTR(E_eV, V0_eV, L_nm) {
  const E = E_eV * QE;
  const V0 = V0_eV * QE;
  const L = L_nm * 1e-9;
  let T;
  if (Math.abs(E - V0) / Math.max(V0, 1e-30) < 1e-12) {
    T = 1 / (1 + (ME * V0 * L * L) / (2 * HBAR * HBAR));
  } else if (E < V0) {
    const kappa = Math.sqrt(2 * ME * (V0 - E)) / HBAR;
    const sh = Math.sinh(kappa * L);
    T = 1 / (1 + (V0 * V0 * sh * sh) / (4 * E * (V0 - E)));
  } else {
    const k2 = Math.sqrt(2 * ME * (E - V0)) / HBAR;
    const sn = Math.sin(k2 * L);
    T = 1 / (1 + (V0 * V0 * sn * sn) / (4 * E * (E - V0)));
  }
  const R = 1 - T;
  return { T, R, unitarity: T + R };
}

export const BARRIER_EV_LIMIT = Object.freeze({ V0: 5.0, L_nm: 0.5, T: 0.108670 });
export const RAMSAUER = Object.freeze({ V0: 5.0, L_nm: 0.5, E: 6.50412, T: 1.0 });

export function defaultState() {
  return {
    bench: "slit",
    lamNm: 550,
    dMm: 0.25,
    watched: false,
    wellN: 1,
    wellLnm: 1.0,
    E_eV: 5.0,
    V0_eV: 5.0,
    Lb_nm: 0.5,
    equationsOpen: false,
    viewIndex: 0,
    playing: true,
  };
}

export function derived(state) {
  const lamM = state.lamNm * 1e-9;
  const d = state.dMm * 1e-3;
  const L = 1.0;
  const half = 0.01;
  const I0 = 1;
  const fluxOpen = integrateSlit(lamM, d, L, half, false);
  const fluxWatched = integrateSlit(lamM, d, L, half, true);
  const wellE = wellEnergyEV(state.wellN, state.wellLnm);
  const bar = barrierTR(state.E_eV, state.V0_eV, state.Lb_nm);
  return {
    H, QE, ME, C,
    I_center_open: slitIntensity(0, lamM, d, L, false, I0),
    I_center_watched: slitIntensity(0, lamM, d, L, true, I0),
    fluxOpen,
    fluxWatched,
    wellE,
    barrier: bar,
  };
}
