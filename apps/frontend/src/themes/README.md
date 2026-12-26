# themes

## Purpose
Centralizes the visual identity system for the Euaki Business Hub and client subdomains (`siqui`, `anyclub`, `apogee`, and `custom`).

## Internal Architecture
- `types.ts`: Defines `ClientThemeConfig` describing canvas/surface/ink/accent tokens, corner radii, copy presets, and typography traits.
- `registry.ts`: Maps `theme_key` (`siqui`, `anyclub`, `apogee`, `custom`) to concrete visual identities via `resolveClientTheme(tenant)` and `resolveThemeByKey(key)`.
- `brand-marks.tsx`: Provides `EuakiMark` (inline vector SVG `e` flash monogram), `EUAKI_MONOGRAM_PATH`, `EUAKI_FLASH_PATH`, `ClientLogo` (serving real uploaded `tenant_branding.logo_png` URLs with static `/clients/{slug}.png` fallback), `ClientBrandMark`, and `ClientFooterBand`.

### Tenant color overrides
`resolveClientTheme` keeps the hand-tuned preset colors while `tenant_branding.palette` equals the tenant's `theme_key` (or is empty). When the tenant picks another preset or a custom palette (`palette = custom`), `applyBrandColors` derives every token (`canvasBg`, `surfaceBg`, `ink`, `inkMuted`, `border`, `primary`, `primaryHover`, `primaryText`, `accent`, `accentSoft`, `dotPalette`, `motifPalette`) from the six stored colors. Layout, copy, and motifs stay tied to `theme_key`; `motifPalette` feeds the hero squiggle, particles, and footer waves.
