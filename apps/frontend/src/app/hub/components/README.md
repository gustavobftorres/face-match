# hub/components

## Purpose
Minimal, high-performance UI sections for the Euaki Business Hub.

## Files
- `hub-header.tsx`: Scroll-revealed fixed header on `/app` (hidden at the top of the page, fades in after scrolling with `EuakiMark` and compact search, no signup CTA); always visible with back link on `/cadastro`.
- `hub-hero.tsx`: Centered hero with `EuakiMark`, `SquiggleUnderline`, search bar, and quick suggestion chips.
- `hub-sidebar.tsx`: Desktop sticky sidebar and mobile horizontal category bar with live category counts, availability filter, and direct macro client suggestions.
- `client-showcase-grid.tsx`: Instant CSS-transitioned white brand cards presenting each macro client's real logo, category badge, name, and album availability count with zero-flash hover preconnect and tinted subdomain transitions.
- `landing-hub-section.tsx`: Live public Hub showcase embedded on `/` (`#eventos`) with category filtering, direct brand and latest published-album links (`navigateWithTransition` + `prefetchOrigin`), and a clean directory portal fallback linking to `/app`.
- `hub-footer.tsx`: Participant navigation to the directory and the landing explanation. No organizer signup or panel links.
