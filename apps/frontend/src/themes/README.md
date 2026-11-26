# themes

## Purpose
Centralizes the visual identity system for the Face Match Business Hub and every client subdomain (`siqui`, `anyclub`, `apogee`, and `custom`).

## Internal Architecture
- `types.ts`: Defines `ClientThemeConfig` describing canvas/surface/ink/accent tokens, corner radius rules, copy presets, and typography traits.
- `registry.ts`: Maps `theme_key` (`siqui`, `anyclub`, `apogee`, `custom`) to concrete visual identities and merges backend `tenant.branding.colors` for custom tenants via `resolveClientTheme(tenant)` and `resolveThemeByKey(key)`.
- `brand-marks.tsx`: Provides vector brand marks (`FaceMatchMark`, `AnyClubMark`, `ApogeeMark`, `ClientBrandMark`) and footer bands (`ClientFooterBand`, preserving Siqui's `WaveHorizon`).

## Usage Example
```ts
const theme = resolveClientTheme(tenant);
```
Inputs: `Tenant | null` returned by `GET /api/v1/tenant/context`.
Outputs: `ClientThemeConfig` consumed by `ClientShell`, `ClientHero`, `EventSelector`, `SearchResultsGrid`, and `ClientPanelPage`.
