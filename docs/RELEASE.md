# SkillBind release preparation

## Rehearse locally

Run the checks in [TESTING.md](TESTING.md), then run `pnpm release:prepare`.
The command builds, packs, installs, and smoke tests the CLI offline in a fresh
fixture. It saves the tarball it tested and a SHA-256 checksum in
`artifacts/release/`. Keep the checksum with the archive when you share it for
review.

On GitHub, the manually dispatched **Prepare release package** workflow
accepts protected `main`, runs the local checks, and uploads an archive named
for the tested commit. Use the ordinary CI matrix for operating system and
Node version coverage. Record install, recovery, and native client evidence
for the same release revision in [TESTING.md](TESTING.md).

### Local rehearsal on 2026-12-17

- Windows, Node.js 26.14.0, pnpm 11.25.0, and npm 11.21.3. Lint, typecheck,
  registry validation, CLI build, offline pack smoke test, and website build
  passed. The test suite reported 82 passing tests and one POSIX-only skip.
- Windows also passed lint, typecheck, registry validation, the CLI build,
  the offline pack smoke test, and the same 82 tests with Node.js 22.20.0.
- `npm publish ./artifacts/release/skillbind-0.1.0.tgz --dry-run --offline --ignore-scripts`
  verified the 19 package entries while the manifest remained private.
- Tarball SHA-256 `3abb662426677661e47fe8cffc53f78a017a161da1c7c1777f88b70aaa3f360d`.

The public GitHub API reported that `main` was unprotected at this rehearsal.
Enable branch protection before dispatching release preparation.

### MongoDB preview on 2026-12-18

- The private `skillbind@0.1.0` candidate bundles 40 technology definitions and
  one optional skill, MongoDB Schema Design. The tarball has 19 package entries.
- The tested tarball is `artifacts/release-candidate-34e77629/skillbind-0.1.0.tgz`.
  Its SHA-256 is `56b24574e847488d48de86d661e84aeca1d5338c39729ef825b27910d5eaad3b`.
  The offline packed CLI smoke test and npm publish dry run passed.
- Windows checks passed on Node 22.20.0 and 26.14.0 with pnpm 11.25.0.
  Both test runs reported 84 passes and one POSIX-only skip. The static website
  built on Node 26.14.0.
- The public npm registry returned HTTP 404 for `skillbind`. This records name
  availability at the time of the check. Publication requires an authorized
  npm account and confirmation of the copyright holder.

## Package and notice review

The package allowlist includes the compiled CLI, static registry, generated
schemas, and license notices, plus the package manifest and README. The smoke
test checks the exact file list and installs the tested tarball outside the
source checkout. Website assets and development fixtures stay in the
repository.

| Bundled dependency | Version | Declared license |
| --- | --- | --- |
| Commander | 15.1.0 | MIT |
| YAML | 2.9.1 | ISC |
| Zod | 4.6.7 | MIT |
| Clack Prompts | 1.9.0 | MIT |
| Clack Core | 1.6.0 | MIT |
| fast-wrap-ansi | 0.2.4 | MIT |
| fast-string-width | 3.0.2 | MIT |
| fast-string-truncated-width | 3.0.3 | MIT |
| sisteransi | 2.0.1 | MIT |

The build copies each bundled dependency's notice into the tarball. The CLI
license uses provisional attribution to SkillBind contributors. Confirm the
copyright holder before the first public release. Candidate skill content and
its notices require separate review.

## First public release

1. Confirm the owner and final npm identity. On 2026-12-17 the public npm
   endpoint returned HTTP 404 for the proposed `skillbind` name. Recheck before release.
   The package manifest points to `imtaki/SkillBind`, which uses `main` as its
   default branch. The npm lookup does not reserve the name.
2. Resolve the open [verification and catalog checks](IMPLEMENTATION_PLAN.md).
   Review the [changelog](../CHANGELOG.md), exact tarball digest, and package
   contents with the maintainer. The preview package retains `private: true`.
3. Use a separate approved release change to enable the agreed npm identity.
   Use Changesets to record version and changelog changes after the initial
   release. Keep package preparation and publication separate.
4. Once the package exists, configure its npm trusted publisher for the
   approved workflow filename and protected GitHub environment. Use a
   supported npm CLI and a GitHub-hosted runner. Scope OIDC permission to the
   publish job and require a maintainer decision before public distribution.
   See [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/).

GitHub branch and environment protections, npm ownership, and trusted
publisher registration require maintainer access to the respective accounts.
