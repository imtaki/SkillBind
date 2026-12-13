import type { Technology } from "../registry/schemas.ts";

type RecommendationPriority = Technology["recommendations"][number]["priority"];

export function expandTechnologies(
  catalog: ReadonlyMap<string, Technology>,
  roots: readonly string[],
) {
  const selected = new Set(roots);
  const seen = new Set<string>();
  const impliedBy = new Map<string, Set<string>>();
  const pending = [...selected];

  for (const id of pending) {
    if (seen.has(id)) continue;
    const technology = catalog.get(id);
    if (!technology) throw new Error(`Unknown technology ${id}`);
    seen.add(id);
    for (const child of technology.implies) {
      const parents = impliedBy.get(child) ?? new Set<string>();
      parents.add(id);
      impliedBy.set(child, parents);
      pending.push(child);
    }
  }

  return [...seen].sort().map((id) => ({
    id,
    selected: selected.has(id),
    impliedBy: [...(impliedBy.get(id) ?? [])].sort(),
  }));
}

export function recommendSkills(
  catalog: ReadonlyMap<string, Technology>,
  technologyRoots: readonly string[],
  skillRoots: readonly string[],
  exclusions: readonly string[],
) {
  const selected = new Set(skillRoots);
  const excluded = new Set(exclusions);
  const technologies = expandTechnologies(catalog, technologyRoots);
  const coverageGaps: string[] = [];
  const recommendations = new Map<
    string,
    {
      priority: RecommendationPriority | null;
      reasons: Map<string, Set<string>>;
    }
  >();
  for (const id of selected)
    recommendations.set(id, { priority: null, reasons: new Map() });

  for (const { id } of technologies) {
    const rules = catalog.get(id)?.recommendations ?? [];
    if (rules.length === 0) coverageGaps.push(id);
    for (const rule of rules) {
      const entry = recommendations.get(rule.skill) ?? {
        priority: null,
        reasons: new Map<string, Set<string>>(),
      };
      if (entry.priority !== "recommended") entry.priority = rule.priority;
      const sources = entry.reasons.get(rule.reason) ?? new Set<string>();
      sources.add(id);
      entry.reasons.set(rule.reason, sources);
      recommendations.set(rule.skill, entry);
    }
  }

  const priority = { recommended: 0, optional: 1 };
  const rank = (value: RecommendationPriority | null) =>
    value === null ? 2 : priority[value];
  return {
    technologies,
    coverageGaps,
    recommendations: [...recommendations]
      .map(([id, entry]) => ({
        id,
        priority: entry.priority,
        selected: selected.has(id),
        excluded: excluded.has(id),
        preselected:
          !excluded.has(id) &&
          (selected.has(id) || entry.priority === "recommended"),
        reasons: [...entry.reasons]
          .map(([text, sources]) => ({
            text,
            technologies: [...sources].sort(),
          }))
          .sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0)),
      }))
      .sort(
        (a, b) =>
          rank(a.priority) - rank(b.priority) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
      ),
  };
}
