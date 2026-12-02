"""Stellar Life Cycle VR v2: no text overlaps on desktop (1280x800) or phone (390x844), in the page and in the 3D scene.
Also checks the nebula's white dwarf note shows with the nebula and nowhere else.
Leo round 7: the headset gallery (?xrsim=1, the default standing spot: eye at 1.6 m, 90 deg view) has no floating title, no
overlapping labels, and nothing under the lectern, whose top edge sits at least 3 deg below the shelf; and the 15 Sun supernova is the
brightest object in its lane with a near-#FDF3F1 centre. Leo round 8: its brightness falls steadily from the core to the limb
(no darker ring: the ring-by-ring profile never dips by more than a few levels before rising again), and the headset check runs
for a standing (1.6 m) and a seated (1.2 m) eye.
Checks every stage of every mass at three moments: DOM text never overlaps other DOM text, 3D labels never overlap each
other, and no 3D label sits under the page's cards (the panel, the H-R card, the top bar). Also checks that the H-R card's
in-plot labels never overlap each other or a marker (they are placed by placeLabels).
Run with a static server on public/: python3 -m http.server 8799 --bind 127.0.0.1, then python3 tests/stellar-life-v2-browser.py"""
import os, sys, json
from playwright.sync_api import sync_playwright

BASE = os.environ.get("SL_BASE", "http://127.0.0.1:8799") + "/study-stellar-life.html?manual=1&shot=1"
ARGS = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--no-sandbox"]
CHROME = os.environ.get("CHROME", "/usr/bin/google-chrome")
fails = []

DOM_JS = r"""() => {
  const out = []; const vw = innerWidth, vh = innerHeight;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n; while ((n = walker.nextNode())) {
    if (!n.textContent.trim()) continue; const el = n.parentElement; if (!el || el.closest("canvas,script,style,noscript,[hidden],details:not([open]) > :not(summary)")) continue;
    if (el.checkVisibility && !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const rg = document.createRange(); rg.selectNodeContents(n);
    for (const r of rg.getClientRects()) {
      let x0 = Math.max(r.left, 0), y0 = Math.max(r.top, 0), x1 = Math.min(r.right, vw), y1 = Math.min(r.bottom, vh);
      for (let a = el; a && a !== document.body; a = a.parentElement) { const cs = getComputedStyle(a); if (cs.overflowX !== "visible" || cs.overflowY !== "visible") { const b = a.getBoundingClientRect(); x0 = Math.max(x0, b.left); y0 = Math.max(y0, b.top); x1 = Math.min(x1, b.right); y1 = Math.min(y1, b.bottom); } }
      if (x1 - x0 > 2 && y1 - y0 > 2) out.push({ t: n.textContent.trim().slice(0, 40), x: x0, y: y0, w: x1 - x0, h: y1 - y0, id: out.length, el: el.tagName + "." + el.className });
    }
  }
  const cards = ["#slPanel", "#slHR", "#slTop", ".sl-hrcard", ".sl-top", ".sl-panel"].map((s) => document.querySelector(s)).filter((e) => e && e.checkVisibility && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }))
    .map((e) => { const b = e.getBoundingClientRect(); return { t: e.id || e.className, x: b.left, y: b.top, w: b.width, h: b.height }; }).filter((b) => b.w > 0 && b.h > 0);
  return { text: out, cards };
}"""

def ov(a, b, pad=1):
    return a["x"] < b["x"] + b["w"] - pad and b["x"] < a["x"] + a["w"] - pad and a["y"] < b["y"] + b["h"] - pad and b["y"] < a["y"] + a["h"] - pad

def check_page(pg, label):
    d = pg.evaluate(DOM_JS); T = d["text"]
    for i in range(len(T)):
        for j in range(i + 1, len(T)):
            if ov(T[i], T[j], 2): fails.append(f"{label}: DOM text '{T[i]['t']}' overlaps '{T[j]['t']}'")
    L = pg.evaluate("__stellar.labelRects()")
    vw, vh = pg.evaluate("[innerWidth, innerHeight]")
    for i in range(len(L)):
        a = L[i]
        if a["x"] + a["w"] < 0 or a["x"] > vw or a["y"] + a["h"] < 0 or a["y"] > vh: continue
        for j in range(i + 1, len(L)):
            if ov(a, L[j], 2): fails.append(f"{label}: 3D label '{a['text']}' overlaps '{L[j]['text']}'")
        for c in d["cards"]:
            if ov(a, c, 4): fails.append(f"{label}: 3D label '{a['text']}' sits under {c['t']}" + (f" (label {round(a['x'])},{round(a['y'])} {round(a['w'])}x{round(a['h'])}; card {round(c['x'])},{round(c['y'])} {round(c['w'])}x{round(c['h'])})" if os.environ.get("SL_DEBUG") else ""))
    if os.environ.get("SL_DEBUG"): print(label, len(T), "texts", len(L), "labels", [l["text"] for l in L], len(d["cards"]), "cards")
    if pg.evaluate("__stellar.life.fresh") and pg.evaluate("__stellar.flow.st.screen") == "stage": fails.append(f"{label}: the dolly never left its first frame (fresh stayed true)")
    hr = pg.evaluate("window.__stellarHRLabels || []")
    for i in range(len(hr)):
        for j in range(i + 1, len(hr)):
            if ov(hr[i], hr[j], 0): fails.append(f"{label}: H-R label '{hr[i]['text']}' overlaps '{hr[j]['text']}'")

STAGES = json.loads(os.environ.get("SL_STAGES", "null") or "null")

def run(w, h, tag, mobile=False):
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=ARGS)
        pg = b.new_page(viewport={"width": w, "height": h}, is_mobile=mobile, has_touch=mobile, device_scale_factor=1)
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(BASE); pg.wait_for_function("window.__stellar && window.__stellar.flow", timeout=60000)
        n = 0; seen_wd = [0]
        if not STAGES:   # the gallery at rest and with each lane picked (phone: the first tap opens a lane and shows its stage names)
            for f in [-1, 0, 1, 2, 3, 4]:
                pg.evaluate(f"__stellar.lanes.focus = {f}")
                for k in range(24): pg.evaluate(f"__stellar.renderAt({k}/20, 0.05)")
                check_page(pg, f"{tag} gallery focus={f}"); n += 1
                if pg.evaluate("document.documentElement.scrollWidth") > w: fails.append(f"{tag} gallery: sideways scroll")
        plan = STAGES
        if not plan:
            plan = []
            for m in ["0.2", "1", "3", "15", "40"]:
                ids = pg.evaluate(f"(() => {{ __stellar.goto('{m}', 'F1', 0); return __stellar.flow.st.stages.map((s) => s.id); }})()")
                plan += [[m, s] for s in ids]
        for m, sid in plan:
            for t in (0.1, 0.6, 1.0):
                pg.evaluate(f"__stellar.goto('{m}','{sid}',{t})")
                for k in range(24): pg.evaluate(f"__stellar.renderAt({k}/20, 0.05)")
                check_page(pg, f"{tag} {m} {sid} t={t}"); n += 1
                # Dec 2026: nothing floats over the model in the journey: no 3D label at all (the scale, orbit and remnant notes are on the panel)
                L3 = pg.evaluate("__stellar.labelRects()")
                if L3: fails.append(f"{tag} {m} {sid} t={t}: floating 3D text in the journey: {[l['text'] for l in L3]}")
                sc = pg.evaluate("window.__stellarUI && window.__stellarUI.scale")
                if not sc or not sc.get("head"): fails.append(f"{tag} {m} {sid} t={t}: no scale card on the panel")
                # Tesla round 4: the "White dwarf, enlarged, not to scale" note shows with the nebula (fully grown by t=1) and nowhere else (now on the panel card)
                neb = pg.evaluate("__stellar.life.neb.g.visible"); wd = any(n.startswith("White dwarf: enlarged") for n in ((sc or {}).get("notes") or []))
                if wd and not neb: fails.append(f"{tag} {m} {sid} t={t}: white dwarf note without the nebula on screen")
                if neb and t == 1.0 and not wd: fails.append(f"{tag} {m} {sid} t={t}: the nebula's white dwarf note is missing")
                seen_wd[0] += wd
        if not STAGES and not seen_wd[0]: fails.append(f"{tag}: the white dwarf note never showed")
        for e in errs: fails.append(f"{tag}: page error {e}")
        b.close()
        return n

LANE_JS = r"""() => { const S = __stellar, c = S.camera, L = S.lanes, V = c.position.constructor; L.root.updateMatrixWorld(true); const right = new V(1, 0, 0).applyQuaternion(c.getWorldQuaternion(new c.quaternion.constructor())); const out = [];
  for (const ln of L.lanes) for (const it of ln.items) { const w = it.o.g.getWorldPosition(new V()), s = it.o.g.getWorldScale(new V()).x, v = w.clone().project(c), e = w.clone().addScaledVector(right, s).project(c);
    out.push({ i: ln.i, k: it.s.k, x: (v.x + 1) / 2 * innerWidth, y: (1 - v.y) / 2 * innerHeight, r: Math.abs(e.x - v.x) / 2 * innerWidth }); } return out; }"""
PANEL_JS = r"""() => { const P = __stellar.panel, c = __stellar.camera, V = c.position.constructor; P.mesh.updateMatrixWorld(true); P.mesh.geometry.computeBoundingBox(); const bb = P.mesh.geometry.boundingBox, g = { width: bb.max.x - bb.min.x, height: 2 * bb.max.y }, gb = bb.min.y;
  const pr = (x, y) => { const v = P.mesh.localToWorld(new V(x, y, 0)).project(c); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; };
  const a = pr(-g.width / 2, g.height / 2 + 0.05), b = pr(g.width / 2, g.height / 2 + 0.05), e = c.getWorldPosition(new V()), m = P.mesh.getWorldPosition(new V()), d = Math.hypot(m.x - e.x, m.z - e.z);
  return { x: a[0], y: Math.min(a[1], b[1]), w: b[0] - a[0], h: innerHeight - Math.min(a[1], b[1]), visible: P.mesh.visible, botY: P.mesh.localToWorld(new V(0, gb, 0)).y, fitH: P.fitH, dist: d, down: Math.atan2(e.y - m.y, d) * 180 / Math.PI }; }"""

def run_extras():
    import io, math
    from PIL import Image
    n = 0
    with sync_playwright() as p:
        b = p.chromium.launch(executable_path=CHROME, args=ARGS)
        # the 15 Sun supernova: the brightest object in its lane (mean luminance over each drawn disc), its centre near #FDF3F1
        pg = b.new_page(viewport={"width": 1280, "height": 800}); pg.goto(BASE); pg.wait_for_function("window.__stellar && window.__stellar.flow", timeout=60000)
        pg.add_style_tag(content="body > *:not(canvas){visibility:hidden!important}"); pg.evaluate("__stellar.flow.toHub()")
        for k in range(40): pg.evaluate(f"__stellar.renderAt({k}/20, 0.05)")
        im = Image.open(io.BytesIO(pg.screenshot())).convert("RGB"); px = im.load(); items = [q for q in pg.evaluate(LANE_JS) if q["i"] == 3]
        def mean_lum(q):
            tot = cnt = 0; r = max(2, q["r"])
            for y in range(int(q["y"] - r), int(q["y"] + r) + 1):
                for x in range(int(q["x"] - r), int(q["x"] + r) + 1):
                    if (x - q["x"]) ** 2 + (y - q["y"]) ** 2 <= r * r: c = px[x, y]; tot += 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; cnt += 1
            return tot / max(1, cnt)
        lum = {q["k"] + str(i): mean_lum(q) for i, q in enumerate(items)}; sn = [q for q in items if q["k"] == "sn"][0]; c = px[int(sn["x"]), int(sn["y"])]
        if max(lum, key=lum.get) != "sn2": fails.append(f"15 Suns lane: the supernova is not the brightest object ({ {k: round(v) for k, v in lum.items()} })")
        if max(abs(c[0] - 0xFD), abs(c[1] - 0xF3), abs(c[2] - 0xF1)) > 24: fails.append(f"15 Suns supernova centre {c} is not near #FDF3F1")
        if os.environ.get("SL_DEBUG"): print("15 Suns lane mean luminance", {k: round(v, 1) for k, v in lum.items()}, "supernova centre", c)
        pg.close(); n += 1
        # the close-up (3x): mean luminance ring by ring from the centre to 0.9 of the radius; a "dip" is how far a ring falls below
        # both the brightest ring inside it and the brightest ring outside it (a darker band between the core and the limb)
        pg = b.new_page(viewport={"width": 1280, "height": 800}, device_scale_factor=3); pg.goto(BASE); pg.wait_for_function("window.__stellar && window.__stellar.flow", timeout=60000)
        pg.add_style_tag(content="body > *:not(canvas){visibility:hidden!important}"); pg.evaluate("__stellar.flow.toHub()")
        for k in range(40): pg.evaluate(f"__stellar.renderAt({k}/20, 0.05)")
        sn = [q for q in pg.evaluate(LANE_JS) if q["k"] == "sn"][0]; R = sn["r"]; im = Image.open(io.BytesIO(pg.screenshot(clip={"x": sn["x"] - R, "y": sn["y"] - R, "width": 2 * R, "height": 2 * R}))).convert("RGB"); px = im.load(); c0 = im.width / 2
        rings = [[0.0, 0] for _ in range(18)]
        for y in range(im.height):
            for x in range(im.width):
                f = math.hypot(x + 0.5 - c0, y + 0.5 - c0) / c0
                if f < 0.9: c = px[x, y]; k = int(f / 0.05); rings[k][0] += 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; rings[k][1] += 1
        prof = [t / max(1, m) for t, m in rings]; dip = max(min(max(prof[:i]), max(prof[i + 1:])) - prof[i] for i in range(1, len(prof) - 1))
        if dip > 6: fails.append(f"15 Suns supernova close-up: the brightness dips by {dip:.1f} between the core and the limb (a darker ring); profile {[round(v) for v in prof]}")
        if prof[0] < max(prof) - 0.5: fails.append(f"15 Suns supernova close-up: the core is not the brightest ring; profile {[round(v) for v in prof]}")
        if os.environ.get("SL_DEBUG"): print("15 Suns supernova profile", [round(v, 1) for v in prof], "dip", round(dip, 1))
        pg.close(); n += 1
        for eye in (1.6, 1.2): n += headset(b, eye)
        b.close()
    return n

def headset(b, eye):
        """The headset gallery from the default spot, standing (1.6 m eye) or seated (1.2 m)."""
        import math
        tag = f"headset gallery ({'standing' if eye >= 1.5 else 'seated'}, {eye} m eye)"
        pg = b.new_page(viewport={"width": 1024, "height": 1024}); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.goto(BASE + f"&xrsim=1&xr_eye={eye}"); pg.wait_for_function("window.__stellar && window.__stellar.flow", timeout=60000)
        for k in range(40): pg.evaluate(f"__stellar.renderAt({k}/20, 0.05)")
        deg = lambda y: math.degrees(math.atan((512 - y) / 512))
        L = pg.evaluate("__stellar.labelRects()"); P = pg.evaluate(PANEL_JS); D = [{"x": q["x"] - q["r"], "y": q["y"] - q["r"], "w": 2 * q["r"], "h": 2 * q["r"], "text": q["k"]} for q in pg.evaluate(LANE_JS)]
        if any("Pick a star" in l["text"] for l in L): fails.append(f"{tag}: the floating title is back (the lectern carries it)")
        for i in range(len(L)):
            for j in range(i + 1, len(L)):
                if ov(L[i], L[j], 2): fails.append(f"{tag}: label '{L[i]['text']}' overlaps '{L[j]['text']}'")
        if not P["visible"]: fails.append(f"{tag}: the lectern is not showing")
        for r in L + D:
            if ov(r, P, 0): fails.append(f"{tag}: '{r['text']}' sits under the lectern")
        bottom = max(r["y"] + r["h"] for r in L + D); gap = deg(bottom) - deg(P["y"])
        if gap < 3: fails.append(f"{tag}: the lectern's top edge is only {gap:.1f} deg below the shelf (needs 3)")
        if not (120 <= P["fitH"] < 922): fails.append(f"{tag}: the lectern card is {P['fitH']} px tall, not fitted to its text (Leo round 9)")
        if P["botY"] < 0.35: fails.append(f"{tag}: the lectern's bottom edge is only {P['botY']:.2f} m above the floor (needs 0.35)")
        if os.environ.get("SL_DEBUG"): print(f"{tag}: shelf {deg(min(r['y'] for r in L + D)):.1f} to {deg(bottom):.1f} deg, lectern top {deg(P['y']):.1f} deg (gap {gap:.1f}), {P['dist']:.2f} m out, centre {P['down']:.1f} deg down, bottom {P['botY']:.2f} m above the floor, card {P['fitH']} of 922 px")
        for e in errs: fails.append(f"{tag}: page error {e}")
        pg.close(); return 1

if __name__ == "__main__":
    total = run(1280, 800, "desktop") + run(390, 844, "phone", mobile=True) + (run_extras() if not STAGES else 0)
    seen = []
    for f in fails:
        if f not in seen: seen.append(f)
    print(f"checked {total} states; {len(seen)} overlap(s)")
    for f in seen[:80]: print("FAIL", f)
    sys.exit(1 if seen else 0)
