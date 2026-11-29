# CI Scripts

Single source of truth for the quality gate. GitHub Actions (`.github/workflows/ci.yml`) and the local pre-push hook (`.githooks/pre-push`) call these scripts, so a green local run means the same checks CI enforces (see ADR-006 in `AGENTS.md`).

| Script | Used by | Responsibility |
|---|---|---|
| `governance-checks.sh` | `Governance` job, local pipeline | Runs the three governance checks below. |
| `check_no_comments.py` | governance | Zero comments/docstrings in tracked `.py`, `.sql`, `.css` (Python tokenizer + AST, quote-aware SQL/CSS scanner). `--fix` strips them, replacing docstring-only bodies with `pass`. |
| `check-no-comments.mjs` | governance | Same rule for `.ts`, `.tsx`, `.mjs`, `.js` using the TypeScript parser from `apps/frontend/node_modules` (`/// <reference>` directives allowed). `--fix` strips them. |
| `check_readmes.py` | governance | Every tracked directory under `apps/` or `scripts/` that contains source files must have a `README.md` (static `public/` assets excluded). |
| `frontend-checks.sh` | `Frontend` job, local pipeline | `npm run lint` → `typecheck` → `test` → `build` in `apps/frontend`. |
| `backend-lint.sh` | `Backend lint` job, local pipeline | `ruff check` + `ruff format --check` with the root `ruff.toml`. |
| `check_migrations.py` | `Migrations & RLS` job | Needs `MIGRATION_DATABASE_URL` (owner, empty database) and `RUNTIME_ROLE`. Migrates and provisions twice, then checks applied files, the non-privileged runtime role, and FORCE RLS on every tenant table the runtime role can reach. |
| `audit-python.sh` | `Backend tests` job | Upgrades `pip` and runs `pip-audit` on the installed environment, ignoring only the `setuptools==69.5.1` build-pin advisories (`PYSEC-2025-49`, `PYSEC-2026-1918`, `PYSEC-2026-3447`, `GHSA-xmj3-9gf7-h52w`). Remove them once `face_recognition_models` no longer needs `pkg_resources`. |
| `run-test-pipeline.sh` | pre-push hook, `make ci`, `npm run ci:local` | Governance, ruff, `pytest` (database tests run when `TEST_DATABASE_*` URLs are exported) and frontend checks, using `apps/backend/venv` when present. |
| `install-git-hooks.sh` | root `npm install` (`prepare`), `make install-hooks` | Sets `core.hooksPath=.githooks`. |

Running the database suite locally: create an empty database plus a login role without `SUPERUSER`/`BYPASSRLS`, then export `TEST_DATABASE_ADMIN_URL` and `TEST_DATABASE_RUNTIME_URL` before `make ci`.
