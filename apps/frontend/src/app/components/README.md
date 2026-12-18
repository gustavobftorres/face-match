# app/components

## Purpose
Reusable face-search studio components shared across client hubs.

## Files
- `album-preview-strip.tsx`: Clean continuous marquee carousel displaying up to 12 deterministic thumbnail previews (`size=thumb`) for the currently selected published album, with hover-pause, reduced-motion fallback, and watermark support.
- `selfie-uploader.tsx` & `selfie-preview-card.tsx`: Multi-selfie (1–3 photos) camera/gallery/drag-and-drop selector with "+ Foto" side-profile tip styled with the active `ClientThemeConfig`.
- `search-results-panel.tsx` & `search-results-grid.tsx`: Loading, empty, primary results, expandable review photos, and paid-event cart selection badges using a required tenant-scoped `imageUrlBuilder` (`/api/v1/public/events/{event_id}/images/{file_id}`).
- `image-detail-modal.tsx`: Fullscreen preview, free or grant-unlocked full download, paid cart toggle, and inline LGPD Art. 18 removal request form.
- `cart-checkout-modal.tsx`: Paid-event shopping cart summary with progressive bundle breakdown, buyer details form, Pix copy-and-paste checkout, local mock payment confirmation, and immediate clean high-res downloads.
