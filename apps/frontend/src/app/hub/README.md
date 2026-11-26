# hub

## Purpose
Root-domain Face Match Business Hub displaying all active clients (Siqui, AnyClub, Apogee) and their published events in Face Match's own clean neutral editorial identity.

## Internal Architecture
- `page.tsx`: Orchestrates fetching `GET /api/v1/hub/clients`, search filtering across clients and events, and error/loading states.
- `components/`: Presentation modules (`HubHeader`, `HubHero`, `ClientShowcaseGrid`, `RecentEventsStrip`).

## Data Flow
`GET /api/v1/hub/clients` -> `HubPage` -> clicking a client opens its subdomain (`client.url`), clicking a published event opens `${client.url}/eventos/${event.slug}`.
