export type FeatureFlagName = "theForge" | "spiritOracle";

const STORAGE_KEY = "hbz_feature_flags_v1";

export const DEFAULT_FEATURE_FLAGS: Record<FeatureFlagName, boolean> = {
  theForge: true,
  spiritOracle: true,
};

function parseBooleanFlag(val: string | null | undefined): boolean | null {
  if (val === "1" || val === "true") return true;
  if (val === "0" || val === "false") return false;
  return null;
}

export function getFeatureFlags(): Record<FeatureFlagName, boolean> {
  const flags: Record<FeatureFlagName, boolean> = { ...DEFAULT_FEATURE_FLAGS };
  if (typeof window === "undefined") return flags;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Record<FeatureFlagName, boolean>>;
      if (typeof parsed.theForge === "boolean") flags.theForge = parsed.theForge;
      if (typeof parsed.spiritOracle === "boolean") flags.spiritOracle = parsed.spiritOracle;
    }
  } catch {
    // Ignore storage read errors
  }

  try {
    const params = new URLSearchParams(window.location.search);
    const forgeParam = parseBooleanFlag(params.get("ff_forge"));
    const oracleParam = parseBooleanFlag(params.get("ff_oracle"));
    if (forgeParam !== null) flags.theForge = forgeParam;
    if (oracleParam !== null) flags.spiritOracle = oracleParam;
  } catch {
    // Ignore query parse errors
  }

  return flags;
}

export function isFeatureEnabled(name: FeatureFlagName): boolean {
  return getFeatureFlags()[name];
}

export function setFeatureFlagOverride(name: FeatureFlagName, enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const current = getFeatureFlags();
    current[name] = enabled;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage write errors
  }
}
