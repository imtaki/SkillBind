import { expect, it } from "vitest";
import { recommendSkills } from "../src/core/recommendations.ts";
import {
  matchSkillId,
  orphanedSkills,
  resolveSkills,
  retainOrphans,
} from "../src/core/skills.ts";
import {
  desiredTargets,
  planTargets,
  type TargetObservation,
} from "../src/core/targets.ts";
import { detectProject } from "../src/detection/project.ts";
import { loadCatalog } from "../src/registry/catalog.ts";
import { skill, technology } from "./catalog-fixtures.ts";
import { snapshot, temporaryProject, write } from "./project.js";

function index<T extends { id: string }>(...entries: T[]) {
  return new Map(entries.map((entry) => [entry.id, entry]));
}

it("plans a detected project from static evidence through deduplicated targets", async () => {
  const root = await temporaryProject();
  await write(root, "package.json", '{"dependencies":{"next":"1"}}');
  await write(root, ".claude/settings.json", "{}");
  await write(root, ".codex/config.toml", "");
  await write(root, ".cursor/rules/local.mdc", "Local cursor rule");
  const before = await snapshot(root);
  const technologyCatalog = loadCatalog("registry").technologyById;
  const react = technologyCatalog.get("react");
  if (!react) throw new Error("Missing React fixture definition");
  const base = skill("base");
  const guide = skill("guide", { dependencies: [base.id] });
  const skip = skill("skip");
  technologyCatalog.set("react", {
    ...react,
    recommendations: [
      {
        skill: guide.id,
        priority: "recommended",
        reason: "React guidance applies to Next.js",
      },
      {
        skill: skip.id,
        priority: "recommended",
        reason: "Additional React guidance",
      },
    ],
  });

  const detected = await detectProject(root, [...technologyCatalog.values()]);
  const recommendations = recommendSkills(
    technologyCatalog,
    detected.technologies.map(({ id }) => id),
    [],
    [skip.id],
  );
  const roots = recommendations.recommendations
    .filter(({ preselected }) => preselected)
    .map(({ id }) => id);
  const selection = resolveSkills(index(base, guide, skip), roots, [skip.id]);
  const desired = desiredTargets(
    selection,
    detected.agents.map(({ id }) => id),
  );
  const observed = new Map<string, TargetObservation>(
    desired.map(({ path }) => [path, { kind: "missing" }]),
  );
  const plan = planTargets([], desired, observed);
  expect(plan.map(({ action, path }) => [action, path])).toEqual([
    ["create", ".agents/skills/base"],
    ["create", ".claude/skills/base"],
    ["create", ".agents/skills/guide"],
    ["create", ".claude/skills/guide"],
  ]);
  expect(plan[0]?.desired?.agents).toEqual(["codex", "cursor"]);
  expect(await snapshot(root)).toEqual(before);
});

it("merges implied recommendations, keeps manual roots, and remembers exclusions", () => {
  const reason = "Applies to rendering";
  const catalog = index(
    technology("nextjs", {
      implies: ["react", "typescript"],
      recommendations: [
        { skill: "fixtures/react", priority: "optional", reason },
        {
          skill: "fixtures/next",
          priority: "recommended",
          reason: "Useful for Next.js",
        },
      ],
    }),
    technology("react", {
      recommendations: [
        { skill: "fixtures/react", priority: "recommended", reason },
        {
          skill: "fixtures/inspect",
          priority: "optional",
          reason: "Useful when inspecting components",
        },
      ],
    }),
    technology("typescript"),
  );
  const result = recommendSkills(
    catalog,
    ["typescript", "nextjs"],
    ["fixtures/manual"],
    ["fixtures/next"],
  );
  expect(result.technologies).toEqual([
    { id: "nextjs", selected: true, impliedBy: [] },
    { id: "react", selected: false, impliedBy: ["nextjs"] },
    { id: "typescript", selected: true, impliedBy: ["nextjs"] },
  ]);
  expect(result.coverageGaps).toEqual(["typescript"]);
  expect(
    result.recommendations.map(({ id, preselected }) => [id, preselected]),
  ).toEqual([
    ["fixtures/next", false],
    ["fixtures/react", true],
    ["fixtures/inspect", false],
    ["fixtures/manual", true],
  ]);
  expect(result.recommendations[1]).toMatchObject({
    priority: "recommended",
    reasons: [{ text: reason, technologies: ["nextjs", "react"] }],
  });
  expect(
    recommendSkills(
      catalog,
      ["nextjs", "typescript"],
      ["fixtures/manual"],
      ["fixtures/next"],
    ),
  ).toEqual(result);
});

it("identifies unambiguous short IDs and returns stable choices for collisions", () => {
  const catalog = index(
    skill("guide"),
    skill("other", { id: "alternate/guide" }),
    skill("single"),
  );
  expect(matchSkillId(catalog, "fixtures/guide")).toEqual({
    kind: "match",
    id: "fixtures/guide",
  });
  expect(matchSkillId(catalog, "single")).toEqual({
    kind: "match",
    id: "fixtures/single",
  });
  expect(matchSkillId(catalog, "guide")).toEqual({
    kind: "ambiguous",
    candidates: ["alternate/guide", "fixtures/guide"],
  });
  expect(matchSkillId(catalog, "missing")).toEqual({ kind: "unknown" });
});

it("orders a dependency diamond once and requires consent to clear exclusions", () => {
  const catalog = index(
    skill("root", { dependencies: ["fixtures/right", "fixtures/left"] }),
    skill("left", { dependencies: ["fixtures/base"] }),
    skill("right", { dependencies: ["fixtures/base"] }),
    skill("base"),
  );
  const result = resolveSkills(
    catalog,
    ["fixtures/root", "fixtures/right"],
    ["fixtures/base"],
  );
  const order = result.ordered.map(({ id }) => id);
  expect(order).toEqual([
    "fixtures/base",
    "fixtures/right",
    "fixtures/left",
    "fixtures/root",
  ]);
  expect(result.issues).toEqual([
    {
      kind: "excluded",
      skill: "fixtures/base",
      requiredBy: ["fixtures/right", "fixtures/root"],
    },
  ]);
  expect(() => desiredTargets(result, ["codex"])).toThrow(
    "Resolve skill conflicts before planning targets",
  );
  expect(
    resolveSkills(catalog, ["fixtures/right", "fixtures/root"], []),
  ).toMatchObject({ issues: [], ordered: result.ordered });
});

it("reports cycles, symmetric conflicts and portable destination collisions", () => {
  const one = skill("one", { dependencies: ["fixtures/two"] });
  const two = skill("two", { dependencies: ["fixtures/one"] });
  expect(() => resolveSkills(index(one, two), [one.id], [])).toThrow(
    "fixtures/one -> fixtures/two -> fixtures/one",
  );
  const base = skill("base");
  const other = skill("other", { conflicts: [base.id], installName: "Base" });
  const third = skill("third", { conflicts: [base.id] });
  expect(
    resolveSkills(index(base, other, third), [third.id, base.id, other.id], [])
      .issues,
  ).toEqual([
    { kind: "conflict", skills: [base.id, other.id] },
    { kind: "install-name-collision", skills: [base.id, other.id] },
    { kind: "conflict", skills: [base.id, third.id] },
  ]);
});

it("preserves shared dependencies and promotes explicitly retained orphans", () => {
  const base = skill("base");
  const child = skill("child", { dependencies: [base.id] });
  const left = skill("left", { dependencies: [child.id] });
  const right = skill("right", { dependencies: [child.id] });
  const catalog = index(left, right, child, base);
  const before = resolveSkills(catalog, [left.id, right.id], []);
  const oneRoot = resolveSkills(catalog, [right.id], []);
  const empty = resolveSkills(catalog, [], []);
  expect(orphanedSkills(before, oneRoot)).toEqual([]);
  expect(orphanedSkills(oneRoot, empty)).toEqual([child.id, base.id]);
  expect(retainOrphans(catalog, oneRoot, empty, [child.id], [])).toMatchObject({
    roots: [child.id],
    ordered: [base, child],
  });
  expect(() => retainOrphans(catalog, oneRoot, empty, [right.id], [])).toThrow(
    "not an orphan",
  );
});

it("leaves shared physical targets and dependencies in place after selective removal", () => {
  const base = skill("base");
  const left = skill("left", { dependencies: [base.id] });
  const right = skill("right", { dependencies: [base.id] });
  const catalog = index(left, right, base);
  const before = desiredTargets(
    resolveSkills(catalog, [right.id, left.id], []),
    ["cursor", "codex", "claude-code", "codex"],
  );
  const after = desiredTargets(resolveSkills(catalog, [right.id], []), [
    "cursor",
    "claude-code",
  ]);
  expect(before).toHaveLength(6);
  const observed = new Map<string, TargetObservation>(
    before.map((target) => [
      target.path,
      { kind: "present", integrity: target.skill.integrity },
    ]),
  );
  observed.set(".agents/skills/foreign", {
    kind: "present",
    integrity: "foreign bytes",
  });
  const plan = planTargets(before, after, observed);
  expect(plan.map(({ action, path }) => [action, path])).toEqual([
    ["unchanged", ".agents/skills/base"],
    ["unchanged", ".claude/skills/base"],
    ["unchanged", ".agents/skills/right"],
    ["unchanged", ".claude/skills/right"],
    ["remove", ".claude/skills/left"],
    ["remove", ".agents/skills/left"],
  ]);
  expect(plan[0]).toMatchObject({
    previous: { agents: ["codex", "cursor"], requiredBy: [left.id, right.id] },
    desired: { agents: ["cursor"], requiredBy: [right.id] },
  });
  expect(
    planTargets(before, [], observed)
      .slice(-2)
      .map(({ path }) => path),
  ).toEqual([".claude/skills/base", ".agents/skills/base"]);
});

it("classifies observed bytes and never treats unobserved content as missing", () => {
  const old = skill("locked");
  const current = skill("locked", {
    source: skill("later").source,
    integrity: skill("later").integrity,
  });
  const before = desiredTargets(resolveSkills(index(old), [old.id], []), [
    "codex",
  ]);
  const after = desiredTargets(
    resolveSkills(index(current), [current.id], []),
    ["codex"],
  );
  const path = ".agents/skills/locked";
  const present = (integrity: string): TargetObservation => ({
    kind: "present",
    integrity,
  });
  const missing = { kind: "missing" } as const;
  const cases = [
    { from: [], to: after, state: missing, action: "create", reason: "new" },
    {
      from: before,
      to: before,
      state: missing,
      action: "restore",
      reason: "missing",
    },
    {
      from: before,
      to: after,
      state: present(old.integrity),
      action: "update",
      reason: "new-revision",
    },
    {
      from: before,
      to: before,
      state: present(old.integrity),
      action: "unchanged",
      reason: "matching",
    },
    {
      from: before,
      to: [],
      state: present(old.integrity),
      action: "remove",
      reason: "no-longer-desired",
    },
    {
      from: before,
      to: [],
      state: missing,
      action: "unchanged",
      reason: "already-missing",
    },
    {
      from: [],
      to: after,
      state: present(current.integrity),
      action: "adopt",
      reason: "identical-unmanaged",
    },
    {
      from: [],
      to: after,
      state: present(old.integrity),
      action: "conflict",
      reason: "unmanaged",
    },
    {
      from: before,
      to: after,
      state: present(current.integrity),
      action: "conflict",
      reason: "modified",
    },
    {
      from: before,
      to: [],
      state: present(current.integrity),
      action: "conflict",
      reason: "modified",
    },
    {
      from: [],
      to: after,
      state: { kind: "unsafe", detail: "Symbolic link" } as const,
      action: "conflict",
      reason: "unsafe",
    },
  ];
  for (const { from, to, state, action, reason } of cases) {
    expect(planTargets(from, to, new Map([[path, state]]))).toMatchObject([
      { path, action, reason, observed: state },
    ]);
  }
  expect(planTargets([], after, new Map())).toMatchObject([
    { action: "conflict", reason: "unobserved" },
  ]);
  expect(
    planTargets(before, after, new Map([[path, present(old.integrity)]])),
  ).toMatchObject([
    {
      previous: {
        skill: {
          integrity: old.integrity,
          source: { commit: old.source.commit },
        },
      },
      desired: {
        skill: {
          integrity: current.integrity,
          source: { commit: current.source.commit },
        },
      },
    },
  ]);
});
