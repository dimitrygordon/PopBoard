// Adapter to PopBoard's shared Quest 3S VR kit (public/shared/vr-kit/).
// Re-exports all helpers cleanly so Coriolis VR works seamlessly with vr-kit.

export {
  OKABE_ITO,
  VR_HUD_PALETTE,
  isWebXRSupported,
  createVRSession,
  createVRButton,
  VRInput,
  createVRPanel,
  createVRComfort,
  SNAP_TURN_DEG,
} from "../../shared/vr-kit/index.js";
export { isReducedMotion } from "../../shared/vr-kit/comfort.js";

export const CW_VR_PALETTE = Object.freeze({
  bgHex: 0x060a14,
  panelBg: "#0B1124",
  panelBorder: "#2A3B5C",
  ivory: "#F3EAD6",
  ivoryHex: 0xf3ead6,
  muted: "#B8B2A6",
  cyan: "#56B4E9",
  cyanHex: 0x56b4e9,
  deepBlue: "#2B6CB0",
  deepBlueHex: 0x2b6cb0,
  amber: "#E69F00",
  amberHex: 0xe69f00,
  brass: "#E6B84C",
  brassHex: 0xe6b84c,
  violet: "#CC79A7",
  violetHex: 0xcc79a7,
  iceCyan: "#7CE8E0",
  iceCyanHex: 0x7ce8e0,
  darkInk: "#0B1130",
  slateHex: 0x162036,
  obsidian: "#060A14",
  ink: "#F3EAD6",
  inkMuted: "#B8B2A6",
});
