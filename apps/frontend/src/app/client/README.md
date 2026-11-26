# client

## Purpose
Public branded event hub rendered on each client subdomain (`siqui.*`, `anyclub.*`, `apogee.*`), allowing visitors to browse published events and search for their photos by selfie without logging in.

## Internal Architecture
- `page.tsx`: Loads `GET /api/v1/tenant/context` and `GET /api/v1/public/events`, resolves the client theme, supports `/eventos/:eventSlug` pre-selection, and coordinates selfie search + image detail viewing.
- `components/`: `ClientShell`, `ClientHero`, and `EventSelector`.
- `panel/`: Authenticated client control panel (`/painel` and `/manage`).
