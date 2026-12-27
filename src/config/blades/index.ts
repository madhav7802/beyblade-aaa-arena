import { BladeCombatConfig } from "@/config/blades/types";
import { INFERNO_DRAKE_CONFIG } from "@/config/blades/infernoDrake";
import { AEGIS_LEVIATHAN_CONFIG } from "@/config/blades/aegisLeviathan";
import { VORTEX_GARUDA_CONFIG } from "@/config/blades/vortexGaruda";
import { CHRONOS_PRISM_CONFIG } from "@/config/blades/chronosPrism";
import { RAIJIN_FANG_CONFIG } from "@/config/blades/raijinFang";
import { ECLIPSE_SCYTHE_CONFIG } from "@/config/blades/eclipseScythe";
import { VULCAN_TORQ_CONFIG } from "@/config/blades/vulcanTorq";
import { SpecialMoveType } from "@/types/game";

export type { BladeCombatConfig } from "@/config/blades/types";

export const BLADE_COMBAT_CONFIGS: BladeCombatConfig[] = [
  INFERNO_DRAKE_CONFIG,
  AEGIS_LEVIATHAN_CONFIG,
  VORTEX_GARUDA_CONFIG,
  CHRONOS_PRISM_CONFIG,
  RAIJIN_FANG_CONFIG,
  ECLIPSE_SCYTHE_CONFIG,
  VULCAN_TORQ_CONFIG,
];

const BY_ID = new Map<string, BladeCombatConfig>(
  BLADE_COMBAT_CONFIGS.map((cfg) => [cfg.id, cfg])
);

const BY_SPECIAL = new Map<SpecialMoveType, BladeCombatConfig>(
  BLADE_COMBAT_CONFIGS.map((cfg) => [cfg.specialType, cfg])
);

/** Look up the canonical per-blade config by Energy Layer id (with safe fallback). */
export function getBladeCombatConfig(layerId: string): BladeCombatConfig {
  return BY_ID.get(layerId) ?? INFERNO_DRAKE_CONFIG;
}

/** Look up the canonical per-blade config by SpecialMoveType. */
export function getBladeCombatConfigBySpecial(specialType: SpecialMoveType): BladeCombatConfig {
  return BY_SPECIAL.get(specialType) ?? INFERNO_DRAKE_CONFIG;
}
