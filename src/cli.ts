#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { Command, CommanderError } from "commander";
import metadata from "../package.json" with { type: "json" };
import { initialize } from "./commands/init.ts";
import { InvalidProjectState } from "./config/state.ts";
import type { Skill, Technology } from "./registry/schemas.ts";
import { Cancelled, createTerminal, terminalText } from "./ui/terminal.ts";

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

  let initRequested = false;
  const init = command
    .command("init")
    .description("detect and configure the current project")
    .option("--dry-run", "preview the verified plan without writing")
    .option("-y, --yes", "approve safe changes")
    .option("--plain", "use numbered prompts")
    .allowExcessArguments(false)
    .action(() => {
      initRequested = true;
    });
  const abort = new AbortController();
  const interrupt = () => abort.abort(new Cancelled());
  try {
    command.parse(args.map(terminalText), { from: "user" });
    if (!initRequested) {
      command.outputHelp();
      return 0;
    }

    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      writeErr("error: skillbind init requires an interactive terminal.\n");
      return 3;
    }
    const flags = init.opts<{
      dryRun?: boolean;
      yes?: boolean;
      plain?: boolean;
    }>();
    process.on("SIGINT", interrupt);
    process.on("SIGTERM", interrupt);
    const ui = createTerminal(
      process.stdin,
      process.stdout,
      abort.signal,
      Boolean(flags.plain),
    );
    try {
      const { technologies, skills } = JSON.parse(
        await readFile(new URL("./catalog.json", import.meta.url), "utf8"),
      ) as { technologies: Technology[]; skills: Skill[] };
      const result = await initialize({
        cwd: process.cwd(),
        technologies,
        skills,
        ui,
        dryRun: Boolean(flags.dryRun),
        yes: Boolean(flags.yes),
        signal: abort.signal,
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
    return error instanceof InvalidProjectState ? 2 : 1;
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
