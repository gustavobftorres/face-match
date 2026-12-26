# Share Studio (`src/lib/share-studio`)

## Purpose
Scalable, multi-tenant client-side photo styling, animated frame rendering, and social sharing engine (Instagram Stories, Instagram Feed, WhatsApp, native Web Share API, clipboard PNG copy, and direct download).

## Architecture
- `types.ts`: Defines `ShareAspectRatio`, `ShareMediaMode`, `ShareFormatSpec`, `ShareRenderContext`, `ShareFramePreset`, `ShareBrandProfile`, and `ShareExportResult`.
- `formats.ts`: Pure layout, cover-crop, caption, filename, base MIME/extension normalization, minimum 15-second story video duration enforcement (`MIN_STORY_VIDEO_DURATION_MS = 15_000`), WhatsApp URL, and `MediaRecorder` MIME-type negotiation helpers (`video/mp4` preferred with `instagramCompatible: true`, `video/webm` fallback flagged as non-Instagram-compatible).
- `siqui-frames.ts`: Handcrafted Canvas 2D frame presets and seamless 5-second loop animations (looping 3× seamlessly across 15-second video exports) tailored to Siqui's visual identity (`color-mosaic`, `polaroid-pista`, `clean-badge`) using Siqui's motif palette, daisies, and organic border arrangements.
- `registry.ts`: Maps `ClientThemeKey` (`siqui`, `anyclub`, `apogee`, `custom`) to `ShareBrandProfile` (defaulting `animationDurationMs` to 15,000 ms). Currently active (`enabled: true`) for `siqui`; additional tenants can be onboarded by registering their own `ShareFramePreset[]` pack without changing UI components.
- `export.ts`: Single-fetch same-origin image loading (`fetch` -> `Blob` -> `ObjectURL`), fast high-resolution JPEG (`0.92`) stylized export, 30fps H.264 MP4 animated video export of at least 15 seconds via WebCodecs + lazy-loaded `mediabunny` (`fastStart: "in-memory"`) with a synchronized `MediaRecorder` fallback (waiting for `onstart` and releasing stream tracks only inside `onstop`), clipboard PNG conversion via `ClipboardItem`, mobile/iPadOS/desktop detection, working platform deep links (`instagram://story-camera` on iOS, `intent://story-camera/...` on Android), and Web Share API Level 2 (`navigator.share({ files })`) integration with explicit `AbortError` vs `NotAllowedError` (`gesture_expired`) handling.
