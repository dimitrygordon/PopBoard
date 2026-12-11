/* login-jelly.js — pure geometry for the squishy primary button on the login cards.
   No DOM access here; login-alive.js feeds it rects and draws the result.
   A pill outline is sampled as N points; points that land inside a stationary
   obstacle (an input above, a pill link below) are pushed out along Y onto the
   obstacle's rounded surface, so the pill bends around it instead of overlapping. */
(function (root) {
  "use strict";

  /* ===================== SQUISH COLOR + GEL: DESIGN CONFIG =====================
     Swap Leo's specs here; the drawing code in login-alive.js only reads this object.
     s = squish 0..1 (smoothed), e = easeOutCubic(s). Stop colors = mix(BASE, target, e). */
  var SQUISH_FX = {
    enabled: true,
    base: null,                 // null = read the button's own blue (--accent) from CSS
    // squish amount: largest distance (px) any outline point was pushed by an obstacle, / fullSquishPx
    fullSquishPx: 20,           // displacement (px) that counts as s = 1
    smoothMs: 90,               // temporal smoothing of s while it rises
    releaseMs: 450,             // ease back to BASE after release (follows the wobble)
    // gradient: linear, from the compressed side (warm) to the far side
    gradient: [
      { at: 0,    color: "#FFE7A3" },
      { at: 0.22, color: "#FFC46B" },
      { at: 0.48, color: "#6FB6FF" },
      { at: 0.75, color: null },   // null = BASE
      { at: 1,    color: "#2A3F9E" }
    ],
    angleSmoothMs: 120,
    cursorPull: 0,              // 0..1: how much the cursor direction tilts the axis when no obstacle pushes (0 = obstacle only)
    // gel bubbles
    bubbles: { count: 8, rMin: 1.5, rMax: 4, opacity: 0.35, highlightR: 1, highlightOpacity: 0.8,
               compressedBias: 0.6, loopSecMin: 6, loopSecMax: 10, rise: 0.55, fadeMs: 200, drift: true },
    // sheen: elliptical radial highlight along the top edge
    sheen: { opacity: 0.45, widthMin: 0.60, widthMax: 0.85, height: 0.42, stretch: 0.25 },
    // inner glow on the compressed side (inset)
    innerGlow: { color: "255,231,163", opacity: 0.5, blur: 8 },
    // optional grain (feTurbulence, pre-rendered once, only opacity animates)
    grain: { enabled: true, baseFrequency: 0.9, opacity: 0.06 },
    // label
    label: { shadow: "0 1px 2px rgba(20,40,120,ALPHA), 0 0 6px rgba(20,40,120,ALPHA)", alpha: 0.7 }
  };
  /* ============================================================================= */

  /* ============ TIME OF DAY: DESIGN CONFIG (Leo) ============
     Join's gradient stops and rest colour vary by the landing sky's time of day (login-sky.js sun altitude for the
     visitor's location). Only colours vary; the squish mechanics above are unchanged.
     Each phase: stops at 0/22/48/75/100% (75% = BASE). Phases blend continuously along the sun's altitude. */
  var TOD = {
    enabled: true,
    param: "tod",               // URL override: ?tod=dawn|day|golden|dusk|night (or ?sky=dawn|day|dusk|night, the sky's own debug flag)
    // sun altitude (degrees) where each phase is pure. rising = morning, setting = evening.
    keys: {
      rising:  [[-16, "night"], [-3, "dawn"], [5, "golden"], [18, "day"]],
      setting: [[-16, "night"], [-3, "dusk"], [5, "golden"], [18, "day"]]
    },
    phases: {
      dawn:   { stops: ["#FFD9C7", "#FFB38A", "#9CC9FF", null, "#5B6FD6"] },
      day:    { stops: ["#FFE7A3", "#FFC46B", "#6FB6FF", null, "#2A3F9E"] },
      golden: { stops: ["#FFE08A", "#FF9F43", "#8FB8FF", null, "#3A3C8F"] },
      dusk:   { stops: ["#FFC2D1", "#E77FA8", "#8E7CE0", null, "#2B2466"] },
      night:  { stops: ["#EAF1FF", "#A9C4FF", "#4F6BD8", null, "#0E1440"], stars: true }
    },
    // rest BASE = mix(today's blue, tint, amount * phase weight)
    baseTint: { dusk: { color: "#3B5BDB", amount: 0.08 }, night: { color: "#2A44B8", amount: 0.12 } },
    teacherRim: { stop: 1, opacity: 0.30 },   // Teacher Login frosted rim picks up the phase's 22% stop at 30% opacity
    stars: { count: 14, rMin: 0.5, rMax: 1.1, twinkleSec: 2.6, twinkleDepth: 0.6 },
    labelShadowBoost: { dawn: 0.2, night: 0.2 } // extra text-shadow alpha in these phases
  };
  /* ========================================================== */

  function smooth01(t) { t = clamp01(t); return t * t * (3 - 2 * t); }

  // weights of the 5 phases for a sun altitude and rising flag; sums to 1
  function todWeights(alt, rising) {
    var ks = rising ? TOD.keys.rising : TOD.keys.setting, w = { dawn: 0, day: 0, golden: 0, dusk: 0, night: 0 }, i;
    if (alt <= ks[0][0]) { w[ks[0][1]] = 1; return w; }
    if (alt >= ks[ks.length - 1][0]) { w[ks[ks.length - 1][1]] = 1; return w; }
    for (i = 0; i < ks.length - 1; i++) {
      if (alt >= ks[i][0] && alt <= ks[i + 1][0]) {
        var t = smooth01((alt - ks[i][0]) / (ks[i + 1][0] - ks[i][0]));
        w[ks[i][1]] += 1 - t; w[ks[i + 1][1]] += t; return w;
      }
    }
    return w;
  }
  function todForced(value) {
    if (value == null || value === "") return null;
    var v = String(value).toLowerCase();
    if (TOD.phases[v]) { var w = { dawn: 0, day: 0, golden: 0, dusk: 0, night: 0 }; w[v] = 1; return w; }
    return null;
  }
  // blend the phase palettes: returns { stops: [5 rgb strings] (targets before the e-mix), baseTint:{color,amount} , night, weights }
  function todPalette(weights, base) {
    var names = ["dawn", "day", "golden", "dusk", "night"], stops = [], i, k;
    for (k = 0; k < 5; k++) {
      var acc = [0, 0, 0];
      for (i = 0; i < names.length; i++) {
        var ph = TOD.phases[names[i]], c = parseColor(ph.stops[k] || base), wt = weights[names[i]] || 0;
        acc[0] += c[0] * wt; acc[1] += c[1] * wt; acc[2] += c[2] * wt;
      }
      stops.push("rgb(" + acc.map(function (x) { return Math.round(x); }).join(",") + ")");
    }
    var tintAmt = 0, tint = [0, 0, 0], tw = 0;
    Object.keys(TOD.baseTint).forEach(function (n) {
      var wt = weights[n] || 0, c = parseColor(TOD.baseTint[n].color);
      tintAmt += TOD.baseTint[n].amount * wt; tw += wt;
      tint[0] += c[0] * wt; tint[1] += c[1] * wt; tint[2] += c[2] * wt;
    });
    var tintCol = tw > 0 ? "rgb(" + tint.map(function (x) { return Math.round(x / tw); }).join(",") + ")" : base;
    return { stops: stops, restBase: mixColor(base, tintCol, tintAmt), night: weights.night || 0, weights: weights };
  }

  // Pill (stadium) outline centred on 0,0, clockwise from the left end of the top edge, ~even spacing.
  function pillPoints(w, h, n) {
    var r = Math.min(h / 2, w / 2), straight = Math.max(0, w - 2 * r);
    var per = 2 * straight + 2 * Math.PI * r, pts = [], i;
    for (i = 0; i < n; i++) {
      var s = (i / n) * per; // distance along the path, from the left end of the top edge
      var x, y;
      if (s < straight) { x = -straight / 2 + s; y = -r; }
      else if ((s -= straight) < Math.PI * r) { var a = -Math.PI / 2 + s / r; x = straight / 2 + r * Math.cos(a); y = r * Math.sin(a); }
      else if ((s -= Math.PI * r) < straight) { x = straight / 2 - s; y = r; }
      else { s -= straight; var b = Math.PI / 2 + s / r; x = -straight / 2 + r * Math.cos(b); y = r * Math.sin(b); }
      pts.push([x, y]);
    }
    return pts;
  }

  function pillArea(w, h) { var r = Math.min(h / 2, w / 2); return Math.PI * r * r + Math.max(0, w - 2 * r) * 2 * r; }

  function polyArea(p) {
    var a = 0, n = p.length, i;
    for (i = 0; i < n; i++) { var q = p[(i + 1) % n]; a += p[i][0] * q[1] - q[0] * p[i][1]; }
    return Math.abs(a) / 2;
  }

  // ob: { l, t, r, b, rad, pad, dir } with dir = -1 when the obstacle sits below the
  // shape (push up, toward -y) and +1 when it sits above (push down, toward +y).
  // Returns the y a point at x may occupy at most / least; null when x is clear of it.
  function surfaceY(ob, x) {
    var L = ob.l - ob.pad, R = ob.r + ob.pad, T = ob.t - ob.pad, B = ob.b + ob.pad;
    if (x <= L || x >= R) return null;
    var rad = Math.max(0, Math.min(ob.rad + ob.pad, (B - T) / 2, (R - L) / 2));
    var edge = ob.dir < 0 ? T : B, k = ob.dir < 0 ? 1 : -1; // k: which way the cap curves away from the edge
    var cx = x < L + rad ? L + rad : x > R - rad ? R - rad : x;
    var dx = x - cx, dy = Math.sqrt(Math.max(0, rad * rad - dx * dx));
    return edge + k * (rad - dy);
  }

  // Push one point out of one obstacle; returns true when it moved.
  function pushPoint(pt, ob) {
    var sy = surfaceY(ob, pt[0]);
    if (sy === null) return false;
    if (ob.dir < 0 ? pt[1] > sy : pt[1] < sy) { pt[1] = sy; return true; }
    return false;
  }

  function pushAll(pts, obs) {
    var moved = 0, i, j;
    for (i = 0; i < pts.length; i++) for (j = 0; j < obs.length; j++) if (pushPoint(pts[i], obs[j])) moved++;
    return moved;
  }

  // Laplacian smoothing of a closed ring, returns a new array.
  function smooth(pts, passes, alpha) {
    var cur = pts, n = pts.length, i, k;
    for (k = 0; k < passes; k++) {
      var nx = new Array(n);
      for (i = 0; i < n; i++) {
        var a = cur[(i + n - 1) % n], b = cur[(i + 1) % n], c = cur[i];
        nx[i] = [c[0] + alpha * ((a[0] + b[0]) / 2 - c[0]), c[1] + alpha * ((a[1] + b[1]) / 2 - c[1])];
      }
      cur = nx;
    }
    return cur;
  }

  // Closed Catmull-Rom spline through pts as an SVG path string.
  function toPath(pts) {
    var n = pts.length, i, d = "M" + f(pts[0][0]) + " " + f(pts[0][1]);
    for (i = 0; i < n; i++) {
      var p0 = pts[(i + n - 1) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
      d += "C" + f(p1[0] + (p2[0] - p0[0]) / 6) + " " + f(p1[1] + (p2[1] - p0[1]) / 6) + " " +
        f(p2[0] - (p3[0] - p1[0]) / 6) + " " + f(p2[1] - (p3[1] - p1[1]) / 6) + " " + f(p2[0]) + " " + f(p2[1]);
    }
    return d + "Z";
  }
  function f(v) { return Math.round(v * 100) / 100; }

  // Where a pill centred at (0,0) wants to sit: the outline translated to (cx,cy), pushed
  // out of the obstacles, widened sideways to roughly keep its area, pushed again.
  function targetShape(w, h, cx, cy, obs, n) {
    var base = pillPoints(w, h, n), pts = [], i;
    for (i = 0; i < n; i++) pts.push([base[i][0] + cx, base[i][1] + cy]);
    pushAll(pts, obs);
    var a0 = pillArea(w, h), a = polyArea(pts);
    if (a > 0 && a < a0 * 0.98) {
      var sx = Math.min(1.35, 1 + (a0 / a - 1) * 0.8), mx = 0;
      for (i = 0; i < n; i++) mx += pts[i][0];
      mx /= n;
      for (i = 0; i < n; i++) pts[i][0] = mx + (pts[i][0] - mx) * sx;
      pushAll(pts, obs);
    }
    return pts;
  }

  // ---- squish amount + color helpers ----
    function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
    function easeOutCubic(s) { s = clamp01(s); return 1 - Math.pow(1 - s, 3); }
  
    // obstacles grown by the pill's half-size, so the pill CENTRE hitting the grown edge = the pill touching it
    function centreObstacles(w, h, obs) {
      return obs.map(function (o) {
        return { l: o.l - w / 2, t: o.t - h / 2, r: o.r + w / 2, b: o.b + h / 2, rad: o.rad + Math.min(w, h) / 2, pad: o.pad, dir: o.dir };
      });
    }
  
    // Penetration (px) of the obstacle into the jelly body. The body's equilibrium is the pill's desired centre
    // pushed out of the grown obstacles (same constraint the outline uses): push depth = squish.
    // Returns { depth, nx, ny } with (nx,ny) the unit vector pointing at the compressed side.
    function bodySquish(w, h, cx, cy, obs) {
      var big = centreObstacles(w, h, obs), pt = [cx, cy], i, best = 0, bx = 0, by = 0;
      for (var pass = 0; pass < 2; pass++) {
        for (i = 0; i < big.length; i++) {
          var before = [pt[0], pt[1]];
          if (pushPoint(pt, big[i])) {
            var dx = pt[0] - before[0], dy = pt[1] - before[1], d = Math.hypot(dx, dy);
            if (d > best) { best = d; bx = -dx / d; by = -dy / d; } // compressed side faces the obstacle
          }
        }
      }
      return { depth: best, nx: bx, ny: by };
    }
  
    function parseColor(c) {
      c = String(c).trim(); var m;
      if ((m = /^#([0-9a-f]{3})$/i.exec(c))) return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16)];
      if ((m = /^#([0-9a-f]{6})$/i.exec(c))) return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
      if ((m = /^rgba?\(([^)]+)\)/i.exec(c))) { var p = m[1].split(/[ ,\/]+/).map(parseFloat); return [p[0], p[1], p[2]]; }
      return [10, 132, 255];
    }
    function mixColor(base, target, t) {
      var a = parseColor(base), b = parseColor(target), o = [];
      for (var i = 0; i < 3; i++) o.push(Math.round(a[i] + (b[i] - a[i]) * t));
      return "rgb(" + o.join(",") + ")";
    }
    // gradient stops for a given e: each stop = mix(BASE, its target, e)
    function gradientStops(cfg, base, e) {
      return cfg.gradient.map(function (g) { return { at: g.at, color: mixColor(base, g.color || base, e) }; });
    }
    // approach a value with a time constant (frame-rate independent)
    function approach(cur, tgt, dt, ms) { if (ms <= 0) return tgt; return cur + (tgt - cur) * (1 - Math.exp(-dt * 1000 / ms)); }

  var api = { TOD: TOD, todWeights: todWeights, todForced: todForced, todPalette: todPalette, SQUISH_FX: SQUISH_FX, clamp01: clamp01, easeOutCubic: easeOutCubic, bodySquish: bodySquish, parseColor: parseColor, mixColor: mixColor, gradientStops: gradientStops, approach: approach, pillPoints: pillPoints, pillArea: pillArea, polyArea: polyArea, surfaceY: surfaceY, pushPoint: pushPoint, pushAll: pushAll, smooth: smooth, toPath: toPath, targetShape: targetShape };
  // Always expose on the global (a stray global named "module" must not hide it); also export for node tests.
  root.__loginJelly = api;
  if (typeof module !== "undefined" && module && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
