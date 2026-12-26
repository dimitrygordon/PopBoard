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
  bgHex: 0x0b1018,
  panelBg: "#131B26",
  panelBorder: "#33465E",
  btnIdle: "#1C2736",
  btnHover: "#243447",
  ivory: "#F4EFE6",
  ivoryHex: 0xf4efe6,
  muted: "#B9C4D4",
  cyan: "#56B4E9",
  cyanHex: 0x56b4e9,
  deepBlue: "#243447",
  deepBlueHex: 0x243447,
  amber: "#D55E00",
  amberHex: 0xd55e00,
  brass: "#E6A82E",
  brassHex: 0xe6a82e,
  activeBorder: "#F0E442",
  violet: "#CC79A7",
  violetHex: 0xcc79a7,
  iceCyan: "#56B4E9",
  iceCyanHex: 0x56b4e9,
  darkInk: "#0B1018",
  slateHex: 0x1c2736,
  obsidian: "#0B1018",
  ink: "#F4EFE6",
  inkMuted: "#B9C4D4",
});
