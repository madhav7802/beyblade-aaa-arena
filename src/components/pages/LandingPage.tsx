import React, { useEffect, useState } from "react";
import { ArrowRight, Coins, Flame, Music, Shield, Sparkles, Volume2, VolumeX } from "lucide-react";
import { CareerSaveData, ComputedPhysicsStats, EnergyLayer } from "@/types/game";
import { SlantButton } from "@/components/ui/SlantButton";
import { resolveAssetUrl } from "@/config/assets";

const HERO_SHOWCASE = [
  {
    id: "cyan",
    name: "Cyan Beast",
    blade: "Aegis Leviathan",
    tag: "DEFENSE",
    accent: "#22d3ee",
    image: "/assets/cutscenes/cutscene-cyan-beast.jpg",
    line: "Jagged cyan lightning & electric blink zigzags",
  },
  {
    id: "tiger",
    name: "Red Tiger",
    blade: "Inferno Drake",
    tag: "OFFENSE",
    accent: "#ff5a1f",
    image: "/assets/cutscenes/cutscene-red-tiger.jpg",
    line: "Twin slash arcs & ferocious double-strike pounces",
  },
  {
    id: "lion",
    name: "Gold Lion",
    blade: "Chronos Prism",
    tag: "BALANCE",
    accent: "#facc15",
    image: "/assets/cutscenes/cutscene-gold-lion.jpg",
    line: "Golden shockwave & center-anchor roar push",
  },
  {
    id: "wolf",
    name: "Silver Wolf",
    blade: "Eclipse Scythe",
    tag: "STAMINA",
    accent: "#a855f7",
    image: "/assets/cutscenes/cutscene-silver-wolf.jpg",
    line: "Violet crescent arcs & circling rear ambush",
  },
  {
    id: "bull",
    name: "Bronze Bull",
    blade: "Raijin Fang EX",
    tag: "OFFENSE",
    accent: "#22d3ee",
    image: "/assets/cutscenes/cutscene-bronze-bull.jpg",
    line: "Runic armor shards & unstoppable rail charges",
  },
];

interface LandingPageProps {
  save: CareerSaveData;
  activeLayer: EnergyLayer;
  activeBuildName: string;
  activeStats: ComputedPhysicsStats;
  onToggleSfx: () => void;
  onToggleBgm: () => void;
  onEnterArena: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  save,
  activeLayer,
  activeBuildName,
  activeStats,
  onToggleSfx,
  onToggleBgm,
  onEnterArena,
}) => {
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setSlideIdx((idx) => (idx + 1) % HERO_SHOWCASE.length);
    }, 3600);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        onEnterArena();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onEnterArena]);

  const featured = HERO_SHOWCASE[slideIdx];

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[color:var(--sb-navy-deep)] text-slate-100 flex flex-col justify-between p-4 sm:p-8">
      {/* Cyber Grid + Cyan/Violet Ambient Radial Glows */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 bg-cyber-grid opacity-80" />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -top-44 left-1/3 -translate-x-1/2 h-[540px] w-[760px] rounded-full bg-cyan-500/16 blur-[140px]"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -bottom-44 right-0 h-[480px] w-[580px] rounded-full bg-violet-600/20 blur-[140px]"
      />

      {/* Minimal Landing Header (Unified Spirit Blade Brand + Audio Controls) */}
      <header className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 sb-slant rounded-lg bg-[image:var(--sb-gradient-brand)] flex items-center justify-center shadow-[var(--sb-glow-cyan)]">
            <Flame className="w-4 h-4 text-slate-950" />
          </div>
          <div>
            <div className="sb-heading text-base sm:text-lg text-white leading-none">
              SPIRIT <span className="bg-[image:var(--sb-gradient-brand)] bg-clip-text text-transparent">BLADE</span>
            </div>
            <div className="font-mono-tech text-[10px] tracking-[0.22em] uppercase text-cyan-300/80 mt-0.5">
              Competitive 3D Blade Arena
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[color:var(--sb-navy)]/85 border border-[color:var(--sb-border-neon)] text-[11px] font-mono-tech">
            <span className="text-cyan-300 font-bold">LV {save.level}</span>
            <span className="text-slate-600">·</span>
            <span className="text-slate-300">{save.stats.wins}W-{save.stats.losses}L</span>
            <span className="text-slate-600">·</span>
            <span className="text-amber-300 font-bold inline-flex items-center gap-1">
              <Coins className="w-3 h-3" /> {save.coins}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleSfx}
            aria-label="Toggle SFX"
            className={`p-2 rounded-lg border cursor-pointer transition ${
              save.audio.sfxEnabled
                ? "bg-[color:var(--sb-navy)] border-cyan-400/45 text-cyan-300"
                : "bg-slate-950 border-slate-800 text-slate-500"
            }`}
          >
            {save.audio.sfxEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleBgm}
            aria-label="Toggle Synth BGM"
            className={`p-2 rounded-lg border cursor-pointer transition ${
              save.audio.bgmEnabled
                ? "bg-[color:var(--sb-navy)] border-violet-400/50 text-violet-300"
                : "bg-slate-950 border-slate-800 text-slate-500"
            }`}
          >
            <Music className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Hero Section */}
      <main className="relative z-10 my-auto py-8 max-w-6xl w-full mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        {/* Left Copy + CTA */}
        <div className="lg:col-span-6 space-y-6">
          <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-gradient-to-r from-cyan-500/15 to-violet-500/20 border border-cyan-400/35 text-[11px] font-mono-tech tracking-[0.22em] text-cyan-200 uppercase">
            <Sparkles className="w-3.5 h-3.5 text-violet-300" />
            <span>120Hz Physics · 3D Beast Awakening</span>
          </div>

          <div>
            <h1 className="sb-heading text-5xl sm:text-6xl lg:text-7xl font-black text-white leading-[0.95] drop-shadow-[0_0_28px_rgba(34,211,238,0.28)]">
              SPIRIT <br />
              <span className="bg-[image:var(--sb-gradient-brand)] bg-clip-text text-transparent">
                BLADE
              </span>
            </h1>
            <p className="mt-4 text-sm sm:text-base text-slate-300/90 max-w-xl leading-relaxed">
              Forge your spinning top, master 360° evasive dodges and directional dashes, and unleash awakened Spirit Beasts inside reactive industrial stadiums.
            </p>
          </div>

          {/* Primary Slanted Action + Secondary Quick Summary */}
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <SlantButton
              type="button"
              variant="primary"
              onClick={onEnterArena}
              className="px-8 py-4 text-sm sm:text-base"
            >
              <span>Enter the Arena</span>
              <ArrowRight className="w-4 h-4" />
            </SlantButton>

            <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] px-4 py-2.5 flex items-center gap-3">
              {activeLayer.emblemTexture && (
                <img
                  src={resolveAssetUrl(activeLayer.emblemTexture)}
                  alt={activeLayer.name}
                  className="w-9 h-9 rounded object-cover border border-cyan-400/40"
                />
              )}
              <div>
                <div className="text-[9px] font-mono-tech uppercase tracking-widest text-cyan-300/80">
                  Equipped Top
                </div>
                <div className="sb-heading text-sm text-white">
                  {activeBuildName}{" "}
                  <span className="text-violet-300 text-[11px] font-normal ml-1">
                    PWR {activeStats.powerRank}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[11px] font-mono-tech text-slate-400 pt-1">
            <span className="inline-flex items-center gap-1.5">
              <Shield className="w-3.5 h-3.5 text-cyan-400" />
              Dash &gt; Feint &gt; Guard Combat
            </span>
            <span className="text-slate-700">·</span>
            <span>X+Arrows 360° Dodge</span>
            <span className="text-slate-700">·</span>
            <span>Saved Progress Active</span>
          </div>
        </div>

        {/* Right Cinematic 16:9 Battle Art Stage */}
        <div className="lg:col-span-6">
          <div
            className="hud-chamfer sb-glass border p-3 transition-colors duration-300"
            style={{
              borderColor: `${featured.accent}55`,
              boxShadow: `0 0 42px ${featured.accent}24, inset 0 0 24px rgba(4,8,22,0.75)`,
            }}
          >
            <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-slate-950">
              <img
                key={featured.id}
                src={resolveAssetUrl(featured.image)}
                alt={featured.name}
                className="w-full h-full object-cover animate-cutscene-art"
              />
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#040816]/90 via-transparent to-transparent" />

              {/* Bottom Art Overlay Strip */}
              <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-3">
                <div>
                  <div className="inline-flex items-center gap-1.5 mb-1">
                    <span
                      className="px-2 py-0.5 sb-slant text-[10px] font-mono-tech font-bold text-slate-950 uppercase"
                      style={{ backgroundColor: featured.accent }}
                    >
                      <span className="inline-block">{featured.tag}</span>
                    </span>
                    <span className="text-[11px] font-mono-tech text-slate-300 uppercase">
                      {featured.blade}
                    </span>
                  </div>
                  <h2 className="sb-heading text-xl sm:text-2xl text-white">
                    {featured.name}
                  </h2>
                  <p className="text-xs text-slate-300/90">{featured.line}</p>
                </div>
              </div>
            </div>

            {/* Blade Selector Pills */}
            <div className="mt-3 flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-1.5">
                {HERO_SHOWCASE.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSlideIdx(idx)}
                    className={`px-2.5 py-1 rounded text-[10px] font-mono-tech uppercase cursor-pointer transition border ${
                      idx === slideIdx
                        ? "text-slate-950 font-bold border-white/60"
                        : "bg-slate-950/80 text-slate-400 border-slate-800 hover:text-white"
                    }`}
                    style={idx === slideIdx ? { backgroundColor: item.accent } : undefined}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
              <span className="hidden sm:inline text-[10px] font-mono-tech text-slate-500 uppercase">
                Press Enter ↵
              </span>
            </div>
          </div>
        </div>
      </main>

      {/* Subtle Bottom System Footer */}
      <footer className="relative z-10 max-w-6xl w-full mx-auto flex items-center justify-between text-[11px] font-mono-tech text-slate-500 border-t border-cyan-500/10 pt-3">
        <span>SPIRIT BLADE · ARENA ENGINE</span>
        <span>PRESS ENTER THE ARENA TO SELECT YOUR MODE</span>
      </footer>
    </div>
  );
};
