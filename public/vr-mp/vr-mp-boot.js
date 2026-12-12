// Class Session boot, loaded by a lab only when its URL has ?board=, ?teacher=, ?mp= or the ?mplocal=1 demo flag.
// Loads Firebase lazily, resolves the caller (teacher / student / guest), then mounts the teacher Class Session
// toggle + Director Console or the student Join banner + HUD. Solo users never reach this file.
import { shouldUseEmulators, normalizeId } from "../board-return.js?v=20261022a";
import { createTransport, goLiveWithFallback } from "./vr-mp-transport.js";
import { createSessionRuntime } from "./vr-mp-session.js";
import { newSession, joinCode } from "./vr-mp-core.js";
import { encodeAdapterState } from "./vr-mp-adapter.js";
import { seedDemoBoard, demoNames, demoMe, DEMO_BOARD, simParams } from "./vr-mp-sim.js";
import { mountStudentHud, lockPanel } from "./vr-mp-hud.js";
import { mountDirector } from "./vr-mp-director.js";
import { mountBanner, joinUrl } from "./vr-mp-banner.js";

export const CONFIG = {
  apiKey: "AIzaSyClkHjUnQ96VNRj1FxyY-ca-AcDWYoX_m8",
  authDomain: "hotseat-4f661.firebaseapp.com",
  projectId: "hotseat-4f661",
  storageBucket: "hotseat-4f661.firebasestorage.app",
  messagingSenderId: "1052089495081",
  appId: "1:1052089495081:web:15293be177ad3a6f577638"
};
export const VER = "20261212a";
export const MP_KEYS = ["board", "teacher", "mp", "mplocal"];
export const wantsClassSession = (search = location.search) => { const q = new URLSearchParams(search); return MP_KEYS.some((k) => q.has(k)); };

function ensureCss() {
  if (document.getElementById("mpCss")) return;
  const l = document.createElement("link"); l.id = "mpCss"; l.rel = "stylesheet"; l.href = "vr-mp/vr-mp-director.css?v=" + VER; document.head.append(l);
  const f = document.createElement("link"); f.rel = "stylesheet"; f.href = "https://fonts.googleapis.com/css2?family=Oswald:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap"; document.head.append(f);
}
const fileName = () => location.pathname.split("/").pop() || "";

async function loadFirebase() {
  const appMod = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js");
  const fs = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js");
  const au = await import("https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js");
  const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(CONFIG);
  const db = fs.getFirestore(app), auth = au.getAuth(app);
  if (shouldUseEmulators(location.hostname, location.search)) {
    try { au.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true }); } catch { /* already connected */ }
    try { fs.connectFirestoreEmulator(db, "127.0.0.1", 8080); } catch { /* already connected */ }
  }
  if (auth.authStateReady) await auth.authStateReady();
  return { fs, db, auth };
}
async function resolveRole({ fs, db, auth }, boardId) {
  const uid = auth.currentUser && auth.currentUser.uid; if (!uid) return null;
  const safe = (p) => fs.getDoc(p).catch(() => null);
  const [board, teacher, admin, member] = await Promise.all([safe(fs.doc(db, "boards", boardId)), safe(fs.doc(db, "teachers", uid)), safe(fs.doc(db, "admins", uid)), safe(fs.doc(db, "boards", boardId, "members", uid))]);
  const ex = (s) => s && s.exists();
  if ((ex(board) && board.data().ownerUid === uid) || (ex(teacher) && teacher.data().approved === true) || ex(admin)) return { uid, role: "teacher", studentId: null, name: (ex(teacher) && teacher.data().name) || "Teacher" };
  if (ex(member)) return { uid, role: "student", studentId: member.data().studentId, name: member.data().username };
  return { uid, role: "guest", studentId: null, name: "Guest" };
}

/** Wire Class Session onto a lab page. Returns the boot API, or null when the page has no class context. */
export async function bootClassSession(adapter, {
  host = document.getElementById("status") || document.body,
  controls = document.getElementById("controls"),
  hdr = document.querySelector("header.hud"),
  passthroughSupported = () => false,
  applyPassthrough = () => {},
  getPose = null,
  moduleInfo = { moduleId: adapter.id, file: fileName(), title: document.title.split("//")[0].trim() || adapter.id }
} = {}) {
  const P = new URLSearchParams(location.search);
  if (!wantsClassSession(location.search)) return null;
  ensureCss();
  const local = P.get("mplocal") === "1", sid = P.get("mp") || "", sim = simParams(location.search);
  const boardId = normalizeId(P.get("board") || "") || DEMO_BOARD;
  let me, names = {}, fb = null;
  if (local) {
    seedDemoBoard();
    me = demoMe(P.get("uid") || (P.get("student") ? "u" + String(P.get("student")).replace(/\D/g, "") : "T"));
    names = demoNames();
  } else {
    fb = await loadFirebase();
    me = await resolveRole(fb, boardId);
    if (!me) return null; // signed out: the lab stays solo
    try { const snap = await fb.fs.getDocs(fb.fs.collection(fb.db, "boards", boardId, "students")); snap.forEach((d) => { names[d.id] = d.data().username || d.id; }); } catch { /* students and guests cannot list the roster */ }
    if (me.role === "student" && me.name) names[me.studentId] = me.name;
  }
  const ctx = (role) => ({ boardId, sid: sid || undefined, me: { uid: me.uid, role, studentId: me.studentId } });
  const make = (kind, role = me.role) => local ? createTransport(kind === "lite" ? "board-lite" : "local", { ...ctx(role), storage: localStorage }) : createTransport(kind === "lite" ? "board-lite-firestore" : "firestore", { ...ctx(role), fs: fb.fs, db: fb.db });

  const pt = { supported: !!sim.ar };
  let rt = null, hud = null, director = null, banner = null, tBtn = null;
  const toast = (msg) => { const t = document.getElementById("toast"); if (t) { t.textContent = msg; t.hidden = false; setTimeout(() => { t.hidden = true; }, 4000); } };

  function runtime(transport) {
    rt = createSessionRuntime({ transport, adapter, role: me.role, me: { ...me, device: "2d" }, names, moduleInfo, passthroughSupported: () => pt.supported || passthroughSupported(), applyPassthrough });
    rt.startLoop(() => (getPose ? getPose() : null));
    window.__mp = hooks();
    return rt;
  }
  const openDirector = () => {
    if (!director) director = mountDirector(rt, { adapter, moduleInfo, overlay: true, onClose: () => { director.hide(); tBtn && tBtn.setAttribute("aria-pressed", "false"); } });
    else director.show();
    tBtn && tBtn.setAttribute("aria-pressed", "true");
  };

  if (me.role === "teacher") {
    runtime(make("full", "teacher"));
    // Go Live with the zero-paste fallback: a permission-denied on the first session create switches to Lite mode
    rt.teacher.goLive = async ({ allowCode = false } = {}) => {
      const code = allowCode ? joinCode() : null, s = newSession({ ...moduleInfo, hostUid: me.uid, joinCode: code || "" }); s.allowGuests = !!code;
      const old = rt; const { transport, lite } = await goLiveWithFallback(() => make("full", "teacher"), () => make("lite", "teacher"), s, { stateJson: encodeAdapterState(adapter), code, title: moduleInfo.title });
      old.useTransport(transport); rt.teacher.attach();
      if (lite) toast("Class sessions need the new rules published. Running in Lite mode.");
      tBtn.classList.add("mp-live-on"); tBtn.lastChild.textContent = " Class Session: Live";
      return transport.ctx.sid;
    };
    if (sid) { rt.useTransport(make("full", "teacher")); rt.teacher.attach(); }
    if (hdr) {
      tBtn = document.createElement("button"); tBtn.type = "button"; tBtn.className = "mp-tbtn"; tBtn.id = "mpClassBtn"; tBtn.setAttribute("aria-pressed", "false");
      const d = document.createElement("span"); d.className = "mp-dot"; d.style.background = "#FFB300"; tBtn.append(d, document.createTextNode(" Class Session"));
      hdr.insertBefore(tBtn, hdr.querySelector("#vrBtn") || hdr.querySelector("#soundBtn"));
      tBtn.addEventListener("click", () => { if (director && !director.el.hidden) { director.hide(); tBtn.setAttribute("aria-pressed", "false"); } else openDirector(); });
    }
  } else {
    if (sid) {
      runtime(make(P.get("mplite") === "1" ? "lite" : "full"));
      hud = mountStudentHud(host, rt, { xrActive: () => pt.supported });
      rt.on((st) => { if (controls) lockPanel(controls, st.mode.locked, st.mode.locked ? (st.mode.banner || rt.st.lockReason || lockText(st)) : ""); });
      rt.student.join();
      if (sim.pos) rt.student.setSimPosition(sim.pos.x, sim.pos.z);
    }
    // the Join banner: boards/{b}.liveVr has the sid, module and file, and never any names or join code
    const watch = (lv) => {
      if (!lv || (sid && lv.sid === sid)) { if (banner) banner.render(null); return; }
      if (!banner) banner = mountBanner(host, { live: lv, currentFile: fileName(), onJoin: (L) => { location.href = joinUrl(L); } }); else banner.render(lv);
    };
    if (local) make("full").store.onDoc("boards/" + boardId, (b) => watch(b && b.liveVr));
    else fb.fs.onSnapshot(fb.fs.doc(fb.db, "boards", boardId), (s) => watch(s.exists() ? s.data().liveVr : null), () => {});
  }
  function lockText(st) { return st.teacherInPod ? "Teacher is driving" : st.sess && st.sess.phase === "pods" && st.pod ? rt.label(st.pod.baton) + " is driving" : st.sess && st.sess.ctl === "copilot" ? rt.label(st.sess.copilotStudentId) + " is driving" : "Teacher is demoing"; }
  function hooks() {
    return {
      get state() { return rt.st; }, get rt() { return rt; },
      stats: () => rt.stats(), setSimPosition: (x, z) => rt.student.setSimPosition(x, z),
      setSimPassthrough(supported) { pt.supported = !!supported; rt.policy(); rt.emit(); },
      teacher: rt.teacher, student: rt.student, flush: () => rt.flushWrites(), tick: () => rt.tick(), preview: () => rt.preview(), openDirector
    };
  }
  const api = {
    get rt() { return rt; }, me, boardId, local, sim,
    setPassthroughSupport(on) { pt.supported = !!on || !!sim.ar; if (rt) rt.policy(); },
    setPoseGetter(fn) { getPose = fn; }, openDirector,
    destroy() { hud && hud.destroy(); director && director.destroy(); banner && banner.destroy(); rt && rt.close(); tBtn && tBtn.remove(); }
  };
  window.__mpBoot = api;
  return api;
}
