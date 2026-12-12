# SkillBind implementation plan

**Status** — Planning complete. Application development has not started. The proposed npm name is unreserved. Read [product](PRODUCT.md), [architecture](ARCHITECTURE.md) and [contributor instructions](../AGENTS.md) first. Use this sequence for 0.1. Each milestone depends on the preceding gate. Keep tasks small enough to test and review individually.

## M1 — Bootstrap and prove dependencies

- [ ] Initialize one strict TypeScript ESM package. Pin pnpm, Node floor and dependency versions. Configure tsdown executable entry with shebang, npm bin, package file allowlist, Biome, Vitest, Changesets and MIT license with confirmed copyright holder.
- [ ] Add pnpm scripts for lint, typecheck, test, registry:check, build and test:pack. Create a GitHub Actions matrix with read-only permissions. Start with help, version and argument errors. Keep unfinished commands out of published artifacts.
- [ ] Prove the Vercel API contract against a controlled local fixture. Verify exact pin, no telemetry, no project writes, complete resources, duplicate and symlink rejection, cleanup and partial failure handling. Record the supported API version and runtime. Test Clack filtering with multiple selections in a narrow terminal.
- [ ] Establish temporary project helpers and snapshots of paths and raw file hashes. Add a packed CLI smoke test outside the source tree.

**Gate** — Build, offline tests and packed help succeed. Any adapter shortfall has an isolated solution and regression test before enabling writes.

## M2 — Catalog and review workflow

- [ ] Implement [registry schemas](REGISTRY_SPEC.md), generated JSON schemas and a deterministic loader/index. Reject invalid graphs and unsafe source records with filenames and field paths.
- [ ] Populate the nine categories and 40 records. Add tiny synthetic skills for test fixtures only. Ship no placeholder revisions.
- [ ] Review candidate sources individually. Record licensing, notice mapping, actual skill names, commit SHA, resource hash, applicability and justification. Add approved history preservation checks against the previous released catalog. Build the runtime bundle and test it from the tarball.

**Gate** — Catalog validates offline. A contributor can add a standard package-based detection rule and recommendation using only JSON and tests. Review can continue toward the 8–15 target through beta.

## M3 — Detection and pure planning

- [ ] Parse bounded static project facts and reliable agent signals. Return evidence, warnings and unknowns. Keep manual selection viable without package.json.
- [ ] Implement implications, recommendation ordering, merged reasons, exclusions, graph closure, dependency order, orphan handling and conflict reports. Write pure unit tests before terminal integration.
- [ ] Implement desired-target mapping with deduplication and a pure plan diff over provided state snapshots. Include create, restore, update, remove, unchanged, adoption and conflict cases.

**Gate** — The same facts and catalog always produce the same plan. No IO in core. Fixtures prove shared dependencies and shared agent directories survive selective removal.

## M4 — State and safe execution · alpha

- [ ] Implement [state v1](CONFIGURATION.md), serialization and strict lock validation. Distinguish selected roots from dependencies. Preserve old pins during unrelated operations.
- [ ] Implement [security controls](SECURITY.md), source staging, canonical hashing, target classification, conflict policy and diff display data. Prevent arbitrary lock-driven fetches or writes.
- [ ] Implement approval-bound execution, guard acquisition, revalidation, verified backups, reversible target swaps, state replacement, verification and recovery diagnostics. Keep dry-run read-only in the checkout.
- [ ] Test idempotent install, modified content, historical restoration, network failure and rollback fault injection. Verify existing files from other managers remain untouched.

**Gate** — Local alpha can plan, apply and restore fixtures safely without the wizard. Failure tests prove preservation or identify retained recovery files.

## M5 — Interactive initialization

- [ ] Build [the CLI experience](CLI_SPEC.md) with shared prompt adapters and plain output. Implement grouped search, keyboard navigation, single-choice decisions and accessible fallback. Preserve selections on back.
- [ ] Connect init to detection, agent selection, recommendation details, dependency and conflict decisions, final preview and approved execution. Wire repeated init and cancellation.
- [ ] Verify keyboard-only workflows, interrupted input, narrow Windows terminals, visible status without color and no-op completion.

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
