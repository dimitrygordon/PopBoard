# Phase 2B Batch 2 Class Session multi-tab E2E: Moving-Front Tank, Beyond 3D (VR storybook + flat book), Spaceships,
# Stellar Life Cycle. Per lab: Stage, Demo Lock, Push Snapshot, Passthrough, Pods, Baton, Spotlight, End; solo 2D at
# 1280x800 and 390x844 with no horizontal overflow and no Class Session code; solo VR regression (mocked immersive-vr).
# Gate: every check passes, 0 console errors, 0 page errors, 0 failed same-origin requests.
# Run: python3 -m http.server 8771 --bind 127.0.0.1 (in public/), then
#      BASE=http://127.0.0.1:8771 python3 tests/vr-mp-batch2-e2e.py [outdir] [lab ids, comma separated]
import asyncio, json, os, sys
from playwright.async_api import async_playwright

ROOT = os.environ.get("BASE", "http://127.0.0.1:8771").rstrip("/") + "/"
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/vrmp-batch2-e2e"
ONLY = sys.argv[2].split(",") if len(sys.argv) > 2 else None
os.makedirs(OUT, exist_ok=True)
errs, fails, checks, stats = [], [], [], {}

def ok(name, cond, detail=""):
    checks.append((name, bool(cond), detail))
    print(("PASS " if cond else "FAIL ") + name + ("" if cond else "  " + str(detail)), flush=True)
    if not cond: fails.append(name)

def hook(pg, name):
    pg.on("console", lambda m: errs.append((name, m.type, m.text[:400])) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append((name, "pageerror", str(e)[:400])))
    pg.on("requestfailed", lambda r: errs.append((name, "reqfail", r.url[:200])) if r.url.startswith(ROOT) else None)
    pg.on("response", lambda r: errs.append((name, "http " + str(r.status), r.url[:200])) if r.url.startswith(ROOT) and r.status >= 400 else None)

async def st(pg, expr):
    return await pg.evaluate("(() => { const s = window.__mp && window.__mp.state; return s ? (" + expr + ") : null; })()")

async def until(pg, expr, ms=8000):
    for _ in range(ms // 100):
        if await st(pg, expr): return True
        await pg.wait_for_timeout(100)
    return False

async def poll(pg, js, ms=7500):
    for _ in range(ms // 150):
        if await pg.evaluate(js): return True
        await pg.wait_for_timeout(150)
    return False

async def shot(pg, name, warm=800):
    await pg.bring_to_front(); await pg.wait_for_timeout(warm); await pg.screenshot(path=os.path.join(OUT, name))

async def click_text(pg, pattern):
    return await pg.evaluate("(() => { const b = [...document.querySelectorAll('button')].find(x => x.offsetParent && new RegExp(%s, 'i').test(x.textContent.trim())); if (b) { b.click(); return true; } return false; })()" % json.dumps(pattern))

def q(url, extra):
    return url + ("&" if "?" in url else "?") + extra

# drive: the teacher's control change (Demo Lock); follows: true on a student once it arrived; xr: the review-still query
LABS = [
    {"id": "mft", "file": "study-moving-front-tank.html", "q": "",
     "drive": "(() => { const i = document.getElementById('dT'); i.value = '14'; i.dispatchEvent(new Event('input', { bubbles: true })); })()",
     "follows": "(() => window.__mft.st.dT === 14)()", "solo_vr": "#vrBtn", "xr": "xrsim=1", "stats": "window.__mft.sceneStats()",
     "attempt": "(() => { window.__mft.setDT(22); const i = document.getElementById('dT'); i.value = '26'; i.dispatchEvent(new Event('input', { bubbles: true })); })()",
     "held": "(() => window.__mft.st.dT === 14)()",
     "snap": "JSON.stringify([window.__mft.st.mode, window.__mft.st.dT, window.__mft.st.Q, window.__mft.st.mix, window.__mft.st.speed, window.__mft.st.exag])"},
    {"id": "fd", "file": "study-fourth-dimension-vr.html", "q": "",
     "prep": "(() => { document.getElementById('startScreen').click(); })()",
     "drive": "(() => { document.getElementById('nextBtn').click(); })()",
     "follows": "(() => new URLSearchParams(location.search).get('p') === window.__teacherP)()", "share": "new URLSearchParams(location.search).get('p')",
     "solo_vr": "#startVR", "xr": "xrsim=1", "stats": "window.__vr4d.sceneStats()",
     "attempt": "(() => { const ids = window.__vr4d.steps(), cur = new URLSearchParams(location.search).get('p'); const other = ids.find(x => x && x !== cur && !x.startsWith('card:')); window.__vr4d.goTo(other); document.getElementById('nextBtn').click(); })()",
     "held": "(() => new URLSearchParams(location.search).get('p') === window.__teacherP)()",
     "snap": "JSON.stringify(new URLSearchParams(location.search).get('p'))"},
    {"id": "fdf", "file": "study-fourth-dimension.html", "q": "",
     "drive": "(() => { document.getElementById('nextBtn').click(); })()",
     "follows": "(() => new URLSearchParams(location.search).get('page') === window.__teacherP)()", "share": "new URLSearchParams(location.search).get('page')",
     "solo_vr": None, "xr": None,
     "attempt": "(() => { document.getElementById('nextBtn').click(); dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight' })); })()",
     "held": "(() => new URLSearchParams(location.search).get('page') === window.__teacherP)()",
     "snap": "JSON.stringify(new URLSearchParams(location.search).get('page'))"},
    {"id": "ss", "file": "study-spaceship.html", "q": "?id=centrifugal-ship",
     "drive": "(() => { document.querySelector('#speedBtns [data-scale=\"30\"]').click(); })()",
     "follows": "(() => (document.querySelector('#speedBtns [aria-pressed=\"true\"]') || {}).dataset?.scale === '30')()",
     "solo_vr": "#vrBtn", "xr": "xrsim=1&xrview=mono", "stats": "(window.__mpXr ? { mp: window.__mpXr.stats() } : null)",
     "attempt": "(() => { document.querySelector('#speedBtns [data-scale=\"60\"]').click(); })()",
     "held": "(() => (document.querySelector('#speedBtns [aria-pressed=\"true\"]') || {}).dataset?.scale === '30')()",
     "snap": "JSON.stringify([(document.querySelector('#speedBtns [aria-pressed=\"true\"]') || {}).dataset?.scale, new URLSearchParams(location.search).get('id')])"},
    {"id": "sl", "file": "study-stellar-life.html", "q": "",
     "drive": "(() => { window.__stellar.act('mass:1'); })()",
     "follows": "(() => window.__stellar.flow && window.__stellar.flow.st.screen === 'stage' && window.__stellar.flow.st.mass === '1')()",
     "solo_vr": "#slVR", "xr": "manual=1&xrsim=1",
     "attempt": "(() => { window.__stellar.act('speed:4'); window.__stellar.flow.setSpeed(4); window.__stellar.act('mass:3'); })()",
     "held": "(() => { const s = window.__stellar.flow.st; return s.screen === 'stage' && s.mass === '1' && s.speed !== 4; })()",
     "snap": "(() => { const f = window.__stellar.flow.st; return JSON.stringify([f.screen, f.mass, f.speed, f.playing]); })()",
     "stats": "(() => { for (let i = 1; i < 4; i++) window.__stellar.renderAt(i * 0.2); return window.__stellar.sceneStats(); })()"},
]


# WCAG contrast of the baton chip's text on its own fill (a translucent fill is composited over the page colour behind the strip)
CHIP_CONTRAST = """(() => {
  const c = document.getElementById('mpBaton'); if (!c) return 0;
  const rgb = (s) => (s.match(/[\\d.]+/g) || []).map(Number);
  const lum = (v) => { const [r, g, b] = v.slice(0, 3).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const light = document.documentElement.dataset.theme === 'light';
  const base = light ? [255, 255, 255] : [15, 18, 22];
  const bg = rgb(getComputedStyle(c).backgroundColor), a = bg.length > 3 ? bg[3] : 1, fill = [0, 1, 2].map((i) => bg[i] * a + base[i] * (1 - a));
  const L1 = lum(rgb(getComputedStyle(c).color)), L2 = lum(fill);
  return +((Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)).toFixed(2);
})()"""

async def xr_ready(pg, ms=200000):
    """The headset still is up once the presence layer is attached (slow on a busy box), then let a few frames land."""
    await pg.wait_for_function("!!window.__mpXr", polling=250, timeout=ms)  # a timeout raises: never swallowed
    await pg.wait_for_timeout(1500)


async def lab_flow(ctx, lab):
    lid = lab["id"]; url = ROOT + lab["file"] + lab["q"]
    T = await ctx.new_page(); hook(T, lid + "-T")
    await T.goto(q(url, "mplocal=1&uid=T")); await T.evaluate("localStorage.clear()"); await T.reload(); await T.wait_for_timeout(3000)
    await T.click("#mpClassBtn"); await T.wait_for_selector("#mpGoLive"); await T.click("#mpGoLive")
    ok(lid + " Stage: teacher live in Demo Lock", await until(T, "s.live && s.sess.phase === 'stage' && s.sess.ctl === 'demo'"))
    await shot(T, lid + "-a-director-stage.png", 400)
    S = []
    for uid in ("u1", "u2"):
        pg = await ctx.new_page(); hook(pg, lid + "-" + uid)
        await pg.goto(q(url, "mplocal=1&uid=" + uid)); await pg.wait_for_selector("#mpJoinBanner:not([hidden]) button", timeout=40000)
        await pg.click("#mpJoinBanner button"); await pg.wait_for_load_state("load")
        ok(lid + " " + uid + " joined and locked", await until(pg, "s.live && s.mode.locked", 12000), pg.url)
        S.append(pg)
    ok(lid + " roster shows 2", await until(T, "s.joined.length === 2"))
    # back to the lab under the Director, then drive one control
    await click_text(T, "^Back to lab$"); await T.wait_for_timeout(500)
    if lab.get("prep"): await T.evaluate(lab["prep"]); await T.wait_for_timeout(1500)
    await T.evaluate(lab["drive"]); await T.wait_for_timeout(1800)
    await T.evaluate("window.__mp.flush()"); await T.wait_for_timeout(600)
    if lab.get("share"):
        p = await T.evaluate(lab["share"])
        for pg in S: await pg.evaluate("window.__teacherP = %s" % json.dumps(p))
    for pg in S:
        ok(lid + " Demo Lock: " + pg.url.split("uid=")[1][:2] + " follows the teacher", await poll(pg, lab["follows"], 9000))
    ok(lid + " Demo Lock: student HUD says Teacher is demoing", "demoing" in (await S[0].inner_text("#mpHost")).lower())
    await shot(S[0], lid + "-b-student-demo-lock.png", 1200)
    # Lock attempt: while Demo Lock holds, a locked student tries to change a synced control (through the lab's own controls and,
    # where a debug hook can, past the input gate). The state must stay pinned to the teacher's and the teacher must not move.
    t_before = await T.evaluate(lab["snap"])
    for pg in S:
        uid = pg.url.split("uid=")[1][:2]
        ok(lid + " lock attempt: " + uid + " is still locked", await st(pg, "s.mode.locked"))
        await pg.evaluate(lab["attempt"]); await pg.wait_for_timeout(1400)
        mine = await pg.evaluate(lab["snap"])
        ok(lid + " lock attempt: " + uid + " stays pinned to the teacher's state", await pg.evaluate(lab["held"]) and mine == t_before, [mine, t_before])
    ok(lid + " lock attempt: the teacher's state did not move", await T.evaluate(lab["snap"]) == t_before)
    # Push Snapshot
    await T.click("#mpClassBtn"); await T.wait_for_selector("#mpSnap"); await T.click("#mpSnap"); await T.wait_for_timeout(900)
    for pg in S: ok(lid + " Push Snapshot: still in step", await poll(pg, lab["follows"], 6000))
    # Passthrough (students simulate passthrough-capable headsets)
    for pg in S: await pg.evaluate("window.__mp.setSimPassthrough(true)")
    await T.click("#mpClassPt")
    for pg in S: ok(lid + " Passthrough: class forced on", await until(pg, "s.passthrough.on && s.passthrough.locked"))
    ok(lid + " Passthrough: the reason toast sits on a dark glass pill", await poll(S[0], "(() => { const n = document.getElementById('mpPtNote'); if (!n) return false; const m = getComputedStyle(n).backgroundColor.match(/[\\d.]+/g).map(Number); return (m.length < 4 || m[3] >= 0.8) && m[0] + m[1] + m[2] < 120; })()", 4000))
    if lab.get("xr"):
        A = await ctx.new_page(); hook(A, lid + "-arsim")
        await A.goto(S[1].url + "&" + lab["xr"] + "&arsim=1&mpsim=2"); await xr_ready(A)
        if lid == "sl": await A.evaluate("(() => { for (let i = 1; i < 4; i++) window.__stellar.renderAt(i * 0.2); })()")
        ok(lid + " arsim: passthrough on hides the backdrop", await A.evaluate("(() => { const x = window.__mpXr; return !!x && window.__mp.state.passthrough.on && !x.presence.stats().backdrop; })()"))
        await shot(A, lid + "-d-vr-arsim-passthrough-on.png", 300)
        await A.close()
    await T.click("#mpClassPt")
    for pg in S: ok(lid + " Passthrough: class released", await until(pg, "!s.passthrough.on && !s.passthrough.locked"))
    if lab.get("xr"):
        A = await ctx.new_page(); hook(A, lid + "-arsim-off")
        await A.goto(S[1].url + "&" + lab["xr"] + "&arsim=1&mpsim=2"); await xr_ready(A)
        await A.evaluate("window.__mp && window.__mp.state.passthrough.on && window.__mp.rt.student.togglePassthrough(false)"); await A.wait_for_timeout(1500)
        if lid == "sl": await A.evaluate("(() => { for (let i = 1; i < 4; i++) window.__stellar.renderAt(i * 0.2); })()")
        ok(lid + " arsim: passthrough OFF in AR draws the opaque backdrop in <= 3 draws", await A.evaluate("(() => { const s = window.__mpXr.presence.stats(); return !window.__mp.state.passthrough.on && s.backdrop && s.drawCalls <= 3; })()"))
        await shot(A, lid + "-d-vr-arsim-passthrough-off.png", 300)
        await A.close()
        V = await ctx.new_page(); hook(V, lid + "-vr")
        await V.goto(S[1].url + "&" + lab["xr"] + "&mpsim=2"); await xr_ready(V)
        if lid == "sl": await V.evaluate("(() => { for (let i = 1; i < 4; i++) window.__stellar.renderAt(i * 0.2); })()")
        s = await V.evaluate(lab["stats"])
        mp = (s or {}).get("mp") or {}
        stats[lid] = s
        ok(lid + " Quest MP budget: <= 3 draw calls and <= 0.65 MiB", mp.get("drawCalls", 9) <= 3 and mp.get("vramMiB", 9) <= 0.65, mp)
        print("MP_STATS " + lid + " " + json.dumps(s), flush=True)
        fr = await V.evaluate("window.__mpXr.framing()")
        seen = [p for p in fr["peers"] if p["inFrame"]]
        print("FRAMING " + lid + " " + json.dumps([(p["label"], p["box"], p["inFrame"]) for p in fr["peers"]]), flush=True)
        ok(lid + " VR: at least 2 classmate busts and their name pills inside the view", len(seen) >= 2, fr["peers"])
        if lid == "sl": ok(lid + " VR: no stale page panel over the headset view", await V.evaluate("(() => { const p = document.querySelector('.sl-panel'); return !p || getComputedStyle(p).display === 'none' || !/Loading the stars/.test(p.textContent); })()"))
        await shot(V, lid + "-c-vr-avatars.png", 300)
        await V.close()
    for pg in S: await pg.evaluate("window.__mp.setSimPassthrough(false)")
    # Pods: Auto-Pairs, Send to Pods
    await click_text(T, "^Auto-Pairs$"); await T.wait_for_timeout(300)
    await click_text(T, "^Send to Pods$")
    ok(lid + " Pods: the class is in pods", await until(T, "s.sess.phase === 'pods' && s.pods.length >= 1", 10000), await st(T, "[s.sess.phase, s.pods && s.pods.length]"))
    ok(lid + " Pods: u1 and u2 share a pod", await until(S[0], "s.pod && s.pod.members.length === 2"))
    await shot(T, lid + "-a-director-pods.png", 500)
    # Baton: the observer asks, the driver passes
    drv = await st(S[0], "s.pod.baton"); me0 = await st(S[0], "s.me || (window.__mp.rt && window.__mp.rt.me)")
    D, O = (S[0], S[1]) if await st(S[0], "s.mode.write === 'pod'") else (S[1], S[0])
    ok(lid + " Baton: observer locked, driver writes", await st(O, "s.mode.locked") and await st(D, "s.mode.write === 'pod'"), [drv, me0])
    await O.click("#mpHud [data-act=baton]")
    await D.wait_for_selector("#mpAsk", timeout=8000); await D.click("#mpAsk [data-act=pass]")
    ok(lid + " Baton: passed", await until(O, "s.mode.write === 'pod'") and await until(D, "s.mode.locked"))
    ok(lid + " Baton: the driver chip reads at >= 4.5:1", await O.evaluate(CHIP_CONTRAST) >= 4.5, await O.evaluate(CHIP_CONTRAST))
    await shot(O, lid + "-b-student-driver.png", 800)
    # Spotlight pulls the class into Debrief
    pod = await st(O, "s.pod.id")
    await T.click("#mpClassBtn") if not await T.evaluate("!!document.querySelector('#mpPods')") else None
    await T.click("#mpPods [data-act=spot][data-pod='%s']" % pod)
    ok(lid + " Spotlight: marked", await until(T, "s.sess.spotlightPodId === '%s'" % pod))
    ok(lid + " Spotlight: class in Debrief", await until(S[0], "s.sess.phase === 'debrief'"))
    await shot(T, lid + "-a-director-debrief.png", 500)
    # End
    await T.click("[data-act=end]")
    for pg in S: ok(lid + " End: " + pg.url.split("uid=")[1][:2] + " sees the end", await until(pg, "!s.live && s.ended"))
    for pg in [T] + S: await pg.close()

async def solo(ctx, lab):
    lid = lab["id"]; url = ROOT + lab["file"] + lab["q"]
    P = await ctx.new_page(); hook(P, lid + "-solo")
    await P.set_viewport_size({"width": 1280, "height": 800}); await P.goto(url); await P.wait_for_timeout(3000)
    ok(lid + " solo: no Class Session UI", await P.evaluate("!document.getElementById('mpClassBtn') && !document.getElementById('mpJoinBanner') && !document.getElementById('mpHost')"))
    ok(lid + " solo: zero Class Session scripts", await P.evaluate("performance.getEntriesByType('resource').filter(e => /\\/vr-mp\\/|-mp\\.js/.test(e.name)).length === 0"))
    ok(lid + " solo 1280: no horizontal overflow", await P.evaluate("document.documentElement.scrollWidth <= innerWidth + 1"), await P.evaluate("document.documentElement.scrollWidth"))
    await shot(P, lid + "-e-solo-1280.png", 500)
    await P.set_viewport_size({"width": 390, "height": 844}); await P.reload(); await P.wait_for_timeout(3000)
    ok(lid + " solo 390: no horizontal overflow", await P.evaluate("document.documentElement.scrollWidth <= 392"), await P.evaluate("document.documentElement.scrollWidth"))
    await shot(P, lid + "-e-solo-390.png", 500)
    await P.close()
    if not lab["solo_vr"]: return
    # solo VR regression and a board student with no live session: both request immersive-vr, never AR
    for extra, label in (("", "solo"), ("mplocal=1&uid=u9", "board student, no live session")):
        V = await ctx.new_page(); hook(V, lid + "-xrmock")
        await V.add_init_script("""(() => {
          window.__xrCalls = [];
          const xr = { isSessionSupported: async (m) => m === 'immersive-vr' || m === 'immersive-ar',
            requestSession: async (m, init) => { window.__xrCalls.push(m); throw new Error('mock: no headset'); },
            addEventListener() {}, removeEventListener() {} };
          try { Object.defineProperty(navigator, 'xr', { value: xr, configurable: true }); } catch (e) {}
        })()""")
        await V.goto(q(url, extra) if extra else url); await V.wait_for_timeout(4500)
        await V.evaluate("(() => { const b = document.querySelector('%s'); if (b) { b.hidden = false; b.disabled = false; b.click(); } })()" % lab["solo_vr"])
        await V.wait_for_timeout(1200)
        calls = await V.evaluate("window.__xrCalls")
        ok(lid + " " + label + ": Enter VR requests immersive-vr only", len(calls) >= 1 and all(c == "immersive-vr" for c in calls), calls)
        await V.close()

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        for lab in LABS:
            if ONLY and lab["id"] not in ONLY: continue
            print("=== " + lab["id"], flush=True)
            ctx = await b.new_context(viewport={"width": 1280, "height": 800})
            ctx.set_default_navigation_timeout(90000); ctx.set_default_timeout(45000)  # a shared box can be slow under swiftshader
            await solo(ctx, lab)
            await lab_flow(ctx, lab)
            await ctx.close()
        await b.close()
    print("CHECKS %d pass %d fail" % (len(checks) - len(fails), len(fails)), flush=True)
    print("ERRORS %d" % len(errs), flush=True)
    for e in errs: print("  ", e, flush=True)
    print("STATS " + json.dumps(stats), flush=True)
    sys.exit(1 if fails or errs else 0)

asyncio.run(main())
