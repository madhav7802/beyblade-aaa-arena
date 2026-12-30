import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import {
  CareerOpponent,
  CareerSaveData,
  LaunchParams,
  MatchResultSummary,
  StadiumId,
} from "@/types/game";
import {
  CAREER_OPPONENTS,
  computeBuildPhysics,
  getLayerById,
  getStadiumById,
} from "@/data/partsCatalog";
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
import { HubPage } from "@/components/pages/HubPage";
import { GaragePage } from "@/components/pages/GaragePage";
import { ArenaSelectPage } from "@/components/pages/ArenaSelectPage";
import { LaunchPage } from "@/components/pages/LaunchPage";
import { BattlePage } from "@/components/pages/BattlePage";
import { ResultsPage } from "@/components/pages/ResultsPage";
import { QuickBattleView } from "@/components/QuickBattleView";
import { CareerModeView } from "@/components/CareerModeView";
import { TournamentModeView } from "@/components/TournamentModeView";
import { LocalMultiplayerView } from "@/components/LocalMultiplayerView";
import { OnlinePvPView } from "@/components/OnlinePvPView";
import { PracticeArenaView } from "@/components/PracticeArenaView";
import { BeastCheckView } from "@/components/BeastCheckView";
import {
  Coins,
  Compass,
  Cpu,
  Crown,
  Flame,
  Globe,
  Hammer,
  Home,
  Music,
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

export interface AppProps {
  /** When true, keeps navigation inside component state without altering host window.location/history. */
  embedded?: boolean;
  /** Optional starting route when mounted inside another application. */
  initialRoute?: AppRoute;
  /** Optional base URL prefix for `/assets/...` when not using inline assets. */
  assetBaseUrl?: string;
}

export function App(props: AppProps = {}) {
  const isEmbedded = Boolean(
    props.embedded ||
      (typeof window !== "undefined" && window.__SPIRIT_BLADE_EMBEDDED__)
  );
  if (typeof window !== "undefined" && props.assetBaseUrl) {
    window.__SPIRIT_BLADE_ASSET_BASE__ = props.assetBaseUrl;
  }
  if (!isEmbedded && typeof window !== "undefined" && new URLSearchParams(window.location.search).get("beastCheck") === "1") {
    return <BeastCheckView />;
  }
  const [save, setSave] = useState<CareerSaveData>(() => loadSaveData());
  const [selectedTopReady, setSelectedTopReady] = useState<boolean>(true);
  const [selectedArenaReady, setSelectedArenaReady] = useState<boolean>(false);
  const [selectedStadiumId, setSelectedStadiumId] = useState<StadiumId>("cyber_caldera");
  const [selectedOpponentId, setSelectedOpponentId] = useState<string>(CAREER_OPPONENTS[2].id);
  const [aiDifficulty, setAiDifficulty] = useState<number>(0.88);
  const [launchParams, setLaunchParams] = useState<LaunchParams>(() => ({
    power: 88,
    angleDeg: 18,
    spinDir: loadSaveData().p1Build.spinDirection,
    dropRadius: 3.0,
  }));
  const [battleMatchKey, setBattleMatchKey] = useState<number>(1);
  const [lastBattleResult, setLastBattleResult] = useState<MatchResultSummary | null>(null);
  const [lastRewards, setLastRewards] = useState<{ coins: number; xp: number }>({ coins: 0, xp: 0 });
  const [route, setRoute] = useState<AppRoute>(() =>
    isEmbedded
      ? resolveGuardedRoute(props.initialRoute ?? "landing", true, false)
      : typeof window !== "undefined"
      ? resolveGuardedRoute(pathToRoute(window.location.pathname), true, false)
      : "landing"
  );
  const [wipeKey, setWipeKey] = useState<number>(0);

  useEffect(() => {
    if (isEmbedded || typeof window === "undefined") return;
    const expectedPath = routeToPath(route);
    if (window.location.pathname !== expectedPath) {
      window.history.replaceState({ route }, "", expectedPath);
    }
  }, [isEmbedded, route]);

  const navigate = useCallback(
    (target: AppRoute, overrides?: { topReady?: boolean; arenaReady?: boolean }) => {
      const topOk = overrides?.topReady ?? selectedTopReady;
      const arenaOk = overrides?.arenaReady ?? selectedArenaReady;
      const resolved = resolveGuardedRoute(target, topOk, arenaOk);
      if (resolved === route) return;
      const nextPath = routeToPath(resolved);
      if (!isEmbedded && typeof window !== "undefined" && window.location.pathname !== nextPath) {
        window.history.pushState({ route: resolved }, "", nextPath);
      }
      setWipeKey((k) => k + 1);
      window.setTimeout(() => {
        setRoute(resolved);
      }, 135);
    },
    [isEmbedded, route, selectedTopReady, selectedArenaReady]
  );

  useEffect(() => {
    if (isEmbedded) return;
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
  }, [isEmbedded, selectedTopReady, selectedArenaReady]);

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
    { id: "garage", label: "Garage", icon: Wrench },
    { id: "arena", label: "Arena", icon: Compass },
    { id: "quick", label: "Quick Battle", icon: Swords },
    { id: "career", label: "Career", icon: Crown },
    { id: "tournament", label: "Tournament", icon: Trophy },
    { id: "local_pvp", label: "Local 2P", icon: Users },
    { id: "online_pvp", label: "Online PvP", icon: Globe },
    { id: "practice", label: "Practice", icon: Cpu },
    ...(forgeEnabled ? [{ id: "forge" as AppRoute, label: "THE FORGE", icon: Hammer }] : []),
    ...(oracleEnabled ? [{ id: "oracle" as AppRoute, label: "SPIRIT", icon: Sparkles }] : []),
  ];

  const selectedStadium = getStadiumById(selectedStadiumId);
  const selectedOpponent =
    CAREER_OPPONENTS.find((o) => o.id === selectedOpponentId) ?? CAREER_OPPONENTS[2];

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
              <div className="max-w-[1680px] mx-auto px-3 py-1.5 flex flex-wrap items-center justify-between gap-2">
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
      <main className={hideMenu ? "flex-1 w-full" : "flex-1 max-w-[1680px] w-full mx-auto px-3 py-2.5"}>
        {screen === "hub" && (
          <HubPage
            save={battleSave}
            activeLayer={p1Layer}
            physics={p1Physics}
            arenaChosen={selectedArenaReady}
            forgeEnabled={forgeEnabled}
            oracleEnabled={oracleEnabled}
            onNavigate={(r) => navigate(r)}
          />
        )}

        {screen === "garage" && (
          <GaragePage
            save={battleSave}
            onUpdateSave={(next) => {
              setSelectedTopReady(true);
              setSave({
                ...next,
                activeBladeConfig: buildToBladeConfig(next.p1Build, "catalog"),
              });
            }}
            onSelectArena={() => {
              setSelectedTopReady(true);
              navigate("arena", { topReady: true });
            }}
            onBackHub={() => navigate("hub")}
          />
        )}

        {screen === "arena" && (
          <ArenaSelectPage
            selectedStadiumId={selectedStadiumId}
            selectedOpponentId={selectedOpponentId}
            aiDifficulty={aiDifficulty}
            onSelectStadium={(id) => {
              setSelectedStadiumId(id);
              setSelectedArenaReady(true);
            }}
            onSelectOpponent={(id) => setSelectedOpponentId(id)}
            onSelectDifficulty={(d) => setAiDifficulty(d)}
            onBackGarage={() => navigate("garage")}
            onProceedLaunch={() => {
              setSelectedTopReady(true);
              setSelectedArenaReady(true);
              navigate("launch", { topReady: true, arenaReady: true });
            }}
          />
        )}

        {screen === "launch" && (
          <LaunchPage
            build={battleBuild}
            stats={p1Physics}
            stadium={selectedStadium}
            opponent={selectedOpponent}
            launch={launchParams}
            onChangeLaunch={(next) => setLaunchParams(next)}
            onChangeSpin={(dir) =>
              setSave((prev) => ({
                ...prev,
                p1Build: { ...prev.p1Build, spinDirection: dir },
                activeBladeConfig: buildToBladeConfig(
                  { ...prev.p1Build, spinDirection: dir },
                  "catalog"
                ),
              }))
            }
            onBackArena={() => navigate("arena")}
            onStartBattle={() => {
              setSelectedTopReady(true);
              setSelectedArenaReady(true);
              setBattleMatchKey((k) => k + 1);
              navigate("battle", { topReady: true, arenaReady: true });
            }}
          />
        )}

        {screen === "battle" && (
          <BattlePage
            save={battleSave}
            stadium={selectedStadium}
            opponent={selectedOpponent}
            aiDifficulty={aiDifficulty}
            launch={launchParams}
            matchKey={battleMatchKey}
            onFinishMatch={(res) => {
              const won = res.winner === "p1";
              const coins = won ? 110 : 30;
              const xp = won ? 85 : 25;
              recordMatchOutcome(res, coins, xp);
              setLastBattleResult(res);
              setLastRewards({ coins, xp });
              navigate("results");
            }}
            onExitArena={() => navigate("hub")}
          />
        )}

        {screen === "results" && (
          <ResultsPage
            result={lastBattleResult}
            playerName={battleBuild.name}
            opponentName={selectedOpponent.bladerName}
            stadiumName={selectedStadium.name}
            coinsEarned={lastRewards.coins}
            xpEarned={lastRewards.xp}
            onRematch={() => {
              setBattleMatchKey((k) => k + 1);
              navigate("battle", { topReady: true, arenaReady: true });
            }}
            onTuneLaunch={() => navigate("launch")}
            onReturnHub={() => navigate("hub")}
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
      </main>
        </>
      )}
    </div>
  );
}

export default App;
