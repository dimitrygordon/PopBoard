"""Stellar Life Cycle VR in headless Chromium (software GL).
Checks: loads at 1280x800 and 390x844 with no console errors; per mass screenshots at the end of the main sequence,
the giant peak and the remnant; star centre colours lie on the temperatureToSRGB hue (tint plus white only); Enter VR
hidden without navigator.xr and calling requestSession("immersive-vr") with a mocked navigator.xr; links in and out.
Cannot test here: a real WebXR session, controllers, hands, the headset panel in use, Quest frame rate.
Usage: python3 stellar-life-browser.py [base_url] (default http://localhost:8765). Shots: /workspace/vr-stellar/build-shots/."""
import sys, json, math, pathlib, urllib.request
from playwright.sync_api import sync_playwright
from PIL import Image

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8765"
import os
OUT = pathlib.Path(os.environ.get("SL_SHOTS", "/workspace/vr-stellar/build-shots")); OUT.mkdir(parents=True, exist_ok=True)
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"]
CHROME = "/usr/bin/google-chrome"
FRAMES = {   # mass: [(label, stage, t)]
    "0.2": [("end-ms", "R1", 1.0), ("giant-peak", "R2", 0.45), ("remnant", "R3", 1.0)],
    "1": [("end-ms", "S1", 1.0), ("giant-peak", "S5", 0.97), ("remnant", "S7", 1.0)],
    "3": [("end-ms", "T1", 1.0), ("giant-peak", "T5", 0.97), ("remnant", "T6", 1.0)],
    "15": [("end-ms", "H1", 1.0), ("giant-peak", "H2", 1.0), ("remnant", "H6", 1.0)],
    "40": [("end-ms", "V1", 1.0), ("giant-peak", "V2", 1.0), ("remnant", "V6", 1.0)],
}
HUE = {("0.2", "R1"), ("1", "S1"), ("1", "S5"), ("3", "T1"), ("3", "T5"), ("15", "H1"), ("15", "H2"), ("40", "V1"), ("40", "V2")}
XR_MOCK = """window.__xrCalls = []; Object.defineProperty(navigator, 'xr', { configurable: true, value: {
  isSessionSupported: async (mode) => mode === 'immersive-vr',
  requestSession: async (mode, init) => { window.__xrCalls.push({ mode, init }); throw new Error('mock: no headset'); },
  addEventListener() {}, removeEventListener() {} } });"""
NO_XR = "Object.defineProperty(navigator, 'xr', { configurable: true, value: undefined });"
fails = []; notes = []
def check(ok, msg):
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok: fails.append(msg)

def dec(c): c = c / 255; return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

def hue_residual(rgb, tint):
    """Fit linear rgb = a*tint + b*white (a, b >= 0); return the residual relative to the brightest channel."""
    x = [dec(v) for v in rgb]; t = [dec(v) for v in tint]
    best = (1e9, 0, 0)
    for i in range(0, 201):
        b = max(x) * i / 200
        r = [x[k] - b for k in range(3)]
        a = max(0.0, sum(r[k] * t[k] for k in range(3)) / (sum(tk * tk for tk in t) or 1))
        e = math.sqrt(sum((r[k] - a * t[k]) ** 2 for k in range(3)))
        if e < best[0]: best = (e, a, b)
    return best[0] / (max(x) or 1), best

def open_page(br, w, h, init, query="manual=1&shot=1", mobile=False):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    ctx.add_init_script(init); pg = ctx.new_page(); errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"{BASE}/study-stellar-life.html?{query}"); pg.wait_for_function("window.__stellar && window.__stellar.flow", timeout=30000)
    pg.evaluate("__stellar.renderAt(1)"); return ctx, pg, errs

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, args=ARGS)
    counts = {}
    for (w, h, mobile) in [(1280, 800, False), (390, 844, True)]:
        tag = f"{w}x{h}"
        ctx, pg, errs = open_page(br, w, h, NO_XR, mobile=mobile)
        check(pg.locator("#slVR").is_hidden() and pg.locator("#slVRNote").is_visible(), f"{tag}: no navigator.xr, Enter VR hidden and the note shown")
        pg.screenshot(path=str(OUT / f"{tag}-hub.png"))
        sw = pg.evaluate("document.documentElement.scrollWidth"); check(sw <= w, f"{tag}: no sideways scroll ({sw})")
        for m, frames in FRAMES.items():
            for (lab, sid, t) in frames:
                pg.evaluate(f"__stellar.goto('{m}', '{sid}', {t})"); pg.evaluate("__stellar.renderAt(3)"); pg.evaluate("__stellar.renderAt(3.05)")
                f = OUT / f"{tag}-{m.replace('.', 'p')}-{lab}-{sid}.png"; pg.screenshot(path=str(f))
                counts[f"{m} {sid}"] = pg.evaluate("__stellar.info()")
                if w == 1280 and (m, sid) in HUE:
                    c = pg.evaluate("__stellar.centerOf()"); im = Image.open(f).convert("RGB")
                    # Dec 2026: locked Star scale, so a red dwarf is a few px across and a giant looms past the frame: centerOf gives the
                    # star's surface point nearest the camera and its radius in px, and the sample grid stays inside the inner half of the disc
                    st = 2 if (c.get("starPx") or 99) >= 16 else 1 if (c.get("starPx") or 99) >= 6 else 0
                    px = [im.getpixel((min(im.width - 1, max(0, int(c["x"]) + dx)), min(im.height - 1, max(0, int(c["y"]) + dy)))) for dx in range(-2 * st, 2 * st + 1, max(1, st)) for dy in range(-2 * st, 2 * st + 1, max(1, st))]
                    rgb = [sum(q[k] for q in px) / len(px) for k in range(3)]
                    tint = pg.evaluate(f"import('/night-sky/ns-astro.js').then(m => m.temperatureToSRGB({c['teff']}).map(v => Math.round(Math.max(0, Math.min(1, v)) * 255)))")
                    if (c.get("starPx") or 99) < 12: notes.append(f"hue {m} {sid}: skipped, the star is {c['starPx']:.1f} px across at the locked Star scale"); continue
                    res, fit = hue_residual(rgb, tint)
                    notes.append(f"hue {m} {sid}: Teff {c['teff']:.0f} K, centre rgb {[round(v) for v in rgb]}, temperatureToSRGB {tint}, residual {res:.3f}")
                    # a looming giant is only seen obliquely (mu < 0.8 at the bottom of the view), where the per-channel limb darkening
                    # (LOOK-SPEC 3.2) dims and reddens it, so the hue must stay near the tint, not on it. A face-on close-up
                    # (the locked scale, standing in front of a giant) shows more of the painted stroke texture, so 0.08 is allowed.
                    lim = 0.06 if (c.get("mu") or 1) >= 0.8 else 0.22
                    if (c.get("starPx") or 0) > 200: lim = max(lim, 0.08)
                    if lim > 0.06: notes.append(f"hue {m} {sid}: mu {c.get('mu') and round(c['mu'],2)}, starPx {c.get('starPx') and round(c['starPx'])}, limit {lim}")
                    check(res < lim, f"{m} {sid}: centre colour lies on the temperatureToSRGB({c['teff']:.0f} K) hue plus white (residual {res:.3f})")
        check(not errs, f"{tag}: no console errors ({errs[:3]})")
        ctx.close()
    # mocked WebXR: Enter VR visible and asks for immersive-vr with local-floor
    ctx, pg, errs = open_page(br, 1280, 800, XR_MOCK)
    pg.wait_for_timeout(300)
    check(pg.locator("#slVR").is_visible() and pg.locator("#slVRNote").is_hidden(), "mocked XR: Enter VR shown")
    pg.click("#slVR"); pg.wait_for_timeout(300)
    calls = pg.evaluate("window.__xrCalls")
    check(len(calls) == 1 and calls[0]["mode"] == "immersive-vr" and "local-floor" in calls[0]["init"]["optionalFeatures"], f"mocked XR: requestSession immersive-vr with local-floor ({calls})")
    check(pg.locator("#slStatus").is_visible() and "Could not start VR" in pg.inner_text("#slStatus"), "mocked XR: a failed session shows a message")
    check(not errs, f"mocked XR: no console errors ({errs[:3]})")
    pg.screenshot(path=str(OUT / "1280x800-xr-mock.png")); ctx.close()
    # flow by clicks (Leo round 4: the gallery is the only way to pick a preset): click the 1 Sun lane, it flies in and plays from F1
    ctx, pg, errs = open_page(br, 1280, 800, NO_XR, query="manual=1")
    check(pg.locator("[data-act^='mass:']").count() == 0, "no preset buttons beside the gallery")
    for k in range(10): pg.evaluate(f"__stellar.renderAt({1 + k / 20}, 0.05)")
    q = pg.evaluate("""(() => { const S = __stellar, c = S.camera, it = S.lanes.lanes[1].items[0]; S.lanes.root.updateMatrixWorld(true); const v = it.o.g.getWorldPosition(c.position.clone()).project(c); return { x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight }; })()""")
    pg.mouse.move(q["x"], q["y"]); pg.evaluate("__stellar.renderAt(1.6, 0.05)"); check(pg.evaluate("__stellar.lanes.hover") == 1, "hovering the 1 Sun lane picks it out")
    pg.mouse.click(q["x"], q["y"])
    for k in range(60): pg.evaluate(f"__stellar.renderAt({2 + k / 20}, 0.05)")
    check(pg.evaluate("[__stellar.flow.st.screen, __stellar.flow.st.mass, __stellar.flow.stage().id]") == ["stage", "1", "F1"], "a click on the 1 Sun lane flies in and opens its life at F1")
    t0 = pg.evaluate("__stellar.flow.st.t")
    if not pg.evaluate("__stellar.flow.st.playing"): pg.click("[data-act='play']")
    for k in range(40): pg.evaluate(f"__stellar.renderAt({5 + k / 20}, 0.05)")
    check(pg.evaluate("__stellar.flow.st.t") != t0 or pg.evaluate("__stellar.flow.stage().id") != "F1", "it plays on along the timeline")
    pg.click("[data-act='hub']"); pg.evaluate("__stellar.renderAt(8)"); check(pg.evaluate("__stellar.flow.st.screen") == "hub", "All stars goes back to the gallery")
    pg.click("#slCalm"); check(pg.evaluate("__stellar.uni.uBoil.value") == 0, "Calm lines stops the boil")
    check(not errs, f"click flow: no console errors ({errs[:3]})"); ctx.close()
    br.close()

for path in ["study-stellar-life.html", "study-hrdiagram.html", "study-stars.html", "study.html", "stellar-life/data/tracks.json", "stellar-life/data/stages.json", "vendor/three/three.module.min.js", "night-sky/ns-input.js", "night-sky/ui/fonts/inter-latin-var.woff2", "board-return.js", "stellar-life/sl-page-ui.js", "stellar-life/sl.css"]:
    try: code = urllib.request.urlopen(urllib.request.Request(f"{BASE}/{path}", headers={"User-Agent": "Mozilla/5.0 (PopBoard link check)"})).status
    except Exception as e: code = str(e)
    check(code == 200, f"link {path}: {code}")
print("\n".join(notes))
print(json.dumps(counts))
print(f"{len(fails)} failures")
sys.exit(1 if fails else 0)
