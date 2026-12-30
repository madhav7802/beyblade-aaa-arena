/**
 * Single Source of Truth for Spirit Blade Combat & Balance Tuning.
 * Replaces prior scattered spec numbers where they differ.
 *
 * Blade stat table (every row sums to 4.00):
 * - Red tiger   (inferno_drake):    Speed 1.05, Weight 0.95, Attack 1.15, Stamina 0.85
 * - Gold lion   (chronos_valkyrie): Speed 0.95, Weight 1.10, Attack 1.00, Stamina 0.95
 * - Silver wolf (eclipse_scythe):   Speed 1.05, Weight 0.90, Attack 0.95, Stamina 1.10
 * - Bronze bull (raijin_fang):      Speed 0.85, Weight 1.20, Attack 1.00, Stamina 0.95
 * - Cyan beast  (aegis_leviathan):  Speed 1.15, Weight 0.85, Attack 1.05, Stamina 0.95
 */

export interface BladeBalanceStats {
  speed: number;
  weight: number;
  attack: number;
  stamina: number;
}

export const BLADE_STAT_TABLE: Record<string, BladeBalanceStats> = {
  inferno_drake: { speed: 1.05, weight: 0.95, attack: 1.15, stamina: 0.85 },
  red_tiger: { speed: 1.05, weight: 0.95, attack: 1.15, stamina: 0.85 },

  chronos_valkyrie: { speed: 0.95, weight: 1.10, attack: 1.00, stamina: 0.95 },
  gold_lion: { speed: 0.95, weight: 1.10, attack: 1.00, stamina: 0.95 },

  eclipse_scythe: { speed: 1.05, weight: 0.90, attack: 0.95, stamina: 1.10 },
  silver_wolf: { speed: 1.05, weight: 0.90, attack: 0.95, stamina: 1.10 },

  raijin_fang: { speed: 0.85, weight: 1.20, attack: 1.00, stamina: 0.95 },
  bronze_bull: { speed: 0.85, weight: 1.20, attack: 1.00, stamina: 0.95 },

  aegis_leviathan: { speed: 1.15, weight: 0.85, attack: 1.05, stamina: 0.95 },
  cyan_beast: { speed: 1.15, weight: 0.85, attack: 1.05, stamina: 0.95 },

  // Extra roster blades (balanced to 4.00 budget)
  vortex_garuda: { speed: 1.05, weight: 0.90, attack: 0.95, stamina: 1.10 },
  vulcan_torq: { speed: 0.90, weight: 1.15, attack: 1.05, stamina: 0.90 },
};

export const BALANCE_CONFIG = {
  blades: BLADE_STAT_TABLE,

  spin: {
    max: 100,
    startPerfect: 100,
    startGood: 95,
    startMiss: 90,
    drainPerSec: 1.0, // actual drain = drainPerSec / blade.stamina
    lightHitLoss: 3,  // multiplied by attacker.attack
    heavyHitLoss: 6,  // multiplied by attacker.attack
    dashCost: 2,
    spLoss: 12,       // multiplied by attacker.attack
    ultLoss: 20,      // multiplied by attacker.attack
    clashDuelLoss: 8,
    rpmDisplayScale: 40, // 100 Spin -> 4000 RPM visual readout
    spinOutThreshold: 0,
    minActionSpin: 4, // minimum spin needed to fire dash/moves
  },

  armor: {
    maxPips: 4,
    pipLossPerHeavyHit: 1,
    pipCooldownSec: 3.0, // max once per 3s per defender
    burstOnlyHeavyAtZeroPips: true,
    heavyHitMinSpeed: 6.1,
    heavyHitMinForce: 0.56,
  },

  meter: {
    max: 100,
    initial: 0,
    hitLandedGain: 10,
    hitTakenGain: 7,
    railGainPerSec: 4.0,
    lowSpinThreshold: 30,
    lowSpinMultiplier: 1.25, // below 30 spin, meter gains x1.25
  },

  moves: {
    dashCooldownSec: 2.0,
    dashDurationSec: 0.30,
    spCost: 40,
    spMaxPipsRemoved: 1,
    spKnockbackScale: 1.0,
    ultCost: 100,
    ultMaxPipsRemoved: 1,
    ultKnockbackScale: 1.0,
    moveHitSpeedBase: 12.6,
    guardMitigation: 0.45,
    dodgeCooldownSec: 1.0,
    dodgeActiveSec: 0.25,
  },

  clashDuel: {
    durationSec: 2.2,
    cooldownSec: 8.0,
    loserSpinLoss: 8,
    knockbackSpeed: 18.5, // divided by loser weight
    winnerMeterBonus: 0,
    sweetSpotCenterTol: 0.14,
  },

  physics: {
    topRadius: 0.78,
    baseMass: 62.0, // scaled by blade.weight in resolveClash
    baseTopSpeedMps: 14.04, // 9 * (2 * topRadius), multiplied by blade.speed
    baseDashSpeedMps: 28.08, // 18 * (2 * topRadius), multiplied by blade.speed
    railAttachBandM: 0.936, // 0.6 * (2 * topRadius)
    clashRestitution: 0.88,
    clashMinHitSpeed: 1.6,
    clashCooldownSec: 1.15,
    clashKnockbackBoost: 1.55, // carry across 35W arena, divided by defender weight
    ringOutSpeedThreshold: 8.2, // radial exit speed gate on multi-pocket bowls
    mappedPocketResistFactor: 1.0, // 1.0 = pocket exit triggers ring-out cleanly
    gravity: 22.0,
    floorDragBase: 0.32,
  },
} as const;

export function getBladeBalanceStats(layerId: string): BladeBalanceStats {
  return (
    BALANCE_CONFIG.blades[layerId] ?? {
      speed: 1.0,
      weight: 1.0,
      attack: 1.0,
      stamina: 1.0,
    }
  );
}
