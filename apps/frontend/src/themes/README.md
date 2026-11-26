# themes

## Purpose
Centralizes the visual identity system for the Face Match Business Hub and client subdomains (`siqui`, `anyclub`, `apogee`, and `custom`).

## Internal Architecture
- `types.ts`: Defines `ClientThemeConfig` describing canvas/surface/ink/accent tokens, corner radii, copy presets, and typography traits.
- `registry.ts`: Maps `theme_key` (`siqui`, `anyclub`, `apogee`, `custom`) to concrete visual identities via `resolveClientTheme(tenant)` and `resolveThemeByKey(key)`.
- `brand-marks.tsx`: Provides `FaceMatchMark` (`/logo.png`), `ClientLogo` (serving real uploaded `tenant_branding.logo_png` URLs with static `/clients/{slug}.png` fallback), `ClientBrandMark`, and `ClientFooterBand`.
