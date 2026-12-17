import type { PlanOptions } from "../installer/plan.ts";
import { planProject } from "../installer/transaction.ts";
import { showPreview, showResult, showTarget } from "../ui/preview.ts";
import { Cancelled, type Terminal } from "../ui/terminal.ts";

type ReviewOptions = {
  ui: Terminal;
  dryRun: boolean;
  yes: boolean;
  signal: AbortSignal;
  allowBack?: boolean;
  allowRemoval?: boolean;
  requireApproval?: boolean;
  interactive?: boolean;
};
const cancel = { value: "cancel", label: "Cancel" };
const back = { value: "back", label: "Back to selections" };

export async function review(
  options: ReviewOptions,
  plan: PlanOptions,
): Promise<"back" | 0 | 3> {
  const {
    ui,
    dryRun,
    yes,
    signal,
    allowBack,
    allowRemoval,
    requireApproval,
    interactive = true,
  } = options;
  const decisions = new Map<string, "adopt" | "backup">();
  while (true) {
    const operation = await planProject({ ...plan, decisions });
    const { preview } = operation;
    const changed = showPreview(ui, preview);
    if (dryRun) {
      ui.line("Dry run complete.");
      return preview.blocked ? 3 : 0;
    }

    if (preview.blocked) {
      if (!interactive) return 3;
      for (const target of preview.targets.filter(({ blocked }) => blocked)) {
        const adopt = target.action === "adopt";
        const replace =
          target.reason === "modified" ||
          ((target.reason === "unmanaged" || target.reason === "ownership") &&
            target.desired);
        const choices = [
          { value: "keep", label: "Keep files and defer this plan" },
          ...(adopt
            ? [{ value: "adopt", label: "Adopt the identical files" }]
            : []),
          ...(replace
            ? [
                {
                  value: "backup",
                  label: target.desired
                    ? "Back up and replace"
                    : "Back up and remove",
                },
              ]
            : []),
          { value: "diff", label: "Show file changes" },
          ...(allowBack ? [back] : []),
          cancel,
        ];
        let choice = await ui.choose(`Resolve ${target.path}`, choices);
        while (choice === "diff") {
          showTarget(ui, target);
          choice = await ui.choose(`Resolve ${target.path}`, choices);
        }
        if (choice === "cancel") throw new Cancelled();
        if (choice === "back") return "back";
        if (choice === "keep") return 3;
        decisions.set(target.path, choice === "adopt" ? "adopt" : "backup");
      }
      continue;
    }
    if (!changed) return 0;
    const removes = preview.targets.some(({ action }) => action === "remove");
    if (
      !yes ||
      decisions.size ||
      (removes && !allowRemoval) ||
      requireApproval
    ) {
      const approval = await ui.choose("Apply these changes?", [
        cancel,
        { value: "apply", label: "Apply this plan" },
        ...(allowBack ? [back] : []),
      ]);
      if (approval === "back") return "back";
      if (approval !== "apply") throw new Cancelled();
    }
    signal.throwIfAborted();
    await operation.apply(preview);
    showResult(ui, preview);
    return 0;
  }
}
