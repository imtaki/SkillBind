# Project state v1

Use strict UTF-8 JSON with unique object keys and a 1 MiB limit per state file. Emit two-space indentation, LF, a final newline, sorted unique set arrays and deterministic object ordering without timestamps. Reject invalid or unknown schema versions with recovery guidance. Do not auto-rewrite newer files. Find the editor schemas with the registry schemas under `dist/schemas` in the package. The installer checks the approved graph and target ownership at runtime. [Config schema](../registry/schemas/skillbind.schema.json) · [Lock schema](../registry/schemas/skillbind-lock.schema.json)

## skillbind.json

```json
{
  "version": 1,
  "technologies": ["nextjs", "typescript"],
  "agents": ["claude-code", "codex"],
  "skills": ["vercel/react-best-practices"],
  "excludedSkills": []
}
```

Store accepted technology roots, at least one supported agent, explicit skill roots and deliberately declined recommendations. Disallow overlap between selected and excluded IDs. Optional unchecked choices are not exclusions. Adding an excluded skill explicitly clears that exclusion after review. Allow empty technology and skill arrays. Do not store absolute paths or secrets.

## skillbind-lock.json

Illustration with placeholders. Validate actual pins and names against the approved catalog history.

```json
{
  "lockfileVersion": 1,
  "skills": {
    "vercel/react-best-practices": {
      "name": "vercel-react-best-practices",
      "source": {
        "type": "github",
        "repository": "vercel-labs/agent-skills",
        "path": "skills/react-best-practices",
        "commit": "<40 lowercase hex digits>"
      },
      "integrity": "sha256-<64 lowercase hex digits>",
      "dependencies": [],
      "targets": [
        ".agents/skills/vercel-react-best-practices",
        ".claude/skills/vercel-react-best-practices"
      ]
    }
  }
}
```

Lock the complete reachable closure. Compare each physical copy independently against the same expected payload hash. Reject duplicate destinations, extra unreachable entries, missing dependencies and arbitrary target paths. Derive expected targets from agent roots and approved install names. Never use a lock-supplied path or URL directly for side effects.

## Reconciliation

- Init creates both files only after approval. Repeated init offers configure, restore, redetect or cancel. Do not discard existing state.
- Install restores precisely the locked graph. Validate roots, dependency edges and targets against config and reviewed historical metadata. Missing config or lock, unknown pins and mismatches fail with guidance to restore state from Git or explicitly reconcile via configure. Never fall forward to latest. A healthy local install is a no-op.
- Configure previews intentional edits and can rebuild missing lock state after review. Treat existing content without valid ownership as unmanaged. When manual edits make the saved config disagree with the lock, configure independently validates the locked pins, edges and possible destinations. It keeps existing pins for retained skills and lists old destinations outside the intended set as preserved. Existing content at an intended destination requires the usual unmanaged adoption or backup decision.
- Add and remove preserve unrelated pins. Resolve new nodes from the bundled catalog. Update alone advances existing revisions. Targeted updates changing a shared dependency require showing the affected roots and confirming any expanded scope. Reject incompatible mixed revisions.
- An updated registry must retain reviewed historical identity, payload hash, notice rules, conflicts and dependency edges for previously released pins. An older CLI missing a tuple asks for a compatible CLI. Restoration still depends on upstream availability when content is absent.
- Keep config, lock and files consistent. If skipping a conflict makes an operation incomplete, replan without the affected root or defer the entire operation. Never record a skipped write as successful.

## Drift

Compare fresh high-confidence facts with saved technology roots and implications on init, configure, add and update. Offer to review changes. Missing evidence is advisory. Preserve manual choices and existing installed roots. Exclusions remain visible and editable. List and install do not change preferences or perform discovery-driven upgrades.
