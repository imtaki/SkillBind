import { type AgentId, agentIds, agents } from "../agents/catalog.ts";
import type { ProjectConfig } from "../config/schemas.ts";
import { type ApprovedHistory, InvalidProjectState } from "../config/state.ts";
import {
  expandTechnologies,
  recommendSkills,
} from "../core/recommendations.ts";
import { resolveSkills } from "../core/skills.ts";
import { detectProject } from "../detection/project.ts";
import { inspectSelection, type PlanOptions } from "../installer/plan.ts";
import type { Skill, Technology } from "../registry/schemas.ts";
import { Cancelled, type Item, type Terminal } from "../ui/terminal.ts";
import { review } from "./review.ts";

type InitOptions = {
  cwd: string;
  technologies: Technology[];
  skills: Skill[];
  ui: Terminal;
  dryRun: boolean;
  yes: boolean;
  signal: AbortSignal;
  stage?: PlanOptions["stage"];
  history?: ApprovedHistory;
  configure?: boolean;
};
const cancel = { value: "cancel", label: "Cancel" };

function skillDetails(
  ui: Terminal,
  skill: Skill,
  reasons: { text: string; technologies: string[] }[],
) {
  ui.line(`${skill.name} (${skill.id}) by ${skill.publisher}`);
  ui.line(skill.description);
  ui.line(
    `Source github.com/${skill.source.repository} / ${skill.source.path}`,
  );
  ui.line(`Revision ${skill.source.commit}`);
  ui.line(`License ${skill.license}. Publisher status ${skill.trust}.`);
  for (const { text, technologies } of reasons)
    ui.line(`Applicability ${text} (${technologies.join(", ")})`);
  ui.line(`Dependencies ${skill.dependencies.join(", ") || "none"}`);
  ui.line(`Conflicts ${skill.conflicts.join(", ") || "none"}`);
  ui.line(
    "The preview lists staged resources. Your agent may execute skill scripts.",
  );
}

export async function initialize(options: InitOptions): Promise<0 | 3> {
  const { ui, technologies, skills, history, cwd, signal } = options;
  const catalog = new Map(skills.map((skill) => [skill.id, skill]));
  const stack = new Map(
    technologies.map((technology) => [technology.id, technology]),
  );
  const saved = await inspectSelection(cwd, catalog, history);
  if (options.configure && !saved.config)
    throw new InvalidProjectState(
      "No configured project. Run skillbind init first.",
    );
  const plan = {
    cwd: saved.root,
    catalog,
    expectedState: saved.bytes,
    signal,
    ...(options.stage ? { stage: options.stage } : {}),
    ...(history ? { history } : {}),
  };
  ui.line("SkillBind setup");
  let action = "new";
  if (saved.config) {
    action = options.configure
      ? "configure"
      : await ui.choose("This project already has a SkillBind configuration.", [
          { value: "configure", label: "Configure current selections" },
          { value: "restore", label: "Restore locked skills" },
          { value: "redetect", label: "Review detected technologies" },
          cancel,
        ]);
    if (action === "cancel") throw new Cancelled();
    if (action === "restore") {
      const result = await review(options, {
        ...plan,
        intent: { kind: "install" },
      });
      return result === "back" ? 3 : result;
    }
    for (const id of saved.config.technologies) {
      if (!stack.has(id))
        throw new InvalidProjectState(
          `Unknown configured technology ${id}. Use a compatible SkillBind version.`,
        );
    }
  }

  const detection = await detectProject(saved.root, technologies);
  for (const warning of detection.warnings)
    ui.line(`Warning: ${warning.path}: ${warning.message}`);
  for (const [category, entries] of Map.groupBy(
    detection.technologies,
    ({ id }) => stack.get(id)?.category,
  )) {
    ui.line(`Detected ${category}`);
    for (const { id, evidence } of entries) {
      const sources = evidence.map((item) =>
        item.kind === "package"
          ? `${item.path} / ${item.section} / ${item.name}`
          : `${item.path}${item.kind === "fact" && item.field ? ` / ${item.field}` : ""}`,
      );
      ui.line(`  ${stack.get(id)?.name ?? id} (${sources.join(", ")})`);
    }
  }
  for (const { id, evidence } of detection.suggestions)
    ui.line(
      `Possible ${stack.get(id)?.name ?? id} (${evidence.map((item) => (item.kind === "package" ? item.name : item.path)).join(", ")})`,
    );
  for (const { id, paths } of detection.agents)
    ui.line(`Project marker for ${agents[id].label} (${paths.join(", ")})`);

  const detected = detection.technologies.map(({ id }) => id);
  const savedStack = saved.config?.technologies ?? [];
  let selectedStack = [...savedStack];
  let step = "stack";
  if (action === "redetect")
    selectedStack = [...new Set([...savedStack, ...detected])];
  if (action === "new" && detected.length) {
    const choice = await ui.choose("How would you like to set up this stack?", [
      { value: "accept", label: "Use detected technologies" },
      { value: "customize", label: "Customize detected technologies" },
      { value: "manual", label: "Start manually" },
      cancel,
    ]);
    if (choice === "cancel") throw new Cancelled();
    if (choice !== "manual") selectedStack = detected;
    if (choice === "accept") step = "agents";
  }

  let selectedAgents =
    saved.config?.agents ?? detection.agents.map(({ id }) => id);
  const choices = new Map<string, boolean>();
  let exclusions = saved.config?.excludedSkills ?? [];
  if (options.configure && exclusions.length) {
    const preference = await ui.pick({
      message: "Choose which exclusions to keep",
      items: exclusions.map((id) => ({
        value: id,
        label: catalog.get(id)?.name ?? id,
        group: "Excluded skills",
        hint: id,
      })),
      selected: exclusions,
    });
    if (preference.action === "back") throw new Cancelled();
    exclusions = preference.selected;
  }
  const allowedDependencies = new Set<string>();
  const pinned = new Map(catalog);
  for (const skill of saved.previous?.ordered ?? [])
    pinned.set(skill.id, skill);
  while (true) {
    signal.throwIfAborted();
    if (step === "stack") {
      const result = await ui.pick({
        message: "Choose technologies",
        items: technologies.map(({ id, name, category, aliases }) => ({
          value: id,
          label: name,
          group: category,
          aliases,
          hint: detected.includes(id) ? "detected" : "",
        })),
        hints: (roots) =>
          new Map(
            expandTechnologies(stack, roots)
              .filter(({ impliedBy }) => impliedBy.length > 0)
              .map(({ id, impliedBy }) => [
                id,
                `implied by ${impliedBy.join(", ")}`,
              ]),
          ),
        selected: selectedStack,
      });
      selectedStack = result.selected;
      if (result.action === "back") throw new Cancelled();
      step = "agents";
    } else if (step === "agents") {
      ui.line(
        "Codex, Cursor, OpenCode and GitHub Copilot share .agents/skills.",
      );
      const result = await ui.pick({
        message: "Choose at least one agent",
        items: agentIds.map((id) => ({
          value: id,
          label: agents[id].label,
          group: agents[id].root,
        })),
        selected: selectedAgents,
        required: true,
      });
      selectedAgents = result.selected as AgentId[];
      step = result.action === "back" ? "stack" : "skills";
    } else {
      const suggestions = recommendSkills(
        stack,
        selectedStack,
        saved.config?.skills ?? [],
        exclusions,
      );
      if (suggestions.coverageGaps.length)
        ui.line(
          `No reviewed recommendations for ${suggestions.coverageGaps.map((id) => stack.get(id)?.name ?? id).join(", ")}.`,
        );
      const recommended = new Map(
        suggestions.recommendations.map((entry) => [entry.id, entry]),
      );
      let selectedSkills = [...pinned.keys()].filter(
        (id) => choices.get(id) ?? recommended.get(id)?.preselected,
      );
      const items = [...pinned.values()]
        .map((skill): Item => {
          const suggestion = recommended.get(skill.id);
          return {
            value: skill.id,
            label: `${skill.name} by ${skill.publisher}`,
            group:
              suggestion?.priority === "recommended"
                ? "Recommended"
                : "Optional",
            hint: [
              exclusions.includes(skill.id) ? "excluded" : "",
              skill.dependencies.length
                ? `needs ${skill.dependencies.join(", ")}`
                : "",
            ]
              .filter(Boolean)
              .join("; "),
          };
        })
        .sort((a, b) => b.group.localeCompare(a.group));
      for (const { id, reasons } of suggestions.recommendations)
        for (const reason of reasons)
          ui.line(
            `${pinned.get(id)?.name ?? id}: ${reason.text} (${reason.technologies.join(", ")})`,
          );
      if (items.length) {
        const result = await ui.pick({
          message: "Choose skills",
          items,
          selected: selectedSkills,
          details: true,
          onToggle(id, selected) {
            choices.set(id, selected);
            allowedDependencies.delete(id);
          },
        });
        selectedSkills = result.selected;
        if (result.action === "back") {
          step = "agents";
          continue;
        }
        if (result.action === "details") {
          const skill = result.item && pinned.get(result.item);
          if (skill) {
            skillDetails(ui, skill, recommended.get(skill.id)?.reasons ?? []);
            await ui.choose("Return to skill selection", [
              { value: "continue", label: "Continue" },
            ]);
          }
          continue;
        }
      } else {
        ui.line("The bundled catalog has no reviewed skills.");
      }

      const nextExclusions = new Set(
        exclusions.filter((id) => !allowedDependencies.has(id)),
      );
      for (const { id, priority } of suggestions.recommendations)
        if (
          priority === "recommended" &&
          !selectedSkills.includes(id) &&
          !allowedDependencies.has(id)
        )
          nextExclusions.add(id);
      for (const id of selectedSkills) nextExclusions.delete(id);
      const resolution = resolveSkills(pinned, selectedSkills, [
        ...nextExclusions,
      ]);
      for (const skill of resolution.ordered) {
        if (selectedSkills.includes(skill.id)) continue;
        ui.line(
          `Dependency ${skill.id} required by ${resolution.requiredBy.get(skill.id)?.join(", ")}`,
        );
      }
      let edit = false;
      for (const issue of resolution.issues) {
        const excluded = issue.kind === "excluded";
        const message = excluded
          ? `${issue.skill} is excluded and required by ${issue.requiredBy.join(", ")}`
          : `${issue.skills.join(" and ")} ${issue.kind === "conflict" ? "conflict" : "share an install name"}`;
        const choice = await ui.choose(message, [
          { value: "edit", label: "Edit skill selection" },
          ...(excluded
            ? [{ value: "allow", label: "Allow this dependency" }]
            : []),
          cancel,
        ]);
        if (choice === "cancel") throw new Cancelled();
        if (choice === "allow" && excluded) {
          nextExclusions.delete(issue.skill);
          allowedDependencies.add(issue.skill);
        } else {
          edit = true;
          break;
        }
      }
      if (edit) continue;
      const config: ProjectConfig = {
        version: 1,
        technologies: selectedStack,
        agents: selectedAgents,
        skills: selectedSkills,
        excludedSkills: [...nextExclusions],
      };
      const result = await review(
        { ...options, allowBack: true },
        {
          ...plan,
          intent: { kind: "configure", config },
        },
      );
      if (result !== "back") return result;
      step = items.length ? "skills" : "agents";
    }
  }
}
