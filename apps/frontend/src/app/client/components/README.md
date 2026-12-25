# client/components

## Purpose
Theme-aware layout and navigation components for client event hubs.

## Files
- `client-shell.tsx`: Header with Hub back-link to `/app` (local `/` for standalone builds), client logo/mark, Instagram link (panel back-button shown only inside `/painel`), clean client footer, and decorative brand footer band.
- `client-hero.tsx`: Brand-specific hero variants for Siqui (preserved `AntigravityParticles` + `SquiggleUnderline`), AnyClub (sunlit hibiscus sunrise), Apogee (sharp cobalt/navy geometric starburst), and custom tenants.
- `event-selector.tsx`: Published event selector pills with a brand-styled empty state when no events are published yet.

A single-client pilot build uses VITE_STANDALONE_CLIENT=true to link the Euaki mark to the local client homepage.
