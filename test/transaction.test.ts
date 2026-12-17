import {
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
} from "node:fs/promises";
import { join, sep } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import type { ProjectConfig } from "../src/config/schemas.ts";
import { parseLock } from "../src/config/state.ts";
import { hashFiles } from "../src/installer/payload.ts";
import { planProject } from "../src/installer/transaction.ts";
import { loadCatalog } from "../src/registry/catalog.ts";
import { skill } from "./catalog-fixtures.ts";
import { snapshot, temporaryProject, write } from "./project.ts";

vi.mock("node:fs/promises", async (readOriginal) => {
  const original = await readOriginal<typeof import("node:fs/promises")>();
  return {
    ...original,
    rename: vi.fn(original.rename),
    open: vi.fn(original.open),
  };
});

const disk =
  await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
const move = vi.mocked(rename);
afterEach(() => move.mockReset());

const files = new Map([
  ["SKILL.md", Buffer.from("---\nname: guide\n---\n")],
  ["refs/data", Buffer.of(0, 7, 255)],
]);
const modes = new Map([
  ["SKILL.md", 0o600],
  ["refs/data", 0o700],
]);
const payload = { files, modes };
const guide = skill("guide", { integrity: hashFiles(files) });
const catalog = new Map([[guide.id, guide]]);
const config: ProjectConfig = {
  version: 1,
  agents: ["cursor", "codex", "claude-code"],
  technologies: ["nextjs"],
  skills: [guide.id],
  excludedSkills: [],
};
const primary = ".agents/skills/guide";
const secondary = ".claude/skills/guide";

function options(cwd: string) {
  return {
    cwd,
    catalog,
    intent: { kind: "configure", config } as const,
    stage: vi.fn(async () => payload),
  } as const;
}

async function install(cwd: string) {
  const initial = await planProject(options(cwd));
  await initial.apply(initial.preview);
}

it("previews exact changes without writes, then applies the reviewed plan and restores idempotently", async () => {
  const cwd = await temporaryProject();
  await write(cwd, "skills-lock.json", '{"owner":"different manager"}');
  await write(cwd, ".agents/skills/foreign/SKILL.md", "foreign content");
  const before = await snapshot(cwd);
  const input = options(cwd);
  const plan = await planProject(input);
  expect(input.stage).toHaveBeenCalledTimes(1);
  expect(
    plan.preview.targets.map(({ path, action }) => [path, action]),
  ).toEqual([
    [primary, "create"],
    [secondary, "create"],
  ]);
  expect(plan.preview.state.map(({ path }) => path)).toEqual([
    "skillbind.json",
    "skillbind-lock.json",
  ]);
  expect(await snapshot(cwd)).toEqual(before);
  await expect(plan.apply({ ...plan.preview })).rejects.toThrow(
    /reviewed plan/,
  );
  expect(await snapshot(cwd)).toEqual(before);
  await plan.apply(plan.preview);
  expect(await readFile(join(cwd, primary, "refs/data"))).toEqual(
    files.get("refs/data"),
  );
  const installed = await snapshot(cwd);
  for (const [path, integrity] of Object.entries(before))
    expect(installed[path]).toBe(integrity);
  expect(
    Object.keys(installed).every((path) => !path.includes(".skillbind-")),
  ).toBe(true);

  move.mockClear();
  const restore = await planProject({ ...input, intent: { kind: "install" } });
  expect(restore.preview.state).toEqual([]);
  expect(restore.preview.targets.map(({ action }) => action)).toEqual([
    "unchanged",
    "unchanged",
  ]);
  await restore.apply(restore.preview);
  expect(await snapshot(cwd)).toEqual(installed);
  expect(input.stage).toHaveBeenCalledTimes(1);
  expect(move).not.toHaveBeenCalled();
});

it("restores old pinned bytes after a catalog update and blocks writes for a revoked pin", async () => {
  const cwd = await temporaryProject();
  await install(cwd);
  await rm(join(cwd, primary), { recursive: true });
  const newer = skill("future-guide", {
    id: guide.id,
    installName: guide.installName,
  });
  const stage = vi.fn(async (revision) => {
    expect(revision).toEqual(guide);
    return payload;
  });
  const input = {
    ...options(cwd),
    catalog: new Map([[newer.id, newer]]),
    intent: { kind: "install" } as const,
    stage,
  };
  const before = await snapshot(cwd);
  await expect(planProject(input)).rejects.toThrow(/compatible SkillBind/);
  const registry = await temporaryProject();
  await write(registry, `skills/${newer.id}.json`, JSON.stringify(newer));
  async function loadHistory(revoked: boolean) {
    await write(
      registry,
      `history/${guide.id}.json`,
      JSON.stringify({
        id: guide.id,
        revisions: [{ skill: guide, revoked }],
      }),
    );
    const { skillById, history } = loadCatalog(registry);
    return {
      catalog: skillById,
      history: new Map(history.map(({ id, revisions }) => [id, revisions])),
    };
  }
  const revoked = await planProject({
    ...input,
    ...(await loadHistory(true)),
  });
  expect(revoked.preview.targets[0]).toMatchObject({
    path: primary,
    reason: "revoked",
  });
  await expect(revoked.apply(revoked.preview)).rejects.toThrow(
    /Resolve target conflicts/,
  );
  expect(stage).not.toHaveBeenCalled();
  expect(await snapshot(cwd)).toEqual(before);
  const restore = await planProject({
    ...input,
    ...(await loadHistory(false)),
  });
  await restore.apply(restore.preview);
  expect(stage).toHaveBeenCalledOnce();
  const lock = parseLock(await readFile(join(cwd, "skillbind-lock.json")));
  expect(lock.skills[guide.id]?.source.commit).toBe(guide.source.commit);
  expect(await readFile(join(cwd, primary, "refs/data"))).toEqual(
    files.get("refs/data"),
  );
});

it("requires explicit adoption or backed-up replacement and keeps foreign bytes", async () => {
  const cwd = await temporaryProject();
  const recoveryHome = await temporaryProject();
  for (const [file, bytes] of files)
    await write(cwd, `${primary}/${file}`, bytes);
  await write(cwd, `${secondary}/extra`, "my edits");
  await mkdir(join(cwd, secondary, "empty"));
  const input = { ...options(cwd), recoveryHome };
  const before = await snapshot(cwd);
  const pending = await planProject(input);
  expect(pending.preview.targets[0]).toMatchObject({
    action: "adopt",
    blocked: true,
  });
  expect(pending.preview.targets[1]).toMatchObject({
    action: "conflict",
    reason: "unmanaged",
    blocked: true,
  });
  await expect(pending.apply(pending.preview)).rejects.toThrow(
    /Resolve target conflicts/,
  );
  expect(await snapshot(cwd)).toEqual(before);
  expect(await snapshot(recoveryHome)).toEqual({});

  const adopted = await lstat(join(cwd, primary));
  const allowed = await planProject({
    ...input,
    decisions: new Map([
      [primary, "adopt"],
      [secondary, "backup"],
    ]),
  });
  const backup = allowed.preview.targets.find(
    ({ path }) => path === secondary,
  )?.backup;
  if (!backup) throw new Error("Missing backup fixture");
  expect(allowed.preview.targets[1]?.files).toContainEqual({
    path: "extra",
    change: "removed",
  });
  expect(await snapshot(recoveryHome)).toEqual({});
  await allowed.apply(allowed.preview);
  expect(await readFile(join(backup, "extra"), "utf8")).toBe("my edits");
  expect((await lstat(join(backup, "empty"))).isDirectory()).toBe(true);
  expect((await lstat(join(cwd, primary))).ino).toBe(adopted.ino);

  await write(cwd, `${secondary}/SKILL.md`, "edited");
  const restore = await planProject({ ...input, intent: { kind: "install" } });
  expect(restore.preview.targets[1]).toMatchObject({
    action: "conflict",
    reason: "modified",
    blocked: true,
    files: [{ path: "SKILL.md", change: "modified" }],
  });
  await expect(restore.apply(restore.preview)).rejects.toThrow(
    /Resolve target conflicts/,
  );
  expect(await readFile(join(cwd, secondary, "SKILL.md"), "utf8")).toBe(
    "edited",
  );
});

it("preserves project bytes on retrieval failure, stale files, unsafe ancestry and guarded contention", async () => {
  const cwd = await temporaryProject();
  const untouched = await snapshot(cwd);
  await expect(
    planProject({
      ...options(cwd),
      stage: async () => {
        throw new Error("fixture network unavailable");
      },
    }),
  ).rejects.toThrow(/network unavailable/);
  expect(await snapshot(cwd)).toEqual(untouched);
  const stale = await planProject(options(cwd));
  await write(cwd, `${primary}/user.txt`, "arrived after approval");
  const changed = await snapshot(cwd);
  await expect(stale.apply(stale.preview)).rejects.toThrow(/changed at/);
  expect(await snapshot(cwd)).toEqual(changed);

  const outside = await temporaryProject();
  const clean = await temporaryProject();
  const unsafe = await planProject(options(clean));
  await symlink(outside, join(clean, ".agents"), "junction");
  const linked = await snapshot(clean);
  await expect(unsafe.apply(unsafe.preview)).rejects.toThrow(/Unsafe/);
  expect(await snapshot(clean)).toEqual(linked);
  expect(await snapshot(outside)).toEqual({});
  const checked = await planProject(options(clean));
  expect(checked.preview.targets[0]).toMatchObject({
    reason: "unsafe",
    blocked: true,
  });

  await write(cwd, ".skillbind-write.lock", "other writer");
  const guarded = await planProject({
    ...options(cwd),
    decisions: new Map([[primary, "backup"]]),
    recoveryHome: outside,
  });
  await expect(guarded.apply(guarded.preview)).rejects.toThrow(
    /Project is locked/,
  );
  expect(await readFile(join(cwd, ".skillbind-write.lock"), "utf8")).toBe(
    "other writer",
  );
  expect(await snapshot(outside)).toEqual({});
});

it.each([secondary, "skillbind.json", "skillbind-lock.json"])(
  "restores the original checkout after a promotion failure at %s",
  async (path) => {
    const cwd = await temporaryProject();
    await write(cwd, ".agents/skills/foreign/SKILL.md", "foreign");
    const before = await snapshot(cwd);
    move.mockImplementation(async (source, target) => {
      if (
        String(source).endsWith(`${sep}after`) &&
        String(target).endsWith(path.split("/").join(sep))
      )
        throw new Error("injected promotion failure");
      await disk.rename(source, target);
    });
    const plan = await planProject(options(cwd));
    await expect(plan.apply(plan.preview)).rejects.toThrow(
      /injected promotion/,
    );
    expect(await snapshot(cwd)).toEqual(before);
  },
);

it("rolls back both existing state and content when replacing the lock fails", async () => {
  const cwd = await temporaryProject();
  await install(cwd);
  const before = await snapshot(cwd);
  const plan = await planProject({
    ...options(cwd),
    intent: { kind: "configure", config: { ...config, skills: [] } },
  });
  move.mockImplementation(async (source, target) => {
    if (
      String(source).endsWith(`${sep}after`) &&
      String(target).endsWith("skillbind-lock.json")
    )
      throw new Error("injected replacement failure");
    await disk.rename(source, target);
  });
  await expect(plan.apply(plan.preview)).rejects.toThrow(
    /injected replacement/,
  );
  expect(await snapshot(cwd)).toEqual(before);
});

it("rolls back a cancellation after successful target promotion", async () => {
  const cwd = await temporaryProject();
  const cancellation = new AbortController();
  const plan = await planProject({
    ...options(cwd),
    signal: cancellation.signal,
  });
  move.mockImplementation(async (source, target) => {
    await disk.rename(source, target);
    if (String(source).endsWith(`${sep}after`)) cancellation.abort();
  });
  await expect(plan.apply(plan.preview)).rejects.toMatchObject({
    name: "AbortError",
  });
  expect(await snapshot(cwd)).toEqual({});
});

it("retains parked originals and reports recovery when rollback would overwrite new content", async () => {
  const cwd = await temporaryProject();
  await install(cwd);
  const input = options(cwd);
  const plan = await planProject({
    ...input,
    intent: { kind: "configure", config: { ...config, skills: [] } },
  });
  move.mockImplementation(async (source, target) => {
    if (
      String(source).endsWith(primary.split("/").join(sep)) &&
      String(target).endsWith(`${sep}before`)
    ) {
      await write(cwd, `${secondary}/concurrent.txt`, "keep this edit");
      throw new Error("injected second removal failure");
    }
    await disk.rename(source, target);
  });
  const error = await plan.apply(plan.preview).catch((error: unknown) => error);
  expect(error).toBeInstanceOf(Error);
  expect(String(error)).toContain("Could not finish rollback");
  expect(await readFile(join(cwd, secondary, "concurrent.txt"), "utf8")).toBe(
    "keep this edit",
  );
  const parent = join(cwd, ".claude/skills");
  const workspace = (await readdir(parent)).find((path) =>
    path.startsWith(".skillbind-"),
  );
  if (!workspace) throw new Error("Missing retained transaction fixture");
  expect(String(error)).toContain(join(".claude", "skills", workspace));
  expect(String(error)).toContain(".skillbind-write.lock");
  expect(await readFile(join(cwd, ".skillbind-write.lock"), "utf8")).toBe("");
  expect(await readFile(join(parent, workspace, "before", "SKILL.md"))).toEqual(
    files.get("SKILL.md"),
  );
  expect(
    parseLock(await readFile(join(cwd, "skillbind-lock.json"))).skills[
      guide.id
    ],
  ).toBeDefined();
});

it("retains and reports a late edit to a parked original during successful commit cleanup", async () => {
  const cwd = await temporaryProject();
  await install(cwd);
  const plan = await planProject({
    ...options(cwd),
    intent: { kind: "configure", config: { ...config, skills: [] } },
  });
  let parked = "";
  move.mockImplementation(async (source, target) => {
    await disk.rename(source, target);
    if (String(source) === join(await disk.realpath(cwd), primary))
      parked = String(target);
    if (
      String(source).endsWith(`${sep}after`) &&
      String(target).endsWith("skillbind-lock.json")
    )
      await disk.writeFile(join(parked, "SKILL.md"), "late editor save");
  });
  const result = await plan
    .apply(plan.preview)
    .catch((error: unknown) => error);
  expect(String(result)).toContain("Applied changes, but cleanup failed");
  expect(String(result)).toContain(parked.slice(0, -"/before".length));
  expect(await readFile(join(parked, "SKILL.md"), "utf8")).toBe(
    "late editor save",
  );
  expect(
    parseLock(await readFile(join(cwd, "skillbind-lock.json"))).skills,
  ).toEqual({});
});

it("blocks a target containing a nested .env before opening the file or staging a replacement", async () => {
  const cwd = await temporaryProject();
  await write(cwd, `${primary}/nested/.env`, "synthetic fixture");
  vi.mocked(open).mockClear();
  const input = options(cwd);
  const plan = await planProject(input);
  expect(plan.preview.targets[0]).toMatchObject({
    reason: "unsafe",
    blocked: true,
  });
  expect(input.stage).not.toHaveBeenCalled();
  expect(
    vi.mocked(open).mock.calls.some(([path]) => String(path).endsWith(".env")),
  ).toBe(false);
  await expect(plan.apply(plan.preview)).rejects.toThrow(
    /Resolve target conflicts/,
  );
});

it("reconciles manually edited agents with historical pins and preserves ambiguous destinations", async () => {
  const cwd = await temporaryProject();
  const oldConfig = { ...config, agents: ["codex"] } satisfies ProjectConfig;
  const initial = await planProject({
    ...options(cwd),
    intent: { kind: "configure", config: oldConfig },
  });
  await initial.apply(initial.preview);
  await write(cwd, `${primary}/keep`, "user file");
  const edited = { ...config, agents: ["claude-code"] } satisfies ProjectConfig;
  await write(cwd, "skillbind.json", JSON.stringify(edited));
  const newer = skill("new-version", {
    id: guide.id,
    installName: guide.installName,
  });
  const input = {
    ...options(cwd),
    catalog: new Map([[guide.id, newer]]),
    history: new Map([[guide.id, [{ skill: guide }]]]),
    intent: { kind: "configure", config: edited } as const,
  };
  await expect(
    planProject({ ...input, intent: { kind: "install" } }),
  ).rejects.toThrow(/destinations/);
  const reconciled = await planProject(input);
  expect(reconciled.preview.preservedTargets).toEqual([primary]);
  expect(reconciled.preview.targets).toMatchObject([
    {
      path: secondary,
      action: "create",
      desired: { commit: guide.source.commit },
    },
  ]);
  await reconciled.apply(reconciled.preview);
  expect(await readFile(join(cwd, primary, "keep"), "utf8")).toBe("user file");
  const restored = await planProject({ ...input, intent: { kind: "install" } });
  expect(restored.preview.targets).toMatchObject([{ action: "unchanged" }]);

  const lock = parseLock(await readFile(join(cwd, "skillbind-lock.json")));
  const entry = lock.skills[guide.id];
  if (!entry) throw new Error("Missing fixture entry");
  entry.targets = [".agents/skills/foreign"];
  await write(cwd, "skillbind-lock.json", JSON.stringify(lock));
  await expect(planProject(input)).rejects.toThrow(/destinations/);
});

it.skipIf(process.platform === "win32")(
  "installs executable resources and preserves file permissions in recovery",
  async () => {
    const cwd = await temporaryProject();
    const recoveryHome = await temporaryProject();
    await write(cwd, `${primary}/tool`, "original tool bytes");
    await disk.chmod(join(cwd, primary, "tool"), 0o751);
    const plan = await planProject({
      ...options(cwd),
      recoveryHome,
      decisions: new Map([[primary, "backup"]]),
    });
    const backup = plan.preview.targets[0]?.backup;
    if (!backup) throw new Error("Missing backup fixture");
    await plan.apply(plan.preview);
    expect((await lstat(join(backup, "tool"))).mode & 0o777).toBe(0o751);
    for (const target of [primary, secondary]) {
      expect((await lstat(join(cwd, target, "refs/data"))).mode & 0o777).toBe(
        0o700,
      );
      expect((await lstat(join(cwd, target, "SKILL.md"))).mode & 0o777).toBe(
        0o600,
      );
    }
  },
);
