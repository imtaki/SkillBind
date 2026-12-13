#!/usr/bin/env node
import { Command, CommanderError } from "commander";
import metadata from "../package.json" with { type: "json" };

export function runCli(
  args: string[],
  writeOut: (message: string) => unknown,
  writeErr: (message: string) => unknown,
): number {
  const command = new Command()
    .name(metadata.name)
    .description(metadata.description)
    .version(metadata.version, "-v, --version")
    .option("--no-color", "disable color")
    .allowExcessArguments(false)
    .configureOutput({ writeOut, writeErr })
    .exitOverride();

  try {
    const safeArgs = args.map((arg) =>
      Array.from(arg, (character) => {
        const code = character.codePointAt(0) ?? 0;
        return code < 32 || (code >= 127 && code <= 159)
          ? `\\x${code.toString(16).padStart(2, "0")}`
          : character;
      }).join(""),
    );
    command.parse(safeArgs, { from: "user" });
    command.outputHelp();
    return 0;
  } catch (error) {
    if (error instanceof CommanderError) return error.exitCode === 0 ? 0 : 2;
    throw error;
  }
}

if (import.meta.main) {
  process.exitCode = runCli(
    process.argv.slice(2),
    (message) => process.stdout.write(message),
    (message) => process.stderr.write(message),
  );
}
