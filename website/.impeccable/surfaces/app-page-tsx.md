---
version: 1
slug: "app-page-tsx"
primary_target: "app/page.tsx"
related_targets: []
---

# Surface brief — SkillBind landing page

- **Target:** `website/app/page.tsx` (static Next.js export in `website/`)
- **Mode:** Persuade
- **Audience:** Individual developers and teams who configure coding agents in repositories and want reviewed, reproducible project instructions.
- **Job:** In seconds, understand that SkillBind maps the project stack to reviewed coding-agent skills, explains each recommendation and previews every file before writing; then take the primary action: copy `npx skillbind init`.
- **Proof:** Deterministic local planning, exact destination and file previews, human approval before writes, lockfile and verified restore, zero approved skill pins pending review, 40 technologies mapped across 9 categories, five agent targets, no account/telemetry/runtime service/AI inference.
- **Constraints:** Static Next.js export (`output: "export"`, basePath-aware, trailingSlash); keep pre-release and catalog-in-review status visible; never claim live catalog skills or a published npm package; preserve factual copy; accessible, responsive, light on dependencies; illustrative plan previews labeled synthetic.
- **Open decisions:** Skill catalog content stays empty until sources are reviewed; npm publication and native client verification remain pending.

## Direction contract

**THESIS:** A local-first developer CLI as a banknote-grade clearing certificate: every claim of review, pin and approval is printed like a serialed, verified instrument, refusing both the dark-terminal SaaS template and the cream-editorial serif default, with a calmer palette and familiar dev-tool reading order (chosen steer: mix with the category standard).

**OWN-WORLD:** Deep bottle-green intaglio ground (#123c32), pale mint security paper (#e9efe7), muted ochre rules (#b89a62), one terracotta-vermilion ink (#c8502c) reserved for the copy action and serial stamps; fine-line guilloche rosette as continuous underprint; double-ruled certificate panels, clearing slips, an issue register, Bodoni Moda didone display with Archivo UI and Spline Sans Mono for serials and code. Signature: one continuous engraved rosette breaking across section seams.

**STORY:** The visitor understands SkillBind matches their stack to reviewed agent skills, never writes without approval, and is in open, honest pre-release development; they copy `npx skillbind init`, then head to GitHub to follow or read the source.

**FIRST VIEWPORT:** Full-bleed dark green certificate: left Bodoni display headline "Know what your agent is told." with a short lede; right, over the guilloche rosette, a pale mint clearing slip with the command `npx skillbind init` and a working vermilion Copy command button; below, a ruled specimen proof strip and a full-width issue register (40 technologies mapped, 0 approved pins, 5 agent targets, catalog under human review, five agent names).

**FORM:** Grounded candidate 7, "Engraved certificate", chosen over the pick card and the spectral-rail challenger; composition fixed by the chosen first-viewport sketch `.impeccable/mocks/decision/sketch-assigned.html`; code-led build. seed:d7cca81fbf1c0a2d

**FINISH:** "unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance"
