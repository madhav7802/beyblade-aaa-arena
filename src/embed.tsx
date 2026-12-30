import React from "react";
import { createRoot, type Root } from "react-dom/client";
import "./index.css";
import { App, type AppProps } from "./App";
import type { SpiritBladeAssetMap } from "@/config/assets";
import type { AppRoute } from "@/router/routes";

export interface MountSpiritBladeOptions extends AppProps {
  /** Optional inline asset map mapping `/assets/...` -> `data:...` URI. */
  inlineAssets?: SpiritBladeAssetMap;
}

const FONT_HREF =
  "https://fonts.googleapis.com/css2?family=Chakra+Petch:ital,wght@0,500;0,600;0,700;1,700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@500;700&display=swap";

function ensureEmbedStyles(): void {
  if (typeof document === "undefined") return;
  if (!document.getElementById("spirit-blade-embed-fonts")) {
    const link = document.createElement("link");
    link.id = "spirit-blade-embed-fonts";
    link.rel = "stylesheet";
    link.href = FONT_HREF;
    document.head.appendChild(link);
  }
  const css = typeof window !== "undefined" ? window.__SPIRIT_BLADE_CSS__ : undefined;
  if (css && !document.getElementById("spirit-blade-embed-css")) {
    const style = document.createElement("style");
    style.id = "spirit-blade-embed-css";
    style.textContent = css;
    document.head.appendChild(style);
  }
}

/**
 * Mounts the complete Spirit Blade game into any DOM container or CSS selector
 * without altering the host app's URL/router (`embedded: true`).
 */
export function mountSpiritBlade(
  target: HTMLElement | string,
  options: MountSpiritBladeOptions = {}
): { unmount: () => void } {
  const container =
    typeof target === "string"
      ? document.querySelector<HTMLElement>(target)
      : target;
  if (!container) {
    throw new Error(`SpiritBlade target container not found: ${String(target)}`);
  }

  ensureEmbedStyles();
  if (typeof window !== "undefined") {
    window.__SPIRIT_BLADE_EMBEDDED__ = true;
    if (options.inlineAssets) {
      window.__SPIRIT_BLADE_INLINE_ASSETS__ = {
        ...(window.__SPIRIT_BLADE_INLINE_ASSETS__ || {}),
        ...options.inlineAssets,
      };
    }
    if (options.assetBaseUrl) {
      window.__SPIRIT_BLADE_ASSET_BASE__ = options.assetBaseUrl;
    }
  }

  const root: Root = createRoot(container);
  root.render(
    <React.StrictMode>
      <div className="bg-[#040816] text-slate-100 antialiased selection:bg-cyan-400/30 selection:text-cyan-100 w-full min-h-full">
        <App
          embedded={true}
          initialRoute={options.initialRoute ?? "landing"}
          assetBaseUrl={options.assetBaseUrl}
        />
      </div>
    </React.StrictMode>
  );

  return {
    unmount: () => root.unmount(),
  };
}

export class SpiritBladeGameElement extends HTMLElement {
  private mountedHandle: { unmount: () => void } | null = null;

  connectedCallback() {
    if (this.mountedHandle) return;
    this.style.display = "block";
    if (!this.style.width) this.style.width = "100%";
    if (!this.style.minHeight) this.style.minHeight = "100vh";
    const initialRoute = (this.getAttribute("initial-route") as AppRoute | null) ?? "landing";
    const assetBaseUrl = this.getAttribute("asset-base-url") ?? undefined;
    this.mountedHandle = mountSpiritBlade(this, { initialRoute, assetBaseUrl });
  }

  disconnectedCallback() {
    this.mountedHandle?.unmount();
    this.mountedHandle = null;
  }
}

if (typeof customElements !== "undefined" && !customElements.get("spirit-blade-game")) {
  customElements.define("spirit-blade-game", SpiritBladeGameElement);
}

export { App as SpiritBladeGame };

if (typeof window !== "undefined") {
  (window as unknown as { mountSpiritBlade?: typeof mountSpiritBlade }).mountSpiritBlade =
    mountSpiritBlade;
}
