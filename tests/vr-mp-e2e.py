# Class Session multi-tab E2E: Teacher + 3 Students on the local transport (?mplocal=1, one browser context = one
# shared localStorage "server"). Full flow, 0 console errors and 0 page errors across every tab, screenshots.
# Run: python3 -m http.server 8765 --bind 127.0.0.1 (in public/), then python3 tests/vr-mp-e2e.py [outdir]
import asyncio, json, os, sys
from playwright.async_api import async_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:8765/study-ripple-tank.html")
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/vrmp-e2e"
os.makedirs(OUT, exist_ok=True)
errs, checks = [], []

def ok(name, cond, detail=""):
    checks.append((name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)), flush=True)

def hook(pg, name):
    pg.on("console", lambda m: errs.append((name, m.type, m.text)) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append((name, "pageerror", str(e))))

async def st(pg, expr):
    return await pg.evaluate("(() => { const s = window.__mp && window.__mp.state; return s ? (" + expr + ") : null; })()")

async def until(pg, expr, ms=6000):
    for _ in range(ms // 100):
        if await st(pg, expr): return True
        await pg.wait_for_timeout(100)
    return False

async def shot(pg, name, warm=2500):
    # front tab + warm-up: background tabs throttle rAF, which starves the wave sim and its resolution governor
    await pg.bring_to_front(); await pg.wait_for_timeout(warm); await pg.screenshot(path=OUT + "/" + name)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        ctx = await b.new_context(viewport={"width": 1440, "height": 900})
        await ctx.add_init_script("try { if (!sessionStorage.getItem('e2e')) { sessionStorage.setItem('e2e', '1'); } } catch (e) {}")
        T = await ctx.new_page(); hook(T, "T")
        await T.goto(BASE + "?mplocal=1&uid=T"); await T.evaluate("localStorage.clear()"); await T.reload(); await T.wait_for_timeout(1500)
        # 1 Start Session
        await T.click("#mpClassBtn"); await T.wait_for_selector("#mpGoLive")
        await T.click("#mpGoLive")
        ok("teacher live", await until(T, "s.live && s.sess.phase === 'stage' && s.sess.ctl === 'demo'"))
        # 2 Join (3 students via the Join banner)
        S = []
        for i, uid in enumerate(["u1", "u2", "u3"]):
            pg = await ctx.new_page(); hook(pg, uid); await pg.set_viewport_size({"width": 1280, "height": 800})
            await pg.goto(BASE + "?mplocal=1&uid=" + uid); await pg.wait_for_selector("#mpJoinBanner:not([hidden]) button", timeout=8000)
            ok(uid + " sees the Join banner", "Class is live" in (await pg.inner_text("#mpJoinBanner")))
            await pg.click("#mpJoinBanner button"); await pg.wait_for_load_state("load")
            ok(uid + " joined", await until(pg, "s.live && s.mode.locked"), pg.url)
            # 4 tabs share one swiftshader CPU here; pin the wave governor's frame sample so each tab renders the grid a
            # single student device gets (the governor itself is per device and untouched by the session layer)
            await pg.evaluate("window.__rt && window.__rt.forceFrameMs(8)")
            S.append(pg)
        ok("roster shows 3", await until(T, "s.joined.length === 3"))
        # 2b Teacher reload: Go Live wrote mp=<sid> into the URL, so a reload reattaches to the same live session
        sid = await st(T, "s.sid")
        ok("go live put mp=<sid> in the teacher URL", ("mp=" + str(sid)) in T.url, T.url)
        await T.reload(); await T.wait_for_timeout(1500)
        ok("teacher reload reattaches to the live session", await until(T, "s.live && s.sid === '%s'" % sid), await st(T, "[s.live, s.sid]"))
        await T.click("#mpClassBtn"); await T.wait_for_selector("#mpClassPt")
        ok("roster survives the reload", await until(T, "s.joined.length === 3"))
        # 2c the live student view on a phone (390 x 844)
        await S[1].set_viewport_size({"width": 390, "height": 844}); await shot(S[1], "parity-mobile-390-live.png")
        ok("390 live: join chip and tank fit the width", await S[1].evaluate("document.documentElement.scrollWidth <= 392"), await S[1].evaluate("document.documentElement.scrollWidth"))
        await S[1].set_viewport_size({"width": 1280, "height": 800})
        # 3 Demo Lock: teacher moves Frequency, students follow and their panels lock
        await T.evaluate("(() => { const i = document.getElementById('freq'); i.value = '8'; i.dispatchEvent(new Event('input', { bubbles: true })); })()")
        await T.wait_for_timeout(400); await T.evaluate("window.__mp.flush()")
        for pg in S:
            await pg.wait_for_function("document.getElementById('freqOut') && document.getElementById('freqOut').textContent.startsWith('8')", timeout=6000)
        ok("demo lock: students follow f = 8 Hz", True)
        ok("student panel locked", await S[0].evaluate("document.getElementById('controls').classList.contains('mp-locked') || !!document.querySelector('#controls [inert], #controls.mp-lock, .mp-lockveil')"))
        ok("student chip says Teacher is demoing", "Teacher is demoing" in (await S[0].inner_text("#mpBaton")))
        # 4 Push Snapshot
        await T.evaluate("(() => { const i = document.getElementById('freq'); i.value = '6.5'; i.dispatchEvent(new Event('input', { bubbles: true })); })()")
        await T.wait_for_timeout(300); await T.click("#mpSnap")
        for pg in S: await pg.wait_for_function("document.getElementById('freqOut').textContent.startsWith('6.5')", timeout=6000)
        ok("push snapshot reached every student", True)
        # 5 Passthrough toggle (students simulate passthrough-capable headsets)
        for pg in S: await pg.evaluate("window.__mp.setSimPassthrough(true)")
        await T.click("#mpClassPt")
        for pg in S: ok("class passthrough forced on", await until(pg, "s.passthrough.on && s.passthrough.locked"))
        ok("room view toggle shows on + locked", await S[0].evaluate("(() => { const b = document.getElementById('mpPt'); return b && b.disabled && b.getAttribute('aria-pressed') === 'true'; })()"))
        await shot(S[0], "d-passthrough-on-student.png", 3500)
        await shot(T, "d-passthrough-on-teacher.png", 600)
        A = await ctx.new_page(); hook(A, "u2-arsim"); await A.set_viewport_size({"width": 1280, "height": 800})
        await A.goto(S[1].url + "&xrsim=1&arsim=1"); await A.wait_for_timeout(5000)
        ok("arsim: passthrough on hides the backdrop", await A.evaluate("(() => { const x = window.__mpXr; return !!x && window.__mp.state.passthrough.on && !x.presence.stats().backdrop; })()"))
        await A.screenshot(path=OUT + "/d-vr-arsim-passthrough-on.png")
        await T.click("#mpClassPt")
        for pg in S: ok("class passthrough released", await until(pg, "!s.passthrough.on && !s.passthrough.locked"))
        await shot(S[0], "d-passthrough-off-student.png")
        await A.evaluate("window.__mp.state.passthrough.on && window.__mp.rt.student.togglePassthrough(false)"); await A.wait_for_timeout(1500)
        ok("2SOC 4: passthrough OFF in AR draws the opaque backdrop", await A.evaluate("(() => { const st = window.__mpXr.presence.stats(); return !window.__mp.state.passthrough.on && st.backdrop && st.drawCalls <= 3; })()"), await A.evaluate("JSON.stringify([window.__mp.state.passthrough, window.__mpXr.presence.stats()])"))
        await A.screenshot(path=OUT + "/d-vr-arsim-passthrough-off.png")
        await A.close()
        for pg in S: await pg.evaluate("window.__mp.setSimPassthrough(false)")  # back to plain 2D laptops
        # 6 Proximity Pairing + Lock Groups (u1 and u3 stand together, u2 across the room)
        await T.click("#mpPair")
        ok("pairing on", await until(T, "s.sess.pairing && s.sess.pairing.on && s.sess.passthroughForced"))
        for pg, (x, z) in zip(S, [(40, -30), (700, 500), (110, 40)]): await pg.evaluate("window.__mp.setSimPosition(%d, %d)" % (x, z))
        await T.wait_for_timeout(300)
        for pg in S: await pg.evaluate("window.__mp.tick()")
        await T.wait_for_timeout(1200); await T.evaluate("window.__mp.tick()")
        ok("preview: 2 groups", await until(T, "s.preview && s.preview.clusters.length === 2"), await st(T, "s.preview && s.preview.clusters.map(c => c.members.map(m => m.id))"))
        await T.evaluate("window.__mp.tick()"); await T.wait_for_function("!document.getElementById('mpLock').disabled", timeout=6000); await T.wait_for_timeout(300)
        await shot(T, "a-teacher-director-pairing.png", 600)
        # (c) the VR view of u3 during pair-up: rings, tethers, name pills, sim pod-mates
        V = await ctx.new_page(); hook(V, "u3-vr"); await V.set_viewport_size({"width": 1280, "height": 800})
        await V.goto(S[2].url + "&xrsim=1&mpsim=2&vrcam=floor"); await V.wait_for_timeout(5000)
        await V.evaluate("window.__mp && window.__mp.setSimPosition(110, 40)"); await V.wait_for_timeout(2500)
        stats = await V.evaluate("(() => { const x = window.__mpXr; return x && x.presence ? x.presence.stats() : (window.__mp && window.__mp.stats && window.__mp.stats()); })()")
        ok("VR presence <= 3 draw calls and <= 0.65 MiB", stats and stats.get("drawCalls", 9) <= 3 and stats.get("vramMiB", 9) <= 0.65, stats)
        print("PRESENCE_STATS " + json.dumps(stats), flush=True)
        await V.screenshot(path=OUT + "/c2-ripple-vr-proximity-rings.png")
        await V.goto(S[2].url + "&xrsim=1&mpsim=2"); await V.wait_for_timeout(5000)
        await V.screenshot(path=OUT + "/c1-ripple-vr-avatars.png")
        await V.close()
        await S[2].evaluate("window.__mp.setSimPosition(112, 40)"); await S[2].evaluate("window.__mp.tick()"); await T.wait_for_timeout(1200)
        ok("u3 back on the map after the VR still", await until(T, "s.preview && s.preview.unplaced.length === 0 && s.preview.clusters.length === 2"), await st(T, "s.preview"))
        await T.click("#mpLock"); await T.wait_for_selector("#mpLockYes"); await T.click("#mpLockYes")
        ok("locked into pods", await until(T, "s.sess.phase === 'pods' && s.pods.length === 2"))
        ok("preview doc deleted at lock", await T.evaluate("Object.keys(localStorage).filter(k => k.endsWith('/pairing/preview')).length === 0"))
        ok("u1 + u3 share a pod", await until(S[0], "s.pod && s.pod.members.includes('s3')"))
        await shot(T, "a-teacher-director-pods.png", 600)
        # Director layout at 1180 (no End wrap) and 390 (Freeze docked in the action bar, never over a pod card)
        await T.set_viewport_size({"width": 1180, "height": 800}); await T.wait_for_timeout(300)
        lay = await T.evaluate("(() => { const top = document.querySelector('.mp-top').getBoundingClientRect(), end = document.querySelector('.mp-top [data-act=end]').getBoundingClientRect(), live = document.querySelector('.mp-live-tag').getBoundingClientRect(); return { endH: Math.round(end.height), oneRow: Math.abs((end.top + end.bottom) / 2 - (live.top + live.bottom) / 2) < 8, topH: Math.round(top.height) }; })()")
        ok("1180: End sits on the top row, unwrapped", lay["oneRow"] and lay["endH"] <= 40, lay)
        await shot(T, "a-teacher-director-1180.png", 400)
        await T.set_viewport_size({"width": 390, "height": 844}); await T.wait_for_timeout(300)
        fz = await T.evaluate("(() => { const f = document.getElementById('mpFreeze').getBoundingClientRect(), b = document.querySelector('.mp-body').getBoundingClientRect(); const cards = [...document.querySelectorAll('.mp-body .mp-pod, .mp-body .mp-col')].map(c => c.getBoundingClientRect()).filter(r => r.bottom > b.top && r.top < b.bottom); const vis = (r) => ({ top: Math.max(r.top, b.top), bottom: Math.min(r.bottom, b.bottom) }); return { overlap: cards.some(r => { const v = vis(r); return v.bottom > f.top && v.top < f.bottom && r.right > f.left && r.left < f.right; }), inBar: f.top >= b.bottom - 1, w: Math.round(f.width) }; })()")
        ok("390: Freeze docked below the scroll area, never over a card", fz["inBar"] and not fz["overlap"], fz)
        await shot(T, "a-teacher-director-390.png", 400)
        await T.set_viewport_size({"width": 1440, "height": 900}); await T.wait_for_timeout(300)
        # 7 Driver / Observer baton
        drv = await st(S[0], "s.pod.baton"); D, O = (S[0], S[2]) if drv == "s1" else (S[2], S[0])
        ok("observer locked, driver writes", await st(O, "s.mode.locked") and await st(D, "s.mode.write === 'pod'"))
        await O.click("#mpHud [data-act=baton]")
        await D.wait_for_selector("#mpAsk", timeout=6000)
        await shot(D, "b-student-driver-request.png", 800)
        await D.click("#mpAsk [data-act=pass]")
        ok("baton passed", await until(O, "s.mode.write === 'pod'") and await until(D, "s.mode.locked"))
        await O.wait_for_timeout(600)
        await shot(O, "b-student-hud-driver.png"); await shot(D, "b-student-hud-observer.png")
        lv = [await O.evaluate("window.__rt.gov.level"), await D.evaluate("window.__rt.gov.level")]
        print("GOV_LEVELS driver/observer " + json.dumps(lv), flush=True)
        # 8 Spotlight, Pull Back
        pod = await st(O, "s.pod.id")
        await T.click("#mpPods [data-act=spot][data-pod='%s']" % pod)
        ok("spotlight marked on the pod", await until(T, "s.sess.spotlightPodId === '%s'" % pod))
        ok("spotlight from Pods pulls the class into Debrief", await until(S[1], "s.sess.phase === 'debrief'"))
        ok("pull back puts the spotlighted pod on u2's screen", await until(S[1], "s.mode.follow === 'spotlight'"))
        await shot(T, "a-teacher-director-debrief.png", 600)
        # 9 End Session
        await T.click("[data-act=end]")
        for pg in S: ok("ended on " + pg.url.split("uid=")[1][:2], await until(pg, "!s.live && s.ended"))
        left = await T.evaluate("Object.keys(localStorage).filter(k => k.includes('/vrSessions/') && k.split('/vrSessions/')[1].includes('/'))")
        ok("teardown left nothing", left == [], left)
        await S[0].wait_for_timeout(1200)
        tank_top = await S[0].evaluate("Math.round(document.getElementById('status').getBoundingClientRect().bottom)")
        ok("ended pill keeps the tank under a one-line status", tank_top < 200, tank_top)
        await shot(S[0], "b-student-ended.png", 800)
        # 2D parity shots (no class context): desktop + mobile
        P = await ctx.new_page(); hook(P, "parity")
        await P.set_viewport_size({"width": 1280, "height": 800}); await P.goto(BASE); await shot(P, "parity-desktop-1280.png", 3000)
        print("GOV_LEVEL solo " + json.dumps(await P.evaluate("window.__rt.gov.level")), flush=True)
        ok("no class UI without a class context", await P.evaluate("!document.getElementById('mpClassBtn') && !document.getElementById('mpJoinBanner')"))
        await P.set_viewport_size({"width": 390, "height": 844}); await P.reload(); await shot(P, "parity-mobile-390.png", 3000)
        for pg in [T] + S: await pg.close()
        await b.close()
    bad = [c for c in checks if not c[1]]
    print("CHECKS %d pass %d fail" % (len(checks) - len(bad), len(bad)))
    print("ERRORS %d" % len(errs))
    for e in errs: print("  ", e)
    sys.exit(1 if bad or errs else 0)

asyncio.run(main())
