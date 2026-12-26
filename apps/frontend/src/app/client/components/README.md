# client/components

## Purpose
Theme-aware layout and navigation components for client event hubs.

## Files
- `client-shell.tsx`: Header with Hub back-link to `/app` (local `/` for standalone builds), client logo/mark, Instagram link (panel back-button shown only inside `/painel`), clean client footer, and decorative brand footer band.
- `client-hero.tsx`: Brand-specific hero variants for Siqui (preserved `AntigravityParticles` + `SquiggleUnderline`), AnyClub (sunlit hibiscus sunrise), Apogee (sharp cobalt/navy geometric starburst), and custom tenants, each with a Hub-style event search input and quick-filter chips.
- `album-notice.tsx`: Participant-only messages for empty albums, unavailable links, missing brands and load failures. Routes back to discovery or offers retry and shows Instagram only when configured.
- `event-showcase-grid.tsx`: Hub-style responsive grid of published event cards with lazy hover-cycling cover photo previews (preload-before-swap crossfade with progress segments and error skip), branded fallback, status/pricing badges, photo counts, dates, and loading skeletons.

A single-client pilot build uses VITE_STANDALONE_CLIENT=true to link the Euaki mark to the local client homepage.
