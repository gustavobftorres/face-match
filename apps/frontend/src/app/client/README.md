# client

## Purpose
Public branded event hub rendered on each client subdomain (`siqui.*`, `anyclub.*`, `apogee.*`), allowing visitors to browse published events and search for their photos by selfie without logging in.

## Internal Architecture
- `page.tsx`: Loads `GET /api/v1/tenant/context` and `GET /api/v1/public/events`, resolves the client theme, supports `/eventos/:eventSlug` pre-selection via `resolveEventSelection` (an unknown or closed slug selects nothing and shows an "evento não disponível" notice; when a slug is in the URL, picking another event navigates to `/eventos/<slug>`), and prepares the selfie in memory on selection. Only the search action sends it. Primary counts exclude review photos. Loads ignore stale responses when the slug changes, and each search carries a request id that is invalidated whenever the event or selfie changes, so out-of-order responses never set results, toasts or the spinner. Image URLs are built from the event id of the search response, not the currently selected event.
- `components/`: `ClientShell`, `ClientHero`, and `EventSelector`.
- `panel/`: Authenticated client control panel (`/painel` and `/manage`).
- The client page mounts one shared desktop camera dialog outside the event card. It owns the camera stream and restores the previous body scroll state on close.
