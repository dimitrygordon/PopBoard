#!/usr/bin/env node
// Generates per-page Open Graph / Twitter Card link previews for PopBoard.
//
//   node scripts/generate-og-previews.mjs                       all pages: screenshots + meta
//   node scripts/generate-og-previews.mjs study-planet-forge.html   only the named pages
//   node scripts/generate-og-previews.mjs --meta-only           rewrite the meta blocks, no screenshots
//   node scripts/generate-og-previews.mjs --shots-only          screenshots only
//
// For every public/*.html (except 404.html) it:
//   1. serves public/ on a local port with Cloudflare-style clean URLs,
//   2. opens the page in headless Chrome at 1200x630 (software WebGL), waits for it to settle,
//   3. saves public/og/<slug>.jpg (JPEG q86),
//   4. rewrites the <!-- og:start --> ... <!-- og:end --> block in <head>. Re-running is safe.
//
// Needs puppeteer-core (tests/package.json devDependency; run `npm ci` in tests/) and Google Chrome.
import http from "node:http";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { extname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../public/", import.meta.url));
const OG_DIR = join(ROOT, "og");
const SITE = "https://popboard.us";
const IMG_VERSION = "20261211";
const WIDTH = 1200;
const HEIGHT = 630;
const QUALITY = 86;
const DEFAULT_SETTLE_MS = 1800;
const SKIP = new Set(["404.html"]);

const BLOCK_RE = /[ \t]*<!-- og:start -->[\s\S]*?<!-- og:end -->[ \t]*\r?\n?/;

// Pages that need more than the default settle time, or help to reveal the real module.
//   settleMs: wait after load.  query: query string to open the page with.
//   dismiss: selectors clicked once if present (start screens, one-time intro dialogs).
//   steps: async (page) => void, extra interaction that puts the real module in a showable state.
//   hide: selectors hidden with CSS (only for chrome that covers the module).
const CAPTURE = {
  "index.html": { settleMs: 2500 },
  // Opens on a "Start on this screen" gate; the module is behind it.
  "study-fourth-dimension-vr.html": { dismiss: ["#startScreen"], settleMs: 3000 },
  // One-time "About this module" dialog covers the first hole.
  "study-gravity-well-golf.html": { dismiss: ["#caveatOk"] },
  // The viewer needs ?id=<craft>; without it the page says the craft is missing.
  "study-spaceship.html": { query: "?id=hubble", settleMs: 5000 },
  // Right now (Dec daytime) the sky is empty; show a clear Jasper night.
  "study-night-sky.html": { query: "?loc=jasper&utc=2026-12-12T03:00:00Z&look=150,38&lines=1&names=1", settleMs: 3000 },
  // Opens empty. Fling a few bodies into orbit so the sandbox shows what it does.
  "study-sandbox.html": {
    steps: async (page) => {
      const drag = async (x, y, dx, dy) => {
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
        await page.mouse.move(x + dx, y + dy, { steps: 4 });
        await page.mouse.up();
      };
      await drag(600, 315, 0, 0);
      await drag(780, 315, 0, -60);
      await drag(430, 315, 0, 70);
      await drag(600, 170, 80, 0);
    },
  },
};

// Copy for pages that study.html does not describe (or the homepage).
const COPY = {
  "index.html": {
    title: "PopBoard",
    description: "Interactive physics and astronomy modules, simulations and VR lessons you can open in any browser, in class or at home.",
    alt: "PopBoard home screen",
  },
  "study.html": {
    title: "PopBoard Study Library",
    description: "Browse every PopBoard study module: physics and astronomy simulations, courses, storybooks and VR lessons, all free to open in the browser.",
    alt: "The PopBoard Study library of interactive modules",
  },
  "study-energy-lab.html": {
    description: "Track energy through stores and transfers: release and return, a spring launcher, a bouncing ball, a kettle, a power station to a lamp, and a breakfast to the top of a hill.",
  },
  "study-physics101-story.html": {
    title: "Physics 101 Storybook",
    description: "Read through the whole Physics 101 course as an illustrated storybook, one page at a time.",
  },
  "study-physics101-questions.html": {
    title: "Physics 101 Practice Questions",
    description: "Search and practice every Physics 101 question, with worked answers, across all lessons.",
  },
  "study-geometry-story.html": {
    title: "Geometry Storybook",
    description: "Read through the Geometry course as an illustrated storybook, one page at a time.",
  },
  "study-astronomy-story.html": {
    title: "Astronomy Course Storybook",
    description: "Read through the Astronomy course as an illustrated storybook, one page at a time.",
  },
  "study-fourth-dimension-vr.html": {
    title: "Beyond 3D Storybook",
    description: "A seated VR storybook about the fourth dimension. Drag to look on a phone or computer, or step into a headset. Captions stay on when the sound is off.",
  },
  "study-spaceship.html": {
    title: "Spaceship",
    description: "Fly a spaceship through a live scene in your browser, or put on a headset and look around the cockpit.",
  },
};

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&apos;": "'", "&nbsp;": " " };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m) => ENTITIES[m]);
const escapeAttr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const slugOf = (file) => file.replace(/\.html$/, "");
const urlOf = (file) => (file === "index.html" ? SITE + "/" : SITE + "/" + slugOf(file));
const imageOf = (file) => `${SITE}/og/${slugOf(file)}.jpg?v=${IMG_VERSION}`;

// Trim to a social-card friendly length, preferring a sentence boundary.
function shorten(text, max = 180) {
  const t = text.replace(/\s+/g, " ").replace(/ -- /g, " - ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sentence = cut.match(/^(.*(?<!\bvs|\be\.g|\bi\.e)[.!?])\s/s);
  if (sentence && sentence[1].length >= 60) return sentence[1];
  const clause = cut.search(/[,;:]\s[^,;:]*$|\s(--|\u2014)\s[^,;:]*$/);
  const head = clause >= 90 ? cut.slice(0, clause) : cut.slice(0, cut.lastIndexOf(" "));
  const open = head.lastIndexOf("(");
  const safe = open > 60 && open > head.lastIndexOf(")") ? head.slice(0, open) : head;
  return safe.replace(/[,;:\s-]+$/, "") + "...";
}

// study.html carries the module catalog: { id, name, description, file }.
function readCatalog(studyHtml) {
  const out = new Map();
  const re = /name:\s*("(?:[^"\\]|\\.)*"),\s*description:\s*("(?:[^"\\]|\\.)*"),\s*file:\s*"([^"]+\.html)"/g;
  for (const m of studyHtml.matchAll(re)) out.set(m[3], { name: JSON.parse(m[1]), description: JSON.parse(m[2]) });
  return out;
}

function pageTitle(html) {
  const raw = (html.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || "PopBoard";
  return decode(raw).replace(/\s*\/\/\s*PopBoard\s*$/i, "").replace(/\s*\/\/\s*/g, ": ").trim() || "PopBoard";
}

function srOnlyParagraph(html) {
  const m = html.match(/<p class="sr-only"[^>]*>([^<]{40,})<\/p>/);
  return m ? decode(m[1]) : "";
}

export function metaFor(file, html, catalog) {
  const copy = COPY[file] || {};
  const entry = catalog.get(file);
  const title = copy.title || pageTitle(html);
  const description = shorten(copy.description || (entry && entry.description) || srOnlyParagraph(html));
  if (!description) throw new Error(`${file}: no description source; add it to COPY`);
  const alt = copy.alt || `${title} on PopBoard: a screenshot of the live module`;
  return { title, description, alt, url: urlOf(file), image: imageOf(file) };
}

export function renderBlock(m) {
  const t = (name, content) => `<meta name="${name}" content="${escapeAttr(content)}">`;
  const p = (prop, content) => `<meta property="${prop}" content="${escapeAttr(content)}">`;
  return [
    "<!-- og:start -->",
    p("og:type", "website"),
    p("og:site_name", "PopBoard"),
    p("og:title", m.title),
    p("og:description", m.description),
    p("og:url", m.url),
    p("og:image", m.image),
    p("og:image:width", String(WIDTH)),
    p("og:image:height", String(HEIGHT)),
    p("og:image:alt", m.alt),
    t("twitter:card", "summary_large_image"),
    t("twitter:title", m.title),
    t("twitter:description", m.description),
    t("twitter:image", m.image),
    "<!-- og:end -->",
  ].join("\n");
}

// Replace the existing block, or insert just before </head>. Same input gives the same output.
export function injectBlock(html, block) {
  const nl = html.includes("\r\n") ? "\r\n" : "\n";
  const text = block.replace(/\n/g, nl);
  if (BLOCK_RE.test(html)) return html.replace(BLOCK_RE, () => text + nl);
  const close = html.search(/<\/head>/i);
  if (close === -1) throw new Error("no </head>");
  const before = html.slice(0, close);
  const sep = before.endsWith("\n") ? "" : nl;
  return before + sep + text + nl + html.slice(close);
}

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2", ".woff": "font/woff", ".mp3": "audio/mpeg",
  ".mp4": "video/mp4", ".webm": "video/webm", ".wasm": "application/wasm", ".glb": "model/gltf-binary", ".txt": "text/plain",
};

function resolvePath(urlPath) {
  let p = decodeURIComponent(urlPath);
  if (p.endsWith("/")) p += "index.html";
  const direct = join(ROOT, p);
  if (!direct.startsWith(ROOT)) return null;
  if (existsSync(direct) && extname(direct)) return direct;
  if (existsSync(direct + ".html")) return direct + ".html";
  return existsSync(direct) ? direct : join(ROOT, "index.html");
}

function startServer() {
  const server = http.createServer(async (req, res) => {
    try {
      const file = resolvePath(new URL(req.url, "http://127.0.0.1").pathname);
      const body = await readFile(file);
      res.writeHead(200, { "content-type": MIME[extname(file)] || "application/octet-stream", "cache-control": "no-store" });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end("not found");
    }
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

async function loadPuppeteer() {
  const tries = [
    () => import("puppeteer-core"),
    () => createRequire(new URL("../tests/package.json", import.meta.url))("puppeteer-core"),
  ];
  for (const t of tries) {
    try { const m = await t(); return m.default || m; } catch { /* next */ }
  }
  throw new Error("puppeteer-core not found. Run `npm ci` in tests/ first.");
}

const CHROME_ARGS = [
  "--no-sandbox", "--disable-dev-shm-usage", "--hide-scrollbars", "--mute-audio",
  "--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist",
  "--enable-unsafe-swiftshader", "--autoplay-policy=no-user-gesture-required",
];

// True when the page has a canvas that is fully transparent/black at its centre (not drawn yet).
const canvasLooksBlank = () => {
  const canvases = [...document.querySelectorAll("canvas")].filter((c) => c.width > 200 && c.height > 100);
  if (!canvases.length) return false;
  return canvases.every((c) => {
    try {
      const tmp = document.createElement("canvas");
      tmp.width = 24; tmp.height = 24;
      const ctx = tmp.getContext("2d");
      ctx.drawImage(c, 0, 0, 24, 24);
      const d = ctx.getImageData(0, 0, 24, 24).data;
      for (let i = 0; i < d.length; i += 4) if (d[i] + d[i + 1] + d[i + 2] > 12 && d[i + 3] > 0) return false;
      return true;
    } catch { return false; }
  });
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function capture(browser, base, file) {
  const cfg = { settleMs: DEFAULT_SETTLE_MS, query: "", dismiss: [], hide: [], steps: null, ...(CAPTURE[file] || {}) };
  const page = await browser.newPage();
  try {
    await page.setViewport({ width: WIDTH, height: HEIGHT, deviceScaleFactor: 1 });
    await page.goto(`${base}/${file === "index.html" ? "" : slugOf(file)}${cfg.query}`, { waitUntil: "networkidle0", timeout: 30000 }).catch(() => {});
    await page.evaluate(() => document.fonts && document.fonts.ready).catch(() => {});
    await sleep(cfg.settleMs);
    for (const sel of cfg.dismiss) await page.click(sel).catch(() => {});
    if (cfg.dismiss.length) await sleep(1200);
    if (cfg.steps) await cfg.steps(page);
    if (cfg.hide.length) await page.addStyleTag({ content: cfg.hide.map((s) => `${s}{display:none!important}`).join("") });
    // Software WebGL can be slow: give blank canvases a few more chances.
    for (let i = 0; i < 6 && (await page.evaluate(canvasLooksBlank).catch(() => false)); i++) await sleep(1500);
    await sleep(300);
    const out = join(OG_DIR, slugOf(file) + ".jpg");
    await page.screenshot({ path: out, type: "jpeg", quality: QUALITY, clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT } });
    return out;
  } finally {
    await page.close();
  }
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const named = args.filter((a) => !a.startsWith("--")).map((a) => (a.endsWith(".html") ? a : a + ".html"));
  const metaOnly = flags.has("--meta-only");
  const shotsOnly = flags.has("--shots-only");

  const all = (await readdir(ROOT)).filter((f) => f.endsWith(".html") && !SKIP.has(f)).sort();
  for (const n of named) if (!all.includes(n)) throw new Error(`unknown page: ${n}`);
  const files = named.length ? named : all;

  await mkdir(OG_DIR, { recursive: true });

  if (!metaOnly) {
    const chrome = ["/usr/bin/google-chrome", "/usr/local/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find(existsSync);
    if (!chrome) throw new Error("Google Chrome not found");
    const puppeteer = await loadPuppeteer();
    const server = await startServer();
    const base = `http://127.0.0.1:${server.address().port}`;
    const browser = await puppeteer.launch({ executablePath: chrome, headless: "new", args: CHROME_ARGS });
    try {
      for (const file of files) {
        const out = await capture(browser, base, file);
        console.log(`shot  ${file} -> og/${slugOf(file)}.jpg (${Math.round((await stat(out)).size / 1024)} KB)`);
      }
    } finally {
      await browser.close();
      server.close();
    }
  }

  if (!shotsOnly) {
    const catalog = readCatalog(await readFile(join(ROOT, "study.html"), "utf8"));
    for (const file of files) {
      const path = join(ROOT, file);
      const html = await readFile(path, "utf8");
      const next = injectBlock(html, renderBlock(metaFor(file, html, catalog)));
      if (next !== html) await writeFile(path, next);
      console.log(`meta  ${file} ${next === html ? "unchanged" : "updated"}`);
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e); process.exit(1); });
}
