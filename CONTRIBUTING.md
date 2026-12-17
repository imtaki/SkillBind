# Contributing to SkillBind

Start with the [implementation plan](docs/IMPLEMENTATION_PLAN.md) and [contributor guide](AGENTS.md). Use Node.js 22.20 or later and the pnpm version pinned in `package.json`.

Run `pnpm install --frozen-lockfile --ignore-scripts`. Before opening a pull request, run:

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm registry:check
pnpm build
pnpm test:pack
```

Run `pnpm website:build` for website changes. Use disposable project directories for CLI tests. Keep installer behavior on the shared planner and writer. If you change a configuration or registry schema, run `pnpm registry:generate` and include the generated files.

For registry changes, attach evidence for the exact revision and follow the [source review rules](docs/REGISTRY_SPEC.md#curation). Keep candidate sources out of the bundled skill catalog until a human has approved them. Record the client version, operating system, and fixture path for any native compatibility claims.

Describe the behavior change and checks in your pull request. Use a Changeset for user-facing package changes after the initial release. Follow the [code of conduct](CODE_OF_CONDUCT.md) in project spaces.
