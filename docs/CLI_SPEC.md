# CLI contract

Use skillbind as the proposed executable. No arguments prints help with init suggested. All project operations use the current directory. Output should explain next actions without stack traces for routine failures.

| Command | Behavior |
| --- | --- |
| init | Detect locally, customize, choose agents and skills, preview and confirm. Existing state offers configure, restore, redetect and cancel. |
| configure | Edit stack, agents and preferences. Preview new recommendations and destination changes. |
| add [id] | Browse curated skills or select a unique short or namespaced ID. Explain dependencies. |
| remove [id] | Select managed roots only. Explain dependents, orphans and exclusions. Never remove a required node alone. |
| list | Read local state and bundled pins. Show ID, publisher, destinations and current, missing, modified, update available or unmanaged status. No network. |
| update [id] | Compare locked revisions with reviewed bundled pins. Show old and new commits, changed files and affected roots. Confirm before advancing. |
| install | Restore validated locked bytes only. Missing content can be recreated. Never silently replace different content. |

## Wizard behavior

1. Show a compact SkillBind header and evidence grouped by category. Default to accepting strong signals. Offer customize and start manually. Empty projects open the picker.
2. Use a single searchable grouped picker. Match case-insensitive names, IDs and aliases across all categories. Filter without losing hidden selections. Show counts and implied entries. Support arrows, group collapse/expand, Space toggle, Enter accept, clear query and back. Keep keyboard hints visible. Provide an accessible numbered fallback for limited terminals.
3. Preselect reliably detected agents on first run. Require one or more. Explain shared destinations. On re-entry preserve configured choices.
4. Show recommended and optional groups, skill publisher, match reasons, missing coverage and dependency labels. Use an explicit details action for source, revision, license, scripts, applicability and conflicts. Keep typing available for search. Provide single-choice prompts for conflicts and confirmations.
5. Preview all operations grouped by target, including resources, state files, adoption, backups and removals. Show zero-change results. Back preserves explicit choices. Changing technologies refreshes automatic recommendations without discarding manual choices or saved skill roots. Resolve conflicts before final approval. Cancel before applying leaves project bytes untouched.
6. Summarize installed skills separately from directory count. Report skipped items, recovery paths, warnings and useful next commands.

Use Clack with restrained color, no artificial delays, bounded scrolling, text equivalents for indicators, ASCII fallback and readable narrow terminal layouts. Sanitize all externally supplied terminal text. Restore cursor and input mode on every exit.

In `init`, press Esc to go back in a picker, Ctrl+U to clear the search and Ctrl+D on a skill to open its details. Use `init --plain` for numbered prompts. Enter a number to toggle an item, `/query` to search, `/` to clear the search, `d NUMBER` for skill details, or `back` to return to the previous step.

## Flags and exit behavior

- -h / --help and -v / --version work outside projects. --no-color and NO_COLOR suppress color.
- --dry-run on modifying commands renders the verified plan without project writes, including state, backups or lock guards. Temporary downloads may be required. It takes precedence over --yes.
- -y / --yes accepts safe defaults for explicit requests, including unchanged managed updates. Never infer consent to adopt, overwrite modified or unmanaged files, broaden removals or clear a blocking conflict. Require explicit destructive choices.
- Outside a TTY, allow help, version, list, fully specified previews and safe locked restoration. Other requests require complete unambiguous inputs and safe approval or fail promptly. No full CI interface in 0.1.
- `init` and `configure` require a TTY, including with `--plain`, `--dry-run` or `--yes`.
- `install` can restore missing locked copies with redirected input. If existing files require adoption or replacement, it reports the blocked targets and exits without writes. `list` reports individual directory status, including unmanaged entries, with no network access.
- Use an explicit ID for a redirected `add` or `remove`. `update` without an ID requests all reviewed updates. Targeted updates may also advance dependencies. Changes affecting other roots and removals that would discard orphans require interactive review before applying. Dry runs preview the proposed scope.
- During removal, keep an orphaned dependency by selecting it as a new root. During configuration, clear remembered exclusions before reviewing recommendations. A removed, currently recommended root is excluded until you clear the preference or explicitly re-add it.
- Exit 0 for success or no-op, 1 for operational failure, 2 for invalid invocation or state, 3 for unresolved conflicts or required interaction, 130 for cancellation. Send diagnostics to stderr. Do not hang on EOF.
