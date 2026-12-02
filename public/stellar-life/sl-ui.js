// Stellar Life Cycle VR: one UI model for both renderers (the page panel on desktop and phone, and the headset panel).
import { MASSES, MASS_LABEL, fmtYears, about, splitCaption } from "./sl-data.js";
import { COMPARE_TEXT, tierChoices, lifeChoices, COLOR_WORDS, END_WORDS, cardComplete, rowFilled, sentenceText, modelRow, FRAME_TIER1, FRAME_WORDS, logPos, LOGCLOCK, ZONES } from "./sl-compare.js";

export const YOUR_JOB = 'Your job: run 1, 15 and 40 Suns (the Sun, a neutron star maker, a black hole maker). Then run COMPARE with the Sun and one of 0.2 or 3 Suns. Then fill in the Mass Card: for each mass, its lifetime, color and ending, and the sentence "Mass decides ___ because ___."';   // teaching spec section 0, core task, in the student's words
export const ONLY_CHOICE = "In this model, mass is your only choice. After Start, the star's whole path on the H-R diagram follows from its mass.";
export const PIN_TITLE = "Predict: place guess pins";
/** The gallery (round 14): five real model stars, one per fate the model shows. Mass is the only difference between them. */
export const PRESETS = Object.freeze([
  { id: "0.2", name: "Red dwarf", fate: "white dwarf, predicted", short: "Red dwarf" },
  { id: "1", name: "Sun-like star", fate: "white dwarf", short: "Sun-like" },
  { id: "3", name: "Intermediate star", fate: "white dwarf", short: "Intermediate" },
  { id: "15", name: "Massive star", fate: "neutron star", short: "Massive" },
  { id: "40", name: "Very massive star", fate: "black hole (most likely)", short: "Very massive" },
]);
export const GALLERY_TITLE = "Pick a star to watch its life";
export const GALLERY_TEXT = "Each star here comes from a published computer model. Pick one and its whole life plays as one guided journey. Pause, scrub or change speed any time, or just watch.";
export const PREDICT_TOGGLE = "Pause to predict";
export const GALLERY_CHIP = "In this model, mass is the only difference between these stars.";
/** Leo round 8: the headset lectern's opening card (short, 56 px text); the rest of the gallery text follows one sentence per card. */
export const LECTERN_TEXT = "Point at a star on the shelf to watch its whole life.";
const sentences = (s) => s.split(/(?<=[.!?])\s+(?=[A-Z"])/);
export const MASS_TEFF = { "0.2": 3229, "1": 5772, "3": 12368, "15": 31293, "40": 43704 };   // ZAMS colours for the hub orbs (LOOK-SPEC 2 table)

export function uiModel(flow, x = {}) {
  const st = flow.st; const S = flow.S;
  const M = { screen: st.screen, help: st.help, calm: !!x.calm, sound: { narration: !!(x.sound && x.sound.narration), music: !!(x.sound && x.sound.music) }, chips: [], buttons: [], toggles: [], readouts: [], widgets: [], reveal: [], cards: [], credit: "", question: null };
  if (st.screen === "hub") {
    M.kicker = st.runs.length ? `Runs so far: ${st.runs.map((m) => MASS_LABEL[m]).join(", ")}` : "Life of a star";
    M.title = st.predict ? "Pick a starting mass" : GALLERY_TITLE;
    // Leo round 4: no preset buttons in the side panel or the headset panel; the life lanes gallery is the only way to pick a preset
    if (st.hubStep === "pick") M.cards = x.lectern ? (st.predict ? sentences(S.hub[0].caption) : [LECTERN_TEXT, GALLERY_CHIP]).concat(sentences(YOUR_JOB)) : [st.predict ? S.hub[0].caption : GALLERY_TEXT];   // headset lectern: one short card at a time
    if (st.hubStep === "end") { const a0 = S.hub[1].act[0]; M.cards = [S.hub[1].caption]; M.question = { key: "H-End", head: PREDICT_HEAD, text: S.hub[1].caption, choices: tierChoices(a0.choices, a0.answerBy && a0.answerBy[st.mass], st.tier).map((c) => ({ label: c, picked: st.answers["H-End"] === c })) }; }
    if (st.hubStep === "pins" || st.hubStep === "ready") {
      M.cards = [S.hub[2].caption]; if (st.hubStep === "pins") M.title = PIN_TITLE;
      const pins = S.hub[2].act[0].pins; M.pinPrompt = st.pins.length < 3 ? `Tap the H-R diagram to guess pin ${st.pins.length + 1}: ${pins[st.pins.length]}.` : "All three guess pins placed. Start, and the model shows where the star really goes.";
      if (st.pins.length) M.buttons.push({ id: "pinUndo", label: "Undo pin" });
      if (st.tier === 1 && st.pins.length < 3) M.pinChip = "Tap inside a highlighted zone. Your pin snaps to the nearest one.";
    }
    if (st.hubStep === "ready") M.buttons.push({ id: "start", label: `Start: ${MASS_LABEL[st.mass]}`, primary: true });
    if (flow.canSkip()) M.toggles.push({ id: "skipForm", label: "Skip formation", on: st.skipFormation });
    M.toggles.push({ id: "predict", label: PREDICT_TOGGLE, on: !!st.predict });   // optional, off by default: the life never waits for a click
    if (st.hubStep === "pick" && !st.predict) M.chips.push(GALLERY_CHIP);
    if (st.hubStep === "pick") M.chips.push(YOUR_JOB);
    if (st.hubStep !== "pick") M.chips.push(ONLY_CHOICE);
    if (flow.canCompare() && st.hubStep === "pick") { M.buttons.push({ id: "compare", label: "Compare two masses" }); M.buttons.push({ id: "card", label: cardComplete(st.card) ? "Mass Card (complete)" : "Mass Card" }); M.buttons.push({ id: "ticket", label: "Exit ticket" }); }
    return M;
  }
  if (st.screen === "compare") return compareModel(flow, M, x);
  if (st.screen === "card") return cardModel(flow, M);
  if (st.screen === "ticket") { M.kicker = "Exit ticket"; M.title = "Same cloud, three stars."; M.cards = ["Print this page or answer it on paper. It ends with: What's confusing?"]; M.sheet = { kind: "ticket" };
    M.chips.push("The exit ticket is a printed page. Open it on the desktop or phone view to print it.");
    M.buttons.push({ id: "print", label: "Print" }, { id: "card", label: "Mass Card" }, { id: "hub", label: "All stars" }); return M; }
  const s = flow.stage(); const v = x.view || flow.view();
  M.kicker = `${MASS_LABEL[st.mass]}  |  stage ${st.si + 1} of ${st.stages.length}`;
  M.title = s.id === "H2" && !v.rsg ? "Supergiant" : s.title;
  const pend = flow.pending();
  if (pend) {
    // a prediction pauses the timeline: the student predicts what happens, then the model plays it (rule T1). Never a choice of path.
    const a = pend.a; M.question = { key: `${s.id}:${pend.i}`, i: pend.i, head: PREDICT_HEAD, text: a.q || "", kind: a.kind || "choice", choices: (tierChoices(a.choices, a.answer, st.tier) || []).map((c) => ({ label: c })), min: a.min, max: a.max };
    if (a.kind === "massMeter") M.question.value = st.massGuess[s.id] != null ? st.massGuess[s.id] : (a.min + a.max) / 2;
    M.cards = [];
  } else {
    M.cards = splitCaption(s.caption);
  }
  M.cardIdx = Math.min(st.cardIdx, Math.max(0, M.cards.length - 1));
  if (st.tier === 1) M.readAloud = true;   // section 8: Tier 1 captions can be read aloud
  if (st.mass === "1") M.credit = S.credit1Sun;   // the 1 Sun track credit appears only on 1 Sun frames
  // reveal: the student's prediction next to the model, never marked wrong. It shows once most of the stage has played and stays
  // into the first part of the next stage, since the timeline flows on without stopping.
  const revealOf = (stg) => { (stg.act || []).forEach((a, i) => {
      const k = `${stg.id}:${i}`; const picked = st.answers[k]; if (picked == null) return; const model = flow.modelAnswer(a); const extra = flow.revealText(a);
      M.reveal.push({ q: a.q, picked: a.kind === "massMeter" ? `about ${about(+picked, 2)} Suns` : picked, model, extra, optional: a.optionalReveal && st.optionalShown[k] ? a.optionalReveal : null, optionalKey: a.optionalReveal ? k : null }); });
    if (stg.act && stg.act.some((a) => a.kind === "checkEnd")) M.reveal.push({ q: "What will your star become in the end?", picked: st.answers["H-End"] || "(no guess)", model: endName(st.mass) }); };
  if (!st.predict) { /* guided: no predictions, so no reveals */ }
  else if (!pend && (st.phase === "done" || st.t >= REVEAL_AT)) revealOf(s);
  else if (!pend && st.si > 0 && st.t < REVEAL_KEEP) revealOf(st.stages[st.si - 1]);
  // chips
  for (const c of s.chips || []) M.chips.push(c);
  if (s.notes && st.t > 0.5) for (const n of s.notes) M.chips.push(n);
  if (s.labels) for (const n of s.labels) M.chips.push(n);
  if (x.sceneChips) for (const c of x.sceneChips) M.chips.push(c);
  if (v.noDot) M.chips.push(S.noDot);
  if (v.hideDotNote) M.chips.push(v.hideDotNote);
  if (s.dashed && st.mass === "0.2") M.chips.push("Predicted: no red dwarf has lived long enough to do this.");
  if (st.mass === "40" && v.fork) M.chips.push("40 Suns: models differ from here");
  if (x.sceneInfo && x.sceneInfo.head) M.scale = { ...x.sceneInfo, notes: [...(x.sceneInfo.notes || [])] };   // the scale card (regime, true size, orbit and remnant notes)
  if (x.zoom) M.chips.unshift(x.zoom);
  if (x.skip) M.chips.unshift(x.skip);
  // K and C actions
  for (const a of s.act || []) {
    if (a.kind === "toggle") M.toggles.push({ id: "toggle:" + a.toggle, label: st.toggles[a.toggle] ? a.labels[1] : a.labels[0], on: !!st.toggles[a.toggle] });
    if (a.kind === "timebar") M.widgets.push({ kind: "timebar", label: "Drag between the giant peak and now", value: st.timebar == null ? 1 : st.timebar });
    if (a.kind === "speedBar") M.widgets.push({ kind: "speedBar" });
    if (a.kind === "bars") M.widgets.push({ kind: "bars", label: s.bars, level2: st.help >= 2 ? s.level2 : null, progress: v.onion || 0 });
    if (a.kind === "flashCompare") M.chips.push("Side by side: the Sun's helium ignites in a flash. This 3 Sun star's helium ignites quietly.");
    if (a.kind === "wdCompare") M.chips.push(`This white dwarf: about ${about(flow.tracks["3"].end.mass, 1)} Suns. The Sun's: about 0.5 to 0.6 Suns.`);
    if (a.kind === "ghost") M.chips.push("Compare: the faint trail is the Sun's. Both giants are cool and bright.");
    if (a.peek && st.answers[`${s.id}:0`]) M.buttons.push({ id: "peek", label: `Hold to see it ${st.answers[`${s.id}:0`]}`, hold: true });
  }
  if (s.onion && v.onion != null) M.widgets.push({ kind: "onion", layers: s.onion.layers, progress: v.onion, source: s.onion.source });
  { const h = flow.holdT ? flow.holdT() : null; if (h != null && v.cooling && Math.abs(st.t - h) < 0.003) M.chips.push(`Today: the universe is 13.8 billion years old. This white dwarf has cooled to about ${about(Math.pow(10, v.cooling.logT), 2)} K, yellow-white.`); }
  if (v.cooling && st.mass) { const tr = flow.tracks[st.mass]; const W = tr.wd; const max = tr.end.age + W[W.length - 1].coolAge; M.widgets.push({ kind: "coolclock", age: v.cooling.age, max, predicted: st.mass === "0.2" }); }
  if (s.card2 && st.help >= 2) M.widgets.push({ kind: "card2", ...S.cards2[s.card2] });
  // readouts (help gating, teaching spec 5 and T6)
  const row = v.cooling || v.row;
  if (v.clock) M.readouts.push(["Time", `${about(v.clock.years, 2)} years ${v.clock.label}`]);
  if (v.age != null) M.readouts.push(["Age", (s.dashed ? "predicted, " : "") + fmtYears(v.age)]);
  // remnants: the remnant's own mass (Tesla F1, F5), never the star's mass before the collapse
  if (s.massLabel) M.readouts.push(["Mass", s.massLabel]);
  else if (row && row.mass != null) M.readouts.push(["Mass", `${row.mass.toFixed(row.mass < 1 ? 2 : 1)} Suns`]);
  if (st.help >= 1 && row) {
    if (!v.hideTeff) M.readouts.push(["Surface", `${Math.round(Math.pow(10, row.logT)).toLocaleString("en-US")} K`]);
    M.readouts.push(["Brightness", `${about(Math.pow(10, row.logL), 2)} Suns`]);
    M.readouts.push(["Radius", v.cooling ? `${about(Math.pow(10, row.logR), 3)} Suns (${about(Math.pow(10, row.logR) * 695700, 3)} km)` : `${about(Math.pow(10, row.logR), 2)} Suns`]);
    if (v.type) M.readouts.push(["Type", v.type]);
  }
  if (st.help >= 2 && row && row.logTc) M.readouts.push(["Core", `${about(Math.pow(10, row.logTc), 2)} K`]);
  if (st.help >= 2 && x.stageSpan) M.readouts.push(["Stage lasts", x.stageSpan]);
  // controls: one timeline for the whole life (play, pause, scrub, speed). No Next button: the scene never cuts.
  const playing = st.phase === "play" && st.playing; const done = st.phase === "done";
  M.timeline = { T: flow.T(), span: flow.span(), si: st.si, stages: st.stages.map((x) => x.title), locked: !!pend, playing, speed: st.speed || 1 };
  if (!pend) M.buttons.push({ id: done ? "restart" : "play", label: done ? "Watch again" : playing ? "Pause" : "Play", primary: !playing && !done });
  M.buttons.push({ id: "speed", label: `Speed ${st.speed || 1}x` });
  if (done) M.buttons.push({ id: "finish", label: "Finish run", primary: true });
  M.buttons.push({ id: "hub", label: "All stars" });
  return M;
}
export const PREDICT_HEAD = "Predict what happens next";
export const REVEAL_AT = 0.75, REVEAL_KEEP = 0.3;
export const SPEEDS = [0.5, 1, 2, 4];
export function endName(m) { return m === "15" ? "neutron star" : m === "40" ? "black hole" : "white dwarf"; }

// ---------------- COMPARE (teaching spec 3.9) ----------------
function compareModel(flow, M, x) {
  const st = flow.st; const C = flow.cmp; const c = C.c; M.kicker = "Compare"; M.title = "Two stars, one difference: mass"; M.sceneTitle = c.step === "setup" ? "Pick two masses" : "";
  if (c.step === "setup") {
    M.cards = [COMPARE_TEXT.setup];
    M.masses = MASSES.map((m) => ({ id: m, label: MASS_LABEL[m], teff: MASS_TEFF[m], on: c.pair.includes(m), done: st.runs.includes(m), act: "cmp:mass:" + m }));
    M.chips.push(C.coreOk() ? "Your job pair: the Sun and one of 0.2 or 3 Suns." : "Your job: pick the Sun and one of 0.2 or 3 Suns.");
    M.buttons.push({ id: "cmp:begin", label: "Run them together", primary: true, disabled: c.pair.length !== 2 }, { id: "hub", label: "All stars" });
    return M;
  }
  const [a, b] = C.sorted();
  if (c.step === "predict") {
    const q = C.pending(); M.cards = [COMPARE_TEXT.predict];
    if (q) M.question = { key: "cmp:" + q.id, head: PREDICT_HEAD, text: q.q, kind: "choice", choices: tierChoices(q.choices, q.answer, st.tier, q.tier1).map((l) => ({ label: l, act: `cmp:pick:${q.id}:${l}` })) };
    for (const p of C.questions()) if (c.picks[p.id] != null) M.chips.push(`${p.q} You picked: ${c.picks[p.id]}`);
    M.buttons.push({ id: "cmp:reset", label: "Pick other masses" }, { id: "hub", label: "All stars" });
    return M;
  }
  M.cards = [COMPARE_TEXT.run];
  const stars = [a, b].map((m) => C.starAt(m)); const ro = C.readOff();
  M.widgets.push({ kind: "logclock", y0: LOGCLOCK.y0, y1: LOGCLOCK.y1, ticks: LOGCLOCK.ticks.map((k) => ({ ...k, p: logPos(k.y) })),
    stars: stars.map((s, i) => ({ label: MASS_LABEL[s.m], teff: Math.round(Math.pow(10, s.row.logT)), p: logPos(s.age), life: c.step === "done" ? logPos(s.life) : null, lifeLabel: ro[i].life, endLabel: ro[i].fusionEnd })) });
  for (const s of stars) M.readouts.push([`${MASS_LABEL[s.m]}, age`, fmtYears(s.age)]);
  if (c.step === "done") {
    for (const q of C.questions()) M.reveal.push({ q: q.q, picked: c.picks[q.id] || "(no guess)", model: q.answer });
    M.widgets.push({ kind: "readoff", rows: ro });
  }
  const playing = c.step === "run" && c.playing;
  M.buttons.push({ id: c.step === "done" ? "cmp:replay" : "cmp:play", label: c.step === "done" ? "Replay" : playing ? "Pause" : "Play" });
  M.buttons.push({ id: "card", label: "Mass Card", primary: c.step === "done" }, { id: "cmp:reset", label: "Compare others" }, { id: "hub", label: "All stars" });
  return M;
}

// ---------------- the Mass Card (teaching spec 3.9, section 8 tiers) ----------------
function cardModel(flow, M) {
  const st = flow.st; const card = st.card; M.kicker = "Mass Card"; M.title = "Mass decides ___";
  M.cards = [COMPARE_TEXT.card]; const done = cardComplete(card);
  M.sheet = { kind: "card", tier: st.tier, complete: done, frame: FRAME_TIER1, frameWords: FRAME_WORDS, sentence: sentenceText(card, st.tier),
    options: { life: lifeChoices(flow.tracks), color: COLOR_WORDS, end: END_WORDS },
    rows: MASSES.map((m) => ({ mass: m, label: MASS_LABEL[m], run: st.seen.includes(m), core: ["1", "15", "40"].includes(m), filled: rowFilled(card.rows[m]) })) };
  M.chips.push(done ? "Complete: 1, 15 and 40 plus a third mass, and both blanks of the sentence." : "Complete when 1, 15 and 40 plus a third mass are filled and the sentence has both blanks filled.");
  M.chips.push("Fill in the card on the desktop or phone view. Nothing is saved: print it or save it as a PDF.");
  M.buttons.push({ id: "print", label: "Print or save as PDF" }, { id: "ticket", label: "Exit ticket" }, { id: "hub", label: "All stars" });
  return M;
}
export { ZONES };
