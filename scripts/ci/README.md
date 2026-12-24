# CI Scripts

Single source of truth for the quality gate. GitHub Actions (`.github/workflows/ci.yml`, `terraform.yml`) and the local pre-push hook (`.githooks/pre-push`) call these scripts, so a green local run means the same checks CI enforces (see ADR-006 in `AGENTS.md`).

| Script | Used by | Responsibility |
|---|---|---|
| `governance-checks.sh` | `Governance` job, local pipeline | Runs the three governance checks below. |
| `check_no_comments.py` | governance | Zero comments/docstrings in tracked `.py`, `.sql`, `.css` (Python tokenizer + AST, quote-aware SQL/CSS scanner), and zero full-line comments in `.tf`, `.hcl`, `.sh`, `.yml`, `.yaml` (the generated `.terraform.lock.hcl` and heredoc bodies are skipped; a comment after code on the same line is not detected in these, and a `#` line inside a YAML block scalar is reported even when it is text). `--fix` strips comments and docstrings from `.py`, `.sql` and `.css`, replacing docstring-only bodies with `pass`; it never rewrites the line-based types and fails asking for a manual edit instead. |
| `check-no-comments.mjs` | governance | Same rule for `.ts`, `.tsx`, `.mjs`, `.js` using the TypeScript parser from `apps/frontend/node_modules` (`/// <reference>` directives allowed). `--fix` strips them. |
| `check_readmes.py` | governance | Every tracked directory under `apps/`, `scripts/` or `infra/` that contains source files (including `.tf`, `.hcl` and `.yaml`) must have a `README.md` (static `public/` assets excluded). |
| `frontend-checks.sh` | `Frontend` job, local pipeline | `npm run lint` → `typecheck` → `test` → `build` in `apps/frontend`. |
| `backend-lint.sh` | `Backend lint` job, local pipeline | `ruff check` + `ruff format --check` with the root `ruff.toml`. |
| `check_migrations.py` | `Migrations & RLS` job | Needs `MIGRATION_DATABASE_URL` (owner, empty database) and `RUNTIME_ROLE`. Migrates and provisions twice, then checks applied files, the non-privileged runtime role, and FORCE RLS on every tenant table the runtime role can reach. |
| `infra-checks.sh` | `Infra` job | `bash -n` and `shellcheck` on the deploy, instance and `scripts/ci` scripts, `actionlint` on the workflows (required in CI, skipped locally when not installed), `terraform fmt -check`, `validate` (bootstrap, production) and `terraform test` (production and every module). Needs no AWS credentials and keeps Terraform's working data in a temporary directory, so an initialised local backend is left alone. Not part of the pre-push hook. |
| `install-actionlint.sh` | `Infra` job | Downloads the pinned `actionlint` release for Linux x86_64, verifies its SHA-256 and unpacks it into the given directory. |
| `terraform-plan.sh` | `Terraform` workflow | Plans one environment against the real state from the `STATE_BUCKET`, `STATE_REGION` and `TFVARS` variables and prints the plan with its digest. With `--apply` it plans again and applies only when the digest equals `REVIEWED_DIGEST`. Meant for CI: it re-initialises the backend of the directory it runs in. |
| `audit-python.sh` | `Backend tests` job | Upgrades `pip` and runs `pip-audit` on the installed environment, ignoring only the `setuptools==69.5.1` build-pin advisories (`PYSEC-2025-49`, `PYSEC-2026-1918`, `PYSEC-2026-3447`, `GHSA-xmj3-9gf7-h52w`). Remove them once `face_recognition_models` no longer needs `pkg_resources`. It also ignores `CVE-2026-137940` (`GHSA-rr9w-vmjp-9cg9`, Pillow `ImageMath` integer division), which affects every Pillow release up to 13.0.0 and has no fixed version; the application never calls `ImageMath`. Remove it once a fixed Pillow is released. |
| `run-test-pipeline.sh` | pre-push hook, `make ci`, `npm run ci:local` | Governance, ruff, `pytest` (database tests run when `TEST_DATABASE_*` URLs are exported) and frontend checks, using `apps/backend/venv` when present. |
| `install-git-hooks.sh` | root `npm install` (`prepare`), `make install-hooks` | Sets `core.hooksPath=.githooks`. |

Running the database suite locally: create an empty database plus a login role without `SUPERUSER`/`BYPASSRLS`, then export `TEST_DATABASE_ADMIN_URL` and `TEST_DATABASE_RUNTIME_URL` before `make ci`.
