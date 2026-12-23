# Frontend Unit Tests

Node's built-in test runner (`npm test` → `node --test tests/*.test.mjs`). Each file transpiles one TypeScript module from `src/lib` with `esbuild` and imports it directly, so tests need no browser or bundler.

- `brand-colors.test.mjs`: hex validation, WCAG contrast math, contrast issues, color mixing and motif derivation.
- `event-selection.test.mjs`: linked event matched by slug or id, unknown/closed slug yields no selection and the unavailable flag, client root default (first ready event, else first event), empty list.
- `tenant-api.test.mjs`: same-origin requests, CSRF header handling, status-preserving `ApiError`, ranked primary and review results, and the admin, hub and public event API calls.
- `share-studio.test.mjs`: cover-crop geometry, Instagram handle extraction, share captions/filenames, `MediaRecorder` MIME negotiation, and multi-tenant `ShareBrandProfile` registry resolution (active on `siqui`, disabled by default for other tenants until configured).
