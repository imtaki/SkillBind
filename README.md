# SkillBind

SkillBind turns local project evidence into a plan for installing reviewed coding agent skills. It shows the files it would write, the agent directories they go into, and the revisions it will lock before you approve changes.

The CLI is in beta development. The bundled registry has 40 technology definitions. MongoDB projects can opt into schema design guidance. Other stacks may have gaps in skill coverage. See the [verification record](docs/TESTING.md) for native client evidence.

## Try it locally

Use Node.js 22.20 or later and pnpm 11.25.0. In the SkillBind checkout, run:

```sh
pnpm install --frozen-lockfile --ignore-scripts
pnpm build
pnpm test:pack
```

In a separate project directory, point Node at the built CLI. Replace the path with the absolute path to your checkout:

```sh
node "/path/to/SkillBind/dist/cli.mjs" init --plain --dry-run
node "/path/to/SkillBind/dist/cli.mjs" init --plain
node "/path/to/SkillBind/dist/cli.mjs" list
```

`init` needs an interactive terminal. `--plain` uses numbered prompts. The dry run shows the proposed files without writing to the project. As reviewed skills become available, some previews may fetch their exact revisions to verify file contents.

## Commands

Once installed, run these from your project directory.

| Command | Use it to |
| --- | --- |
| `skillbind init` | Detect your stack and choose agent targets and skills. |
| `skillbind configure` | Change the stack, agents, or previously excluded skills. |
| `skillbind list` | See locked revisions and the status of each physical copy. |
| `skillbind install` | Restore missing files from the exact approved revisions in your lockfile. |
| `skillbind add <id>` | Add a reviewed skill and its required dependencies. |
| `skillbind remove <id>` | Remove a selected root and review any dependencies left without a root. |
| `skillbind update [id]` | Preview and advance to newer reviewed revisions. Omit the ID to review all updates. |

Use a unique short ID or the full `publisher/skill` ID. Preview a particular update with `skillbind update <id> --dry-run`. `--yes` accepts safe changes, while adoption, backup and replacement, and expanded scope can require a separate interactive decision. See the [CLI contract](docs/CLI_SPEC.md).

## Share a setup with your team

`skillbind.json` records technology, agent and skill choices, including exclusions. `skillbind-lock.json` records exact revisions, dependency links, hashes and target paths. Review and commit both files. You can also commit installed files where their licenses permit it. Use path-specific Git attributes to preserve exact file bytes when a repository normally converts line endings. On a fresh checkout, use `skillbind install` to restore files you chose to omit. See the [configuration reference](docs/CONFIGURATION.md).

If `list` reports a modified copy, review the edit before applying an update. If configuration and lock state disagree, restore a matching pair from Git or review a reconciliation with `skillbind configure`. For an interrupted write, follow the [recovery instructions](docs/SECURITY.md#interrupted-writes).

## Contributing

See the [contribution guide](CONTRIBUTING.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md), and [security reporting policy](SECURITY.md). SkillBind source is available under the [MIT license](LICENSE).
