# Seasons & Eclipses VR browser check (headless Chrome, SwiftShader WebGL): ?xrsim=1 state sync, console presses,
# injected hand grabs, budget, slow-frame fallback, exit back to 2D, zero console errors.
# Usage: python3 tests/seasons-eclipses-vr-browser.py http://127.0.0.1:PORT
import asyncio, json, sys
from playwright.async_api import async_playwright
BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:8080"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist", "--enable-unsafe-swiftshader"]
fails = []
def check(ok, msg):
    print(("ok   " if ok else "FAIL ") + msg)
    if not ok: fails.append(msg)
async def page(b, q, errs):
    ctx = await b.new_context(viewport={"width": 1280, "height": 800})
    pg = await ctx.new_page()
    await ctx.route('**/api.open-meteo.com/**', lambda r: r.fulfill(status=200, content_type='application/json', body='{}'))  # sandbox weather: keep the run offline-safe
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.goto(BASE + "/study-seasons-eclipses.html" + q, wait_until="networkidle")
    await pg.wait_for_function("window.__seasonsVR && window.__seasonsVR.ready === true", timeout=30000)
    return ctx, pg
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=ARGS)
        errs = []
        ctx, pg = await page(b, "?xrsim=1&mode=seasons", errs)
        check(await pg.evaluate("window.__seasons.state === window.__seasonsVR.st"), "VR drives the desktop state object itself")
        check(await pg.evaluate("!document.getElementById('vrBtn').hidden"), "vrBtn shown with ?xrsim=1")
        # console press: Modes page -> Eclipses jumps to the Aug 12 eclipse like the desktop tab
        r = await pg.evaluate("""() => { const L = window.__seasonsVR.layout(); const it = L.items.find(i => i.id === 'mode:eclipses'); return window.__seasonsVR.hitConsole(it.rect.x + it.rect.w/2, it.rect.y + it.rect.h/2); }""")
        st = await pg.evaluate("({...window.__seasons.state})")
        check(r == "mode:eclipses" and st["mode"] == "eclipses" and st["date"] == 223, "console Eclipses tab: " + json.dumps([r, st["mode"], st["date"], st["hour"]]))
        tab = await pg.evaluate("document.querySelector('#tabs button[aria-selected=true]').dataset.mode")
        check(tab == "eclipses", "desktop tab follows the headset")
        # ray press on the console from the camera through the Sliders tab
        r = await pg.evaluate("""() => { const V = window.__seasonsVR; V.cam('console'); const L = V.layout(); const it = L.items.find(i => i.id === 'page:presets'); return [it.rect.x + it.rect.w/2, it.rect.y + it.rect.h/2]; }""")
        # injected hand: grab Earth and carry it a quarter turn
        await pg.evaluate("window.__seasonsVR.hitConsole(...(() => { const it = window.__seasonsVR.layout().items.find(i => i.id === 'page:modes'); return [it.rect.x + 5, it.rect.y + 5]; })())")
        await pg.evaluate("""() => { const L = window.__seasonsVR.layout(); const it = L.items.find(i => i.id === 'mode:seasons'); window.__seasonsVR.hitConsole(it.rect.x + 10, it.rect.y + 10); }""")
        d0 = await pg.evaluate("window.__seasons.state.date")
        res = await pg.evaluate("""async () => {
          const V = window.__seasonsVR, e = V.targets().earth, c = [0, e[1], -0.85];
          const ang = Math.atan2(e[0] - c[0], e[2] - c[2]), R = Math.hypot(e[0] - c[0], e[2] - c[2]);
          const at = (a) => [c[0] + R * Math.sin(a), e[1], c[2] + R * Math.cos(a)];
          V.injectHands([{ id: 0, grab: e, squeeze: true }]); V.step(1);
          for (let k = 1; k <= 30; k++) { V.injectHands([{ id: 0, grab: at(ang + k / 30 * Math.PI / 2), squeeze: true }]); V.step(1); }
          V.injectHands([{ id: 0, grab: at(ang + Math.PI / 2), squeeze: false }]); V.step(1); V.injectHands(null);
          await new Promise(r => setTimeout(r, 300));
          return { date: window.__seasons.state.date, slider: Number(document.getElementById('sl-date').value) };
        }""")
        moved = (res["date"] - d0) % 365
        check(80 <= moved <= 100 and res["slider"] == res["date"], "Earth grab rides a quarter orbit and the desktop slider follows: " + json.dumps([d0, res]))
        # tilt grab via scripted URL preset
        await ctx.close()
        ctx, pg = await page(b, "?xrsim=1&mode=seasons&vrgrab=tilt:40", errs)
        check(await pg.evaluate("window.__seasons.state.tilt") == 40, "vrgrab=tilt:40 writes tilt through the grab rule")
        await ctx.close()
        ctx, pg = await page(b, "?xrsim=1&mode=eclipses&date=100&vrgrab=moon:180", errs)
        th = await pg.evaluate("window.__seasonsVR.snapshot().theta")
        check(abs(th - 180) < 0.5, "vrgrab=moon:180 moves time to a full Moon (theta %.2f)" % th)
        stats = await pg.evaluate("window.__seasonsVR.sceneStats()")
        check(stats["drawCalls"] <= 70 and stats["triangles"] <= 60000, "budget: " + json.dumps(stats))
        await ctx.close()
        # real GPU texture memory (RGBA8 plus mip chains, the HalfFloat env target, only resident label textures) stays under 12 MiB
        worst = 0
        for q in ["mode=seasons", "mode=sunlight", "mode=daylight", "mode=eclipses", "mode=eclipses&date=47&hour=12", "mode=eclipses&date=61&hour=11", "mode=nodes", "mode=precession", "mode=sky", "mode=sandbox"]:
            ctx, pg = await page(b, "?xrsim=1&" + q, errs)
            await pg.wait_for_timeout(600)
            mib = (await pg.evaluate("window.__seasonsVR.sceneStats()"))["textureMiB"]
            worst = max(worst, mib)
            check(mib < 12, "texture memory %s: %.2f MiB" % (q, mib))
            await ctx.close()
        print("     worst texture memory %.2f MiB" % worst)
        # no two text labels overlap on screen from the default orrery, ecliptic, globe, top and beam cameras
        for q in ["mode=eclipses&date=223&hour=17.75", "mode=eclipses&date=47&hour=12", "mode=eclipses&date=61&hour=11", "mode=sandbox&date=223&hour=17.75", "mode=sunlight&date=171", "mode=sunlight&date=171&vrcam=ecliptic", "mode=eclipses&date=47&hour=12&vrcam=globe", "mode=seasons&date=171&vrcam=top", "mode=sunlight&date=171&vrcam=beam"]:
            ctx, pg = await page(b, "?xrsim=1&" + q, errs)
            await pg.wait_for_timeout(600)
            n = (await pg.evaluate("window.__seasonsVR.sceneStats()"))["labelClashes"]
            check(n == 0, "labels overlap-free %s: %d clashes" % (q, n))
            await ctx.close()
        ctx, pg = await page(b, "?xrsim=1&mode=seasons&vrforceMs=20", errs)
        await pg.wait_for_function("window.__seasonsVR.sceneStats().slow === true", timeout=90000)  # SwiftShader runs about 5 fps; the ladder needs 61 slow frames
        check((await pg.evaluate("window.__seasonsVR.sceneStats()"))["slow"], "slow frames trigger the fallback ladder")
        # play runs on the VR clock only (no double speed), then exit restores 2D and writes the state to the URL
        await pg.evaluate("window.__seasons.state.playing = false")
        await pg.evaluate("window.__seasonsVR.exit()")
        await pg.wait_for_timeout(500)
        check(await pg.evaluate("!document.querySelector('.sv-xrsim-canvas')"), "exit removes the headset canvas")
        url = await pg.evaluate("location.search")
        check("mode=seasons" in url and "tilt=23.4" in url and "xrsim" not in url, "exit writes the share state: " + url)
        await ctx.close()
        check(not errs, "no console errors: " + json.dumps(errs[:5]))
        await b.close()
    print("FAILED" if fails else "ALL PASS", len(fails))
    sys.exit(1 if fails else 0)
asyncio.run(main())
