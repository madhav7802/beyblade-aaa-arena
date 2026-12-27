import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import {
  CareerOpponent,
  CareerSaveData,
  GameMode,
  MatchResultSummary,
} from "@/types/game";
import { computeBuildPhysics, getLayerById } from "@/data/partsCatalog";
import {
  applyXpAndLevel,
  loadSaveData,
  persistSaveData,
  readActiveBladeConfig,
  writeBladeConfigToSave,
} from "@/store/gameState";
import { bladeConfigToBuild, buildToBladeConfig } from "@/schema/bladeConfig";
import { isFeatureEnabled } from "@/config/featureFlags";
import { soundEngine } from "@/audio/SoundEngine";
import {
  AppRoute,
  pathToRoute,
  resolveGuardedRoute,
  routeToPath,
  shouldHideMainMenu,
} from "@/router/routes";
import { LandingPage } from "@/components/pages/LandingPage";
import { GarageView } from "@/components/GarageView";
import { QuickBattleView } from "@/components/QuickBattleView";
import { CareerModeView } from "@/components/CareerModeView";
import { TournamentModeView } from "@/components/TournamentModeView";
import { LocalMultiplayerView } from "@/components/LocalMultiplayerView";
import { OnlinePvPView } from "@/components/OnlinePvPView";
import { PracticeArenaView } from "@/components/PracticeArenaView";
import { BladePreview3D } from "@/components/BladePreview3D";
import { BeastCheckView } from "@/components/BeastCheckView";
import {
  Coins,
  Cpu,
  Crown,
  Flame,
  Globe,
  Hammer,
  Home,
  Music,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  Users,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";

const LazyForgeView = lazy(() => import("@/components/ForgeView"));
const LazySpiritOracleView = lazy(() => import("@/components/SpiritOracleView"));

export function App() {
  if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("beastCheck") === "1") {
    return <BeastCheckView />;
  }
  const [save, setSave] = useState<CareerSaveData>(() => loadSaveData());
  const [selectedTopReady] = useState<boolean>(true);
  const [selectedArenaReady] = useState<boolean>(false);
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window !== "undefined"
      ? resolveGuardedRoute(pathToRoute(window.location.pathname), true, false)
      : "landing"
  );
  const [wipeKey, setWipeKey] = useState<number>(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const expectedPath = routeToPath(route);
    if (window.location.pathname !== expectedPath) {
      window.history.replaceState({ route }, "", expectedPath);
    }
  }, [route]);

  const navigate = useCallback(
    (target: AppRoute) => {
      const resolved = resolveGuardedRoute(target, selectedTopReady, selectedArenaReady);
      if (resolved === route) return;
      const nextPath = routeToPath(resolved);
      if (typeof window !== "undefined" && window.location.pathname !== nextPath) {
        window.history.pushState({ route: resolved }, "", nextPath);
      }
      setWipeKey((k) => k + 1);
      window.setTimeout(() => {
        setRoute(resolved);
      }, 135);
    },
    [route, selectedTopReady, selectedArenaReady]
  );

  useEffect(() => {
    const onPopState = () => {
      const next = resolveGuardedRoute(
        pathToRoute(window.location.pathname),
        selectedTopReady,
        selectedArenaReady
      );
      setWipeKey((k) => k + 1);
      setRoute(next);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [selectedTopReady, selectedArenaReady]);

  const setScreen = navigate;

  useEffect(() => {
    persistSaveData(save);
    soundEngine.configure(save.audio.sfxEnabled, save.audio.bgmEnabled, save.audio.volume);
  }, [save]);

  const recordMatchOutcome = (
    res: MatchResultSummary,
    coinsEarned: number,
    xpEarned: number,
    extraCareerId?: string,
    isTournamentWin?: boolean
  ) => {
    setSave((prev) => {
      const won = res.winner === "p1";
      let next: CareerSaveData = {
        ...prev,
        coins: prev.coins + coinsEarned,
        defeatedCareerIds:
          extraCareerId && won && !prev.defeatedCareerIds.includes(extraCareerId)
            ? [...prev.defeatedCareerIds, extraCareerId]
            : prev.defeatedCareerIds,
        stats: {
          ...prev.stats,
          wins: prev.stats.wins + (won ? 1 : 0),
          losses: prev.stats.losses + (!won ? 1 : 0),
          burstFinishes:
            prev.stats.burstFinishes + (won && res.finishType === "BURST_FINISH" ? 1 : 0),
          ringOuts: prev.stats.ringOuts + (won && res.finishType === "RING_OUT" ? 1 : 0),
          spinFinishes:
            prev.stats.spinFinishes + (won && res.finishType === "SPIN_FINISH" ? 1 : 0),
          tournamentTitles: prev.stats.tournamentTitles + (isTournamentWin ? 1 : 0),
        },
      };
      next = applyXpAndLevel(next, xpEarned);
      return next;
    });
  };

  const handleCareerVictory = (opp: CareerOpponent, res: MatchResultSummary) => {
    recordMatchOutcome(res, opp.rewardCoins, opp.rewardXp, opp.id);
  };

  const forgeEnabled = isFeatureEnabled("theForge");
  const oracleEnabled = isFeatureEnabled("spiritOracle");
  const activeConfig = readActiveBladeConfig(save);
  const battleBuild = bladeConfigToBuild(activeConfig);
  const battleSave: CareerSaveData = { ...save, p1Build: battleBuild };

  const p1Physics = computeBuildPhysics(battleBuild, save.upgrades);
  const p1Layer = getLayerById(battleBuild.layerId);

  const navModes: Array<{
    id: AppRoute;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: "hub", label: "Hub", icon: Home },
    { id: "quick", label: "Quick Battle", icon: Swords },
    { id: "career", label: "Career", icon: Crown },
    { id: "tournament", label: "Tournament", icon: Trophy },
    { id: "local_pvp", label: "Local 2P", icon: Users },
    { id: "online_pvp", label: "Online PvP", icon: Globe },
    { id: "practice", label: "Practice", icon: Cpu },
    { id: "garage", label: "Garage", icon: Wrench },
    ...(forgeEnabled ? [{ id: "forge" as AppRoute, label: "THE FORGE", icon: Hammer }] : []),
    ...(oracleEnabled ? [{ id: "oracle" as AppRoute, label: "SPIRIT", icon: Sparkles }] : []),
  ];

  const modeCards: Array<{
    id: GameMode;
    title: string;
    subtitle: string;
    desc: string;
    accent: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: "quick",
      title: "Quick Battle",
      subtitle: "Instant 3D Clash",
      desc: "Pick any stadium dish, tune launch power & angle, and duel AI rivals immediately.",
      accent: "from-cyan-500/20 to-blue-600/10 border-cyan-500/40",
      icon: Swords,
    },
    {
      id: "career",
      title: "Career Mode",
      subtitle: "5-Rank Pro Circuit",
      desc: "Defeat District Rookies up to Zero Eclipse to earn Credits, XP, and unlockables.",
      accent: "from-amber-500/20 to-orange-600/10 border-amber-500/40",
      icon: Crown,
    },
    {
      id: "tournament",
      title: "Tournament Cup",
      subtitle: "8-Blader Elimination",
      desc: "Fight through Quarterfinals, Semifinals, and Grand Final for the Championship Cup.",
      accent: "from-purple-500/20 to-fuchsia-600/10 border-purple-500/40",
      icon: Trophy,
    },
    {
      id: "local_pvp",
      title: "Local Multiplayer",
      subtitle: "2P Shared Keyboard",
      desc: "Simultaneous P1 (Arrows+Z/X/C+Space+E) vs P2 (WASD+F/G/Y+T+R) head-to-head arena clash.",
      accent: "from-rose-500/20 to-pink-600/10 border-rose-500/40",
      icon: Users,
    },
    {
      id: "online_pvp",
      title: "Online PvP",
      subtitle: "Room-Code Network Sync",
      desc: "Connect over WebSocket Relay or Multi-Tab Channel with synchronized controls & launches.",
      accent: "from-sky-500/20 to-indigo-600/10 border-sky-500/40",
      icon: Globe,
    },
    {
      id: "practice",
      title: "Practice Arena",
      subtitle: "Live Physics Telemetry",
      desc: "Test MOI, friction, dash trajectories & Spirit Ultimates with live vector stats.",
      accent: "from-emerald-500/20 to-teal-600/10 border-emerald-500/40",
      icon: Cpu,
    },
  ];

  const screen = route;
  const hideMenu = shouldHideMainMenu(route);

  return (
    <div className="min-h-screen bg-[color:var(--sb-navy-deep)] bg-cyber-grid text-slate-100 flex flex-col">
      {/* 300ms Cyan-Violet Slash-Wipe Route Transition */}
      {wipeKey > 0 && (
        <div key={wipeKey} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 overflow-hidden">
          <div className="animate-sb-wipe absolute inset-y-0 -left-12 w-[125%] bg-[image:var(--sb-gradient-brand)] shadow-[0_0_50px_rgba(34,211,238,0.6)]" />
        </div>
      )}

      {route === "landing" ? (
        <LandingPage
          save={battleSave}
          activeLayer={p1Layer}
          activeBuildName={battleBuild.name}
          activeStats={p1Physics}
          onToggleSfx={() =>
            setSave((s) => ({ ...s, audio: { ...s.audio, sfxEnabled: !s.audio.sfxEnabled } }))
          }
          onToggleBgm={() =>
            setSave((s) => ({ ...s, audio: { ...s.audio, bgmEnabled: !s.audio.bgmEnabled } }))
          }
          onEnterArena={() => navigate("hub")}
        />
      ) : (
        <>
          {/* Shared Spirit Blade Header (hidden on Landing, Launch, and Battle) */}
          {!hideMenu && (
            <header className="sticky top-0 z-40 border-b border-[color:var(--sb-border-neon)] bg-[color:var(--sb-navy-deep)]/95 backdrop-blur-md">
              <div className="max-w-7xl mx-auto px-4 py-2 flex flex-wrap items-center justify-between gap-3">
                {/* Brand Logo */}
                <button
                  onClick={() => navigate("landing")}
                  className="flex items-center gap-2.5 text-left cursor-pointer group"
                >
                  <div className="w-8 h-8 sb-slant rounded-lg bg-[image:var(--sb-gradient-brand)] flex items-center justify-center shadow-[var(--sb-glow-cyan)] group-hover:scale-105 transition">
                    <Flame className="w-4 h-4 text-slate-950" />
                  </div>
                  <div>
                    <div className="sb-heading text-sm text-white leading-none">
                      SPIRIT <span className="text-[color:var(--sb-cyan)]">BLADE</span>
                    </div>
                    <div className="text-[9px] tracking-[0.22em] uppercase text-cyan-300/75 mt-0.5">
                      Arena Circuit
                    </div>
                  </div>
                </button>

                {/* Compact Segmented Nav Strip */}
                <nav className="flex flex-wrap items-center gap-1 bg-[color:var(--sb-navy)]/85 border border-slate-800/90 rounded-xl p-1">
                  {navModes.map((m) => {
                    const Icon = m.icon;
                    const active = screen === m.id;
                    return (
                      <button
                        key={m.id}
                        onClick={() => setScreen(m.id)}
                        className={`px-2.5 py-1.5 rounded-lg text-[11px] font-display font-bold uppercase tracking-wider flex items-center gap-1.5 transition cursor-pointer ${
                          active
                            ? "bg-[image:var(--sb-gradient-brand)] text-slate-950 shadow-[0_0_14px_rgba(34,211,238,0.45)]"
                            : "text-slate-400 hover:bg-slate-800/80 hover:text-white"
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span className="hidden sm:inline">{m.label}</span>
                      </button>
                    );
                  })}
                </nav>

          {/* Compact Blader Status & Audio */}
          <div className="flex items-center gap-1.5 text-[11px]">
            <div className="px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-400/30 text-amber-300 font-mono-tech font-bold flex items-center gap-1">
              <Coins className="w-3 h-3" /> {save.coins}
            </div>
            <div className="hidden md:flex px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 text-cyan-300 font-mono-tech font-bold">
              LV {save.level} · {save.stats.wins}W-{save.stats.losses}L
            </div>

            <button
              title="Toggle SFX"
              onClick={() =>
                setSave((s) => ({ ...s, audio: { ...s.audio, sfxEnabled: !s.audio.sfxEnabled } }))
              }
              className={`p-1.5 rounded-lg border cursor-pointer transition ${
                save.audio.sfxEnabled
                  ? "bg-slate-900 border-cyan-500/40 text-cyan-300"
                  : "bg-slate-950 border-slate-800 text-slate-500"
              }`}
            >
              {save.audio.sfxEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            <button
              title="Toggle Synth BGM"
              onClick={() =>
                setSave((s) => ({ ...s, audio: { ...s.audio, bgmEnabled: !s.audio.bgmEnabled } }))
              }
              className={`p-1.5 rounded-lg border cursor-pointer transition ${
                save.audio.bgmEnabled
                  ? "bg-slate-900 border-purple-500/40 text-purple-300"
                  : "bg-slate-950 border-slate-800 text-slate-500"
              }`}
            >
              <Music className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>
          )}

      {/* Main Content Stage */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-4">
        {screen === "hub" && (
          <div className="space-y-5">
            {/* Hero Active Blade Spotlight */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 hud-chamfer bg-gradient-to-br from-slate-900/95 via-slate-950 to-cyan-950/25 border border-cyan-500/25 p-5 shadow-2xl">
              <div className="lg:col-span-7 flex flex-col justify-between space-y-4">
                <div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 -skew-x-6 bg-cyan-500/15 border border-cyan-400/35 text-cyan-300 text-[10px] font-display font-bold uppercase tracking-widest mb-2.5">
                    <Sparkles className="w-3 h-3 skew-x-6" />
                    <span className="skew-x-6">120Hz Physics · HDR Battle Arena</span>
                  </div>
                  <h1 className="font-display text-4xl md:text-5xl font-black italic tracking-tight text-white uppercase leading-[1.02]">
                    LET IT RIP IN <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 to-sky-300">REAL-TIME 3D</span>
                  </h1>
                  <p className="text-xs md:text-sm text-slate-300/90 mt-2.5 max-w-xl leading-relaxed">
                    Customize every Energy Layer, Forge Disc, Performance Tip, and Core Upgrade to tune real angular momentum, tip grip, and Burst Integrity across 6 competitive modes.
                  </p>
                </div>

                {/* Active Equipped Build Strip */}
                <div className="hud-chamfer bg-slate-950/90 border border-slate-800 p-3.5 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    {p1Layer.emblemTexture && (
                      <img
                        src={p1Layer.emblemTexture}
                        alt={p1Layer.name}
                        className="w-11 h-11 rounded-lg object-cover border border-cyan-400/40"
                      />
                    )}
                    <div>
                      <div className="text-[9px] uppercase tracking-[0.18em] text-slate-400 font-semibold">
                        Active Tournament Loadout
                      </div>
                      <div className="font-display text-base font-black text-white">
                        {battleBuild.name}{" "}
                        <span className="text-[11px] font-bold text-cyan-400 ml-1">
                          [{p1Physics.bladeClass} · {p1Physics.totalMassGrams}g]
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono-tech">
                        PWR {p1Physics.powerRank} · {p1Physics.maxRpm} RPM · {battleBuild.spinDirection.toUpperCase()}
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => setScreen("garage")}
                      className="px-3.5 py-2 -skew-x-6 bg-slate-800 hover:bg-slate-700 border border-slate-600 text-white font-display font-bold text-xs uppercase flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <Wrench className="w-3.5 h-3.5 text-cyan-400 skew-x-6" />
                      <span className="skew-x-6">Garage</span>
                    </button>
                    <button
                      onClick={() => setScreen("quick")}
                      className="px-5 py-2 -skew-x-6 bg-gradient-to-r from-cyan-400 to-blue-500 hover:from-cyan-300 hover:to-blue-400 text-slate-950 font-display font-black text-xs uppercase tracking-wider flex items-center gap-1.5 cursor-pointer shadow-[0_0_20px_rgba(34,211,238,0.35)] transition"
                    >
                      <Swords className="w-3.5 h-3.5 skew-x-6" />
                      <span className="skew-x-6">Enter Stadium</span>
                    </button>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-5">
                <BladePreview3D build={battleBuild} heightClass="h-60 lg:h-68" />
              </div>
            </div>

            {/* Tidy 6 Game Modes Grid */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <h2 className="font-display text-sm font-black uppercase tracking-[0.18em] text-slate-200 flex items-center gap-2">
                  <Shield className="w-4 h-4 text-cyan-400" /> Game Modes
                </h2>
                <span className="text-[11px] font-mono-tech text-slate-400">
                  BURSTS: {save.stats.burstFinishes} · RING-OUTS: {save.stats.ringOuts} · CUPS: {save.stats.tournamentTitles}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {modeCards.map((card) => {
                  const Icon = card.icon;
                  return (
                    <button
                      key={card.id}
                      onClick={() => setScreen(card.id)}
                      className={`text-left hud-chamfer bg-slate-900/90 hover:bg-slate-900 border border-slate-800 hover:border-cyan-400/50 p-4 transition transform hover:-translate-y-0.5 hover:shadow-[0_0_24px_rgba(34,211,238,0.12)] cursor-pointer flex flex-col justify-between group`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-2.5">
                          <div className={`w-9 h-9 rounded-lg bg-gradient-to-br ${card.accent} border flex items-center justify-center`}>
                            <Icon className="w-4 h-4 text-white" />
                          </div>
                          <span className="text-[9px] font-display font-bold uppercase tracking-widest text-slate-300 bg-slate-950 border border-slate-800 px-2 py-0.5 rounded">
                            {card.subtitle}
                          </span>
                        </div>
                        <h3 className="font-display text-lg font-black text-white uppercase tracking-wide group-hover:text-cyan-300 transition">
                          {card.title}
                        </h3>
                        <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                          {card.desc}
                        </p>
                      </div>
                      <div className="mt-3 text-[11px] font-display font-bold uppercase text-cyan-400 tracking-widest flex items-center gap-1">
                        Launch Mode <span className="group-hover:translate-x-1 transition">→</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {screen === "garage" && (
          <GarageView
            save={battleSave}
            onUpdateSave={(next) =>
              setSave({
                ...next,
                activeBladeConfig: buildToBladeConfig(next.p1Build, "catalog"),
              })
            }
          />
        )}

        {screen === "forge" && forgeEnabled && (
          <Suspense
            fallback={
              <div className="hud-chamfer bg-slate-900/90 border border-cyan-500/25 p-8 text-center text-xs font-display uppercase tracking-widest text-cyan-300">
                Loading The Forge...
              </div>
            }
          >
            <LazyForgeView
              save={battleSave}
              activeConfig={activeConfig}
              onSaveBladeConfig={(cfg) => setSave((prev) => writeBladeConfigToSave(prev, cfg))}
              onEnterArena={() => setScreen("quick")}
            />
          </Suspense>
        )}

        {screen === "oracle" && oracleEnabled && (
          <Suspense
            fallback={
              <div className="hud-chamfer bg-slate-900/90 border border-purple-500/25 p-8 text-center text-xs font-display uppercase tracking-widest text-purple-300">
                Channeling Spirit Oracle...
              </div>
            }
          >
            <LazySpiritOracleView
              save={battleSave}
              activeConfig={activeConfig}
              onSaveBladeConfig={(cfg) => setSave((prev) => writeBladeConfigToSave(prev, cfg))}
              onEnterArena={() => setScreen("quick")}
            />
          </Suspense>
        )}

        {screen === "quick" && (
          <QuickBattleView
            save={battleSave}
            onRecordMatch={(res, coins, xp) => recordMatchOutcome(res, coins, xp)}
          />
        )}

        {screen === "career" && (
          <CareerModeView
            save={battleSave}
            onCareerVictory={handleCareerVictory}
            onRecordLoss={(res) => recordMatchOutcome(res, 30, 25)}
          />
        )}

        {screen === "tournament" && (
          <TournamentModeView
            save={battleSave}
            onTournamentReward={(champion, res) => {
              if (res) {
                recordMatchOutcome(
                  res,
                  champion ? 520 : res.winner === "p1" ? 130 : 35,
                  champion ? 350 : 85,
                  undefined,
                  champion
                );
              }
            }}
          />
        )}

        {screen === "local_pvp" && <LocalMultiplayerView save={battleSave} onUpdateSave={setSave} />}

        {screen === "online_pvp" && (
          <OnlinePvPView
            save={battleSave}
            onRecordOnlineWin={(won) =>
              setSave((prev) =>
                applyXpAndLevel(
                  {
                    ...prev,
                    coins: prev.coins + (won ? 140 : 40),
                    stats: {
                      ...prev.stats,
                      wins: prev.stats.wins + (won ? 1 : 0),
                      losses: prev.stats.losses + (!won ? 1 : 0),
                    },
                  },
                  won ? 90 : 30
                )
              )
            }
          />
        )}

        {screen === "practice" && <PracticeArenaView save={battleSave} />}

        {(screen === "arena" || screen === "launch" || screen === "results") && (
          <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] p-8 text-center space-y-4">
            <h2 className="sb-heading text-2xl text-white">
              {screen === "arena"
                ? "Stadium Arena Select"
                : screen === "launch"
                ? "Launch Setup"
                : "Match Results"}
            </h2>
            <p className="text-xs text-slate-300 max-w-md mx-auto">
              Choose your game mode from the Hub or head to Garage while this dedicated step page is queued next.
            </p>
            <div className="flex justify-center gap-3">
              <button
                type="button"
                onClick={() => navigate("hub")}
                className="sb-slant sb-heading px-5 py-2 bg-[image:var(--sb-gradient-brand)] text-slate-950 text-xs cursor-pointer"
              >
                <span className="inline-block">Return to Hub</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("quick")}
                className="sb-slant sb-heading px-5 py-2 bg-[color:var(--sb-navy)] border border-[color:var(--sb-border-neon)] text-cyan-200 text-xs cursor-pointer"
              >
                <span className="inline-block">Quick Battle</span>
              </button>
            </div>
          </div>
        )}
      </main>
        </>
      )}
    </div>
  );
}

export default App;
