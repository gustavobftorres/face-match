# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`GLOSSARY.md`** at the repo root: the ubiquitous language of Face Match.
- **`AGENTS.md` section 2 (Architectural Decision Records)**: read the ADRs that touch the area you're about to work in. Section 1 holds the business rules and access-control matrix, which are equally binding.

If a glossary term is missing, **proceed silently**. Don't flag its absence; the `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) fills it in lazily when terms actually get resolved.

## File structure

Single-context repo:

```
/
├── AGENTS.md        ← business rules (§1) + ADRs (§2) + runbook + governance
├── GLOSSARY.md      ← domain vocabulary
├── docs/agents/     ← configuration for the engineering skills
└── apps/
    ├── backend/
    └── frontend/
```

## Recording decisions

This project keeps ADRs inside `AGENTS.md` section 2, not in `docs/adr/`. When a skill would create an ADR, append it there as the next `ADR-00N` entry using the existing `Decision` / `Rationale` format. `AGENTS.md` section 4 makes this mandatory for any new business rule, access policy, tenant/theme addition, or architectural decision.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `GLOSSARY.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal: either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR or business rule in `AGENTS.md`, surface it explicitly rather than silently overriding:

> _Contradicts ADR-002 (FORCE ROW LEVEL SECURITY), but worth reopening because…_
