# PopBoard Shared VR Kit (`public/shared/vr-kit/`)

Zero-dependency vanilla ES module toolkit for Meta Quest 3S WebXR modules on PopBoard.
Pass vendored Three.js r170 (`../../vendor/three/three.module.min.js`) into the helpers so browser code uses PopBoard's local bundle and Node unit tests run without DOM or WebGL.

## Modules

- `palette.js`: Colorblind-safe Okabe-Ito tokens (`OKABE_ITO`, `VR_HUD_PALETTE`, numeric `*_HEX`) and WCAG 2.1 `contrastRatio` / `meetsAAA` helpers.
- `session.js`: `isWebXRSupported`, `createVRSession` (enforces `local-floor`, foveation `1`, and `onBuildRig()` strictly before `renderer.xr.setSession()`), and `createVRButton`.
- `input.js`: `VRInput` (compatible with `XRInput` conventions: laser rays, trigger and hand-pinch select, squeeze, thumbstick deadzone, B/Y edge detection, joint-sphere hands, raycaster hit-test).
- `panel.js`: `createVRPanel` world-space `CanvasTexture` panel enforcing Quest 3S legibility floors (`MIN_FONT_PX = 56`, `MIN_BUTTON_PX = 112`) with UV hit-testing.
- `comfort.js`: `createVRComfort` enforcing 30-degree snap turn with hysteresis/cooldown, zero smooth artificial yaw/pitch, fixed viewpoints, and `local-floor` height clamping.

## Quick Start (Track A / B / C)

```js
import * as THREE from "../../vendor/three/three.module.min.js";
import { createVRSession, createVRButton, VRInput, createVRPanel, createVRComfort } from "../../shared/vr-kit/index.js";

const rig = new THREE.Group();
scene.add(rig);
rig.add(camera);

const comfort = createVRComfort({ rig, viewpoints: [{ id: "desk", label: "Desk", position: [0, 0, 1.2], yawDeg: 0 }] });
const panel = createVRPanel({ THREE, title: "Orbit Lab", buttons: [{ id: "play", label: "Play" }, { id: "reset", label: "Reset" }] });
panel.render();
scene.add(panel.mesh);

let vrInput = null;
const vrSession = createVRSession({
  renderer,
  onBuildRig: () => {
    vrInput = new VRInput(THREE, renderer, rig, {
      onThumbstick: (i, axes) => { if (i === 1) comfort.processThumbstick(axes.x); },
      onSelectStart: (i, ray) => {
        const hit = vrInput.hitTest(ray, [panel.mesh])[0];
        const btn = hit && hit.uv ? panel.hitTestUV(hit.uv.x, hit.uv.y) : null;
        if (btn) console.log("Pressed:", btn.id);
      },
    });
  },
  onSessionEnd: () => { vrInput && vrInput.dispose(); vrInput = null; },
});
const { button } = createVRButton({ sessionController: vrSession });
document.body.appendChild(button);
```
