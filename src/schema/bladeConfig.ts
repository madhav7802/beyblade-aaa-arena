import { BladeBuild, SpecialMoveType, SpinDirection } from "@/types/game";
import {
  ENERGY_LAYERS,
  FORGE_DISCS,
  PERFORMANCE_TIPS,
  getDiscById,
  getLayerById,
  getTipById,
} from "@/data/partsCatalog";

export const NORMALIZED_STAT_BUDGET = 260;

export type BeastModelId =
  | "inferno-drake-beast"
  | "aegis-leviathan-beast"
  | "vortex-garuda-beast"
  | "chronos-prism-beast"
  | "raijin-fang-beast"
  | "eclipse-scythe-beast"
  | "vulcan-torq-beast";

export interface BladeColors {
  primary: string;
  secondary: string;
  emissive: string;
}

export interface NormalizedBladeStats {
  attack: number;
  defense: number;
  stamina: number;
  burstResistance: number;
}

export interface BladeBeastSpec {
  modelId: BeastModelId;
  displayName: string;
  specialType: SpecialMoveType;
  specialName: string;
  glbUrl: string;
  spinDirection: SpinDirection;
}

/** Canonical BladeConfig written by The Forge & Spirit Oracle and read by Battle. */
export interface BladeConfig {
  version: 1;
  id: string;
  name: string;
  source: "catalog" | "forge" | "oracle";
  ring: string;
  disk: string;
  tip: string;
  colours: BladeColors;
  stats: NormalizedBladeStats;
  beast: BladeBeastSpec;
  updatedAt: number;
}

interface BeastCatalogEntry {
  layerId: string;
  modelId: BeastModelId;
  displayName: string;
  glbUrl: string;
  keywords: string[];
}

export const BEAST_MODEL_CATALOG: BeastCatalogEntry[] = [
  {
    layerId: "inferno_drake",
    modelId: "inferno-drake-beast",
    displayName: "Samurai White Tiger / Inferno Drake",
    glbUrl: "/assets/models/inferno-drake-beast.glb",
    keywords: ["fire", "flame", "inferno", "drake", "dragon", "tiger", "katana", "crimson", "phoenix", "blaze", "vulcan"],
  },
  {
    layerId: "aegis_leviathan",
    modelId: "aegis-leviathan-beast",
    displayName: "Abyssal Volt Leviathan",
    glbUrl: "/assets/models/aegis-leviathan-beast.glb",
    keywords: ["water", "ocean", "sea", "leviathan", "duskward", "abyssal", "tidal", "aegis", "shield", "guardian", "bastion", "turtle", "ice", "frost", "hydro"],
  },
  {
    layerId: "vortex_garuda",
    modelId: "vortex-garuda-beast",
    displayName: "Cyber Sky-Lynx / Vortex Garuda",
    glbUrl: "/assets/models/vortex-garuda-beast.glb",
    keywords: ["wind", "air", "sky", "gale", "cyclone", "vortex", "garuda", "lynx", "hawk", "eagle", "falcon", "emerald", "tempest"],
  },
  {
    layerId: "chronos_valkyrie",
    modelId: "chronos-prism-beast",
    displayName: "Royal Crowned Lion / Chronos",
    glbUrl: "/assets/models/chronos-prism-beast.glb",
    keywords: ["gold", "royal", "lion", "king", "crown", "chronos", "prism", "star", "light", "solar", "sun", "balance", "time"],
  },
  {
    layerId: "raijin_fang",
    modelId: "raijin-fang-beast",
    displayName: "Ancient Bronze Minotaur / Raijin",
    glbUrl: "/assets/models/raijin-fang-beast.glb",
    keywords: ["thunder", "lightning", "volt", "storm", "raijin", "minotaur", "bull", "bronze", "earth", "titan", "hammer", "fang"],
  },
  {
    layerId: "eclipse_scythe",
    modelId: "eclipse-scythe-beast",
    displayName: "Silver Howling Wolf / Eclipse",
    glbUrl: "/assets/models/eclipse-scythe-beast.glb",
    keywords: ["wolf", "silver", "shadow", "dark", "void", "eclipse", "scythe", "moon", "night", "violet", "purple", "reaper"],
  },
  {
    layerId: "vulcan_torq",
    modelId: "vulcan-torq-beast",
    displayName: "Armoured Molten Beast / Vulcan Torq",
    glbUrl: "/assets/models/raijin-fang-beast.glb",
    keywords: ["vulcan", "torq", "molten", "forge", "foundry", "magma", "lava", "anvil", "eruption"],
  },
];

/** Normalises raw stats to an exact shared budget (260) so no custom blade is overpowered. */
export function normalizeBladeStats(
  raw: Partial<NormalizedBladeStats>,
  budget: number = NORMALIZED_STAT_BUDGET
): NormalizedBladeStats {
  const keys: Array<keyof NormalizedBladeStats> = [
    "attack",
    "defense",
    "stamina",
    "burstResistance",
  ];
  const minPerStat = 25;
  const maxPerStat = 95;
  const sanitized = keys.map((k) => Math.max(1, Number(raw[k] ?? 65) || 65));
  const rawSum = sanitized.reduce((acc, v) => acc + v, 0) || 1;

  // Scale to target budget with strict per-stat bounds
  const values = sanitized.map((v) =>
    Math.min(maxPerStat, Math.max(minPerStat, Math.round((v / rawSum) * budget)))
  );

  // Deterministically balance rounding remainder so exact sum === budget
  let diff = budget - values.reduce((acc, v) => acc + v, 0);
  let guard = 0;
  while (diff !== 0 && guard < 400) {
    guard++;
    for (let i = 0; i < keys.length && diff !== 0; i++) {
      if (diff > 0 && values[i] < maxPerStat) {
        values[i] += 1;
        diff -= 1;
      } else if (diff < 0 && values[i] > minPerStat) {
        values[i] -= 1;
        diff += 1;
      }
    }
  }

  return {
    attack: values[0],
    defense: values[1],
    stamina: values[2],
    burstResistance: values[3],
  };
}

/** Resolves any text prompt / beast concept to the closest existing GLB beast, special, and default layer. */
export function resolveClosestBeast(
  concept: string,
  fallbackLayerId = "inferno_drake"
): {
  layerId: string;
  beast: Omit<BladeBeastSpec, "spinDirection">;
  colours: BladeColors;
} {
  const lower = concept.trim().toLowerCase();
  let bestEntry: BeastCatalogEntry | undefined;
  let bestScore = 0;

  if (lower.length > 0) {
    for (const entry of BEAST_MODEL_CATALOG) {
      let score = 0;
      for (const kw of entry.keywords) {
        if (lower.includes(kw)) score += 2;
      }
      if (lower.includes(entry.layerId)) score += 4;
      if (score > bestScore) {
        bestScore = score;
        bestEntry = entry;
      }
    }
  }

  const chosenEntry =
    bestEntry ??
    BEAST_MODEL_CATALOG.find((e) => e.layerId === fallbackLayerId) ??
    BEAST_MODEL_CATALOG[0];
  const layer = getLayerById(chosenEntry.layerId);

  return {
    layerId: layer.id,
    beast: {
      modelId: chosenEntry.modelId,
      displayName: chosenEntry.displayName,
      specialType: layer.specialType,
      specialName: layer.specialName,
      glbUrl: chosenEntry.glbUrl,
    },
    colours: {
      primary: layer.primaryColor,
      secondary: layer.secondaryColor,
      emissive: layer.emissiveColor,
    },
  };
}

export function createBladeConfig(input: {
  id?: string;
  name: string;
  source?: BladeConfig["source"];
  ring: string;
  disk: string;
  tip: string;
  colours?: Partial<BladeColors>;
  stats?: Partial<NormalizedBladeStats>;
  beastConcept?: string;
  spinDirection?: SpinDirection;
}): BladeConfig {
  const validLayer = ENERGY_LAYERS.find((l) => l.id === input.ring) ?? getLayerById(input.ring);
  const validDisc = FORGE_DISCS.find((d) => d.id === input.disk) ?? getDiscById(input.disk);
  const validTip = PERFORMANCE_TIPS.find((t) => t.id === input.tip) ?? getTipById(input.tip);

  const beastResolved = resolveClosestBeast(input.beastConcept ?? validLayer.id, validLayer.id);
  const normalizedStats = normalizeBladeStats(
    input.stats ?? {
      attack: validLayer.attackPower,
      defense: validLayer.defensePower,
      stamina: validLayer.staminaRating,
      burstResistance: validLayer.burstResistance,
    }
  );

  return {
    version: 1,
    id: input.id ?? `blade_${validLayer.id}_${validDisc.id}`,
    name: input.name.trim() || validLayer.name,
    source: input.source ?? "catalog",
    ring: validLayer.id,
    disk: validDisc.id,
    tip: validTip.id,
    colours: {
      primary: input.colours?.primary ?? validLayer.primaryColor,
      secondary: input.colours?.secondary ?? validLayer.secondaryColor,
      emissive: input.colours?.emissive ?? validLayer.emissiveColor,
    },
    stats: normalizedStats,
    beast: {
      ...beastResolved.beast,
      spinDirection: input.spinDirection ?? "cw",
    },
    updatedAt: Date.now(),
  };
}

/** Adapter: Battle & Garage consume BladeConfig via BladeBuild without modifying physics or VFX. */
export function bladeConfigToBuild(config: BladeConfig): BladeBuild {
  const layer = getLayerById(config.ring);
  const disc = getDiscById(config.disk);
  const tip = getTipById(config.tip);
  const useCustom = config.source === "forge" || config.source === "oracle";
  return {
    name: config.name,
    layerId: layer.id,
    discId: disc.id,
    tipId: tip.id,
    spinDirection: config.beast.spinDirection,
    ...(useCustom
      ? {
          customColours: { ...config.colours },
          customStats: { ...config.stats },
        }
      : {}),
  };
}

/** Adapter: Upgrades an existing BladeBuild (including legacy saves) into canonical BladeConfig. */
export function buildToBladeConfig(
  build: BladeBuild,
  source: BladeConfig["source"] = "catalog"
): BladeConfig {
  return createBladeConfig({
    name: build.name,
    source,
    ring: build.layerId,
    disk: build.discId,
    tip: build.tipId,
    colours: build.customColours,
    stats: build.customStats,
    spinDirection: build.spinDirection,
  });
}
