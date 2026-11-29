# hooks

Custom React hooks for the optional Google Drive OAuth connection used by the client control panel to index private folders.

## Files

### `use-auth.ts`
Manages Drive OAuth state via `localStorage`:
- Loads stored credentials on mount and automatically expires stale tokens after 1 hour.
- Exposes `{ authState, login, logout, handleCallback }` for the control panel (`/painel`) and `/auth/callback`.
