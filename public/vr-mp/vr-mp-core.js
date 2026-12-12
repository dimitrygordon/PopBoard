// PopBoard Class Session core: pure logic only (no DOM, no Firebase, no three.js), so every rule here is Node-testable.
// State machine (Stage -> Pods -> Debrief), grouping (individual, pairs, groups of N, seat neighbors, proximity, custom),
// classroom-origin calibration, label privacy, pose packing, write coalescing, payload caps, baton and passthrough policy.

export const SCHEMA = 1;
export const STATE_MAX = 6000;          // chars of the JSON state string (rules cap it too)
export const POSE_BYTES = 24;           // packs to 32 base64 chars
export const POS_LIMIT_CM = 5000;       // classroom plane clamp, matches the rules
export const TEACHER_KEY = "_teacher", RESERVED_IDS = ["teacher", "_teacher"]; // the teacher's presence key; never a student id
export const MAX_POD = 6, SOFT_POD = 4, MAX_PINS = 3, MAX_EV = 8;
export const PHASES = ["stage", "pods", "debrief"];
export const CTLS = ["demo", "copilot", "open"];
export const LABEL_MODES = ["first", "initial", "alias"];
export const GROUP_KINDS = ["individual", "pairs", "groups", "seats", "proximity", "custom"];
export const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const TEACHER = "#FFB300";
// color-blind-safe pod palette, cyan first (PopBoard Study tokens)
export const PALETTE = ["#5FD3C4", "#F28E2B", "#B07AA1", "#76B7F2", "#EDC948", "#FF9DA7", "#9CDE6B", "#E15759"];
export const PAIRING_DEFAULTS = { radiusM: 1.8, maxSize: null, roomWidthM: 8 };
export const REACTIONS = ["none", "thumbs", "question", "idea", "wave", "check", "eyes"];

// ---------- small helpers ----------
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function rng(seed = 1) { // mulberry32, deterministic
  let a = (seed >>> 0) || 1;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function shuffle(list, seed = 1) {
  const r = rng(seed), a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
export function joinCode(rand = Math.random) { let s = ""; for (let i = 0; i < 4; i++) s += CODE_ALPHABET[Math.floor(rand() * CODE_ALPHABET.length) % CODE_ALPHABET.length]; return s; }
export const isJoinCode = (c) => typeof c === "string" && /^[A-HJKMNP-Z2-9]{4}$/.test(c);

// ---------- state machine ----------
export function newSession({ moduleId, file, title, hostUid, now = Date.now(), joinCode: code = null } = {}) {
  return {
    moduleId, file, title, schema: SCHEMA, status: "live", phase: "stage", ctl: "demo", copilotStudentId: "", batonMode: "driver", rotateSec: 0,
    frozen: false, panic: { on: false, eyesUp: true, since: 0 }, spotlightPodId: "", spotlightUntil: 0, labelMode: "initial", allowGuests: false,
    joinCode: code || "", hostUid, hostBeatAt: now, podsEpoch: 0, createdAt: now, expiresAt: now + 3 * 3600e3,
    passthroughForced: false, autoPassthroughOnPairing: true, passthroughBeforePairing: false,
    pairing: { on: false, radiusM: PAIRING_DEFAULTS.radiusM, maxSize: null, roomWidthM: PAIRING_DEFAULTS.roomWidthM, startedAt: 0, lockedAt: 0 },
    joinedCount: 0
  };
}
const LEGAL = {
  stage: ["sendToPods", "lockProximity", "setCtl", "pairingOn", "pairingOff", "panic", "end", "passthrough", "adopt"],
  pods: ["pullBack", "backToStage", "panic", "end", "passthrough", "sendToPods", "spotlight"],
  debrief: ["resumePods", "backToStage", "spotlight", "adopt", "panic", "end", "passthrough", "pairingOn", "pairingOff", "lockProximity", "sendToPods"]
};
/** Returns the session patch for an action, or throws on an illegal transition. Pure. */
export function transition(s, action, arg = {}) {
  if (!s || s.status !== "live") throw new Error("session is not live");
  if (!(LEGAL[s.phase] || []).includes(action)) throw new Error(action + " is not allowed in " + s.phase);
  const now = arg.now ?? Date.now();
  switch (action) {
    case "sendToPods": case "lockProximity": {
      const p = { phase: "pods", podsEpoch: (s.podsEpoch || 0) + 1, frozen: false, spotlightPodId: "", spotlightUntil: 0 };
      if (s.pairing && s.pairing.on) Object.assign(p, pairingOffPatch(s, now, action === "lockProximity"));
      return p;
    }
    case "pullBack": return { phase: "debrief" };
    case "backToStage": return { phase: "stage", spotlightPodId: "", spotlightUntil: 0 };
    case "resumePods": return { phase: "pods", spotlightPodId: "", spotlightUntil: 0 };
    case "setCtl": {
      if (!CTLS.includes(arg.ctl)) throw new Error("bad ctl");
      if (arg.ctl === "copilot" && !arg.studentId) throw new Error("copilot needs a student");
      return { ctl: arg.ctl, copilotStudentId: arg.ctl === "copilot" ? arg.studentId : "" };
    }
    case "pairingOn": {
      const r = clamp(+arg.radiusM || PAIRING_DEFAULTS.radiusM, 0.8, 3), m = arg.maxSize == null ? null : clamp(Math.round(arg.maxSize), 2, 6);
      const p = { pairing: { on: true, radiusM: r, maxSize: m, roomWidthM: clamp(+arg.roomWidthM || s.pairing?.roomWidthM || 8, 3, 30), startedAt: now, lockedAt: 0 } };
      if (s.autoPassthroughOnPairing !== false) { p.passthroughBeforePairing = !!s.passthroughForced; p.passthroughForced = true; }
      return p;
    }
    case "pairingOff": return pairingOffPatch(s, now, false);
    case "panic": return arg.on ? { panic: { on: true, eyesUp: arg.eyesUp !== false, since: now }, frozen: true } : { panic: { on: false, eyesUp: true, since: 0 }, frozen: false };
    case "spotlight": return arg.podId ? { spotlightPodId: arg.podId, spotlightUntil: now + (arg.ttlMs || 5 * 60e3) } : { spotlightPodId: "", spotlightUntil: 0 };
    case "passthrough": return { passthroughForced: !!arg.on };
    case "adopt": return {};
    case "end": return { status: "ended", frozen: false, panic: { on: false, eyesUp: true, since: 0 }, spotlightPodId: "", spotlightUntil: 0, pairing: { ...(s.pairing || {}), on: false } };
  }
  throw new Error("unknown action");
}
function pairingOffPatch(s, now, locked) {
  const p = { pairing: { ...(s.pairing || PAIRING_DEFAULTS), on: false, lockedAt: locked ? now : (s.pairing?.lockedAt || 0) } };
  if (s.autoPassthroughOnPairing !== false) p.passthroughForced = !!s.passthroughBeforePairing;
  return p;
}

// ---------- grouping ----------
export function groupIndividual(ids) { return ids.map((id) => [id]); }
/** Seeded pairs; an odd one out joins the last pair as a trio. */
export function groupPairs(ids, seed = 1) {
  const a = shuffle(ids, seed), out = [];
  for (let i = 0; i + 1 < a.length; i += 2) out.push([a[i], a[i + 1]]);
  if (a.length % 2) { if (out.length) out[out.length - 1].push(a[a.length - 1]); else out.push([a[a.length - 1]]); }
  return out;
}
/** k = ceil(n/N) balanced groups; sizes differ by at most 1; never a group of 1 unless n = 1. */
export function groupOfN(ids, N = 3, seed = 1) {
  const n = ids.length; if (!n) return [];
  N = clamp(Math.round(N) || 2, 2, MAX_POD);
  let k = Math.ceil(n / N); if (k > 1 && Math.floor(n / k) < 2) k = Math.max(1, Math.floor(n / 2));
  const a = shuffle(ids, seed), out = Array.from({ length: k }, () => []);
  a.forEach((id, i) => out[i % k].push(id));
  return out;
}
/** Seat neighbors: seed = unassigned seat with the smallest (y, x), plus its N-1 nearest unassigned seats. */
export function groupSeatNeighbors(ids, seats, N = 2, seed = 1) {
  const present = new Set(ids), bySid = new Map();
  for (const s of seats || []) if (s && s.studentId && present.has(s.studentId) && Number.isFinite(s.x) && Number.isFinite(s.y)) bySid.set(s.studentId, s);
  const seated = [...bySid.values()], free = new Set(seated.map((s) => s.studentId)), groups = [];
  N = clamp(Math.round(N) || 2, 2, MAX_POD);
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  while (free.size >= N) {
    const rest = seated.filter((s) => free.has(s.studentId)).sort((a, b) => a.y - b.y || a.x - b.x || (a.studentId < b.studentId ? -1 : 1));
    const s0 = rest[0], near = rest.slice(1).sort((a, b) => d(a, s0) - d(b, s0) || (a.studentId < b.studentId ? -1 : 1)).slice(0, N - 1);
    const g = [s0, ...near].map((s) => s.studentId); g.forEach((id) => free.delete(id)); groups.push(g);
  }
  for (const id of free) { // leftovers join the nearest group
    const me = bySid.get(id); let best = null, bd = Infinity;
    groups.forEach((g, gi) => { for (const o of g) { const dd = d(me, bySid.get(o)); if (dd < bd) { bd = dd; best = gi; } } });
    if (best == null) groups.push([id]); else groups[best].push(id);
  }
  const seatless = ids.filter((id) => !bySid.has(id));
  if (seatless.length) groupOfN(seatless, N, seed).forEach((g) => { if (g.length === 1 && groups.length) groups[groups.length - 1].push(g[0]); else groups.push(g); });
  return groups;
}
/**
 * Radius clustering for "Stand by your partner". points: [{id, x, z}] in cm (classroom frame).
 * Single-link union-find over edges sorted by distance (ties by id), with an optional size cap; leftovers attach to the
 * nearest cluster with room within 1.5 x radius, else stay solo and flagged alone. Deterministic and idempotent.
 */
export function clusterByProximity(points, { radiusCm = 180, maxSize = null } = {}) {
  const pts = [...points].filter((p) => p && p.id != null && Number.isFinite(p.x) && Number.isFinite(p.z)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const n = pts.length, parent = pts.map((_, i) => i), size = pts.map(() => 1), capped = new Set();
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const dist = (i, j) => Math.hypot(pts[i].x - pts[j].x, pts[i].z - pts[j].z);
  const edges = [];
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) { const d = dist(i, j); if (d <= radiusCm + 1e-9) edges.push([d, i, j]); }
  edges.sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]);
  for (const [, i, j] of edges) {
    const a = find(i), b = find(j); if (a === b) continue;
    if (maxSize != null && size[a] + size[b] > maxSize) { capped.add(a); capped.add(b); continue; }
    if (size[a] < size[b] || (size[a] === size[b] && b < a)) { parent[a] = b; size[b] += size[a]; } else { parent[b] = a; size[a] += size[b]; }
  }
  const comp = () => { const m = new Map(); for (let i = 0; i < n; i++) { const r = find(i); if (!m.has(r)) m.set(r, []); m.get(r).push(i); } return m; };
  let groups = comp();
  const alone = new Set();
  for (const [r, mem] of groups) if (mem.length === 1) { // attach a singleton to the nearest cluster with room
    const i = mem[0]; let best = null, bd = Infinity;
    for (const [r2, m2] of groups) { if (r2 === r || m2.length < 2 || (maxSize != null && m2.length >= maxSize)) continue; for (const j of m2) { const d = dist(i, j); if (d < bd || (d === bd && best != null && r2 < best)) { bd = d; best = r2; } } }
    if (best != null && bd <= 1.5 * radiusCm) { parent[i] = best; groups.get(best).push(i); groups.delete(r); } else alone.add(i);
  }
  groups = comp();
  const out = [...groups.values()].map((mem) => {
    mem.sort((a, b) => (pts[a].id < pts[b].id ? -1 : 1));
    const cx = mem.reduce((s, i) => s + pts[i].x, 0) / mem.length, cz = mem.reduce((s, i) => s + pts[i].z, 0) / mem.length;
    const root = find(mem[0]);
    return { memberIds: mem.map((i) => pts[i].id), centroid: { x: Math.round(cx), z: Math.round(cz) }, size: mem.length, alone: mem.length === 1 && alone.has(mem[0]), capped: maxSize != null && (capped.has(root) || mem.length >= maxSize) && mem.length > 1 };
  });
  out.sort((a, b) => a.centroid.z - b.centroid.z || a.centroid.x - b.centroid.x || (a.memberIds[0] < b.memberIds[0] ? -1 : 1));
  out.forEach((c, i) => { c.id = "c" + (i + 1); c.color = PALETTE[i % PALETTE.length]; });
  return out;
}
/** Tether segments between nearest cluster-mates (minimum spanning tree), flagged "near" within 20 percent of the limit. */
export function clusterTethers(cluster, byId, radiusCm) {
  const ids = cluster.memberIds.filter((id) => byId.get(id)); if (ids.length < 2) return [];
  const inT = new Set([ids[0]]), out = [];
  while (inT.size < ids.length) {
    let best = null;
    for (const a of inT) for (const b of ids) if (!inT.has(b)) { const p = byId.get(a), q = byId.get(b), d = Math.hypot(p.x - q.x, p.z - q.z); if (!best || d < best.d) best = { a, b, d }; }
    inT.add(best.b); out.push({ a: best.a, b: best.b, d: best.d, near: best.d >= radiusCm * 0.8 });
  }
  return out;
}
/** Groups -> the atomic Send to Pods plan: pod docs + one assign doc per student. */
export function buildPodsPlan(groups, { formedBy = "custom", labels = {}, state = "", epoch = 0, labelMode = "initial" } = {}) {
  const pods = [], assigns = {};
  groups.filter((g) => g && g.length).forEach((g, i) => {
    const solo = g.length === 1 && formedBy === "individual";
    const id = solo ? "solo-" + g[0] : "pod-" + (i + 1);
    const lab = {}; g.forEach((sid) => { lab[sid] = displayLabel(labels[sid] || sid, labelMode, sid); });
    pods.push({ id, label: solo ? "Solo" : "Pod " + (i + 1), members: [...g], labels: lab, color: PALETTE[i % PALETTE.length], baton: g[0], batonAt: 0, s: state, schema: SCHEMA, seq: 0, epoch, forkOf: 0, updatedBy: "teacher", ev: [], studentPassthroughAllowed: true, formedBy });
    g.forEach((sid, slot) => { assigns[sid] = { podId: id, slot, role: g.length === 1 ? "solo" : slot === 0 ? "driver" : "observer", label: lab[sid] }; });
  });
  return { pods, assigns, formedBy };
}
/** Lock Proximity Groups: clusters -> plan. Alone students become solo pods. */
export function proximityPlan(clusters, unplaced = [], opts = {}) {
  const groups = clusters.map((c) => c.memberIds).concat(unplaced.map((id) => [id]));
  const plan = buildPodsPlan(groups, { ...opts, formedBy: "proximity" });
  plan.pods.forEach((p) => { if (p.members.length === 1) p.label = "Solo"; });
  return plan;
}
/** Move a student between pods (regroup live). Returns the docs to write; null if nothing changes. */
export function movePlan(pods, studentId, toPodId) {
  const from = pods.find((p) => p.members.includes(studentId)), to = pods.find((p) => p.id === toPodId);
  if (!to || (from && from.id === to.id)) return null;
  const out = { pods: {}, assign: null };
  if (from) { const m = from.members.filter((x) => x !== studentId); out.pods[from.id] = { members: m, baton: from.baton === studentId ? (m[0] || "") : from.baton }; }
  const m2 = [...to.members, studentId]; out.pods[to.id] = { members: m2, baton: to.baton || m2[0] };
  out.assign = { podId: to.id, slot: m2.length - 1, role: m2.length === 1 ? "solo" : "observer", label: (to.labels || {})[studentId] || "" };
  return out;
}
/** Kick to Solo: a private solo pod seeded from the student's current pod state. */
export function soloPlan(pods, studentId, label = "") {
  const from = pods.find((p) => p.members.includes(studentId)), id = "solo-" + studentId;
  const pod = { id, label: "Solo", members: [studentId], labels: { [studentId]: label }, color: from ? from.color : PALETTE[0], baton: studentId, batonAt: 0, s: from ? from.s : "", schema: SCHEMA, seq: 0, epoch: from ? from.epoch || 0 : 0, forkOf: 0, updatedBy: "teacher", ev: [], studentPassthroughAllowed: from ? from.studentPassthroughAllowed !== false : true, formedBy: "custom" };
  const fromPatch = from && from.id !== id ? { id: from.id, members: from.members.filter((x) => x !== studentId), baton: from.baton === studentId ? (from.members.find((x) => x !== studentId) || "") : from.baton } : null;
  return { pod, fromPatch, assign: { podId: id, slot: 0, role: "solo", label } };
}
/** Late joiner: the smallest non-solo pod (ties by id), else a new solo pod. */
export function autoSlot(pods) {
  const c = pods.filter((p) => !p.id.startsWith("solo-") && p.members.length < MAX_POD).sort((a, b) => a.members.length - b.members.length || (a.id < b.id ? -1 : 1));
  return c[0] ? c[0].id : null;
}
export function nextBaton(pod) { const m = pod.members || []; if (m.length < 2) return pod.baton; const i = m.indexOf(pod.baton); return m[(i + 1) % m.length]; }
/** Baton handoff check (mirrors the rules): only the holder, only to a pod-mate. */
export function canPassBaton(pod, from, to) { return !!pod && pod.baton === from && (pod.members || []).includes(to) && to !== from; }
/** May this student write the pod's state right now? (mirrors the rules) */
export function canWritePod(sess, pod, studentId) {
  if (!sess || !pod || sess.status !== "live" || sess.phase !== "pods" || sess.frozen) return false;
  if (!(pod.members || []).includes(studentId)) return false;
  return pod.baton === studentId || sess.batonMode === "free";
}
export function canCopilot(sess, studentId) { return !!sess && sess.status === "live" && sess.phase === "stage" && !sess.frozen && sess.ctl === "copilot" && sess.copilotStudentId === studentId; }
/** "Teacher is driving" is shown while the teacher's visible presence is in a pod; the pod baton is never touched by Drop In. */
export function drivingLabel(pod, teacherPresent, labelOf = (id) => id) {
  if (teacherPresent) return "Teacher is driving";
  if (!pod || (pod.members || []).length < 2) return "";
  return labelOf(pod.baton) + " is driving";
}
export function podStuck(pod, students = {}, now = Date.now(), idleMs = 180e3) {
  const mem = pod.members || [];
  if (mem.some((id) => students[id] && (students[id].handRaised || students[id].confusionState === "red"))) return true;
  return !!pod.updatedAt && now - pod.updatedAt > idleMs;
}

// ---------- calibration (classroom plane, cm; +X right facing the board, -Z toward the board) ----------
/** Head pose at Align -> calibration. headPos in metres (local-floor), yaw in radians (three.js Y rotation), anchor in cm. */
export function calibrate(headPos, yaw, anchor = { x: 0, z: 0 }) { return { ox: headPos.x, oz: headPos.z, yaw, ax: anchor.x, az: anchor.z }; }
/** local-floor point (m) -> classroom plane (cm): RotY(-yaw) * (p - o) + a. */
export function toClassroom(cal, p) {
  const dx = (p.x - cal.ox) * 100, dz = (p.z - cal.oz) * 100, c = Math.cos(-cal.yaw), s = Math.sin(-cal.yaw);
  return { x: cal.ax + (dx * c + dz * s), z: cal.az + (-dx * s + dz * c) };
}
/** classroom plane (cm) -> local-floor point (m), the inverse of toClassroom. */
export function fromClassroom(cal, q) {
  const dx = q.x - cal.ax, dz = q.z - cal.az, c = Math.cos(cal.yaw), s = Math.sin(cal.yaw);
  return { x: cal.ox + (dx * c + dz * s) / 100, z: cal.oz + (-dx * s + dz * c) / 100 };
}
/** Seat-chart (x, y) -> classroom plane (cm): bounding width scaled to roomWidthM, +y on the chart toward the back. */
export function seatToClassroom(seat, seats, roomWidthM = 8) {
  const xs = seats.map((s) => s.x), ys = seats.map((s) => s.y), minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys);
  const k = (roomWidthM * 100) / Math.max(1, maxX - minX), cx = (minX + maxX) / 2;
  return { x: Math.round((seat.x - cx) * k), z: Math.round(150 + (seat.y - minY) * k) };
}
/** posXZ for writes: two clamped integers, or undefined (the key is then omitted: never null). */
export function cleanPosXZ(p) {
  if (!p) return undefined;
  const x = Array.isArray(p) ? p[0] : p.x, z = Array.isArray(p) ? p[1] : p.z;
  if (!Number.isFinite(x) || !Number.isFinite(z)) return undefined;
  return [Math.round(clamp(x, -POS_LIMIT_CM, POS_LIMIT_CM)), Math.round(clamp(z, -POS_LIMIT_CM, POS_LIMIT_CM))];
}
/** joined/{studentId} payload: posXZ only when valid; ts is the server-time token supplied by the transport. */
export function joinedPayload({ ts, device = "2d", v = SCHEMA, ready = true, posXZ, calibrated, pt } = {}) {
  const o = { ts, device: device === "quest" ? "quest" : "2d", v, ready: !!ready };
  const p = cleanPosXZ(posXZ); if (p) o.posXZ = p;
  if (calibrated !== undefined) o.calibrated = !!calibrated;
  if (pt !== undefined) o.pt = !!pt;
  return o;
}
/** a pin as the rules accept it: { pos: [x, y, z] numbers, note: int 0..9 }, else null */
export function cleanPin(p) {
  if (!p || typeof p !== "object" || !Array.isArray(p.pos) || p.pos.length !== 3 || !p.pos.every((v) => Number.isFinite(+v))) return null;
  const pos = p.pos.map((v) => Math.round(+v * 1000) / 1000);
  if (!pos.every((v) => Math.abs(v) <= 50)) return null; // rules bound pin coordinates to +-50 m
  return { pos, note: clamp(Math.round(+p.note || 0), 0, 9) };
}
/** presence payload: pins always a list of at most 3 well-formed pins; posXZ only when valid. */
export function presencePayload({ ts, pose, device = "2d", react = 0, wantBaton = false, pins, label = "", posXZ, calibrated, pt } = {}) {
  const o = { ts, pose: typeof pose === "string" ? pose.slice(0, 48) : "", device: device === "quest" ? "quest" : "2d", react: clamp(react | 0, 0, REACTIONS.length - 1), wantBaton: !!wantBaton, pins: Array.isArray(pins) ? pins.map(cleanPin).filter(Boolean).slice(-MAX_PINS) : [], label: String(label).slice(0, 24) };
  const p = cleanPosXZ(posXZ); if (p) o.posXZ = p;
  if (calibrated !== undefined) o.calibrated = !!calibrated;
  if (pt !== undefined) o.pt = !!pt;
  return o;
}
/** Virtual locomotion: move within the room rectangle; snap steps of 0.5 m for headsets. */
export function moveVirtual(pos, dx, dz, roomWidthM = 8, roomDepthM = 10) {
  const hw = roomWidthM * 50; return { x: Math.round(clamp(pos.x + dx, -hw, hw)), z: Math.round(clamp(pos.z + dz, 0, roomDepthM * 100)) };
}

// ---------- labels and privacy ----------
export function displayLabel(name, mode = "initial", alias = "") {
  const parts = String(name || "").trim().split(/[\s._-]+/).filter(Boolean);
  const cap = (w) => w ? w[0].toUpperCase() + w.slice(1) : "";
  if (mode === "alias" || !parts.length) return aliasFor(alias || name);
  if (mode === "first") return cap(parts[0]).slice(0, 14);
  return parts.length > 1 ? cap(parts[0]).slice(0, 12) + " " + parts[parts.length - 1][0].toUpperCase() + "." : cap(parts[0]).slice(0, 14);
}
const ALIAS_A = ["Amber", "Cobalt", "Coral", "Jade", "Lunar", "Solar", "Teal", "Violet"], ALIAS_B = ["Comet", "Quark", "Wave", "Prism", "Orbit", "Photon", "Nova", "Ion"];
export function aliasFor(key) { let h = 2166136261; for (const ch of String(key)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0; return ALIAS_A[h % 8] + " " + ALIAS_B[(h >>> 3) % 8]; }
/** Stage, Spotlight and recordings always use the alias. */
export const labelFor = (ctx, name, mode, id) => (ctx === "stage" || ctx === "spotlight" ? aliasFor(id || name) : displayLabel(name, mode, id));

// ---------- pose: 24 bytes -> 32 base64 chars ----------
const toI16 = (m) => clamp(Math.round(m * 1000), -32768, 32767), toU8a = (r) => (Math.round(((r % (2 * Math.PI)) + 2 * Math.PI) / (2 * Math.PI) * 256) % 256);
const b64 = (u8) => { let s = ""; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const unb64 = (s) => { const t = atob(s), u = new Uint8Array(t.length); for (let i = 0; i < t.length; i++) u[i] = t.charCodeAt(i); return u; };
/** pose: { head:[x,y,z] m, rot:[yaw,pitch,roll] rad, rh:[x,y,z] m rel head, lh, flags, react } */
export function packPose(p) {
  const buf = new ArrayBuffer(POSE_BYTES), v = new DataView(buf); let o = 0;
  for (const k of [0, 1, 2]) { v.setInt16(o, toI16(p.head?.[k] || 0), true); o += 2; }
  for (const k of [0, 1, 2]) v.setUint8(o++, toU8a(p.rot?.[k] || 0));
  for (const h of ["rh", "lh"]) for (const k of [0, 1, 2]) { v.setInt16(o, toI16(p[h]?.[k] || 0), true); o += 2; }
  v.setUint8(o++, (p.flags || 0) & 255); v.setUint8(o++, (p.react || 0) & 255); v.setUint8(o++, 0);
  return b64(new Uint8Array(buf));
}
export function unpackPose(str) {
  const u = unb64(str); if (u.length !== POSE_BYTES) return null;
  const v = new DataView(u.buffer); let o = 0; const r = { head: [], rot: [], rh: [], lh: [] };
  for (let k = 0; k < 3; k++) { r.head.push(v.getInt16(o, true) / 1000); o += 2; }
  for (let k = 0; k < 3; k++) { let a = v.getUint8(o++) / 256 * 2 * Math.PI; if (a > Math.PI) a -= 2 * Math.PI; r.rot.push(a); }
  for (const h of ["rh", "lh"]) for (let k = 0; k < 3; k++) { r[h].push(v.getInt16(o, true) / 1000); o += 2; }
  r.flags = v.getUint8(o++); r.react = v.getUint8(o++);
  return r;
}
/** Deadband: skip a pose write if the head moved < 3 cm, turned < 4 degrees and hands moved < 3 cm. */
export function poseMoved(a, b) {
  if (!a || !b) return true;
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const ang = (x, y) => { let t = Math.abs(x - y) % (2 * Math.PI); return t > Math.PI ? 2 * Math.PI - t : t; };
  if (d(a.head, b.head) >= 0.03) return true;
  if (a.rot.some((r, i) => ang(r, b.rot[i]) >= (4 * Math.PI) / 180)) return true;
  if (d(a.rh, b.rh) >= 0.03 || d(a.lh, b.lh) >= 0.03) return true;
  return (a.flags | 0) !== (b.flags | 0) || (a.react | 0) !== (b.react | 0);
}
/** Ring slot around the bench: radius 1.1 m, the teacher slot at the front (angle 0 faces the viewer side). */
export function ringSlot(i, n, radius = 1.1) { const a = Math.PI + (n <= 1 ? 0 : (i - (n - 1) / 2) * Math.min(0.9, (2 * Math.PI) / Math.max(n + 1, 3))); return { x: Math.sin(a) * radius, z: Math.cos(a) * radius, yaw: a + Math.PI }; }

// ---------- write coalescing: leading + trailing, at most one per minMs, immediate on flush ----------
export function createCoalescer(send, { minMs = 1000, now = () => Date.now(), timer = (fn, ms) => setTimeout(fn, ms), clear = (h) => clearTimeout(h) } = {}) {
  let last = -Infinity, pending = null, h = null, sent = 0;
  const fire = () => { h = null; if (pending === null) return; const v = pending; pending = null; last = now(); sent++; send(v); };
  return {
    push(v) { pending = v; const wait = last + minMs - now(); if (wait <= 0 && !h) fire(); else if (!h) h = timer(fire, Math.max(0, wait)); },
    flush() { if (h) { clear(h); h = null; } fire(); },
    cancel() { if (h) clear(h); h = null; pending = null; },
    get sent() { return sent; }, get pending() { return pending !== null; }
  };
}

// ---------- payload safety ----------
export function hasNestedArray(v, inArr = false) {
  if (Array.isArray(v)) return inArr || v.some((x) => hasNestedArray(x, true));
  if (v && typeof v === "object") return Object.values(v).some((x) => hasNestedArray(x, false));
  return false;
}
/** Adapter state -> JSON string for the wire. Drops private keys; throws on nested arrays or over-size payloads. */
export function encodeState(state, privateKeys = []) {
  if (!state || typeof state !== "object") throw new Error("state must be an object");
  const o = {}; for (const [k, v] of Object.entries(state)) if (!privateKeys.includes(k) && v !== undefined) o[k] = v;
  if (hasNestedArray(o)) throw new Error("nested arrays are not allowed in state");
  const s = JSON.stringify(o); if (s.length > STATE_MAX) throw new Error("state over " + STATE_MAX + " chars");
  return s;
}
export function decodeState(s) { if (typeof s !== "string" || !s || s.length > STATE_MAX) return null; try { const o = JSON.parse(s); return o && typeof o === "object" && !Array.isArray(o) ? o : null; } catch { return null; } }
export function eventsAppend(ev, e) { return [...(Array.isArray(ev) ? ev : []), e].slice(-MAX_EV); }

// ---------- passthrough policy ----------
/** -> { on, locked, reason }. Forced always wins (safety); a pod may disallow the student toggle otherwise. */
export function passthroughPolicy({ supported = false, forced = false, podAllowed = true, choice = false, inSession = true } = {}) {
  if (!supported) return { on: false, locked: true, reason: "Passthrough unavailable on this device" };
  if (!inSession) return { on: !!choice, locked: false, reason: "" };
  if (forced) return { on: true, locked: true, reason: "Teacher turned on Class Passthrough" };
  if (!podAllowed) return { on: false, locked: true, reason: "Your teacher has passthrough set for the class" };
  return { on: !!choice, locked: false, reason: "" };
}

/** Student view of the session -> lock and follow decisions. */
export function studentMode(sess, { me, pod = null, teacherPresent = false, hostLost = false, now = Date.now() } = {}) {
  if (!sess || sess.status !== "live") return { follow: "none", locked: false, write: "none", banner: "" };
  // the teacher's tab is gone: never strand the class in Demo Lock or a freeze (pods keep their own baton)
  if (hostLost && sess.phase !== "pods") return { follow: "none", locked: false, write: "none", banner: "" };
  if (sess.panic && sess.panic.on && !hostLost) return { follow: "stage", locked: true, write: "none", banner: "Eyes up. Teacher is talking." };
  if (sess.pairing && sess.pairing.on && sess.phase !== "pods") return { follow: "stage", locked: true, write: "none", banner: "Stand next to your partner, then wait for your teacher." };
  if (sess.phase === "debrief" && sess.spotlightPodId && sess.spotlightUntil > now) return { follow: "spotlight", locked: true, write: "none", banner: "" };
  if (sess.phase === "stage" || sess.phase === "debrief") {
    if (sess.ctl === "copilot" && sess.copilotStudentId === me) return { follow: "stage", locked: false, write: "stage", banner: "" };
    if (sess.ctl === "open") return { follow: "chip", locked: false, write: "none", banner: "" };
    return { follow: "stage", locked: true, write: "none", banner: "" };
  }
  if (!pod) return { follow: "none", locked: false, write: "none", banner: "Waiting for your teacher to place you." };
  if ((pod.members || []).length === 1) return { follow: "pod", locked: false, write: "pod", banner: "" };
  if (teacherPresent) return { follow: "pod", locked: true, write: "none", banner: "" };
  const drive = pod.baton === me || sess.batonMode === "free";
  return { follow: "pod", locked: !drive, write: drive ? "pod" : "none", banner: "" };
}
