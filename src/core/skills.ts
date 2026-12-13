import type { Skill } from "../registry/schemas.ts";

export function matchSkillId(
  catalog: ReadonlyMap<string, Skill>,
  value: string,
) {
  if (catalog.has(value)) return { kind: "match", id: value } as const;
  const candidates = [...catalog.keys()]
    .filter((id) => id.split("/")[1] === value)
    .sort();
  if (candidates.length > 1) return { kind: "ambiguous", candidates } as const;
  const [id] = candidates;
  return id === undefined
    ? ({ kind: "unknown" } as const)
    : ({ kind: "match", id } as const);
}

type SkillIssue =
  | { kind: "excluded"; skill: string; requiredBy: string[] }
  | { kind: "conflict" | "install-name-collision"; skills: [string, string] };

export function resolveSkills(
  catalog: ReadonlyMap<string, Skill>,
  selected: readonly string[],
  exclusions: readonly string[],
) {
  const roots = [...new Set(selected)].sort();
  const ordered: Skill[] = [];
  const closures = new Map<string, Set<string>>();
  const visiting = new Set<string>();
  const requiredBy = new Map<string, string[]>();

  function visit(id: string): Set<string> {
    if (visiting.has(id))
      throw new Error(
        `Skill dependency cycle: ${[...visiting, id].join(" -> ")}`,
      );
    const known = closures.get(id);
    if (known) return known;
    const skill = catalog.get(id);
    if (!skill) throw new Error(`Unknown skill ${id}`);
    visiting.add(id);
    const closure = new Set([id]);
    for (const dependency of skill.dependencies.toSorted()) {
      for (const member of visit(dependency)) closure.add(member);
    }
    visiting.delete(id);
    closures.set(id, closure);
    ordered.push(skill);
    return closure;
  }

  for (const root of roots) {
    for (const id of visit(root)) {
      const owners = requiredBy.get(id) ?? [];
      owners.push(root);
      requiredBy.set(id, owners);
    }
  }

  const issues: SkillIssue[] = [];
  const excluded = new Set(exclusions);
  const byName = new Map<string, string[]>();
  const byId = new Map(ordered.map((skill) => [skill.id, skill]));
  for (const skill of ordered.toSorted((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  )) {
    const { id } = skill;
    if (excluded.has(id))
      issues.push({
        kind: "excluded",
        skill: id,
        requiredBy: requiredBy.get(id) ?? [],
      });
    for (const other of skill.conflicts.toSorted()) {
      const counterpart = byId.get(other);
      if (!counterpart || (other < id && counterpart.conflicts.includes(id)))
        continue;
      issues.push({
        kind: "conflict",
        skills: other < id ? [other, id] : [id, other],
      });
    }
    const name = skill.installName.normalize("NFC").toLowerCase();
    const earlier = byName.get(name) ?? [];
    for (const other of earlier)
      issues.push({ kind: "install-name-collision", skills: [other, id] });
    earlier.push(id);
    byName.set(name, earlier);
  }

  return { roots, ordered, requiredBy, issues };
}

export type SkillResolution = ReturnType<typeof resolveSkills>;

export function orphanedSkills(
  previous: SkillResolution,
  desired: SkillResolution,
) {
  const previousRoots = new Set(previous.roots);
  return previous.ordered
    .toReversed()
    .map(({ id }) => id)
    .filter((id) => !previousRoots.has(id) && !desired.requiredBy.has(id));
}

export function retainOrphans(
  catalog: ReadonlyMap<string, Skill>,
  previous: SkillResolution,
  desired: SkillResolution,
  retain: readonly string[],
  exclusions: readonly string[],
) {
  const orphans = new Set(orphanedSkills(previous, desired));
  for (const id of retain)
    if (!orphans.has(id)) throw new Error(`Skill ${id} is not an orphan`);
  return resolveSkills(catalog, [...desired.roots, ...retain], exclusions);
}
