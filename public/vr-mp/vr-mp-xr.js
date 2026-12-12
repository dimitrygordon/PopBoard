// WebXR glue for Class Session: passthrough policy -> renderer, presence feed (pod-mates, teacher, proximity rings),
// HUD strip / wrist dock presses, classroom calibration capture and virtual locomotion.
// Quest 3 guard: with passthrough OFF inside immersive-ar, the quad batch draws an opaque far-plane backdrop (alpha 1)
// and the clear alpha is 1, so translucent glass, water and overlays never punch holes through to the real room.
import { createPassthrough, requestMpSession, mpXrMode } from "./vr-mp-passthrough.js";
import { unpackPose, PALETTE, TEACHER_KEY } from "./vr-mp-core.js";
import { drawHud, hudHit } from "./vr-mp-hud.js";
import { simPeers } from "./vr-mp-sim.js";

export { requestMpSession, mpXrMode };

export const SEATS = [-0.75, 0.75, -1.2, 1.2, -0.45, 0.45, -1.6, 1.6];
/** Peer k's angle on the ring, radians from the anchor's ahead (positive to the right), before the anchor's own yaw. */
// peerRing.seats (optional): the lab's own seat order in radians, for a lab whose open floor is on one side (Moving-Front Tank,
// Stellar Life); without it the classmates alternate left and right on SEATS.
const seatList = (pr) => (pr && Array.isArray(pr.seats) && pr.seats.length ? pr.seats : SEATS);
export function seatAngle(k, peerRing) { const pr = peerRing || {}, list = seatList(pr), seat = list[k % list.length]; return seat * (pr.angScale || 1) + (pr.shift || 0) + (seat > 0 ? (pr.rightShift || 0) : 0); }
export function seatRadius(k, peerRing) { return ((peerRing && peerRing.r) || 1.05) + 0.35 * Math.floor(k / seatList(peerRing).length); }
/** The ring's centre: the anchor, moved peerRing.ahead metres along the anchor's ahead (seated labs centre the arc on the
 * content in front of the seat, so the classmates sit beside it and inside the view, not out at the viewer's shoulders). */
export function ringCentre(a, peerRing) { const ah = (peerRing && peerRing.ahead) || 0, y = a.yaw || 0; return { x: a.x - Math.sin(y) * ah, z: a.z - Math.cos(y) * ah }; }
export function attachMpXr(THREE, {
  renderer, scene, camera, rt, presence,
  environment = () => [],
  anchor = () => ({ x: 0, y: 0, z: 0 }),
  backdropColor = "#0d0f12",
  reducedMotion = () => false,
  hudPose = null,
  simCount = 0,
  arSim = false,
  peerRing = null, // { r, angScale, shift, rightShift, ahead, seats }: the lab's classmate arc (Ripple Tank: wider, clear of the lamp and the Readout board)
  isAr = () => false
} = {}) {
  const role = rt.st.role === "teacher" ? "teacher" : "student";
  const pt = createPassthrough(renderer, scene, {
    environment,
    getBlendMode: () => (arSim ? "alpha-blend" : (renderer.xr && renderer.xr.getSession && renderer.xr.getSession() && renderer.xr.getSession().environmentBlendMode) || "opaque"),
    reducedMotion
  });
  if (hudPose) { presence.hud.position.set(...hudPose.pos); presence.hud.rotation.set(hudPose.pitch || 0, hudPose.yaw || 0, 0, "YXZ"); presence.hud.scale.setScalar(hudPose.scale || 1); }
  presence.showHud(true);
  let page = 0, hover = null, lastKey = "", lastDraw = 0, pick = null;
  const present = () => (rt.st.joined || []).filter((j) => j.data && Date.now() - (j.data.ts || 0) < 60e3).map((j) => j.id).sort();
  const redraw = (force) => {
    const s = rt.st, now = performance.now();
    const key = JSON.stringify([s.live, s.ended, s.sess && [s.sess.phase, s.sess.ctl, s.sess.panic, s.sess.pairing && s.sess.pairing.on, s.sess.passthroughForced], s.mode, s.passthrough, s.needHelp, s.dockPick, s.pod && s.pod.baton, s.teacherInPod, (s.joined || []).length, page, hover]);
    if (key === lastKey || (!force && now - lastDraw < 100)) return; // <= 10 Hz repaint
    lastKey = key; lastDraw = now;
    drawHud(presence.hudCanvas.getContext("2d"), rt, { page, hover }); presence.hudDirty();
  };
  const offRt = rt.on(() => redraw(false)); redraw(true);
  // the strip draws Oswald on a canvas: a page whose DOM never used it yet (headset previews hide the page HUD) gets the
  // fallback face on the first paint, so repaint once the face is in
  if (typeof document !== "undefined" && document.fonts && document.fonts.load) Promise.all([document.fonts.load("600 56px Oswald"), document.fonts.load("700 56px Oswald")]).then(() => { lastKey = ""; redraw(true); }, () => {});

  function press(act) {
    if (role === "teacher") {
      const T = rt.teacher, s = rt.st.sess;
      if (act === "more") { page = (page + 1) % 3; return; }
      if (!s) return;
      const pods = rt.st.pods, nextPod = (cur) => { const i = pods.findIndex((p) => p.id === cur); return pods.length ? pods[(i + 1) % pods.length].id : null; };
      // page 1 cycle: Demo Lock -> Co-Pilot (the student picked on the Director Console, else the first present) -> Open Lab
      if (act === "ctl") {
        const who = pick || s.copilotStudentId || present()[0];
        const next = s.ctl === "demo" && who ? "copilot" : s.ctl === "demo" || s.ctl === "copilot" ? "open" : "demo";
        T.setCtl(next, who).catch(() => {});
      }
      // Co-Pilot cycle (2SOC catch 5): step through present students here, never by tapping pills on Stage
      else if (act === "pick") {
        const ids = present(); if (!ids.length) return;
        pick = ids[(ids.indexOf(pick || s.copilotStudentId) + 1) % ids.length];
        rt.st.dockPick = rt.label(pick).split(" ")[0].slice(0, 6);
        if (s.ctl === "copilot") T.setCtl("copilot", pick).catch(() => {});
      }
      else if (act === "snap") T.pushSnapshot().catch(() => {});
      else if (act === "freeze") T.freeze(!(s.panic && s.panic.on)).catch(() => {});
      else if (act === "pods") T.sendToPods("pairs").catch(() => {});
      else if (act === "pull") T.pullBack().catch(() => {});
      else if (act === "spot") { const id = nextPod(s.spotlightPodId); if (id) T.spotlight(id).catch(() => {}); }
      else if (act === "peek") { const id = nextPod(rt.st.peek && rt.st.peek.podId); if (id) T.peek(id); }
      else if (act === "end") T.end().catch(() => {});
      else if (act === "room") T.passthrough(!s.passthroughForced).catch(() => {});
      else if (act === "pair") (s.pairing && s.pairing.on ? T.stopPairing() : T.startPairing()).catch(() => {});
      else if (act === "lock") T.lockProximity().catch(() => {});
      return;
    }
    const S = rt.student;
    if (act === "room") S.togglePassthrough();
    else if (act === "help") S.needHelp(!rt.st.needHelp);
    else if (act === "align") { const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera; const p = new THREE.Vector3(), q = new THREE.Quaternion(); cam.getWorldPosition(p); cam.getWorldQuaternion(q); const e = new THREE.Euler().setFromQuaternion(q, "YXZ"); S.align({ x: p.x, z: p.z }, e.y); }
  }

  const v = new THREE.Vector3();
  let lastPeers = [], lastCam = null;
  function feed(t) {
    const s = rt.st, a = anchor(), peers = [], rings = [], tethers = [];
    // pod-mates (and the visible teacher) on an arc on the far side of the bench, facing it; never inside the bench
    const list = (s.presence || []).map((p) => ({ id: p.id, data: p.data }));
    const sims = simCount ? simPeers(simCount, t) : [];
    // seats on the far side of the bench, alternating left and right of the readout board, facing the tank; anchor.yaw turns
    // the arc with a rig that is placed at the viewer (yaw 0 for fixed benches such as the Ripple Tank)
    const c0 = ringCentre(a, peerRing);
    const place = (k) => { const ang = seatAngle(k, peerRing) - (a.yaw || 0), r = seatRadius(k, peerRing); return { x: c0.x + Math.sin(ang) * r, z: c0.z - Math.cos(ang) * r, yaw: -ang }; };
    list.forEach((p, k) => {
      const pose = p.data && p.data.pose ? unpackPose(p.data.pose) : null, sl = place(k);
      const isT = p.id === TEACHER_KEY, color = isT ? "#FFB300" : (s.pod && s.pod.color) || PALETTE[(k + 1) % PALETTE.length];
      const hy = pose && pose.head[1] > 0.5 ? pose.head[1] : 1.45;
      peers.push({ id: p.id, label: isT ? "Teacher" : (s.pod && s.pod.labels && s.pod.labels[p.id]) || (p.data && p.data.label) || rt.label(p.id), color, role: isT ? "teacher" : s.pod && s.pod.baton === p.id && !s.teacherInPod ? "driver" : "observer", world: [sl.x, hy, sl.z], rot: [0, sl.yaw, 0], rh: pose ? [Math.cos(sl.yaw) * 0.2, -0.32, -Math.sin(sl.yaw) * 0.2] : null, lh: pose ? [-Math.cos(sl.yaw) * 0.2, -0.32, Math.sin(sl.yaw) * 0.2] : null });
    });
    sims.forEach((p, k) => { const sl = place(list.length + k); peers.push({ id: p.id, label: p.label, color: p.color, role: p.role, world: [sl.x, 1.45 + p.bob, sl.z], rot: [0, sl.yaw, 0], rh: [Math.cos(sl.yaw) * 0.2, -0.32, -Math.sin(sl.yaw) * 0.2], lh: [-Math.cos(sl.yaw) * 0.2, -0.32, Math.sin(sl.yaw) * 0.2] }); });
    // proximity rings + tethers around me on the floor (classroom cm -> metres relative to my own position)
    const pv = s.preview;
    if (s.live && s.sess && s.sess.pairing && s.sess.pairing.on && pv) {
      const cam = renderer.xr.isPresenting ? renderer.xr.getCamera() : camera; cam.getWorldPosition(v);
      const mine = (pv.clusters || []).find((c) => c.members.some((m) => m.id === s.me.studentId));
      const meP = (mine && mine.members.find((m) => m.id === s.me.studentId)) || (s.pos ? { x: s.pos.x, z: s.pos.z } : { x: 0, z: 150 });
      const W = (m) => [v.x + (m.x - meP.x) / 100, 0.012, v.z + (m.z - meP.z) / 100];
      for (const c of pv.clusters || []) {
        for (const m of c.members) { const w = W(m); rings.push({ x: w[0], y: w[1], z: w[2], color: c.alone ? "#93A0AC" : c.color, radius: 0.35, mine: c === mine, alpha: c === mine ? 0.55 : 0.35 }); }
        for (const tt of c.tethers || []) { const p1 = c.members.find((m) => m.id === tt.a), p2 = c.members.find((m) => m.id === tt.b); if (p1 && p2) tethers.push({ a: W(p1), b: W(p2), color: c.color, capped: c.capped, near: tt.near }); }
        // name pills for my cluster-mates (and the nearest others) at ring height
        for (const m of c.members) if (m.id !== s.me.studentId && (c === mine || rings.length <= 16)) { const w = W(m); peers.push({ id: "ring-" + m.id, label: m.label || rt.label(m.id), color: c.color, pillOnly: true, at: [w[0], 0.32, w[2]] }); }
      }
    }
    lastPeers = peers;
    presence.setPeers(peers); presence.setRings(rings); presence.setTethers(tethers);
    // opaque far-plane backdrop whenever passthrough is OFF inside an immersive-ar (alpha-blend) session
    presence.setBackdrop(!s.passthrough.on && (isAr() || arSim) ? backdropColor : null);
  }

  return {
    presence, passthrough: pt,
    get peerRing() { return peerRing; }, // test hook: the lab's classmate arc
    get page() { return page; }, set page(x) { page = x % 3; redraw(true); },
    applyPolicy() {
      const want = !!rt.st.passthrough.on;
      if (want !== pt.on) pt.setPassthrough(want);
      if (!want && renderer.getClearAlpha && renderer.getClearAlpha() !== 1) renderer.setClearAlpha(1);
    },
    frame(dt, cam, t = performance.now() / 1000) { lastCam = cam || camera; this.applyPolicy(); feed(t); presence.frame(dt, lastCam); redraw(false); },
    /** Test hook: where each classmate bust and its name pill land in the last frame's view (NDC, -1..1 is on screen). */
    framing() {
      const cam = lastCam || camera; cam.updateMatrixWorld(); const right = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      const pos = cam.getWorldPosition(new THREE.Vector3()), dir = cam.getWorldDirection(new THREE.Vector3()), r3 = (q) => q.toArray().map((n) => +n.toFixed(3));
      return { cam: { pos: r3(pos), dir: r3(dir), fov: cam.fov, aspect: +(cam.aspect || 0).toFixed(3) }, anchor: anchor(), peers: lastPeers.filter((p) => p.world).map((p) => {
        const [x, y, z] = p.world, pts = [[0, -0.3, 0], [0, 0.12, 0], [-0.2, 0.2, 0], [0.2, 0.2, 0], [0, 0.26, 0]].map(([dx, dy]) => new THREE.Vector3(x + right.x * dx, y + dy, z + right.z * dx).project(cam));
        const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].map((n) => +n.toFixed(3));
        return { id: p.id, label: p.label, world: p.world.map((n) => +n.toFixed(3)), box, inFrame: pts.every((q) => q.z < 1 && Math.abs(q.x) <= 0.97 && Math.abs(q.y) <= 0.97) };
      }) };
    },
    captures(ray, raycaster) { return presence.captures(ray, raycaster); },
    /** A select on the HUD: returns the pressed id (or null when the ray is not on the HUD). */
    select(ray, raycaster) {
      const hit = presence.hudHit(ray, raycaster); if (!hit) return null;
      const it = hudHit(role, page, hit.px, hit.py); if (!it) return "hud";
      press(it.id); redraw(true); return it.id;
    },
    hoverAt(ray, raycaster) { const hit = presence.hudHit(ray, raycaster); const it = hit ? hudHit(role, page, hit.px, hit.py) : null; const id = it ? it.id : null; if (id !== hover) { hover = id; redraw(true); } return !!hit; },
    press,
    stats() { return { ...presence.stats(), passthrough: pt.on, clearAlpha: renderer.getClearAlpha ? renderer.getClearAlpha() : 1, background: !!scene.background }; },
    dispose() { offRt(); pt.dispose(); presence.dispose(); }
  };
}
