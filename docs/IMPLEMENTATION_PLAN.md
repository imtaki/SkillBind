# SkillBind implementation plan

**Status** — The local CLI bootstrap, initial catalog, project detection, pure planning, alpha installer and interactive initialization are implemented. The package is private pending release review. Read [product](PRODUCT.md), [architecture](ARCHITECTURE.md) and [contributor instructions](../AGENTS.md) first. Use this sequence for 0.1. Each milestone depends on the preceding gate. Keep tasks small enough to test and review individually.

## M1 — Bootstrap and prove dependencies

- [x] Initialize one strict TypeScript ESM package with pinned pnpm and dependencies, a Node 22.20 floor, tsdown executable, package allowlist, Biome, Vitest and Changesets.
- [ ] Confirm the copyright holder. The local MIT notice uses provisional contributor attribution.
- [x] Add lint, typecheck, test, registry:check, build and test:pack scripts and a read-only GitHub Actions matrix. The bootstrap CLI supports help, version and argument diagnostics.
- [x] Exercise Skills 1.10.1 against a pinned local Git source and in a disposable stage. Record the resource-copy and retrieval limits in [architecture](ARCHITECTURE.md#retrieval-adapter). Verify Clack keyboard filtering and retained selections with 36-column test streams and a macOS pseudoterminal.
- [x] Add disposable project helpers, path and raw file-hash snapshots, and an offline packed CLI smoke test in a fresh directory with spaces.

**Gate** — Build, offline tests and packed help succeed. Any adapter shortfall has an isolated solution and regression test before enabling writes.

## M2 — Catalog and review workflow

- [x] Implement [registry schemas](REGISTRY_SPEC.md), generated JSON schemas and a deterministic loader/index. Reject invalid graphs and unsafe source records with filenames and field paths.
- [x] Populate the nine categories and 40 technology records. Exercise JSON-only recommendations with synthetic skills in disposable tests. Build the deterministic catalog and read it from the installed tarball.
- [ ] Review candidate sources individually. Record licensing, notice mapping, actual skill names, commit SHA, resource hash, applicability and justification. The bundled skill list is empty pending human review. Add approved history preservation checks as the first approved pins are introduced.

**Gate** — Catalog validates offline. A contributor can add a standard package-based detection rule and recommendation using only JSON and tests. Review can continue toward the 8–15 target through beta.

## M3 — Detection and pure planning

- [x] Parse bounded static project facts and agent-specific project markers. Keep manual choices available and record evidence, warnings and unknowns. Cover supported, malformed and ambiguous inputs in [detection fixtures](../test/detection.test.ts).
- [x] Expand implications, merge and order recommendations, honor exclusions, resolve closures in dependency order, and report conflicts and orphan choices. Cover these in [pure planning tests](../test/planning.test.ts).
- [x] Deduplicate destinations and classify changes from supplied ownership and filesystem observations. Fixtures plan a Next.js project from detection through target changes and confirm selective removal preserves shared dependencies and destinations.

**Gate** — The same facts and catalog always produce the same plan. No IO in core. Fixtures prove shared dependencies and shared agent directories survive selective removal.

## M4 — State and safe execution · alpha

- [x] Implement [state v1](CONFIGURATION.md), serialization and strict lock validation. Distinguish selected roots from dependencies. Preserve old pins during unrelated operations. See [state fixtures](../test/state.test.ts).
- [x] Implement [security controls](SECURITY.md), source staging, canonical hashing, target classification, conflict policy and diff display data. Prevent arbitrary lock-driven fetches or writes. See [staging fixtures](../test/staging.test.ts).
- [x] Implement approval-bound execution, guard acquisition, revalidation, verified backups, reversible target swaps, state replacement, verification and recovery diagnostics. Keep dry-run read-only in the checkout.
- [x] Test idempotent install, modified content, historical restoration, network failure and rollback fault injection. Verify existing files from other managers remain untouched. Regression fixtures cover late edits to parked files, blocked dotenv reads, manual config reconciliation and executable file modes. See [transaction fixtures](../test/transaction.test.ts).

**Gate** — Local alpha can plan, apply and restore fixtures safely without the wizard. Failure tests prove preservation or identify retained recovery files.

## M5 — Interactive initialization

- [x] Build [the CLI experience](CLI_SPEC.md) with shared prompt adapters and plain output. Implement grouped search, keyboard navigation, single-choice decisions and accessible fallback. Preserve selections on back.
- [x] Connect init to detection, agent selection, recommendation details, dependency and conflict decisions, final preview and approved execution. Wire repeated init and cancellation.
- [x] Verify keyboard-only dry run and approved setup in a Windows pseudoterminal with color suppressed. Repeat setup at 36 columns and verify a no-op restore. [Wizard fixtures](../test/init.test.ts) exercise narrow picker navigation, interrupted input, state races, byte-preserving dry run and cancellation, shared targets, remembered exclusions and explicit adoption under `--yes`. Recommendation and installation fixtures use synthetic skills. Native agent recognition and the cross-platform release matrix remain open.

**Gate** — A tester can configure a blank repository and customize a detected stack. Cancellation before confirmation leaves identical project bytes.

## M6 — Project lifecycle · beta

- [ ] Implement local list and exact install first. Then add configure, add, remove and update through the shared planner. Support short and full IDs, targeted updates, exclusions and drift suggestions.
- [ ] Apply consistent flags, error handling, non-TTY exits and confirmation policy across commands. Include dry-run previews of exact targets and state changes.
- [ ] Run [the complete journey](TESTING.md) and packed artifact tests on all supported operating systems. Verify all five native clients. Fix path assumptions before documenting them.

**Gate** — All seven commands pass the fixture matrix. No unexplained file changes or silent pin advances. Prepare a local beta tarball and release notes.

## M7 — Public 0.1 readiness

- [ ] Complete [verification gates](TESTING.md). Record catalog coverage, omissions, toolchain versions, agent evidence, known limitations and recovery steps. Review dependency and distribution licenses.
- [ ] Write README quick start, command examples, Git workflows, configuration reference, troubleshooting, CONTRIBUTING, code of conduct, vulnerability reporting policy and changelog. Add issue forms and PR review checklist. Keep this plan linked to maintained contracts.
- [ ] Recheck npm name, repository identity and package contents. Update branding consistently if needed. Configure protected manual release with Changesets and npm trusted publishing where supported. Verify via dry run. Never publish from a pull request.
- [ ] Present package digest, test results and outstanding risks for release approval. Publication is a separate external action.

**Done** — A clean packaged installation fulfills the product brief, safety guarantees and compatibility matrix. Move to [language expansion](ROADMAP.md) after 0.1. Keep future features outside this release.
