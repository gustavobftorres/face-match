# Frontend Source

## Purpose
Main client application codebase for the Face Match multi-tenant user interface.

## Internal Architecture
- `app`: Host-aware route pages (`hub/` for root domain, `client/` and `client/panel/` for client subdomains, `components/` for shared face-search studio primitives, `auth/callback/` for optional Google Drive OAuth).
- `themes`: Visual identity registry (`siqui`, `anyclub`, `apogee`, `custom`) and vector brand marks.
- `components`: Shared UI primitives, layout wrappers, and Siqui motion motifs.
- `hooks`: Custom React state and OAuth hooks (`use-auth.ts`).
- `lib`: Host detection (`host.ts`), same-origin multi-tenant API client (`tenant-api.ts`), legacy helpers (`api.ts`), types, and animations.
- `main.tsx`: React DOM entry point routing between the Business Hub and Client Subdomain hubs.
