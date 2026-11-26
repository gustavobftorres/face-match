# lib

## Purpose
Core frontend utilities, host-routing helpers, shared TypeScript contracts, animation presets, and API clients.

## Internal Architecture
- `host.ts`: Determines whether the current browser `hostname` belongs to the Face Match Business Hub (`isHubHostname`) or a client subdomain, and dynamically builds the Hub return URL (`resolveHubUrl`).
- `tenant-api.ts`: Same-origin API client for the Business Hub (`getHubClients`), public tenant event galleries (`getTenant`, `listPublicEvents`, `getPublicEvent`, `searchPublicEventFaces`, `getPublicEventImageUrl`), dual client auth (`loginWithPassword`, `createChallenge`, `loginWithGoogle`, `logout`), and authenticated organizer management (`listAdminEvents`, `createAdminEvent`, `updateAdminEvent`, `deleteAdminEvent`, `setAdminEventStatus`, `indexAdminEventDrive`, `getAdminBranding`, `updateAdminBranding`, `uploadAdminLogo`, `deleteAdminLogo`). Reads CSRF tokens from `__Host-fm_csrf` (HTTPS prod) or `fm_csrf` (local HTTP dev).
- `api.ts`: Legacy helpers (`fileToBase64`, `resizeImageForUpload`, Google Drive OAuth URL/code exchange).
- `types.ts`: Shared frontend TypeScript models.
- `animations.ts` & `utils.ts`: Framer Motion springs/variants and Tailwind class merging helper.
