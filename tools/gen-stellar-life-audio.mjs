#!/usr/bin/env node
// Stellar Life narration in Grok's "Leo" voice (xAI text-to-speech, POST https://api.x.ai/v1/tts, voice_id "leo").
// One compact mono MP3 per stage into public/stellar-life/audio/<stageId>.mp3, then a duration report against stages.json dur.
// Offline only: the browser never calls TTS. Needs XAI_API_KEY in the environment and ffmpeg/ffprobe on PATH.
//   node tools/gen-stellar-life-audio.mjs [--scripts tools/stellar-life/narration-scripts.json] [--only F1,H5] [--force] [--voice leo] [--kbps 48]
//   node tools/gen-stellar-life-audio.mjs --text "One sentence." --out /tmp/leo-test.mp3     (smoke test)
//   node tools/gen-stellar-life-audio.mjs --report                                            (durations only, no TTS)
import { readFileSync, writeFileSync, existsSync, mkdirSync, renameSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "public/stellar-life/audio");
const STAGES = join(ROOT, "public/stellar-life/data/stages.json");
const argv = process.argv.slice(2);
const opt = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : d; };
const flag = (k) => argv.includes("--" + k);
const VOICE = opt("voice", "leo"), KBPS = +opt("kbps", 48), SCRIPTS = opt("scripts", join(ROOT, "tools/stellar-life/narration-scripts.json"));
const ENDPOINT = "https://api.x.ai/v1/tts";

/** Every stage with its playback length in seconds at 1x, in timeline order. */
export function stageDurations(path = STAGES) {
  const d = JSON.parse(readFileSync(path, "utf8")); const out = {};
  for (const s of d.formation) out[s.id] = s.dur;
  for (const m of Object.keys(d.tracks)) for (const s of d.tracks[m]) out[s.id] = s.dur;
  return out;
}
function probe(file) {
  const r = spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file], { encoding: "utf8" });
  return r.status === 0 ? +(+r.stdout.trim()).toFixed(2) : null;
}
async function tts(text) {
  const key = process.env.XAI_API_KEY; if (!key) throw new Error("XAI_API_KEY is not set");
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(ENDPOINT, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice_id: VOICE, language: "en" }) });
    if (r.ok) return Buffer.from(await r.arrayBuffer());
    if (attempt >= 4 || (r.status < 500 && r.status !== 429)) throw new Error(`TTS ${r.status}: ${(await r.text()).slice(0, 200)}`);
    await new Promise((res) => setTimeout(res, 2000 * attempt));
  }
}
/** Render text to a compact mono MP3 (trim leading/trailing silence so the clip starts with the stage). */
async function render(text, out) {
  const raw = out + ".raw"; writeFileSync(raw, await tts(text));
  const enc = spawnSync("ffmpeg", ["-loglevel", "error", "-y", "-i", raw,
    "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse",
    "-ac", "1", "-ar", "24000", "-b:a", KBPS + "k", "-f", "mp3", out + ".tmp"]);
  if (enc.status !== 0) { rmSync(raw, { force: true }); throw new Error("ffmpeg failed: " + enc.stderr); }
  renameSync(out + ".tmp", out); rmSync(raw, { force: true });
}

if (flag("text")) {   // smoke test: one sentence to --out
  const out = opt("out", "/tmp/leo-test.mp3"); await render(opt("text"), out);
  console.log(`ok ${ENDPOINT} voice_id=${VOICE} -> ${out} (${probe(out)} s, mono ${KBPS} kbps mp3)`);
  process.exit(0);
}
const durs = stageDurations();
const ids = Object.keys(durs);
if (!flag("report")) {
  const scripts = JSON.parse(readFileSync(SCRIPTS, "utf8"));
  const only = opt("only") ? opt("only").split(",") : null;
  mkdirSync(OUT_DIR, { recursive: true });
  const q = ids.filter((id) => (!only || only.includes(id)) && scripts[id] && (flag("force") || !existsSync(join(OUT_DIR, id + ".mp3"))));
  const missing = ids.filter((id) => !scripts[id]); if (missing.length) console.warn("no script for:", missing.join(","));
  await Promise.all(Array.from({ length: 4 }, async () => { while (q.length) { const id = q.shift(); await render(scripts[id], join(OUT_DIR, id + ".mp3")); console.log(id, "rendered"); } }));
}
let over = 0, total = 0; const rows = [];
for (const id of ids) {
  const f = join(OUT_DIR, id + ".mp3"); const len = existsSync(f) ? probe(f) : null; if (len == null) { rows.push(`${id}\tmissing\tdur ${durs[id]}`); continue; }
  total += readFileSync(f).length; const d = len - durs[id]; if (d > 0) over++;
  rows.push(`${id}\t${len.toFixed(2)} s\tdur ${durs[id]} s\t${d > 0 ? `OVER by ${d.toFixed(2)} s` : `fits (${(-d).toFixed(2)} s spare)`}`);
}
console.log(rows.join("\n")); console.log(`total ${(total / 1024).toFixed(0)} KB, ${over} clip(s) over their stage dur`);
