// Quest 3S WebXR session helper.
// Enforces the PopBoard Quest convention: onBuildRig() runs strictly BEFORE renderer.xr.setSession(session).

export const DEFAULT_REFERENCE_SPACE = "local-floor";
export const DEFAULT_FOVEATION = 1;
export const DEFAULT_FRAMEBUFFER_SCALE = 1.0;
export const DEFAULT_OPTIONAL_FEATURES = Object.freeze([
  "local-floor",
  "hand-tracking",
  "bounded-floor",
]);

/** Detect whether WebXR immersive-vr (or another mode) is supported. */
export async function isWebXRSupported(nav = globalThis.navigator, mode = "immersive-vr") {
  if (!nav) return { supported: false, reason: "no-navigator" };
  if (!nav.xr || typeof nav.xr.isSessionSupported !== "function") {
    return { supported: false, reason: "no-xr" };
  }
  try {
    const ok = await nav.xr.isSessionSupported(mode);
    return ok ? { supported: true, reason: "ok" } : { supported: false, reason: "unsupported-mode" };
  } catch (err) {
    return { supported: false, reason: "error: " + (err && err.message ? err.message : String(err)) };
  }
}

/**
 * Create a managed Quest 3S WebXR session lifecycle controller.
 * Ensures local-floor reference space, foveation 1, and rig-before-setSession ordering.
 */

const guardedRenderers = new WeakSet();

/**
 * Wrap a Three.js setAnimationLoop callback in a try/catch so a single uncaught error
 * cannot break Three.js WebGLAnimation's requestAnimationFrame scheduling on Quest 3S.
 * Logs each unique error message once and keeps the loop alive.
 */
export function guardAnimationLoop(fn, { label = "vr-kit", onError = null } = {}) {
  if (typeof fn !== "function") return fn;
  if (fn.__vrKitGuarded) return fn;
  const seenErrors = new Set();
  let errorCount = 0;
  let consecutiveErrors = 0;
  const wrapped = function vrKitGuardedFrame(time, frame) {
    try {
      const result = fn.call(this, time, frame);
      consecutiveErrors = 0;
      return result;
    } catch (err) {
      errorCount++;
      consecutiveErrors++;
      const msg = err && err.message ? err.message : String(err);
      const key = (err && err.name ? err.name + ":" : "") + msg;
      if (!seenErrors.has(key)) {
        seenErrors.add(key);
        if (typeof console !== "undefined" && typeof console.error === "function") {
          console.error("[vr-kit] frame loop error (" + label + "):", err);
        }
      }
      if (typeof onError === "function") {
        try {
          onError(err, { label, errorCount, consecutiveErrors });
        } catch {
          // Error callback must never break the frame loop.
        }
      }
      return undefined;
    }
  };
  wrapped.__vrKitGuarded = true;
  wrapped.__vrKitOriginal = fn;
  return wrapped;
}

/**
 * Idempotently wrap renderer.setAnimationLoop so every callback registered on this
 * renderer is protected by guardAnimationLoop.
 */
export function installGuardedAnimationLoop(renderer, options = {}) {
  if (!renderer || typeof renderer.setAnimationLoop !== "function") return renderer;
  if (guardedRenderers.has(renderer)) return renderer;
  const origSetAnimationLoop = renderer.setAnimationLoop.bind(renderer);
  renderer.setAnimationLoop = function guardedSetAnimationLoop(cb) {
    if (typeof cb === "function") {
      return origSetAnimationLoop(guardAnimationLoop(cb, options));
    }
    return origSetAnimationLoop(cb);
  };
  guardedRenderers.add(renderer);
  return renderer;
}

export function createVRSession({
  renderer,
  nav = globalThis.navigator,
  mode = "immersive-vr",
  referenceSpaceType = DEFAULT_REFERENCE_SPACE,
  foveation = DEFAULT_FOVEATION,
  framebufferScaleFactor = DEFAULT_FRAMEBUFFER_SCALE,
  optionalFeatures = DEFAULT_OPTIONAL_FEATURES,
  requiredFeatures = [],
  onBuildRig = null,
  onSessionStart = null,
  onSessionEnd = null,
  onVisibilityChange = null,
  onContextLost = null,
  onContextRestored = null,
  onLoopError = null,
  onError = null,
} = {}) {
  if (!renderer || !renderer.xr) {
    throw new Error("createVRSession requires a Three.js renderer with an xr manager");
  }

  installGuardedAnimationLoop(renderer, { label: "session", onError: onLoopError });

  let activeSession = null;
  let endHandler = null;
  let visibilityHandler = null;
  let visibilityState = "visible";
  let contextLost = false;
  let contextLostLogged = false;
  let endedFlag = false;
  const stateListeners = new Set();

  const domEl = renderer.domElement || null;
  const handleContextLost = (event) => {
    if (event && typeof event.preventDefault === "function") {
      event.preventDefault();
    }
    contextLost = true;
    if (!contextLostLogged) {
      contextLostLogged = true;
      if (typeof console !== "undefined" && typeof console.warn === "function") {
        console.warn("[vr-kit] WebGL context lost; ending active XR session cleanly");
      }
    }
    if (typeof onContextLost === "function") {
      try {
        onContextLost(event);
      } catch {
        // Never break context loss recovery.
      }
    }
    if (activeSession) {
      exitVR().catch(() => {});
    }
  };
  const handleContextRestored = (event) => {
    contextLost = false;
    contextLostLogged = false;
    if (typeof onContextRestored === "function") {
      try {
        onContextRestored(event);
      } catch {
        // Never break context restore callback.
      }
    }
  };
  if (domEl && typeof domEl.addEventListener === "function") {
    domEl.addEventListener("webglcontextlost", handleContextLost, false);
    domEl.addEventListener("webglcontextrestored", handleContextRestored, false);
  }

  function notifyState() {
    for (const fn of Array.from(stateListeners)) {
      try {
        fn(activeSession !== null);
      } catch {
        // Listener errors must not break session cleanup.
      }
    }
  }

  /** Subscribe to session start/end, including ends triggered by the headset. */
  function onStateChange(fn) {
    if (typeof fn !== "function") return () => {};
    stateListeners.add(fn);
    return () => stateListeners.delete(fn);
  }

  function cleanupSession(session) {
    if (endedFlag) return;
    endedFlag = true;
    if (session && typeof session.removeEventListener === "function") {
      if (endHandler) session.removeEventListener("end", endHandler);
      if (visibilityHandler) session.removeEventListener("visibilitychange", visibilityHandler);
    }
    activeSession = null;
    endHandler = null;
    visibilityHandler = null;
    visibilityState = "visible";
    if (typeof onSessionEnd === "function") {
      onSessionEnd(session);
    }
    notifyState();
  }

  async function enterVR() {
    if (activeSession) return activeSession;

    const support = await isWebXRSupported(nav, mode);
    if (!support.supported) {
      const err = new Error("WebXR not supported (" + support.reason + ")");
      if (typeof onError === "function") onError(err);
      return null;
    }

    const sessionInit = {};
    if (optionalFeatures && optionalFeatures.length) {
      sessionInit.optionalFeatures = Array.from(optionalFeatures);
    }
    if (requiredFeatures && requiredFeatures.length) {
      sessionInit.requiredFeatures = Array.from(requiredFeatures);
    }

    let session = null;
    try {
      session = await nav.xr.requestSession(mode, sessionInit);
      endedFlag = false;

      renderer.xr.enabled = true;
      if (typeof renderer.xr.setReferenceSpaceType === "function") {
        renderer.xr.setReferenceSpaceType(referenceSpaceType);
      }
      if (typeof renderer.xr.setFramebufferScaleFactor === "function") {
        renderer.xr.setFramebufferScaleFactor(framebufferScaleFactor);
      }
      if (typeof renderer.xr.setFoveation === "function") {
        try {
          renderer.xr.setFoveation(foveation);
        } catch {
          // Some browsers do not support foveation; continue safely.
        }
      }

      // PopBoard Quest convention: build controller and hand rig BEFORE setSession.
      if (typeof onBuildRig === "function") {
        await onBuildRig(session, renderer);
      }

      endHandler = () => cleanupSession(session);
      visibilityState = session.visibilityState || "visible";
      visibilityHandler = () => {
        const nextVis = session.visibilityState || "visible";
        if (nextVis === visibilityState) return;
        visibilityState = nextVis;
        if (typeof onVisibilityChange === "function") {
          try {
            onVisibilityChange(nextVis, session);
          } catch {
            // Visibility callbacks must not break the XR session.
          }
        }
      };
      if (typeof session.addEventListener === "function") {
        session.addEventListener("end", endHandler);
        session.addEventListener("visibilitychange", visibilityHandler);
      }

      await renderer.xr.setSession(session);
      activeSession = session;
      notifyState();

      if (typeof onSessionStart === "function") {
        await onSessionStart(session);
      }
      return session;
    } catch (err) {
      if (session && typeof session.end === "function") {
        try {
          await session.end();
        } catch {
          // Ignore secondary cleanup error.
        }
      }
      cleanupSession(session);
      if (typeof onError === "function") {
        onError(err);
        return null;
      }
      throw err;
    }
  }

  async function exitVR() {
    const session = activeSession;
    if (!session) return;
    try {
      if (typeof session.end === "function") {
        await session.end();
      }
    } finally {
      cleanupSession(session);
    }
  }

  function isActive() {
    return activeSession !== null;
  }

  function getSession() {
    return activeSession;
  }

  function getVisibilityState() {
    return visibilityState;
  }

  function isContextLost() {
    return contextLost;
  }

  async function dispose() {
    await exitVR();
    if (domEl && typeof domEl.removeEventListener === "function") {
      domEl.removeEventListener("webglcontextlost", handleContextLost, false);
      domEl.removeEventListener("webglcontextrestored", handleContextRestored, false);
    }
  }

  return {
    enterVR,
    exitVR,
    isActive,
    getSession,
    getVisibilityState,
    isContextLost,
    dispose,
    onStateChange,
    renderer,
  };
}

/**
 * Create a conditional "Enter VR" button that stays hidden or disabled on non-XR browsers.
 */
export function createVRButton({
  sessionController,
  nav = globalThis.navigator,
  doc = globalThis.document,
  mode = "immersive-vr",
  labelEnter = "Enter VR",
  labelExit = "Exit VR",
  labelUnsupported = "VR Unavailable",
  hideWhenUnsupported = true,
  className = "vr-kit-btn",
  hideInXRPreview = true,
  doc2 = null,
} = {}) {
  if (!doc || typeof doc.createElement !== "function") {
    throw new Error("createVRButton requires a document object");
  }
  if (!sessionController) {
    throw new Error("createVRButton requires a sessionController");
  }

  const button = doc.createElement("button");
  button.type = "button";
  button.className = className;
  button.disabled = true;
  button.textContent = labelUnsupported;
  if (hideWhenUnsupported) {
    button.hidden = true;
  }

  const view = doc.defaultView || globalThis;
  let exitPill = null;
  let previewHidden = false;
  let prevDisplay = null;

  function isXRPreview() {
    try {
      const loc = view && view.location;
      if (!loc || typeof loc.search !== "string") return false;
      return new URLSearchParams(loc.search).get("xrsim") === "1";
    } catch {
      return false;
    }
  }

  function ensureExitPill() {
    if (exitPill || typeof doc.createElement !== "function" || !doc.body || typeof doc.body.appendChild !== "function") {
      return exitPill;
    }
    exitPill = doc.createElement("button");
    exitPill.type = "button";
    exitPill.className = "vr-kit-exit-preview";
    exitPill.textContent = "Exit VR Preview";
    if (exitPill.style) {
      Object.assign(exitPill.style, {
        position: "fixed",
        top: "12px",
        right: "12px",
        zIndex: "10000",
        minHeight: "44px",
        padding: "8px 16px",
        borderRadius: "999px",
        background: "#2A1B18",
        border: "2px solid #D55E00",
        color: "#F4EFE6",
        font: "600 14px/1.2 Inter, system-ui, sans-serif",
        cursor: "pointer",
      });
    }
    exitPill.addEventListener("click", () => {
      // Prefer a module-owned exit control when one exists.
      const owned = typeof doc.querySelectorAll === "function"
        ? Array.from(doc.querySelectorAll("button, a")).find(
            (el) => el !== exitPill && /^\s*Exit VR Preview\s*$/i.test(el.textContent || "")
          )
        : null;
      if (owned && typeof owned.click === "function") owned.click();
      else if (view && view.location && typeof view.location.assign === "function") {
        const url = new URL(view.location.href);
        url.searchParams.delete("xrsim");
        view.location.assign(url.pathname + url.search + url.hash);
      }
    });
    doc.body.appendChild(exitPill);
    return exitPill;
  }

  function setPreviewHidden(hide) {
    if (!button.style) return;
    if (hide && !previewHidden) {
      prevDisplay = button.style.display || "";
      button.style.display = "none";
      previewHidden = true;
    } else if (!hide && previewHidden) {
      button.style.display = prevDisplay || "";
      previewHidden = false;
    }
  }

  function updateLabel() {
    const active = sessionController.isActive();
    button.textContent = active ? labelExit : labelEnter;
    if (active) {
      // Presenting: hide the desktop launch button.
      if (hideInXRPreview) setPreviewHidden(true);
    } else {
      setPreviewHidden(false);
      if (hideInXRPreview && isXRPreview()) syncPreviewButtons();
    }
  }

  /**
   * X-3: in an active ?xrsim=1 desktop preview, hide launch buttons labeled
   * "VR Preview" / "Enter VR" that overlap the preview, and show one Exit VR Preview pill.
   * A launch button is only hidden once the preview is running (a module exit control
   * exists, or the button itself starts the preview and was clicked).
   */
  function syncPreviewButtons() {
    if (!hideInXRPreview || !isXRPreview() || typeof doc.querySelectorAll !== "function") return;
    const all = Array.from(doc.querySelectorAll("button, a"));
    const exitOwned = all.some(
      (el) => el !== exitPill && /Exit VR Preview/i.test(el.textContent || "") && el.offsetParent !== null
    );
    const previewRunning = hasFullscreenPreviewCanvas(doc);
    const launchers = all.filter((el) => {
      if (el === exitPill) return false;
      const t = (el.textContent || "").trim();
      if (/exit/i.test(t)) return false;
      return /^(VR Preview|Enter VR)\b/i.test(t);
    });
    if (exitOwned || previewStartedByClick || previewRunning) {
      for (const el of launchers) {
        if (el.style) el.style.display = "none";
      }
      if (!exitOwned) ensureExitPill();
      for (const el of all) {
        if (el !== exitPill && /^\s*Exit VR Preview\s*$/i.test(el.textContent || "")) styleOwnedExit(el);
      }
    }
  }
  let previewStartedByClick = false;

  async function handleClick() {
    if (button.disabled) return;
    if (sessionController.isActive()) {
      await sessionController.exitVR();
    } else {
      await sessionController.enterVR();
    }
    updateLabel();
  }

  button.addEventListener("click", handleClick);

  // CC-5: reset label and visibility when the session ends on its own (headset removed,
  // system exit) or starts outside this button.
  let unsubscribe = null;
  if (typeof sessionController.onStateChange === "function") {
    unsubscribe = sessionController.onStateChange(() => updateLabel());
  }

  let previewTimer = null;
  const onAnyClick = () => {
    if (!isXRPreview()) return;
    setTimeout(() => {
      const t = (button.textContent || "").trim();
      if (/^(VR Preview|Enter VR)/i.test(t) || previewStartedByClick) previewStartedByClick = true;
      syncPreviewButtons();
    }, 0);
  };
  if (hideInXRPreview && isXRPreview() && typeof doc.addEventListener === "function") {
    doc.addEventListener("click", onAnyClick, true);
    // Auto-started previews: poll briefly for a module exit control.
    let tries = 0;
    previewTimer = setInterval(() => {
      tries++;
      syncPreviewButtons();
      if (tries > 40 && previewTimer) {
        clearInterval(previewTimer);
        previewTimer = null;
      }
    }, 250);
    syncPreviewButtons();
  }

  const ready = isWebXRSupported(nav, mode).then((res) => {
    if (res.supported) {
      button.disabled = false;
      button.hidden = false;
      updateLabel();
    } else if (isXRPreview()) {
      // Desktop ?xrsim=1 preview has no headset: keep the launch button usable so
      // reviewers can open the preview. Do not overwrite a label a module already set.
      button.disabled = false;
      button.hidden = false;
      if (button.textContent === labelUnsupported) button.textContent = labelEnter;
    } else {
      button.disabled = true;
      button.textContent = labelUnsupported;
      if (hideWhenUnsupported) {
        button.hidden = true;
      }
    }
    return res;
  });

  function destroy() {
    if (typeof unsubscribe === "function") unsubscribe();
    if (previewTimer) clearInterval(previewTimer);
    if (typeof doc.removeEventListener === "function") doc.removeEventListener("click", onAnyClick, true);
    if (exitPill && exitPill.parentNode) exitPill.parentNode.removeChild(exitPill);
    button.removeEventListener("click", handleClick);
    if (button.parentNode) {
      button.parentNode.removeChild(button);
    }
  }

  return { button, ready, updateLabel, destroy, syncPreviewButtons };

}

/** True when a visible full-viewport fixed canvas (a running VR preview) covers the page. */
export function hasFullscreenPreviewCanvas(doc = globalThis.document) {
  if (!doc || typeof doc.querySelectorAll !== "function") return false;
  const view = doc.defaultView || globalThis;
  const vw = view.innerWidth || 0;
  const vh = view.innerHeight || 0;
  for (const c of Array.from(doc.querySelectorAll("canvas"))) {
    if (typeof c.getBoundingClientRect !== "function") continue;
    const cs = typeof view.getComputedStyle === "function" ? view.getComputedStyle(c) : null;
    if (cs && (cs.display === "none" || cs.visibility === "hidden" || cs.position !== "fixed")) continue;
    const r = c.getBoundingClientRect();
    if (r.width >= vw * 0.9 && r.height >= vh * 0.9 && r.width > 0) return true;
  }
  return false;
}

const EXIT_PREVIEW_STYLE = Object.freeze({
  background: "#2A1B18",
  border: "2px solid #D55E00",
  color: "#F4EFE6",
});

/** Restyle a module-owned Exit VR Preview control to the kit Exit VR alert tokens. */
function styleOwnedExit(el) {
  if (!el || !el.style) return;
  el.style.background = EXIT_PREVIEW_STYLE.background;
  el.style.border = EXIT_PREVIEW_STYLE.border;
  el.style.color = EXIT_PREVIEW_STYLE.color;
}

function makeExitPreviewPill(doc) {
  const pill = doc.createElement("button");
  pill.type = "button";
  pill.className = "vr-kit-exit-preview";
  pill.textContent = "Exit VR Preview";
  if (pill.style) {
    Object.assign(pill.style, {
      position: "fixed",
      top: "12px",
      right: "12px",
      zIndex: "10000",
      minHeight: "44px",
      padding: "8px 16px",
      borderRadius: "999px",
      background: "#2A1B18",
      border: "2px solid #D55E00",
      color: "#F4EFE6",
      font: "600 14px/1.2 Inter, system-ui, sans-serif",
      cursor: "pointer",
    });
  }
  pill.addEventListener("click", () => {
    const view = doc.defaultView || globalThis;
    if (view && view.location && typeof view.location.assign === "function") {
      const url = new URL(view.location.href);
      url.searchParams.delete("xrsim");
      view.location.assign(url.pathname + url.search + url.hash);
    }
  });
  return pill;
}

/**
 * Install the X-3 preview-button hider for modules that build their own launch button.
 * Safe to call more than once. Does nothing outside a browser or outside ?xrsim=1.
 */
export function installXRPreviewButtonHider(doc = globalThis.document) {
  if (!doc || typeof doc.querySelectorAll !== "function") return null;
  const view = doc.defaultView || globalThis;
  let sim = false;
  try {
    sim = new URLSearchParams(view.location.search).get("xrsim") === "1";
  } catch {
    sim = false;
  }
  if (!sim) return null;
  if (doc.__vrKitPreviewHider) return doc.__vrKitPreviewHider;

  let pill = null;
  const sync = () => {
    const all = Array.from(doc.querySelectorAll("button, a"));
    const ownedExits = all.filter((el) => el !== pill && /^\s*Exit VR Preview\s*$/i.test(el.textContent || ""));
    const exitOwned = ownedExits[0];
    if (!exitOwned && !hasFullscreenPreviewCanvas(doc)) return;
    for (const el of ownedExits) styleOwnedExit(el);
    for (const el of all) {
      if (el === pill) continue;
      const t = (el.textContent || "").trim();
      if (/exit/i.test(t)) continue;
      if (/^(VR Preview|Enter VR)\b/i.test(t) && el.style) el.style.display = "none";
    }
    if (!exitOwned && !pill && doc.body && typeof doc.body.appendChild === "function") {
      pill = makeExitPreviewPill(doc);
      doc.body.appendChild(pill);
    }
  };
  const onClick = () => setTimeout(sync, 0);
  if (typeof doc.addEventListener === "function") doc.addEventListener("click", onClick, true);
  let tries = 0;
  const timer = setInterval(() => {
    tries++;
    sync();
    if (tries > 40) clearInterval(timer);
  }, 250);
  sync();
  const handle = { sync, stop() { clearInterval(timer); if (typeof doc.removeEventListener === "function") doc.removeEventListener("click", onClick, true); } };
  doc.__vrKitPreviewHider = handle;
  return handle;
}

if (typeof document !== "undefined" && typeof window !== "undefined") {
  const boot = () => {
    try {
      installXRPreviewButtonHider(document);
    } catch {
      // Never break a module because of preview chrome.
    }
  };
  if (document.readyState === "loading" && typeof document.addEventListener === "function") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
}
