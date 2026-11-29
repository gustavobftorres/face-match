# Frontend Unit Tests

Node's built-in test runner (`npm test` → `node --test tests/*.test.mjs`). Each file transpiles one TypeScript module from `src/lib` with `esbuild` and imports it directly, so tests need no browser or bundler.

- `tenant-api.test.mjs`: same-origin requests, CSRF header handling, status-preserving `ApiError`, and the admin, hub and public event API calls.
