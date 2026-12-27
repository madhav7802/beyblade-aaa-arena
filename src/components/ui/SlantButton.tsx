import React from "react";
import { soundEngine } from "@/audio/SoundEngine";

interface SlantButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "secondary" | "ghost";
  children: React.ReactNode;
}

const VARIANT_CLASSES: Record<NonNullable<SlantButtonProps["variant"]>, string> = {
  primary:
    "bg-[image:var(--sb-gradient-brand)] text-slate-950 font-black shadow-[var(--sb-glow-cyan)] hover:brightness-110 active:scale-[0.98]",
  secondary:
    "bg-[color:var(--sb-navy)]/90 text-cyan-200 border border-[color:var(--sb-border-neon)] hover:border-violet-400/70 hover:bg-violet-500/15 active:scale-[0.98]",
  ghost:
    "bg-transparent text-slate-300 border border-slate-700/80 hover:text-white hover:border-cyan-400/60 active:scale-[0.98]",
};

/** Shared slanted Spirit Blade button keeping label & icon unskewed cleanly. */
export const SlantButton: React.FC<SlantButtonProps> = ({
  variant = "primary",
  className = "",
  children,
  onClick,
  disabled,
  ...rest
}) => {
  return (
    <button
      {...rest}
      disabled={disabled}
      onClick={(e) => {
        if (!disabled) soundEngine.playDash();
        onClick?.(e);
      }}
      className={`sb-slant sb-heading px-5 py-2.5 text-xs sm:text-sm tracking-wider transition-all duration-150 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed inline-flex items-center justify-center ${VARIANT_CLASSES[variant]} ${className}`}
    >
      <span className="inline-flex items-center justify-center gap-2">{children}</span>
    </button>
  );
};
