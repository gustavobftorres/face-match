# client/panel/components

## Purpose
Modular UI forms and management views for authenticated client administrators.

## Files
- `client-login-card.tsx`: Dual authentication card supporting Email & Password (`POST /api/v1/session/password`) and Google Identity Sign-In (`POST /api/v1/session/challenge` + `POST /api/v1/session/google`).
- `event-drive-manager.tsx`: Event CRUD, status transitions (`draft`/`published`/`closed`), per-event Google Drive folder linking and background indexing (public or optional OAuth for private folders), public link copy, and deletion.
- `drive-index-progress.tsx`: Displays per-run Drive file counts, loads failed-file details on demand, and retries failed files with the organizer’s current Drive authorization.
- `branding-settings-card.tsx`: Logo PNG upload/removal (auto-requests a logo-derived palette suggestion after upload), page color selection (preset palette, logo suggestion, or six custom colors), tagline and Instagram URL updates. Sends `{palette}` for presets or `{colors}` for custom palettes and blocks saving while text contrast is below 4.5:1.
- `brand-color-editor.tsx`: Preset palette chips, the "Sugerir pela logo" trigger, and color picker + hex inputs for `background`, `surface`, `text`, `primary`, `secondary`, and `accent`.
- `brand-preview.tsx`: Live hero preview (title squiggle, CTA buttons, event card) rendered from the draft palette through `resolveClientTheme`.
