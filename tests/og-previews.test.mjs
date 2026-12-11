// Every shareable page carries Open Graph + Twitter Card tags and a real 1200x630 JPEG preview.
//   node --test tests/og-previews.test.mjs
// Regenerate with: node scripts/generate-og-previews.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const PUBLIC = fileURLToPath(new URL("../public/", import.meta.url));
const PAGES = readdirSync(PUBLIC).filter((f) => f.endsWith(".html") && f !== "404.html").sort();

function tags(html) {
  const out = {};
  for (const m of html.matchAll(/<meta\s+(?:property|name)="((?:og|twitter):[^"]+)"\s+content="([^"]*)"\s*>/g)) out[m[1]] = m[2];
  return out;
}

function jpegSize(buf) {
  assert.ok(buf[0] === 0xff && buf[1] === 0xd8, "not a JPEG (missing SOI)");
  let i = 2;
  while (i < buf.length) {
    assert.equal(buf[i], 0xff, "bad JPEG marker");
    const marker = buf[i + 1];
    const len = buf.readUInt16BE(i + 2);
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  throw new Error("no SOF marker");
}

test("there are pages to check", () => {
  assert.ok(PAGES.length >= 60, `only ${PAGES.length} pages`);
  assert.ok(PAGES.includes("index.html") && PAGES.includes("study.html"));
});

for (const file of PAGES) {
  const slug = file.replace(/\.html$/, "");
  test(`${file}: Open Graph and Twitter tags`, () => {
    const html = readFileSync(join(PUBLIC, file), "utf8");
    assert.equal((html.match(/<!-- og:start -->/g) || []).length, 1, "exactly one og block");
    assert.ok(html.indexOf("<!-- og:end -->") < html.search(/<\/head>/i), "block sits inside <head>");
    const t = tags(html);
    for (const k of ["og:type", "og:site_name", "og:title", "og:description", "og:url", "og:image", "og:image:width", "og:image:height", "og:image:alt", "twitter:card", "twitter:title", "twitter:description", "twitter:image"]) {
      assert.ok(t[k] && t[k].trim(), `missing ${k}`);
    }
    assert.equal(t["og:type"], "website");
    assert.equal(t["og:site_name"], "PopBoard");
    assert.equal(t["og:image:width"], "1200");
    assert.equal(t["og:image:height"], "630");
    assert.equal(t["twitter:card"], "summary_large_image");
    assert.equal(t["twitter:title"], t["og:title"]);
    assert.equal(t["twitter:description"], t["og:description"]);
    assert.equal(t["twitter:image"], t["og:image"]);
    assert.equal(t["og:url"], file === "index.html" ? "https://popboard.us/" : `https://popboard.us/${slug}`);
    assert.match(t["og:image"], new RegExp(`^https://popboard\\.us/og/${slug}\\.jpg\\?v=\\d+$`));
  });

  test(`${file}: preview image is a real 1200x630 JPEG`, () => {
    const path = join(PUBLIC, "og", slug + ".jpg");
    assert.ok(existsSync(path), `missing og/${slug}.jpg`);
    const size = statSync(path).size;
    assert.ok(size > 15 * 1024, `og/${slug}.jpg is ${size} bytes, probably a blank capture`);
    assert.ok(size < 400 * 1024, `og/${slug}.jpg is ${size} bytes, too heavy for link previews`);
    assert.deepEqual(jpegSize(readFileSync(path)), { width: 1200, height: 630 });
  });
}
