# Bundled registry contract

Author one JSON file per definition under registry/technologies/<category>/<id>.json and registry/skills/<publisher>/<slug>.json. Generate matching schemas under registry/schemas/. Validate with strict Zod objects, reject unknown fields, require normalized lowercase kebab-case identifiers, and sort by stable IDs. Do not fetch a live catalog at runtime.

Run `pnpm registry:check` to validate definitions, graphs and schema freshness. Run `pnpm registry:generate` after changing validation schemas. The build writes the sorted `dist/catalog.json` bundled in the tarball. Empty optional lists can be omitted from definition files. The bundle has 40 technology records. MongoDB has an optional schema design recommendation.

## Shape examples

Illustrative only. Placeholder pins and hashes must fail production validation.

```json
{
  "id": "nextjs",
  "name": "Next.js",
  "category": "frontend",
  "aliases": ["next", "next.js"],
  "detection": {"packages": ["next"], "files": ["next.config.js", "next.config.mjs", "next.config.ts"]},
  "implies": ["react"],
  "recommendations": [
    {"skill": "vercel/react-best-practices", "priority": "recommended", "reason": "React rendering guidance applies to this Next.js app."}
  ]
}
```

```json
{
  "id": "vercel/react-best-practices",
  "name": "React Best Practices",
  "installName": "vercel-react-best-practices",
  "description": "React performance guidance.",
  "publisher": "Vercel",
  "trust": "official",
  "license": "MIT",
  "source": {"type": "github", "repository": "vercel-labs/agent-skills", "path": "skills/react-best-practices", "commit": "<40 lowercase hex digits>"},
  "integrity": "sha256-<64 lowercase hex digits>",
  "dependencies": [],
  "conflicts": []
}
```

InstallName must equal the reviewed SKILL.md name. Preserve the actual upstream name regardless of registry slug. Trust is official or community. Both require review. Support optional noticePaths for repository-relative license files copied under a reserved notices directory inside the installed tree with collision checks. Hash the final payload. Record review evidence in the registry PR. Use [Agent Skills](https://agentskills.io/specification) for name, description, directory and resource rules. Dependencies are SkillBind registry IDs only. Never infer them from prose or install external software.

## Initial 40 technology records

Package signals are exact direct keys in dependencies, devDependencies, optionalDependencies or peerDependencies. File signals use bounded, allowlisted relative paths. Additional typed facts can be referenced by detection.facts. Match any strong signal. Preserve the source of each match.

| Category | IDs and first signals |
| --- | --- |
| frontend | react (react), nextjs (next or next.config.*), vue (vue), nuxt (nuxt), svelte (svelte), sveltekit (@sveltejs/kit), angular (@angular/core), astro (astro) |
| backend | express (express), nestjs (@nestjs/core), hono (hono), fastify (fastify) |
| languages | typescript (typescript or tsconfig.json), javascript (explicit JS entry or manual) |
| database | postgresql, mysql, sqlite, mongodb (static Prisma provider declarations, driver-only evidence shown as suggestions), supabase (@supabase/supabase-js) |
| orm | prisma (prisma, @prisma/client or prisma/schema.prisma), drizzle (drizzle-orm), typeorm (typeorm), mongoose (mongoose) |
| styling | tailwindcss (tailwindcss), shadcn-ui (matching components.json structure), css-modules (manual), sass (sass) |
| testing | vitest (vitest), jest (jest), playwright (@playwright/test), cypress (cypress), testing-library (@testing-library scope) |
| infrastructure | docker (Dockerfile or Compose), kubernetes (recognized manifest or manual), vercel (vercel.json), cloudflare (Wrangler config), github-actions (.github/workflows YAML files) |
| build | vite (vite), webpack (webpack), turborepo (turbo or turbo.json) |

Expand shorthand file families to literal permitted names in definitions. Parse metadata as data only. Do not evaluate config, read secrets or crawl the repository. Warn on malformed, oversized or ambiguous evidence. Provide manual selection for every record. Keep implications explicit, e.g. Next.js implies React. Display them with their reasons. Save selected roots, derive implied records.

The detection layer supplies these facts from bounded metadata reads.

- `javascript-entry` matches a relative JS entry declared in `main`, `module`, `bin`, or `exports`. `testing-library-package` matches direct dependencies in the `@testing-library` scope.
- `prisma-postgresql`, `prisma-mysql`, `prisma-sqlite` and `prisma-mongodb` require one supported literal provider in `prisma/schema.prisma`. Driver packages alone produce suggestions. [Prisma schema reference](https://www.prisma.io/docs/orm/v7/reference/prisma-schema-reference)
- `shadcn-components` requires style plus component and utility aliases in `components.json`. [shadcn/ui configuration](https://ui.shadcn.com/docs/components-json)
- `kubernetes-manifest` checks common built-in resource shapes in `deployment`, `k8s` and `kubernetes` YAML files at the root and `deployment` YAML files in `k8s/` or `kubernetes/`. `github-actions-workflow` checks direct YAML files in `.github/workflows`.

File contents are limited to 1 MiB per detection input, and evidence directory listings are limited to 128 entries per directory. The regular-file presence allowlist lives in the [registry schema](../src/registry/schemas.ts).

## Resolution rules

1. Validate paths, ID uniqueness, category consistency, alias ambiguity, all references, no self-edges, and acyclic implication and dependency graphs. Reject impossible dependency closures.
2. Expand technology implications. Union by skill ID, merge reasons, and let recommended outrank optional. Preserve existing choices. Suppress preselection for exclusions. Empty coverage is valid.
3. Add dependency closure for chosen roots. Use stable topological order with dependencies first, reverse for removals. Report cycles with the full chain. A required exclusion needs explicit consent to clear or the requesting root must be dropped.
4. Treat declared conflicts symmetrically. Explain both sides, offer a choice or neither, and recompute. Block simultaneous distinct IDs with colliding normalized install names. Resolve ambiguous short IDs interactively or return candidates without writing.
5. Keep shared dependencies while any root needs them. Confirm orphan removal or promote retained orphans to explicit roots. Never silently remove skills based on lost detection.

## Curation

Review candidates from [Vercel](https://github.com/vercel-labs/agent-skills), [Next.js](https://github.com/vercel/next.js/tree/canary/skills), [Prisma](https://github.com/prisma/skills), [Supabase](https://github.com/supabase/agent-skills), [shadcn](https://github.com/shadcn-ui/ui/tree/main/skills/shadcn) and [Anthropic](https://github.com/anthropics/skills). No candidate is approved by this list.

Check provenance, permitted redistribution, attribution, trigger specificity, relevant versions, duplicate guidance, scripts, links, external calls and hidden instructions. Keep version-sensitive advice optional or omit when applicability is uncertain. Review upstream diffs at immutable pins and verify final hashes independently. Changes require a registry PR, fixture and human approval. Keep previous approved tuples needed for restoration in a bundled historical index. Mark revoked entries blocked for new writes with an actionable diagnostic. No unreviewed live search fallback.

### Previous revisions

When replacing or retiring a reviewed pin, copy its full skill definition into
`registry/history/<publisher>/<slug>.json` before changing the current catalog.
Each file has the skill `id` and a `revisions` array. Each array entry has a
`skill` object containing the old definition and an optional `revoked` boolean.
Use the [history schema](../registry/schemas/history.schema.json) to validate the
record. Keep old dependencies, conflicts, notices, install names and hashes
intact. Historical dependencies can refer to skills that have also retired.

A pin can appear once across the current catalog and history for its ID. To
revoke the current pin, move it into history with `revoked: true`, then replace
or remove the current definition and adjust its recommendations. The CLI
recognizes the old lock and can list or remove existing copies. It blocks
restoring the revoked bytes or writing them to another target.

History ships in the same static catalog. It supplies metadata for validating
existing locks. Browsing, recommendations and new installs use the current
skill list.
