export type SpiritBladeAssetMap = Record<string, string>;

declare global {
  interface Window {
    __SPIRIT_BLADE_INLINE_ASSETS__?: SpiritBladeAssetMap;
    __SPIRIT_BLADE_ASSET_BASE__?: string;
    __SPIRIT_BLADE_EMBEDDED__?: boolean;
    __SPIRIT_BLADE_CSS__?: string;
  }
}

/**
 * Resolves `/assets/...` URLs seamlessly across standalone dev, single-file inline
 * HTML/ESM bundles (`__SPIRIT_BLADE_INLINE_ASSETS__`), and host-configured paths
 * (`__SPIRIT_BLADE_ASSET_BASE__`).
 */
export function resolveAssetUrl(path: string | undefined | null): string {
  if (!path) return "";
  if (!path.startsWith("/assets/")) return path;
  if (typeof window !== "undefined") {
    const inline = window.__SPIRIT_BLADE_INLINE_ASSETS__?.[path];
    if (inline) return inline;
    const base = window.__SPIRIT_BLADE_ASSET_BASE__?.replace(/\/+$/, "");
    if (base) return `${base}${path}`;
  }
  return path;
}
