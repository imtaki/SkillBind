import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { initialize } from "../src/commands/init.ts";
import { runLifecycle } from "../src/commands/lifecycle.ts";
import type { ProjectConfig } from "../src/config/schemas.ts";
import {
  type ApprovedHistory,
  lockFor,
  serializeConfig,
  serializeLock,
} from "../src/config/state.ts";
import { resolveSkills } from "../src/core/skills.ts";
import { hashFiles } from "../src/installer/payload.ts";
import type { Skill } from "../src/registry/schemas.ts";
import { Cancelled, InteractionRequired } from "../src/ui/terminal.ts";
import { skill, technology } from "./catalog-fixtures.ts";
import { snapshot, temporaryProject, write } from "./project.ts";

function payload(name: string, version: string) {
  return {
    files: new Map([
      ["SKILL.md", Buffer.from(`---\nname: ${name}\n---\n${version}\n`)],
    ]),
    modes: new Map([["SKILL.md", 0o600]]),
  };
}

function pin(name: string, version = "original", dependencies: string[] = []) {
  const body = payload(name, version);
  const base = skill(name);
  return {
    ...base,
    integrity: hashFiles(body.files),
    dependencies,
    source:
      version === "original"
        ? base.source
        : {
            ...base.source,
            commit: createHash("sha1").update(version).digest("hex"),
          },
  };
}

const main = pin("main", "original", ["fixtures/shared"]);
const shared = pin("shared");
const other = pin("other", "original", [shared.id]);
const updated = pin("shared", "reviewed update");
const published = [main, shared, other];
const src = (skills: Skill[]) => new Map(skills.map((pin) => [pin.id, pin]));

async function setUp(
  root: string,
  selected: string[],
  excludedSkills: string[] = [],
) {
  const config: ProjectConfig = {
    version: 1,
    technologies: ["nextjs"],
    agents: ["claude-code", "codex", "cursor"],
    skills: selected,
    excludedSkills,
  };
  await write(root, "skillbind.json", serializeConfig(config));
  await write(
    root,
    "skillbind-lock.json",
    serializeLock(
      lockFor(config, resolveSkills(src(published), selected, excludedSkills)),
    ),
  );
}

function runner(cwd: string) {
  const output: string[] = [];
  const stage = vi.fn(async (skill: Skill) =>
    payload(
      skill.installName,
      skill.integrity === updated.integrity ? "reviewed update" : "original",
    ),
  );
  const choose = vi.fn<Parameters<typeof runLifecycle>[0]["ui"]["choose"]>(
    async () => {
      throw new InteractionRequired("Approval required");
    },
  );
  const pick = vi.fn<Parameters<typeof runLifecycle>[0]["ui"]["pick"]>(
    async () => {
      throw new InteractionRequired("Selection required");
    },
  );
  const execute = (
    command: Parameters<typeof runLifecycle>[0]["command"],
    options: Partial<Parameters<typeof runLifecycle>[0]> = {},
  ) => {
    output.length = 0;
    return runLifecycle({
      cwd,
      command,
      ui: { line: (line) => output.push(line), choose, pick, close() {} },
      signal: AbortSignal.timeout(10_000),
      skills: published,
      technologies: [
        technology("nextjs", {
          recommendations: [
            {
              skill: main.id,
              reason: "Next.js project",
              priority: "recommended",
            },
          ],
        }),
      ],
      interactive: false,
      dryRun: false,
      yes: false,
      stage,
      ...options,
    });
  };
  return { execute, stage, choose, pick, screen: () => output.join("\n") };
}

it("lists physical copies and restores the locked historical pin without advancing it", async () => {
  const root = await temporaryProject();
  await setUp(root, [main.id]);
  await write(root, ".agents/skills/foreign/SKILL.md", "foreign");
  const run = runner(root);
  const history: ApprovedHistory = new Map([[shared.id, [{ skill: shared }]]]);
  const options = { skills: [main, updated, other], history };
  const before = await snapshot(root);
  expect(await run.execute("list", options)).toBe(0);
  expect(run.screen()).toContain(".agents/skills/foreign: unmanaged");
  expect(run.screen()).toContain(".claude/skills/main: missing");
  expect(run.screen()).toContain("Update available");
  expect(run.stage).not.toHaveBeenCalled();
  expect(await snapshot(root)).toEqual(before);

  expect(await run.execute("install", { ...options, dryRun: true })).toBe(0);
  expect(await snapshot(root)).toEqual(before);
  run.stage.mockClear();
  expect(await run.execute("install", options)).toBe(0);
  expect(run.stage.mock.calls.map(([skill]) => skill)).toEqual([shared, main]);
  expect(
    await readFile(join(root, ".agents/skills/shared/SKILL.md"), "utf8"),
  ).toContain("original");
  run.stage.mockClear();
  expect(await run.execute("install", options)).toBe(0);
  expect(run.stage).not.toHaveBeenCalled();
  await write(root, ".agents/skills/main/SKILL.md", "edited");
  expect(await run.execute("list", options)).toBe(0);
  expect(run.screen()).toContain(".agents/skills/main: modified");
  expect(run.screen()).toContain(".claude/skills/main: current");
  const edited = await snapshot(root);
  expect(await run.execute("install", { ...options, yes: true })).toBe(3);
  expect(await snapshot(root)).toEqual(edited);
});

it("adds and removes explicit roots without losing a shared dependency or advancing pins", async () => {
  const root = await temporaryProject();
  await setUp(root, [other.id], [main.id]);
  const run = runner(root);
  const options = {
    skills: [main, updated, other],
    history: new Map([[shared.id, [{ skill: shared }]]]),
    yes: true,
  };
  expect(await run.execute("install", options)).toBe(0);
  expect(await run.execute("add", { ...options, id: "main" })).toBe(0);
  expect(
    JSON.parse(await readFile(join(root, "skillbind.json"), "utf8")),
  ).toMatchObject({ skills: [main.id, other.id], excludedSkills: [] });
  expect(await run.execute("remove", { ...options, id: shared.id })).toBe(3);
  expect(await run.execute("remove", { ...options, id: main.id })).toBe(0);
  expect(
    JSON.parse(await readFile(join(root, "skillbind.json"), "utf8")),
  ).toMatchObject({ skills: [other.id], excludedSkills: [main.id] });
  expect(
    await readFile(join(root, ".agents/skills/shared/SKILL.md"), "utf8"),
  ).toContain("original");

  const before = await snapshot(root);
  await expect(
    run.execute("remove", { ...options, id: other.id }),
  ).rejects.toBeInstanceOf(InteractionRequired);
  expect(await snapshot(root)).toEqual(before);
  run.pick.mockResolvedValueOnce({ action: "accept", selected: [shared.id] });
  run.choose.mockResolvedValueOnce("apply");
  expect(
    await run.execute("remove", {
      ...options,
      id: other.id,
      interactive: true,
    }),
  ).toBe(0);
  expect(
    JSON.parse(await readFile(join(root, "skillbind.json"), "utf8")),
  ).toMatchObject({ skills: [shared.id] });
});

it("previews shared updates and requires explicit approval to advance the lock", async () => {
  const root = await temporaryProject();
  await setUp(root, [main.id, other.id]);
  const run = runner(root);
  expect(await run.execute("install")).toBe(0);
  const unrelated = pin("other", "available unrelated update", [shared.id]);
  const options = {
    skills: [main, unrelated, updated],
    history: new Map([
      [shared.id, [{ skill: shared }]],
      [other.id, [{ skill: other }]],
    ]),
    id: shared.id,
    yes: true,
  };
  const before = await snapshot(root);
  expect(await run.execute("update", { ...options, dryRun: true })).toBe(0);
  expect(run.screen()).toContain(
    "Affected roots: fixtures/main, fixtures/other",
  );
  expect(run.screen()).toContain(
    `Previous fixtures/shared @ ${shared.source.commit}`,
  );
  expect(run.screen()).toContain("modified SKILL.md");
  expect(await snapshot(root)).toEqual(before);
  await expect(run.execute("update", options)).rejects.toBeInstanceOf(
    InteractionRequired,
  );
  expect(await snapshot(root)).toEqual(before);
  run.choose.mockResolvedValueOnce("apply");
  expect(await run.execute("update", { ...options, interactive: true })).toBe(
    0,
  );
  expect(
    await readFile(join(root, ".claude/skills/shared/SKILL.md"), "utf8"),
  ).toContain("reviewed update");
  const { skills } = JSON.parse(
    await readFile(join(root, "skillbind-lock.json"), "utf8"),
  );
  expect(skills[shared.id].source.commit).toBe(updated.source.commit);
  expect(skills[other.id].source.commit).toBe(other.source.commit);
});

it("rejects ambiguous short IDs and requires a complete lock before writing", async () => {
  const root = await temporaryProject();
  const run = runner(root);
  await setUp(root, []);
  await expect(
    run.execute("add", {
      id: "main",
      skills: [...published, { ...main, id: "another/main" }],
    }),
  ).rejects.toThrow("Ambiguous skill main");
  const before = await snapshot(root);
  await write(root, "skillbind-lock.json", "{}");
  await expect(run.execute("install")).rejects.toThrow("skillbind-lock.json");
  expect(run.stage).not.toHaveBeenCalled();
  expect(Object.keys(await snapshot(root))).toEqual(Object.keys(before));
});

it.each(["detected", "manual"])(
  "completes the release journey in a %s project",
  async (kind) => {
    const root = await temporaryProject();
    const recoveryHome = await temporaryProject();
    const run = runner(root);
    const declined = pin("declined");
    const foreign = ".agents/skills/foreign/SKILL.md";
    await write(root, foreign, "foreign files");
    if (kind === "detected")
      await write(root, "package.json", '{"dependencies":{"next":"1"}}');

    const skills = [...published, declined];
    const technologies = [
      technology("nextjs", {
        detection: { packages: ["next"] },
        recommendations: [main, declined].map(({ id }) => ({
          skill: id,
          reason: "Next.js fixture",
          priority: "recommended",
        })),
      }),
    ];
    const line = vi.fn();
    const wizard = {
      cwd: root,
      skills,
      technologies,
      ui: { line, choose: run.choose, pick: run.pick, close() {} },
      signal: AbortSignal.timeout(20_000),
      stage: run.stage,
      yes: true,
      dryRun: false,
    };
    if (kind === "detected") run.choose.mockResolvedValueOnce("accept");
    else
      run.pick.mockResolvedValueOnce({
        action: "accept",
        selected: ["nextjs"],
      });
    run.pick.mockResolvedValueOnce({
      action: "accept",
      selected: ["claude-code", "codex", "cursor"],
    });
    run.pick.mockResolvedValueOnce({ action: "accept", selected: [main.id] });
    expect(await initialize(wizard)).toBe(0);
    const installed = await snapshot(root);
    expect(
      Object.keys(installed).filter((path) => path.endsWith("/main/SKILL.md")),
    ).toEqual([".agents/skills/main/SKILL.md", ".claude/skills/main/SKILL.md"]);
    run.choose.mockResolvedValueOnce("restore");
    run.stage.mockClear();
    expect(await initialize(wizard)).toBe(0);
    expect(await run.execute("list", { skills, technologies })).toBe(0);
    expect(run.screen()).toContain(`Excluded: ${declined.id}`);
    expect(await run.execute("install", { skills })).toBe(0);
    expect(run.stage).not.toHaveBeenCalled();
    expect(await snapshot(root)).toEqual(installed);

    expect(await run.execute("add", { skills, id: other.id, yes: true })).toBe(
      0,
    );
    const editedFile = ".agents/skills/shared/SKILL.md";
    await write(root, editedFile, "local edit");
    const edited = await snapshot(root);
    const current = [main, other, updated, declined];
    const history: ApprovedHistory = new Map([
      [shared.id, [{ skill: shared }]],
    ]);
    const update = {
      id: shared.id,
      skills: current,
      history,
      recoveryHome,
      interactive: true,
    };
    expect(await run.execute("update", { ...update, dryRun: true })).toBe(3);
    expect(run.screen()).toContain("blocked: modified");
    run.choose.mockResolvedValueOnce("cancel");
    await expect(run.execute("update", update)).rejects.toBeInstanceOf(
      Cancelled,
    );
    expect(await snapshot(root)).toEqual(edited);
    expect(await readdir(recoveryHome)).toEqual([]);
    run.choose.mockResolvedValueOnce("backup").mockResolvedValueOnce("apply");
    expect(await run.execute("update", update)).toBe(0);
    const [backupRun] = await readdir(
      join(recoveryHome, ".skillbind-recovery"),
    );
    if (!backupRun) throw new Error("Missing recovery copy");
    expect(
      await readFile(
        join(recoveryHome, ".skillbind-recovery", backupRun, editedFile),
        "utf8",
      ),
    ).toBe("local edit");

    run.pick.mockResolvedValueOnce({
      action: "accept",
      selected: [declined.id],
    });
    run.pick.mockResolvedValueOnce({ action: "accept", selected: ["nextjs"] });
    run.pick.mockResolvedValueOnce({
      action: "accept",
      selected: ["claude-code", "codex"],
    });
    run.pick.mockResolvedValueOnce({
      action: "accept",
      selected: [main.id, other.id],
    });
    expect(
      await initialize({
        ...wizard,
        skills: current,
        history,
        configure: true,
      }),
    ).toBe(0);
    expect(
      await run.execute("remove", { skills: current, id: main.id, yes: true }),
    ).toBe(0);
    const paths = await snapshot(root);
    expect(paths[editedFile]).toBeDefined();
    expect(paths[".claude/skills/shared/SKILL.md"]).toBeDefined();
    expect(paths[foreign]).toBe(installed[foreign]);
    const fresh = await temporaryProject();
    for (const file of ["skillbind.json", "skillbind-lock.json"])
      await write(fresh, file, await readFile(join(root, file)));
    const latest = pin("shared", "another reviewed revision");
    const restored = runner(fresh);
    expect(
      await restored.execute("install", {
        skills: [main, other, latest, declined],
        history: new Map([[shared.id, [{ skill: updated }]]]),
      }),
    ).toBe(0);
    const copies = await snapshot(fresh);
    for (const file of Object.keys(copies).filter((file) =>
      file.endsWith("SKILL.md"),
    ))
      expect(copies[file]).toBe(paths[file]);
    expect(copies[editedFile]).toBe(paths[editedFile]);
    run.pick.mockResolvedValueOnce({ action: "accept", selected: [shared.id] });
    run.choose.mockResolvedValueOnce("apply");
    expect(
      await run.execute("remove", {
        skills: current,
        id: other.id,
        interactive: true,
      }),
    ).toBe(0);
    expect((await snapshot(root))[foreign]).toBe(paths[foreign]);
  },
  30_000,
);
