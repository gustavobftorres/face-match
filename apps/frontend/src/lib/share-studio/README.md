# Share Studio (`src/lib/share-studio`)

## Purpose
Scalable, multi-tenant client-side photo styling, animated frame rendering, and social sharing engine (Instagram Stories, WhatsApp, native Web Share API, and direct download).

## Architecture
- `types.ts`: Defines `ShareAspectRatio`, `ShareMediaMode`, `ShareFormatSpec`, `ShareRenderContext`, `ShareFramePreset`, `ShareBrandProfile`, and `ShareExportResult`.
- `formats.ts`: Pure layout, cover-crop, caption, filename, WhatsApp URL, and `MediaRecorder` MIME-type negotiation helpers (`video/mp4` preferred, `video/webm` fallback).
- `siqui-frames.ts`: Handcrafted Canvas 2D frame presets and seamless 5-second loop animations tailored to Siqui's visual identity (`color-mosaic`, `polaroid-pista`, `clean-badge`) using Siqui's motif palette, daisies, and organic border arrangements.
- `registry.ts`: Maps `ClientThemeKey` (`siqui`, `anyclub`, `apogee`, `custom`) to `ShareBrandProfile`. Currently active (`enabled: true`) for `siqui`; additional tenants can be onboarded by registering their own `ShareFramePreset[]` pack without changing UI components.
- `export.ts`: Same-origin safe image loading (`fetch` -> `Blob` -> `ObjectURL`), high-resolution PNG export, 30fps `MediaRecorder` animated video export, direct downloads, and Web Share API Level 2 (`navigator.share({ files })`) integration.
