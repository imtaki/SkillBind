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

## Planning inputs

Detection inspects only the canonical project root and allowlisted paths beneath it. It returns explicit strong matches, driver suggestions, unknown technology and agent IDs, and input warnings. Manual choices and remembered exclusions enter the resolver independently of detection. Skill resolution gives each dependency the selected roots that require it, so selective removal keeps dependencies in use and surfaces orphan choices.

The target planner compares desired targets with supplied ownership and filesystem observations. Each distinct path gets one planned operation. A missing observation blocks the plan, identical unmanaged bytes require adoption approval, and modified or unsafe paths require conflict handling. Dependency targets appear before dependents for installation and after dependents for removal. Lock validation, filesystem inspection for installation and write approval belong to M4.

## Execution

1. Use the current directory as project root. Resolve its canonical location once. Never walk into parents or nested workspaces. Load state, catalog and relevant project signals. Reject invalid state before network access.
2. Compute the intended config and dependency closure. Compare the lock and disk to classify changes. Collapse shared physical targets and preserve other managers' files, including skills-lock.json.
3. For material changes validate approved pins, stage selected content once per revision, verify hashes and compare files. Produce an immutable plan with action, skill ID, relative target, reason, previous and desired hashes, source revisions, dependency edges and pending state changes.
4. Render the plan, resolve conflicts and recompute after edits. Dry-run stops here. Only confirmed operations reach the writer. Revalidate state and paths before applying. See [security](SECURITY.md).
5. Verify final hashes, serialize state and report results. A repeated operation with identical state performs zero writes. Local list and healthy locked restore need no network.

## Retrieval adapter

The bootstrap [contract tests](../test/skills-api.test.ts) exercise `skills@1.10.1` with Node 22.23.3 on macOS. A public-shaped source uses a local Git fixture and mocked GitHub repository metadata. The tests verify an older exact commit, the skill path and name, universal copy mode, duplicate and link rejection, clone disposal, binary and hidden resources, and project bytes. They verify the repository lookup is the only fetch in this fixture with telemetry disabled. The API can report successful copies and failures in the same response. It also silently discards `metadata.json` when copying a selected skill.

Before enabling writes, implement bounded pinned retrieval behind the staging contract. Read the immutable GitHub tree and reviewed notices directly, validate entry types and paths, and verify every file against the reviewed payload hash. Reject incomplete trees and unavailable pins. The Skills package currently serves as a development-only reference for the fixture. The [pinned Skills API](https://raw.githubusercontent.com/vercel-labs/skills/71e158fd4abf3aa2f1c9d51d06e83d74a1cfa862/docs/api.md) checks cancellation between operations, and its Git retrieval can initialize submodules. The production staging path needs an enforced deadline and a resource budget.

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

Detection uses project-level marker presence as evidence of configuration. The contents of agent settings and rules are left unread, and native client installation and discovery still require verification. The local markers are Claude Code’s `.claude/settings.json` and `.claude/settings.local.json`, Codex’s `.codex/config.toml`, Cursor’s `.cursor/rules/*.mdc` and `.cursorrules`, OpenCode’s `opencode.json` and `opencode.jsonc`, and GitHub Copilot’s `.github/copilot-instructions.md`. [Claude Code settings](https://code.claude.com/docs/en/settings), [Codex configuration](https://developers.openai.com/codex/config-basic), [Cursor project rules](https://forum.cursor.com/t/how-to-use-project-rules-on-existing-file/130650), [OpenCode configuration](https://opencode.ai/docs/config/), [GitHub Copilot instructions](https://docs.github.com/en/copilot/reference/custom-instructions-support).
