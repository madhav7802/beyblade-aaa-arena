import { GameMode } from "@/types/game";

export type AppRoute =
  | "landing"
  | "hub"
  | "garage"
  | "arena"
  | "launch"
  | "battle"
  | "results"
  | "forge"
  | "oracle"
  | GameMode;

const ROUTE_TO_PATH: Record<AppRoute, string> = {
  landing: "/",
  hub: "/hub",
  garage: "/garage",
  arena: "/arena",
  launch: "/launch",
  battle: "/battle",
  results: "/results",
  quick: "/quick",
  career: "/career",
  tournament: "/tournament",
  local_pvp: "/local-2p",
  online_pvp: "/online-pvp",
  practice: "/practice",
  forge: "/forge",
  oracle: "/oracle",
};

const PATH_TO_ROUTE: Record<string, AppRoute> = Object.fromEntries(
  Object.entries(ROUTE_TO_PATH).map(([r, p]) => [p, r as AppRoute])
);

export function routeToPath(route: AppRoute): string {
  return ROUTE_TO_PATH[route] ?? "/";
}

export function pathToRoute(pathname: string): AppRoute {
  const clean = pathname.replace(/\/+$/, "") || "/";
  return PATH_TO_ROUTE[clean] ?? "landing";
}

/** Blocks direct entry to Battle until both a top and stadium arena have been chosen. */
export function resolveGuardedRoute(
  target: AppRoute,
  hasChosenTop: boolean,
  hasChosenArena: boolean
): AppRoute {
  if (target === "battle") {
    if (!hasChosenTop) return "garage";
    if (!hasChosenArena) return "arena";
  }
  return target;
}

export function shouldHideMainMenu(route: AppRoute): boolean {
  return route === "landing" || route === "launch" || route === "battle";
}
