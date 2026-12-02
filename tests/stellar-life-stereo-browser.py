"""Stellar Life Cycle VR: the glow shell, cutaway and quill gates must stay centred on the star in BOTH eyes.
A headset draws an ArrayCamera (one camera per eye) from a head camera whose view matrix is one frame old, so a star centre
turned into view space once per frame on the CPU lands about half an eye separation off the star in each eye and leaves a
dark star-sized circle beside every star. This renders the Sun and a 15 Sun main-sequence star through two eye cameras (headless
Chromium, software GL) and checks the glow just outside the limb is the same on the left and right of the star.
Usage: python3 stellar-life-stereo-browser.py [base_url] (default http://localhost:8765)."""
import sys, math, io
from playwright.sync_api import sync_playwright
from PIL import Image

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8765"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"]
CHROME = "/usr/bin/google-chrome"
IPD = 0.08   # world units; far bigger than a real IPD against the framed star so the old fault is unmistakable
fails = []
def check(ok, msg):
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok: fails.append(msg)

PATCH = """async (ipd) => { const T = await import('/vendor/three/three.module.min.js'); const R = window.__stellar.renderer, orig = R.render.bind(R); window.__eyes = null;
 R.render = function (scene, cam) {
  if (!cam || !cam.isPerspectiveCamera || cam.isArrayCamera) return orig(scene, cam);
  const sz = R.getSize(new T.Vector2()), hw = sz.x / 2; cam.updateMatrixWorld();
  const subs = [-1, 1].map((s, i) => { const c = new T.PerspectiveCamera(cam.fov, hw / sz.y, cam.near, cam.far); c.matrixWorld.copy(cam.matrixWorld); c.matrixWorld.multiply(new T.Matrix4().makeTranslation(s * ipd / 2, 0, 0)); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.viewport = new T.Vector4(i * hw, 0, hw, sz.y); c.updateProjectionMatrix(); return c; });
  window.__eyes = subs;
  const ac = new T.ArrayCamera(subs); ac.matrixWorld.copy(cam.matrixWorld); ac.matrixWorldInverse.copy(cam.matrixWorldInverse); ac.matrixWorldAutoUpdate = false; ac.projectionMatrix.copy(subs[0].projectionMatrix);
  return orig(scene, ac); }; }"""
# the star's centre and limb in the left eye's pixels (CSS px == canvas px at dpr 1)
GEOM = """() => { const S = window.__stellar, e = window.__eyes[0], st = S.life.star; st.updateMatrixWorld(true);
  const c = st.getWorldPosition(new e.position.constructor()), rw = st.getWorldScale(new e.position.constructor()).x;
  const right = new e.position.constructor(1, 0, 0).applyQuaternion(e.quaternion || S.camera.quaternion);
  const vp = (v) => { const p = v.clone().project(e); return [(p.x + 1) / 2 * e.viewport.z + e.viewport.x, (1 - p.y) / 2 * e.viewport.w]; };
  const a = vp(c), b = vp(c.clone().addScaledVector(new e.position.constructor(1, 0, 0).applyQuaternion(S.camera.quaternion), rw)); return { cx: a[0], cy: a[1], r: Math.hypot(b[0] - a[0], b[1] - a[1]) }; }"""

def lum(im, x, y):
    r, g, b = im.getpixel((int(x), int(y)))[:3]; return 0.2126 * r + 0.7152 * g + 0.0722 * b

def ring(im, g, side):
    """Mean luminance just outside the limb (1.04 to 1.14 R), 0 to 28 degrees above the horizontal, on one side of the star."""
    v = []
    for k in range(9):
        a = math.radians(3 + k * 3.0)
        for rr in (1.04, 1.09, 1.14):
            x = g["cx"] + side * math.cos(a) * rr * g["r"]; y = g["cy"] - math.sin(a) * rr * g["r"]
            if 0 <= x < im.width / 2 and 0 <= y < im.height: v.append(lum(im, x, y))
    return sum(v) / len(v) if v else None

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, args=ARGS)
    ctx = br.new_context(viewport={"width": 1600, "height": 800}, device_scale_factor=1); pg = ctx.new_page(); errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto(f"{BASE}/study-stellar-life.html?manual=1&shot=1"); pg.wait_for_function("window.__stellar && window.__stellar.flow", timeout=40000)
    pg.evaluate(PATCH, IPD)
    # Dec 2026: the locked Star scale makes the 15 Sun red supergiant (H2) a looming horizon with no round limb to sample, so the
    # second star is the 15 Sun main-sequence star (H1), which is still framed whole
    for mass, sid, t, label in [("1", "S1", 1.0, "the Sun"), ("15", "H1", 0.2, "a 15 Sun main-sequence star")]:
        pg.evaluate(f"__stellar.goto('{mass}', '{sid}', {t})")
        for k in range(4): pg.evaluate(f"__stellar.renderAt({3 + k / 20})")
        g = pg.evaluate(GEOM); im = Image.open(io.BytesIO(pg.screenshot())).convert("RGB")
        l, r = ring(im, g, -1), ring(im, g, 1)
        check(l is not None and r is not None and r > 0, f"{label}: the limb ring was sampled in the left eye (centre {g['cx']:.0f},{g['cy']:.0f} r {g['r']:.0f} px)")
        if l is not None and r:
            check(0.86 <= l / r <= 1.16, f"{label}: the glow just outside the limb matches on both sides in the left eye (left {l:.1f}, right {r:.1f}, ratio {l / r:.2f})")
    check(not errs, f"no page errors ({errs[:3]})")
    br.close()
print(f"{len(fails)} failures"); sys.exit(1 if fails else 0)
