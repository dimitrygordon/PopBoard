/* login-jelly.js — pure geometry for the squishy primary button on the login cards.
   No DOM access here; login-alive.js feeds it rects and draws the result.
   A pill outline is sampled as N points; points that land inside a stationary
   obstacle (an input above, a pill link below) are pushed out along Y onto the
   obstacle's rounded surface, so the pill bends around it instead of overlapping. */
(function (root) {
  "use strict";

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

  var api = { pillPoints: pillPoints, pillArea: pillArea, polyArea: polyArea, surfaceY: surfaceY, pushPoint: pushPoint, pushAll: pushAll, smooth: smooth, toPath: toPath, targetShape: targetShape };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.__loginJelly = api;
})(typeof window !== "undefined" ? window : globalThis);
