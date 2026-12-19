// Rock catalog, textures, minerals, SiO2 ranges, Indiana notes, Okabe-Ito keys. No DOM.

export const OKABE = Object.freeze({
  igneous: "#E6B84C",
  sedimentary: "#56B4E9",
  metamorphic: "#CC79A7",
  magma: "#E69F00",
  cement: "#56B4E9",
  check: "#56B4E9",
  warn: "#E69F00",
  quartz: "#F4EFE6",
  feldspar: "#C9D3DF",
  mica: "#56B4E9",
  maficMineral: "#334155",
});

export const ICONS = Object.freeze({
  igneous: "triangle",
  sedimentary: "stacked-layers",
  metamorphic: "wavy-foliation",
  magma: "flame-outline",
});

export const MINERAL_SHAPES = Object.freeze({
  quartz: { color: OKABE.quartz, shape: "hexagon", pattern: "plain", label: "Quartz" },
  feldspar: { color: OKABE.feldspar, shape: "rectangle", pattern: "stipple", label: "Feldspar" },
  mica: { color: OKABE.mica, shape: "thin-plate", pattern: "lines", label: "Mica" },
  amphibole: { color: OKABE.maficMineral, shape: "elongated", pattern: "hatch", label: "Amphibole or pyroxene" },
});

export const SIO2 = Object.freeze({
  felsic: "more than about 63% SiO2",
  intermediate: "about 52 to 63% SiO2",
  mafic: "about 45 to 52% SiO2",
});

export const INDIANA_FIELD_CARD =
  "South-central and southern Indiana are famous for Middle Mississippian Salem and St. Louis limestones and karst caves and sinkholes (such as the Mitchell Plateau). Closer to home in Dubois County and the Patoka River valley, the bedrock is mostly younger Pennsylvanian shale and sandstone (Raccoon Creek Group) overlying Upper Mississippian shale, sandstone, and limestone along the Mississippian-Pennsylvanian unconformity.";

export const SALEM_AGE = "about 330 to 340 million years old, Middle Mississippian";

export const SALEM_NOTE =
  "Salem Limestone is a fossil-fragment grainstone rich in crinoids, bryozoans, and foraminifers deposited in a warm, shallow tropical sea.";

export const MARBLE_MELT_NOTE =
  "Pure calcite in marble does not melt cleanly like granite. It thermally decomposes, or it needs water or a silicate flux, before a melt can form.";

export const INTERMEDIATE_GLASS_NOTE =
  "Intermediate glass is rare. Most intermediate lava cools to andesite with tiny crystals.";

export const PUMICE_NOTE = "Pumice is vesicular, light, and can float on water.";
export const SCORIA_NOTE = "Scoria is vesicular, dark, denser than pumice, and sinks.";

const IGNEOUS = {
  felsic: {
    deep: { id: "granite", name: "Granite", texture: "phaneritic", family: "igneous" },
    shallow: { id: "granite-porphyry", name: "Granite Porphyry", texture: "porphyritic", family: "igneous" },
    volcanic: { id: "rhyolite", name: "Rhyolite", texture: "aphanitic", family: "igneous" },
    quench: { id: "obsidian", name: "Obsidian", texture: "glassy", family: "igneous" },
    gas: { id: "pumice", name: "Pumice", texture: "vesicular", family: "igneous", note: PUMICE_NOTE },
  },
  intermediate: {
    deep: { id: "diorite", name: "Diorite", texture: "phaneritic", family: "igneous" },
    shallow: { id: "diorite-porphyry", name: "Diorite Porphyry", texture: "porphyritic", family: "igneous" },
    volcanic: { id: "andesite", name: "Andesite", texture: "aphanitic", family: "igneous" },
    quench: { id: "obsidian", name: "Obsidian", texture: "glassy", family: "igneous", note: INTERMEDIATE_GLASS_NOTE },
    gas: { id: "pumice", name: "Pumice", texture: "vesicular", family: "igneous", note: PUMICE_NOTE },
  },
  mafic: {
    deep: { id: "gabbro", name: "Gabbro", texture: "phaneritic", family: "igneous" },
    shallow: { id: "gabbro-porphyry", name: "Gabbro Porphyry", texture: "porphyritic", family: "igneous" },
    volcanic: { id: "basalt", name: "Basalt", texture: "aphanitic", family: "igneous" },
    quench: { id: "basaltic-glass", name: "Basaltic Glass", texture: "glassy", family: "igneous" },
    gas: { id: "scoria", name: "Scoria", texture: "vesicular", family: "igneous", note: SCORIA_NOTE },
  },
};

export const SEDIMENTS = Object.freeze({
  sand: {
    id: "sand",
    name: "Quartz sand",
    grain: "0.0625 to 2 mm",
    porosityFrom: 0.40,
    porosityTo: 0.25,
    rockId: "sandstone",
  },
  mud: {
    id: "mud",
    name: "Clay and silt",
    grain: "less than 0.0625 mm",
    porosityFrom: 0.70,
    porosityTo: 0.18,
    rockId: "shale",
    fissile: true,
  },
  lime: {
    id: "lime",
    name: "Calcite mud, shells, and skeletal fragments",
    grain: "skeletal fragments",
    porosityFrom: 0.50,
    porosityTo: 0.15,
    rockId: "limestone",
  },
});

export const ROCKS = Object.freeze({
  granite: { id: "granite", name: "Granite", family: "igneous", composition: "felsic", minerals: ["quartz", "feldspar", "mica"], sio2: SIO2.felsic },
  "granite-porphyry": { id: "granite-porphyry", name: "Granite Porphyry", family: "igneous", composition: "felsic", minerals: ["quartz", "feldspar", "mica"] },
  rhyolite: { id: "rhyolite", name: "Rhyolite", family: "igneous", composition: "felsic", minerals: ["quartz", "feldspar"] },
  obsidian: { id: "obsidian", name: "Obsidian", family: "igneous", composition: "felsic", minerals: [] },
  pumice: { id: "pumice", name: "Pumice", family: "igneous", composition: "felsic", minerals: [], note: PUMICE_NOTE, texture: "vesicular" },
  diorite: { id: "diorite", name: "Diorite", family: "igneous", composition: "intermediate", minerals: ["feldspar", "amphibole"] },
  "diorite-porphyry": { id: "diorite-porphyry", name: "Diorite Porphyry", family: "igneous", composition: "intermediate", minerals: ["feldspar", "amphibole"] },
  andesite: { id: "andesite", name: "Andesite", family: "igneous", composition: "intermediate", minerals: ["feldspar", "amphibole"] },
  gabbro: { id: "gabbro", name: "Gabbro", family: "igneous", composition: "mafic", minerals: ["feldspar", "amphibole"] },
  "gabbro-porphyry": { id: "gabbro-porphyry", name: "Gabbro Porphyry", family: "igneous", composition: "mafic", minerals: ["feldspar", "amphibole"] },
  basalt: { id: "basalt", name: "Basalt", family: "igneous", composition: "mafic", minerals: ["feldspar", "amphibole"] },
  "basaltic-glass": { id: "basaltic-glass", name: "Basaltic Glass", family: "igneous", composition: "mafic", minerals: [] },
  scoria: { id: "scoria", name: "Scoria", family: "igneous", composition: "mafic", minerals: [], note: SCORIA_NOTE, texture: "vesicular" },
  sandstone: { id: "sandstone", name: "Sandstone", family: "sedimentary", minerals: ["quartz"], grain: "0.0625 to 2 mm" },
  shale: { id: "shale", name: "Shale", family: "sedimentary", minerals: ["mica"], grain: "less than 0.0625 mm", fissile: true },
  limestone: { id: "limestone", name: "Limestone", family: "sedimentary", minerals: [], fossils: true, acid: true },
  slate: { id: "slate", name: "Slate", family: "metamorphic", parent: "shale", grade: "low", foliated: true, texture: "slaty cleavage" },
  phyllite: { id: "phyllite", name: "Phyllite", family: "metamorphic", parent: "shale", grade: "low-medium", foliated: true, texture: "silky sheen" },
  schist: { id: "schist", name: "Schist", family: "metamorphic", parent: "shale", grade: "medium", foliated: true, texture: "visible mica, wavy foliation" },
  gneiss: { id: "gneiss", name: "Gneiss", family: "metamorphic", parent: "shale", grade: "high", foliated: true, texture: "light and dark bands" },
  hornfels: { id: "hornfels", name: "Hornfels", family: "metamorphic", parent: "shale", grade: "contact", foliated: false, texture: "fine, hard, non-foliated" },
  marble: { id: "marble", name: "Marble", family: "metamorphic", parent: "limestone", grade: "all", foliated: false, texture: "recrystallized calcite" },
  quartzite: { id: "quartzite", name: "Quartzite", family: "metamorphic", parent: "sandstone", grade: "all", foliated: false, texture: "fused quartz grains" },
  "granitic-gneiss": { id: "granitic-gneiss", name: "Granitic Gneiss", family: "metamorphic", parent: "granite", grade: "high", foliated: true, texture: "banded" },
  greenschist: { id: "greenschist", name: "Greenschist", family: "metamorphic", parent: "basalt", grade: "low", foliated: true, texture: "green minerals, foliated" },
  amphibolite: { id: "amphibolite", name: "Amphibolite", family: "metamorphic", parent: "basalt", grade: "medium", foliated: true, texture: "amphibole and plagioclase" },
  "intermediate-gneiss": { id: "intermediate-gneiss", name: "Intermediate Gneiss", family: "metamorphic", parent: "diorite", grade: "high", foliated: true, texture: "banded intermediate gneiss" },
  migmatite: { id: "migmatite", name: "Migmatite", family: "metamorphic", parent: "gneiss", grade: "partial", foliated: true, texture: "mixed metamorphic rock and melt seams" },
});

export const MAFIC_PARENTS = Object.freeze(["basalt", "gabbro", "gabbro-porphyry", "basaltic-glass", "scoria", "greenschist", "amphibolite"]);
export const INTERMEDIATE_PARENTS = Object.freeze(["diorite", "diorite-porphyry", "andesite", "intermediate-gneiss"]);
export const FELSIC_PARENTS = Object.freeze(["granite", "granite-porphyry", "rhyolite", "obsidian", "pumice", "granitic-gneiss"]);
export const MAFIC_META_NOTE =
  "Basalt and gabbro change into greenschist, then amphibolite, as metamorphic grade rises. Granite can become granitic gneiss.";

export function classifyIgneous({ composition = "felsic", cooling = "deep", gas = false } = {}) {
  const row = IGNEOUS[composition] || IGNEOUS.felsic;
  if (gas && (cooling === "volcanic" || cooling === "quench" || cooling === "fast")) {
    return { ...row.gas, composition, cooling, gas: true, sio2: SIO2[composition] || SIO2.felsic };
  }
  const key = cooling === "quench" ? "quench" : cooling === "volcanic" ? "volcanic" : cooling === "shallow" ? "shallow" : "deep";
  return { ...row[key], composition, cooling: key, gas: false, sio2: SIO2[composition] || SIO2.felsic };
}

export function lithifySediment(sedimentId) {
  const sed = SEDIMENTS[sedimentId] || SEDIMENTS.sand;
  return { ...ROCKS[sed.rockId], sediment: sed };
}

export function metamorphoseRock(rockId, field) {
  const rock = ROCKS[rockId];
  if (!rock) return null;
  const contact = field === "CONTACT (LOW P, HIGH T)";
  const low = field === "LOW GRADE";
  const medium = field === "MEDIUM GRADE";
  const high = field === "HIGH GRADE" || field === "PARTIAL MELT";

  if (rockId === "limestone" || rockId === "marble") {
    return { ...ROCKS.marble, note: "Marble is non-foliated recrystallized calcite across metamorphic grades." };
  }
  if (rockId === "sandstone" || rockId === "quartzite") {
    return { ...ROCKS.quartzite };
  }
  if (contact && (rockId === "phyllite" || rockId === "schist" || rockId === "gneiss" || rockId === "shale" || rockId === "slate" || rockId === "hornfels")) {
    return { ...ROCKS.hornfels };
  }
  if (MAFIC_PARENTS.includes(rockId) || rock.composition === "mafic") {
    if (low || contact) return { ...ROCKS.greenschist, note: MAFIC_META_NOTE };
    return { ...ROCKS.amphibolite, note: MAFIC_META_NOTE };
  }
  if (INTERMEDIATE_PARENTS.includes(rockId) || rock.composition === "intermediate") {
    if (low || contact) return { ...ROCKS.greenschist, note: MAFIC_META_NOTE };
    if (medium) return { ...ROCKS.amphibolite, note: MAFIC_META_NOTE };
    return { ...ROCKS["intermediate-gneiss"], note: "High-grade intermediate rock can become intermediate gneiss or amphibolite." };
  }
  if (FELSIC_PARENTS.includes(rockId) || rock.composition === "felsic") {
    if (high) return { ...ROCKS["granitic-gneiss"], note: MAFIC_META_NOTE };
    if (medium || low || contact) return { ...ROCKS["granitic-gneiss"], note: "Granite records high-grade banding most clearly as granitic gneiss." };
  }
  if (rockId === "shale" || rockId === "slate" || rockId === "phyllite" || rockId === "schist" || rockId === "gneiss" || rockId === "hornfels") {
    if (high) return { ...ROCKS.gneiss };
    if (medium) return { ...ROCKS.schist, note: "Phyllite is the transitional silky-sheen stage between slate and schist." };
    return { ...ROCKS.slate };
  }
  if (rock.family === "metamorphic") {
    if (rockId === "marble" || rockId === "quartzite") return { ...rock };
    if (high) return { ...ROCKS.gneiss };
    if (medium) return { ...ROCKS.schist };
    return { ...ROCKS.slate };
  }
  return { ...ROCKS.schist };
}

export function sedimentFromRock(rockId) {
  if (rockId === "limestone" || rockId === "marble") return "lime";
  if (rockId === "shale" || rockId === "slate" || rockId === "phyllite" || rockId === "schist") return "mud";
  return "sand";
}

export function familyOfNode(node) {
  if (node === "Magma") return "magma";
  if (node === "Igneous") return "igneous";
  if (node === "Sedimentary") return "sedimentary";
  if (node === "Metamorphic") return "metamorphic";
  return "sediment";
}

export function rockById(id) {
  return ROCKS[id] || null;
}
