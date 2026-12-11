"""Generates planet-forge-section13.json from Tesla's reference section13.py (docs/planet-forge-science.md section 13).
Run: python3 tests/fixtures/planet-forge-section13-gen.py /path/to/planet-forge-science-work
The Node test replays every record through public/planet-forge/pf-env.js and expects the same answers."""
import sys, json, math, io, contextlib
sys.path.insert(0, sys.argv[1] if len(sys.argv) > 1 else "/workspace/planet-forge-science-work")
with contextlib.redirect_stdout(io.StringIO()):
    from section13 import *
    import test13
KEYS = ["kind", "S", "Teq", "q", "retention", "atm", "Tsurf", "gh", "surface", "allowed", "default", "tail", "coma",
        "rings", "moons", "RH_over_R", "t_lock", "locked", "tint", "cue", "hot", "day_night", "atm_allowed"]
def rec(name, kw):
    r = evaluate(**kw)
    out = {k: r[k] for k in KEYS if k in r}
    if isinstance(out.get("tint"), tuple): out["tint"] = list(out["tint"])
    if isinstance(out.get("day_night"), tuple): out["day_night"] = list(out["day_night"])
    return {"name": name, "in": kw, "out": sig(out)}
def sig(x):
    if isinstance(x, float): return float("%.7g" % x)
    if isinstance(x, dict): return {k: sig(v) for k, v in x.items()}
    if isinstance(x, (list, tuple)): return [sig(v) for v in x]
    return x
bench = [rec(n, kw) for n, kw in test13.B]
worlds = {"Earth": (ME, RE), "Mars": (6.4169e23, 3.3895e6), "Moon": (7.346e22, 1.7374e6), "Titan": (1.3452e23, 2.5747e6),
          "Pluto": (1.303e22, 1.1883e6), "Comet 67P": (1e13, 1.7e3), "Jupiter": (1.89813e27, 6.9911e7),
          "Super-Earth 5 ME": (5*ME, 5**0.27*RE), "Ceres": (9.38e20, 4.697e5), "Uranus": (8.6811e25, 2.5362e7),
          "Mercury": (3.301e23, 2.4397e6), "Ganymede": (1.4819e23, 2.6341e6), "GJ 1214b": (8.17*ME, 2.74*RE),
          "Brown dwarf 38 MJ": (38*MJ, 0.95*RJ), "Fluff": (1e24, 3e8), "Neutron star": (1.4*MSUN, 12e3),
          "Iron world": (2.6*ME, 1.16*RE), "Loose ice": (3e20, 1e6), "Hot Jupiter": (MJ, 1.4*RJ), "Vesta": (2.59e20, 2.627e5)}
TIERS_ = ["None", "Thin", "Earth-like", "Thick"]; SURFS = ["Ice", "Oceanic", "Rocky", "Desert", "Lava", "Gas Banded"]
sweep = []; i = 0
for wn, (M, R) in worlds.items():
    for star in "OBAFGKM":
        for j in range(10):
            d = 10 ** (-2 + 4 * ((j + 0.37 * (i % 3)) / 9.5))
            kw = dict(M=M, R=R, star=star, d_au=d, atm=TIERS_[i % 4], surf=SURFS[(i // 4) % 6], rings=bool(i % 5), moons=(i % 3))
            sweep.append(rec(wn, kw)); i += 1
json.dump({"source": "section13.py (Tesla, 2026-12-11)", "benchmarks": bench, "sweep": sweep}, open(__file__.replace("-gen.py", ".json"), "w"), separators=(",", ":"))
print(len(bench), "benchmarks,", len(sweep), "sweep records")
