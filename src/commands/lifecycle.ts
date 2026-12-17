import { agents } from "../agents/catalog.ts";
import type { ProjectConfig } from "../config/schemas.ts";
import {
  type ApprovedHistory,
  InvalidProjectState,
  resolveWithLockedPins,
} from "../config/state.ts";
import {
  expandTechnologies,
  recommendSkills,
} from "../core/recommendations.ts";
import {
  matchSkillId,
  orphanedSkills,
  type SkillResolution,
} from "../core/skills.ts";
import { desiredTargets } from "../core/targets.ts";
import { detectProject } from "../detection/project.ts";
import { inspectProject } from "../installer/filesystem.ts";
import { inspectSelection, type PlanOptions } from "../installer/plan.ts";
import { pinKey } from "../registry/pins.ts";
import type { Skill, Technology } from "../registry/schemas.ts";
import {
  Cancelled,
  InteractionRequired,
  type Terminal,
} from "../ui/terminal.ts";
import { review } from "./review.ts";

type Options = {
  cwd: string;
  skills: Skill[];
  technologies: Technology[];
  history?: ApprovedHistory;
  stage?: PlanOptions["stage"];
  recoveryHome?: string;
  signal: AbortSignal;
  ui: Terminal;
  interactive: boolean;
  dryRun: boolean;
  yes: boolean;
  command: "list" | "install" | "add" | "remove" | "update";
  id?: string;
};

export class InvalidSkillArgument extends Error {}

function findId(catalog: ReadonlyMap<string, Skill>, value: string) {
  const match = matchSkillId(catalog, value);
  if (match.kind === "match") return match.id;
  if (match.kind === "ambiguous")
    throw new InvalidSkillArgument(
      `Ambiguous skill ${value}. Use one of ${match.candidates.join(", ")}.`,
    );
  throw new InvalidSkillArgument(`Unknown skill ${value}.`);
}

function differentPin(a: Skill, b: Skill) {
  return pinKey(a) !== pinKey(b);
}

async function list(
  options: Options,
  saved: Awaited<ReturnType<typeof inspectSelection>>,
  catalog: ReadonlyMap<string, Skill>,
) {
  const { ui, signal } = options;
  const project = await inspectProject(saved.root);
  const targets =
    saved.config && saved.previous
      ? desiredTargets(saved.previous, saved.config.agents)
      : [];
  const known = new Set(targets.map(({ path }) => path));
  if (!saved.config) ui.line("No SkillBind configuration in this directory.");
  else if (!targets.length) ui.line("No skills are locked for this project.");

  for (const [skill, copies] of Map.groupBy(
    targets,
    (target) => target.skill,
  )) {
    const root = saved.config?.skills.includes(skill.id);
    ui.line(
      `${skill.id} by ${skill.publisher} (${root ? "root" : "dependency"})`,
    );
    const reviewed = catalog.get(skill.id);
    if (saved.revoked?.has(skill.id)) ui.line("  Locked pin revoked");
    if (reviewed && differentPin(skill, reviewed))
      ui.line(
        `  Update available: ${skill.source.commit} -> ${reviewed.source.commit}`,
      );
    for (const { path } of copies) {
      signal.throwIfAborted();
      let status: string;
      try {
        const current = await project.readTree(path);
        status = !current
          ? "missing"
          : current.integrity === skill.integrity
            ? "current"
            : "modified";
      } catch {
        status = "unable to verify";
      }
      ui.line(`  ${path}: ${status}`);
    }
  }
  for (const root of new Set(
    Object.values(agents).map((agent) => agent.root),
  )) {
    signal.throwIfAborted();
    let names: string[];
    try {
      names = await project.listDirectories(root);
    } catch {
      ui.line(`  ${root}: unable to list entries safely`);
      continue;
    }
    for (const name of names)
      if (!known.has(`${root}/${name}`))
        ui.line(`  ${root}/${name}: unmanaged`);
  }
  if (saved.config?.excludedSkills.length)
    ui.line(`Excluded: ${saved.config.excludedSkills.toSorted().join(", ")}`);
  return 0 as const;
}

async function showDrift(options: Options, config: ProjectConfig) {
  const stack = new Map(options.technologies.map((entry) => [entry.id, entry]));
  const selected = new Set(
    expandTechnologies(stack, config.technologies).map(({ id }) => id),
  );
  const detected = await detectProject(options.cwd, options.technologies);
  const extra = detected.technologies
    .map(({ id }) => id)
    .filter((id) => !selected.has(id));
  if (extra.length)
    options.ui.line(
      `New stack evidence: ${extra.join(", ")}. Run skillbind configure to review.`,
    );
}

function reportIssues(ui: Terminal, resolution: SkillResolution) {
  for (const issue of resolution.issues) {
    if (issue.kind === "excluded")
      ui.line(
        `${issue.skill} is excluded and required by ${issue.requiredBy.join(", ")}. Run skillbind configure to review exclusions.`,
      );
    else
      ui.line(
        `${issue.skills.join(" and ")} ${issue.kind === "conflict" ? "conflict" : "share an install name"}.`,
      );
  }
  return resolution.issues.length > 0;
}

async function browse(
  ui: Terminal,
  catalog: ReadonlyMap<string, Skill>,
  message: string,
) {
  const result = await ui.pick({
    message,
    items: [...catalog.values()].map(
      ({ id, name, publisher, dependencies }) => ({
        value: id,
        label: `${name} by ${publisher} (${id})`,
        group: publisher,
        hint: dependencies.length ? `needs ${dependencies.join(", ")}` : "",
      }),
    ),
    selected: [],
    required: true,
  });
  if (result.action !== "accept") throw new Cancelled();
  return result.selected;
}

function updateScope(
  catalog: ReadonlyMap<string, Skill>,
  locked: ReadonlyMap<string, Skill>,
  id?: string,
) {
  if (!id) return new Set(locked.keys());
  const advance = new Set<string>();
  const pending = [id];
  for (let next = pending.pop(); next !== undefined; next = pending.pop()) {
    if (advance.has(next)) continue;
    advance.add(next);
    const skill = catalog.get(next) ?? locked.get(next);
    if (skill) pending.push(...skill.dependencies);
  }
  return advance;
}

export async function runLifecycle(options: Options): Promise<0 | 3> {
  const { command, ui, cwd, history, signal, interactive, dryRun, id } =
    options;
  const catalog = new Map(options.skills.map((skill) => [skill.id, skill]));
  const saved = await inspectSelection(cwd, catalog, history, false);
  if (saved.config && !saved.previous)
    throw new InvalidProjectState(
      "Missing skillbind-lock.json. Restore it from Git or run skillbind configure.",
    );
  if (command === "list") return list(options, saved, catalog);
  if (!saved.config || !saved.previous)
    throw new InvalidProjectState(
      "No configured project. Run skillbind init first.",
    );
  const previous = saved.previous;
  const config = { ...saved.config };
  const plan = {
    cwd: saved.root,
    catalog,
    expectedState: saved.bytes,
    signal,
    ...(options.stage ? { stage: options.stage } : {}),
    ...(options.recoveryHome ? { recoveryHome: options.recoveryHome } : {}),
    ...(history ? { history } : {}),
  };
  if (command === "install") {
    const result = await review(
      { ...options, yes: options.yes || !interactive },
      { ...plan, intent: { kind: "install" } },
    );
    return result === "back" ? 3 : result;
  }

  const locked = new Map(previous.ordered.map((skill) => [skill.id, skill]));
  let intent: PlanOptions["intent"] = { kind: "configure", config };
  let requireApproval = false;
  if (command === "add" || command === "update")
    await showDrift(options, config);
  if (command === "update") {
    const selected = id === undefined ? undefined : findId(locked, id);
    const advance = updateScope(catalog, locked, selected);
    let desired: SkillResolution;
    try {
      desired = resolveWithLockedPins(config, catalog, previous, advance);
    } catch (error) {
      ui.line(
        `Cannot resolve compatible reviewed revisions. ${error instanceof Error ? error.message : String(error)}`,
      );
      return 3;
    }
    if (reportIssues(ui, desired)) return 3;
    const changed = desired.ordered.filter((skill) => {
      const old = locked.get(skill.id);
      return !old || differentPin(old, skill);
    });
    const removed = previous.ordered.filter(
      ({ id }) => !desired.requiredBy.has(id),
    );
    if (!changed.length && !removed.length) {
      ui.line("No reviewed updates available.");
      return 0;
    }
    const scope = new Set(selected ? previous.requiredBy.get(selected) : []);
    const affected = new Set(
      [...changed, ...removed].flatMap(({ id }) => [
        ...(previous.requiredBy.get(id) ?? []),
        ...(desired.requiredBy.get(id) ?? []),
      ]),
    );
    ui.line(`Affected roots: ${[...affected].sort().join(", ")}`);
    // A targeted update may touch dependencies used by other roots.
    const expandsScope = Boolean(
      selected &&
        (scope.size > 1 || [...affected].some((root) => !scope.has(root))),
    );
    requireApproval = expandsScope || removed.length > 0;
    if (expandsScope)
      ui.line(
        "This update also affects other roots that share the changed dependencies.",
      );
    if (removed.length)
      ui.line(`No longer required: ${removed.map(({ id }) => id).join(", ")}.`);
    intent = { kind: "update", advance };
  } else {
    const choices =
      command === "add"
        ? catalog
        : new Map([...locked].filter(([id]) => config.skills.includes(id)));
    if (id === undefined && !choices.size) {
      ui.line(
        command === "add"
          ? "The bundled catalog has no reviewed skills."
          : "No selected roots to remove.",
      );
      return 0;
    }
    if (id === undefined && !interactive)
      throw new InteractionRequired(
        `Specify a skill ID for skillbind ${command} outside an interactive terminal.`,
      );
    const selected =
      id === undefined
        ? await browse(
            ui,
            choices,
            command === "add"
              ? "Choose skills to add"
              : "Choose roots to remove",
          )
        : [findId(command === "remove" ? locked : choices, id)];
    if (command === "add") {
      config.skills = [...new Set([...config.skills, ...selected])];
      config.excludedSkills = config.excludedSkills.filter(
        (id) => !selected.includes(id),
      );
    } else {
      config.skills = config.skills.filter((id) => !selected.includes(id));
      for (const id of selected) {
        if (!previous.roots.includes(id)) {
          ui.line(
            `${id} is a dependency required by ${previous.requiredBy.get(id)?.join(", ")}. Remove its roots first.`,
          );
          return 3;
        }
      }
      const proposed = resolveWithLockedPins(config, catalog, previous);
      const referenced = selected.filter((id) => proposed.requiredBy.has(id));
      if (referenced.length) {
        for (const id of referenced)
          ui.line(
            `${id} is still required by ${proposed.requiredBy.get(id)?.join(", ")}.`,
          );
        return 3;
      }
      const stack = new Map(
        options.technologies.map((entry) => [entry.id, entry]),
      );
      const { recommendations } = recommendSkills(
        stack,
        config.technologies,
        [],
        [],
      );
      config.excludedSkills = [
        ...new Set([
          ...config.excludedSkills,
          ...recommendations
            .filter(
              ({ id, priority }) =>
                priority === "recommended" && selected.includes(id),
            )
            .map(({ id }) => id),
        ]),
      ];
      const orphans = orphanedSkills(previous, proposed);
      if (orphans.length) {
        ui.line(`Orphans without a selected root: ${orphans.join(", ")}.`);
        if (interactive && !dryRun) {
          const retained = await ui.pick({
            message: "Choose any orphaned dependencies to keep as roots",
            items: orphans.map((id) => ({
              value: id,
              label: id,
              group: "Orphaned dependencies",
            })),
            selected: [],
          });
          if (retained.action !== "accept") throw new Cancelled();
          config.skills.push(...retained.selected);
        }
        requireApproval = true;
      }
    }
    const desired = resolveWithLockedPins(config, catalog, previous);
    if (reportIssues(ui, desired)) return 3;
    for (const { id } of desired.ordered)
      if (!locked.has(id) && !config.skills.includes(id))
        ui.line(
          `Dependency ${id} required by ${desired.requiredBy.get(id)?.join(", ")}`,
        );
  }

  const result = await review(
    {
      ...options,
      requireApproval,
      allowRemoval: command === "remove" && id !== undefined,
    },
    { ...plan, intent },
  );
  return result === "back" ? 3 : result;
}
