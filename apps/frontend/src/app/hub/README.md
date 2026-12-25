# hub

## Purpose
Root-domain Euaki Business Hub displaying listed clients and published albums in Euaki's own clean, neutral gallery/marketplace identity (`#F7F8FA` / `#FFFFFF` / `#0F1115` / `#FF4D1C`), completely distinct from Siqui's retro branding so each client's logo and colors stand out on their own.

## Internal Architecture
- `page.tsx`: At `/app`, loads `GET /api/v1/hub/clients` once with `sessionStorage` stale-while-revalidate caching and drives instant search, category filtering, active-album filtering, and a 2-column Hub layout displaying macro brands/clients only (album selection happens inside each client's subdomain).
- `components/`: Scroll-revealed `HubHeader` (with inline search, no signup CTA), `HubHero` (with search input and quick suggestions), `HubSidebar` (categories with counts, availability toggle, and suggested clients), `ClientShowcaseGrid`, and `HubFooter`.
- `signup/`: Self-service client registration page (`/cadastro`).
- `landing.tsx` and `landing.css`: Hub-only introduction for participants and organizers at `/`. Unknown Hub paths show a not-found page. Search links open `/app` and the Hub footer links to `/#recursos`. The illustrative photo carousel runs locally. The SVG aperture animation plays on entry and on replay unless reduced motion is enabled. Quote requests open the visitor’s mail client.
