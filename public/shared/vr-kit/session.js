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
  onError = null,
} = {}) {
  if (!renderer || !renderer.xr) {
    throw new Error("createVRSession requires a Three.js renderer with an xr manager");
  }

  let activeSession = null;
  let endHandler = null;
  let endedFlag = false;

  function cleanupSession(session) {
    if (endedFlag) return;
    endedFlag = true;
    if (session && endHandler && typeof session.removeEventListener === "function") {
      session.removeEventListener("end", endHandler);
    }
    activeSession = null;
    endHandler = null;
    if (typeof onSessionEnd === "function") {
      onSessionEnd(session);
    }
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
      if (typeof session.addEventListener === "function") {
        session.addEventListener("end", endHandler);
      }

      await renderer.xr.setSession(session);
      activeSession = session;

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

  async function dispose() {
    await exitVR();
  }

  return { enterVR, exitVR, isActive, getSession, dispose };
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

  function updateLabel() {
    button.textContent = sessionController.isActive() ? labelExit : labelEnter;
  }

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

  const ready = isWebXRSupported(nav, mode).then((res) => {
    if (res.supported) {
      button.disabled = false;
      button.hidden = false;
      updateLabel();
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
    button.removeEventListener("click", handleClick);
    if (button.parentNode) {
      button.parentNode.removeChild(button);
    }
  }

  return { button, ready, updateLabel, destroy };
}
