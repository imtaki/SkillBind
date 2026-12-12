# Architecture

One npm package using TypeScript strict mode, ESM, pnpm, Commander, Clack, Picocolors, Zod, Vitest, tsdown, Biome, Changesets and GitHub Actions. Start with Node ≥22.20, subject to the selected [skills API](https://github.com/vercel-labs/skills/blob/main/docs/api.md) and other engine checks. Pin the toolchain and commit pnpm-lock.yaml.

## Module boundaries

| Area under src | Contract |
| --- | --- |
| cli.ts and commands/ | Parse argv, build a command intent, bind adapters, map failures to exit codes. |
| ui/ | Theme, searchable multi-select, single-choice prompts, details, plan renderer and confirmation. No project writes. |
| detection/ | Read bounded root metadata once. Return facts with evidence and warnings. |
| registry/ | Validate and index read-only bundled definitions relative to the installed package. Generate editor JSON schemas from the same definitions. |
| agents/ | Map stable agent IDs to discovery hints and normalized relative roots. |
| core/ | Pure recommendation, dependency, conflict and desired-state planning functions with deterministic ordering. |
| config/ | Strict project and lock parsing, canonical serialization and state comparisons. |
| installer/ | Source adapter, staging, hashing, destination inspection, transaction and recovery. Only writer of project changes. |

Pass small typed values and injected IO functions. Keep the core runnable with in-memory fixtures. Avoid a plugin system. Build the runtime catalog deterministically from the reviewed source JSON. Ensure the packed CLI can locate it outside the development checkout.

## Execution

1. Use the current directory as project root. Resolve its canonical location once. Never walk into parents or nested workspaces. Load state, catalog and relevant project signals. Reject invalid state before network access.
2. Compute the intended config and dependency closure. Compare the lock and disk to classify changes. Collapse shared physical targets and preserve other managers' files, including skills-lock.json.
3. For material changes validate approved pins, stage selected content once per revision, verify hashes and compare files. Produce an immutable plan with action, skill ID, relative target, reason, previous and desired hashes, source revisions, dependency edges and pending state changes.
4. Render the plan, resolve conflicts and recompute after edits. Dry-run stops here. Only confirmed operations reach the writer. Revalidate state and paths before applying. See [security](SECURITY.md).
5. Verify final hashes, serialize state and report results. A repeated operation with identical state performs zero writes. Local list and healthy locked restore need no network.

## Retrieval adapter

Verify the selected version's resolveSource and installSkills functions against a local test upstream. Pass exact reviewed ref, compare returned commit and declared directory and name. Copy only the selected skill to a private temporary cwd with universal target, copy mode, lockfile and telemetry disabled, duplicate names rejected and symlinks rejected. Never inherit implicit agent selection or project configuration. Treat warnings about skipped content and any per-item failure as failed staging. Dispose sources and temporary state on every exit. Check preservation of all reviewed resources and required notices. If the API cannot enforce these controls, isolate an alternative pinned retrieval path behind the same contract and document the limitation before enabling it.

## Agent targets

Initial paths follow the [upstream compatibility table](https://github.com/vercel-labs/skills/blob/main/docs/agents.md). Verify with actual clients before release.

| ID | Display | Project root |
| --- | --- | --- |
| claude-code | Claude Code | .claude/skills |
| codex | Codex | .agents/skills |
| cursor | Cursor | .agents/skills |
| opencode | OpenCode | .agents/skills |
| github-copilot | GitHub Copilot | .agents/skills |

Use physical copies with independent target checks. Shared directories may be discovered by additional agents. Selection controls destinations, not agent isolation. Removing one of several consumers leaves the shared target intact. Detect using reliable agent-specific local markers or read-only API signals. A shared directory alone cannot identify which agent is installed.
