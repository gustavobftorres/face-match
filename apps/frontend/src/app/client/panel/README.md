# client/panel

## Purpose
Authenticated Client Control Panel (`/painel` and `/manage`) on each client subdomain where authorized `owner`/`admin` users create and manage events, index Google Drive folders, and customize brand metadata.

## Internal Architecture
- `page.tsx`: Resolves tenant context, checks host-scoped session (`GET /api/v1/session`) and admin role (`GET /api/v1/admin/access`), polls while an import run is active, and switches between `Eventos e Drives` and `Identidade`.
- `components/`: `ClientLoginCard` (email/password + Google), `EventDriveManager`, and `BrandingSettingsCard`.
