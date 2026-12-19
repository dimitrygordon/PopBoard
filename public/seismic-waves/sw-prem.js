// Land-station PREM (Dziewonski and Anderson, 1981; isotropic 1 s, PREM_no_ocean convention).
// Upper crust (v_P = 5.80 km/s, v_S = 3.20 km/s) extends from 0 to 15 km depth so land seismic
// stations at R = 6,371 km support both P and S arrivals without a water-layer v_S = 0 singularity.

export const EARTH_RADIUS_KM = 6371.0;
export const MOHO_DEPTH_KM = 24.4;
export const MOHO_RADIUS_KM = 6346.6;
export const CMB_DEPTH_KM = 2891.0;
export const CMB_RADIUS_KM = 3480.0;
export const ICB_DEPTH_KM = 5149.5;
export const ICB_RADIUS_KM = 1221.5;
export const KOLA_DEPTH_KM = 12.262;
export const KOLA_RADIUS_PERCENT = (KOLA_DEPTH_KM / EARTH_RADIUS_KM) * 100; // 0.192466... -> 0.19%
export const KM_PER_DEG = (Math.PI * EARTH_RADIUS_KM) / 180; // 111.1949... -> 111.19 km/deg

// [depth_km, radius_km, v_p_km_s, v_s_km_s]
// Duplicate radius rows mark first-order discontinuities (top side first, bottom side second).
export const PREM_TABLE = Object.freeze([
  [0.0, 6371.0, 5.80, 3.20],
  [15.0, 6356.0, 5.80, 3.20],
  [15.0, 6356.0, 6.80, 3.90],
  [24.4, 6346.6, 6.80, 3.90],
  [24.4, 6346.6, 8.11, 4.49],
  [71.0, 6300.0, 8.08, 4.47],
  [80.0, 6291.0, 8.08, 4.47],
  [171.0, 6200.0, 8.02, 4.44],
  [220.0, 6151.0, 7.99, 4.42],
  [220.0, 6151.0, 8.56, 4.64],
  [271.0, 6100.0, 8.66, 4.68],
  [371.0, 6000.0, 8.85, 4.75],
  [400.0, 5971.0, 8.91, 4.77],
  [400.0, 5971.0, 9.13, 4.93],
  [471.0, 5900.0, 9.50, 5.14],
  [571.0, 5800.0, 10.01, 5.43],
  [670.0, 5701.0, 10.27, 5.57],
  [670.0, 5701.0, 10.75, 5.95],
  [771.0, 5600.0, 11.07, 6.24],
  [871.0, 5500.0, 11.24, 6.31],
  [971.0, 5400.0, 11.42, 6.38],
  [1071.0, 5300.0, 11.58, 6.44],
  [1171.0, 5200.0, 11.73, 6.50],
  [1271.0, 5100.0, 11.88, 6.56],
  [1371.0, 5000.0, 12.02, 6.62],
  [1471.0, 4900.0, 12.16, 6.67],
  [1571.0, 4800.0, 12.29, 6.73],
  [1671.0, 4700.0, 12.42, 6.78],
  [1771.0, 4600.0, 12.54, 6.83],
  [1871.0, 4500.0, 12.67, 6.87],
  [1971.0, 4400.0, 12.78, 6.92],
  [2071.0, 4300.0, 12.90, 6.97],
  [2171.0, 4200.0, 13.02, 7.01],
  [2271.0, 4100.0, 13.13, 7.06],
  [2371.0, 4000.0, 13.25, 7.10],
  [2471.0, 3900.0, 13.36, 7.14],
  [2571.0, 3800.0, 13.48, 7.19],
  [2671.0, 3700.0, 13.60, 7.23],
  [2741.0, 3630.0, 13.68, 7.27],
  [2771.0, 3600.0, 13.69, 7.27],
  [2871.0, 3500.0, 13.71, 7.26],
  [2891.0, 3480.0, 13.72, 7.26],
  [2891.0, 3480.0, 8.06, 0.00],
  [2971.0, 3400.0, 8.20, 0.00],
  [3071.0, 3300.0, 8.36, 0.00],
  [3171.0, 3200.0, 8.51, 0.00],
  [3271.0, 3100.0, 8.66, 0.00],
  [3371.0, 3000.0, 8.80, 0.00],
  [3471.0, 2900.0, 8.93, 0.00],
  [3571.0, 2800.0, 9.05, 0.00],
  [3671.0, 2700.0, 9.17, 0.00],
  [3771.0, 2600.0, 9.28, 0.00],
  [3871.0, 2500.0, 9.38, 0.00],
  [3971.0, 2400.0, 9.48, 0.00],
  [4071.0, 2300.0, 9.58, 0.00],
  [4171.0, 2200.0, 9.67, 0.00],
  [4271.0, 2100.0, 9.75, 0.00],
  [4371.0, 2000.0, 9.84, 0.00],
  [4471.0, 1900.0, 9.91, 0.00],
  [4571.0, 1800.0, 9.99, 0.00],
  [4671.0, 1700.0, 10.06, 0.00],
  [4771.0, 1600.0, 10.12, 0.00],
  [4871.0, 1500.0, 10.19, 0.00],
  [4971.0, 1400.0, 10.25, 0.00],
  [5071.0, 1300.0, 10.31, 0.00],
  [5149.5, 1221.5, 10.36, 0.00],
  [5149.5, 1221.5, 11.03, 3.50],
  [5171.0, 1200.0, 11.04, 3.51],
  [5271.0, 1100.0, 11.07, 3.54],
  [5371.0, 1000.0, 11.11, 3.56],
  [5471.0, 900.0, 11.14, 3.58],
  [5571.0, 800.0, 11.16, 3.60],
  [5671.0, 700.0, 11.19, 3.61],
  [5771.0, 600.0, 11.21, 3.63],
  [5871.0, 500.0, 11.22, 3.64],
  [5971.0, 400.0, 11.24, 3.65],
  [6071.0, 300.0, 11.25, 3.66],
  [6171.0, 200.0, 11.26, 3.66],
  [6271.0, 100.0, 11.26, 3.67],
  [6371.0, 0.0, 11.26, 3.67],
].map((row) => Object.freeze(row)));

export const EARTH_LAYERS = Object.freeze([
  Object.freeze({
    id: "crust",
    name: "Crust",
    state: "SOLID",
    depthMinKm: 0,
    depthMaxKm: 24.4,
    radiusMaxKm: 6371.0,
    radiusMinKm: 6346.6,
    vpRange: "5.80 to 6.80 km/s",
    vsRange: "3.20 to 3.90 km/s",
    colorHex: "#94A3B8",
    summary:
      "Global average PREM models a 3 km ocean over crust down to 24.4 km. For land seismic stations, this simulation replaces that water layer with solid upper crust (5.80 km/s P, 3.20 km/s S). Typical continental crust is about 35 km thick; oceanic crust is about 7 km thick.",
  }),
  Object.freeze({
    id: "mantle",
    name: "Mantle",
    state: "SOLID",
    depthMinKm: 24.4,
    depthMaxKm: 2891.0,
    radiusMaxKm: 6346.6,
    radiusMinKm: 3480.0,
    vpRange: "8.11 to 13.72 km/s",
    vsRange: "4.49 to 7.26 km/s",
    colorHex: "#C28554",
    summary:
      "Solid silicate rock from the Moho (24.4 km) to the core-mantle boundary (2,891 km). S-waves pass through the entire mantle, proving it is solid rock that creeps slowly, not a sea of liquid magma.",
  }),
  Object.freeze({
    id: "outer_core",
    name: "Outer Core",
    state: "LIQUID",
    depthMinKm: 2891.0,
    depthMaxKm: 5149.5,
    radiusMaxKm: 3480.0,
    radiusMinKm: 1221.5,
    vpRange: "8.06 to 10.36 km/s",
    vsRange: "0 km/s (liquid)",
    colorHex: "#E69F00",
    summary:
      "Liquid iron-nickel alloy from 2,891 km to 5,150 km depth. P-wave speed drops sharply from 13.72 to 8.06 km/s at the CMB, bending P rays inward. S-wave speed drops to zero, creating the S-wave shadow zone.",
  }),
  Object.freeze({
    id: "inner_core",
    name: "Inner Core",
    state: "SOLID",
    depthMinKm: 5149.5,
    depthMaxKm: 6371.0,
    radiusMaxKm: 1221.5,
    radiusMinKm: 0.0,
    vpRange: "11.03 to 11.26 km/s",
    vsRange: "3.50 to 3.67 km/s",
    colorHex: "#F0E442",
    summary:
      "Solid iron-nickel sphere below 5,150 km depth. Intense pressure keeps it solid despite high temperature. Faint PKIKP waves cross the inner core and arrive inside the P shadow zone beyond 117 degrees (Inge Lehmann, 1936).",
  }),
]);

export function layerIdForRadius(radiusKm) {
  const r = Number(radiusKm);
  if (r > MOHO_RADIUS_KM) return "crust";
  if (r > CMB_RADIUS_KM) return "mantle";
  if (r > ICB_RADIUS_KM) return "outer_core";
  return "inner_core";
}

export function getLayerInfo(layerId) {
  return EARTH_LAYERS.find((l) => l.id === layerId) || EARTH_LAYERS[0];
}

/**
 * Build ordered top-down PREM velocity segments for wave kind "P" or "S".
 * Each segment has linear velocity v(r) = a + b * r on [rBot, rTop] with rTop > rBot.
 * Never spans a first-order velocity discontinuity.
 */
export function buildPremSegments(kind = "P") {
  const idx = kind === "S" ? 3 : 2;
  const out = [];
  for (let i = 0; i < PREM_TABLE.length - 1; i++) {
    const top = PREM_TABLE[i];
    const bot = PREM_TABLE[i + 1];
    const rTop = top[1];
    const rBot = bot[1];
    if (rTop === rBot) continue; // discontinuity jump
    const vTop = top[idx];
    const vBot = bot[idx];
    const b = (vTop - vBot) / (rTop - rBot);
    const a = vBot - b * rBot;
    const rMid = 0.5 * (rTop + rBot);
    const region =
      rMid > CMB_RADIUS_KM
        ? "mantle_crust"
        : rMid > ICB_RADIUS_KM
          ? "outer_core"
          : "inner_core";
    out.push(
      Object.freeze({
        rTop,
        rBot,
        vTop,
        vBot,
        a,
        b,
        etaTop: vTop > 0 ? rTop / vTop : Infinity,
        etaBot: vBot > 0 ? rBot / vBot : Infinity,
        layerId: layerIdForRadius(rMid),
        region,
      })
    );
  }
  return Object.freeze(out);
}

export const PREM_SEGMENTS_P = buildPremSegments("P");
export const PREM_SEGMENTS_S = buildPremSegments("S");

/**
 * Exact velocity lookup at radius r (km).
 * side = "above" returns the upper side of a discontinuity (larger r);
 * side = "below" returns the lower side of a discontinuity (smaller r).
 */
export function velocityAtRadius(kind, radiusKm, side = "above") {
  const segs = kind === "S" ? PREM_SEGMENTS_S : PREM_SEGMENTS_P;
  const r = Math.max(0, Math.min(EARTH_RADIUS_KM, Number(radiusKm)));
  if (r === EARTH_RADIUS_KM) return segs[0].vTop;
  if (r === 0) return segs[segs.length - 1].vBot;

  if (side === "above") {
    for (let i = 0; i < segs.length; i++) {
      const s = segs[i];
      if (r <= s.rTop && r >= s.rBot) {
        if (r === s.rTop && i > 0 && segs[i - 1].rBot === r) {
          return segs[i - 1].vBot;
        }
        if (r === s.rTop) return s.vTop;
        if (r === s.rBot) return s.vBot;
        return s.a + s.b * r;
      }
    }
  } else {
    for (let i = segs.length - 1; i >= 0; i--) {
      const s = segs[i];
      if (r <= s.rTop && r >= s.rBot) {
        if (r === s.rBot && i < segs.length - 1 && segs[i + 1].rTop === r) {
          return segs[i + 1].vTop;
        }
        if (r === s.rTop) return s.vTop;
        if (r === s.rBot) return s.vBot;
        return s.a + s.b * r;
      }
    }
  }
  return segs[segs.length - 1].vBot;
}

export function velocityAtDepth(kind, depthKm, side = "above") {
  return velocityAtRadius(kind, EARTH_RADIUS_KM - Number(depthKm), side);
}
