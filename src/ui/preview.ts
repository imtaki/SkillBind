import type { planProject } from "../installer/transaction.ts";
import type { Terminal } from "./terminal.ts";

type Preview = Awaited<ReturnType<typeof planProject>>["preview"];
type Target = Preview["targets"][number];
const actions = {
  create: "Create",
  restore: "Restore",
  update: "Update",
  unchanged: "Unchanged",
  adopt: "Adopt",
  remove: "Remove",
  conflict: "Conflict",
  "replace-with-backup": "Replace with backup",
  "remove-with-backup": "Remove with backup",
};

export function showTarget({ line }: Terminal, target: Target) {
  line(
    `${actions[target.action]} ${target.path}${target.blocked ? ` [blocked: ${target.reason}]` : ""}`,
  );
  if (target.observedIntegrity)
    line(`  Current hash ${target.observedIntegrity}`);
  if (target.previous)
    line(`  Previous ${target.previous.id} @ ${target.previous.commit}`);
  if (target.desired) {
    line(`  Desired ${target.desired.id} @ ${target.desired.commit}`);
    line(`  Desired hash ${target.desired.integrity}`);
    if (target.desired.dependencies.length)
      line(`  Depends on ${target.desired.dependencies.join(", ")}`);
  }
  if (target.requiredBy.length)
    line(`  Required by ${target.requiredBy.join(", ")}`);
  if (target.backup) line(`  Backup ${target.backup}`);
  for (const { path, change } of target.files) line(`  ${change} ${path}`);
}

export function showPreview(ui: Terminal, preview: Preview) {
  if (
    !preview.state.length &&
    !preview.preservedTargets.length &&
    preview.targets.every(({ action }) => action === "unchanged")
  ) {
    ui.line("No changes.");
    return false;
  }
  ui.line("Planned changes");
  for (const target of preview.targets) showTarget(ui, target);
  for (const path of preview.preservedTargets) ui.line(`Preserve ${path}`);
  for (const state of preview.state) {
    ui.line(`${state.before ? "Update" : "Create"} ${state.path}`);
    for (const line of state.after.trimEnd().split("\n")) ui.line(`  ${line}`);
  }
  return true;
}

export function showResult({ line }: Terminal, preview: Preview) {
  const targets = preview.targets.filter(({ desired }) => desired);
  const count = new Set(targets.map(({ desired }) => desired?.id)).size;
  line(
    `Setup complete. ${count} ${count === 1 ? "skill" : "skills"} in ${targets.length} ${targets.length === 1 ? "directory" : "directories"}.`,
  );
  for (const { backup } of preview.targets)
    if (backup) line(`Backup kept at ${backup}`);
  line("Run skillbind list to inspect this setup.");
}
