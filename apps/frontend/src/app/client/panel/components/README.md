# client/panel/components

## Purpose
Modular UI forms and management views for authenticated client administrators.

## Files
- `client-login-card.tsx`: Dual authentication card supporting Email & Password (`POST /api/v1/session/password`) and Google Identity Sign-In (`POST /api/v1/session/challenge` + `POST /api/v1/session/google`).
- `event-drive-manager.tsx`: Event CRUD, status transitions (`draft`/`published`/`closed`), per-event Google Drive folder linking and background indexing (public or optional OAuth for private folders), public link copy, and deletion.
- `branding-settings-card.tsx`: Palette selection, tagline and Instagram URL updates, and logo PNG upload/removal.
