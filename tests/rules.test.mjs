// Run with: cd tests && npm install && npm test
// Uses the Firestore + Storage emulators with project "demo-popboard", so no
// Firebase login or real project is touched.
import { test, before, after, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import {
  initializeTestEnvironment, assertSucceeds, assertFails
} from "@firebase/rules-unit-testing";
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch, arrayUnion, arrayRemove, increment, collection, getDocs
} from "firebase/firestore";
import { ref, uploadBytes } from "firebase/storage";
import * as fsMod from "firebase/firestore";
import { firestoreStore, createTransportOn } from "../public/vr-mp/vr-mp-transport.js";
import { newSession } from "../public/vr-mp/vr-mp-core.js";

let env;
const B = "board1";

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-popboard",
    firestore: { rules: readFileSync(new URL("../firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 },
    storage: { rules: readFileSync(new URL("../storage.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 9199 }
  });
});
after(async () => { await env.cleanup(); });

// Seed: admin, approved teacher T (owns board1), pending teacher P,
// student alice (uid a1, anonymous) and a teacher-created, unclaimed "carol".
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "admins/admin1"), { role: "admin" });
    await setDoc(doc(db, "teachers/T"), { name: "Ms T", approved: true });
    await setDoc(doc(db, "teachers/P"), { name: "Mr P", approved: false });
    await setDoc(doc(db, `boards/${B}`), { name: "Physics", ownerUid: "T", teacherAccount: "Ms T" });
    await setDoc(doc(db, `boards/${B}/students/sA`), { username: "alice", uid: "a1", secured: false, historicalUpvotesReceived: 0 });
    await setDoc(doc(db, `boards/${B}/names/alice`), { studentId: "sA", uid: "a1", secured: false });
    await setDoc(doc(db, `boards/${B}/members/a1`), { studentId: "sA", username: "alice" });
    await setDoc(doc(db, `boards/${B}/students/sC`), { username: "carol", uid: null, secured: false });
    await setDoc(doc(db, `boards/${B}/names/carol`), { studentId: "sC", uid: null, secured: false });
    await setDoc(doc(db, `boards/${B}/posts/p1`), { author: "alice", authorUid: "a1", text: "hi", upvotes: 0, upvoters: [], upvoteHistory: [] });
    await setDoc(doc(db, `boards/${B}/polls/q1`), { question: "2+2?", options: ["3", "4"], votes: {}, voters: [], history: [] });
    await setDoc(doc(db, `boards/${B}/leaderboard/alice`), { score: 1 });
  });
});

const anon = (uid) => env.authenticatedContext(uid, { firebase: { sign_in_provider: "anonymous" } }).firestore();
const withEmail = (uid) => env.authenticatedContext(uid, { email: uid + "@students.popboard.invalid", firebase: { sign_in_provider: "password" } }).firestore();
const user = (uid) => env.authenticatedContext(uid).firestore();
const nobody = () => env.unauthenticatedContext().firestore();

function joinBatch(db, uid, sid, name) {
  const b = writeBatch(db);
  b.set(doc(db, `boards/${B}/students/${sid}`), { username: name, uid, secured: false, historicalUpvotesReceived: 0 });
  b.set(doc(db, `boards/${B}/names/${name}`), { studentId: sid, uid, secured: false });
  b.set(doc(db, `boards/${B}/members/${uid}`), { studentId: sid, username: name });
  return b;
}

// ---------- basics ----------
test("signed-out visitors can't read anything", async () => {
  await assertFails(getDoc(doc(nobody(), `boards/${B}`)));
  await assertFails(getDoc(doc(nobody(), `boards/${B}/posts/p1`)));
});
test("nobody can write admins/*", async () => {
  await assertFails(setDoc(doc(user("x"), "admins/x"), { role: "admin" }));
  await assertFails(setDoc(doc(user("admin1"), "admins/x"), { role: "admin" }));
});

// ---------- teachers ----------
test("a new teacher can create their own profile only unapproved", async () => {
  await assertSucceeds(setDoc(doc(user("N"), "teachers/N"), { name: "New", approved: false }));
  await assertFails(setDoc(doc(user("N2"), "teachers/N2"), { name: "New", approved: true }));
  await assertFails(setDoc(doc(user("N3"), "teachers/someoneElse"), { name: "X", approved: false }));
});
test("a teacher can't approve themselves; an admin can", async () => {
  await assertFails(updateDoc(doc(user("P"), "teachers/P"), { approved: true }));
  await assertSucceeds(updateDoc(doc(user("admin1"), "teachers/P"), { approved: true }));
});
test("only approved teachers can create boards, owned by themselves", async () => {
  await assertFails(setDoc(doc(user("P"), "boards/b2"), { name: "X", ownerUid: "P" }));
  await assertSucceeds(setDoc(doc(user("T"), "boards/b3"), { name: "Y", ownerUid: "T" }));
  await assertFails(setDoc(doc(user("T"), "boards/b4"), { name: "Z", ownerUid: "someoneElse" }));
});
test("another teacher can't change or read inside someone else's board", async () => {
  await assertFails(updateDoc(doc(user("P"), `boards/${B}`), { name: "hacked" }));
  await assertFails(getDoc(doc(user("P"), `boards/${B}/posts/p1`)));
  await assertFails(getDoc(doc(user("P"), `boards/${B}/students/sA`)));
});
test("the board's teacher and admins can manage it", async () => {
  await assertSucceeds(updateDoc(doc(user("T"), `boards/${B}`), { leaderboardVisible: false }));
  await assertSucceeds(deleteDoc(doc(user("admin1"), `boards/${B}/posts/p1`)));
  await assertFails(updateDoc(doc(user("T"), `boards/${B}`), { ownerUid: "P" }));
});
test("study links: only the owning teacher writes; signed-in users read", async () => {
  await assertSucceeds(setDoc(doc(user("T"), "teachers/T/studyLinks/l1"), { title: "x" }));
  await assertFails(setDoc(doc(user("P"), "teachers/T/studyLinks/l2"), { title: "x" }));
  await assertFails(setDoc(doc(user("P"), "teachers/P/studyLinks/l3"), { title: "unapproved" }));
  await assertSucceeds(getDocs(collection(anon("zz"), "teachers/T/studyLinks")));
});

// ---------- teacher names (name + password sign-in) ----------
const teacherCtx = (uid, email) => env.authenticatedContext(uid, { email, firebase: { sign_in_provider: "password" } }).firestore();
async function seedTeacherNameDoc() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "teachers/T"), { name: "Ms T", approved: true, email: "t@school.edu" });
    await setDoc(doc(ctx.firestore(), "teacherNames/ms t"), { uid: "T", email: "t@school.edu", name: "Ms T" });
  });
}
test("teacherNames: anyone (even signed out) can look up one name, but nobody can list them", async () => {
  await seedTeacherNameDoc();
  await assertSucceeds(getDoc(doc(nobody(), "teacherNames/ms t")));
  await assertSucceeds(getDoc(doc(nobody(), "teacherNames/nobody-here")));
  await assertFails(getDocs(collection(nobody(), "teacherNames")));
  await assertFails(getDocs(collection(anon("zz"), "teacherNames")));
  await assertFails(getDocs(collection(user("admin1"), "teacherNames")));
});
test("teacherNames: a teacher can claim their own profile name, mapped to their own uid and email", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "teachers/N"), { name: "Mr New", approved: false, email: "new@school.edu" });
  });
  const db = teacherCtx("N", "new@school.edu");
  await assertSucceeds(setDoc(doc(db, "teacherNames/mr new"), { uid: "N", email: "new@school.edu", name: "Mr New" }));
});
test("teacherNames: can't point a name at someone else's uid or email", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "teachers/N"), { name: "Mr New", approved: false, email: "new@school.edu" });
  });
  const db = teacherCtx("N", "new@school.edu");
  await assertFails(setDoc(doc(db, "teacherNames/mr new"), { uid: "T", email: "new@school.edu", name: "Mr New" }));
  await assertFails(setDoc(doc(db, "teacherNames/mr new"), { uid: "N", email: "victim@school.edu", name: "Mr New" }));
  await assertFails(setDoc(doc(db, "teacherNames/mr new"), { uid: "N", email: "new@school.edu", name: "Mr New", approved: true }));
});
test("teacherNames: the doc id must be the lowercased name on the caller's teacher profile", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "teachers/N"), { name: "Mr New", approved: false, email: "new@school.edu" });
  });
  const db = teacherCtx("N", "new@school.edu");
  await assertFails(setDoc(doc(db, "teacherNames/Mr New"), { uid: "N", email: "new@school.edu", name: "Mr New" }));
  await assertFails(setDoc(doc(db, "teacherNames/principal"), { uid: "N", email: "new@school.edu", name: "Principal" }));
  // no teacher profile at all
  await assertFails(setDoc(doc(teacherCtx("X", "x@school.edu"), "teacherNames/x"), { uid: "X", email: "x@school.edu", name: "X" }));
});
test("teacherNames: anonymous users and student accounts can't claim names", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "teachers/a1"), { name: "alice", approved: false });
  });
  await assertFails(setDoc(doc(anon("a1"), "teacherNames/alice"), { uid: "a1", email: null, name: "alice" }));
  await assertFails(setDoc(doc(withEmail("a1"), "teacherNames/alice"), { uid: "a1", email: "a1@students.popboard.invalid", name: "alice" }));
});
test("teacherNames: names are unique (case-insensitive) and can't be overwritten", async () => {
  await seedTeacherNameDoc();
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "teachers/E"), { name: "MS T", approved: false, email: "evil@x.com" });
  });
  const evil = teacherCtx("E", "evil@x.com");
  await assertFails(setDoc(doc(evil, "teacherNames/ms t"), { uid: "E", email: "evil@x.com", name: "MS T" }));
  await assertFails(updateDoc(doc(evil, "teacherNames/ms t"), { email: "evil@x.com" }));
  // even the owner can't edit in place (delete + re-create instead)
  await assertFails(updateDoc(doc(teacherCtx("T", "t@school.edu"), "teacherNames/ms t"), { email: "other@school.edu" }));
});
test("teacherNames: only the owner or an admin can delete", async () => {
  await seedTeacherNameDoc();
  await assertFails(deleteDoc(doc(teacherCtx("E", "evil@x.com"), "teacherNames/ms t")));
  await assertFails(deleteDoc(doc(nobody(), "teacherNames/ms t")));
  await assertSucceeds(deleteDoc(doc(user("admin1"), "teacherNames/ms t")));
  await seedTeacherNameDoc();
  await assertSucceeds(deleteDoc(doc(teacherCtx("T", "t@school.edu"), "teacherNames/ms t")));
});

// ---------- students joining ----------
test("an anonymous student can join with a new name", async () => {
  await assertSucceeds(joinBatch(anon("b1"), "b1", "sB", "bob").commit());
});
test("a student can't register under someone else's uid", async () => {
  await assertFails(joinBatch(anon("b1"), "zzz", "sB", "bob").commit());
});
test("a student can't take a name that's already registered", async () => {
  await assertFails(joinBatch(anon("evil"), "evil", "sX", "alice").commit());
  await assertFails(updateDoc(doc(anon("evil"), `boards/${B}/names/alice`), { uid: "evil" }));
});
test("a member can't create a second student record", async () => {
  await assertFails(joinBatch(anon("a1"), "a1", "sA2", "alice2").commit());
});
test("a student can claim a teacher-created name, once", async () => {
  const db = anon("c1");
  const b = writeBatch(db);
  b.update(doc(db, `boards/${B}/students/sC`), { uid: "c1" });
  b.update(doc(db, `boards/${B}/names/carol`), { uid: "c1" });
  b.set(doc(db, `boards/${B}/members/c1`), { studentId: "sC", username: "carol" });
  await assertSucceeds(b.commit());
  await assertFails(updateDoc(doc(anon("c2"), `boards/${B}/students/sC`), { uid: "c2" }));
});
test("a member can't point their membership at another student", async () => {
  await assertFails(setDoc(doc(anon("m9"), `boards/${B}/members/m9`), { studentId: "sA", username: "alice" }));
});
test("protecting a name needs an email-linked (password) account", async () => {
  await assertFails(updateDoc(doc(anon("a1"), `boards/${B}/names/alice`), { secured: true, authSalt: "s" }));
  await assertSucceeds(updateDoc(doc(withEmail("a1"), `boards/${B}/names/alice`), { secured: true, authSalt: "s" }));
  await assertSucceeds(updateDoc(doc(withEmail("a1"), `boards/${B}/students/sA`), { secured: true }));
  await assertFails(updateDoc(doc(withEmail("zz"), `boards/${B}/names/alice`), { secured: true, authSalt: "x" }));
});
test("a student can update their own record but not their name or uid", async () => {
  const db = anon("a1");
  await assertSucceeds(updateDoc(doc(db, `boards/${B}/students/sA`), { emoji: "🍿", handRaised: true }));
  await assertFails(updateDoc(doc(db, `boards/${B}/students/sA`), { username: "teacher" }));
  await assertFails(updateDoc(doc(db, `boards/${B}/students/sA`), { gold: 99 }));
  await assertFails(updateDoc(doc(anon("b1"), `boards/${B}/students/sA`), { emoji: "x" }));
});
test("members can only see their own membership doc", async () => {
  await assertSucceeds(getDoc(doc(anon("a1"), `boards/${B}/members/a1`)));
  await assertFails(getDoc(doc(anon("a1"), `boards/${B}/members/zz`)));
});

// ---------- posts, upvotes, polls ----------
test("posts must carry the poster's own name and uid", async () => {
  const db = anon("a1");
  await assertSucceeds(setDoc(doc(db, `boards/${B}/posts/p2`), { author: "alice", authorUid: "a1", text: "ok", upvotes: 0, upvoters: [], upvoteHistory: [] }));
  await assertFails(setDoc(doc(db, `boards/${B}/posts/p3`), { author: "carol", authorUid: "a1", text: "fake" }));
  await assertFails(setDoc(doc(anon("outsider"), `boards/${B}/posts/p4`), { author: "x", authorUid: "outsider", text: "no" }));
});
test("anonymous posts: no author on the post; hidden author is teacher-only", async () => {
  const db = anon("a1");
  const b = writeBatch(db);
  b.set(doc(db, `boards/${B}/posts/anon1`), { author: "", anonymous: true, text: "secret q", upvotes: 0, upvoters: [], upvoteHistory: [] });
  b.set(doc(db, `boards/${B}/postAuthors/anon1`), { author: "alice", authorUid: "a1", kind: "posts" });
  await assertSucceeds(b.commit());
  // other students can read the post but not who wrote it
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `boards/${B}/members/b1`), { studentId: "sB", username: "bob" });
  });
  await assertSucceeds(getDoc(doc(anon("b1"), `boards/${B}/posts/anon1`)));
  await assertFails(getDoc(doc(anon("b1"), `boards/${B}/postAuthors/anon1`)));
  await assertFails(getDoc(doc(anon("a1"), `boards/${B}/postAuthors/anon1`)));
  await assertSucceeds(getDoc(doc(user("T"), `boards/${B}/postAuthors/anon1`)));
});
test("anonymous posts can't leak or fake the author", async () => {
  const db = anon("a1");
  // author name on an anonymous post is rejected
  await assertFails(setDoc(doc(db, `boards/${B}/posts/anon2`), { author: "alice", anonymous: true, text: "x" }));
  // anonymous post without the hidden-author record is rejected
  await assertFails(setDoc(doc(db, `boards/${B}/posts/anon3`), { author: "", anonymous: true, text: "x" }));
  // can't file the hidden author under someone else's name
  const b = writeBatch(db);
  b.set(doc(db, `boards/${B}/posts/anon4`), { author: "", anonymous: true, text: "x" });
  b.set(doc(db, `boards/${B}/postAuthors/anon4`), { author: "carol", authorUid: "a1", kind: "posts" });
  await assertFails(b.commit());
});
test("anonymous replies work the same way", async () => {
  const db = anon("a1");
  const b = writeBatch(db);
  b.set(doc(db, `boards/${B}/replies/r1`), { postId: "p1", author: "", anonymous: true, text: "re" });
  b.set(doc(db, `boards/${B}/postAuthors/r1`), { author: "alice", authorUid: "a1", kind: "replies" });
  await assertSucceeds(b.commit());
  await assertSucceeds(setDoc(doc(db, `boards/${B}/replies/r2`), { postId: "p1", author: "alice", authorUid: "a1", anonymous: false, text: "signed" }));
  await assertFails(setDoc(doc(db, `boards/${B}/replies/r3`), { postId: "p1", author: "carol", authorUid: "a1", anonymous: false, text: "fake" }));
});
test("upvotes: only your own name, one at a time", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `boards/${B}/members/b1`), { studentId: "sB", username: "bob" });
  });
  const db = anon("b1");
  const p = doc(db, `boards/${B}/posts/p1`);
  await assertSucceeds(updateDoc(p, { upvoters: arrayUnion("bob"), upvotes: increment(1), upvoteHistory: arrayUnion({ username: "bob", action: "Upvoted", timestamp: 1 }) }));
  await assertSucceeds(updateDoc(p, { upvoters: arrayRemove("bob"), upvotes: increment(-1), upvoteHistory: arrayUnion({ username: "bob", action: "Removed Upvote", timestamp: 2 }) }));
  await assertFails(updateDoc(p, { upvoters: arrayUnion("carol"), upvotes: increment(1) }));
  await assertFails(updateDoc(p, { upvotes: increment(5) }));
  await assertFails(updateDoc(p, { text: "edited by someone else" }));
  await assertFails(updateDoc(p, { upvoteHistory: arrayUnion({ username: "carol", action: "Upvoted", timestamp: 3 }) }));
});
test("poll votes: only your own name; can't edit the question", async () => {
  const db = anon("a1");
  const q = doc(db, `boards/${B}/polls/q1`);
  await assertSucceeds(updateDoc(q, { "votes.1": increment(1), voters: arrayUnion("alice"), history: arrayUnion({ username: "alice", response: "Voted: 4", timestamp: 1 }) }));
  await assertFails(updateDoc(q, { history: arrayUnion({ username: "carol", response: "Voted: 3", timestamp: 2 }) }));
  await assertFails(updateDoc(q, { voters: arrayUnion("carol") }));
  await assertFails(updateDoc(q, { question: "hacked" }));
  await assertFails(updateDoc(q, { history: [] })); // can't wipe others' history
});
test("drawings must be under your own name", async () => {
  const db = anon("a1");
  await assertSucceeds(setDoc(doc(db, `boards/${B}/polls/q1/drawings/d1`), { username: "alice", pixels: "" }));
  await assertFails(setDoc(doc(db, `boards/${B}/polls/q1/drawings/d2`), { username: "carol", pixels: "" }));
});
test("leaderboard: students can set only their own emoji/nickname", async () => {
  const db = anon("a1");
  await assertSucceeds(updateDoc(doc(db, `boards/${B}/leaderboard/alice`), { emoji: "🍿" }));
  await assertFails(updateDoc(doc(db, `boards/${B}/leaderboard/alice`), { score: 999 }));
  await assertSucceeds(updateDoc(doc(user("T"), `boards/${B}/leaderboard/alice`), { score: 2 }));
});
test("upvote credit to another student is limited to +1 'upvotes received'", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), `boards/${B}/members/b1`), { studentId: "sB", username: "bob" });
  });
  const db = anon("b1");
  await assertSucceeds(updateDoc(doc(db, `boards/${B}/students/sA`), { historicalUpvotesReceived: 1, monthlyStats: {} }));
  await assertFails(updateDoc(doc(db, `boards/${B}/students/sA`), { historicalUpvotesReceived: 50 }));
  await assertFails(updateDoc(doc(db, `boards/${B}/students/sA`), { confusionState: "red" }));
});
test("seats are teacher-only to change", async () => {
  await assertFails(setDoc(doc(anon("a1"), `boards/${B}/seats/s1`), { x: 1, y: 1 }));
  await assertSucceeds(setDoc(doc(user("T"), `boards/${B}/seats/s1`), { x: 1, y: 1 }));
});

// ---------- storage ----------
test("storage: members may upload images under 5 MB; others may not", async () => {
  const img = new Uint8Array([137, 80, 78, 71]);
  const st = (uid) => env.authenticatedContext(uid).storage();
  await assertSucceeds(uploadBytes(ref(st("a1"), `boards/${B}/posts/1-a.png`), img, { contentType: "image/png" }));
  await assertSucceeds(uploadBytes(ref(st("T"), `boards/${B}/posts/2-a.png`), img, { contentType: "image/png" }));
  await assertFails(uploadBytes(ref(st("outsider"), `boards/${B}/posts/3-a.png`), img, { contentType: "image/png" }));
  await assertFails(uploadBytes(ref(st("a1"), `boards/${B}/posts/4-a.html`), img, { contentType: "text/html" }));
  await assertFails(uploadBytes(ref(env.unauthenticatedContext().storage(), `boards/${B}/posts/5.png`), img, { contentType: "image/png" }));
});


// ---------- VR Class Session (multiplayer + breakouts) ----------
// Spec section 10.3. Seed: T owns board1; alice (a1/sA) and bob (b1/sB) share pod-1; dan (d1/sD) is alone in pod-2.
// The transport tests drive the real client code (public/vr-mp/vr-mp-transport.js) against these rules.

const VS = `boards/${B}/vrSessions/s1`;
const at = (ms) => fsMod.Timestamp.fromMillis(ms);
async function seedVr(over = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, `boards/${B}/members/b1`), { studentId: "sB", username: "bob" });
    await setDoc(doc(db, `boards/${B}/members/d1`), { studentId: "sD", username: "dan" });
    await setDoc(doc(db, VS), { status: "live", phase: "pods", ctl: "demo", copilotStudentId: "", batonMode: "driver", frozen: false, hostUid: "T", allowGuests: false, spotlightPodId: "", spotlightUntil: at(0), passthroughForced: false, ...over });
    await setDoc(doc(db, VS + "/stage/live"), { s: "{}", schema: 1, seq: 0, epoch: 0, updatedBy: "teacher", updatedAt: at(1), src: "teacher" });
    await setDoc(doc(db, VS + "/stage/teacher"), { pose: "", ts: at(1) });
    await setDoc(doc(db, VS + "/pods/pod-1"), { label: "Pod 1", members: ["sA", "sB"], labels: {}, color: "#5FD3C4", baton: "sA", batonAt: at(1), s: '{"f":5}', schema: 1, seq: 0, epoch: 0, forkOf: 0, updatedBy: "teacher", updatedAt: at(1), ev: [], studentPassthroughAllowed: true, formedBy: "pairs" });
    await setDoc(doc(db, VS + "/pods/pod-2"), { label: "Solo", members: ["sD"], labels: {}, color: "#F28E2B", baton: "sD", batonAt: at(1), s: '{"f":6}', schema: 1, seq: 0, epoch: 0, forkOf: 0, updatedBy: "teacher", updatedAt: at(1), ev: [], studentPassthroughAllowed: true, formedBy: "pairs" });
    await setDoc(doc(db, VS + "/pods/pod-2/presence/sD"), { pose: "", ts: at(1), device: "2d", react: 0, wantBaton: false, pins: [], label: "Dan" });
    await setDoc(doc(db, VS + "/assign/sA"), { podId: "pod-1", slot: 0, role: "driver", label: "Alice" });
    await setDoc(doc(db, VS + "/assign/sB"), { podId: "pod-1", slot: 1, role: "observer", label: "Bob" });
    await setDoc(doc(db, VS + "/joined/sB"), { ts: at(1), device: "2d", v: 1, ready: true });
    await setDoc(doc(db, VS + "/pairing/preview"), { clusters: [], unplaced: [], radiusM: 1.8, maxSize: null, ts: at(1) });
  });
}
const setSess = (patch) => env.withSecurityRulesDisabled(async (ctx) => { await updateDoc(doc(ctx.firestore(), VS), patch); });
const ts = () => fsMod.serverTimestamp();
const tr = (db, me) => { const stats = { reads: 0, writes: 0, bytesUp: 0, bytesDown: 0, lagMs: 0 }; return createTransportOn(firestoreStore(fsMod, db, stats), { boardId: B, sid: "s1", me }, stats); };
const TEACHER = { uid: "T", role: "teacher", studentId: null }, ALICE = { uid: "a1", role: "student", studentId: "sA" }, BOB = { uid: "b1", role: "student", studentId: "sB" };

test("vr 1: only an approved owner (or admin) creates a session, as its host", async () => {
  await seedVr();
  const sess = { status: "live", phase: "stage", hostUid: "T" };
  await assertSucceeds(setDoc(doc(user("T"), `boards/${B}/vrSessions/n1`), sess));
  await assertFails(setDoc(doc(user("T"), `boards/${B}/vrSessions/n2`), { ...sess, hostUid: "someoneElse" }));
  await assertFails(setDoc(doc(user("P"), `boards/${B}/vrSessions/n3`), { ...sess, hostUid: "P" }));
  await assertFails(setDoc(doc(anon("a1"), `boards/${B}/vrSessions/n4`), { ...sess, hostUid: "a1" }));
  await assertFails(setDoc(doc(nobody(), `boards/${B}/vrSessions/n5`), sess));
});
test("vr 1b: the transport's Go Live batch (session + stage + board banner) passes for the owner", async () => {
  const t = tr(user("T"), TEACHER); t.ctx.sid = "live1";
  await assertSucceeds(t.control.createSession(newSession({ moduleId: "ripple-tank", file: "study-ripple-tank.html", title: "Ripple Tank", hostUid: "T" }), { stateJson: '{"f":5}', title: "Ripple Tank" }));
  const b = await getDoc(doc(user("T"), `boards/${B}`));
  if (!b.data().liveVr || b.data().liveVr.sid !== "live1") throw new Error("liveVr banner missing");
});
test("vr 2: students cannot change the session doc (phase, ctl, passthroughForced, pairing); the teacher can", async () => {
  await seedVr();
  for (const p of [{ phase: "stage" }, { ctl: "open" }, { passthroughForced: true }, { "pairing.on": true }]) await assertFails(updateDoc(doc(anon("a1"), VS), p));
  await assertSucceeds(updateDoc(doc(user("T"), VS), { passthroughForced: true, phase: "debrief" }));
});
test("vr 3: members read the session; outsiders only with allowGuests, and guests never see pods, joined, pairing or assign", async () => {
  await seedVr();
  await assertSucceeds(getDoc(doc(anon("a1"), VS)));
  await assertFails(getDoc(doc(anon("x9"), VS)));
  await setSess({ allowGuests: true });
  const g = anon("x9");
  await assertSucceeds(getDoc(doc(g, VS)));
  await assertSucceeds(getDoc(doc(g, VS + "/stage/live")));
  await assertFails(getDoc(doc(g, VS + "/pods/pod-1")));
  await assertFails(getDoc(doc(g, VS + "/joined/sB")));
  await assertFails(getDoc(doc(g, VS + "/pairing/preview")));
  await assertFails(getDoc(doc(g, VS + "/assign/sA")));
  await assertFails(getDocs(collection(g, VS + "/pods/pod-1/presence")));
});
test("vr 4: a student reads only their own assign doc and cannot write it", async () => {
  await seedVr();
  await assertSucceeds(getDoc(doc(anon("a1"), VS + "/assign/sA")));
  await assertFails(getDoc(doc(anon("a1"), VS + "/assign/sB")));
  await assertFails(setDoc(doc(anon("a1"), VS + "/assign/sA"), { podId: "pod-2", slot: 0, role: "driver" }));
});
test("vr 5: joined heartbeats: own id, server time, posXZ optional but a 2-number list within 50 m (2SOC null-safe guard)", async () => {
  await seedVr();
  const a = anon("a1"), j = (d) => setDoc(doc(a, VS + "/joined/sA"), { ts: ts(), device: "2d", v: 1, ready: true, ...d });
  await assertSucceeds(j({}));                                 // no posXZ key at all
  await assertSucceeds(j({ posXZ: [120, -40], calibrated: true, pt: false }));
  await assertFails(j({ posXZ: null }));                        // never null
  await assertFails(j({ posXZ: [1, 2, 3] }));
  await assertFails(j({ posXZ: [5001, 0] }));
  await assertFails(j({ posXZ: ["1", 2] }));
  await assertFails(j({ posXZ: { x: 1, z: 2 } }));
  await assertFails(j({ extra: 1 }));
  await assertFails(setDoc(doc(a, VS + "/joined/sA"), { ts: at(5), device: "2d", v: 1, ready: true })); // client clock
  await assertFails(setDoc(doc(a, VS + "/joined/sB"), { ts: ts(), device: "2d", v: 1, ready: true }));
  await setSess({ status: "ended" });
  await assertFails(j({}));
  await assertSucceeds(deleteDoc(doc(user("T"), VS + "/joined/sB")));
});
test("vr 5b: the transport heartbeat never writes posXZ: null", async () => {
  await seedVr();
  const t = tr(anon("a1"), ALICE);
  await assertSucceeds(t.control.heartbeat({ device: "2d", posXZ: undefined, calibrated: false, pt: false }));
  await assertSucceeds(t.control.heartbeat({ device: "quest", posXZ: [10.4, 20.6], calibrated: true, pt: true }));
  const d = (await getDoc(doc(user("T"), VS + "/joined/sA"))).data();
  if (JSON.stringify(d.posXZ) !== "[10,21]") throw new Error("posXZ not cleaned: " + JSON.stringify(d.posXZ));
});
test("vr 6: students cannot read other students' joined docs; the teacher lists them all", async () => {
  await seedVr();
  await assertFails(getDoc(doc(anon("a1"), VS + "/joined/sB")));
  await assertSucceeds(getDocs(collection(user("T"), VS + "/joined")));
});
test("vr 7: pairing preview: members read, only the teacher writes", async () => {
  await seedVr();
  await assertSucceeds(getDoc(doc(anon("a1"), VS + "/pairing/preview")));
  await assertFails(setDoc(doc(anon("a1"), VS + "/pairing/preview"), { clusters: [] }));
  await assertSucceeds(setDoc(doc(user("T"), VS + "/pairing/preview"), { clusters: [], unplaced: [] }));
});
test("vr 8: pod reads: own pod yes, other pod no, the spotlighted pod only while spotlightUntil is in the future", async () => {
  await seedVr();
  await assertSucceeds(getDoc(doc(anon("a1"), VS + "/pods/pod-1")));
  await assertFails(getDoc(doc(anon("a1"), VS + "/pods/pod-2")));
  await setSess({ spotlightPodId: "pod-2", spotlightUntil: at(Date.now() + 300e3) });
  await assertSucceeds(getDoc(doc(anon("a1"), VS + "/pods/pod-2")));
  await assertFails(getDocs(collection(anon("a1"), VS + "/pods/pod-2/presence")));  // never the other pod's presence
  await setSess({ spotlightUntil: at(Date.now() - 1000) });
  await assertFails(getDoc(doc(anon("a1"), VS + "/pods/pod-2")));
  await setSess({ spotlightPodId: "pod-1", spotlightUntil: at(Date.now() + 300e3) });
  await assertFails(getDoc(doc(anon("a1"), VS + "/pods/pod-2")));
  await assertSucceeds(getDoc(doc(user("T"), VS + "/pods/pod-2")));
});
test("vr 9: pod state writes: Driver yes; Observer only in free mode; never frozen, outside pods phase, oversize or for others", async () => {
  await seedVr();
  const w = (db, sid, extra = {}) => updateDoc(doc(db, VS + "/pods/pod-1"), { s: '{"f":7}', seq: 1, updatedBy: sid, updatedAt: ts(), ...extra });
  await assertSucceeds(w(anon("a1"), "sA"));
  await assertFails(w(anon("b1"), "sB"));
  await assertFails(w(anon("a1"), "sB"));
  await assertFails(w(anon("a1"), "sA", { s: "x".repeat(6001) }));
  await assertFails(w(anon("a1"), "sA", { ev: Array.from({ length: 9 }, (_, i) => ({ k: i })) }));
  for (const p of [{ members: ["sA"] }, { label: "Mine" }, { studentPassthroughAllowed: false }, { formedBy: "custom" }]) await assertFails(w(anon("a1"), "sA", p));
  await assertFails(w(anon("d1"), "sD"));
  await setSess({ batonMode: "free" });
  await assertSucceeds(w(anon("b1"), "sB"));
  await setSess({ batonMode: "driver", frozen: true });
  await assertFails(w(anon("a1"), "sA"));
  await setSess({ frozen: false, phase: "stage" });
  await assertFails(w(anon("a1"), "sA"));
  await setSess({ phase: "debrief" });
  await assertFails(w(anon("a1"), "sA"));
});
test("vr 9b: transport putPod and putEvent always carry updatedBy + updatedAt and pass for the Driver", async () => {
  await seedVr();
  const t = tr(anon("a1"), ALICE);
  await assertSucceeds(t.data.putPod("pod-1", '{"f":9}'));
  await assertSucceeds(t.data.putEvent("pod-1", { k: "reset", epoch: 1 }, []));
  const d = (await getDoc(doc(user("T"), VS + "/pods/pod-1"))).data();
  if (d.updatedBy !== "sA" || !d.updatedAt || d.ev.length !== 1) throw new Error("bad pod write " + JSON.stringify(d));
  await assertFails(tr(anon("b1"), BOB).data.putPod("pod-1", '{"f":2}'));
});
test("vr 10: baton handoff: holder to a pod-mate only; teacher override", async () => {
  await seedVr();
  await assertFails(tr(anon("b1"), BOB).control.passBaton("pod-1", "sB"));        // not the holder
  await assertFails(tr(anon("a1"), ALICE).control.passBaton("pod-1", "sD"));      // not a pod-mate
  await assertSucceeds(tr(anon("a1"), ALICE).control.passBaton("pod-1", "sB"));
  await assertSucceeds(tr(user("T"), TEACHER).control.setBaton("pod-1", "sA"));
});
test("vr 11: presence: own doc in own pod; pins a list of <= 3 (2SOC guard); pose <= 48; posXZ list; pod-mates read", async () => {
  await seedVr();
  const p = (db, path, d) => setDoc(doc(db, VS + path), { pose: "AAAA", ts: ts(), device: "2d", react: 0, wantBaton: false, label: "A", ...d });
  await assertSucceeds(p(anon("a1"), "/pods/pod-1/presence/sA", { pins: [] }));
  await assertSucceeds(p(anon("a1"), "/pods/pod-1/presence/sA", {}));
  await assertSucceeds(p(anon("a1"), "/pods/pod-1/presence/sA", { posXZ: [0, 150], calibrated: true, pt: true }));
  await assertFails(p(anon("a1"), "/pods/pod-1/presence/sA", { pins: [1, 2, 3, 4] }));
  await assertFails(p(anon("a1"), "/pods/pod-1/presence/sA", { pins: null }));
  await assertFails(p(anon("a1"), "/pods/pod-1/presence/sA", { pins: { a: 1 } }));
  await assertFails(p(anon("a1"), "/pods/pod-1/presence/sA", { posXZ: null }));
  await assertFails(p(anon("a1"), "/pods/pod-1/presence/sA", { pose: "x".repeat(49) }));
  await assertFails(p(anon("a1"), "/pods/pod-1/presence/sA", { secret: 1 }));
  await assertFails(p(anon("a1"), "/pods/pod-1/presence/sB", {}));
  await assertFails(p(anon("a1"), "/pods/pod-2/presence/sA", {}));
  await assertSucceeds(getDocs(collection(anon("b1"), VS + "/pods/pod-1/presence")));
  await assertFails(getDocs(collection(anon("d1"), VS + "/pods/pod-1/presence")));
  await assertSucceeds(getDocs(collection(user("T"), VS + "/pods/pod-1/presence")));
  await assertSucceeds(setDoc(doc(user("T"), VS + "/pods/pod-1/presence/_teacher"), { pose: "", ts: ts(), label: "Teacher" }));
  await assertFails(setDoc(doc(user("T"), VS + "/pods/pod-1/presence/_teacher"), { pose: "", ts: at(5), label: "Teacher" })); // server time only
  await assertFails(setDoc(doc(user("T"), VS + "/pods/pod-1/presence/_teacher"), { pose: "", ts: ts(), label: "Teacher", wantBaton: true }));
});
test("vr 11b: teacher Drop In writes presence/_teacher and never touches pods/{p}.baton (2SOC crash-safety)", async () => {
  await seedVr();
  const t = tr(user("T"), TEACHER);
  await assertSucceeds(t.data.putPresence("pod-1", "AAAA", { device: "2d" }));
  if (!(await getDoc(doc(user("T"), VS + "/pods/pod-1/presence/_teacher"))).exists()) throw new Error("teacher presence not at _teacher");
  await assertSucceeds(t.data.delPresence("pod-1"));
  const pod = (await getDoc(doc(user("T"), VS + "/pods/pod-1"))).data();
  if (pod.baton !== "sA") throw new Error("drop-in changed the baton");
  await assertSucceeds(tr(anon("a1"), ALICE).data.putPresence("pod-1", "AAAA", { pins: [{ pos: [1, 2, 3], note: 1 }] }));
});
test("vr 12: Co-Pilot stage writes: only the named student, Stage, not frozen, exactly s/seq/updatedBy/updatedAt", async () => {
  await seedVr({ phase: "stage", ctl: "copilot", copilotStudentId: "sA" });
  const a = tr(anon("a1"), ALICE);
  await assertSucceeds(a.data.putStage('{"f":4}'));                        // the transport omits src / epoch for students
  await assertFails(updateDoc(doc(anon("a1"), VS + "/stage/live"), { s: "{}", seq: 2, updatedBy: "sA", updatedAt: ts(), src: "copilot" }));
  await assertFails(updateDoc(doc(anon("a1"), VS + "/stage/live"), { s: "{}", seq: 2, updatedBy: "sA", updatedAt: ts(), epoch: 9 }));
  await assertFails(tr(anon("b1"), BOB).data.putStage('{"f":4}'));
  await setSess({ frozen: true });
  await assertFails(a.data.putStage('{"f":3}'));
  await setSess({ frozen: false, ctl: "demo" });
  await assertFails(a.data.putStage('{"f":3}'));
  await setSess({ ctl: "copilot", allowGuests: true });
  await assertFails(updateDoc(doc(anon("x9"), VS + "/stage/live"), { s: "{}", seq: 3, updatedBy: "x9", updatedAt: ts() }));
  await assertSucceeds(tr(user("T"), TEACHER).data.putStage('{"f":5}', { epoch: 2 }));
});
test("vr 13: vrCodes: get-only for signed-in users while unexpired; strict create; creator deletes", async () => {
  await assertSucceeds(setDoc(doc(user("T"), "vrCodes/AB2C"), { boardId: B, sid: "s1", teacherUid: "T", expiresAt: at(Date.now() + 3600e3) }));
  await assertFails(setDoc(doc(user("T"), "vrCodes/AB0C"), { boardId: B, sid: "s1", teacherUid: "T", expiresAt: at(Date.now() + 3600e3) }));
  await assertFails(setDoc(doc(user("T"), "vrCodes/ZZZZ"), { boardId: B, sid: "s1", teacherUid: "T", expiresAt: at(Date.now() + 3600e3), x: 1 }));
  await assertFails(setDoc(doc(user("P"), "vrCodes/YYYY"), { boardId: B, sid: "s1", teacherUid: "P", expiresAt: at(Date.now() + 3600e3) }));
  await assertSucceeds(getDoc(doc(anon("x9"), "vrCodes/AB2C")));
  await assertFails(getDocs(collection(anon("x9"), "vrCodes")));
  await assertFails(updateDoc(doc(user("T"), "vrCodes/AB2C"), { sid: "s2" }));
  await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), "vrCodes/OLD2"), { boardId: B, sid: "s0", teacherUid: "T", expiresAt: at(Date.now() - 1000) }); });
  await assertFails(getDoc(doc(anon("x9"), "vrCodes/OLD2")));
  await assertFails(deleteDoc(doc(anon("x9"), "vrCodes/AB2C")));
  await assertSucceeds(deleteDoc(doc(user("T"), "vrCodes/AB2C")));
});
test("vr 14: vrGroupings are teacher-only", async () => {
  await assertSucceeds(setDoc(doc(user("T"), `boards/${B}/vrGroupings/g1`), { label: "Period 3 pairs", kind: "pairs", groups: [] }));
  await assertFails(getDoc(doc(anon("a1"), `boards/${B}/vrGroupings/g1`)));
});
test("vr 15: End Session teardown deletes pairing/preview, pods, presence and the banner; students are then denied", async () => {
  await seedVr();
  await assertSucceeds(tr(user("T"), TEACHER).control.endSession({ module: "ripple-tank" }));
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const p of ["/pairing/preview", "/pods/pod-1", "/pods/pod-2/presence/sD", "/assign/sA", "/joined/sB", "/stage/live"]) if ((await getDoc(doc(db, VS + p))).exists()) throw new Error("left behind: " + p);
    if ((await getDoc(doc(db, VS))).data().status !== "ended") throw new Error("not ended");
  });
  await assertFails(setDoc(doc(anon("a1"), VS + "/joined/sA"), { ts: ts(), device: "2d", v: 1, ready: true }));
});


// ---------- Round 2 security probes (P-a .. P-g) and debrief Co-Pilot ----------
// The local transport mirrors the same probes in tests/vr-mp-round2.test.mjs.
const PRES = (d = {}) => ({ pose: "AAAA", ts: ts(), device: "quest", react: 0, wantBaton: false, label: "Alice K.", ...d });
async function seedImpostor() {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [uid, sid] of [["m7", "teacher"], ["m8", "_teacher"]]) await setDoc(doc(db, "boards/" + B + "/members/" + uid), { studentId: sid, username: uid });
    await updateDoc(doc(db, VS + "/pods/pod-1"), { members: ["sA", "sB", "teacher", "_teacher"] });
  });
}
test("vr P-a: reserved ids: nobody joins as 'teacher'; a legacy 'teacher' member never writes teacher presence, joined, pods or stage", async () => {
  await seedVr({ ctl: "copilot", copilotStudentId: "teacher" });
  await assertFails(joinBatch(anon("m5"), "m5", "teacher", "mallory").commit());
  await assertFails(joinBatch(anon("m6"), "m6", "_teacher", "mallory2").commit());
  await assertSucceeds(joinBatch(anon("m4"), "m4", "sM", "mallory3").commit()); // control: an ordinary id joins
  await seedImpostor();
  for (const [uid, sid] of [["m7", "teacher"], ["m8", "_teacher"]]) {
    await assertFails(setDoc(doc(anon(uid), VS + "/pods/pod-1/presence/_teacher"), { pose: "", ts: ts(), label: "Teacher", device: "2d" }));
    await assertFails(setDoc(doc(anon(uid), VS + "/pods/pod-1/presence/" + sid), PRES()));
    await assertFails(setDoc(doc(anon(uid), VS + "/joined/" + sid), { ts: ts(), device: "2d", v: 1, ready: true }));
    await assertFails(updateDoc(doc(anon(uid), VS + "/pods/pod-1"), { s: "{}", seq: 1, updatedBy: sid, updatedAt: ts() }));
  }
  await setSess({ phase: "stage" });
  await assertFails(updateDoc(doc(anon("m7"), VS + "/stage/live"), { s: "{}", seq: 1, updatedBy: "teacher", updatedAt: ts() }));
  await assertSucceeds(tr(user("T"), TEACHER).data.putPresence("pod-1", "AAAA", { device: "quest" }));
});
test("vr P-b: joined and presence types: device enum, bools are bools, v an int 1..99, required keys present", async () => {
  await seedVr();
  const j = (d) => setDoc(doc(anon("a1"), VS + "/joined/sA"), { ts: ts(), device: "2d", v: 1, ready: true, ...d });
  await assertSucceeds(j({}));
  for (const d of [{ device: "pc" }, { device: 1 }, { ready: "yes" }, { v: 0 }, { v: 100 }, { v: 1.5 }, { calibrated: 1 }, { pt: "on" }]) await assertFails(j(d));
  await assertFails(setDoc(doc(anon("a1"), VS + "/joined/sA"), { ts: ts(), device: "2d", v: 1 })); // missing ready
  const p = (d) => setDoc(doc(anon("a1"), VS + "/pods/pod-1/presence/sA"), PRES(d));
  await assertSucceeds(p({}));
  for (const d of [{ device: "pc" }, { wantBaton: "no" }, { pt: 1 }, { calibrated: "y" }, { pose: 5 }]) await assertFails(p(d));
  await assertFails(setDoc(doc(anon("a1"), VS + "/pods/pod-1/presence/sA"), { pose: "AAAA", ts: ts(), device: "2d", react: 0, wantBaton: false })); // missing label
});
test("vr P-c: presence label is a string of at most 24 characters", async () => {
  await seedVr();
  const p = (label) => setDoc(doc(anon("a1"), VS + "/pods/pod-1/presence/sA"), PRES({ label }));
  await assertSucceeds(p("x".repeat(24)));
  await assertFails(p("x".repeat(25)));
  await assertFails(p(7));
});
test("vr P-d: presence react is an int 0..6", async () => {
  await seedVr();
  const p = (react) => setDoc(doc(anon("a1"), VS + "/pods/pod-1/presence/sA"), PRES({ react }));
  await assertSucceeds(p(0)); await assertSucceeds(p(6));
  for (const r of [-1, 7, 1.5, "1"]) await assertFails(p(r));
});
test("vr P-e: pins: at most 3 maps of { pos: 3 numbers, note: int 0..9 }", async () => {
  await seedVr();
  const p = (pins) => setDoc(doc(anon("a1"), VS + "/pods/pod-1/presence/sA"), PRES({ pins }));
  await assertSucceeds(p([{ pos: [0, 1.2, -0.3], note: 2 }, { pos: [1, 1, 1] }, { pos: [2, 2, 2], note: 9 }]));
  for (const bad of [[1], [{ pos: [1, 2], note: 0 }], [{ pos: [1, 2, "3"] }], [{ pos: [1, 2, 3], note: 10 }], [{ pos: [1, 2, 3], note: 1.5 }], [{ note: 1 }], [{ pos: [1, 2, 51] }], [{ pos: [-50.5, 1, 1] }], [{ pos: [1, 1e9, 1] }], [{ pos: [1, 2, 3], x: 1 }], Array(4).fill({ pos: [0, 0, 0], note: 0 })]) await assertFails(p(bad));
});
test("vr P-f: pod events: at most 8 small maps of k/epoch/x/y/by", async () => {
  await seedVr();
  const w = (ev) => updateDoc(doc(anon("a1"), VS + "/pods/pod-1"), { s: "{}", seq: 1, updatedBy: "sA", updatedAt: ts(), ev });
  await assertSucceeds(w([{ k: "ping", epoch: 1, x: 0.2, y: 0.4, by: "sA" }]));
  await assertSucceeds(w(Array(8).fill({ k: "ping" })));
  for (const bad of [Array(9).fill({ k: "ping" }), [{ k: "x".repeat(17) }], [{ k: 5 }], [{ k: "ping", epoch: 1.5 }], [{ k: "ping", x: "1" }], [{ k: "ping", by: "x".repeat(25) }], [{ k: "ping", evil: 1 }], ["ping"], { k: "ping" }]) await assertFails(w(bad));
  await assertFails(updateDoc(doc(anon("a1"), VS + "/pods/pod-1"), { s: "{}", seq: "1", updatedBy: "sA", updatedAt: ts() })); // seq must be an int
});
test("vr P-g: stage, pod and baton writes stamp updatedAt with server time, never the client clock", async () => {
  await seedVr();
  await assertFails(updateDoc(doc(anon("a1"), VS + "/pods/pod-1"), { s: "{}", seq: 1, updatedBy: "sA", updatedAt: at(5) }));
  await assertFails(updateDoc(doc(anon("a1"), VS + "/pods/pod-1"), { s: "{}", seq: 1, updatedBy: "sA" }));
  await assertFails(updateDoc(doc(anon("a1"), VS + "/pods/pod-1"), { baton: "sB", batonAt: ts(), updatedBy: "sA", updatedAt: at(5) }));
  await assertSucceeds(updateDoc(doc(anon("a1"), VS + "/pods/pod-1"), { baton: "sB", batonAt: ts(), updatedBy: "sA", updatedAt: ts() }));
  await setSess({ phase: "stage", ctl: "copilot", copilotStudentId: "sA" });
  await assertFails(updateDoc(doc(anon("a1"), VS + "/stage/live"), { s: "{}", seq: 1, updatedBy: "sA", updatedAt: at(5) }));
  await assertFails(updateDoc(doc(anon("a1"), VS + "/stage/live"), { s: "{}", seq: "1", updatedBy: "sA", updatedAt: ts() }));
  await assertSucceeds(updateDoc(doc(anon("a1"), VS + "/stage/live"), { s: "{}", seq: 1, updatedBy: "sA", updatedAt: ts() }));
  await assertFails(setDoc(doc(anon("a1"), VS + "/joined/sA"), { ts: at(5), device: "2d", v: 1, ready: true }));
  await assertFails(setDoc(doc(anon("a1"), VS + "/pods/pod-1/presence/sA"), PRES({ ts: at(5) })));
});
test("vr Co-Pilot in Debrief: the named student's transport putStage passes (client studentMode and rules agree)", async () => {
  await seedVr({ phase: "debrief", ctl: "copilot", copilotStudentId: "sA" });
  await assertSucceeds(tr(anon("a1"), ALICE).data.putStage('{"f":4}'));
  await assertFails(tr(anon("b1"), BOB).data.putStage('{"f":4}'));
  await setSess({ phase: "pods" });
  await assertFails(tr(anon("a1"), ALICE).data.putStage('{"f":3}')); // Pods: Co-Pilot is suspended
});
