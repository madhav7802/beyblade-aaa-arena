import React from "react";
import {
  CareerOpponent,
  CareerSaveData,
  LaunchParams,
  MatchResultSummary,
  StadiumConfig,
} from "@/types/game";
import { ArenaViewport } from "@/engine/ArenaViewport";

interface BattlePageProps {
  save: CareerSaveData;
  stadium: StadiumConfig;
  opponent: CareerOpponent;
  aiDifficulty: number;
  launch: LaunchParams;
  matchKey: number;
  onFinishMatch: (res: MatchResultSummary) => void;
  onExitArena: () => void;
}

export const BattlePage: React.FC<BattlePageProps> = ({
  save,
  stadium,
  opponent,
  aiDifficulty,
  launch,
  matchKey,
  onFinishMatch,
  onExitArena,
}) => {
  const bonusTier = aiDifficulty >= 0.95 ? 4 : aiDifficulty >= 0.85 ? 2 : 0;
  const scaledUpgrades = {
    attackLevel: Math.min(5, (opponent.upgrades?.attackLevel ?? 0) + bonusTier),
    defenseLevel: Math.min(5, (opponent.upgrades?.defenseLevel ?? 0) + bonusTier),
    staminaLevel: Math.min(5, (opponent.upgrades?.staminaLevel ?? 0) + bonusTier),
    burstLockLevel: Math.min(5, (opponent.upgrades?.burstLockLevel ?? 0) + bonusTier),
    awakeningLevel: Math.min(5, (opponent.upgrades?.awakeningLevel ?? 0) + bonusTier),
  };

  return (
    <div className="fixed inset-0 z-30 bg-[color:var(--sb-navy-deep)]">
      <ArenaViewport
        stadium={stadium}
        p1Build={save.p1Build}
        p1Upgrades={save.upgrades}
        p2Build={opponent.build}
        p2Upgrades={scaledUpgrades}
        p1Name={save.p1Build.name}
        p2Name={opponent.bladerName}
        p2Mode="ai"
        aiDifficulty={aiDifficulty}
        matchKey={matchKey}
        fullScreen
        initialLaunch={launch}
        autoStart
        hideBuiltInResults
        onMatchFinish={onFinishMatch}
        onExitArena={onExitArena}
      />
    </div>
  );
};
