# SkillBind 0.1 product brief

A developer runs `npx skillbind init` in a project, accepts or edits local detection, picks coding agents, reviews a short list of explained recommendations and approves exact file changes. This is the intended command after publication. Target a sub-minute happy path on a typical small repository with a working network. Measure it before making a speed claim.

## Audience and promise

Individual developers and teams should be able to inspect what agents will read, keep their own edits and reproduce the same approved instructions across machines. A teammate cloning committed skills should be able to use them immediately. A maintainer can review the sources, changes and notices in a pull request.

## Market and boundaries

[StackSkills](https://www.stackskills.sh/cli) and [Skillgrab](https://github.com/briascoi/skillgrab) already match dependencies to skills. [Vercel Skills](https://github.com/vercel-labs/skills) already provides multi-agent installation and commit locks. SkillBind adds reviewed mappings with explanations, remembered exclusions, explicit dependency handling and per-target protection. Use existing retrieval infrastructure. Avoid popularity-based auto-installation.

Ship one local CLI, a bundled JSON catalog, five agent targets, seven commands, project configuration and a lockfile. No account, telemetry, runtime service, AI inference or global installs. Aim for 40 technology records and 8–15 reviewed skills. Coverage gaps are visible. Never relax review to meet a count.

Recommend committing both state files and all licensed installed resources. Teams choosing generated installs can ignore specific managed paths and run install after cloning. Leave Git and ignore rules untouched. Publish the CLI under MIT with separate upstream notices.

## Working identity

On 2026-12-12 both [skillbind](https://registry.npmjs.org/skillbind) and [skillseed](https://registry.npmjs.org/skillseed) returned 404 at npm. [SkillSeed](https://github.com/ht426/skillseed) already covers agent skill creation. [skill-mcp](https://github.com/tsumon/skill-mcp) describes an earlier skillbind CLI as deleted. Use SkillBind provisionally. A lookup does not reserve a package or establish name rights. Recheck before publication. Keep the executable, state filenames and UI branding centralized.

See [roadmap](ROADMAP.md) for expansion order and [implementation plan](IMPLEMENTATION_PLAN.md) for release gates.
