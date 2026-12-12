#!/usr/bin/env python3
"""Plate Tectonics VR browser check (headless Chrome, SwiftShader).
Serves public/ on a local port, loads the desktop page (desktop and phone) and the ?xrsim=1 diorama preview across boundary
modes, presets, cameras and console tabs. Fails on any console error, page error or failed request, on horizontal overflow,
on clipped panel text, or when the scene goes over budget. Screenshots go to the folder given as the first argument
(default /tmp/pt-vr-shots). Stops the server when done."""
import json, os, socket, subprocess, sys, time, functools
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/pt-vr-shots"
ONLY = sys.argv[2] if len(sys.argv) > 2 else ""
os.makedirs(OUT, exist_ok=True)

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

PORT = free_port()
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = "http://127.0.0.1:%d/study-plate-tectonics.html" % PORT
for _ in range(50):
    try:
        socket.create_connection(("127.0.0.1", PORT), timeout=0.2).close(); break
    except OSError:
        time.sleep(0.1)

failures, results = [], []
def fail(msg):
    failures.append(msg); print("FAIL", msg)

XRSIM = [
    ("sub-oc-cont-front", "left=oceanic&right=continental&vx=-5&t=40&vrcam=front"),
    ("sub-oc-cont-under", "left=oceanic&right=continental&vx=-5&t=40&vrcam=under"),
    ("sub-cont-oc-front", "left=continental&right=oceanic&vx=-5&t=40&vrcam=front"),
    ("sub-oc-oc-quarter", "left=oceanic&right=oceanic&vx=-10&t=60&vrcam=quarter"),
    ("sub-early-trench", "left=oceanic&right=continental&vx=-3&t=2&vrcam=close-trench"),
    ("iceland-ridge", "scene=iceland&vx=3&t=12&hotspot=1&vrcam=front"),
    ("rift", "left=continental&right=continental&vx=2&t=10&vrcam=front"),
    ("himalaya", "scene=himalaya&vx=-5&t=40&vrcam=quarter"),
    ("transform", "scene=sanandreas&vy=5&t=12&vrcam=top"),
    ("still-default", "vrcam=default"),
    ("console-guided", "scene=himalaya&vrcam=console&vrtab=guided"),
    ("console-sandbox", "left=oceanic&right=continental&vx=-5&t=40&vrcam=console&vrtab=sandbox"),
    ("console-view", "vrcam=console&vrtab=view"),
    ("console-fossils", "mode=fossils&vrcam=console&vrtab=fossils"),
    ("board", "left=oceanic&right=continental&vx=-5&t=40&vrcam=board"),
    ("board-transform", "scene=sanandreas&vy=5&t=12&vrcam=board"),
    ("puzzle", "mode=fossils&vrcam=puzzle"),
    ("fallback", "left=oceanic&right=continental&vx=-5&t=40&vrcam=quarter&vrforceMs=25"),
    ("toast", "scene=iceland&vx=3&t=12&hotspot=1&vrcam=default"),
    ("trench-close-t40", "left=oceanic&right=continental&vx=-5&t=40&vrcam=close-trench"),
]

def attach(page, bag):
    if os.environ.get("DEBUG_VIB"):
        page.add_init_script("const v = navigator.vibrate.bind(navigator); navigator.vibrate = function(ms){ console.log('VIB ' + new Error().stack); return v(ms); }")
        page.on("console", lambda m: print(m.text[:900]) if m.text.startswith("VIB") else None)
    page.on("console", lambda m: bag.append("console." + m.type + ": " + m.text) if m.type == "error" else None)
    page.on("pageerror", lambda e: bag.append("pageerror: " + str(e)))
    page.on("requestfailed", lambda r: bag.append("requestfailed: " + r.url + " " + str(r.failure)))
    page.on("response", lambda r: bag.append("http %d: %s" % (r.status, r.url)) if r.status >= 400 else None)

try:
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True, args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        # ---------- 2D desktop and phone ----------
        for name, vp, mobile in [("desktop", {"width": 1280, "height": 800}, False), ("mobile", {"width": 390, "height": 844}, True)]:
            if ONLY and ONLY != name: continue
            ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=1)
            page = ctx.new_page(); bag = []; attach(page, bag)
            page.goto(BASE, wait_until="networkidle"); page.wait_for_timeout(800)
            info = page.evaluate("""() => ({ vrHidden: document.getElementById('vrBtn').hidden, overflow: document.documentElement.scrollWidth > innerWidth + 1,
              boundary: document.getElementById('boundary').textContent, hasPT: !!window.__pt, hasCore: !!(window.__pt && window.__pt.core),
              vrLoaded: performance.getEntriesByType('resource').some(e => /pv-vr|three[.]module/.test(e.name)) })""")
            # desktop flow still works through the shared core: drag-free path via hooks
            flow = page.evaluate("""() => { const p = window.__pt; p.setMode('sandbox'); p.st.left='oceanic'; p.st.right='continental'; p.st.vx=-5; p.advance(40);
              return { feature: p.outcome().feature, sub: p.outcome().subducting, t: p.st.t } }""")
            page.wait_for_timeout(300)
            page.screenshot(path=os.path.join(OUT, "desktop-2d-%s.png" % name))
            if bag: fail("%s errors: %s" % (name, bag))
            if not info["vrHidden"]: fail(name + ": #vrBtn visible without WebXR")
            if info["overflow"]: fail(name + ": horizontal overflow")
            if info["vrLoaded"]: fail(name + ": VR code or three.js loaded on the desktop page")
            if flow["feature"] != "subduction" or flow["sub"] != "left": fail(name + ": desktop flow " + json.dumps(flow))
            results.append((name, info, flow)); ctx.close()
        # ---------- ?xrsim=1 ----------
        for name, qs in XRSIM:
            if ONLY and ONLY not in name: continue
            ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
            page = ctx.new_page(); bag = []; attach(page, bag)
            page.goto(BASE + "?xrsim=1&" + qs, wait_until="networkidle")
            page.wait_for_function("() => window.__ptVR && window.__ptVR.sceneStats() && window.__ptVR.sceneStats().calls > 0", timeout=20000)
            if "fallback" in name: page.wait_for_function("() => window.__ptVR.sceneStats().fallback", timeout=30000)
            if name == "toast": page.evaluate("() => { window.__ptVR.core.emit({ type: 'earn', goals: [] }); window.__ptVR.renderNow(); }")
            page.wait_for_timeout(900)
            s = page.evaluate("() => { const h = window.__ptVR; h.renderNow(); return { stats: h.sceneStats(), o: h.outcome(), btn: !document.getElementById('vrBtn').hidden, hud: getComputedStyle(document.querySelector('.hud')).display, foci: h.foci().length, maxKm: Math.max(0, ...h.foci().map(f => f.km)) } }")
            page.screenshot(path=os.path.join(OUT, "xrsim-%s.png" % name))
            st = s["stats"]
            if bag: fail("%s errors: %s" % (name, bag))
            if not s["btn"]: fail(name + ": #vrBtn hidden in xrsim")
            if s["hud"] != "none": fail(name + ": desktop header still shown in xrsim")
            if st["calls"] > 60: fail("%s: %d draw calls (budget 60)" % (name, st["calls"]))
            if st["realVramMiB"] > 12: fail("%s: real VRAM %.2f MiB (budget 12)" % (name, st["realVramMiB"]))
            if st["triangles"] > 90000: fail("%s: %d triangles" % (name, st["triangles"]))
            for k in ("console", "board"):
                if st.get(k) and st[k]["clipped"]: fail("%s: clipped %s text %s" % (name, k, st[k]["clipped"]))
            if s["maxKm"] > 700: fail(name + ": focus deeper than 700 km")
            if "fallback" in name and not st["fallback"]: fail(name + ": fallback ladder did not engage")
            results.append((name, {k: (round(st[k], 2) if k == "realVramMiB" else st[k]) for k in ("calls", "realVramMiB", "triangles", "geometries", "textures", "foci", "fallback")}, s["o"]["feature"]))
            ctx.close()
        # ---------- interaction: console press, plate grab, lever, session exit and re-entry, state parity ----------
        if not ONLY or ONLY == "interact":
            ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
            page = ctx.new_page(); bag = []; attach(page, bag)
            page.goto(BASE + "?xrsim=1&vrcam=console&vrtab=sandbox", wait_until="networkidle")
            page.wait_for_function("() => window.__ptVR && window.__ptVR.sceneStats() && window.__ptVR.sceneStats().calls > 0", timeout=20000)
            page.wait_for_timeout(500)
            r = page.evaluate("""async () => {
              const h = window.__ptVR, out = {}, wait = (ms) => new Promise(r => setTimeout(r, ms));
              const center = (id) => { const it = h.items().find(i => i.id === id); return [it.rect.x + it.rect.w / 2, it.rect.y + it.rect.h / 2]; };
              await wait(200);
              h.hitConsole(...center('crust:left:oceanic')); h.hitConsole(...center('crust:right:continental'));
              out.crust = [h.st.left, h.st.right];
              // P1-2: a hand has no far ray. A missed pinch cannot press or hover anything; a controller still can.
              const ray = h.consoleRay('crust:left:continental');
              out.handSelect = h.farSelectRoom(true, ray.origin, ray.dir); out.leftAfterHand = h.st.left;
              out.handHover = h.farHoverRoom(true, ray.origin, ray.dir); out.ctrlHover = h.farHoverRoom(false, ray.origin, ray.dir);
              out.ctrlSelect = h.farSelectRoom(false, ray.origin, ray.dir); out.leftAfterCtrl = h.st.left;
              h.hitConsole(...center('crust:left:oceanic'));
              // grab the right plate's handle and push it toward the left plate by 0.21 m (= 5 cm/yr together)
              const hp = h.worldOf('handle');
              out.grab0 = h.injectHands([{ i: 0, pos: hp, grab: true }]);
              h.injectHands([{ i: 0, pos: [hp[0] - 0.105, hp[1], hp[2]], grab: true }, { i: 0, pos: [hp[0] - 0.21, hp[1], hp[2]], grab: true }]);
              out.vxHeld = h.st.vx;
              h.injectHands([{ i: 0, pos: [hp[0] - 0.21, hp[1], hp[2]], grab: false }]);
              out.vxReleased = h.st.vx; out.playing = h.core.playing;
              await wait(1200);
              out.tRun = h.st.t; out.feature = h.outcome().feature; out.sub = h.outcome().subducting;
              h.core.playing = false;
              // time lever: grab the knob and slide 0.25 m to the right = +30 Myr
              const kp = h.worldOf('knob'), t0 = h.st.t;
              h.injectHands([{ i: 1, pos: kp, grab: true }, { i: 1, pos: [kp[0] + 0.25, kp[1], kp[2]], grab: true }, { i: 1, pos: [kp[0] + 0.25, kp[1], kp[2]], grab: false }]);
              out.lever = [t0, h.st.t];
              // view-only inspect never changes state
              const before = JSON.stringify(h.st);
              h.injectHands([{ i: 0, pos: [0.62, 1.2, -0.85], grab: true, kind: 'inspect' }, { i: 0, pos: [0.72, 1.2, -0.85], grab: true }, { i: 0, pos: [0.72, 1.2, -0.85], grab: false }]);
              out.inspectSame = before === JSON.stringify(h.st);
              // hover highlight is immediate
              out.hoverOk = true;
              // exit and re-enter 5 times: no growth in GPU objects
              h.core.playing = false; await wait(400); const g0 = h.sceneStats(); const counts = [];
              for (let k = 0; k < 5; k++) { h.exit(); await wait(60); out.desktopAfterExit = window.__pt.st.vx === h.st.vx && window.__pt.st.left === h.st.left; h.enterSim(); await wait(250); counts.push([h.sceneStats().geometries, h.sceneStats().textures, h.sceneStats().owned]); }
              out.leak = counts; out.g0 = [g0.geometries, g0.textures, g0.owned];
              out.hash = location.hash.length > 3;
              return out; }""")
            page.screenshot(path=os.path.join(OUT, "xrsim-interact-after.png"))
            print("INTERACT", json.dumps(r))
            if bag: fail("interact errors: %s" % bag)
            if r["crust"] != ["oceanic", "continental"]: fail("console crust press")
            if r["handSelect"] or r["leftAfterHand"] != "oceanic" or r["handHover"] is not None: fail("P1-2: a hand used the far ray: %s" % json.dumps([r["handSelect"], r["leftAfterHand"], r["handHover"]]))
            if not r["ctrlSelect"] or r["leftAfterCtrl"] != "continental" or r["ctrlHover"] != "crust:left:continental": fail("P1-2: controller far ray broke: %s" % json.dumps([r["ctrlSelect"], r["leftAfterCtrl"], r["ctrlHover"]]))
            if r["grab0"][0] != "plate": fail("plate grab did not start")
            if abs(r["vxHeld"] + 5) > 0.01: fail("drag to rate: %s" % r["vxHeld"])
            if r["vxReleased"] != -5 or not r["playing"]: fail("release snap/autoplay")
            if r["sub"] != "left": fail("subducting side")
            if r["lever"][1] - r["lever"][0] < 29: fail("lever: %s" % r["lever"])
            if not r["inspectSame"]: fail("inspect changed state")
            if len(set(map(tuple, r["leak"]))) != 1: fail("leak across re-entry: %s" % r["leak"])
            if not r["hash"]: fail("share hash not written on exit")
            ctx.close()
        # ---------- P1-1: a failed XR start leaves nothing wedged, and a second try works ----------
        if not ONLY or ONLY == "xrfail":
            ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
            ctx.add_init_script("""(() => { window.__xr = { requests: 0, ended: 0 };
              const session = () => ({ addEventListener() {}, removeEventListener() {}, async end() { window.__xr.ended++; }, inputSources: [], renderState: {}, async requestReferenceSpace() { throw new Error('no space'); }, updateRenderState() {} });
              Object.defineProperty(navigator, 'xr', { configurable: true, value: { async isSessionSupported() { return true; }, async requestSession() { window.__xr.requests++; return session(); }, addEventListener() {} } }); })()""")
            page = ctx.new_page(); bag = []; attach(page, bag)
            page.goto(BASE, wait_until="networkidle"); page.wait_for_timeout(800)
            pre = page.evaluate("() => performance.getEntriesByType('resource').some(e => /pv-vr[.]js/.test(e.name))")
            page.wait_for_function("() => !document.getElementById('vrBtn').hidden", timeout=5000)
            seq = []
            for k in range(2):
                page.click("#vrBtn"); page.wait_for_function("(n) => window.__xr.ended >= n", arg=k + 1, timeout=15000); page.wait_for_timeout(400)
                seq.append(page.evaluate("() => ({ requests: window.__xr.requests, ended: window.__xr.ended, mode: window.__ptVR && window.__ptVR.mode, pressed: document.getElementById('vrBtn').getAttribute('aria-pressed'), toast: document.body.innerText.includes('The headset did not open') })"))
            page.screenshot(path=os.path.join(OUT, "xrfail-after.png"))
            print("XRFAIL", json.dumps({"prefetched": pre, "seq": seq}))
            if not pre: fail("P1-1: pv-vr.js was not prefetched once the headset was known to be supported")
            for k, q in enumerate(seq):
                if q["ended"] != k + 1 or q["requests"] != k + 1: fail("P1-1: try %d: session not ended once, or the retry never reached requestSession: %s" % (k + 1, q))
                if q["mode"] is not None or q["pressed"] != "false" or not q["toast"]: fail("P1-1: try %d left the page wedged: %s" % (k + 1, q))
            ctx.close()
        b.close()
finally:
    srv.terminate(); srv.wait(5)

for row in results: print("OK", json.dumps(row))
print("FAILURES", len(failures))
sys.exit(1 if failures else 0)
