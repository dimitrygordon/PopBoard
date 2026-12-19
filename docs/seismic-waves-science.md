# Sim 1 Science Verification: Seismic Waves & Earth's Interior

**Route:** `/study-seismic-waves`
**Model:** Land-station isotropic 1 s PREM (Dziewonski and Anderson, 1981, *Physics of the Earth and Planetary Interiors* 25, 297-356; TauP `PREM_no_ocean` convention)
**Gatekeeper:** Tesla (PASS WITH M1-M4 INCORPORATED)

## Numeric Claims & Verified Benchmarks

| Claim | Value in Simulation | Source / Verification |
|---|---|---|
| Earth mean radius R | 6,371.0 km | PREM (1981) |
| Land-station upper crust (M1) | 0 to 15 km, v_P = 5.80 km/s, v_S = 3.20 km/s | PREM_no_ocean land-station convention |
| Moho depth / radius | 24.4 km / 6,346.6 km | PREM (1981); typical continental 35 km, oceanic 7 km on info card |
| Core-mantle boundary (CMB) | 2,891.0 km / 3,480.0 km | PREM (1981): mantle side v_P = 13.72, v_S = 7.26; outer core side v_P = 8.06, v_S = 0 km/s |
| Inner-core boundary (ICB) | 5,149.5 km / 1,221.5 km | PREM (1981): outer core base v_P = 10.36; inner core top v_P = 11.03, v_S = 3.50 km/s |
| Center velocity | v_P = 11.26 km/s, v_S = 3.67 km/s | PREM (1981) |
| Kola Superdeep Borehole | 12.262 km (0.1925%, displayed 0.19%) | Deepest vertical borehole drilled |
| 1 degree of arc | 111.19 km | pi * 6,371 / 180 |
| Surface focus (h = 0 km) shadow edges (M2) | P max 97.83 deg (815.5 s), S max 103.11 deg (1548.7 s), PKP caustic 144.73 deg (1175.6 s) | Exact spherical Snell integration |
| Shallow focus (h = 10 km) shadow edges (M2) | P max 97.81 deg, S max 103.09 deg, PKP caustic 144.71 deg | Exact spherical Snell integration |
| Intermediate focus (h = 150 km) shadow edges (M2) | P max 97.38 deg, S max 102.63 deg, PKP caustic 144.37 deg | Exact spherical Snell integration |
| Deep focus (h = 600 km) shadow edges (M2) | P max 95.59 deg, S max 100.79 deg, PKP caustic 142.98 deg | Exact spherical Snell integration |
| Antipodal vertical PKIKP (p = 0, h = 0) | Delta = 180.0 deg, T = 1210.5 s | Analytical vertical integral |
| Inner-core PKIKP (M3) | ~116.3 to 180.0 deg (inside P shadow zone) | Inge Lehmann (1936); off by default in Guided Lab, on in Explore |
| Textbook 103-142 deg reconciliation | Explained via CMB-diffracted P_diff (~103-105 deg) and older Jeffreys-Bullen caustic | Info card & Explore panel |
| Standards | Indiana ES 6.1 (primary), ES 6.7 (supporting; Wabash Valley Seismic Zone preset); NGSS HS-ESS2-3 (primary), HS-ESS2-1 (supporting) | Socrates spec & Tesla review |
