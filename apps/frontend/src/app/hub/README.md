# hub

## Purpose
Root-domain Face Match Business Hub displaying all active clients (Siqui, AnyClub, Apogee) with their authentic brand logos and direct published event pills in a clean warm editorial aesthetic (`#FCF9F2` / `#211E1D`) closely aligned with Siqui's visual craft.

## Internal Architecture
- `page.tsx`: Loads `GET /api/v1/hub/clients` and renders the minimal Hub with smooth fade-in and error recovery.
- `components/`: `HubHeader`, `HubHero`, `ClientShowcaseGrid`, and `RecentEventsStrip`, wired with `prefetchOrigin` and `navigateWithTransition` for zero-flash subdomain navigation.
