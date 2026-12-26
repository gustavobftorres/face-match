# client

## Purpose
Public branded event hub rendered on each client subdomain (`siqui.*`, `anyclub.*`, `apogee.*`), allowing visitors to browse published events and search for their photos by selfie without logging in.

## Internal Architecture
- `page.tsx`: Loads `GET /api/v1/tenant/context` and `GET /api/v1/public/events`, resolves the client theme, renders a Hub-style event discovery catalog on `/` (hero search, optional delivery-mode filters, and `EventShowcaseGrid`), and opens the selfie search studio on `/eventos/:eventSlug` via `resolveEventSelection` (an unknown or closed slug selects nothing, shows an "evento não disponível" notice, and lists other published events when available). Prepares the selfie in memory on selection; only the search action sends it. Primary counts exclude review photos, and each search carries a request id that is invalidated whenever the event or selfie changes, so out-of-order responses never set results, toasts or the spinner. Image URLs are built from the event id of the search response, not the currently selected event.
- `components/`: `ClientShell`, `ClientHero`, `AlbumNotice`, and `EventShowcaseGrid`.
- `panel/`: Authenticated client control panel (`/painel`).
- The client page mounts one shared desktop camera dialog outside the event card. It owns the camera stream and restores the previous body scroll state on close.
