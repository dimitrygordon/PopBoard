// Simulation helpers for stills, budget tests and demos (zero Firebase):
//  ?mpsim=N  N fake pod-mates around the bench   ?mppos=x,z  my classroom position (cm)   ?arsim=1  fake alpha-blend session
//  ?mplocal=1 seeds a demo board in localStorage so the local transport has a roster (teacher T, students s1..s4).
import { PALETTE, ringSlot } from "./vr-mp-core.js";

export function simParams(search = location.search) {
  const q = new URLSearchParams(search);
  const n = Math.max(0, Math.min(8, parseInt(q.get("mpsim") || "0", 10) || 0));
  const pos = (q.get("mppos") || "").split(",").map(Number);
  return { peers: n, pos: pos.length === 2 && pos.every(Number.isFinite) ? { x: pos[0], z: pos[1] } : null, ar: q.get("arsim") === "1" };
}
const SIM_NAMES = ["Ivy L.", "Jon M.", "Kai N.", "Lia O.", "Max Q.", "Noa U.", "Oli V.", "Pia Z."]; // never a demo-roster name, so stills never show two "Ava K."
/** Fake pod-mates for ?mpsim=N: seated around the bench ring, the first one is the Driver. */
export function simPeers(n, t = 0) {
  return Array.from({ length: n }, (_, i) => {
    const s = ringSlot(i, n, 1.1);
    return { id: "sim" + i, label: SIM_NAMES[i], color: PALETTE[i % PALETTE.length], role: i === 0 ? "driver" : "observer", slot: s, bob: Math.sin(t * 0.8 + i) * 0.01 };
  });
}
export const DEMO_BOARD = "demo-class";
export const DEMO_ROSTER = [
  { sid: "s1", uid: "u1", name: "Ava Kim", seat: { x: 1, y: 1 } }, { sid: "s2", uid: "u2", name: "Ben Ruiz", seat: { x: 2, y: 1 } },
  { sid: "s3", uid: "u3", name: "Cam Diaz", seat: { x: 1, y: 3 } }, { sid: "s4", uid: "u4", name: "Dee Park", seat: { x: 4, y: 3 } },
  { sid: "s5", uid: "u5", name: "Eli Stone", seat: { x: 5, y: 2 } }
];
/** Seed the local demo board (idempotent). */
export function seedDemoBoard(storage = localStorage, prefix = "vrmp:", board = DEMO_BOARD) {
  const k = (p) => prefix + p, put = (p, d) => { if (!storage.getItem(k(p))) storage.setItem(k(p), JSON.stringify(d)); };
  put("boards/" + board, { name: "Period 3 Physics", ownerUid: "T", teacherAccount: "Mr. Gordon" });
  put("teachers/T", { name: "Mr. Gordon", approved: true });
  DEMO_ROSTER.forEach((r, i) => {
    put("boards/" + board + "/students/" + r.sid, { username: r.name, uid: r.uid, secured: false });
    put("boards/" + board + "/members/" + r.uid, { studentId: r.sid, username: r.name });
    put("boards/" + board + "/seats/seat" + (i + 1), { x: r.seat.x, y: r.seat.y, studentId: r.sid });
  });
  return board;
}
export function demoNames() { return Object.fromEntries(DEMO_ROSTER.map((r) => [r.sid, r.name])); }
export function demoMe(uid) {
  if (uid === "T" || !uid) return { uid: "T", role: "teacher", studentId: null, name: "Mr. Gordon" };
  const r = DEMO_ROSTER.find((x) => x.uid === uid || x.sid === uid);
  return r ? { uid: r.uid, role: "student", studentId: r.sid, name: r.name } : { uid, role: "guest", studentId: null, name: "Guest" };
}
