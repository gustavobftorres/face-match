# Euaki — Frontend

React 19 + Vite + Tailwind CSS v4 single-page app serving both the Euaki Business Hub and every client subdomain. Business rules, client identities and architecture live in the root `AGENTS.md`.

## Routes

`src/main.tsx` picks the route table from the browser hostname (`isHubHostname`):

| Host | Path | Page |
|---|---|---|
| Root (`VITE_HUB_HOSTS`) | `/` | Public landing page for participants and organizers |
| Root (`VITE_HUB_HOSTS`) | `/app` | Business Hub listing active clients and published albums |
| Client subdomain | `/`, `/eventos/:eventSlug` | Client hub with zero-login selfie search over published events |
| Client subdomain | `/painel`, `/manage` | Client control panel (email/password or Google Sign-In) for events, Drive indexing and branding |
| Client subdomain | `/auth/callback` | Optional Google Drive OAuth return for private folders |

All tenant calls go same-origin to `/api/v1` (`src/lib/tenant-api.ts`) so the backend resolves the client from `Host`.

## Development

```sh
npm install
npm run dev
```

Open `http://localhost:3000` (landing), `http://localhost:3000/app` (Hub) and `http://siqui.localhost:3000`, `http://anyclub.localhost:3000`, `http://apogee.localhost:3000` (clients). The Vite proxy forwards `/api` to `http://127.0.0.1:8000` preserving `Host` and `Origin`. For local HTTP, set `SESSION_COOKIE_SECURE=false` in the backend `.env.local`.

Optional variables:
- `VITE_GOOGLE_CLIENT_ID` — Google Identity client ID for panel sign-in (same as backend `GOOGLE_CLIENT_ID`).
- `VITE_HUB_HOSTS`, `VITE_APP_BASE_DOMAIN` — Hub hostnames and base domain used to build client links.
- `VITE_API_URL` — backend origin for the Drive OAuth helper only.
- `FACE_MATCH_DEV_HOST`, `FACE_MATCH_HTTPS_CERT`, `FACE_MATCH_HTTPS_KEY` — extra allowed dev hostnames and a local HTTPS certificate.

## Checks

```sh
npm test
npm run build
```
