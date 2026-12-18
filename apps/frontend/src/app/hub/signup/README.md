# hub/signup

## Purpose
Self-service tenant registration flow (`/cadastro`) mounted exclusively on root Hub hostnames (`HUB_HOSTS`), letting photographers and event producers create a new subdomain tenant and owner account via `POST /api/v1/hub/signup`.

## Files
- `page.tsx`: Collects brand name, auto-slugified subdomain preview, category (`festas`, `esportes`, `comunidades`, `corporativo`), hub visibility (`listed_on_hub`), owner email, and password, then renders direct links to the newly created subdomain showcase and `/painel`.
