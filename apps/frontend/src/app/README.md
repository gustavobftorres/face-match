# app

## Purpose
Route-level pages and domain modules loaded on demand by the host-aware React Router tree (`routes.tsx`), mounted by `src/main.tsx`. The business hub, client event page, admin panel and Drive callback have separate route chunks.

## Internal Architecture
- `hub/`: Root-domain landing (`/`) and Euaki Business Hub (`/app` on `HUB_HOSTS`) navigating active clients and published events.
- `client/`: Subdomain-scoped public Client Event Hub (`/` and `/eventos/:eventSlug`) with zero-login selfie search and dedicated client themes (`siqui`, `anyclub`, `apogee`), plus `client/panel/` (`/painel`, `/manage`) for authenticated client event and Google Drive management.
- `components/`: Reusable face-search studio primitives (`SelfieUploader`, `SearchResultsPanel`, `SearchResultsGrid`, `ImageDetailModal`, `SelfiePreviewCard`) parameterized by `ClientThemeConfig` and `imageUrlBuilder`.
- `auth/callback/`: OAuth redirect handler for optional private Google Drive indexing.
- `globals.css`: Tailwind v4 theme variables and Siqui design tokens.
