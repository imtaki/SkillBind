import { describe, expect, it } from "vitest";
import { recommendSkills } from "../src/core/recommendations.ts";
import { loadCatalog } from "../src/registry/catalog.ts";
import type { Skill, Technology } from "../src/registry/schemas.ts";
import { skill, technology } from "./catalog-fixtures.ts";
import { temporaryProject, write } from "./project.js";

async function catalog(technologies: Technology[], skills: Skill[] = []) {
  const root = await temporaryProject();
  for (const value of technologies) {
    await write(
      root,
      `technologies/${value.category}/${value.id}.json`,
      JSON.stringify(value),
    );
  }
  for (const value of skills) {
    await write(root, `skills/${value.id}.json`, JSON.stringify(value));
  }
  return () => loadCatalog(root);
}

describe("registry", () => {
  it("loads all 40 technologies across nine categories in stable ID order", () => {
    const result = loadCatalog("registry");
    const ids = result.technologies.map(({ id }) => id);
    expect(ids).toEqual(ids.toSorted());
    expect(ids).toHaveLength(40);
    expect(
      new Set(result.technologies.map(({ category }) => category)).size,
    ).toBe(9);
    expect(result.technologiesByAlias.get("next.js")).toMatchObject({
      id: "nextjs",
      implies: ["react"],
    });
  });

  it("offers MongoDB schema design as one optional skill", () => {
    const { skillById, technologyById } = loadCatalog("registry");
    const id = "mongodb/schema-design";
    expect(skillById.get(id)).toMatchObject({
      installName: "mongodb-schema-design",
      noticePaths: ["LICENSE"],
      dependencies: [],
    });
    const result = recommendSkills(technologyById, ["mongodb"], [], []);
    expect(result.recommendations).toMatchObject([
      { id, priority: "optional", preselected: false },
    ]);
  });

  it("retains the first MongoDB schema design pin in the catalog or history", () => {
    const { skills, history } = loadCatalog("registry");
    const historicalSkills = history.flatMap(({ revisions }) =>
      revisions.map(({ skill }) => skill),
    );
    expect([...skills, ...historicalSkills]).toContainEqual(
      expect.objectContaining({
        id: "mongodb/schema-design",
        installName: "mongodb-schema-design",
        source: {
          type: "github",
          repository: "mongodb/agent-skills",
          path: "skills/mongodb-schema-design",
          commit: "8ac2ad547e92e29c2c4e4ceb692088a214e14967",
        },
        integrity:
          "sha256-c810fa1c30bf1d97e7488aba349a9c353984e08e107c68c0f5e9b089178fb825",
        license: "Apache-2.0",
        noticePaths: ["LICENSE"],
        dependencies: [],
        conflicts: [],
      }),
    );
  });

  it("loads a package signal and recommendation defined entirely in JSON", async () => {
    const load = await catalog(
      [
        technology("new-tool", {
          detection: { packages: ["@fixtures/new-tool"] },
          recommendations: [
            {
              skill: "fixtures/guide",
              priority: "optional",
              reason: "Useful with the tool.",
            },
          ],
        }),
      ],
      [skill("guide")],
    );
    expect(load().technologyById.get("new-tool")).toMatchObject({
      detection: { packages: ["@fixtures/new-tool"] },
      recommendations: [{ skill: "fixtures/guide" }],
    });
  });

  it("accepts archived dependencies of a skill no longer offered in the active catalog", async () => {
    const root = await temporaryProject();
    const guide = skill("guide", { dependencies: ["fixtures/shared"] });
    const shared = skill("shared");
    await write(
      root,
      "history/fixtures/guide.json",
      JSON.stringify({
        id: guide.id,
        revisions: [{ skill: guide }],
      }),
    );
    expect(() => loadCatalog(root)).toThrow(
      /Invalid reference fixtures\/shared/,
    );
    await write(
      root,
      "history/fixtures/shared.json",
      JSON.stringify({
        id: shared.id,
        revisions: [{ skill: shared, revoked: true }],
      }),
    );
    expect(loadCatalog(root)).toMatchObject({
      skills: [],
      history: [
        { id: guide.id, revisions: [{ skill: guide }] },
        { id: shared.id, revisions: [{ skill: shared, revoked: true }] },
      ],
    });
  });

  it("rejects history entries with the wrong skill ID or an ambiguous pin", async () => {
    const root = await temporaryProject();
    const guide = skill("guide");
    const file = "history/fixtures/guide.json";
    await write(
      root,
      file,
      JSON.stringify({
        id: guide.id,
        revisions: [{ skill: skill("other") }],
      }),
    );
    expect(() => loadCatalog(root)).toThrow(/revisions\.0\.skill\.id/);
    await write(
      root,
      file,
      JSON.stringify({
        id: guide.id,
        revisions: [{ skill: guide }, { skill: guide, revoked: true }],
      }),
    );
    expect(() => loadCatalog(root)).toThrow(
      /revisions\.1\.skill.*Pin already exists/,
    );
    await write(root, "skills/fixtures/guide.json", JSON.stringify(guide));
    await write(
      root,
      file,
      JSON.stringify({
        id: guide.id,
        revisions: [{ skill: guide, revoked: true }],
      }),
    );
    expect(() => loadCatalog(root)).toThrow(
      /revisions\.0\.skill.*Pin already exists/,
    );
  });

  it("identifies invalid source paths, placeholders and filenames", async () => {
    const guide = skill("guide");
    const badPath = await catalog(
      [],
      [
        skill("guide", {
          source: { ...guide.source, path: "skills/../other" },
        }),
      ],
    );
    expect(badPath).toThrow(/skills\/fixtures\/guide\.json \[source\.path\]/);
    const placeholder = await catalog(
      [],
      [skill("guide", { source: { ...guide.source, commit: "0".repeat(40) } })],
    );
    expect(placeholder).toThrow(/\[source\.commit\]/);
    const root = await temporaryProject();
    await write(
      root,
      "technologies/backend/good.json",
      JSON.stringify(technology("good")),
    );
    expect(() => loadCatalog(root)).toThrow(
      /technologies\/backend\/good\.json \[category\/id\]/,
    );
  });

  it("rejects unsafe file signals, unknown fields and cross-technology aliases", async () => {
    const root = await temporaryProject();
    await write(
      root,
      "technologies/frontend/bad.json",
      JSON.stringify({
        ...technology("bad"),
        detection: { files: [".env"] },
        extra: true,
      }),
    );
    expect(() => loadCatalog(root)).toThrow(/detection\.files\.0/);
    expect(() => loadCatalog(root)).toThrow(/Unrecognized key.*extra/);
    const load = await catalog([
      technology("a"),
      technology("b", { aliases: ["A"] }),
    ]);
    expect(load).toThrow(/b\.json \[aliases\.0\]: Ambiguous alias A/);
  });

  it("reports missing references and the implication cycle chain", async () => {
    const missing = await catalog([technology("a", { implies: ["b"] })]);
    expect(missing).toThrow(/a\.json \[implies\.0\]: Unknown ID b/);
    const cycle = await catalog([
      technology("a", { implies: ["b"] }),
      technology("b", { implies: ["a"] }),
    ]);
    expect(cycle).toThrow(/Cycle: a -> b -> a/);
  });

  it("rejects dependency cycles, conflicting closures and destination collisions", async () => {
    const cycle = await catalog(
      [],
      [
        skill("one", { dependencies: ["fixtures/two"] }),
        skill("two", { dependencies: ["fixtures/one"] }),
      ],
    );
    expect(cycle).toThrow(
      /Cycle: fixtures\/one -> fixtures\/two -> fixtures\/one/,
    );
    const closure = await catalog(
      [],
      [
        skill("one", { dependencies: ["fixtures/two", "fixtures/three"] }),
        skill("two"),
        skill("three", { conflicts: ["fixtures/two"] }),
      ],
    );
    expect(closure).toThrow(
      /one\.json \[dependencies\]: Impossible closure: fixtures\/three conflicts with fixtures\/two/,
    );
    const collision = await catalog(
      [],
      [skill("one"), skill("two", { installName: "one" })],
    );
    expect(collision).toThrow(
      /two\.json \[installName\]: Destination name collides with fixtures\/one/,
    );
  });
});
