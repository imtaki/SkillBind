import { describe, expect, it } from "vitest";
import metadata from "../package.json" with { type: "json" };
import { runCli } from "../src/cli.js";

async function cli(args: string[]) {
  let stdout = "";
  let stderr = "";
  const status = await runCli(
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

describe("CLI", () => {
  it.each([
    { args: [] },
    { args: ["--help"] },
    { args: ["-h"] },
    { args: ["--no-color"] },
  ])("prints help for $args", async ({ args }) => {
    const result = await cli(args);
    expect(result).toMatchObject({ status: 0, stderr: "" });
    expect(result.stdout).toContain("Usage: skillbind");
  });

  it.each(["-v", "--version"])(
    "prints the package version for %s",
    async (flag) => {
      expect(await cli([flag])).toEqual({
        status: 0,
        stdout: `${metadata.version}\n`,
        stderr: "",
      });
    },
  );

  it.each(["--unknown", "--unknown\n\x1b[2J"])(
    "rejects %j as invalid invocation",
    async (arg) => {
      const result = await cli([arg]);
      expect(result).toMatchObject({ status: 2, stdout: "" });
      expect(result.stderr.trimEnd().split("\n")).toHaveLength(1);
      expect(result.stderr).toMatch(/^error: /);
      expect(result.stderr).not.toContain("\x1b");
    },
  );

  it("fails promptly when init input is redirected", async () => {
    expect(await cli(["init", "--yes", "--dry-run"])).toEqual({
      status: 3,
      stdout: "",
      stderr: "error: skillbind init requires an interactive terminal.\n",
    });
  });
});
