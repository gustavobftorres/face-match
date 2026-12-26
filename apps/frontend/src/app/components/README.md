# app/components

## Purpose
Reusable face-search studio components shared across client hubs.

## Files
- `album-preview-strip.tsx`: Clean continuous marquee carousel displaying up to 12 deterministic thumbnail previews (`size=thumb`) for the currently selected published album, with hover-pause, reduced-motion fallback, and watermark support.
- `camera-capture-modal.tsx`: Live desktop webcam capture modal using `navigator.mediaDevices.getUserMedia` with mirrored preview, face oval guide, multi-camera switching, capture review (`Tirar outra` / `Usar foto`), gallery fallback, and immediate track cleanup on close.
- `selfie-uploader.tsx` & `selfie-preview-card.tsx`: Multi-selfie (1–3 photos) camera/gallery/drag-and-drop selector with "+ Foto" side-profile tip styled with the active `ClientThemeConfig`.
- `search-results-panel.tsx` & `search-results-grid.tsx`: Loading, empty, primary results, expandable review photos, paid-event cart selection badges, and quick stylize/share trigger using a required tenant-scoped `imageUrlBuilder` (`/api/v1/public/events/{event_id}/images/{file_id}`).
- `image-detail-modal.tsx`: Fullscreen preview with unified `Baixar` and `Compartilhar` actions (passing the unlocked full-resolution photo to Share Studio for paid unlocked images), paid cart toggle, and inline LGPD Art. 18 removal request form.
- `photo-share-studio.tsx`: Share modal supporting unframed original photo export plus optional tenant-registered Canvas 2D frames (`Story` 9:16 and `Feed` 4:5), static JPEG `<img>` preview (enabling native iOS long-press save), cached synchronous Web Share invocation, fresh-gesture handoff for 5-second animated videos, and platform-specific Instagram Stories/Feed handoff guidance (Android native share/fallback, iOS Photos + clipboard + `instagram://story-camera`, desktop download).
- `cart-checkout-modal.tsx`: Paid-event shopping cart summary with progressive bundle breakdown, buyer details form, Pix copy-and-paste checkout, local mock payment confirmation, and immediate clean high-res downloads.
