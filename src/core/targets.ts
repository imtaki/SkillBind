import { type AgentId, type AgentRoot, agents } from "../agents/catalog.ts";
import type { Skill } from "../registry/schemas.ts";
import type { SkillResolution } from "./skills.ts";

export type SkillTarget = {
  readonly path: `${AgentRoot}/${string}`;
  readonly skill: Skill;
  readonly agents: readonly AgentId[];
  readonly requiredBy: readonly string[];
};

export function desiredTargets(
  resolution: SkillResolution,
  selectedAgents: readonly AgentId[],
) {
  if (resolution.issues.length > 0)
    throw new Error("Resolve skill conflicts before planning targets");
  if (selectedAgents.length === 0)
    throw new Error("Select at least one agent before planning targets");
  const byRoot = new Map<AgentRoot, AgentId[]>();
  for (const id of [...new Set(selectedAgents)].sort()) {
    const root = agents[id].root;
    const consumers = byRoot.get(root) ?? [];
    consumers.push(id);
    byRoot.set(root, consumers);
  }

  const roots = [...byRoot.keys()].sort();
  return resolution.ordered.flatMap((skill) =>
    roots.map(
      (root): SkillTarget => ({
        path: `${root}/${skill.installName}`,
        skill,
        agents: byRoot.get(root) ?? [],
        requiredBy: resolution.requiredBy.get(skill.id) ?? [],
      }),
    ),
  );
}

export type TargetObservation =
  | { kind: "missing" }
  | { kind: "present"; integrity: string }
  | { kind: "unsafe"; detail: string };

type Operation =
  | {
      action:
        | "create"
        | "restore"
        | "update"
        | "remove"
        | "unchanged"
        | "adopt";
      reason:
        | "new"
        | "missing"
        | "new-revision"
        | "no-longer-desired"
        | "already-missing"
        | "matching"
        | "identical-unmanaged";
    }
  | {
      action: "conflict";
      reason: "unobserved" | "unsafe" | "modified" | "unmanaged" | "ownership";
    };

function decide(
  current: TargetObservation | undefined,
  previous: SkillTarget | undefined,
  desired: SkillTarget | undefined,
): Operation {
  if (!current) return { action: "conflict", reason: "unobserved" };
  if (current.kind === "unsafe")
    return { action: "conflict", reason: "unsafe" };
  if (current.kind === "missing") {
    if (!desired) return { action: "unchanged", reason: "already-missing" };
    return previous?.skill.id === desired.skill.id
      ? { action: "restore", reason: "missing" }
      : { action: "create", reason: "new" };
  }
  if (!previous) {
    return current.integrity === desired?.skill.integrity
      ? { action: "adopt", reason: "identical-unmanaged" }
      : { action: "conflict", reason: "unmanaged" };
  }
  if (current.integrity !== previous.skill.integrity)
    return { action: "conflict", reason: "modified" };
  if (!desired) return { action: "remove", reason: "no-longer-desired" };
  if (previous.skill.id !== desired.skill.id)
    return { action: "conflict", reason: "ownership" };
  const before = previous.skill.source;
  const after = desired.skill.source;
  if (
    before.commit !== after.commit ||
    before.repository !== after.repository ||
    before.path !== after.path ||
    previous.skill.integrity !== desired.skill.integrity
  ) {
    return { action: "update", reason: "new-revision" };
  }
  return { action: "unchanged", reason: "matching" };
}

export function planTargets(
  previous: readonly SkillTarget[],
  desired: readonly SkillTarget[],
  observed: ReadonlyMap<string, TargetObservation>,
) {
  const before = new Map(previous.map((target) => [target.path, target]));
  const after = new Map(desired.map((target) => [target.path, target]));
  if (before.size !== previous.length || after.size !== desired.length)
    throw new Error("Duplicate target in plan");
  const paths = new Set([...after.keys(), ...[...before.keys()].reverse()]);

  return [...paths].map((path) => {
    const oldTarget = before.get(path);
    const newTarget = after.get(path);
    const observation = observed.get(path);
    return {
      path,
      previous: oldTarget,
      desired: newTarget,
      observed: observation,
      ...decide(observation, oldTarget, newTarget),
    };
  });
}
