#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { Command, CommanderError } from "commander";
import metadata from "../package.json" with { type: "json" };
import { initialize } from "./commands/init.ts";
import { InvalidSkillArgument, runLifecycle } from "./commands/lifecycle.ts";
import { InvalidProjectState } from "./config/state.ts";
import type { CatalogBundle } from "./registry/pins.ts";
import {
  Cancelled,
  createTerminal,
  InteractionRequired,
  type Terminal,
  terminalText,
} from "./ui/terminal.ts";

type Flags = { dryRun?: boolean; yes?: boolean; plain?: boolean };
type Lifecycle = Parameters<typeof runLifecycle>[0]["command"];
type Action = {
  name: "init" | "configure" | Lifecycle;
  flags: Flags;
  id?: string;
};

export async function runCli(
  args: string[],
  writeOut: (message: string) => unknown,
  writeErr: (message: string) => unknown,
): Promise<number> {
  const command = new Command()
    .name(metadata.name)
    .description(metadata.description)
    .version(metadata.version, "-v, --version")
    .option("--no-color", "disable color")
    .addHelpText("after", "\nRun skillbind init to set up this project.")
    .allowExcessArguments(false)
    .configureOutput({ writeOut, writeErr })
    .exitOverride()
    .action(() => {});

  const action: { selected?: Action } = {};
  function register(
    name: Action["name"],
    description: string,
    takesId = false,
  ) {
    const subcommand = command
      .command(name)
      .description(description)
      .allowExcessArguments(false);
    if (name !== "list")
      subcommand
        .option("--dry-run", "preview the verified plan without writing")
        .option("-y, --yes", "approve safe changes")
        .option("--plain", "use numbered prompts");
    if (takesId) subcommand.argument("[id]", "reviewed skill ID");
    subcommand.action((first: unknown) => {
      action.selected = {
        name,
        flags: subcommand.opts<Flags>(),
        ...(takesId && typeof first === "string" ? { id: first } : {}),
      };
    });
  }
  register("init", "detect and configure the current project");
  register("list", "inspect local skills and locked revisions");
  register("install", "restore the exact locked skills");
  register("configure", "edit the current project selections");
  register("add", "add reviewed skills to the project", true);
  register("remove", "remove selected skill roots", true);
  register("update", "advance locked skills to reviewed revisions", true);
  const abort = new AbortController();
  const interrupt = () => abort.abort(new Cancelled());
  try {
    command.parse(args.map(terminalText), { from: "user" });
    if (!action.selected) {
      command.outputHelp();
      return 0;
    }

    const { name, flags, id } = action.selected;
    const interactive = Boolean(process.stdin.isTTY && process.stdout.isTTY);
    if ((name === "init" || name === "configure") && !interactive)
      throw new InteractionRequired(
        `skillbind ${name} requires an interactive terminal.`,
      );
    const requiresTerminal = () => {
      throw new InteractionRequired(
        "This plan requires approval in an interactive terminal.",
      );
    };
    process.on("SIGINT", interrupt);
    process.on("SIGTERM", interrupt);
    const ui: Terminal =
      interactive && name !== "list"
        ? createTerminal(
            process.stdin,
            process.stdout,
            abort.signal,
            Boolean(flags.plain),
          )
        : {
            line: (message) => {
              writeOut(`${terminalText(message)}\n`);
            },
            choose: requiresTerminal,
            pick: requiresTerminal,
            close: () => {},
          };
    try {
      const { technologies, skills, history } = JSON.parse(
        await readFile(new URL("./catalog.json", import.meta.url), "utf8"),
      ) as CatalogBundle;
      const options = {
        cwd: process.cwd(),
        technologies,
        skills,
        history: new Map(history.map(({ id, revisions }) => [id, revisions])),
        ui,
        dryRun: Boolean(flags.dryRun),
        yes: Boolean(flags.yes),
        signal: abort.signal,
      };
      const result =
        name === "init" || name === "configure"
          ? await initialize({ ...options, configure: name === "configure" })
          : await runLifecycle({
              ...options,
              command: name,
              interactive,
              ...(id === undefined ? {} : { id }),
            });
      if (result === 3)
        writeErr(
          "error: Resolve the listed conflicts before applying changes.\n",
        );
      return result;
    } finally {
      ui.close();
      process.off("SIGTERM", interrupt);
      process.off("SIGINT", interrupt);
    }
  } catch (error) {
    if (error instanceof CommanderError) return error.exitCode === 0 ? 0 : 2;
    if (error instanceof Cancelled) {
      writeErr("Cancelled.\n");
      return 130;
    }
    writeErr(
      `error: ${terminalText(error instanceof Error ? error.message : String(error))}\n`,
    );
    if (error instanceof InteractionRequired) return 3;
    return error instanceof InvalidProjectState ||
      error instanceof InvalidSkillArgument
      ? 2
      : 1;
  }
}

if (import.meta.main) {
  if (process.argv.includes("--no-color") || "NO_COLOR" in process.env) {
    delete process.env.FORCE_COLOR;
    process.env.NO_COLOR = "1";
  }
  process.exitCode = await runCli(
    process.argv.slice(2),
    (message) => process.stdout.write(message),
    (message) => process.stderr.write(message),
  );
}
