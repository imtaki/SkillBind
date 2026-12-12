# SkillBind contributor guide

Start with [the execution plan](docs/IMPLEMENTATION_PLAN.md) and [product scope](docs/PRODUCT.md). This repository currently contains specifications only. Begin implementation when requested. Work through the plan in dependency order, recording completed tasks and evidence in the change summary. Keep unverified agent behavior and unreviewed sources clearly marked.

- Use one TypeScript ESM package and pnpm. Keep terminal interaction, pure resolution, untrusted input handling and project writes separate.
- Read [security](docs/SECURITY.md) and [configuration](docs/CONFIGURATION.md) before touching materialization or state. Every mutating command uses the same planner and writer. Never run project configuration or downloaded scripts.
- Preserve user files, including untracked files. Use disposable fixtures for installation tests. Do not initialize this repository as a sample project.
- Update the relevant contract, generated schemas and tests with behavior changes. Follow [registry review](docs/REGISTRY_SPEC.md) for catalog changes.
- After bootstrap run pnpm lint, pnpm typecheck, pnpm test, pnpm registry:check and pnpm build. Include packed CLI smoke tests for distribution changes. Report skipped checks and reasons.
- Keep publishing, package reservation and external announcements separate from local development. Confirm the final npm identity before release.
