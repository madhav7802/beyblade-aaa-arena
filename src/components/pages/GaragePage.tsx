import React from "react";
import { ArrowRight, Compass, Wrench } from "lucide-react";
import { CareerSaveData } from "@/types/game";
import { GarageView } from "@/components/GarageView";
import { SlantButton } from "@/components/ui/SlantButton";

interface GaragePageProps {
  save: CareerSaveData;
  onUpdateSave: (next: CareerSaveData) => void;
  onSelectArena: () => void;
  onBackHub: () => void;
}

export const GaragePage: React.FC<GaragePageProps> = ({
  save,
  onUpdateSave,
  onSelectArena,
  onBackHub,
}) => {
  return (
    <div className="space-y-4">
      <div className="hud-chamfer sb-glass border border-[color:var(--sb-border-neon)] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 sb-slant rounded-lg bg-[image:var(--sb-gradient-brand)] flex items-center justify-center text-slate-950">
            <Wrench className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[10px] font-mono-tech uppercase tracking-[0.22em] text-cyan-300">
              Step 1 of 3 · Top Selection &amp; Tuning
            </div>
            <h1 className="sb-heading text-2xl text-white">
              SPIRIT BLADE <span className="text-[color:var(--sb-cyan)]">GARAGE</span>
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SlantButton variant="ghost" onClick={onBackHub}>
            <span>← Hub</span>
          </SlantButton>
          <SlantButton variant="primary" onClick={onSelectArena}>
            <Compass className="w-4 h-4" />
            <span>Confirm Top &amp; Choose Arena</span>
            <ArrowRight className="w-4 h-4" />
          </SlantButton>
        </div>
      </div>

      <GarageView save={save} onUpdateSave={onUpdateSave} />
    </div>
  );
};
