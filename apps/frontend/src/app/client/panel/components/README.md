# client/panel/components

## Purpose
Modular UI forms and management views for authenticated client administrators.

## Files
- `client-login-card.tsx`: Dual authentication card supporting Email & Password (`POST /api/v1/session/password`) and Google Identity Sign-In (`POST /api/v1/session/challenge` + `POST /api/v1/session/google`).
- `event-drive-manager.tsx`: Event CRUD (including `delivery_mode`, unit price, progressive bundles, watermark toggle, and LGPD `retention_days`), aggregate analytics strip, status transitions (`draft`/`published`/`closed`), Google Drive folder linking/indexing, public link copy, and deletion.
- `event-moderation-panel.tsx`: Per-event management drawer for direct photo uploads (`POST /admin/events/{id}/photos`), indexed photo listing/deletion, LGPD removal request resolution, and paid order history.
- `drive-index-progress.tsx`: Displays per-run Drive file counts, loads failed-file details on demand, and retries failed files with the organizer’s current Drive authorization.
- `branding-settings-card.tsx`: Logo PNG upload/removal (auto-requests a logo-derived palette suggestion after upload), page color selection, Hub `category` and `listed_on_hub` visibility controls, tagline, and Instagram URL updates.
- `brand-color-editor.tsx`: Preset palette chips, the "Sugerir pela logo" trigger, and color picker + hex inputs for `background`, `surface`, `text`, `primary`, `secondary`, and `accent`.
- `brand-preview.tsx`: Live hero preview (title squiggle, CTA buttons, event card) rendered from the draft palette through `resolveClientTheme`.
