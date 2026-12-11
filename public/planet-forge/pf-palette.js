// Leo's Colorful Space-Age Bitmap palette, mirrored from art/palette.json (Leo's source of truth for art colors).
// Art only: no physics here. OBAFGKM star tints live in pf-config.js (STAR_CLASSES) so Tesla's values stay in one file;
// tests/planet-forge.test.mjs checks that art/palette.json and pf-config.js agree on the tints and that this mirror matches the JSON.
export const PALETTE = {
 "ui": {
  "void": "#050A14",
  "void_black": "#000000",
  "panel": "#0B1220",
  "panel_hi": "#101D33",
  "hairline": "#1B2C47",
  "hairline_hi": "#7D93B8",
  "text": "#F4F6FA",
  "text_2": "#A9BEDD",
  "gold": "#FFD166",
  "gold_hi": "#FFE08A",
  "cyan": "#4DE3FF",
  "orange": "#FF9F43",
  "pink": "#FF5D8F",
  "success": "#7DEAFF",
  "outline": "#010208"
 },
 "star_corona_ramps": {
  "O": [
   "#1A2470",
   "#3549C8",
   "#6B84FF",
   "#9BB0FF",
   "#E4EAFF"
  ],
  "B": [
   "#1E2A66",
   "#3C54B8",
   "#7890E8",
   "#AABFFF",
   "#EAF0FF"
  ],
  "A": [
   "#232C66",
   "#4C5FB0",
   "#8FA6E8",
   "#CAD7FF",
   "#F4F7FF"
  ],
  "F": [
   "#2A2E5A",
   "#6A6E9A",
   "#B8B8D8",
   "#F8F7FF",
   "#FFFFFF"
  ],
  "G": [
   "#4A2A20",
   "#A07058",
   "#E8C4A8",
   "#FFF4EA",
   "#FFFFFF"
  ],
  "K": [
   "#4A1A0C",
   "#A8441C",
   "#F08A3C",
   "#FFD2A1",
   "#FFF4E8"
  ],
  "M": [
   "#3A0C10",
   "#8C2218",
   "#E0642A",
   "#FFCC6F",
   "#FFEBB8"
  ]
 },
 "star_radius_feel_px": {
  "O": 18,
  "B": 12,
  "A": 8,
  "F": 7,
  "G": 6,
  "K": 5,
  "M": 4
 },
 "student_presets": {
  "electric_blue": [
   "#0A0F4A",
   "#1630B8",
   "#2F6BFF",
   "#5FB0FF",
   "#B8E6FF"
  ],
  "magenta": [
   "#2E0630",
   "#7A0F6E",
   "#D11FA8",
   "#FF5DD8",
   "#FFC2F2"
  ],
  "teal": [
   "#022A2C",
   "#05665E",
   "#0FB39A",
   "#3DF0C8",
   "#B8FFEA"
  ],
  "violet": [
   "#160A3A",
   "#3B1A8C",
   "#7340E0",
   "#A77DFF",
   "#E0CCFF"
  ],
  "orange": [
   "#3A0E04",
   "#9A300A",
   "#F06A14",
   "#FFA040",
   "#FFE0A8"
  ],
  "lime": [
   "#14290A",
   "#2F6610",
   "#5FB81A",
   "#A8F03C",
   "#EAFFB0"
  ],
  "coral": [
   "#2A0E2E",
   "#6A1E48",
   "#C23B5E",
   "#F27560",
   "#FFC2A0"
  ],
  "crimson": [
   "#200408",
   "#5C0A14",
   "#B81E2A",
   "#FF5A4A",
   "#FFB8A0"
  ]
 },
 "style_ramps": {
  "rocky": [
   "#2A0E2E",
   "#6A1E48",
   "#C23B5E",
   "#F27560",
   "#FFC2A0"
  ],
  "gaseous": [
   "#160A3A",
   "#3B1A8C",
   "#7340E0",
   "#A77DFF",
   "#E0CCFF"
  ],
  "icy": [
   "#0C2440",
   "#1F5C8C",
   "#4DB4E0",
   "#A6ECF8",
   "#F2FFFF"
  ],
  "oceanic": [
   "#041638",
   "#0A3A8C",
   "#1A70E8",
   "#40B4FF",
   "#A8E8FF"
  ],
  "volcanic": [
   "#0C0610",
   "#1E1020",
   "#33182E",
   "#4E2440",
   "#6E3656"
  ],
  "mixed": [
   "#022A2C",
   "#05665E",
   "#0FB39A",
   "#3DF0C8",
   "#B8FFEA"
  ]
 },
 "style_accents": {
  "rocky": [
   "#3A1626",
   "#5C2A3A"
  ],
  "gaseous": [
   "#3A0E04",
   "#9A300A",
   "#F06A14",
   "#FFA040",
   "#FFE0A8"
  ],
  "icy": [
   "#1E6AA8",
   "#2C86C8"
  ],
  "oceanic": [
   "#0E7A4A",
   "#2BD98B",
   "#F4F6FA"
  ],
  "volcanic": [
   "#B8220C",
   "#FF5A1F",
   "#FFB020",
   "#FFE66B"
  ],
  "mixed": [
   "#2E0630",
   "#7A0F6E",
   "#D11FA8",
   "#FF5DD8",
   "#FFC2F2"
  ]
 },
 "style_glow": {
  "rocky": "#FF9F7A",
  "gaseous": "#C77DFF",
  "icy": "#9FF0FF",
  "oceanic": "#5FC8FF",
  "volcanic": "#FF7A2A",
  "mixed": "#7CF0C0"
 },
 "ring_ramp": [
  "#2A1A4A",
  "#6A4AB0",
  "#E8A860",
  "#FFE0A8"
 ],
 "step_bar": [
  "#1A5A88",
  "#2C86C8",
  "#4DE3FF",
  "#7DEAFF",
  "#B8F0C8",
  "#FFE08A",
  "#FFD166",
  "#FF9F43"
 ],
 "mode_colors": {
  "FREE BUILD": "#7CF0A0",
  "TARGET CHALLENGE": "#FFD166",
  "ALTITUDE MODE": "#4DE3FF",
  "STYLE ONLY": "#C79BFF"
 },
 "stamp_colors": {
  "TARGET HIT": "#FFD166",
  "FREE BUILD": "#7CF0A0",
  "EXTREME STATE": "#FF9F43"
 },
 "black_hole_disk": [
  "#2A0A3A",
  "#6A1A8A",
  "#B02A4A",
  "#E8501C",
  "#FF8A1E",
  "#FFC23A",
  "#FFE89A",
  "#FFFFFF"
 ],
 "black_hole_accents": {
  "photon_ring": "#FFF6D8",
  "doppler_speckle": "#4DE3FF",
  "jet": [
   "#FFFFFF",
   "#7DEAFF",
   "#A77DFF"
  ]
 },
 "bayer_8x8": [
  [
   0,
   32,
   8,
   40,
   2,
   34,
   10,
   42
  ],
  [
   48,
   16,
   56,
   24,
   50,
   18,
   58,
   26
  ],
  [
   12,
   44,
   4,
   36,
   14,
   46,
   6,
   38
  ],
  [
   60,
   28,
   52,
   20,
   62,
   30,
   54,
   22
  ],
  [
   3,
   35,
   11,
   43,
   1,
   33,
   9,
   41
  ],
  [
   51,
   19,
   59,
   27,
   49,
   17,
   57,
   25
  ],
  [
   15,
   47,
   7,
   39,
   13,
   45,
   5,
   37
  ],
  [
   63,
   31,
   55,
   23,
   61,
   29,
   53,
   21
  ]
 ],
 "thermal_tint_ramp_13_2": {
  "source": "Tesla, PopBoard/docs/planet-forge-science.md Section 13.2 (locked 2026-12-11)",
  "stops": [
   {
    "T_K": 40,
    "tint": "#6FA0FF",
    "alpha": 0.45
   },
   {
    "T_K": 100,
    "tint": "#8DB8FF",
    "alpha": 0.4
   },
   {
    "T_K": 200,
    "tint": "#BFDCFF",
    "alpha": 0.22
   },
   {
    "T_K": 250,
    "tint": null,
    "alpha": 0
   },
   {
    "T_K": 320,
    "tint": null,
    "alpha": 0
   },
   {
    "T_K": 400,
    "tint": "#FFD27A",
    "alpha": 0.18
   },
   {
    "T_K": 700,
    "tint": "#FF9A3C",
    "alpha": 0.32
   },
   {
    "T_K": 1300,
    "tint": "#FF5A1F",
    "alpha": 0.45
   },
   {
    "T_K": 2000,
    "tint": "#FF3B1A",
    "alpha": 0.55
   }
  ],
  "neutral_band_K": [
   250,
   320
  ],
  "use": "Draw over the planet disk only (not stars, remnants, brown dwarfs or Fluff). T = T_surf for SOLID worlds, T_eq for ENVELOPE worlds. Linear blend between stops",
  "pixel_art_rule": "In sprites a blend is a Bayer dither of the two neighbouring stop hexes and alpha is Bayer coverage, so only the exact stop colors appear"
 },
 "section13_ramps": {
  "dusty_ring_tint": "#A89880",
  "dusty_ring": [
   "#2A241C",
   "#4E4434",
   "#7A6C58",
   "#A89880",
   "#C8B898"
  ],
  "dusty_ring_clumps": [
   "#8A5A2A",
   "#D8A05A",
   "#F0C878"
  ],
  "atmosphere_escape": [
   "#1F5C8C",
   "#4DB4E0",
   "#A6ECF8",
   "#F2FFFF"
  ],
  "comet_ion_tail": [
   "#16308C",
   "#2F6BFF",
   "#4DE3FF",
   "#B8F4FF"
  ],
  "comet_dust_tail": [
   "#6E5A2E",
   "#C8A060",
   "#FFE0A8",
   "#FFF6D8"
  ],
  "hot_gas_outflow": [
   "#2E0630",
   "#7A0F6E",
   "#D11FA8",
   "#FF3B1A",
   "#FF9A3C",
   "#FFD27A",
   "#FFF4D0"
  ],
  "lava": [
   "#B8220C",
   "#FF5A1F",
   "#FFB020",
   "#FFE66B"
  ],
  "lava_crust": [
   "#2A0A06",
   "#5C1408",
   "#8A2410"
  ],
  "collapse_6a": [
   "#FFE08A",
   "#FFD166",
   "#FF9F43",
   "#FF5A4A",
   "#B81E2A"
  ],
  "rebound_6b_cyan": [
   "#E4FFFF",
   "#7DEAFF",
   "#4DE3FF",
   "#1F7AA8"
  ],
  "rebound_6b_amber": [
   "#FFF4D0",
   "#FFD166",
   "#FFA040",
   "#C25A12"
  ],
  "fluff_core": [
   "#160A3A",
   "#3B1A8C",
   "#7340E0",
   "#A77DFF",
   "#E0CCFF"
  ],
  "fluff_rim": [
   "#1F5C8C",
   "#4DB4E0",
   "#4DE3FF",
   "#B8FFEA"
  ]
 }
};
