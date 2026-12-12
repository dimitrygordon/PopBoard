# Batch 1 Class Session multi-tab E2E: for each of the 8 labs, Teacher + 3 Students on the local transport (?mplocal=1, one
# browser context = one shared localStorage "server"). Stage -> Demo Lock -> Push Snapshot -> Passthrough -> Pods ->
# Driver/Observer Baton -> Spotlight -> End, VR presence budget, solo leakage, 0 console errors and 0 page errors in every tab.
# Run: python3 -m http.server 8791 --bind 127.0.0.1 (in public/), then
#      BASE=http://127.0.0.1:8791/ python3 tests/vr-mp-batch1-e2e.py [outdir]   (LABS=gravity-well,night-sky to filter)
import asyncio, json, os, sys
from playwright.async_api import async_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:8791/")
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/vrmp-b1-e2e"
os.makedirs(OUT, exist_ok=True)
# id: (page, patch A for Demo Lock, patch B for Push Snapshot, patch C for the Driver)
LABS = {
    "plate-tectonics": ("study-plate-tectonics.html", {"right": "continental"}, {"hotspot": False}, {"left": "continental"}),
    "em-fields": ("study-em-fields.html", {"mode": "potential"}, {"mode": "magnetic"}, {"mode": "field"}),
    "seasons-eclipses": ("study-seasons-eclipses.html", {"tilt": 30}, {"lat": 10}, {"date": 80}),
    "night-sky": ("study-night-sky.html", {"lines": True}, {"planets": False}, {"names": True}),
    "gravity-force": ("study-gravity-force.html", {"scene": "weigh"}, {"world": "mars"}, {"scene": "mass"}),
    "gravity-sandbox": ("study-gravity-sandbox.html", {"left": "mars"}, {"right": "jupiter"}, {"left": "earth"}),
    "gravity-well": ("study-gravity-well.html", {"sun": "heavy"}, {"wedges": True}, {"sun": "medium"}),
    "planet-forge": ("study-planet-forge.html", {"units": "si"}, {"mode": "target"}, {"units": "earth"}),
}
# extra ?query for the headset stills: true mono views (gs, gw), the Class Session camera presets (seasons, plate tectonics)
VR_Q = {"plate-tectonics": "&vrcam=class", "seasons-eclipses": "&vrcam=class", "gravity-sandbox": "&xr_mono=1", "gravity-well": "&xr_mono=1"}
only = [x for x in os.environ.get("LABS", "").split(",") if x]
errs, checks, stats_out = [], [], {}
IGNORE = ("GPU stall due to ReadPixels",)

def ok(lab, name, cond, detail=""):
    checks.append((lab, name, bool(cond), detail)); print(("PASS " if cond else "FAIL ") + lab + ": " + name + ("" if cond else "  " + str(detail)[:300]), flush=True)

def hook(pg, name):
    pg.on("console", lambda m: errs.append((name, m.type, m.text[:300])) if m.type == "error" and not any(s in m.text for s in IGNORE) else None)
    pg.on("pageerror", lambda e: errs.append((name, "pageerror", str(e)[:300])))

async def st(pg, expr):
    return await pg.evaluate("(() => { const s = window.__mp && window.__mp.state; return s ? (" + expr + ") : null; })()")

async def until(pg, expr, ms=15000):
    for _ in range(ms // 100):
        try:
            if await st(pg, expr): return True
        except Exception: pass
        await pg.wait_for_timeout(100)
    return False

async def lab_state(pg):
    return await pg.evaluate("window.__mpBoot ? window.__mpBoot.adapter.getState() : null")

async def apply_patch(pg, patch):
    await pg.bring_to_front()
    await pg.evaluate("(p) => { const a = window.__mpBoot.adapter; a.applyState({ ...a.getState(), ...p }, { source: 'local' }); }", patch)
    await pg.wait_for_timeout(700); await pg.evaluate("window.__mp.flush()"); await pg.wait_for_timeout(300)

def sub(s, patch): return {k: (s or {}).get(k) for k in patch}

async def follows(pg, ref, patch, ms=15000):
    want = sub(await lab_state(ref), patch)
    for _ in range(ms // 200):
        if sub(await lab_state(pg), patch) == want: return True
        await pg.wait_for_timeout(200)
    return False

async def xr_ready(pg):
    # the VR scene (and its Class Session layer) builds lazily; on a busy box that can take well over 7 s, so wait for the layer, then settle
    try: await pg.wait_for_function("!!window.__mpXr", timeout=int(os.environ.get("VRWAIT", "45000")))
    except Exception: pass
    await pg.wait_for_timeout(3000)

async def shot(pg, name, warm=2000):
    await pg.bring_to_front(); await pg.wait_for_timeout(warm); await pg.screenshot(path=OUT + "/" + name)

async def run_lab(b, lab, page, A, B, C):
    url = BASE + page
    ctx = await b.new_context(viewport={"width": 1280, "height": 800})
    ctx.set_default_timeout(90000); ctx.set_default_navigation_timeout(120000)  # a shared, busy box: slow loads are not failures, errors are
    T = await ctx.new_page(); hook(T, lab + "/T")
    await T.goto(url + "?mplocal=1&uid=T"); await T.evaluate("localStorage.clear()"); await T.reload(); await T.wait_for_timeout(2500)
    # 1 Stage: teacher goes live
    await T.click("#mpClassBtn"); await T.wait_for_selector("#mpGoLive"); await T.click("#mpGoLive")
    ok(lab, "teacher live on stage", await until(T, "s.live && s.sess.phase === 'stage'"))
    S = []
    for uid in ["u1", "u2", "u3"]:
        pg = await ctx.new_page(); hook(pg, lab + "/" + uid)
        await pg.goto(url + "?mplocal=1&uid=" + uid); await pg.wait_for_selector("#mpJoinBanner:not([hidden]) button", timeout=40000)
        await pg.click("#mpJoinBanner button"); await pg.wait_for_load_state("load")
        ok(lab, uid + " joined and locked", await until(pg, "s.live && s.mode.locked"), pg.url)
        S.append(pg)
    ok(lab, "roster shows 3", await until(T, "s.joined.length === 3"))
    # 2 Demo Lock: the teacher changes a control, every student follows, the adapter reports locked
    await apply_patch(T, A)
    ok(lab, "teacher state took patch A", sub(await lab_state(T), A) == A, await lab_state(T))
    for pg in S: ok(lab, "demo lock: student follows A", await follows(pg, T, A))
    ok(lab, "student adapter locked", await S[0].evaluate("window.__mpBoot.adapter.locked === true"))
    ok(lab, "student sync payload has no private key", await S[0].evaluate("(() => { const a = window.__mpBoot.adapter, s = a.getState(); return a.privateKeys.every((k) => !(k in s)); })()"))
    await shot(S[0], lab + "-b-student-2d-live.png", 2500)
    await S[1].set_viewport_size({"width": 390, "height": 844}); await shot(S[1], lab + "-b-student-390-live.png", 2000)
    ok(lab, "390 live: no horizontal overflow", await S[1].evaluate("document.documentElement.scrollWidth <= 392"), await S[1].evaluate("document.documentElement.scrollWidth"))
    await S[1].set_viewport_size({"width": 1280, "height": 800})
    # 3 Push Snapshot
    await apply_patch(T, B); await T.click("#mpSnap")
    for pg in S: ok(lab, "push snapshot reached student", await follows(pg, T, B))
    await shot(T, lab + "-a-teacher-console.png", 1000)
    # VR presence (classmates + HUD) at stage, sim pod-mates: budget + still
    V = await ctx.new_page(); hook(V, lab + "/vr")
    await V.goto(S[2].url + "&xrsim=1&mpsim=2" + VR_Q.get(lab, "")); await xr_ready(V)
    vs = await V.evaluate("window.__mpXr ? window.__mpXr.stats() : null")
    stats_out[lab] = vs
    ok(lab, "VR mp <= 3 draw calls and <= 0.65 MiB", bool(vs) and vs["drawCalls"] <= 3 and vs["vramMiB"] <= 0.65, vs)
    ok(lab, "VR passthrough off clears opaque", bool(vs) and vs.get("clearAlpha") == 1, vs)
    await V.screenshot(path=OUT + "/" + lab + "-c-vr-avatars.png"); await V.close()
    # 4 Passthrough: class-wide toggle, then an AR-sim headset with the opaque backdrop when OFF
    for pg in S: await pg.evaluate("window.__mp.setSimPassthrough(true)")
    await T.bring_to_front(); await T.click("#mpClassPt")
    for pg in S: ok(lab, "class passthrough forced on", await until(pg, "s.passthrough.on && s.passthrough.locked"))
    Ar = await ctx.new_page(); hook(Ar, lab + "/ar")
    await Ar.goto(S[1].url + "&xrsim=1&arsim=1&mpsim=2" + VR_Q.get(lab, "")); await xr_ready(Ar)  # classmates in the passthrough still too
    ok(lab, "arsim: passthrough on hides the backdrop", await Ar.evaluate("(() => { const x = window.__mpXr; return !!x && window.__mp.state.passthrough.on && !x.stats().backdrop; })()"), await Ar.evaluate("JSON.stringify([window.__mp && window.__mp.state.passthrough, window.__mpXr && window.__mpXr.stats()])"))
    await Ar.screenshot(path=OUT + "/" + lab + "-d-vr-passthrough-on.png")
    await T.bring_to_front(); await T.click("#mpClassPt")
    for pg in S: ok(lab, "class passthrough released", await until(pg, "!s.passthrough.on && !s.passthrough.locked"))
    await Ar.bring_to_front(); await Ar.evaluate("window.__mp.state.passthrough.on && window.__mp.rt.student.togglePassthrough(false)"); await Ar.wait_for_timeout(1500)
    ok(lab, "arsim: passthrough OFF draws the opaque backdrop", await Ar.evaluate("(() => { const x = window.__mpXr.stats(); return !window.__mp.state.passthrough.on && x.backdrop && x.drawCalls <= 3; })()"), await Ar.evaluate("JSON.stringify(window.__mpXr && window.__mpXr.stats())"))
    await Ar.close()
    for pg in S: await pg.evaluate("window.__mp.setSimPassthrough(false)")
    # 5 Pods via Proximity Pairing (u1 + u3 together, u2 across the room)
    await T.bring_to_front(); await T.click("#mpPair")
    ok(lab, "pairing on", await until(T, "s.sess.pairing && s.sess.pairing.on"))
    for pg, (x, z) in zip(S, [(40, -30), (700, 500), (110, 40)]): await pg.evaluate("window.__mp.setSimPosition(%d, %d)" % (x, z))
    await T.wait_for_timeout(300)
    for pg in S: await pg.evaluate("window.__mp.tick()")
    await T.wait_for_timeout(1200); await T.evaluate("window.__mp.tick()")
    ok(lab, "preview: 2 groups", await until(T, "s.preview && s.preview.clusters.length === 2"), await st(T, "s.preview && s.preview.clusters.map(c => c.members.map(m => m.id))"))
    await T.evaluate("window.__mp.tick()"); await T.wait_for_function("!document.getElementById('mpLock').disabled", timeout=20000); await T.wait_for_timeout(300)
    await T.click("#mpLock"); await T.wait_for_selector("#mpLockYes"); await T.click("#mpLockYes")
    ok(lab, "locked into pods", await until(T, "s.sess.phase === 'pods' && s.pods.length === 2"))
    ok(lab, "u1 + u3 share a pod", await until(S[0], "s.pod && s.pod.members.includes('s3')"))
    # 6 Driver / Observer baton, then the new Driver's change reaches the Observer
    drv = await st(S[0], "s.pod.baton"); D, O = (S[0], S[2]) if drv == "s1" else (S[2], S[0])
    ok(lab, "observer locked, driver writes", await st(O, "s.mode.locked") and await st(D, "s.mode.write === 'pod'"))
    await O.bring_to_front(); await O.wait_for_selector("#mpHud [data-act=baton]"); await O.evaluate("document.querySelector('#mpHud [data-act=baton]').click()")  # the HUD strip re-renders on every state tick; a synthetic click cannot lose the element mid-action on a loaded box
    await D.bring_to_front(); await D.wait_for_selector("#mpAsk", timeout=20000); await D.evaluate("document.querySelector('#mpAsk [data-act=pass]').click()")  # synthetic click: the ask card re-renders on every state tick
    ok(lab, "baton passed", await until(O, "s.mode.write === 'pod'") and await until(D, "s.mode.locked"))
    await O.wait_for_timeout(600)
    await apply_patch(O, C)
    ok(lab, "driver change reaches the observer", await follows(D, O, C))
    await shot(O, lab + "-b-student-driver.png", 1500)
    # 7 Spotlight: the class sees the spotlighted pod in Debrief
    pod = await st(O, "s.pod.id")
    await T.bring_to_front(); await T.click("#mpPods [data-act=spot][data-pod='%s']" % pod)
    ok(lab, "spotlight marked", await until(T, "s.sess.spotlightPodId === '%s'" % pod))
    ok(lab, "spotlight pulls the class into Debrief", await until(S[1], "s.sess.phase === 'debrief'"))
    ok(lab, "u2 follows the spotlighted pod", await until(S[1], "s.mode.follow === 'spotlight'"))
    ok(lab, "u2 shows the spotlighted pod's state", await follows(S[1], O, C))
    # 8 End
    await T.click("[data-act=end]")
    for pg in S: ok(lab, "session ended for student", await until(pg, "!s.live && s.ended"))
    # Solo: no Class Session code or UI without a class context
    P = await ctx.new_page(); hook(P, lab + "/solo")
    await P.goto(url); await P.wait_for_timeout(2500)
    ok(lab, "solo: no class UI and no vr-mp code loaded", await P.evaluate("!document.getElementById('mpClassBtn') && !document.getElementById('mpJoinBanner') && !performance.getEntriesByType('resource').some(r => r.name.includes('/vr-mp/') || /-mp\\.js/.test(r.name))"))
    await ctx.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        for lab, (page, A, B, C) in LABS.items():
            if only and lab not in only: continue
            try: await run_lab(b, lab, page, A, B, C)
            except Exception as e: ok(lab, "flow completed", False, repr(e)[:300])
        await b.close()
    bad = [c for c in checks if not c[2]]
    print("VR_STATS " + json.dumps({k: (v and {"drawCalls": v["drawCalls"], "vramMiB": v["vramMiB"]}) for k, v in stats_out.items()}))
    print("CHECKS %d pass %d fail" % (len(checks) - len(bad), len(bad)))
    print("ERRORS %d" % len(errs))
    for e in errs: print("  ", e)
    sys.exit(1 if bad or errs else 0)

asyncio.run(main())
