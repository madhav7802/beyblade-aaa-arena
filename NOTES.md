# Spirit Blade Merge Notes

## Tokens & Theme
- Tokens: `src/styles/tokens.css` (`--sb-navy-deep`, `--sb-navy`, `--sb-cyan`, `--sb-violet`, `--sb-gradient-brand`, `--sb-skew`, `--sb-wipe-ms`).
- Shared UI: `.sb-heading`, `.sb-slant`, `SlantButton.tsx`, one shared `SPIRIT BLADE` header (`App.tsx`).

## Routes & Flow
- `src/router/routes.ts`: `/` (Landing) -> `/hub` -> `/garage` -> `/arena` -> `/launch` -> `/battle` -> `/results` (with History Back + 300ms `.animate-sb-wipe` transition + Battle guard).
- Header/full menu hidden on `/`, `/launch`, and `/battle`.

## Status
- Done: Step 1 — Design tokens (`tokens.css`), `SlantButton`, real route manager (`routes.ts`), 300ms slash wipe, `LandingPage` (`/`), `SPIRIT BLADE` header branding.
- Pending: Hub (`/hub`), Garage (`/garage`), Arena (`/arena`), Launch (`/launch`), Battle (`/battle`), Results (`/results`).
