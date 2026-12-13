import { describe, expect, it } from "vitest";
import metadata from "../package.json" with { type: "json" };
import { runCli } from "../src/cli.js";

function cli(args: string[]) {
  let stdout = "";
  let stderr = "";
  const status = runCli(
    args,
    (message) => {
      stdout += message;
    },
    (message) => {
      stderr += message;
    },
  );
  return { status, stdout, stderr };
}

describe("bootstrap CLI", () => {
  it.each([
    { args: [] },
    { args: ["--help"] },
    { args: ["-h"] },
    { args: ["--no-color"] },
  ])("prints help for $args", ({ args }) => {
    const result = cli(args);
    expect(result).toMatchObject({ status: 0, stderr: "" });
    expect(result.stdout).toContain("Usage: skillbind");
  });

  it.each(["-v", "--version"])("prints the package version for %s", (flag) => {
    expect(cli([flag])).toEqual({
      status: 0,
      stdout: `${metadata.version}\n`,
      stderr: "",
    });
  });

  it.each(["init", "--unknown", "--unknown\n\x1b[2J"])(
    "rejects %j as invalid invocation",
    (arg) => {
      const result = cli([arg]);
      expect(result).toMatchObject({ status: 2, stdout: "" });
      expect(result.stderr.trimEnd().split("\n")).toHaveLength(1);
      expect(result.stderr).toMatch(/^error: /);
      expect(result.stderr).not.toContain("\x1b");
    },
  );
});
