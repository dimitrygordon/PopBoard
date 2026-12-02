# Stellar Life narration

One clip per stage (`F1`-`F5`, `R1`-`R3`, `S1`-`S7`, `T1`-`T6`, `H1`-`H6`, `V1`-`V6`), mono 48 kbps MP3.
Words: Tesla's high-school narration (`tools/stellar-life/narration-scripts.json`). Voice: Grok "Leo" (xAI text-to-speech,
`POST https://api.x.ai/v1/tts`, `voice_id` `leo`). Every clip is shorter than its stage `dur` in `data/stages.json`.

Regenerate (needs `XAI_API_KEY` in the environment, ffmpeg on PATH):

    node tools/gen-stellar-life-audio.mjs [--only H5,V5] [--force]
    node tools/gen-stellar-life-audio.mjs --report

The page plays these only when the student turns Narration on (off by default). The Music toggle is a Web Audio score
made live in `sl-audio.js`; it uses no recordings.
