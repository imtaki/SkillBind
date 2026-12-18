# Verification and release gates

Use Vitest and disposable projects with deterministic local sources. Inject filesystem errors and adapter results. Default tests must pass without network access, package publishing or real agent credentials.

| Suite | Required evidence |
| --- | --- |
| Registry | Every definition validates. Reject missing refs, alias ambiguity, invalid pins, dependency and implication cycles, collisions and impossible closures. Verify historical pins remain valid after registry bumps. |
| Detection | Empty repository, Next.js with Prisma, React with Vite, Vue with Nuxt, malformed metadata, unknown stacks, ambiguous drivers, manual choices and changed dependencies. Each strong signal has a positive and negative fixture. |
| Resolution | Multiple matches merge reasons, recommended wins, exclusions persist, dependency diamonds deduplicate, explicit conflicts block, orphan retention and shared target removal work. |
| State | Stable JSON round trips. Reject unsupported versions and malicious lock targets. Restore older approved bytes after catalog updates. Missing, revoked or unavailable pins fail without substitution. |
| Integrity | Golden hashes for binary, Unicode, newline, hidden and nested resource fixtures. Detect additional files, tampered downloads and one edited agent copy. |
| Protection | Unmanaged, identical unmanaged, modified, symlink, junction, traversal, reserved name and case collision tests. Cover --yes, malicious state, concurrent edits and attempted path swaps. |
| Transaction | Inject failures during staging, second target promotion, verification and both state writes. Compare pre/post project trees byte for byte. Simulate rollback failure and check actionable recovery output. |
| Terminal | Pseudo-terminal tests for filtering, hidden selections, back, cancel, resize, details and no-color. Verify no prompts on redirected input and stable exit codes. |
| Distribution | Install a packed tarball in a clean directory, resolve catalog outside source checkout, run binary with paths containing spaces, verify notices and exclude private fixtures. |

## End-to-end journey

The [release journey fixture](../test/lifecycle.test.ts) runs in CI with both a
detected Next.js project and a manual project. It uses synthetic skills and
disposable recovery and checkout directories.

1. Initialize a Next.js project with Claude Code, Codex and Cursor. Confirm three selected agents yield two destinations. Decline one recommendation.
2. Repeat setup, list and restore. Expect no duplicate recommendations, no repeated preselection of the exclusion and zero unnecessary writes.
3. Add a root sharing a dependency, modify one physical copy, preview an update and cancel. Assert byte-identical checkout. Require explicit backed-up replacement on retry.
4. Remove one shared-directory consumer and then a root. Confirm other consumers and dependencies survive. Remove the last dependent and review orphans.
5. Clone committed state into a temporary directory, omit installed files, restore from the lock with newer catalog entries available and compare exact hashes. Verify no hidden network on healthy list and restore.
6. Run the same journey against an empty manual project and an existing unmanaged skill. Confirm all foreign content survives declined actions.

## Release evidence

CI runs on Ubuntu, Windows and macOS at the supported Node floor and current supported LTS. Require formatting, type checks, registry checks, offline tests, build and packed smoke test. Separate opt-in upstream checks verify pinned retrieval, content, licenses and notices without following mutable branches.

The MongoDB preview installed the single pinned skill from the packed CLI in a
disposable Windows project and restored all 22 files byte for byte in a fresh
project. The check replayed GitHub responses from the fetched upstream Git
commit. GitHub's anonymous API rate limit blocked live retrieval during the
rehearsal. CI results for this candidate on Ubuntu and macOS remain unverified.

Before public release record each of the five client versions, OS, discovered path and successful recognition of a harmless fixture using native discovery. Check duplicate discovery with both roots present. Do not claim compatibility solely from an adapter table. Review plain terminal output, cancellation, recovery documentation and network traces. Time a small warm and cold setup separately. Report unresolved gaps and block unsupported claims.

| Client | Native discovery evidence |
| --- | --- |
| Codex CLI 0.178.0 on Windows | The [App Server skill list](https://developers.openai.com/codex/app-server/#skills) returned one enabled synthetic fixture from `.agents/skills` with a same-named fixture also present under `.claude/skills`. The two descriptions identified which copy was discovered. This check used a disposable project and did not invoke the skill. |
| OpenCode 2.6.1 on Windows | The native `skill.list` API returned one synthetic fixture from `.agents/skills` when a same-named fixture was also present under `.claude/skills`. The two descriptions identified which copy was discovered. The check used a private loopback server and did not invoke the skill. |
| GitHub Copilot CLI 1.0.128 on Windows | The [native skill list](https://docs.github.com/en/copilot/reference/copilot-cli-reference/cli-command-reference) returned one enabled synthetic fixture from `.agents/skills` when a same-named fixture was also present under `.claude/skills`. The two descriptions identified which copy was discovered. The check used a disposable project and did not invoke the skill. |
| Claude Code and Cursor | Native discovery still needs verification. |
