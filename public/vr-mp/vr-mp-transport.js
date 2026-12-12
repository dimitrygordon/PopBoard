// Class Session transport: the one surface the session runtime, director and adapters talk to (spec section 3.2).
// A transport = a document store + the PopBoard data model on top. Stores: Firestore (Phase 1), "board-lite" (zero-paste
// fallback on the board doc), and "local" (localStorage + storage events, with the rules mirrored in JS) for demos and
// headless multi-tab tests. Phase 2 adds "rtdb" / "do-ws" data planes behind the same shape.
import { STATE_MAX, MAX_EV, joinedPayload, presencePayload, eventsAppend, SCHEMA, isJoinCode, TEACHER_KEY, RESERVED_IDS, REACTIONS } from "./vr-mp-core.js";

export const TS = Object.freeze({ __op: "ts" });             // server time
export const DEL = Object.freeze({ __op: "del" });           // delete this field
export const AT = (ms) => ({ __op: "at", ms: Math.round(ms) }); // a timestamp value
const isOp = (v, op) => v && typeof v === "object" && v.__op === op;

// ---------- stores ----------
/** Firestore store over the modular SDK (any 10.x / 12.x build). fs = the firebase/firestore module, db = getFirestore(). */
export function firestoreStore(fs, db, stats) {
  const conv = (v) => {
    if (isOp(v, "ts")) return fs.serverTimestamp();
    if (isOp(v, "del")) return fs.deleteField();
    if (isOp(v, "at")) return fs.Timestamp.fromMillis(v.ms);
    if (Array.isArray(v)) return v.map(conv);
    if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = conv(x); return o; }
    return v;
  };
  const back = (v) => {
    if (v && typeof v.toMillis === "function") return v.toMillis();
    if (Array.isArray(v)) return v.map(back);
    if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = back(x); return o; }
    return v;
  };
  const ref = (p) => fs.doc(db, p), snapData = (s) => (s.exists() ? back(s.data({ serverTimestamps: "estimate" })) : null);
  const up = (n) => { stats.writes += n; };
  return {
    kind: "firestore",
    async get(p) { stats.reads++; return snapData(await fs.getDoc(ref(p))); },
    async set(p, d, merge = false) { up(1); stats.bytesUp += JSON.stringify(d).length; await fs.setDoc(ref(p), conv(d), merge ? { merge: true } : undefined); },
    async update(p, d) { up(1); stats.bytesUp += JSON.stringify(d).length; await fs.updateDoc(ref(p), conv(d)); },
    async del(p) { up(1); await fs.deleteDoc(ref(p)); },
    async list(c) { const q = await fs.getDocs(fs.collection(db, c)); stats.reads += q.size || 1; return q.docs.map((d) => ({ id: d.id, data: back(d.data({ serverTimestamps: "estimate" })) })); },
    onDoc(p, cb, err) { return fs.onSnapshot(ref(p), (s) => { stats.reads++; cb(snapData(s)); }, err); },
    onCol(c, cb, err) { return fs.onSnapshot(fs.collection(db, c), (q) => { stats.reads += Math.max(1, q.docChanges ? q.docChanges().length : q.size); cb(q.docs.map((d) => ({ id: d.id, data: back(d.data({ serverTimestamps: "estimate" })) }))); }, err); },
    async batch(ops) {
      for (let i = 0; i < ops.length; i += 450) { // Firestore batch limit is 500 ops
        const b = fs.writeBatch(db);
        for (const o of ops.slice(i, i + 450)) { if (o.op === "delete") b.delete(ref(o.path)); else if (o.op === "update") b.update(ref(o.path), conv(o.data)); else b.set(ref(o.path), conv(o.data), o.merge ? { merge: true } : {}); }
        up(Math.min(450, ops.length - i)); await b.commit();
      }
    }
  };
}

const deny = (why) => { const e = new Error("permission-denied: " + why); e.code = "permission-denied"; return e; };
function applyPatch(base, patch, now) {
  const out = structuredClone(base || {});
  for (const [k, v] of Object.entries(patch)) {
    const path = k.split("."); let o = out;
    for (let i = 0; i < path.length - 1; i++) { if (!o[path[i]] || typeof o[path[i]] !== "object") o[path[i]] = {}; o = o[path[i]]; }
    const last = path[path.length - 1];
    if (isOp(v, "del")) delete o[last]; else o[last] = resolve(v, now);
  }
  return out;
}
function resolve(v, now) {
  if (isOp(v, "ts")) return now; if (isOp(v, "at")) return v.ms;
  if (Array.isArray(v)) return v.map((x) => resolve(x, now));
  if (v && typeof v === "object") { const o = {}; for (const [k, x] of Object.entries(v)) if (!isOp(x, "del")) o[k] = resolve(x, now); return o; }
  return v;
}

/**
 * Local store: one localStorage key per document, change events across tabs of the same origin (the storage event) and
 * within the tab. rules(me) mirrors firestore.rules for the Class Session paths so headless tests can assert denials.
 */
export function localStore({ me, prefix = "vrmp:", storage = globalThis.localStorage, clock = () => Date.now(), stats, rules = localRules } = {}) {
  const mem = new Map(), docL = new Map(), colL = new Map();
  const key = (p) => prefix + p;
  const read = (p) => { if (storage) { const s = storage.getItem(key(p)); return s ? JSON.parse(s) : null; } return mem.has(p) ? structuredClone(mem.get(p)) : null; };
  const write = (p, d) => { if (storage) { if (d === null) storage.removeItem(key(p)); else storage.setItem(key(p), JSON.stringify(d)); } else if (d === null) mem.delete(p); else mem.set(p, structuredClone(d)); notify(p); };
  const parent = (p) => p.split("/").slice(0, -1).join("/");
  const listCol = (c) => {
    const depth = c.split("/").length + 1, out = [];
    const keys = storage ? Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((k) => k && k.startsWith(prefix)).map((k) => k.slice(prefix.length)) : [...mem.keys()];
    for (const p of keys) if (p.startsWith(c + "/") && p.split("/").length === depth) out.push({ id: p.split("/").pop(), data: read(p) });
    return out.sort((a, b) => (a.id < b.id ? -1 : 1));
  };
  function notify(p) {
    queueMicrotask(() => {
      for (const cb of docL.get(p) || []) cb();
      for (const cb of colL.get(parent(p)) || []) cb();
    });
  }
  if (storage && typeof addEventListener === "function") addEventListener("storage", (e) => { if (e.key && e.key.startsWith(prefix)) notify(e.key.slice(prefix.length)); });
  const R = rules(me, read, listCol, clock);
  const check = (op, p, before, after) => { if (!R.write(op, p, before, after)) throw deny(op + " " + p); };
  const sub = (map, k, fn) => { if (!map.has(k)) map.set(k, new Set()); map.get(k).add(fn); return () => map.get(k).delete(fn); };
  const api = {
    kind: "local", raw: { read, write, listCol },
    async get(p) { stats.reads++; const d = read(p); if (!R.read(p, d)) throw deny("read " + p); return d; },
    async set(p, d, merge = false) { const now = clock(), before = read(p), after = merge ? applyPatch(before, d, now) : resolve(d, now); check(before ? "update" : "create", p, before, after); stats.writes++; stats.bytesUp += JSON.stringify(d).length; write(p, after); },
    async update(p, d) { const now = clock(), before = read(p); if (!before) throw Object.assign(new Error("not-found " + p), { code: "not-found" }); const after = applyPatch(before, d, now); check("update", p, before, after); stats.writes++; stats.bytesUp += JSON.stringify(d).length; write(p, after); },
    async del(p) { const before = read(p); check("delete", p, before, null); stats.writes++; write(p, null); },
    async list(c) { stats.reads++; const l = listCol(c); for (const d of l) if (!R.read(c + "/" + d.id, d.data)) throw deny("list " + c); return l; },
    onDoc(p, cb, err) {
      let lastJ; const fire = () => { const d = read(p); if (!R.read(p, d)) { err && err(deny("read " + p)); return; } const j = JSON.stringify(d); if (j === lastJ) return; lastJ = j; stats.reads++; stats.bytesDown += j.length; cb(d); };
      queueMicrotask(fire); return sub(docL, p, fire);
    },
    onCol(c, cb, err) {
      let lastJ; const fire = () => { const l = listCol(c); if (l.some((d) => !R.read(c + "/" + d.id, d.data))) { err && err(deny("list " + c)); return; } const j = JSON.stringify(l); if (j === lastJ) return; lastJ = j; stats.reads += Math.max(1, l.length); stats.bytesDown += j.length; cb(l); };
      queueMicrotask(fire); return sub(colL, c, fire);
    },
    async batch(ops) { // all-or-nothing like a Firestore batch: check every op against the state before writing any
      const now = clock(), staged = new Map(), cur = (p) => (staged.has(p) ? staged.get(p) : read(p));
      for (const o of ops) {
        const before = cur(o.path);
        const after = o.op === "delete" ? null : o.op === "update" ? applyPatch(before, o.data, now) : o.merge ? applyPatch(before, o.data, now) : resolve(o.data, now);
        check(o.op === "delete" ? "delete" : before ? "update" : "create", o.path, before, after); staged.set(o.path, after);
      }
      stats.writes += ops.length; for (const [p, d] of staged) write(p, d);
    }
  };
  return api;
}

/** JS mirror of the Class Session block in firestore.rules (local store only; the real rules are the source of truth). */
export function localRules(me, read) {
  const segs = (p) => p.split("/");
  const board = (b) => read("boards/" + b) || {};
  const member = (b) => (me && me.uid ? read("boards/" + b + "/members/" + me.uid) : null);
  const sidOf = (b) => member(b)?.studentId;
  const student = (b) => isMember(b) && !RESERVED_IDS.includes(sidOf(b)); // reserved ids never write as a student
  const canManage = (b) => !!me && !!me.uid && (board(b).ownerUid === me.uid || !!read("admins/" + me.uid));
  const isMember = (b) => !!member(b);
  const sess = (b, s) => read("boards/" + b + "/vrSessions/" + s) || {};
  const live = (b, s) => sess(b, s).status === "live";
  const inPod = (b, s, p) => isMember(b) && ((read("boards/" + b + "/vrSessions/" + s + "/pods/" + p) || {}).members || []).includes(sidOf(b));
  const changedOnly = (before, after, keys) => { const all = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]); for (const k of all) if (JSON.stringify((before || {})[k]) !== JSON.stringify((after || {})[k]) && !keys.includes(k)) return false; return true; };
  const keysOnly = (d, keys) => Object.keys(d || {}).every((k) => keys.includes(k));
  const posOk = (d) => !("posXZ" in (d || {})) || (Array.isArray(d.posXZ) && d.posXZ.length === 2 && d.posXZ.every((v) => typeof v === "number" && Math.abs(v) <= 5000));
  const pinOk = (p) => !!p && typeof p === "object" && !Array.isArray(p) && keysOnly(p, ["pos", "note"]) && ("pos" in p && Array.isArray(p.pos) && p.pos.length === 3 && p.pos.every((v) => typeof v === "number" && Math.abs(v) <= 50)) && (!("note" in p) || (Number.isInteger(p.note) && p.note >= 0 && p.note <= 9));
  const pinsOk = (d) => !("pins" in (d || {})) || (Array.isArray(d.pins) && d.pins.length <= 3 && d.pins.every(pinOk));
  const num = (e, k) => !(k in e) || typeof e[k] === "number";
  const evOk = (e) => !!e && typeof e === "object" && !Array.isArray(e) && keysOnly(e, ["k", "epoch", "x", "y", "by"]) && typeof (e.k ?? "") === "string" && String(e.k ?? "").length <= 16
    && (!("epoch" in e) || Number.isInteger(e.epoch)) && num(e, "x") && num(e, "y") && (!("by" in e) || (typeof e.by === "string" && e.by.length <= 24));
  const optBool = (d, k) => !(k in d) || typeof d[k] === "boolean";
  const joinedOk = (d) => keysOnly(d, ["ts", "device", "v", "ready", "posXZ", "calibrated", "pt"]) && ["2d", "quest"].includes(d.device) && Number.isInteger(d.v) && d.v >= 1 && d.v <= 99 && typeof d.ready === "boolean" && optBool(d, "calibrated") && optBool(d, "pt") && posOk(d);
  const presenceOk = (d) => keysOnly(d, ["pose", "ts", "device", "react", "wantBaton", "pins", "label", "posXZ", "calibrated", "pt"]) && typeof d.pose === "string" && d.pose.length <= 48 && ["2d", "quest"].includes(d.device)
    && Number.isInteger(d.react) && d.react >= 0 && d.react < REACTIONS.length && typeof d.wantBaton === "boolean" && typeof d.label === "string" && d.label.length <= 24 && optBool(d, "calibrated") && optBool(d, "pt") && pinsOk(d) && posOk(d);
  return {
    read(p, d) {
      const s = segs(p);
      if (s[0] === "vrCodes") return !!me && !!me.uid;
      if (s[0] !== "boards") return true;
      const b = s[1];
      if (s.length <= 2) return !!me;
      if (s[2] === "students" || s[2] === "seats") return isMember(b) || canManage(b);
      if (s[2] === "members") return canManage(b) || (me && s[3] === me.uid);
      if (s[2] !== "vrSessions") return isMember(b) || canManage(b);
      const sid = s[3];
      if (s.length === 4) return isMember(b) || canManage(b) || (!!me && (d || {}).allowGuests === true);
      const sub = s[4], id = s[5];
      if (sub === "stage") return isMember(b) || canManage(b) || (!!me && sess(b, sid).allowGuests === true);
      if (sub === "pairing") return isMember(b) || canManage(b);
      if (sub === "assign" || sub === "joined") return canManage(b) || (isMember(b) && sidOf(b) === id);
      if (sub === "pods" && s.length === 6) { const S = sess(b, sid); return canManage(b) || (isMember(b) && (((d || {}).members || []).includes(sidOf(b)) || (S.spotlightPodId === id && Date.now() < (S.spotlightUntil || 0)))); }
      if (sub === "pods" && s[6] === "presence") return canManage(b) || inPod(b, sid, id);
      return false;
    },
    write(op, p, before, after) {
      const s = segs(p);
      if (s[0] === "vrCodes") return op === "delete" ? !!me : op === "create" && isJoinCode(s[1]) && keysOnly(after, ["boardId", "sid", "teacherUid", "expiresAt"]) && after.teacherUid === me?.uid && canManage(after.boardId);
      if (s[0] !== "boards") return false;
      const b = s[1];
      if (s.length === 2) return canManage(b);
      if (s[2] === "students") { const d = after || {}, o = before || {}; return canManage(b) || (o.uid && o.uid === me?.uid && changedOnly(o, d, Object.keys({ ...o, ...d }).filter((k) => !["uid", "username", "secured", "gold", "silver", "bronze"].includes(k)))); }
      if (s[2] === "vrGroupings") return canManage(b);
      if (s[2] !== "vrSessions") return canManage(b);
      const sid = s[3];
      if (s.length === 4) return op === "create" ? canManage(b) && after.hostUid === me?.uid && after.status === "live" : canManage(b);
      const sub = s[4], id = s[5], S = sess(b, sid), mySid = sidOf(b);
      if (sub === "stage") {
        if (canManage(b)) return true;
        return op === "update" && id === "live" && student(b) && live(b, sid) && (S.phase === "stage" || S.phase === "debrief") && !S.frozen && S.ctl === "copilot" && S.copilotStudentId === mySid
          && changedOnly(before, after, ["s", "seq", "updatedBy", "updatedAt"]) && after.updatedBy === mySid && Number.isInteger(after.seq) && typeof after.s === "string" && after.s.length <= STATE_MAX;
      }
      if (sub === "pairing" || sub === "assign") return canManage(b);
      if (sub === "joined") {
        if (op === "delete") return canManage(b) || (isMember(b) && mySid === id);
        return student(b) && mySid === id && live(b, sid) && joinedOk(after || {});
      }
      if (sub === "pods" && s.length === 6) {
        if (canManage(b)) return true;
        if (op !== "update" || !student(b) || !(before.members || []).includes(mySid) || !live(b, sid) || S.phase !== "pods" || S.frozen || after.updatedBy !== mySid) return false;
        const stateW = changedOnly(before, after, ["s", "seq", "updatedBy", "updatedAt", "ev"]) && typeof after.s === "string" && after.s.length <= STATE_MAX && Number.isInteger(after.seq) && Array.isArray(after.ev || []) && (after.ev || []).length <= MAX_EV && (after.ev || []).every(evOk) && (before.baton === mySid || S.batonMode === "free");
        const batonW = changedOnly(before, after, ["baton", "batonAt", "updatedBy", "updatedAt"]) && before.baton === mySid && (before.members || []).includes(after.baton);
        return stateW || batonW;
      }
      if (sub === "pods" && s[6] === "presence") {
        const who = s[7];
        if (op === "delete") return canManage(b) || (isMember(b) && mySid === who);
        if (canManage(b) && who === TEACHER_KEY) return keysOnly(after, ["pose", "ts", "label", "device"]);
        if (who === TEACHER_KEY) return false; // only the board's teacher writes the teacher's presence
        return student(b) && mySid === who && live(b, sid) && inPod(b, sid, id) && presenceOk(after || {});
      }
      return false;
    }
  };
}

// ---------- the PopBoard Class Session data model on a store ----------
/** ctx: { boardId, sid, me: { uid, role, studentId } }. Returns the transport (control + data planes). */
export function createTransportOn(store, ctx, stats) {
  const B = "boards/" + ctx.boardId;
  const S = () => B + "/vrSessions/" + ctx.sid;
  const me = ctx.me || {};
  const subs = new Set();
  const track = (u) => { subs.add(u); return () => { subs.delete(u); u(); }; };
  const capS = (s) => { if (typeof s !== "string" || s.length > STATE_MAX) throw new Error("state over " + STATE_MAX + " chars"); return s; };
  const by = () => (me.role === "teacher" ? "teacher" : me.studentId);
  const podPath = (p) => S() + "/pods/" + p;
  let seq = 0;
  const control = {
    get sid() { return ctx.sid; },
    async createSession(sess, { stateJson = "", code = null, title = "" } = {}) {
      ctx.sid = ctx.sid || newSid();
      const ops = [
        { op: "set", path: S(), data: { ...sess, hostUid: me.uid, status: "live", hostBeatAt: TS, createdAt: TS, expiresAt: AT(Date.now() + 3 * 3600e3), spotlightUntil: AT(0) } },
        { op: "set", path: S() + "/stage/live", data: { s: capS(stateJson), schema: SCHEMA, seq: 0, epoch: 0, updatedBy: "teacher", updatedAt: TS, src: "teacher" } },
        { op: "set", path: B, merge: true, data: { liveVr: { sid: ctx.sid, moduleId: sess.moduleId, file: sess.file, title: title || sess.title, startedAt: Date.now() } } }
      ];
      if (code && isJoinCode(code)) ops.push({ op: "set", path: "vrCodes/" + code, data: { boardId: ctx.boardId, sid: ctx.sid, teacherUid: me.uid, expiresAt: AT(Date.now() + 3 * 3600e3) } });
      await store.batch(ops);
      return ctx.sid;
    },
    updateSession: (patch) => store.update(S(), convPatch(patch)),
    async endSession(summary = {}) {
      const sess = await store.get(S()).catch(() => null);
      await store.update(S(), { status: "ended", frozen: false, "panic.on": false, spotlightPodId: "", "pairing.on": false, summary });
      const ops = [];
      for (const c of ["assign", "joined", "stage", "pairing"]) for (const d of await store.list(S() + "/" + c).catch(() => [])) ops.push({ op: "delete", path: S() + "/" + c + "/" + d.id });
      ops.push({ op: "delete", path: S() + "/pairing/preview" }); // explicit: never leave the class map behind
      for (const p of await store.list(S() + "/pods").catch(() => [])) {
        for (const pr of await store.list(podPath(p.id) + "/presence").catch(() => [])) ops.push({ op: "delete", path: podPath(p.id) + "/presence/" + pr.id });
        ops.push({ op: "delete", path: podPath(p.id) });
      }
      ops.push({ op: "set", path: B, merge: true, data: { liveVr: DEL } });
      if (sess && sess.joinCode) ops.push({ op: "delete", path: "vrCodes/" + sess.joinCode });
      await store.batch(dedupe(ops));
    },
    onSession: (cb, err) => track(store.onDoc(S(), cb, err)),
    onAssign: (cb, err) => track(store.onDoc(S() + "/assign/" + me.studentId, cb, err)),
    onJoined: (cb, err) => track(store.onCol(S() + "/joined", cb, err)),
    onPods: (cb, err) => track(store.onCol(S() + "/pods", cb, err)),
    /** plan from vr-mp-core buildPodsPlan / proximityPlan: one atomic batch (assign + pods + session). */
    async sendToPods(plan, sessPatch, { replace = [] } = {}) {
      const ops = replace.map((id) => ({ op: "delete", path: podPath(id) }));
      for (const p of plan.pods) { const { id, ...d } = p; ops.push({ op: "set", path: podPath(id), data: { ...d, updatedAt: TS, batonAt: TS } }); }
      for (const [sid, a] of Object.entries(plan.assigns)) ops.push({ op: "set", path: S() + "/assign/" + sid, data: a });
      ops.push({ op: "update", path: S(), data: convPatch(sessPatch) });
      if (sessPatch && sessPatch.pairing && sessPatch.pairing.on === false) ops.push({ op: "delete", path: S() + "/pairing/preview" });
      await store.batch(dedupe(ops));
    },
    lockProximityGroups(plan, sessPatch, opt) { return control.sendToPods(plan, sessPatch, opt); },
    setPhase: (patch) => store.update(S(), convPatch(patch)),
    setPanic: (patch) => store.update(S(), convPatch(patch)),
    setSpotlight: (podId, ttlMs = 300e3) => store.update(S(), { spotlightPodId: podId || "", spotlightUntil: AT(podId ? Date.now() + ttlMs : 0) }),
    setPassthroughForced: (on) => store.update(S(), { passthroughForced: !!on }),
    async setStudentPassthroughAllowed(podId, on, podIds = []) { const ids = podId === "all" ? podIds : [podId]; await store.batch(ids.map((id) => ({ op: "update", path: podPath(id), data: { studentPassthroughAllowed: !!on } }))); },
    startPairing: (patch) => store.update(S(), convPatch(patch)),
    async stopPairing(patch) { await store.batch([{ op: "update", path: S(), data: convPatch(patch) }, { op: "delete", path: S() + "/pairing/preview" }]); },
    putPairingPreview: (p) => store.set(S() + "/pairing/preview", { ...p, ts: TS }),
    onPairingPreview: (cb, err) => track(store.onDoc(S() + "/pairing/preview", cb, err)),
    async movePlayer(mp) { const ops = Object.entries(mp.pods).map(([id, d]) => ({ op: "update", path: podPath(id), data: { ...d, updatedBy: "teacher", updatedAt: TS } })); ops.push({ op: "set", path: S() + "/assign/" + mp.studentId, data: mp.assign }); await store.batch(ops); },
    async kickToSolo(sp, studentId) {
      const { id, ...pod } = sp.pod, ops = [{ op: "set", path: podPath(id), data: { ...pod, updatedAt: TS, batonAt: TS } }, { op: "set", path: S() + "/assign/" + studentId, data: sp.assign }];
      if (sp.fromPatch) { const { id: fid, ...fp } = sp.fromPatch; ops.push({ op: "update", path: podPath(fid), data: { ...fp, updatedBy: "teacher", updatedAt: TS } }); }
      await store.batch(ops);
    },
    setBaton: (podId, studentId) => store.update(podPath(podId), { baton: studentId, batonAt: TS, updatedBy: by(), updatedAt: TS }),
    /** Driver passes the baton: only baton fields plus updatedBy and updatedAt (the rules check exactly this set). */
    passBaton: (podId, to) => store.update(podPath(podId), { baton: to, batonAt: TS, updatedBy: by(), updatedAt: TS }),
    hostBeat: (extra = {}) => store.update(S(), { hostBeatAt: TS, ...extra }),
    heartbeat: (extras = {}) => store.set(S() + "/joined/" + me.studentId, joinedPayload({ ...extras, ts: TS })),
    putGrouping: (id, g) => store.set(B + "/vrGroupings/" + id, g),
    async needHelp(on) { await store.update(B + "/students/" + me.studentId, on ? { handRaised: true, handRaisedAt: Date.now() } : { handRaised: false }); },
    clearHelp: (studentId) => store.update(B + "/students/" + studentId, { handRaised: false }),
    onStudents: (cb, err) => track(store.onCol(B + "/students", cb, err)),
    onSeats: (cb, err) => track(store.onCol(B + "/seats", cb, err)),
    async adopt(stateJson, epoch) { await store.update(S() + "/stage/live", { s: capS(stateJson), epoch, seq: ++seq, updatedBy: "teacher", updatedAt: TS, src: "adopt" }); }
  };
  const data = {
    /** Teacher: full meta. Co-Pilot: exactly s, seq, updatedBy, updatedAt (the rules allow nothing else). */
    putStage(stateJson, meta = {}) {
      const base = { s: capS(stateJson), seq: ++seq, updatedBy: by(), updatedAt: TS };
      if (me.role === "teacher") Object.assign(base, { schema: SCHEMA, src: meta.src || "teacher" }, meta.epoch != null ? { epoch: meta.epoch } : {});
      return store.update(S() + "/stage/live", base);
    },
    onStage: (cb, err) => track(store.onDoc(S() + "/stage/live", cb, err)),
    putTeacherPose: (pose, extra = {}) => store.set(S() + "/stage/teacher", { pose, ts: TS, ...extra }),
    onTeacherPose: (cb, err) => track(store.onDoc(S() + "/stage/teacher", cb, err)),
    async pushSnapshot(stateJson, podIds, epoch) {
      capS(stateJson);
      const ops = [{ op: "update", path: S() + "/stage/live", data: { s: stateJson, epoch, seq: ++seq, updatedBy: "teacher", updatedAt: TS, src: "snapshot" } }];
      for (const id of podIds) ops.push({ op: "update", path: podPath(id), data: { s: stateJson, epoch, forkOf: seq, seq: 0, updatedBy: "teacher", updatedAt: TS } });
      await store.batch(ops);
    },
    putPod: (podId, stateJson, meta = {}) => store.update(podPath(podId), { s: capS(stateJson), seq: ++seq, updatedBy: by(), updatedAt: TS, ...(meta.ev ? { ev: meta.ev.slice(-MAX_EV) } : {}) }),
    onPod: (podId, cb, err) => track(store.onDoc(podPath(podId), cb, err)),
    putPresence: (podId, pose, extras = {}) => store.set(podPath(podId) + "/presence/" + (me.role === "teacher" ? TEACHER_KEY : me.studentId), me.role === "teacher" ? { pose, ts: TS, label: "Teacher", device: extras.device || "2d" } : presencePayload({ ...extras, pose, ts: TS })),
    delPresence: (podId) => store.del(podPath(podId) + "/presence/" + (me.role === "teacher" ? TEACHER_KEY : me.studentId)),
    onPresence: (podId, cb, err) => track(store.onCol(podPath(podId) + "/presence", cb, err)),
    onSpotlight: (podId, cb, err) => track(store.onDoc(podPath(podId), cb, err)),
    async putEvent(podId, ev, prevEv) { await store.update(podPath(podId), { ev: eventsAppend(prevEv, ev), updatedBy: by(), updatedAt: TS }); }
  };
  return {
    kind: store.kind, store, me, ctx,
    caps: { poseHz: 1, liveDragHz: 1, maxPodPeers: 6, binary: false },
    control, data,
    stats: () => ({ ...stats }),
    close() { for (const u of [...subs]) { try { u(); } catch { /* already gone */ } } subs.clear(); }
  };
}
/** Session patches may carry nested objects (pairing, panic): send them whole; turn ms timestamps into AT() tokens. */
function convPatch(p = {}) { const o = { ...p }; if (typeof o.spotlightUntil === "number") o.spotlightUntil = AT(o.spotlightUntil); return o; }
function dedupe(ops) { const seen = new Map(); for (const o of ops) { const k = o.op + ":" + o.path; if (o.op === "delete") { for (const kk of [...seen.keys()]) if (kk.endsWith(":" + o.path) && kk.startsWith("delete")) seen.delete(kk); } seen.set(k, o); } return [...seen.values()]; }
export function newSid(rand = Math.random) { const a = "abcdefghijkmnpqrstuvwxyz23456789"; let s = ""; for (let i = 0; i < 12; i++) s += a[Math.floor(rand() * a.length)]; return s; }

// ---------- Lite (zero-paste) transport: the session on boards/{b}.vrLive, student traffic on students/{id}.vrLite ----------
/** Supported: banner, Stage + Demo Lock, Freeze, Push Snapshot, teacher-assigned pods with teacher-written state, Class Passthrough, Need Help. */
export function createBoardLiteTransport(store, ctx, stats) {
  const B = "boards/" + ctx.boardId, me = ctx.me || {};
  const subs = new Set(), track = (u) => { subs.add(u); return () => { subs.delete(u); u(); }; };
  const no = async () => ({ unsupported: true });
  const put = (patch) => { const o = {}; for (const [k, v] of Object.entries(patch)) o["vrLive." + k] = v; return store.update(B, o); };
  const onLive = (fn) => track(store.onDoc(B, (b) => fn((b && b.vrLive) || null)));
  let lastWrite = 0;
  const control = {
    get sid() { return ctx.sid; },
    async createSession(sess, { stateJson = "" } = {}) { ctx.sid = ctx.sid || newSid(); await store.set(B, { vrLive: { ...sess, sid: ctx.sid, lite: true, stage: stateJson, epoch: 0, pods: {}, assign: {} }, liveVr: { sid: ctx.sid, moduleId: sess.moduleId, file: sess.file, title: sess.title, startedAt: Date.now(), lite: true } }, true); return ctx.sid; },
    updateSession: put, setPhase: put, setPanic: put, startPairing: put, stopPairing: put,
    async endSession() { await store.set(B, { vrLive: DEL, liveVr: DEL }, true); },
    onSession: (cb) => onLive((l) => cb(l && { ...l, status: l.status || "live" })),
    onAssign: (cb) => onLive((l) => cb(l && l.assign && l.assign[me.studentId] ? l.assign[me.studentId] : null)),
    onJoined: (cb) => track(store.onCol(B + "/students", (l) => cb(l.filter((d) => d.data && d.data.vrLite && d.data.vrLite.sid === ctx.sid).map((d) => ({ id: d.id, data: d.data.vrLite }))))),
    onPods: (cb) => onLive((l) => cb(Object.entries((l && l.pods) || {}).map(([id, data]) => ({ id, data })))),
    async sendToPods(plan, sessPatch) { const pods = {}; for (const p of plan.pods) { const { id, ...d } = p; pods[id] = d; } await put({ ...sessPatch, pods, assign: plan.assigns }); },
    lockProximityGroups(plan, sessPatch) { return control.sendToPods(plan, sessPatch); },
    setSpotlight: (podId, ttl = 300e3) => put({ spotlightPodId: podId || "", spotlightUntil: podId ? Date.now() + ttl : 0 }),
    setPassthroughForced: (on) => put({ passthroughForced: !!on }),
    setStudentPassthroughAllowed: no, putPairingPreview: no, onPairingPreview: () => () => {}, movePlayer: no, kickToSolo: no, setBaton: no, passBaton: no, putGrouping: no, adopt: no,
    hostBeat: (extra = {}) => put({ hostBeatAt: Date.now(), ...extra }),
    // students write at most every 4 s (0.25 Hz) and only on change: these writes re-render the teacher's student listeners
    async heartbeat(extras = {}) { if (Date.now() - lastWrite < 4000) return { throttled: true }; lastWrite = Date.now(); await store.update(B + "/students/" + me.studentId, { vrLite: { sid: ctx.sid, ...joinedPayload({ ...extras, ts: Date.now() }) } }); },
    needHelp: (on) => store.update(B + "/students/" + me.studentId, on ? { handRaised: true, handRaisedAt: Date.now() } : { handRaised: false }),
    clearHelp: (id) => store.update(B + "/students/" + id, { handRaised: false }),
    onStudents: (cb) => track(store.onCol(B + "/students", cb)), onSeats: (cb) => track(store.onCol(B + "/seats", cb))
  };
  const data = {
    putStage: (s) => (me.role === "teacher" ? put({ stage: s }) : no()),
    onStage: (cb) => onLive((l) => cb(l ? { s: l.stage, epoch: l.epoch || 0, updatedBy: "teacher" } : null)),
    putTeacherPose: no, onTeacherPose: () => () => {},
    async pushSnapshot(s, podIds, epoch) { const o = { stage: s, epoch }; for (const id of podIds) { o["pods." + id + ".s"] = s; o["pods." + id + ".epoch"] = epoch; } await put(o); },
    putPod: (podId, s) => (me.role === "teacher" ? put({ ["pods." + podId + ".s"]: s }) : no()),
    onPod: (podId, cb) => onLive((l) => cb(l && l.pods ? l.pods[podId] || null : null)),
    putPresence: no, delPresence: no, onPresence: () => () => {}, onSpotlight: (podId, cb) => data.onPod(podId, cb), putEvent: no
  };
  return { kind: "board-lite", lite: true, store, me, ctx, caps: { poseHz: 0, liveDragHz: 0.25, maxPodPeers: 6, binary: false }, control, data, stats: () => ({ ...stats }), close() { for (const u of [...subs]) u(); subs.clear(); } };
}

// ---------- factory ----------
/** kind: "firestore" | "board-lite" | "local". ctx: { boardId, sid, me, fs, db, storage }. */
export function createTransport(kind, ctx) {
  const stats = { reads: 0, writes: 0, bytesUp: 0, bytesDown: 0, lagMs: 0 };
  if (kind === "firestore" || kind === "board-lite-firestore") {
    const store = firestoreStore(ctx.fs, ctx.db, stats);
    return kind === "firestore" ? createTransportOn(store, ctx, stats) : createBoardLiteTransport(store, ctx, stats);
  }
  if (kind === "local" || kind === "board-lite") {
    const store = localStore({ me: ctx.me, storage: ctx.storage === undefined ? globalThis.localStorage : ctx.storage, stats, prefix: ctx.prefix });
    return kind === "local" ? createTransportOn(store, ctx, stats) : createBoardLiteTransport(store, ctx, stats);
  }
  throw new Error("unknown transport " + kind);
}
/** Go Live with automatic Lite fallback: a permission-denied on the first session create switches to board-lite. */
export async function goLiveWithFallback(makeFull, makeLite, sess, opts) {
  const full = makeFull();
  try { await full.control.createSession(sess, opts); return { transport: full, lite: false }; }
  catch (err) {
    if (!(err && (err.code === "permission-denied" || /permission/i.test(String(err.message))))) throw err;
    full.close(); const lite = makeLite(); lite.ctx.sid = null; await lite.control.createSession(sess, opts); return { transport: lite, lite: true };
  }
}
