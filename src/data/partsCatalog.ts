import {
  BladeBuild,
  BladeComboMove,
  CareerOpponent,
  ComputedPhysicsStats,
  EnergyLayer,
  ForgeDisc,
  PerformanceTip,
  StadiumConfig,
  UpgradeLevels,
} from "@/types/game";
import { getBladeCombatConfig } from "@/config/blades";

export const ENERGY_LAYERS: EnergyLayer[] = [
  {
    id: "inferno_drake",
    name: "Inferno Drake",
    subtitle: "Crimson Katana White-Tiger",
    bladeClass: "Attack",
    shapeStyle: "serrated_drake",
    primaryColor: "#b91c1c",
    secondaryColor: "#e2e8f0",
    emissiveColor: "#ff5a1f",
    emblemTexture: "/assets/blades/inferno-drake.png",
    chipTexture: "/assets/blades/chip-inferno-drake.png",
    cutsceneImage: "/assets/cutscenes/cutscene-red-tiger.jpg",
    elementLabel: "SAMURAI WHITE TIGER",
    massGrams: 34.8,
    attackPower: 98,
    defensePower: 54,
    staminaRating: 64,
    burstResistance: 80,
    recoilFactor: 1.22,
    specialName: "CRIMSON FANG BARRAGE",
    specialDesc: "Spiraling white-tiger katana lunge with aerial uppercut lift & fiery +45% knockback.",
    specialType: "inferno_overdrive",
    awakeningAbilityName: "Blazing Recoil Ignition",
    awakeningAbilityDesc: "Deals +35% Burst damage per clash, boosts impact force +45%, and resists wall recoil.",
    unlockCost: 0,
    description: "Twin sweeping curved silver katana blades mounted over a glossy crimson armor core with White Tiger spirit emblem.",
  },
  {
    id: "aegis_leviathan",
    name: "Aegis Leviathan",
    subtitle: "Gunmetal 4-Hooked Cyan Demon",
    bladeClass: "Defense",
    shapeStyle: "hex_bastion",
    primaryColor: "#334155",
    secondaryColor: "#00c8ff",
    emissiveColor: "#00e5ff",
    emblemTexture: "/assets/blades/aegis-leviathan.png",
    chipTexture: "/assets/blades/chip-aegis-leviathan.png",
    cutsceneImage: "/assets/cutscenes/cutscene-cyan-beast.jpg",
    elementLabel: "ABYSSAL VOLT LEVIATHAN",
    massGrams: 38.6,
    attackPower: 54,
    defensePower: 96,
    staminaRating: 60,
    burstResistance: 86,
    recoilFactor: 0.72,
    specialName: "ABYSSAL SLAM ANCHOR",
    specialDesc: "Drops center-gravity anchor (+22 Burst HP) and blasts a cobalt shockwave repelling rivals.",
    specialType: "aegis_fortress",
    awakeningAbilityName: "Tidal Counter-Bastion",
    awakeningAbilityDesc: "Cuts incoming Burst/RPM damage by 65%, blocks Ring-Outs, and reflects 45% impact shock.",
    unlockCost: 0,
    description: "Four hooked dark-gunmetal perimeter blades over glowing electric-cyan vents and an abyssal core.",
  },
  {
    id: "vortex_garuda",
    name: "Vortex Garuda",
    subtitle: "Tri-Claw Gunmetal Sky-Lynx",
    bladeClass: "Stamina",
    shapeStyle: "aero_turbine",
    primaryColor: "#475569",
    secondaryColor: "#1bb3eb",
    emissiveColor: "#38bdf8",
    emblemTexture: "/assets/blades/vortex-garuda.png",
    chipTexture: "/assets/blades/chip-vortex-garuda.png",
    cutsceneImage: undefined,
    elementLabel: "CYBER SKY-LYNX DEMON",
    massGrams: 32.6,
    attackPower: 52,
    defensePower: 66,
    staminaRating: 102,
    burstResistance: 76,
    recoilFactor: 0.78,
    specialName: "TEMPEST CYCLONE WHIRLPOOL",
    specialDesc: "Recovers +620 RPM and carves a tight emerald tornado pulling rivals into spiral drain.",
    specialType: "vortex_cyclone",
    awakeningAbilityName: "Gale Laminar Levitation",
    awakeningAbilityDesc: "Cuts spin friction decay by 75%, regenerates +120 RPM/s, and pulls opponents inward.",
    unlockCost: 0,
    description: "Three brushed gunmetal tri-claw wings framing a bright sky-cyan chassis built for sustained high-RPM spin.",
  },
  {
    id: "chronos_valkyrie",
    name: "Chronos Prism",
    subtitle: "Royal Gold & Cobalt Crowned Lion",
    bladeClass: "Balance",
    shapeStyle: "prism_star",
    primaryColor: "#eab308",
    secondaryColor: "#1d4ed8",
    emissiveColor: "#facc15",
    emblemTexture: "/assets/blades/chronos-prism.png",
    chipTexture: "/assets/blades/chip-chronos-prism.png",
    cutsceneImage: "/assets/cutscenes/cutscene-gold-lion.jpg",
    elementLabel: "ROYAL CROWNED LION",
    massGrams: 35.4,
    attackPower: 74,
    defensePower: 74,
    staminaRating: 74,
    burstResistance: 74,
    recoilFactor: 0.96,
    specialName: "SOVEREIGN STARBURST DASH",
    specialDesc: "Restores +350 RPM & +15 Burst HP, snaps into a lightning-fast dash & shock-star burst.",
    specialType: "chronos_equilibrium",
    awakeningAbilityName: "Royal Chrono Shift",
    awakeningAbilityDesc: "Adapts dynamically (+25% Attack with RPM lead / +35% Defense when low) & -30% cooldowns.",
    unlockCost: 0,
    description: "Ornate royal-gold filigree crown rim inlaid over a deep cobalt-blue core and Sovereign Lion crest.",
  },
  {
    id: "raijin_fang",
    name: "Raijin Fang EX",
    subtitle: "Ancient Bronze Cyan-Crystal Minotaur",
    bladeClass: "Attack",
    shapeStyle: "fang_valkyrie",
    primaryColor: "#92400e",
    secondaryColor: "#22d3ee",
    emissiveColor: "#22d3ee",
    emblemTexture: "/assets/blades/raijin-fang.png",
    chipTexture: "/assets/blades/chip-raijin-fang.png",
    cutsceneImage: "/assets/cutscenes/cutscene-bronze-bull.jpg",
    elementLabel: "ANCIENT BRONZE MINOTAUR",
    massGrams: 39.2,
    attackPower: 102,
    defensePower: 64,
    staminaRating: 58,
    burstResistance: 84,
    recoilFactor: 0.78,
    specialName: "THUNDER SKY-DROP SLASH",
    specialDesc: "Vaults airborne and slams diagonally down onto target with a chain-lightning uppercut.",
    specialType: "thunder_uppercut",
    awakeningAbilityName: "Overclocked Volt Chain",
    awakeningAbilityDesc: "+25% top speed cap, halved Dash cooldown (0.55s), and +28% chain-lightning strike force.",
    unlockCost: 350,
    description: "Eight thick carved ancient-bronze armor blocks set with glowing cyan runes and faceted crystal gems.",
  },
  {
    id: "eclipse_scythe",
    name: "Eclipse Scythe",
    subtitle: "Silver 6-Blade Violet Howling Wolf",
    bladeClass: "Stamina",
    shapeStyle: "void_scythe",
    primaryColor: "#cbd5e1",
    secondaryColor: "#7c3aed",
    emissiveColor: "#c084fc",
    emblemTexture: "/assets/blades/eclipse-scythe.png",
    chipTexture: "/assets/blades/chip-eclipse-scythe.png",
    cutsceneImage: "/assets/cutscenes/cutscene-silver-wolf.jpg",
    elementLabel: "SILVER HOWLING WOLF",
    massGrams: 34.0,
    attackPower: 64,
    defensePower: 64,
    staminaRating: 92,
    burstResistance: 76,
    recoilFactor: 0.86,
    specialName: "ECLIPSE CRESCENT REAPER",
    specialDesc: "Sweeps a wide crimson-violet boomerang arc that cleaves rivals & siphons spin + Burst HP.",
    specialType: "void_drain",
    awakeningAbilityName: "Abyssal Spin Siphon Aura",
    awakeningAbilityDesc: "Drains 140 RPM/s passively within 3.2m and steals +240 RPM & +8% Burst HP per clash.",
    unlockCost: 500,
    description: "Six swept brushed-silver talon blades over a translucent violet core that siphons opposing spin on contact.",
  },
  {
    id: "vulcan_torq",
    name: "Vulcan Torq",
    subtitle: "Molten Forge Armoured Anvil",
    bladeClass: "Attack",
    shapeStyle: "fang_valkyrie",
    primaryColor: "#b91c1c",
    secondaryColor: "#f97316",
    emissiveColor: "#facc15",
    emblemTexture: "/assets/blades/chip-vulcan-torq.png",
    chipTexture: "/assets/blades/chip-vulcan-torq.png",
    cutsceneImage: undefined,
    elementLabel: "ARMOURED MOLTEN FORGE BEAST",
    massGrams: 37.8,
    attackPower: 92,
    defensePower: 82,
    staminaRating: 48,
    burstResistance: 74,
    recoilFactor: 0.84,
    specialName: "MOLTEN FORGE ERUPTION",
    specialDesc: "Unleashes an armored molten-brass shockwave dash with heavy wall & recoil resistance.",
    specialType: "molten_eruption",
    awakeningAbilityName: "Forge Tempered Recoil",
    awakeningAbilityDesc: "+30% Smash Force, cuts Clash Recoil & Wall Knockback by 55%, and ignites magma shockwaves.",
    unlockCost: 0,
    description: "Forged in crimson-copper anvil plates with a molten-amber core that shrugs off stadium wall & clash recoil.",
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
    moiFactor: 1.14,
    attackDelta: 8,
    defenseDelta: 12,
    staminaDelta: 8,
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
    massGrams: 23.2,
    moiFactor: 1.28,
    attackDelta: 4,
    defenseDelta: 8,
    staminaDelta: 18,
    burstBonus: 8,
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
    massGrams: 22.4,
    moiFactor: 1.08,
    attackDelta: 16,
    defenseDelta: 4,
    staminaDelta: 10,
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
    massGrams: 27.4,
    moiFactor: 1.22,
    attackDelta: 12,
    defenseDelta: 16,
    staminaDelta: -2,
    burstBonus: 12,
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
    massGrams: 25.0,
    moiFactor: 1.18,
    attackDelta: 10,
    defenseDelta: 10,
    staminaDelta: 9,
    burstBonus: 9,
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
    massGrams: 6.4,
    tipFriction: 1.38,
    orbitalGrip: 1.48,
    staminaEfficiency: 1.16,
    knockResistance: 1.16,
    balanceStability: 0.96,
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
    orbitalGrip: 0.82,
    staminaEfficiency: 0.98,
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
    tipFriction: 0.48,
    orbitalGrip: 0.62,
    staminaEfficiency: 0.76,
    knockResistance: 0.84,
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
    orbitalGrip: 1.08,
    staminaEfficiency: 0.94,
    knockResistance: 1.10,
    balanceStability: 1.14,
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
    tipFriction: 1.48,
    orbitalGrip: 1.56,
    staminaEfficiency: 1.14,
    knockResistance: 1.22,
    balanceStability: 1.02,
    unlockCost: 300,
    description: "Toothed gear-driver catches outer stadium rails to launch devastating high-RPM counter-attacks.",
  },
  {
    id: "tip_metal_orbit",
    name: "Titanium Free-Ball",
    code: "TFB",
    tipStyle: "metal_ball",
    color: "#38bdf8",
    massGrams: 8.0,
    tipFriction: 0.68,
    orbitalGrip: 0.78,
    staminaEfficiency: 0.82,
    knockResistance: 1.32,
    balanceStability: 1.28,
    unlockCost: 460,
    description: "Low-friction free-spinning chrome sphere shrugs off impacts while outlasting brawlers.",
  },
];

export const STADIUMS: StadiumConfig[] = [
  {
    id: "rail_ring",
    mapId: "rail_ring",
    name: "Rail Ring",
    subtitle: "Map Spec · Speed Rails & Twins",
    arenaShape: "classic_bowl",
    dishRadius: 27.3,
    bowlDepth: 2.95,
    rimHeight: 1.35,
    xtremeRailBoost: 1.30,
    floorFrictionMod: 0.94,
    ringOutOpenings: 2,
    floorHexColor: "#0c1526",
    neonAccentColor: "#22d3ee",
    secondaryNeonColor: "#f59e0b",
    description: "35W (54.6m) arena · 4 arc speed rails, 2 destructible blocks guarding 90°/270° 24° gaps — fast, lots of boosting.",
  },
  {
    id: "pillar_gates",
    mapId: "pillar_gates",
    name: "Pillar Gates",
    subtitle: "Map Spec · Bank Shots & Bounces",
    arenaShape: "classic_bowl",
    dishRadius: 27.3,
    bowlDepth: 2.95,
    rimHeight: 1.35,
    xtremeRailBoost: 1.30,
    floorFrictionMod: 0.94,
    ringOutOpenings: 2,
    floorHexColor: "#0a1722",
    neonAccentColor: "#38bdf8",
    secondaryNeonColor: "#94a3b8",
    description: "35W (54.6m) arena · 4 inner bumper pillars (0.7 restitution) & 2 outer speed rails — bank shots and ricochet plays.",
  },
  {
    id: "crate_cross",
    mapId: "crate_cross",
    name: "Crate Cross",
    subtitle: "Map Spec · Breakable Fortress",
    arenaShape: "classic_bowl",
    dishRadius: 27.3,
    bowlDepth: 2.95,
    rimHeight: 1.35,
    xtremeRailBoost: 1.30,
    floorFrictionMod: 0.94,
    ringOutOpenings: 2,
    floorHexColor: "#141022",
    neonAccentColor: "#f59e0b",
    secondaryNeonColor: "#22d3ee",
    description: "35W (54.6m) arena · 6 breakable 3-HP crate blocks around center pillar & diagonal 45°/225° gaps.",
  },
  {
    id: "twin_orbit",
    mapId: "twin_orbit",
    name: "Twin Orbit",
    subtitle: "Map Spec · Circling & Flanking",
    arenaShape: "classic_bowl",
    dishRadius: 27.3,
    bowlDepth: 2.95,
    rimHeight: 1.35,
    xtremeRailBoost: 1.30,
    floorFrictionMod: 0.94,
    ringOutOpenings: 2,
    floorHexColor: "#0d1226",
    neonAccentColor: "#06b6d4",
    secondaryNeonColor: "#facc15",
    description: "35W (54.6m) arena · 4 paired inner/outer arc rails, 2 pillars, 2 blocks & 135°/315° gaps.",
  },
  {
    id: "cyber_caldera",
    name: "Cyber Caldera",
    subtitle: "Grand Pro X-Stadium",
    arenaShape: "classic_bowl",
    dishRadius: 27.3,
    bowlDepth: 2.95,
    rimHeight: 1.35,
    xtremeRailBoost: 1.08,
    floorFrictionMod: 0.96,
    ringOutOpenings: 3,
    floorHexColor: "#0c1526",
    neonAccentColor: "#00f0ff",
    secondaryNeonColor: "#a3e635",
    description: "35W (54.6m) oversized pro bowl with 3 high-risk Ring-Out pockets and boosted neon X-rail.",
  },
  {
    id: "hyper_vortex",
    name: "Hyper Cyclone X",
    subtitle: "Steep Tornado Funnel",
    arenaShape: "cyclone_ridge",
    dishRadius: 26.2,
    bowlDepth: 3.45,
    rimHeight: 1.28,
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
    dishRadius: 29.5,
    bowlDepth: 2.65,
    rimHeight: 1.55,
    xtremeRailBoost: 0.9,
    floorFrictionMod: 0.84,
    ringOutOpenings: 2,
    floorHexColor: "#0a191a",
    neonAccentColor: "#10b981",
    secondaryNeonColor: "#38bdf8",
    description: "Colossal 29.5m radius arena with 4 armored inner bumper pillars—use Jump+Dash to vault!",
  },
  {
    id: "magma_crucible",
    name: "Magma Crucible",
    subtitle: "Dual-Tier Raised Dais",
    arenaShape: "raised_dais",
    dishRadius: 28.0,
    bowlDepth: 3.15,
    rimHeight: 1.40,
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
    dishRadius: 28.4,
    bowlDepth: 2.85,
    rimHeight: 1.75,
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
      name: "Vulcan Torq",
      layerId: "vulcan_torq",
      discId: "titan_quad",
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

  // Normalize optional custom Forge/Oracle BladeConfig stats to the layer's exact 296 stat budget
  let baseAttack = layer.attackPower;
  let baseDefense = layer.defensePower;
  let baseStamina = layer.staminaRating;
  let baseBurst = layer.burstResistance;
  if (build.customStats) {
    const layerBudget =
      layer.attackPower + layer.defensePower + layer.staminaRating + layer.burstResistance;
    const customBudget = Math.max(
      1,
      build.customStats.attack +
        build.customStats.defense +
        build.customStats.stamina +
        build.customStats.burstResistance
    );
    const scale = layerBudget / customBudget;
    baseAttack = Math.round(build.customStats.attack * scale);
    baseDefense = Math.round(build.customStats.defense * scale);
    baseStamina = Math.round(build.customStats.stamina * scale);
    baseBurst = Math.round(build.customStats.burstResistance * scale);
  }

  const attackForce = Math.round(
    baseAttack + disc.attackDelta + tip.orbitalGrip * 12 + upgrades.attackLevel * 5
  );
  const defenseGuard = Math.round(
    baseDefense + disc.defenseDelta + tip.knockResistance * 14 + upgrades.defenseLevel * 5
  );
  const staminaScore = Math.round(
    baseStamina +
      disc.staminaDelta +
      (1 / tip.staminaEfficiency) * 18 +
      upgrades.staminaLevel * 5
  );

  const burstLockStrength = Math.round(
    baseBurst + disc.burstBonus + tip.balanceStability * 8 + upgrades.burstLockLevel * 6
  );

  const maxRpm = Math.round(
    3420 + (disc.moiFactor - 1.0) * 520 + staminaScore * 6.5 + upgrades.staminaLevel * 80
  );

  const spinDecayMultiplier = Math.min(
    1.18,
    Math.max(
      0.56,
      (tip.staminaEfficiency / (disc.moiFactor * 0.94)) * (1 - upgrades.staminaLevel * 0.04)
    )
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

export { getBladeCombatConfig };

export function getBladeMoveTuning(layerId: string) {
  return getBladeCombatConfig(layerId).moveTuning;
}

export function getBladeMoveSet(layerId: string): BladeComboMove[] {
  return getBladeCombatConfig(layerId).moves;
}
