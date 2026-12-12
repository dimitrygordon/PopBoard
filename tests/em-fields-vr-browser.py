#!/usr/bin/env python3
"""E&M Fields VR browser check (headless Chrome, SwiftShader).
Serves public/ on a free local port, loads the desktop page (desktop and phone) and the ?xrsim=1 vector bench across
modes, presets, rules, ghost hands, cameras and console tabs. Fails on any console error, page error or failed
request, on horizontal overflow, on clipped panel text, or when the scene goes over budget. Screenshots go to the
folder given as the first argument (default /tmp/ev-vr-shots). The second argument filters scenes by name.
Stops the server when done."""
import json, os, socket, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/ev-vr-shots"
ONLY = sys.argv[2] if len(sys.argv) > 2 else ""
os.makedirs(OUT, exist_ok=True)

def free_port():
    s = socket.socket(); s.bind(("127.0.0.1", 0)); p = s.getsockname()[1]; s.close(); return p

PORT = free_port()
srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1", "--directory", ROOT], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
BASE = "http://127.0.0.1:%d/study-em-fields.html" % PORT
for _ in range(50):
    try:
        socket.create_connection(("127.0.0.1", PORT), timeout=0.2).close(); break
    except OSError:
        time.sleep(0.1)

failures, results = [], []
def fail(msg):
    failures.append(msg); print("FAIL", msg)

XRSIM = [
    ("field-dipole-bench", "mode=field&preset=dipole&vrcam=bench"),
    ("field-three-vectors-top", "mode=field&preset=three&vrvectors=1&vrcam=top"),
    ("field-3d-rules-side", "mode=field&preset=dipole&rules=3d&vrcam=side"),
    ("potential-card-top", "mode=potential&preset=dipole&vrcam=top"),
    ("potential-landscape", "mode=potential&preset=dipole&vrterrain=1&vrcam=bench"),
    ("magnetic-opposite-closeup", "mode=magnetic&preset=opposite&rhr=1&vrcam=closeup"),
    ("magnetic-one-hand", "mode=magnetic&preset=one&rhr=1&vrcam=hand"),
    ("cyclotron-proton-hand", "mode=cyclotron&particle=proton&rhr=1&vrcam=hand&vrframe=20"),
    ("cyclotron-alpha-wrong-hand", "mode=cyclotron&particle=alpha&rhr=wrong&vrcam=bench&vrframe=20"),
    ("cyclotron-electron-blocked", "mode=cyclotron&particle=electron&vrcam=bench"),
    ("selector-proton-top", "mode=selector&particle=proton&vrcam=top&vrframe=200"),
    ("selector-alpha-hand", "mode=selector&particle=alpha&rhr=1&vrcam=hand&vrframe=90"),
    ("sandbox-flat-run-top", "mode=sandbox&vrrun=1&vrframe=240&vrcam=top"),
    ("sandbox-electron-hand", "mode=sandbox&particle=electron&rhr=1&vrrun=1&vrframe=40&vrcam=hand"),
    ("sandbox-3d-helix-side", "mode=sandbox&rules=3d&vrtilt=30&vrrun=1&vrframe=300&vrcam=side&vrpanel=0"),
    ("console-field", "mode=field&vrcam=console&vrtab=field"),
    ("console-potential", "mode=potential&vrcam=console&vrtab=potential"),
    ("console-magnetic", "mode=magnetic&vrcam=console&vrtab=magnetic"),
    ("console-cyclotron", "mode=cyclotron&vrcam=console&vrtab=cyclotron"),
    ("console-selector", "mode=selector&vrcam=console&vrtab=selector"),
    ("console-sandbox-parts", "mode=sandbox&vrcam=console&vrpage=parts"),
    ("console-sandbox-fields", "mode=sandbox&vrcam=console&vrpage=fields"),
    ("console-sandbox-launch-3d", "mode=sandbox&rules=3d&vrcam=console&vrpage=launch"),
    ("console-view", "mode=field&vrcam=console&vrtab=view"),
    ("board-field", "mode=field&preset=three&vrcam=board"),
    ("board-magnetic", "mode=magnetic&preset=parallel&vrcam=board"),
    ("board-sandbox-3d", "mode=sandbox&rules=3d&vrrun=1&vrframe=60&vrcam=board"),
    ("hand-wrong-closeup", "mode=sandbox&particle=electron&rules=3d&rhr=wrong&vrrun=1&vrframe=40&vrcam=hand"),
    ("field-3d-rules-bench", "mode=field&preset=three&rules=3d&vrcam=bench"),
    ("magnetic-3d-bench", "mode=magnetic&preset=opposite&rhr=1&vrcam=bench"),
    ("fallback", "mode=field&preset=three&vrcam=bench&vrforceMs=25"),
]

def attach(page, bag):
    # third-party hosts (the shared corners script asks a public weather API) are out of scope; our own origin is not
    own = lambda u: u.startswith("http://127.0.0.1:%d/" % PORT)
    page.on("console", lambda m: bag.append("console." + m.type + ": " + m.text) if m.type == "error" and "ERR_CONNECTION" not in m.text else None)
    page.on("pageerror", lambda e: bag.append("pageerror: " + str(e)))
    page.on("requestfailed", lambda r: bag.append("requestfailed: " + r.url + " " + str(r.failure)) if own(r.url) else None)
    page.on("response", lambda r: bag.append("http %d: %s" % (r.status, r.url)) if r.status >= 400 else None)

READY = "() => window.__emfieldsVR && window.__emfieldsVR.sceneStats() && window.__emfieldsVR.sceneStats().calls > 0"
try:
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True, args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        # ---------- 2D desktop and phone (no VR code loaded, #vrBtn hidden, desktop flows unchanged) ----------
        for name, vp, mobile in [("desktop", {"width": 1280, "height": 800}, False), ("mobile", {"width": 390, "height": 844}, True)]:
            if ONLY and ONLY != name: continue
            for m in ["field", "magnetic", "cyclotron", "selector", "sandbox"]:
                ctx = b.new_context(viewport=vp, is_mobile=mobile, has_touch=mobile, device_scale_factor=1)
                page = ctx.new_page(); bag = []; attach(page, bag)
                page.goto(BASE + "?mode=" + m, wait_until="networkidle"); page.wait_for_timeout(600)
                info = page.evaluate("""() => ({ vrHidden: document.getElementById('vrBtn').hidden, overflow: document.documentElement.scrollWidth > innerWidth + 1,
                  read: document.querySelector('section.panel:not([hidden]) [data-read]').textContent, hasHook: !!(window.__emfields && window.__emfields.core),
                  vrLoaded: performance.getEntriesByType('resource').some(e => /ev-vr|ev-scene|three[.]module/.test(e.name)) })""")
                if m == "field":
                    flow = page.evaluate("""() => { document.querySelector('[data-panel=field] [data-add="1"]').click(); document.querySelector('[data-panel=field] [data-flip]').click();
                      return { n: window.__emfields.state.charges.length, lastQ: window.__emfields.state.charges.at(-1).q, read: document.querySelector('[data-panel=field] [data-read]').textContent.split('\\n').length } }""")
                    if flow["n"] != 3 or flow["lastQ"] >= 0: fail(name + ": desktop add/flip flow " + json.dumps(flow))
                if m == "sandbox":
                    flow = page.evaluate("""async () => { document.querySelector('[data-panel=sandbox] [data-run]').click(); await new Promise(r => setTimeout(r, 900));
                      const b = window.__emfields.state.box; return { trail: b.trail.length, running: b.running, status: b.status } }""")
                    if flow["trail"] < 5: fail(name + ": desktop sandbox did not run " + json.dumps(flow))
                page.screenshot(path=os.path.join(OUT, "desktop-2d-%s-%s.png" % (name, m)))
                if bag: fail("%s %s errors: %s" % (name, m, bag))
                if not info["vrHidden"]: fail(name + ": #vrBtn visible without WebXR")
                if info["overflow"]: fail(name + " " + m + ": horizontal overflow")
                if info["vrLoaded"]: fail(name + ": VR code or three.js loaded on the desktop page")
                if not info["read"].strip(): fail(name + " " + m + ": empty readout")
                results.append((name, m, info["read"].split("\n")[0])); ctx.close()
        # ---------- ?xrsim=1 ----------
        for name, qs in XRSIM:
            if ONLY and ONLY not in name: continue
            ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
            page = ctx.new_page(); bag = []; attach(page, bag)
            page.goto(BASE + "?xrsim=1&" + qs, wait_until="networkidle")
            page.wait_for_function(READY, timeout=30000)
            if "fallback" in name: page.wait_for_function("() => window.__emfieldsVR.sceneStats().fallback", timeout=40000)
            page.wait_for_timeout(700)
            s = page.evaluate("() => { const h = window.__emfieldsVR; h.renderNow(); return { stats: h.sceneStats(), btn: !document.getElementById('vrBtn').hidden, rhr: h.rhr(), cyc: h.st.cyc.part, sel: h.st.selr.part, read: h.readouts() } }")
            page.screenshot(path=os.path.join(OUT, "xrsim-%s.png" % name))
            st = s["stats"]
            if bag: fail("%s errors: %s" % (name, bag))
            if not s["btn"]: fail(name + ": #vrBtn hidden in xrsim")
            if st["calls"] > 90: fail("%s: %d draw calls" % (name, st["calls"]))
            if st["triangles"] > 100000: fail("%s: %d triangles" % (name, st["triangles"]))
            if st["ribbonVertices"] > 8000: fail("%s: %d ribbon vertices" % (name, st["ribbonVertices"]))
            if st["arrows"] > 600: fail("%s: %d arrows" % (name, st["arrows"]))
            for k in ("console", "board"):
                if st.get(k) and st[k]["clipped"]: fail("%s: clipped %s text %s" % (name, k, st[k]["clipped"]))
            if st.get("apronClipped"): fail("%s: clipped knob labels %s" % (name, st["apronClipped"]))
            if "electron-blocked" in name and (s["cyc"] != "proton" or s["sel"] != "proton"): fail(name + ": electron reached Circles or Selector")
            if "fallback" in name and not st["fallback"]: fail(name + ": fallback ladder did not engage")
            a = page.evaluate("() => window.__emfieldsVR.audit()")
            for sp in a["sprites"]:
                if not sp["visible"]: continue
                pill = sp["text"] in ("v", "B", "F", "I")
                if sp["h"] < (0.045 if pill else 0.036) - 1e-9: fail("%s: label %r is %.3f m tall" % (name, sp["text"], sp["h"]))
                if sp["px"] < 56: fail("%s: label %r is %s px" % (name, sp["text"], sp["px"]))
            if a["consoleBottom"] < 0.95: fail("%s: console bottom %.3f m" % (name, a["consoleBottom"]))
            if a["consoleX"] < 1.12: fail("%s: console x %.2f" % (name, a["consoleX"]))
            if a["wrongSep"] is not None and a["wrongSep"] < 0.35: fail("%s: wrong hand only %.2f m away" % (name, a["wrongSep"]))
            if a["upperOpacity"] > 0.15 or a["coilUpperOpacity"] > 0.15: fail("%s: upper pole cutaway too opaque %s %s" % (name, a["upperOpacity"], a["coilUpperOpacity"]))
            if a["hudShown"]: fail(name + ": desktop header still shown in the preview")
            if a["scaleXNegative"]: fail(name + ": a hand is mirrored")
            if a["floor"] != a["bg"]: fail("%s: floor %06x vs backdrop %06x" % (name, a["floor"], a["bg"]))
            ex = page.evaluate("() => { const b = document.querySelector('.ev-vrbar button'), c = getComputedStyle(b); return [c.borderTopColor, c.backgroundColor] }")
            if ex[0] != "rgb(184, 115, 51)" or ex[1] != "rgb(13, 15, 19)": fail("%s: Exit preview not copper-on-dark: %s" % (name, ex))
            r = s["rhr"]
            if r and r.get("kind") == "particle" and r["visible"]:
                if r["rightScaleX"] < 0 or r["leftScaleX"] < 0 or r["rightDet"] <= 0 or (r["leftVisible"] and r["leftDet"] <= 0): fail(name + ": mirrored hand " + json.dumps(r))
            if "electron-hand" in name and not (r and r["electronTag"]): fail(name + ": electron rule tag missing")
            results.append((name, {k: st[k] for k in ("calls", "triangles", "geometries", "textures", "ribbonVertices", "arrows", "fallback", "handTris")}, s["read"].split("\n")[0]))
            ctx.close()
        # ---------- interaction, rules switch, exit and re-entry leak check, state parity ----------
        if not ONLY or ONLY == "interact":
            ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
            page = ctx.new_page(); bag = []; attach(page, bag)
            page.goto(BASE + "?xrsim=1&mode=field&preset=dipole&vrcam=console", wait_until="networkidle")
            page.wait_for_function(READY, timeout=30000); page.wait_for_timeout(400)
            r = page.evaluate("""async () => {
              const h = window.__emfieldsVR, out = {}, wait = (ms) => new Promise(r => setTimeout(r, ms)), st = h.st;
              const center = (id) => { const it = h.items().find(i => i.id === id); return it && [it.rect.x + it.rect.w / 2, it.rect.y + it.rect.h / 2]; };
              await wait(150);
              // console: add a + charge, hover highlight repaints at once
              h.hitConsole(...center('add:1')); out.n = st.charges.length;
              h.hover('flip'); h.renderNow(); out.hover = h.sceneStats().hover;
              // slider stepper and the desktop string
              const q0 = st.test.q; h.hitConsole(...center('step:testCharge:1')); out.qStep = st.test.q > q0;
              // grab charge 0 and drag 3 cm (sim) right, then drag it off the bench into the bin
              const p0 = h.worldOf('charge:0'), x0 = st.charges[0].x;
              h.injectHands([{ i: 0, pos: p0, grab: true }, { i: 0, pos: [p0[0] + 0.0876, p0[1], p0[2]], grab: true }]);
              out.dragDx = st.charges[0].x - x0;
              h.injectHands([{ i: 0, pos: [p0[0] + 0.0876, p0[1], p0[2]], grab: false }]);
              const n1 = st.charges.length, p1 = h.worldOf('charge:0');
              h.injectHands([{ i: 0, pos: p1, grab: true }, { i: 0, pos: [p1[0], p1[1], p1[2] + 0.6], grab: true }, { i: 0, pos: [p1[0], p1[1], p1[2] + 0.6], grab: false }]);
              out.binRemoved = n1 - st.charges.length;
              // limits: 8 charges max
              for (let k = 0; k < 12; k++) h.hitConsole(...center('add:-1'));
              out.max = st.charges.length;
              // knob twist on the test-charge knob: +90 degrees of roll = 200 * 90/270 = 67 steps
              h.renderNow(); await wait(60);
              const kp = h.worldOf('knob:1'), s0 = h.core.sliderStep('testCharge');
              h.injectHands([{ i: 1, pos: kp, grab: true, roll: 0 }, { i: 1, pos: kp, grab: true, roll: Math.PI / 4 }, { i: 1, pos: kp, grab: true, roll: Math.PI / 2 }, { i: 1, pos: kp, grab: false }]);
              out.knob = [s0, h.core.sliderStep('testCharge')];
              // tabs through the shared core, the desktop hook sees the same state object
              h.hitConsole(...center('tab:sandbox')); h.renderNow(); await wait(130); h.renderNow();
              out.mode = st.mode; out.same = window.__emfields.state === st;
              h.hitConsole(...center('run')); await wait(500); h.renderNow(); out.trail = st.box.trail.length;
              // switching rules mid-run resets safely
              h.hitConsole(...center('tab:view')); h.renderNow(); await wait(130); h.renderNow();
              h.hitConsole(...center('rules:3d')); out.rules = h.core.rules; out.afterSwitch = { running: st.box.running, trail: st.box.trail.length, vz: st.box.p.vz };
              h.hitConsole(...center('rhr')); h.renderNow();
              // board pages
              h.renderNow(); await wait(200); h.renderNow();
              const bi = h.boardItems().find(i => i.id === 'board:note'); h.hitBoard(bi.rect.x + 10, bi.rect.y + 10); h.renderNow(); await wait(200); h.renderNow();
              out.note = h.boardItems().filter(i => i.kind === 'line').map(i => i.text).join(' ').slice(0, 80);
              // exit and re-enter 5 times: no growth in GPU objects
              await wait(200); h.renderNow(); const g0 = h.sceneStats(); const counts = [];
              for (let k = 0; k < 5; k++) { h.exit(); await wait(60); h.enterSim(); await wait(250); h.renderNow(); const s = h.sceneStats(); counts.push([s.geometries, s.textures, s.owned]); }
              out.leak = counts; out.g0 = [g0.geometries, g0.textures, g0.owned];
              h.exit(); await wait(80);
              out.hash = location.hash.startsWith('#ev=');
              out.desktopMode = document.querySelector('.toolbar .tool[aria-pressed=true]')?.dataset.show;
              return out; }""")
            page.screenshot(path=os.path.join(OUT, "xrsim-interact-after-exit.png"))
            print("INTERACT", json.dumps(r))
            if bag: fail("interact errors: %s" % bag)
            if r["n"] != 3: fail("console add")
            if r["hover"] != "flip": fail("hover")
            if not r["qStep"]: fail("slider step")
            if abs(r["dragDx"] - 0.03) > 0.002: fail("drag mapping %s" % r["dragDx"])
            if r["binRemoved"] != 1: fail("bin removal")
            if r["max"] != 8: fail("charge limit %s" % r["max"])
            if r["knob"][1] - r["knob"][0] != 67: fail("knob twist %s" % r["knob"])
            if r["mode"] != "sandbox" or not r["same"]: fail("tab or shared state")
            if r["trail"] < 3: fail("sandbox run in VR")
            if r["rules"] != "3d" or r["afterSwitch"]["running"] or r["afterSwitch"]["trail"] != 1 or r["afterSwitch"]["vz"] is None: fail("rules switch %s" % r["afterSwitch"])
            if "magnetic force" not in r["note"]: fail("board note page: " + r["note"])
            if len(set(map(tuple, r["leak"] + [r["g0"]]))) != 1: fail("leak across re-entry: %s %s" % (r["g0"], r["leak"]))
            if not r["hash"]: fail("share hash not written on exit")
            if r["desktopMode"] != "sandbox": fail("desktop did not follow VR mode")
            ctx.close()
            # the screen version continues from the hash
            ctx = b.new_context(viewport={"width": 1280, "height": 800}, device_scale_factor=1)
            page = ctx.new_page(); bag = []; attach(page, bag)
            page.goto(BASE + "?mode=field#ev=" + "%7B%22v%22%3A1%2C%22mode%22%3A%22magnetic%22%2C%22wires%22%3A%5B%7B%22x%22%3A0.02%2C%22y%22%3A0%2C%22I%22%3A-7%7D%5D%7D", wait_until="networkidle")
            page.wait_for_timeout(400)
            hs = page.evaluate("() => ({ mode: window.__emfields.state.mode, wires: window.__emfields.state.wires })")
            if hs["mode"] != "magnetic" or len(hs["wires"]) != 1 or hs["wires"][0]["I"] != -7: fail("hash restore %s" % hs)
            if bag: fail("hash errors: %s" % bag)
            ctx.close()
        b.close()
finally:
    srv.terminate(); srv.wait(5)

for row in results: print("OK", json.dumps(row, ensure_ascii=False))
print("FAILURES", len(failures))
sys.exit(1 if failures else 0)
