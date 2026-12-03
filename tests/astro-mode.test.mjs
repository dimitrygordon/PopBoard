import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const rootDir = new URL("../", import.meta.url);
const astroModeSrc = readFileSync(new URL("public/astro-mode.js", rootDir), "utf8");
const astroStudySrc = readFileSync(new URL("public/astro-study.js", rootDir), "utf8");
const indexHtml = readFileSync(new URL("public/index.html", rootDir), "utf8");

function memoryStorage(init = {}) {
  const data = { ...init };
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    setItem(k, v) { data[k] = String(v); },
    removeItem(k) { delete data[k]; },
    _data: data
  };
}

function element(id) {
  const attrs = {};
  const classSet = new Set();
  return {
    id,
    innerHTML: "",
    title: "",
    classList: { add(c) { classSet.add(c); }, contains(c) { return classSet.has(c); } },
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    setAttribute(k, v) { attrs[k] = v === undefined ? "" : String(v); },
    removeAttribute(k) { delete attrs[k]; },
    _attrs: attrs
  };
}

function runAstroMode(storageInit = {}, { theme = null } = {}) {
  const attrs = {};
  if (theme) attrs["data-theme"] = theme;
  const buttons = {};
  for (const id of ["themeToggle", "themeTogglePortal", "themeToggleStudents", "themeToggleDashboard", "themeToggleSeats"]) {
    buttons[id] = element(id);
  }
  const meta = element("themeColorMeta");
  meta.setAttribute("content", "#f5f5f7");
  const storage = memoryStorage(storageInit);
  const root = {
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    setAttribute(k, v) { attrs[k] = v === undefined ? "" : String(v); },
    removeAttribute(k) { delete attrs[k]; },
    _attrs: attrs
  };
  const listeners = [];
  const win = { __laSky: null };
  const doc = {
    readyState: "complete",
    documentElement: root,
    getElementById(id) { return id === "themeColorMeta" ? meta : (buttons[id] || null); },
    addEventListener(type, fn, opts) { listeners.push({ type, fn, opts }); },
    querySelector() { return null; }
  };
  const ctx = {
    document: doc,
    window: win,
    localStorage: storage,
    MutationObserver: class { constructor() {} observe() {} },
    setTimeout(fn) { fn(); }
  };
  ctx.window = Object.assign(win, { document: doc, localStorage: storage });
  ctx.self = ctx.window;
  vm.runInNewContext(astroModeSrc, ctx);
  return { root, storage, buttons, meta, listeners, api: win.__astroMode };
}

function clickToggle(env, id = "themeToggle") {
  const btn = env.buttons[id];
  const ev = {
    target: { closest(sel) { return sel === "button" ? btn : null; } },
    stopImmediatePropagation() {},
    preventDefault() {}
  };
  for (const l of env.listeners) if (l.type === "click") l.fn(ev);
}

function runAstroStudy(storageInit = {}, { pathname = "/study.html" } = {}) {
  const attrs = {};
  const storage = memoryStorage(storageInit);
  const root = {
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null; },
    setAttribute(k, v) { attrs[k] = v === undefined ? "" : String(v); },
    removeAttribute(k) { delete attrs[k]; },
    _attrs: attrs
  };
  const created = [];
  const doc = {
    readyState: "complete",
    documentElement: root,
    head: { appendChild(n) { created.push(n); } },
    getElementById() { return null; },
    querySelectorAll() { return []; },
    addEventListener() {},
    createElement(tag) { return { tagName: tag, src: "", defer: false, onload: null }; }
  };
  const win = {};
  const ctx = {
    document: doc,
    window: win,
    localStorage: storage,
    location: { pathname },
    performance: { now() { return 0; } },
    requestAnimationFrame() {},
    matchMedia() { return { matches: true }; }
  };
  ctx.window = Object.assign(win, { document: doc, localStorage: storage, matchMedia: ctx.matchMedia });
  vm.runInNewContext(astroStudySrc, ctx);
  return { root, storage, win, created };
}

test("fresh visitor with no saved keys lands in Astronomy and dark theme", () => {
  const env = runAstroMode({}, { theme: "light" });
  assert.equal(env.root.getAttribute("data-sky"), "astro");
  assert.equal(env.root.getAttribute("data-theme"), "dark");
  assert.ok(env.root.getAttribute("data-astro") !== null);
  assert.equal(env.storage.getItem("skyMode"), "astro");
  assert.equal(env.storage.getItem("theme"), "dark");
  assert.equal(env.buttons.themeToggle.getAttribute("data-mode"), "astro");
  assert.match(env.buttons.themeToggle.innerHTML, /Astronomy/);
  assert.equal(env.meta.getAttribute("content"), "#0a0a0a");
});

test("fresh visitor also defaults to Astronomy when theme was already dark", () => {
  const env = runAstroMode({}, { theme: "dark" });
  assert.equal(env.root.getAttribute("data-sky"), "astro");
  assert.equal(env.storage.getItem("skyMode"), "astro");
});

test("saved Light (skyMode=off, theme=light) is respected", () => {
  const env = runAstroMode({ skyMode: "off", theme: "light" }, { theme: "light" });
  assert.equal(env.root.getAttribute("data-sky"), null);
  assert.equal(env.root.getAttribute("data-theme"), "light");
  assert.equal(env.storage.getItem("skyMode"), "off");
  assert.equal(env.storage.getItem("theme"), "light");
  assert.equal(env.buttons.themeToggle.getAttribute("data-mode"), "light");
});

test("saved Dark (skyMode=off, theme=dark) is respected", () => {
  const env = runAstroMode({ skyMode: "off", theme: "dark" }, { theme: "dark" });
  assert.equal(env.root.getAttribute("data-sky"), null);
  assert.equal(env.root.getAttribute("data-theme"), "dark");
  assert.equal(env.storage.getItem("skyMode"), "off");
  assert.equal(env.buttons.themeToggle.getAttribute("data-mode"), "dark");
});

test("saved Weather is respected", () => {
  const env = runAstroMode({ skyMode: "weather", theme: "dark" }, { theme: "dark" });
  assert.equal(env.root.getAttribute("data-sky"), "weather");
  assert.equal(env.storage.getItem("skyMode"), "weather");
  assert.equal(env.buttons.themeToggle.getAttribute("data-mode"), "weather");
});

test("saved Astronomy is respected", () => {
  const env = runAstroMode({ skyMode: "astro", theme: "dark" }, { theme: "dark" });
  assert.equal(env.root.getAttribute("data-sky"), "astro");
  assert.equal(env.storage.getItem("skyMode"), "astro");
});

test("legacy astroMode=1 migrates to Weather, not the new Astronomy default", () => {
  const env = runAstroMode({ astroMode: "1", theme: "dark" }, { theme: "dark" });
  assert.equal(env.root.getAttribute("data-sky"), "weather");
  assert.equal(env.storage.getItem("skyMode"), "weather");
  assert.equal(env.storage.getItem("astroMode"), null);
});

test("theme toggle still cycles Light, Dark, Weather, Astronomy", () => {
  const env = runAstroMode({ skyMode: "off", theme: "light" }, { theme: "light" });
  assert.equal(env.api.mode(), "light");

  // Light -> Dark is handled by app.js after this capture listener no-ops.
  // Simulate app.js setting dark theme, then continue the cycle this file owns.
  env.root.setAttribute("data-theme", "dark");
  assert.equal(env.api.mode(), "dark");

  clickToggle(env);
  assert.equal(env.root.getAttribute("data-sky"), "weather");
  assert.equal(env.storage.getItem("skyMode"), "weather");
  assert.equal(env.api.mode(), "weather");

  clickToggle(env);
  assert.equal(env.root.getAttribute("data-sky"), "astro");
  assert.equal(env.storage.getItem("skyMode"), "astro");
  assert.equal(env.api.mode(), "astro");

  clickToggle(env);
  assert.equal(env.root.getAttribute("data-sky"), null);
  assert.equal(env.storage.getItem("skyMode"), "off");
});

test("study pages: no saved choice defaults to Astronomy and persists it", () => {
  const env = runAstroStudy({});
  assert.equal(env.root.getAttribute("data-sky"), "astro");
  assert.equal(env.win.__laSkyMode, "astro");
  assert.equal(env.storage.getItem("skyMode"), "astro");
  assert.equal(env.storage.getItem("theme"), "dark");
});

test("study pages: saved off is respected and does not paint a sky", () => {
  const env = runAstroStudy({ skyMode: "off", theme: "light" });
  assert.equal(env.root.getAttribute("data-sky"), null);
  assert.equal(env.win.__laSkyMode, undefined);
  assert.equal(env.storage.getItem("skyMode"), "off");
});

test("study pages: saved Weather is respected", () => {
  const env = runAstroStudy({ skyMode: "weather", theme: "dark" });
  assert.equal(env.root.getAttribute("data-sky"), "weather");
  assert.equal(env.win.__laSkyMode, "weather");
});

test("index.html bootstraps the default Astronomy mode before paint", () => {
  assert.match(indexHtml, /if \(s !== "weather" && s !== "astro" && s !== "off"\) s = "astro";/);
  assert.match(indexHtml, /data-sky/);
  assert.match(indexHtml, /astro-mode\.js\?v=20261129a/);
});
