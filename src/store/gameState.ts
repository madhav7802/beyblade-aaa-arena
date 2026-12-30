import { CareerSaveData, ControlSettings, UpgradeLevels } from "@/types/game";
import { getUpgradeCost } from "@/data/partsCatalog";
import { DEFAULT_CONTROL_SETTINGS, normalizeControlSettings } from "@/engine/inputLayer";
import {
  BladeConfig,
  bladeConfigToBuild,
  buildToBladeConfig,
  createBladeConfig,
} from "@/schema/bladeConfig";

const STORAGE_KEY = "hyper_blade_zero_save_v1";
const CONTROLS_STORAGE_KEY = "hyper_blade_controls_v1";

export function loadControlSettings(): ControlSettings {
  try {
    const raw = localStorage.getItem(CONTROLS_STORAGE_KEY);
    if (raw) return normalizeControlSettings(JSON.parse(raw));
    const saveRaw = localStorage.getItem(STORAGE_KEY);
    if (saveRaw) {
      const parsed = JSON.parse(saveRaw) as Partial<CareerSaveData>;
      if (parsed.controls) return normalizeControlSettings(parsed.controls);
    }
  } catch {}
  return normalizeControlSettings(DEFAULT_CONTROL_SETTINGS);
}

export function saveControlSettings(settings: ControlSettings): ControlSettings {
  const normalized = normalizeControlSettings(settings);
  try {
    localStorage.setItem(CONTROLS_STORAGE_KEY, JSON.stringify(normalized));
    const saveRaw = localStorage.getItem(STORAGE_KEY);
    if (saveRaw) {
      const parsed = JSON.parse(saveRaw) as CareerSaveData;
      parsed.controls = normalized;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    }
  } catch {}
  return normalized;
}

export const INITIAL_SAVE_DATA: CareerSaveData = {
  coins: 450,
  xp: 0,
  level: 1,
  unlockedLayerIds: ["inferno_drake", "aegis_leviathan", "vortex_garuda", "chronos_valkyrie", "vulcan_torq"],
  unlockedDiscIds: ["core_00", "outer_omega", "aero_blitz"],
  unlockedTipIds: ["tip_xtreme_rubber", "tip_wide_defense", "tip_bearing_sharp", "tip_semi_flat"],
  upgrades: {
    attackLevel: 0,
    defenseLevel: 0,
    staminaLevel: 0,
    burstLockLevel: 0,
    awakeningLevel: 0,
  },
  p1Build: {
    name: "Inferno Drake X",
    layerId: "inferno_drake",
    discId: "aero_blitz",
    tipId: "tip_xtreme_rubber",
    spinDirection: "cw",
  },
  p2Build: {
    name: "Aegis Leviathan Guard",
    layerId: "aegis_leviathan",
    discId: "core_00",
    tipId: "tip_wide_defense",
    spinDirection: "cw",
  },
  defeatedCareerIds: [],
  stats: {
    wins: 0,
    losses: 0,
    burstFinishes: 0,
    ringOuts: 0,
    spinFinishes: 0,
    tournamentTitles: 0,
  },
  audio: {
    sfxEnabled: true,
    bgmEnabled: true,
    volume: 0.55,
  },
};

export function loadSaveData(): CareerSaveData {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        ...INITIAL_SAVE_DATA,
        activeBladeConfig: buildToBladeConfig(INITIAL_SAVE_DATA.p1Build, "catalog"),
      };
    }
    const parsed = JSON.parse(raw) as Partial<CareerSaveData>;
    const mergedP1 = { ...INITIAL_SAVE_DATA.p1Build, ...(parsed.p1Build ?? {}) };
    const hydratedConfig = parsed.activeBladeConfig
      ? createBladeConfig({
          id: parsed.activeBladeConfig.id,
          name: parsed.activeBladeConfig.name,
          source: parsed.activeBladeConfig.source,
          ring: parsed.activeBladeConfig.ring,
          disk: parsed.activeBladeConfig.disk,
          tip: parsed.activeBladeConfig.tip,
          colours: parsed.activeBladeConfig.colours,
          stats: parsed.activeBladeConfig.stats,
          beastConcept: parsed.activeBladeConfig.beast?.modelId ?? parsed.activeBladeConfig.ring,
          spinDirection: parsed.activeBladeConfig.beast?.spinDirection ?? mergedP1.spinDirection,
        })
      : buildToBladeConfig(mergedP1, "catalog");

    return {
      ...INITIAL_SAVE_DATA,
      ...parsed,
      unlockedLayerIds: Array.from(
        new Set([...(parsed.unlockedLayerIds ?? INITIAL_SAVE_DATA.unlockedLayerIds), "vulcan_torq"])
      ),
      upgrades: { ...INITIAL_SAVE_DATA.upgrades, ...(parsed.upgrades ?? {}) },
      p1Build: parsed.activeBladeConfig ? bladeConfigToBuild(hydratedConfig) : mergedP1,
      p2Build: { ...INITIAL_SAVE_DATA.p2Build, ...(parsed.p2Build ?? {}) },
      activeBladeConfig: hydratedConfig,
      stats: { ...INITIAL_SAVE_DATA.stats, ...(parsed.stats ?? {}) },
      audio: { ...INITIAL_SAVE_DATA.audio, ...(parsed.audio ?? {}) },
      controls: normalizeControlSettings(parsed.controls),
    };
  } catch {
    return {
      ...INITIAL_SAVE_DATA,
      activeBladeConfig: buildToBladeConfig(INITIAL_SAVE_DATA.p1Build, "catalog"),
    };
  }
}

export function readActiveBladeConfig(save: CareerSaveData): BladeConfig {
  if (save.activeBladeConfig) return save.activeBladeConfig;
  return buildToBladeConfig(save.p1Build, "catalog");
}

export function writeBladeConfigToSave(
  save: CareerSaveData,
  config: BladeConfig
): CareerSaveData {
  const normalized = createBladeConfig({
    id: config.id,
    name: config.name,
    source: config.source,
    ring: config.ring,
    disk: config.disk,
    tip: config.tip,
    colours: config.colours,
    stats: config.stats,
    beastConcept: config.beast.modelId,
    spinDirection: config.beast.spinDirection,
  });
  return {
    ...save,
    activeBladeConfig: normalized,
    p1Build: bladeConfigToBuild(normalized),
  };
}

export function persistSaveData(data: CareerSaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota issues in restricted browsers
  }
}

export function applyXpAndLevel(save: CareerSaveData, gainedXp: number): CareerSaveData {
  let xp = save.xp + gainedXp;
  let level = save.level;
  while (xp >= level * 220) {
    xp -= level * 220;
    level += 1;
  }
  return { ...save, xp, level };
}

export function upgradeStat(
  save: CareerSaveData,
  key: keyof UpgradeLevels
): CareerSaveData {
  const current = save.upgrades[key];
  if (current >= 5) return save;
  const cost = getUpgradeCost(current);
  if (save.coins < cost) return save;
  return {
    ...save,
    coins: save.coins - cost,
    upgrades: {
      ...save.upgrades,
      [key]: current + 1,
    },
  };
}
