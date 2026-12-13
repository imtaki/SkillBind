import { execFileSync } from "node:child_process";
import { mkdir, readdir, readFile, symlink } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { installSkills, resolveSource, version } from "skills";
import { afterEach, expect, it, vi } from "vitest";
import { snapshot, temporaryProject, write } from "./project.js";

const options = {
  agents: ["universal"],
  skills: ["fixture"],
  scope: "project",
  mode: "copy",
  lockfile: false,
  telemetry: false,
  duplicates: "error",
  symlinks: "reject",
} as const;

async function skill(root: string, dir = "skills/fixture", name = "fixture") {
  await write(
    root,
    `${dir}/SKILL.md`,
    `---\nname: ${name}\ndescription: A local fixture.\n---\n\nFixture instructions.\n`,
  );
  await write(root, `${dir}/resources/.hidden`, "héllo\r\n");
  await write(root, `${dir}/resources/bytes.bin`, Buffer.from([0, 0x80, 0xff]));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("stages a pinned public-shaped source with no telemetry and disposes its local clone", async () => {
  expect(version).toBe("1.10.1");
  const project = await temporaryProject();
  const upstream = await temporaryProject();
  const stage = await temporaryProject();
  const temp = await temporaryProject();
  for (const key of ["TMPDIR", "TMP", "TEMP"]) vi.stubEnv(key, temp);
  vi.stubEnv("GIT_CONFIG_NOSYSTEM", "1");
  vi.stubEnv("GIT_CONFIG_GLOBAL", join(temp, "nonexistent-git-config"));
  vi.stubEnv("GIT_CONFIG_COUNT", "2");
  vi.stubEnv(
    "GIT_CONFIG_KEY_0",
    `url.${pathToFileURL(upstream).href}.insteadOf`,
  );
  vi.stubEnv(
    "GIT_CONFIG_VALUE_0",
    "https://github.com/skillbind-fixtures/local.git",
  );
  vi.stubEnv("GIT_CONFIG_KEY_1", "core.autocrlf");
  vi.stubEnv("GIT_CONFIG_VALUE_1", "false");
  // Keep the mock sensitive to the per-call telemetry option.
  vi.stubEnv("DISABLE_TELEMETRY", undefined);
  vi.stubEnv("DO_NOT_TRACK", undefined);
  const fetch = vi.fn(async () =>
    Response.json({ private: false, full_name: "skillbind-fixtures/local" }),
  );
  vi.stubGlobal("fetch", fetch);

  const git = (...args: string[]) =>
    execFileSync("git", args, {
      cwd: upstream,
      encoding: "utf8",
      timeout: 5000,
    }).trim();
  git("init", "--quiet");
  await skill(upstream);
  await skill(upstream, "skills/other", "other");
  const payload = await snapshot(join(upstream, "skills/fixture"));
  git("add", ".");
  git(
    "-c",
    "user.name=SkillBind Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "--quiet",
    "-m",
    "Pinned skill",
  );
  const ref = git("rev-parse", "HEAD");
  await write(upstream, "skills/fixture/resources/bytes.bin", "later bytes");
  git(
    "-c",
    "user.name=SkillBind Fixture",
    "-c",
    "user.email=fixture@example.invalid",
    "commit",
    "--quiet",
    "-am",
    "Later bytes",
  );
  await write(project, "skills-lock.json", "foreign lock bytes");
  const config = "throw new Error('do not run this fixture')";
  await write(project, "skills.config.ts", config);
  await write(stage, "skills.config.ts", config);
  await write(stage, "skills-lock.json", "foreign lock bytes");
  const before = await snapshot(project);
  const warnings = vi.fn();

  const source = await resolveSource("skillbind-fixtures/local", {
    cwd: project,
    ref,
    fullDepth: true,
    onWarning: warnings,
  });
  try {
    expect(source.source.commit).toBe(ref);
    expect(source.skills).toContainEqual(
      expect.objectContaining({ name: "fixture", path: "skills/fixture" }),
    );
    expect(
      (await readdir(temp)).filter((name) => name.startsWith("skills-")),
    ).toHaveLength(1);
    const result = await installSkills(source, {
      ...options,
      cwd: stage,
      onWarning: warnings,
    });
    expect(result.failed).toEqual([]);
    expect(result.skipped).toEqual([]);
    expect(result.installed).toEqual([
      expect.objectContaining({
        skill: "fixture",
        agent: "universal",
        mode: "copy",
      }),
    ]);
    expect(await snapshot(join(stage, ".agents/skills/fixture"))).toEqual(
      payload,
    );
    expect(await readdir(join(stage, ".agents/skills"))).toEqual(["fixture"]);
    expect((await readdir(stage)).sort()).toEqual([
      ".agents",
      "skills-lock.json",
      "skills.config.ts",
    ]);
    expect(await readFile(join(stage, "skills-lock.json"), "utf8")).toBe(
      "foreign lock bytes",
    );
    expect(await readFile(join(stage, "skills.config.ts"), "utf8")).toBe(
      config,
    );
    expect(await snapshot(project)).toEqual(before);
    expect(warnings).not.toHaveBeenCalled();
    expect(fetch.mock.calls).toEqual([
      ["https://api.github.com/repos/skillbind-fixtures/local"],
    ]);
  } finally {
    await source.dispose();
  }
  expect(
    (await readdir(temp)).filter((name) => name.startsWith("skills-")),
  ).toEqual([]);
  await expect(
    installSkills(source, { ...options, cwd: stage }),
  ).rejects.toMatchObject({ code: "SKILLS_SOURCE_DISPOSED" });
}, 15_000);

it("refuses duplicate names and linked resources before staging", async () => {
  const upstream = await temporaryProject();
  const stage = await temporaryProject();
  await skill(upstream);
  await skill(upstream, "skills/duplicate");
  await expect(
    installSkills(upstream, { ...options, cwd: stage }),
  ).rejects.toMatchObject({ code: "SKILLS_DUPLICATE_SKILL_NAME" });
  expect(await snapshot(stage)).toEqual({});

  await skill(upstream, "skills/linked", "linked");
  await symlink(
    join(upstream, "skills/fixture/resources"),
    join(upstream, "skills/linked/link"),
    "junction",
  );
  await expect(
    installSkills(upstream, { ...options, cwd: stage, skills: ["linked"] }),
  ).rejects.toMatchObject({ code: "SKILLS_SKILL_CONTAINS_SYMLINKS" });
  expect(await snapshot(stage)).toEqual({});
});

it("can return partial staging success", async () => {
  const upstream = await temporaryProject();
  const stage = await temporaryProject();
  await skill(upstream);
  const result = await installSkills(upstream, {
    ...options,
    cwd: stage,
    agents: ["universal", "claude-code"],
    config: { agents: { include: ["universal"] } },
  });
  expect(result.failed).toContainEqual(
    expect.objectContaining({
      code: "SKILLS_AGENT_NOT_ALLOWED",
      agent: "claude-code",
    }),
  );
  expect(result.installed).toHaveLength(1);
});

it("silently filters metadata.json even when staging reports success", async () => {
  const upstream = await temporaryProject();
  const stage = await temporaryProject();
  await skill(upstream);
  await write(upstream, "skills/fixture/metadata.json", "{}\n");
  const warnings = vi.fn();
  const result = await installSkills(upstream, {
    ...options,
    cwd: stage,
    onWarning: warnings,
  });
  expect(result.failed).toEqual([]);
  expect(result.installed).toHaveLength(1);
  const target = join(stage, ".agents/skills/fixture");
  expect((await readdir(target)).sort()).toEqual(["SKILL.md", "resources"]);
  expect(warnings).not.toHaveBeenCalled();
});

it("reports invalid manifests through the warning callback", async () => {
  const upstream = await temporaryProject();
  await skill(upstream);
  await mkdir(join(upstream, "skills/broken"));
  await write(upstream, "skills/broken/SKILL.md", "No frontmatter\n");
  const onWarning = vi.fn();
  const source = await resolveSource(upstream, { onWarning });
  try {
    expect(onWarning.mock.calls).toEqual([
      [expect.objectContaining({ code: "SKILLS_SKILL_SKIPPED" })],
    ]);
  } finally {
    await source.dispose();
  }
});
