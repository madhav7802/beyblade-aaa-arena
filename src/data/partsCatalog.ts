import {
  BladeBuild,
  CareerOpponent,
  ComputedPhysicsStats,
  EnergyLayer,
  ForgeDisc,
  PerformanceTip,
  StadiumConfig,
  UpgradeLevels,
} from "@/types/game";

export const ENERGY_LAYERS: EnergyLayer[] = [
  {
    id: "inferno_drake",
    name: "Inferno Drake",
    subtitle: "X-Serrated Crimson Wyrm",
    bladeClass: "Attack",
    shapeStyle: "serrated_drake",
    primaryColor: "#d91b2c",
    secondaryColor: "#eab308",
    emissiveColor: "#ff5500",
    emblemTexture: "/assets/blades/inferno-drake.png",
    chipTexture: "/assets/blades/chip-inferno-drake.png",
    cutsceneImage: "/assets/cutscenes/cutscene-fire-drake.jpg",
    elementLabel: "INFERNO FLAME BEAST",
    massGrams: 34.5,
    attackPower: 94,
    defensePower: 46,
    staminaRating: 48,
    burstResistance: 62,
    recoilFactor: 1.24,
    specialName: "DRAKE OVERDRIVE",
    specialDesc: "Unleashes an explosive high-velocity X-Dash smash with +45% knockback force.",
    specialType: "inferno_overdrive",
    unlockCost: 0,
    description: "Four stepped crimson-and-gold dragon blades with razor silver fangs built for explosive rim slams.",
  },
  {
    id: "aegis_leviathan",
    name: "Aegis Leviathan",
    subtitle: "Abyssal Silver-Steel Bastion",
    bladeClass: "Defense",
    shapeStyle: "hex_bastion",
    primaryColor: "#cbd5e1",
    secondaryColor: "#1d4ed8",
    emissiveColor: "#00c8ff",
    emblemTexture: "/assets/blades/aegis-leviathan.png",
    chipTexture: "/assets/blades/chip-aegis-leviathan.png",
    cutsceneImage: "/assets/cutscenes/cutscene-blue-leviathan.jpg",
    elementLabel: "ABYSSAL VOLT LEVIATHAN",
    massGrams: 38.8,
    attackPower: 52,
    defensePower: 96,
    staminaRating: 66,
    burstResistance: 92,
    recoilFactor: 0.72,
    specialName: "ABYSSAL FORTRESS",
    specialDesc: "Deploys a magnetic counter-shield that halves incoming knockback & reflects impact.",
    specialType: "aegis_fortress",
    unlockCost: 0,
    description: "Heavy swept silver-steel perimeter armor over a cobalt core deflects aggressive attackers without losing RPM.",
  },
  {
    id: "vortex_garuda",
    name: "Vortex Garuda",
    subtitle: "Emerald Cyclone Wing",
    bladeClass: "Stamina",
    shapeStyle: "aero_turbine",
    primaryColor: "#dbeafe",
    secondaryColor: "#22c55e",
    emissiveColor: "#84cc16",
    emblemTexture: "/assets/blades/vortex-garuda.png",
    chipTexture: "/assets/blades/chip-vortex-garuda.png",
    cutsceneImage: "/assets/cutscenes/cutscene-wind-garuda.jpg",
    elementLabel: "GALE CYCLONE GARUDA",
    massGrams: 32.0,
    attackPower: 48,
    defensePower: 64,
    staminaRating: 98,
    burstResistance: 74,
    recoilFactor: 0.80,
    specialName: "CYCLONE SURGE",
    specialDesc: "Generates an aerodynamic updraft that recovers +550 RPM and pulls into the center.",
    specialType: "vortex_cyclone",
    unlockCost: 0,
    description: "Swept chrome aero-talons above a toxic-lime inner core slice air cleanly for marathon endurance.",
  },
  {
    id: "chronos_valkyrie",
    name: "Chronos Prism",
    subtitle: "Royal Gold & Storm Sovereign",
    bladeClass: "Balance",
    shapeStyle: "prism_star",
    primaryColor: "#d4af37",
    secondaryColor: "#6d28d9",
    emissiveColor: "#a855f7",
    emblemTexture: "/assets/blades/chronos-prism.png",
    chipTexture: "/assets/blades/chip-chronos-prism.png",
    cutsceneImage: "/assets/cutscenes/cutscene-gold-purple.jpg",
    elementLabel: "ROYAL STORM SOVEREIGN",
    massGrams: 35.4,
    attackPower: 76,
    defensePower: 75,
    staminaRating: 78,
    burstResistance: 80,
    recoilFactor: 1.0,
    specialName: "CHRONO EQUILIBRIUM",
    specialDesc: "Synchronizes spin core: bursts forward while restoring +300 RPM and burst guard.",
    specialType: "chronos_equilibrium",
    unlockCost: 0,
    description: "Brushed antique-gold outer armor fused to a royal violet core balances center guard with heavy strikes.",
  },
  {
    id: "raijin_fang",
    name: "Raijin Fang EX",
    subtitle: "Overclocked Lightning Edge",
    bladeClass: "Attack",
    shapeStyle: "fang_valkyrie",
    primaryColor: "#eab308",
    secondaryColor: "#1d4ed8",
    emissiveColor: "#fde047",
    emblemTexture: "/assets/blades/raijin-fang.png",
    chipTexture: "/assets/blades/chip-raijin-fang.png",
    cutsceneImage: "/assets/cutscenes/cutscene-gold-purple.jpg",
    elementLabel: "THUNDER EMPEROR",
    massGrams: 36.2,
    attackPower: 102,
    defensePower: 50,
    staminaRating: 44,
    burstResistance: 66,
    recoilFactor: 1.30,
    specialName: "THUNDER UPPERCUT",
    specialDesc: "Triple-arc voltage strike triggers micro hit-stop & massive diagonal knockback.",
    specialType: "thunder_uppercut",
    unlockCost: 350,
    description: "Stepped asymmetric thunder-blades built strictly for instant Ring-Outs and Bursts.",
  },
  {
    id: "eclipse_scythe",
    name: "Eclipse Scythe",
    subtitle: "Spin-Stealing Reaver",
    bladeClass: "Stamina",
    shapeStyle: "void_scythe",
    primaryColor: "#e11d48",
    secondaryColor: "#581c87",
    emissiveColor: "#fb7185",
    emblemTexture: "/assets/blades/eclipse-scythe.png",
    chipTexture: "/assets/blades/chip-eclipse-scythe.png",
    cutsceneImage: "/assets/cutscenes/cutscene-gold-purple.jpg",
    elementLabel: "ECLIPSE VOID REAVER",
    massGrams: 33.8,
    attackPower: 62,
    defensePower: 68,
    staminaRating: 95,
    burstResistance: 82,
    recoilFactor: 0.88,
    specialName: "VOID SPIN DRAIN",
    specialDesc: "Emits a siphon pulse on contact that steals opponent RPM directly into your core.",
    specialType: "void_drain",
    unlockCost: 500,
    description: "Rubberized perimeter arcs absorb opposing torque when paired with CCW rotation.",
  },
];

export const FORGE_DISCS: ForgeDisc[] = [
  {
    id: "core_00",
    name: "00 Heavy Core",
    code: "00-HC",
    discStyle: "heavy_core",
    color: "#94a3b8",
    accentColor: "#cbd5e1",
    massGrams: 24.5,
    moiFactor: 1.12,
    attackDelta: 8,
    defenseDelta: 12,
    staminaDelta: 6,
    burstBonus: 10,
    unlockCost: 0,
    description: "Dense machined billet chassis offering balanced inertia and strong knock resistance.",
  },
  {
    id: "outer_omega",
    name: "Omega Perimeter",
    code: "OMG-R",
    discStyle: "perimeter_ring",
    color: "#64748b",
    accentColor: "#38bdf8",
    massGrams: 23.0,
    moiFactor: 1.28,
    attackDelta: 4,
    defenseDelta: 8,
    staminaDelta: 18,
    burstBonus: 6,
    unlockCost: 0,
    description: "Concentrates mass along the outer rim for maximum angular momentum retention.",
  },
  {
    id: "aero_blitz",
    name: "Blitz Vented Wing",
    code: "BLZ-V",
    discStyle: "aerodynamic_fins",
    color: "#cbd5e1",
    accentColor: "#f43f5e",
    massGrams: 21.8,
    moiFactor: 1.05,
    attackDelta: 16,
    defenseDelta: 2,
    staminaDelta: 8,
    burstBonus: 8,
    unlockCost: 0,
    description: "Downforce-slotted chassis reduces drag so Attack tips reach peak velocity faster.",
  },
  {
    id: "titan_quad",
    name: "Titan Quad-Hammer",
    code: "TTN-4",
    discStyle: "quad_hammers",
    color: "#475569",
    accentColor: "#f59e0b",
    massGrams: 27.6,
    moiFactor: 1.24,
    attackDelta: 14,
    defenseDelta: 18,
    staminaDelta: -4,
    burstBonus: 16,
    unlockCost: 280,
    description: "Ultra-heavy 4-lug anvil core built for immovable defense and crushing smash impacts.",
  },
  {
    id: "nexus_eccentric",
    name: "Nexus Star-X",
    code: "NXS-X",
    discStyle: "eccentric_star",
    color: "#334155",
    accentColor: "#a855f7",
    massGrams: 25.2,
    moiFactor: 1.18,
    attackDelta: 12,
    defenseDelta: 10,
    staminaDelta: 12,
    burstBonus: 12,
    unlockCost: 420,
    description: "Five-axis championship chassis tuned for hybrid speed and late-game spin endurance.",
  },
];

export const PERFORMANCE_TIPS: PerformanceTip[] = [
  {
    id: "tip_xtreme_rubber",
    name: "Xtreme Rubber Flat",
    code: "XRF",
    tipStyle: "rubber_flat",
    color: "#ef4444",
    massGrams: 6.2,
    tipFriction: 1.48,
    orbitalGrip: 1.45,
    staminaEfficiency: 1.38,
    knockResistance: 1.12,
    balanceStability: 0.92,
    unlockCost: 0,
    description: "High-traction flat rubber driver. Rides the Xtreme Rail at blistering speed at higher spin cost.",
  },
  {
    id: "tip_wide_defense",
    name: "Wide Orbit Guard",
    code: "WOG",
    tipStyle: "wide_defense",
    color: "#0ea5e9",
    massGrams: 7.4,
    tipFriction: 0.88,
    orbitalGrip: 0.78,
    staminaEfficiency: 0.96,
    knockResistance: 1.42,
    balanceStability: 1.24,
    unlockCost: 0,
    description: "Stepped wide-ring guard anchors in the dish center and catches itself against stadium edges.",
  },
  {
    id: "tip_bearing_sharp",
    name: "Ceramic Bearing Needle",
    code: "CBN",
    tipStyle: "bearing_sharp",
    color: "#10b981",
    massGrams: 6.5,
    tipFriction: 0.42,
    orbitalGrip: 0.56,
    staminaEfficiency: 0.62,
    knockResistance: 0.82,
    balanceStability: 1.18,
    unlockCost: 0,
    description: "Frictionless ceramic needle maximizes spin duration, but lighter grip makes it vulnerable to Ring-Outs.",
  },
  {
    id: "tip_semi_flat",
    name: "Balance Semi-Flat",
    code: "BSF",
    tipStyle: "balance_semi_flat",
    color: "#a855f7",
    massGrams: 6.8,
    tipFriction: 1.02,
    orbitalGrip: 1.05,
    staminaEfficiency: 0.92,
    knockResistance: 1.08,
    balanceStability: 1.12,
    unlockCost: 0,
    description: "Dual-stage chamfered tip glides gently around the tornado ridge while preserving solid stamina.",
  },
  {
    id: "tip_gear_xtreme",
    name: "Gear-Lock Vortex",
    code: "GLV",
    tipStyle: "xtreme_star",
    color: "#f59e0b",
    massGrams: 7.1,
    tipFriction: 1.62,
    orbitalGrip: 1.58,
    staminaEfficiency: 1.32,
    knockResistance: 1.22,
    balanceStability: 1.0,
    unlockCost: 300,
    description: "Toothed gear-driver catches outer stadium rails to launch devastating high-RPM counter-attacks.",
  },
  {
    id: "tip_metal_orbit",
    name: "Titanium Free-Ball",
    code: "TFB",
    tipStyle: "metal_ball",
    color: "#38bdf8",
    massGrams: 8.2,
    tipFriction: 0.66,
    orbitalGrip: 0.74,
    staminaEfficiency: 0.74,
    knockResistance: 1.35,
    balanceStability: 1.32,
    unlockCost: 460,
    description: "Low-friction free-spinning chrome sphere shrugs off impacts while outlasting brawlers.",
  },
];

export const STADIUMS: StadiumConfig[] = [
  {
    id: "cyber_caldera",
    name: "Cyber Caldera",
    subtitle: "Grand Pro X-Stadium",
    arenaShape: "classic_bowl",
    dishRadius: 9.0,
    bowlDepth: 1.35,
    rimHeight: 0.72,
    xtremeRailBoost: 1.08,
    floorFrictionMod: 0.96,
    ringOutOpenings: 3,
    floorHexColor: "#0c1526",
    neonAccentColor: "#00f0ff",
    secondaryNeonColor: "#a3e635",
    description: "Oversized pro bowl with 3 high-risk Ring-Out pockets and boosted neon X-rail.",
  },
  {
    id: "hyper_vortex",
    name: "Hyper Cyclone X",
    subtitle: "Steep Tornado Funnel",
    arenaShape: "cyclone_ridge",
    dishRadius: 8.6,
    bowlDepth: 1.72,
    rimHeight: 0.68,
    xtremeRailBoost: 1.38,
    floorFrictionMod: 0.88,
    ringOutOpenings: 4,
    floorHexColor: "#140b24",
    neonAccentColor: "#f43f5e",
    secondaryNeonColor: "#facc15",
    description: "Deep spiral funnel + aggressive X-rail launching tops into aerial clashes.",
  },
  {
    id: "titanium_bastion",
    name: "Titanium Bastion",
    subtitle: "4-Pillar Obstacle Fortress",
    arenaShape: "fortress_pillars",
    dishRadius: 10.2,
    bowlDepth: 1.12,
    rimHeight: 0.95,
    xtremeRailBoost: 0.9,
    floorFrictionMod: 0.84,
    ringOutOpenings: 2,
    floorHexColor: "#0a191a",
    neonAccentColor: "#10b981",
    secondaryNeonColor: "#38bdf8",
    description: "Massive 10.2m arena with 4 armored inner bumper pillars—use Jump+Dash to vault!",
  },
  {
    id: "magma_crucible",
    name: "Magma Crucible",
    subtitle: "Dual-Tier Raised Dais",
    arenaShape: "raised_dais",
    dishRadius: 9.4,
    bowlDepth: 1.48,
    rimHeight: 0.82,
    xtremeRailBoost: 1.18,
    floorFrictionMod: 0.92,
    ringOutOpenings: 3,
    floorHexColor: "#1d0c0d",
    neonAccentColor: "#f97316",
    secondaryNeonColor: "#ef4444",
    description: "Stepped central combat plateau granting high-ground drop advantage and rim duels.",
  },
  {
    id: "orbital_cage",
    name: "Orbital Steel Cage",
    subtitle: "Zero-Pocket Endurance Dome",
    arenaShape: "steel_cage",
    dishRadius: 9.6,
    bowlDepth: 1.25,
    rimHeight: 1.35,
    xtremeRailBoost: 1.22,
    floorFrictionMod: 0.82,
    ringOutOpenings: 0,
    floorHexColor: "#0a1024",
    neonAccentColor: "#a855f7",
    secondaryNeonColor: "#22d3ee",
    description: "Solid 360° reinforced plasma cage with zero Ring-Outs—pure Burst & Spin battle!",
  },
];

export const CAREER_OPPONENTS: CareerOpponent[] = [
  {
    id: "career_1",
    rank: 1,
    bladerName: "KAIRO SPARK",
    title: "District Rookie",
    avatarColor: "#38bdf8",
    build: {
      name: "Training Prism",
      layerId: "chronos_valkyrie",
      discId: "core_00",
      tipId: "tip_semi_flat",
      spinDirection: "cw",
    },
    upgrades: { attackLevel: 0, defenseLevel: 0, staminaLevel: 0, burstLockLevel: 0, awakeningLevel: 0 },
    stadiumId: "cyber_caldera",
    aiDifficulty: 0.45,
    rewardCoins: 180,
    rewardXp: 120,
    quote: "Show me if your launch angle even holds the center ridge!",
  },
  {
    id: "career_2",
    rank: 2,
    bladerName: "SYLPH REY",
    title: "Wind-Tunnel Technician",
    avatarColor: "#10b981",
    build: {
      name: "Aero Garuda",
      layerId: "vortex_garuda",
      discId: "outer_omega",
      tipId: "tip_bearing_sharp",
      spinDirection: "cw",
    },
    upgrades: { attackLevel: 0, defenseLevel: 1, staminaLevel: 2, burstLockLevel: 1, awakeningLevel: 1 },
    stadiumId: "titanium_bastion",
    aiDifficulty: 0.60,
    rewardCoins: 240,
    rewardXp: 180,
    quote: "You'll burn out chasing shadows before my needle ever slows down.",
  },
  {
    id: "career_3",
    rank: 3,
    bladerName: "VULCAN TORQ",
    title: "Foundry Crusher",
    avatarColor: "#ef4444",
    build: {
      name: "Blaze Drake",
      layerId: "inferno_drake",
      discId: "aero_blitz",
      tipId: "tip_xtreme_rubber",
      spinDirection: "cw",
    },
    upgrades: { attackLevel: 2, defenseLevel: 1, staminaLevel: 1, burstLockLevel: 1, awakeningLevel: 2 },
    stadiumId: "hyper_vortex",
    aiDifficulty: 0.72,
    rewardCoins: 320,
    rewardXp: 240,
    quote: "One solid X-Dash contact and your burst lock snaps in half!",
  },
  {
    id: "career_4",
    rank: 4,
    bladerName: "TITAN MARA",
    title: "Iron Gate Champion",
    avatarColor: "#00c2ff",
    build: {
      name: "Deep Leviathan",
      layerId: "aegis_leviathan",
      discId: "titan_quad",
      tipId: "tip_wide_defense",
      spinDirection: "cw",
    },
    upgrades: { attackLevel: 1, defenseLevel: 3, staminaLevel: 2, burstLockLevel: 3, awakeningLevel: 2 },
    stadiumId: "titanium_bastion",
    aiDifficulty: 0.84,
    rewardCoins: 420,
    rewardXp: 340,
    quote: "Hammer all you want—you're only breaking yourself against the sea wall.",
  },
  {
    id: "career_5",
    rank: 5,
    bladerName: "ZERO ECLIPSE",
    title: "Apex National Grandmaster",
    avatarColor: "#facc15",
    build: {
      name: "Abyssal Fang EX",
      layerId: "raijin_fang",
      discId: "nexus_eccentric",
      tipId: "tip_gear_xtreme",
      spinDirection: "ccw",
    },
    upgrades: { attackLevel: 4, defenseLevel: 3, staminaLevel: 3, burstLockLevel: 4, awakeningLevel: 4 },
    stadiumId: "hyper_vortex",
    aiDifficulty: 0.96,
    rewardCoins: 750,
    rewardXp: 600,
    quote: "Reverse rotation meets max rail velocity. Welcome to the true summit!",
  },
];

export const TOURNAMENT_ROSTER: Array<{
  id: string;
  bladerName: string;
  title: string;
  build: BladeBuild;
  upgrades: UpgradeLevels;
  difficulty: number;
}> = [
  {
    id: "t_ryu",
    bladerName: "RYUJI FLARE",
    title: "Crimson Striker",
    build: { name: "Flare Drake", layerId: "inferno_drake", discId: "aero_blitz", tipId: "tip_xtreme_rubber", spinDirection: "cw" },
    upgrades: { attackLevel: 2, defenseLevel: 1, staminaLevel: 1, burstLockLevel: 1, awakeningLevel: 2 },
    difficulty: 0.65,
  },
  {
    id: "t_aqua",
    bladerName: "NEREA TIDE",
    title: "Bastion Sentinel",
    build: { name: "Tide Leviathan", layerId: "aegis_leviathan", discId: "core_00", tipId: "tip_wide_defense", spinDirection: "cw" },
    upgrades: { attackLevel: 1, defenseLevel: 3, staminaLevel: 1, burstLockLevel: 2, awakeningLevel: 1 },
    difficulty: 0.68,
  },
  {
    id: "t_zephyr",
    bladerName: "ZEPHYR KITE",
    title: "Thermal Soarer",
    build: { name: "Sky Garuda", layerId: "vortex_garuda", discId: "outer_omega", tipId: "tip_bearing_sharp", spinDirection: "cw" },
    upgrades: { attackLevel: 1, defenseLevel: 1, staminaLevel: 3, burstLockLevel: 2, awakeningLevel: 2 },
    difficulty: 0.72,
  },
  {
    id: "t_prism",
    bladerName: "NOVA AXIS",
    title: "Tactical Balance",
    build: { name: "Nova Chronos", layerId: "chronos_valkyrie", discId: "nexus_eccentric", tipId: "tip_semi_flat", spinDirection: "ccw" },
    upgrades: { attackLevel: 2, defenseLevel: 2, staminaLevel: 2, burstLockLevel: 2, awakeningLevel: 2 },
    difficulty: 0.76,
  },
  {
    id: "t_bolt",
    bladerName: "VOLT KAGAMI",
    title: "Arc Speedster",
    build: { name: "Volt Fang", layerId: "raijin_fang", discId: "aero_blitz", tipId: "tip_gear_xtreme", spinDirection: "cw" },
    upgrades: { attackLevel: 3, defenseLevel: 2, staminaLevel: 1, burstLockLevel: 2, awakeningLevel: 3 },
    difficulty: 0.84,
  },
  {
    id: "t_onyx",
    bladerName: "NOCTIS REAVER",
    title: "Spin Siphon",
    build: { name: "Night Scythe", layerId: "eclipse_scythe", discId: "outer_omega", tipId: "tip_metal_orbit", spinDirection: "ccw" },
    upgrades: { attackLevel: 2, defenseLevel: 2, staminaLevel: 3, burstLockLevel: 3, awakeningLevel: 3 },
    difficulty: 0.88,
  },
  {
    id: "t_omega",
    bladerName: "VALKYRIE PRIME",
    title: "Defending Cup Holder",
    build: { name: "Prime Raijin", layerId: "raijin_fang", discId: "titan_quad", tipId: "tip_gear_xtreme", spinDirection: "cw" },
    upgrades: { attackLevel: 4, defenseLevel: 3, staminaLevel: 3, burstLockLevel: 4, awakeningLevel: 4 },
    difficulty: 0.94,
  },
];

export const DEFAULT_UPGRADES: UpgradeLevels = {
  attackLevel: 0,
  defenseLevel: 0,
  staminaLevel: 0,
  burstLockLevel: 0,
  awakeningLevel: 0,
};

export function getLayerById(id: string): EnergyLayer {
  return ENERGY_LAYERS.find((l) => l.id === id) ?? ENERGY_LAYERS[0];
}

export function getDiscById(id: string): ForgeDisc {
  return FORGE_DISCS.find((d) => d.id === id) ?? FORGE_DISCS[0];
}

export function getTipById(id: string): PerformanceTip {
  return PERFORMANCE_TIPS.find((t) => t.id === id) ?? PERFORMANCE_TIPS[0];
}

export function getStadiumById(id: StadiumConfig["id"]): StadiumConfig {
  return STADIUMS.find((s) => s.id === id) ?? STADIUMS[0];
}

export function computeBuildPhysics(
  build: BladeBuild,
  upgrades: UpgradeLevels = DEFAULT_UPGRADES
): ComputedPhysicsStats {
  const layer = getLayerById(build.layerId);
  const disc = getDiscById(build.discId);
  const tip = getTipById(build.tipId);

  const totalMassGrams = +(layer.massGrams + disc.massGrams + tip.massGrams).toFixed(1);
  const inertiaFactor = +(disc.moiFactor * (totalMassGrams / 64)).toFixed(3);

  const attackForce = Math.round(
    layer.attackPower + disc.attackDelta + tip.orbitalGrip * 12 + upgrades.attackLevel * 5
  );
  const defenseGuard = Math.round(
    layer.defensePower + disc.defenseDelta + tip.knockResistance * 14 + upgrades.defenseLevel * 5
  );
  const staminaScore = Math.round(
    layer.staminaRating +
      disc.staminaDelta +
      (1 / tip.staminaEfficiency) * 18 +
      upgrades.staminaLevel * 5
  );

  const burstLockStrength = Math.round(
    layer.burstResistance + disc.burstBonus + tip.balanceStability * 8 + upgrades.burstLockLevel * 6
  );

  const maxRpm = Math.round(
    3300 + (disc.moiFactor - 1.0) * 600 + staminaScore * 7 + upgrades.staminaLevel * 85
  );

  const spinDecayMultiplier = Math.max(
    0.45,
    (tip.staminaEfficiency / (disc.moiFactor * 0.94)) * (1 - upgrades.staminaLevel * 0.045)
  );

  const restitution = Math.min(
    0.96,
    Math.max(0.55, 0.72 * layer.recoilFactor + (attackForce - defenseGuard) * 0.0018)
  );

  const knockResistance = +(
    (totalMassGrams / 62) *
    tip.knockResistance *
    (1 + upgrades.defenseLevel * 0.05)
  ).toFixed(3);

  const ultimateChargeRate = +(1.0 + upgrades.awakeningLevel * 0.11).toFixed(2);

  const powerRank = Math.round((attackForce + defenseGuard + staminaScore + burstLockStrength) * 0.42);

  return {
    bladeClass: layer.bladeClass,
    totalMassGrams,
    inertiaFactor,
    maxRpm,
    attackForce,
    defenseGuard,
    staminaScore,
    burstLockStrength,
    tipFriction: tip.tipFriction,
    orbitalGrip: tip.orbitalGrip,
    spinDecayMultiplier,
    restitution,
    recoilFactor: layer.recoilFactor,
    knockResistance,
    ultimateChargeRate,
    powerRank,
  };
}

export function getUpgradeCost(currentLevel: number): number {
  return 120 + currentLevel * 95;
}
