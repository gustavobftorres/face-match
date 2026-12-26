# lib

## Purpose
Core frontend utilities, host-routing helpers, shared TypeScript contracts, animation presets, and API clients.

## Internal Architecture
- `host.ts`: Determines whether the current browser `hostname` belongs to the Euaki Business Hub (`isHubHostname`) or a client subdomain, and dynamically builds the Hub return URL (`resolveHubUrl`). `participantDirectoryUrl` resolves the public `/app` destination and returns null for standalone builds.
- `tenant-api.ts`: Same-origin API client for the Business Hub (`getHubClients`), public tenant event galleries (`getTenant`, `listPublicEvents`, `getPublicEvent`, `searchPublicEventFaces`, `getPublicEventImageUrl`), dual client auth (`loginWithPassword`, `createChallenge`, `loginWithGoogle`, `logout`), and authenticated organizer management (`listAdminEvents`, `createAdminEvent`, `updateAdminEvent`, `deleteAdminEvent`, `setAdminEventStatus`, `indexAdminEventDrive`, `getAdminBranding`, `updateAdminBranding`, `uploadAdminLogo`, `deleteAdminLogo`). `groupSearchResults` preserves server order within primary and review groups. Reads CSRF tokens from `__Host-fm_csrf` (HTTPS prod) or `fm_csrf` (local HTTP dev).
- `api.ts`: Optional Google Drive OAuth URL and code exchange via `VITE_API_URL`, used by the panel and callback chunks.
- `image-upload.ts`: Selfie encoding and resizing for the public event page.
- `types.ts`: Search result shapes (`FaceSearchMatch`, `SearchResponse`) and Drive OAuth `AuthState`.
- `animations.ts` & `utils.ts`: Framer Motion springs/variants and Tailwind class merging helper.
- `brand-colors.ts`: Pure color helpers for tenant palettes (`BRAND_COLOR_KEYS`, hex validation, WCAG `contrastRatio`, `brandContrastIssues`, `mixColors`, `withAlpha`, `darken`, `deriveMotifPalette`). Covered by `tests/brand-colors.test.mjs`.
- `event-selection.ts`: Pure `resolveEventSelection(events, eventSlug)` and `filterPublicEvents(events, query, deliveryFilter)` used by the client hub. A linked slug matches by `slug` or `id`; when nothing matches it returns `event: null` with `linkedEventUnavailable: true` (never a substitute album). Without a slug it picks the first `index_status === "ready"` event, else the first event. Covered by `tests/event-selection.test.mjs`.
- `host.ts` `rememberCanvasColor`: Applies the resolved tenant canvas to `<html>`/`theme-color` and stores it as `fm_canvas:<hostname>` so `index.html` pre-paints custom backgrounds without a flash.
- `share-studio/`: Scalable multi-tenant Canvas 2D branded photo styling, animated frame video export (`MediaRecorder`), and Stories/WhatsApp sharing engine (active for `siqui`). Covered by `tests/share-studio.test.mjs`.

Drive OAuth requests use the current origin by default, including the Vite development proxy.
