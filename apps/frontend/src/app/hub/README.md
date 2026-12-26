# hub

## Purpose
Root-domain Euaki Business Hub displaying listed clients and published albums in Euaki's own clean, neutral gallery/marketplace identity (`#F7F8FA` / `#FFFFFF` / `#0F1115` / `#F5C518`), completely distinct from Siqui's retro branding so each client's logo and colors stand out on their own.

## Internal Architecture
- `hub-clients-cache.ts`: Shared `sessionStorage` stale-while-revalidate cache (`fm_hub_clients_v1`), deterministic sorting, and in-flight request deduplication for `GET /api/v1/hub/clients`, shared between `/` and `/app`.
- `page.tsx`: At `/app`, consumes `hub-clients-cache.ts`, reads optional `?q=` and `?categoria=` query parameters forwarded from `/`, and drives instant search, category filtering, active-album filtering, and a 2-column Hub layout displaying macro brands/clients only (album selection happens inside each client's subdomain).
- `components/`: Scroll-revealed `HubHeader` (with inline search, no signup CTA), `HubHero` (with search input and quick suggestions), `HubSidebar` (categories with counts, availability toggle, and suggested clients), `ClientShowcaseGrid`, `LandingHubSection` (live public Hub preview embedded on `/`), and `HubFooter`.
- `signup/`: Self-service client registration page (`/cadastro`).
- `landing.tsx` and `landing.css`: Hub-only introduction for participants and organizers at `/` in a gallery aesthetic with high-contrast signal yellow (`#F5C518`) accents on graphite and white. Embeds a hero search bar (forwarding queries to `/app?q=...` with View Transitions), quick-access brand chips, and `LandingHubSection` so participants jump straight into published events or `/app` without extra hops. Unknown Hub paths show a not-found page. The illustrative viewfinder gallery auto-advances with directional slide transitions (keeping images mounted across transitions), optical scan lock, click/swipe/thumbnail/keyboard navigation, and a GPU-composited SVG aperture shutter unless reduced motion is enabled, paired with an organizer ROI section featuring a live branded frame/theme/face-focus preview and click-to-copy email alongside `mailto:contact@euaki.app`.
