# SkillBind showcase site

The site is a separate Next.js workspace package. It does not initialize or
modify the root CLI as a Next.js project.

Run `pnpm website:dev` for local preview and `pnpm website:build` to export
the static site into `website/out`. The output can be served by any static
file host. Next.js static export does not support request-time server features.

For a project subdirectory, set `NEXT_PUBLIC_BASE_PATH=/SkillBind` before building.
Omit it when serving from the domain root. Preview the export with a static file
server mounted at the same path. CI builds the subdirectory variant.

The design uses the existing product brief and published repository facts.
Keep claims about the source catalog, configured targets and release status in
sync with `docs/PRODUCT.md`, `docs/CLI_SPEC.md` and the registry review
workflow. Do not treat source links or interface mockups as evidence that an
unverified feature is live.

The build reads the validated CLI registry and agent definitions. The expandable
example uses the CLI serializers on synthetic inputs. Agent paths describe
configuration only. Verify each integration before advertising support.

The only client interaction requiring JavaScript is clipboard access. Keep the
example accessible with native details and summary elements. Font licenses ship
in public/licenses alongside the reusable SVG artwork. Verify keyboard
focus, narrow viewports, the exported files and hosting paths before publishing.

The current source repository is
[github.com/imtaki/SkillBind](https://github.com/imtaki/SkillBind).
