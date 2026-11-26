# app/components

## Purpose
Reusable face-search studio components shared across client hubs.

## Files
- `selfie-uploader.tsx` & `selfie-preview-card.tsx`: Camera/gallery/drag-and-drop selfie selector styled with the active `ClientThemeConfig`.
- `search-results-panel.tsx` & `search-results-grid.tsx`: Loading, empty, and matched-photo grid using tenant-scoped `imageUrlBuilder` (`/api/v1/public/events/{event_id}/images/{file_id}`).
- `image-detail-modal.tsx`: Fullscreen preview and download modal with progressive `thumb` -> `preview` loading.
- `folder-picker.tsx` & `hero-banner.tsx`: Legacy components kept for reference.
