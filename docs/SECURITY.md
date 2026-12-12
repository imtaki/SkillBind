# Trust and recovery contract

Treat project files, remote instructions, agent metadata and lockfiles as untrusted. [Agent Skills trust guidance](https://agentskills.io/client-implementation/adding-skills-support) explains why project instructions can influence agent behavior. Review and hashes cannot guarantee a skill is safe. Explain that agents may run scripts later. Never execute skill code, package lifecycle hooks, project configuration or external prerequisites during detection or installation.

## Inputs and privacy

- Only permit reviewed public GitHub owner/repository, path, commit, name and integrity tuples from the bundled catalog or approved history. Reject arbitrary URLs, local paths and overrides in project state. Disable implicit telemetry, user configs and interactive credential prompts. Test the adapter's network behavior. Network only for explicit retrieval, never background analytics.
- Bound manifest size, downloaded file count, expanded bytes and time. Start with 1 MiB per detection input, 1,000 payload files and 20 MiB per skill, tune against reviewed fixtures. Bound retrieval separately for large upstream repositories. Fail closed on incomplete validation. Never read .env or print sensitive content.
- Require regular files and directories only. Reject symlinks, junctions, special files, traversal, absolute paths, drive prefixes, alternate data streams, reserved devices, case-folding or Unicode collisions and trailing Windows dots or spaces. Validate every existing ancestor under the canonical project root, including state and backup locations. Refuse ambiguous destinations. Escape terminal control characters.
- Treat the lockfile as a claim. Recompute approved paths independently and compare current bytes. Ignore no extra user files inside a skill directory. Refuse unsafe changes even under --yes.

## Integrity algorithm

Hash the final staged regular files including resources and notices. Normalize relative paths to NFC and forward slashes, reject duplicate normalized paths and sort by UTF-8 bytes. For each file feed SHA-256 with a four-byte unsigned big-endian path length, UTF-8 path, eight-byte unsigned big-endian byte length and raw file bytes. Prefix lowercase hex output with sha256-. Exclude metadata such as mtimes. Do not ignore hidden files. File order and empty directories are insignificant. Verify release fixtures on Windows, Linux and macOS. Document Git line-ending conversion as a possible source of drift and recommend path-specific attributes for byte preservation.

## Decisions per physical target

| Observed state | Permitted action |
| --- | --- |
| Missing approved target | Create or restore after plan approval. |
| Valid old tuple and matching bytes | Leave, update or remove as requested and previewed. |
| Tracked but different bytes | Keep by default. Offer diff, cancel or explicit backup before replacement or removal. |
| No valid ownership | Leave alone. Only explicit backup and replacement during install may take over. Never remove as a standalone action. |
| Identical unmanaged content | Offer explicit adoption without rewriting. |
| Unsafe path or invalid type | Abort without mutation. |

## Write protocol

1. Stage outside active destinations. Validate all payloads and plan before asking for approval. Dry runs and preapproval cancellation leave no project artifacts.
2. Acquire an exclusive per-project write guard. Recheck state bytes, target hashes and path ancestry immediately before each change. Abort on races or existing writers. Do not silently break stale guards.
3. For explicit replacements preserve altered or unmanaged originals outside the checkout in a private per-user recovery location with a unique run ID. Show location and verify backup bytes before proceeding. Never delete persistent backups automatically.
4. Use same-filesystem temporary siblings for rename operations. Move originals aside, promote complete verified copies and retain prior state files. Remove only exact validated managed directories by reversible rename. Never recursively clear an agent root.
5. Verify installed payloads, then replace config and lock via temporary files. Re-read both. On error or cancellation reverse completed steps, preserving any unexpected concurrent changes. Release the guard after cleanup.
6. If rollback fails, retain originals, report exact recovery locations and affected targets, and exit nonzero. Document manual recovery for interrupted writes. Multi-directory crash atomicity is outside 0.1. No automatic Git actions.
