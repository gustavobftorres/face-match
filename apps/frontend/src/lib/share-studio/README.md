# Share Studio (`src/lib/share-studio`)

## Purpose
Scalable, multi-tenant client-side photo styling, animated frame rendering, and social sharing engine (Instagram Stories, Instagram Feed, WhatsApp, native Web Share API, clipboard PNG copy, and direct download).

## Architecture
- `types.ts`: Defines `ShareAspectRatio`, `ShareMediaMode`, `ShareFormatSpec`, `ShareRenderContext`, `ShareFramePreset`, `ShareBrandProfile`, and `ShareExportResult`.
- `formats.ts`: Pure layout, cover-crop, caption, filename, base MIME/extension normalization, WhatsApp URL, and `MediaRecorder` MIME-type negotiation helpers (`video/mp4` preferred with `instagramCompatible: true`, `video/webm` fallback flagged as non-Instagram-compatible).
- `siqui-frames.ts`: Handcrafted Canvas 2D frame presets and seamless 5-second loop animations tailored to Siqui's visual identity (`color-mosaic`, `polaroid-pista`, `clean-badge`) using Siqui's motif palette, daisies, and organic border arrangements.
- `registry.ts`: Maps `ClientThemeKey` (`siqui`, `anyclub`, `apogee`, `custom`) to `ShareBrandProfile`. Currently active (`enabled: true`) for `siqui`; additional tenants can be onboarded by registering their own `ShareFramePreset[]` pack without changing UI components.
- `export.ts`: Single-fetch same-origin image loading (`fetch` -> `Blob` -> `ObjectURL`), fast high-resolution JPEG (`0.92`) stylized export, 30fps `MediaRecorder` animated video export with clean base MIME types (stripping `;codecs=...` so `navigator.canShare` succeeds), clipboard PNG conversion via `ClipboardItem`, mobile/iPadOS/desktop detection, working platform deep links (`instagram://story-camera` on iOS, `intent://story-camera/...` on Android), and Web Share API Level 2 (`navigator.share({ files })`) integration with explicit `AbortError` vs `NotAllowedError` (`gesture_expired`) handling.
