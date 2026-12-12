// Class Session runtime (teacher and student): join, follow Stage, Pods, baton, spotlight, freeze, passthrough policy,
// proximity pairing, stash / restore. Talks only to the transport surface and the adapter contract.
import {
  newSession, transition, studentMode, buildPodsPlan, proximityPlan, groupIndividual, groupPairs, groupOfN, groupSeatNeighbors,
  movePlan, soloPlan, autoSlot, canPassBaton, nextBaton, createCoalescer, encodeState, decodeState, passthroughPolicy,
  displayLabel, labelFor, cleanPosXZ, calibrate, toClassroom, seatToClassroom, moveVirtual, packPose, unpackPose, poseMoved, joinCode, eventsAppend, PALETTE, TEACHER_KEY
} from "./vr-mp-core.js";
import { applyRemote } from "./vr-mp-adapter.js";
import { previewFromJoined } from "./vr-mp-proximity.js";

const FRESH_MS = 60e3;
export const TEACHER_BEAT_MS = 20e3;   // a visible Drop In re-writes presence at least this often, even with no motion
export const TEACHER_STALE_MS = 45e3;  // two missed beats: the teacher tab is gone and the pod unlocks
export const HOST_LOST_MS = 90e3;      // no hostBeat for this long: students stop following a stranded Demo Lock

export function createSessionRuntime({ transport, adapter, role, me, names = {}, moduleInfo = {}, passthroughSupported = () => false, applyPassthrough = () => {}, now = () => Date.now(), timers = globalThis, log = () => {} }) {
  let T = transport; const isTeacher = role === "teacher";
  const st = {
    role, me, sid: T.ctx.sid || null, lite: !!T.lite, sess: null, assign: null, pod: null, pods: [], joined: [], students: [], seats: [], preview: null,
    stage: null, mode: { follow: "none", locked: false, write: "none", banner: "" }, chip: null, toast: null, live: false, ended: false,
    passthrough: { supported: false, on: false, locked: true, reason: "", choice: false }, pos: null, calibrated: false, cal: null,
    teacherInPod: false, presence: [], peek: null, peekPresence: [], dropIn: null, wantBaton: false, requests: [], needHelp: false,
    overrides: {}, gallery: null, errors: [], denied: 0, lastApplied: null, appliedSources: [], snapshots: 0, connection: "ok", hostLost: false
  };
  const listeners = new Set();
  let dirty = false;
  const emit = () => { if (dirty) return; dirty = true; queueMicrotask(() => { dirty = false; for (const f of listeners) { try { f(st); } catch (e) { log(e); } } }); };
  const unsubs = [];
  const fail = (e) => { if (e && e.code === "permission-denied") st.denied++; else st.errors.push(String(e && e.message || e)); log(e); emit(); };
  const label = (id) => displayLabel(names[id] || id, st.sess ? st.sess.labelMode : "initial", id);

  // ---------- state application ----------
  let stash = null;
  const apply = (json, source, meta = {}) => {
    if (st.sess && st.sess.moduleId && adapter.id && st.sess.moduleId !== adapter.id) return; // a session for another lab never drives this one
    const o = decodeState(json); if (!o) return;
    applyRemote(adapter, o, { source, ...meta });
    st.lastApplied = { source, at: now(), epoch: meta.epoch }; st.appliedSources.push(source); if (st.appliedSources.length > 40) st.appliedSources.shift();
  };
  const mine = () => encodeState(adapter.getState(), adapter.privateKeys);

  // ---------- writes (coalesced: leading + trailing, <= 1 per second per document) ----------
  const stageW = createCoalescer((s) => T.data.putStage(s, { src: isTeacher ? "teacher" : "copilot" }).catch(fail), { minMs: 1000, now });
  const podW = createCoalescer(({ podId, s }) => T.data.putPod(podId, s).catch(fail), { minMs: 1000, now });
  let lastPushedJson = null;
  const offChange = adapter.onControlChange(() => {
    if (!st.live) return;
    let s; try { s = mine(); } catch (e) { fail(e); return; }
    if (s === lastPushedJson) return;
    if (isTeacher) {
      if (st.dropIn && st.dropIn.visible) { lastPushedJson = s; podW.push({ podId: st.dropIn.podId, s }); return; }
      if (st.mode.write === "stage") { lastPushedJson = s; stageW.push(s); }
      return;
    }
    if (st.mode.write === "stage") { lastPushedJson = s; stageW.push(s); }
    else if (st.mode.write === "pod" && st.assign) { lastPushedJson = s; podW.push({ podId: st.assign.podId, s }); }
  });

  // ---------- student follow logic ----------
  let podUnsub = null, presUnsub = null, stageUnsub = null, spotUnsub = null, prevUnsub = null, podIdWatched = null, spotWatched = null;
  function recompute() {
    const prev = st.mode;
    if (!isTeacher) { st.teacherInPod = teacherFresh(); st.hostLost = hostLostNow(); }
    st.mode = isTeacher ? teacherMode(st.sess) : modeNow();
    adapter.setLocked(!!st.mode.locked, st.mode.locked ? lockReason() : "");
    // panic stash / restore
    if (!isTeacher) {
      const wasFrozen = prev && prev.banner === "Eyes up. Teacher is talking.", frozen = st.mode.banner === "Eyes up. Teacher is talking.";
      if (frozen && !wasFrozen && !stash) { try { stash = mine(); } catch { stash = null; } }
      if (!frozen && wasFrozen && stash && st.mode.follow !== "stage") { apply(stash, "restore"); stash = null; }
    }
    watchStage(); watchPod(); watchSpot(); watchPreview(); policy();
    emit();
  }
  function modeNow() { return studentMode(st.sess, { me: me.studentId, pod: st.pod, teacherPresent: st.teacherInPod, hostLost: st.hostLost, now: now() }); }
  /** The teacher's Drop In presence counts only while its heartbeat is fresh (a crashed teacher tab must not lock a pod forever). */
  function teacherFresh() { const t = st.teacherPresence; return !!(t && t.data && now() - (t.data.ts || 0) < TEACHER_STALE_MS); }
  function hostLostNow() { const s = st.sess; return !isTeacher && !!(s && s.status === "live" && s.hostBeatAt && now() - s.hostBeatAt > HOST_LOST_MS); }
  /** 1 Hz: re-check everything that can expire without a snapshot (teacher presence, host loss, spotlight, session expiry). */
  function studentTick() {
    if (isTeacher || !st.live || !st.sess) return;
    if (st.sess.expiresAt && st.sess.expiresAt < now()) { endLocal(); emit(); return; }
    const tip = teacherFresh(), lost = hostLostNow();
    if (tip !== st.teacherInPod || lost !== st.hostLost) { recompute(); return; }
    const m = modeNow();
    if (m.follow !== st.mode.follow || m.locked !== st.mode.locked || m.write !== st.mode.write || m.banner !== st.mode.banner) recompute();
  }
  /** The teacher writes the stage, except while a Co-Pilot drives: then the teacher's lab follows the stage (panels stay usable, writes stay local). */
  function teacherMode(sess) {
    const copilot = !!(sess && sess.status === "live" && sess.phase !== "pods" && sess.ctl === "copilot" && sess.copilotStudentId);
    return copilot ? { follow: "stage", locked: false, write: "none", banner: "" } : { follow: "none", locked: false, write: "stage", banner: "" };
  }
  function lockReason() {
    const m = st.mode;
    if (m.banner) return m.banner;
    if (st.teacherInPod) return "Teacher is driving";
    if (st.sess && st.sess.phase === "pods" && st.pod) return label(st.pod.baton) + " is driving";
    if (st.sess && st.sess.ctl === "copilot" && st.sess.copilotStudentId) return label(st.sess.copilotStudentId) + " is driving";
    return "Teacher is demoing";
  }
  function watchStage() {
    const want = st.live && (st.mode.follow === "stage" || st.mode.follow === "chip");
    if (want && !stageUnsub) {
      let lastEpoch = null;
      stageUnsub = T.data.onStage((d) => {
        st.stage = d; if (!d || !d.s) return emit();
        if (d.updatedBy === me.studentId) return;
        const fork = lastEpoch !== null && d.epoch !== lastEpoch; lastEpoch = d.epoch;
        if (st.mode.follow === "chip") { st.chip = { text: "Teacher moved: Sync", s: d.s, epoch: d.epoch }; emit(); return; }
        if (st.mode.follow === "stage") apply(d.s, fork ? "fork" : "stage", { epoch: d.epoch });
        emit();
      }, fail);
    } else if (!want && stageUnsub) { stageUnsub(); stageUnsub = null; }
  }
  function watchPod() {
    const pid = !isTeacher && st.live && st.assign ? st.assign.podId : null;
    if (pid === podIdWatched) return;
    if (podUnsub) { podUnsub(); podUnsub = null; } if (presUnsub) { presUnsub(); presUnsub = null; }
    podIdWatched = pid; st.pod = null; st.presence = []; st.teacherPresence = null; st.teacherInPod = false;
    if (!pid) return;
    let lastEpoch = null, lastFork = null, first = true;
    podUnsub = T.data.onPod(pid, (d) => {
      const before = st.pod; st.pod = d ? { id: pid, ...d } : null;
      if (d && (st.mode.follow === "pod" || first)) {
        const fork = (lastEpoch !== null && d.epoch !== lastEpoch) || (lastFork !== null && d.forkOf !== lastFork);
        lastEpoch = d.epoch; lastFork = d.forkOf;
        if (d.s && (d.updatedBy !== me.studentId || fork || first) && st.mode.follow !== "stage" && st.mode.follow !== "spotlight") apply(d.s, first ? "fork" : fork ? "fork" : "pod", { epoch: d.epoch });
        first = false;
      }
      if (d && d.members && d.members.length > 1 && !presUnsub) presUnsub = T.data.onPresence(pid, (list) => {
        st.presence = list.filter((p) => p.id !== me.studentId);
        st.teacherPresence = list.find((p) => p.id === TEACHER_KEY) || null;
        st.requests = list.filter((p) => p.data.wantBaton && p.id !== me.studentId).map((p) => p.id);
        recompute();
      }, fail);
      if (d && d.baton === me.studentId && before && before.baton !== me.studentId) { st.wantBaton = false; st.toast = "You are driving"; }
      recompute();
    }, fail);
  }
  function watchSpot() {
    const pid = !isTeacher && st.live && st.mode.follow === "spotlight" ? st.sess.spotlightPodId : null;
    if (pid === spotWatched) return;
    if (spotUnsub) { spotUnsub(); spotUnsub = null; }
    if (!spotWatched && pid) { try { if (!stash) stash = mine(); } catch { /* keep */ } }
    if (spotWatched && !pid && stash) { apply(stash, "restore"); stash = null; }
    spotWatched = pid;
    if (pid) spotUnsub = T.data.onSpotlight(pid, (d) => { st.spot = d ? { id: pid, label: d.label, s: d.s } : null; if (d && d.s) apply(d.s, "spotlight"); emit(); }, fail);
  }
  function watchPreview() {
    const want = st.live && !!(st.sess && st.sess.pairing && st.sess.pairing.on) && !isTeacher && !st.lite;
    if (want && !prevUnsub) prevUnsub = T.control.onPairingPreview((d) => { st.preview = d; emit(); }, fail);
    else if (!want && prevUnsub) { prevUnsub(); prevUnsub = null; st.preview = null; }
  }

  // ---------- passthrough ----------
  function policy() {
    const sup = !!passthroughSupported();
    const p = passthroughPolicy({ supported: sup, forced: !!(st.sess && st.sess.status === "live" && st.sess.passthroughForced), podAllowed: !st.pod || st.pod.studentPassthroughAllowed !== false || isTeacher, choice: st.passthrough.choice, inSession: st.live });
    const changed = p.on !== st.passthrough.on;
    Object.assign(st.passthrough, { supported: sup }, p);
    if (changed) { applyPassthrough(p.on); if (st.live && !isTeacher) beat(true); }
  }

  // ---------- heartbeats ----------
  let beatH = null, lastBeat = 0;
  function beat(force = false) {
    if (isTeacher || !st.live) return;
    const pairing = !!(st.sess && st.sess.pairing && st.sess.pairing.on);
    const period = pairing ? 1000 : 15000;
    if (!force && now() - lastBeat < period - 50) return;
    lastBeat = now();
    T.control.heartbeat({ device: me.device || "2d", ready: true, posXZ: st.pos ? [st.pos.x, st.pos.z] : undefined, calibrated: st.calibrated, pt: st.passthrough.on }).catch(fail);
  }
  let teachTick = 0;
  async function teacherTick() {
    if (!isTeacher || !st.live || !st.sess) return;
    teachTick++;
    if (st.sess.pairing && st.sess.pairing.on && !st.lite) {
      const pv = preview();
      const j = JSON.stringify(pv.clusters.map((c) => [c.members.map((m) => [m.id, m.x, m.z]), c.capped])) + JSON.stringify(pv.unplaced);
      if (j !== teacherTick.last) { teacherTick.last = j; T.control.putPairingPreview({ clusters: pv.clusters.map((c) => ({ id: c.id, color: c.color, capped: c.capped, alone: c.alone, members: c.members, tethers: c.tethers })), unplaced: pv.unplaced, radiusM: pv.radiusM, maxSize: pv.maxSize }).catch(fail); }
      st.preview = pv;
    }
    if (teachTick % 5 === 0) T.control.hostBeat({ joinedCount: freshJoined().length }).catch(fail);
    if (st.gallery && now() >= st.gallery.next) galleryStep(1);
    emit();
  }
  const freshJoined = () => st.joined.filter((j) => j.data && now() - (j.data.ts || 0) < FRESH_MS);
  function preview() {
    const p = st.sess.pairing || {};
    const joined = freshJoined().map((j) => (st.overrides[j.id] ? { id: j.id, data: { ...j.data, posXZ: st.overrides[j.id], calibrated: true } } : j));
    return previewFromJoined(joined, { radiusM: p.radiusM || 1.8, maxSize: p.maxSize ?? null, labelOf: label });
  }

  // ---------- presence (pods with 2+ members) ----------
  let lastPose = null, presH = 0, presAt = 0;
  function presenceTick(getPose) {
    if (isTeacher && !(st.dropIn && st.dropIn.visible)) return;
    const podId = isTeacher ? st.dropIn.podId : st.assign && st.assign.podId;
    if (!podId || !st.live) return;
    if (!isTeacher && (!st.pod || (st.pod.members || []).length < 2)) return; // a pod of one writes no pose
    const pose = (getPose && getPose()) || { head: [0, 1.45, 0], rot: [0, 0, 0], rh: [0.2, -0.3, -0.25], lh: [-0.2, -0.3, -0.25], flags: 0, react: st.react || 0 };
    const packed = packPose(pose), un = unpackPose(packed);
    const extrasChanged = presH === 0 || presenceTick.wb !== st.wantBaton || presenceTick.pt !== st.passthrough.on || presenceTick.react !== st.react || presenceTick.pod !== podId;
    const due = now() - presAt >= TEACHER_BEAT_MS; // heartbeat even when nobody moves (2D teacher, still headset)
    if (!extrasChanged && !due && !poseMoved(lastPose, un)) return;
    lastPose = un; presH++; presAt = now(); presenceTick.pod = podId; presenceTick.wb = st.wantBaton; presenceTick.pt = st.passthrough.on; presenceTick.react = st.react;
    T.data.putPresence(podId, packed, { device: me.device || "2d", react: st.react || 0, wantBaton: st.wantBaton, pins: st.pins || [], label: label(me.studentId), posXZ: st.pos ? [st.pos.x, st.pos.z] : undefined, calibrated: st.calibrated, pt: st.passthrough.on }).catch(fail);
  }

  // ---------- session subscription ----------
  function attach() {
    unsubs.push(T.control.onSession((s) => {
      const was = st.sess; st.sess = s;
      if (!s || s.status !== "live" || (s.expiresAt && s.expiresAt < now())) { if (st.live) endLocal(); return emit(); }
      st.live = true; st.ended = false;
      if (!isTeacher && was && was.ctl !== s.ctl) st.chip = null;
      recompute(); beat(!was);
    }, fail));
    if (isTeacher) {
      unsubs.push(T.control.onJoined((l) => { st.joined = l; emit(); }, fail));
      unsubs.push(T.control.onPods((l) => { st.pods = l.map((d) => ({ id: d.id, ...d.data })); if (st.peek) st.peek.pod = st.pods.find((p) => p.id === st.peek.podId) || null; emit(); }, fail));
      unsubs.push(T.control.onStudents((l) => { st.students = l; emit(); }, () => {}));
      unsubs.push(T.control.onSeats((l) => { st.seats = l.map((d) => ({ id: d.id, ...d.data })); emit(); }, () => {}));
    } else {
      unsubs.push(T.control.onAssign((a) => { st.assign = a; recompute(); }, fail));
    }
  }
  function endLocal() {
    st.live = false; st.ended = true; st.assign = null; st.mode = { follow: "none", locked: false, write: "none", banner: "" };
    adapter.setLocked(false, ""); watchStage(); watchPod(); watchSpot(); watchPreview();
    st.passthrough.choice = st.passthrough.choice; policy();
    if (stash) { stash = null; } // students keep their current local state at End
  }
  let loopH = null;
  function startLoop(getPose) {
    if (loopH) return;
    loopH = timers.setInterval(() => { beat(false); teacherTick(); presenceTick(getPose); studentTick(); }, 1000);
  }

  // ---------- teacher actions ----------
  const sessPatch = (action, arg) => transition(st.sess, action, { ...arg, now: now() });
  const podsOnly = () => st.pods.map((p) => p.id);
  const presentIds = () => {
    const fresh = new Set(freshJoined().map((j) => j.id));
    return st.joined.map((j) => j.id).filter((id) => fresh.has(id)).sort();
  };
  const plan = (groups, formedBy) => buildPodsPlan(groups, { formedBy, labels: names, state: mine(), epoch: (st.stage && st.stage.epoch) || 0, labelMode: st.sess.labelMode });
  const teacher = {
    async goLive({ allowCode = false } = {}) {
      const code = allowCode ? joinCode() : "";
      const s = newSession({ ...moduleInfo, hostUid: me.uid, now: now(), joinCode: code }); s.allowGuests = !!allowCode;
      const sid = await T.control.createSession(s, { stateJson: mine(), code, title: moduleInfo.title });
      st.sid = sid; attach(); return sid;
    },
    attach() { attach(); },
    setCtl: (ctl, studentId) => T.control.updateSession(sessPatch("setCtl", { ctl, studentId })),
    setLabelMode: (m) => T.control.updateSession({ labelMode: m }),
    setBatonMode: (m) => T.control.updateSession({ batonMode: m === "free" ? "free" : "driver" }),
    async pushSnapshot() {
      const s = mine(), epoch = ((st.stage && st.stage.epoch) || st.snapshots || 0) + 1; st.snapshots = epoch;
      await T.data.pushSnapshot(s, podsOnly(), epoch);
      adapter.applyState(JSON.parse(s), { source: "fork", epoch });
    },
    freeze: (on) => T.control.setPanic(sessPatch("panic", { on })),
    async sendToPods(kind = "pairs", n = 3) {
      const ids = presentIds();
      const groups = kind === "individual" ? groupIndividual(ids) : kind === "groups" ? groupOfN(ids, n, st.sess.podsEpoch + 1) : kind === "seats" ? groupSeatNeighbors(ids, st.seats, n, st.sess.podsEpoch + 1) : groupPairs(ids, st.sess.podsEpoch + 1);
      const p = plan(groups, kind === "pairs" ? "pairs" : kind);
      await T.control.sendToPods(p, sessPatch("sendToPods"), { replace: podsOnly().filter((id) => !p.pods.some((x) => x.id === id)) });
      return p;
    },
    async customPods(groups) { const p = plan(groups, "custom"); await T.control.sendToPods(p, sessPatch("sendToPods"), { replace: podsOnly().filter((id) => !p.pods.some((x) => x.id === id)) }); return p; },
    startPairing: (opts = {}) => T.control.startPairing(sessPatch("pairingOn", opts)),
    stopPairing: () => T.control.stopPairing(sessPatch("pairingOff")),
    async lockProximity() {
      const pv = preview();
      const p = proximityPlan(pv.clusters.map((c) => ({ memberIds: c.members.map((m) => m.id) })), pv.unplaced, { labels: names, state: mine(), epoch: (st.stage && st.stage.epoch) || 0, labelMode: st.sess.labelMode });
      await T.control.lockProximityGroups(p, sessPatch("lockProximity"), { replace: podsOnly().filter((id) => !p.pods.some((x) => x.id === id)) });
      return { plan: p, preview: pv };
    },
    passthrough: (on) => T.control.setPassthroughForced(on),
    setPodPassthrough: (podId, on) => T.control.setStudentPassthroughAllowed(podId, on, podsOnly()),
    /** Spotlight is a Pods / Debrief tool (cleared on the way back to Stage); a Stage-phase press is a no-op. */
    /** Stage: no-op. Pods: pulls the class into Debrief, then spotlights (students follow a spotlight only in Debrief). */
    async spotlight(podId, ttlMs) {
      if (!st.sess || (podId && st.sess.phase === "stage")) return false;
      if (podId && st.sess.phase === "pods") await T.control.setPhase(sessPatch("pullBack"));
      await T.control.setSpotlight(podId, ttlMs); return true;
    },
    /** Director open: remove Drop In docs a crashed teacher tab left behind (every pod but the one this tab is visibly in). */
    async clearStalePresence() {
      const keep = st.dropIn && st.dropIn.visible ? st.dropIn.podId : null; let n = 0;
      for (const p of st.pods) if (p.id !== keep) { await T.data.delPresence(p.id).catch(() => {}); n++; }
      return n;
    },
    async galleryWalk(on, sec = 75) {
      if (!on) { st.gallery = null; await T.control.setSpotlight(null); return; }
      st.gallery = { i: 0, sec, next: now() + sec * 1000 }; await T.control.setSpotlight(st.pods[0] && st.pods[0].id, sec * 1000 + 5000);
    },
    galleryStep: (d) => galleryStep(d),
    async adopt(podId) {
      const p = st.pods.find((x) => x.id === podId); if (!p || !p.s) return;
      const epoch = ((st.stage && st.stage.epoch) || 0) + 1; st.snapshots = epoch;
      await T.control.adopt(p.s, epoch); apply(p.s, "fork", { epoch });
    },
    pullBack: () => T.control.setPhase(sessPatch("pullBack")),
    resumePods: () => T.control.setPhase(sessPatch("resumePods")),
    backToStage: () => T.control.setPhase(sessPatch("backToStage")),
    async moveStudent(studentId, podId) { const mp = movePlan(st.pods, studentId, podId); if (mp) await T.control.movePlayer({ ...mp, studentId }); },
    async kickToSolo(studentId) { await T.control.kickToSolo(soloPlan(st.pods, studentId, label(studentId)), studentId); },
    giveBaton: (podId, studentId) => T.control.setBaton(podId, studentId),
    async autoSlotLate() {
      if (!st.sess || st.sess.phase !== "pods") return 0;
      const assigned = new Set(st.pods.flatMap((p) => p.members)); let n = 0;
      for (const id of presentIds()) if (!assigned.has(id)) { const pid = autoSlot(st.pods); if (pid) { await teacher.moveStudent(id, pid); n++; } }
      return n;
    },
    peek(podId) {
      if (st.peek && st.peek.unsub) st.peek.unsub();
      if (!podId) { st.peek = null; st.peekPresence = []; return emit(); }
      st.peek = { podId, pod: st.pods.find((p) => p.id === podId) || null };
      st.peek.unsub = T.data.onPresence(podId, (l) => { st.peekPresence = l; emit(); }, fail);
      emit();
    },
    /** Drop In: ghost (read-only) or visible (presence/teacher). Never touches the pod baton, so a lost teacher tab cannot strand the pod. */
    async dropIn(podId, visible = true) {
      if (!podId) {
        if (st.dropIn && st.dropIn.visible) await T.data.delPresence(st.dropIn.podId).catch(fail);
        if (st.dropIn && st.dropIn.stash) apply(st.dropIn.stash, "restore");
        st.dropIn = null; return emit();
      }
      const pod = st.pods.find((p) => p.id === podId); let stashT = null; try { stashT = mine(); } catch { /* none */ }
      st.dropIn = { podId, visible, stash: stashT };
      if (pod && pod.s) apply(pod.s, "pod");
      if (visible) { await T.data.putPresence(podId, packPose({ head: [0, 1.6, 0] }), { device: me.device || "2d" }); presAt = now(); presenceTick.pod = podId; presH++; }
      emit();
    },
    overridePosition(studentId, x, z) { const p = cleanPosXZ([x, z]); if (p) st.overrides[studentId] = p; else delete st.overrides[studentId]; emit(); },
    clearHelp: (studentId) => T.control.clearHelp(studentId),
    async end() {
      const summary = { module: moduleInfo.moduleId || "", minutes: st.sess ? Math.round((now() - (st.sess.createdAt || now())) / 60000) : 0, pods: st.pods.length, students: st.joined.length, snapshots: st.snapshots };
      await T.control.endSession(summary); endLocal(); emit();
    }
  };
  async function galleryStep(d) {
    if (!st.gallery || !st.pods.length) return;
    st.gallery.i = (st.gallery.i + d + st.pods.length) % st.pods.length; st.gallery.next = now() + st.gallery.sec * 1000;
    await T.control.setSpotlight(st.pods[st.gallery.i].id, st.gallery.sec * 1000 + 5000).catch(fail);
  }

  // ---------- student actions ----------
  const student = {
    join() { attach(); beat(true); },
    async requestBaton(on = true) { st.wantBaton = !!on; lastPose = null; presenceTick(); emit(); },
    async passBaton(to) {
      if (!st.pod || !canPassBaton(st.pod, me.studentId, to || nextBaton(st.pod))) throw Object.assign(new Error("not the baton holder"), { code: "permission-denied" });
      await T.control.passBaton(st.pod.id, to || nextBaton(st.pod));
    },
    async needHelp(on = true) { st.needHelp = !!on; await T.control.needHelp(on).catch(fail); emit(); },
    togglePassthrough(on) { if (st.passthrough.locked) return false; st.passthrough.choice = on === undefined ? !st.passthrough.choice : !!on; policy(); emit(); return true; },
    syncNow() { if (st.chip && st.chip.s) { apply(st.chip.s, "stage", { epoch: st.chip.epoch }); st.chip = null; emit(); } },
    setSimPosition(x, z) { const p = cleanPosXZ([x, z]); if (!p) return; st.pos = { x: p[0], z: p[1] }; st.calibrated = true; beat(true); emit(); },
    clearPosition() { st.pos = null; st.calibrated = false; beat(true); emit(); },
    moveBy(dx, dz) { const roomW = (st.sess && st.sess.pairing && st.sess.pairing.roomWidthM) || 8; st.pos = moveVirtual(st.pos || { x: 0, z: 150 }, dx, dz, roomW); st.calibrated = true; emit(); },
    /** XR Align: head pose in local-floor metres + yaw, anchored at the student's seat (or the front tape mark). */
    align(head, yaw) {
      const seat = st.seats.find((s) => s.studentId === me.studentId), anchor = seat && st.seats.length > 1 ? seatToClassroom(seat, st.seats, (st.sess && st.sess.pairing && st.sess.pairing.roomWidthM) || 8) : { x: 0, z: 0 };
      st.cal = calibrate(head, yaw, anchor); st.calibrated = true; st.pos = { x: Math.round(anchor.x), z: Math.round(anchor.z) };
      try { sessionStorage.setItem("vrmp.cal." + T.ctx.boardId + "." + st.sid, JSON.stringify(st.cal)); } catch { /* private mode */ }
      beat(true); emit(); return st.cal;
    },
    trackHead(head) { if (!st.cal) return; const p = toClassroom(st.cal, head); st.pos = { x: Math.round(p.x), z: Math.round(p.z) }; },
    react(i) { st.react = i | 0; emit(); },
    pin(pos, note = 0) { st.pins = eventsAppend(st.pins || [], { pos, note }).slice(-3); lastPose = null; emit(); }
  };

  return {
    st, on(fn) { listeners.add(fn); return () => listeners.delete(fn); }, emit,
    teacher, student, label, startLoop, policy,
    useTransport(t) { T = t; st.lite = !!t.lite; st.sid = t.ctx.sid || st.sid; },
    tick(getPose) { beat(false); teacherTick(); presenceTick(getPose); studentTick(); },
    flushWrites() { stageW.flush(); podW.flush(); },
    preview: () => (st.sess ? preview() : null),
    stats: () => ({ transport: T.stats(), denied: st.denied, errors: st.errors.length, kind: T.kind }),
    close() { offChange && offChange(); for (const u of unsubs) { try { u(); } catch { /* gone */ } } if (loopH) timers.clearInterval(loopH); loopH = null; T.close(); }
  };
}
export { PALETTE, labelFor };
