# Spirit Blade Merge Notes

## Tokens & Theme
- Tokens: `src/styles/tokens.css` (`--sb-navy-deep`, `--sb-navy`, `--sb-cyan`, `--sb-violet`, `--sb-gradient-brand`, `--sb-skew`, `--sb-wipe-ms`).
- Shared UI: `.sb-heading`, `.sb-slant`, `SlantButton.tsx`, one shared `SPIRIT BLADE` header (`App.tsx`).

## Routes & Flow
- `src/router/routes.ts`: `/` (Landing) -> `/hub` -> `/garage` -> `/arena` -> `/launch` -> `/battle` -> `/results` -> `/hub` (plus `/quick`, `/career`, `/tournament`, `/local-2p`, `/online-pvp`, `/practice`, `/forge`, `/oracle`).
- Browser Back/Forward via `pushState` + `popstate`, 300ms `.animate-sb-wipe`, `/battle` guarded until top & arena are chosen.
- Full menu hidden on `/`, `/launch`, and `/battle`.

## Status
- Done: All 7 Spirit Blade pages (Landing, Hub, Garage, Arena, Launch, Battle full-screen HUD, Results) with saved progress & 120Hz physics intact.
