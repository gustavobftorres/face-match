# hub

## Purpose
Root-domain Face Match Business Hub displaying listed clients and published albums in Face Match's own clean, neutral gallery/marketplace identity (`#F7F8FA` / `#FFFFFF` / `#0F1115` / `#FF4D1C`), completely distinct from Siqui's retro branding so each client's logo and colors stand out on their own.

## Internal Architecture
- `page.tsx`: Loads `GET /api/v1/hub/clients` once with `sessionStorage` stale-while-revalidate caching and drives instant search, category filtering, active-album filtering, and a 2-column Hub layout displaying macro brands/clients only (album selection happens inside each client's subdomain).
- `components/`: Scroll-revealed `HubHeader` (with inline search, no signup CTA), `HubHero` (with search input and quick suggestions), `HubSidebar` (categories with counts, availability toggle, and suggested clients), `ClientShowcaseGrid`, and `HubFooter`.
- `signup/`: Self-service client registration page (`/cadastro`).
