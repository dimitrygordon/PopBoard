"""Stellar Life Cycle VR (Dec 2026, Dimitry on the Quest): picking a star must hide the whole star-selection gallery.
A lane starts its life part-way through its 1.25 s fly-in (SHELF.playAt 0.8 s); the shelf used to be latched visible at that switch
and, once the fly-in ended, the full gallery came back drawn over the running star (headset and desktop). This picks lanes the way a
student does (lanes.play, as a trigger or click on a lane), runs the frames, and checks the shelf is hidden for the whole life and
shows again on "All stars". Optional: SL_SHOT=<dir> saves headset-sim stills of the gallery and of a picked star.
Run with a static server on public/: python3 -m http.server 8799 --bind 127.0.0.1, then python3 tests/stellar-life-vr-hub-browser.py"""
import os, sys
from playwright.sync_api import sync_playwright

BASE = os.environ.get("SL_BASE", "http://127.0.0.1:8799") + "/study-stellar-life.html?manual=1&shot=1"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"]
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
SHOT = os.environ.get("SL_SHOT")
fails = []
def check(ok, msg):
    print(("PASS " if ok else "FAIL ") + msg)
    if not ok: fails.append(msg)

STATE = """() => { const S = window.__stellar, hub = S.lanes.root.parent; let shown = 0; hub.traverseVisible((o) => { if (o.isMesh || o.isSprite || o.isLine) shown++; });
  return { screen: S.flow.st.screen, hub: hub.visible, fly: S.lanes.flying, scene: S.info().scene, shown: hub.visible ? shown : 0, pose: S.panel.pose, panel: S.panel.mesh.visible }; }"""

with sync_playwright() as p:
    br = p.chromium.launch(executable_path=CHROME, args=ARGS)
    for mode, q in [("headset", "&xrsim=1"), ("desktop", "")]:
        pg = br.new_page(viewport={"width": 1280, "height": 800}); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(BASE + q); pg.wait_for_function("window.__stellar && window.__stellar.flow", timeout=40000)
        clock = [0.0]
        def run(n, dt=1 / 72):
            for _ in range(n): clock[0] += dt; pg.evaluate(f"__stellar.renderAt({clock[0]}, {dt})")
        run(6)
        s = pg.evaluate(STATE); check(s["hub"] and s["screen"] == "hub", f"{mode}: the gallery shows before a pick ({s})")
        if SHOT and mode == "headset": pg.screenshot(path=os.path.join(SHOT, "1-gallery-before-pick.jpg"), type="jpeg", quality=80)
        for lane in ([1, 3] if mode == "headset" else [1]):
            pg.evaluate(f"__stellar.lanes.play({lane})")
            seen_stage = False; bad = []
            for k in range(72 * 4):   # 4 s: the fly-in, the switch, and well past the end of the fly-in
                run(1); s = pg.evaluate(STATE)
                if s["screen"] == "stage": seen_stage = True
                if s["screen"] == "stage" and not s["fly"] and (s["hub"] or s["shown"]): bad.append((k, s))
            check(seen_stage, f"{mode} lane {lane}: picking a lane starts its life")
            check(not bad, f"{mode} lane {lane}: the gallery stays hidden for the whole life after the fly-in" + (f" (first bad frame {bad[0]})" if bad else ""))
            if mode == "headset": check(s["pose"] == "journey" and s["panel"], f"headset lane {lane}: the control panel is the journey panel ({s['pose']}, visible {s['panel']})")
            if SHOT and mode == "headset" and lane == 1:
                # let the life play into its first bright stage so the still shows the star, not a dark cloud
                pg.evaluate("(() => { const f = __stellar.flow; const i = f.st.stages.findIndex((x) => x.id === 'S2'); if (i >= 0) { f.enter(i); f.setT(0.3); __stellar.life.reset(); } })()"); run(30)
                s = pg.evaluate(STATE); check(not s["hub"], f"headset: still hidden on the swelling giant ({s})")
                pg.screenshot(path=os.path.join(SHOT, "2-after-pick-star-only.jpg"), type="jpeg", quality=80)
            pg.evaluate("__stellar.act('hub')"); run(10)
            s = pg.evaluate(STATE); check(s["hub"] and s["screen"] == "hub" and s["shown"] > 0, f"{mode}: All stars brings the gallery back ({s['screen']}, hub {s['hub']})")
        check(not errs, f"{mode}: no page errors {errs[:2]}")
        pg.close()
    br.close()
print("ALL PASS" if not fails else f"{len(fails)} FAIL"); sys.exit(1 if fails else 0)
