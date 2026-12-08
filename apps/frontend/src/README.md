# Frontend Source

## Purpose
Main client application codebase for the Face Match multi-tenant user interface.

## Internal Architecture
- `app`: Host-aware route pages (`hub/` for root domain, `client/` and `client/panel/` for client subdomains, `components/` for shared face-search studio primitives, `auth/callback/` for optional Google Drive OAuth).
- `themes`: Visual identity registry (`siqui`, `anyclub`, `apogee`, `custom`) and vector brand marks.
- `components`: Shared UI primitives, layout wrappers, and Siqui motion motifs.
- `hooks`: Custom React state and OAuth hooks (`use-auth.ts`).
- `lib`: Host detection (`host.ts`), same-origin multi-tenant API client (`tenant-api.ts`), Drive OAuth client (`api.ts`) and selfie resize helpers (`image-upload.ts`), types, and animations.
- `main.tsx`: React DOM entry point that lazy-loads the page selected by host and path. The static HTML and React suspense fallback share a loading status that preserves the prepainted canvas.
