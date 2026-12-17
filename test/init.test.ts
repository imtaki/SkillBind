import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { setImmediate } from "node:timers/promises";
import type { ReadStream, WriteStream } from "node:tty";
import { expect, it, vi } from "vitest";
import { initialize } from "../src/commands/init.ts";
import { InvalidProjectState } from "../src/config/state.ts";
import { hashFiles } from "../src/installer/payload.ts";
import { Cancelled, createTerminal } from "../src/ui/terminal.ts";
import { skill, technology } from "./catalog-fixtures.ts";
import { snapshot, temporaryProject, write } from "./project.ts";

function streams(columns = 80) {
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    isRaw: false,
    setRawMode: vi.fn(),
  });
  const output = Object.assign(new PassThrough(), {
    isTTY: true,
    columns,
    rows: 12,
  });
  let contents = "";
  output.on("data", (chunk: Buffer) => {
    contents += chunk.toString();
  });
  return {
    input: input as unknown as ReadStream,
    output: output as unknown as WriteStream,
    screen: () => contents,
    close: () => {
      input.destroy();
      output.destroy();
    },
  };
}

function wizard(
  cwd: string,
  lines: string[],
  options: { dryRun?: boolean; yes?: boolean; configure?: boolean } = {},
) {
  const terminal = streams();
  const signal = AbortSignal.timeout(5000);
  const ui = createTerminal(terminal.input, terminal.output, signal, true);
  const files = new Map([
    ["SKILL.md", Buffer.from("---\nname: main\n---\nFixture\n")],
    ["scripts/helper.sh", Buffer.from("fixture")],
  ]);
  const main = skill("main", {
    name: "Main skill",
    integrity: hashFiles(files),
    dependencies: ["fixtures/shared"],
  });
  const shared = skill("shared", { integrity: hashFiles(files) });
  const declined = skill("declined", { integrity: hashFiles(files) });
  const technologies = [
    technology("nextjs", {
      name: "Next.js",
      detection: { packages: ["next"] },
      recommendations: [
        {
          skill: main.id,
          reason: "Next.js application",
          priority: "recommended",
        },
        {
          skill: declined.id,
          reason: "Optional workflow guidance",
          priority: "recommended",
        },
      ],
    }),
  ];
  const modes = new Map([
    ["SKILL.md", 0o600],
    ["scripts/helper.sh", 0o700],
  ]);
  const stage = vi.fn(async () => ({ files, modes }));
  terminal.input.end(`${lines.join("\n")}\n`);
  const result = initialize({
    cwd,
    technologies,
    skills: [main, shared, declined],
    ui,
    signal,
    stage,
    dryRun: options.dryRun ?? false,
    yes: options.yes ?? false,
    configure: options.configure ?? false,
  }).finally(() => {
    ui.close();
    terminal.close();
  });
  return { result, stage, screen: terminal.screen };
}

it("previews, cancels, applies shared targets and restores without unnecessary writes", async () => {
  const root = await temporaryProject();
  await write(root, "package.json", '{"dependencies":{"next":"1"}}');
  await write(root, ".codex/config.toml", "");
  const before = await snapshot(root);
  // Use detection, select Claude Code and Cursor, inspect Main, and decline the second root.
  const setup = ["1", "1", "3", "", "d 1", "1", "2", ""];
  const preview = wizard(root, setup, { dryRun: true, yes: true });
  await expect(preview.result).resolves.toBe(0);
  expect(preview.screen()).toContain("License MIT");
  expect(preview.screen()).toContain("added scripts/helper.sh");
  expect(preview.screen()).toContain(
    "Dependency fixtures/shared required by fixtures/main",
  );
  expect(preview.screen()).toContain("Create .claude/skills/main");
  expect(preview.screen()).toContain("Create .agents/skills/main");
  expect(await snapshot(root)).toEqual(before);

  const cancelled = wizard(root, [...setup, "1"]);
  await expect(cancelled.result).rejects.toBeInstanceOf(Cancelled);
  expect(await snapshot(root)).toEqual(before);

  const applied = wizard(root, [...setup, "3", "", "2"]);
  await expect(applied.result).resolves.toBe(0);
  expect(applied.screen()).toContain("2 skills in 4 directories");
  expect(
    JSON.parse(await readFile(join(root, "skillbind.json"), "utf8")),
  ).toEqual({
    version: 1,
    technologies: ["nextjs"],
    agents: ["claude-code", "codex", "cursor"],
    skills: ["fixtures/main"],
    excludedSkills: ["fixtures/declined"],
  });

  const after = await snapshot(root);
  const restore = wizard(root, ["2"]);
  await expect(restore.result).resolves.toBe(0);
  expect(restore.screen()).toContain("No changes.");
  expect(restore.stage).not.toHaveBeenCalled();
  expect(await snapshot(root)).toEqual(after);

  const configure = wizard(root, ["1", "", "", "", ""], {
    configure: true,
    dryRun: true,
  });
  await expect(configure.result).resolves.toBe(0);
  expect(configure.screen()).toContain("Choose which exclusions to keep");
  expect(configure.screen()).toContain("Create .agents/skills/declined");
  expect(await snapshot(root)).toEqual(after);
});

it("can initialize a blank project and treats EOF during approval as cancellation", async () => {
  const root = await temporaryProject();
  await expect(wizard(root, ["", "2", "", ""]).result).rejects.toBeInstanceOf(
    Cancelled,
  );
  expect(await snapshot(root)).toEqual({});
  const approved = wizard(root, ["", "2", "", "", "2"]);
  await expect(approved.result).resolves.toBe(0);
  expect(Object.keys(await snapshot(root)).sort()).toEqual([
    "skillbind-lock.json",
    "skillbind.json",
  ]);
});

it("requires explicit adoption and final approval even with --yes", async () => {
  const root = await temporaryProject();
  await write(root, "package.json", '{"dependencies":{"next":"1"}}');
  await write(root, ".codex/config.toml", "");
  const unmanaged = ".agents/skills/main";
  await write(root, `${unmanaged}/SKILL.md`, "---\nname: main\n---\nFixture\n");
  await write(root, `${unmanaged}/scripts/helper.sh`, "fixture");
  const before = await snapshot(root);
  const setup = ["1", "", "2", ""];
  const preview = wizard(root, setup, { dryRun: true, yes: true });
  await expect(preview.result).resolves.toBe(3);
  expect(preview.screen()).toContain(`Adopt ${unmanaged} [blocked`);
  const kept = wizard(root, [...setup, "1"], { yes: true });
  await expect(kept.result).resolves.toBe(3);
  const cancelled = wizard(root, [...setup, "2", "1"], { yes: true });
  await expect(cancelled.result).rejects.toBeInstanceOf(Cancelled);
  expect(await snapshot(root)).toEqual(before);
  const approved = wizard(root, [...setup, "2", "2"], { yes: true });
  await expect(approved.result).resolves.toBe(0);
  expect((await snapshot(root))[`${unmanaged}/SKILL.md`]).toBe(
    before[`${unmanaged}/SKILL.md`],
  );
});

it("rejects state edits made during the wizard before staging", async () => {
  const root = await temporaryProject();
  const terminal = streams();
  const signal = AbortSignal.timeout(5000);
  const ui = createTerminal(terminal.input, terminal.output, signal, true);
  const pick = ui.pick;
  const stage = vi.fn();
  try {
    terminal.input.end("\n2\n\n");
    await expect(
      initialize({
        cwd: root,
        technologies: [],
        skills: [],
        dryRun: false,
        yes: true,
        signal,
        stage,
        ui: {
          ...ui,
          async pick(options) {
            if (options.required)
              await write(root, "skillbind.json", "unexpected");
            return pick(options);
          },
        },
      }),
    ).rejects.toBeInstanceOf(InvalidProjectState);
    expect(await readFile(join(root, "skillbind.json"), "utf8")).toBe(
      "unexpected",
    );
    expect(stage).not.toHaveBeenCalled();
  } finally {
    ui.close();
    terminal.close();
  }
});

it("handles grouped keyboard search, resize, details and interruption at 36 columns", async () => {
  vi.stubEnv("TERM", "xterm-256color");
  const terminal = streams(36);
  const ui = createTerminal(
    terminal.input,
    terminal.output,
    AbortSignal.timeout(5000),
    false,
  );
  const options = {
    message: "Choose technologies",
    selected: ["react"],
    details: true,
    items: [
      { value: "react", label: "React", group: "Frontend" },
      {
        value: "node",
        label: "Node.js",
        aliases: ["Runtime"],
        group: "Backend",
      },
    ],
  };
  try {
    const result = ui.pick(options);
    for (const keys of ["\x1b[D", "\x1b[C", "RuNtImE", "\x1b[B", " ", "\x04"]) {
      terminal.input.write(keys);
      terminal.output.emit("resize");
      await setImmediate();
    }
    await expect(result).resolves.toEqual({
      action: "details",
      selected: ["react", "node"],
      item: "node",
    });
    expect(terminal.screen()).toContain("2 selected");
    expect(terminal.screen()).toContain("+ Frontend");
    expect(terminal.screen()).toContain("Ctrl+U clear");
    const escapeCharacter = String.fromCharCode(27);
    expect(terminal.screen()).not.toMatch(
      new RegExp(`${escapeCharacter}\\[\\d+(;\\d+)*m`),
    );
    const interrupted = ui.pick(options);
    terminal.input.write("\x03");
    await expect(interrupted).rejects.toBeInstanceOf(Cancelled);
    expect(terminal.input.setRawMode).toHaveBeenLastCalledWith(false);
  } finally {
    ui.close();
    terminal.close();
    vi.unstubAllEnvs();
  }
});

it("refreshes automatic choices after changing the stack and keeps manual choices", async () => {
  const root = await temporaryProject();
  const added = wizard(root, [
    "",
    "2",
    "",
    "back",
    "back",
    "1",
    "",
    "",
    "2",
    "",
    "2",
  ]);
  await expect(added.result).resolves.toBe(0);
  expect(
    JSON.parse(await readFile(join(root, "skillbind.json"), "utf8")).skills,
  ).toEqual(["fixtures/main"]);

  const other = await temporaryProject();
  // Re-select main explicitly, then remove Next.js. The untouched default drops out.
  const removed = wizard(other, [
    "1",
    "",
    "2",
    "",
    "1",
    "1",
    "back",
    "back",
    "1",
    "",
    "",
    "",
    "2",
  ]);
  await expect(removed.result).resolves.toBe(0);
  expect(
    JSON.parse(await readFile(join(other, "skillbind.json"), "utf8")),
  ).toMatchObject({
    technologies: [],
    skills: ["fixtures/main"],
    excludedSkills: [],
  });
});
