import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import metadata from "../package.json" with { type: "json" };

const root = await mkdtemp(join(tmpdir(), "skillbind pack "));
const fixture = join(root, "installed project");
const tarball = `${metadata.name}-${metadata.version}.tgz`;
const windows = process.platform === "win32";
const pnpm = (args, options) => {
  const commandOptions = {
    encoding: "utf8",
    timeout: 30_000,
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  };
  // Windows package-manager shims are batch files. Only fixed arguments enter this shell.
  return windows
    ? execSync(`pnpm ${args.join(" ")}`, commandOptions)
    : execFileSync("pnpm", args, commandOptions);
};

try {
  const packArgs = ["pack", "--json", "--pack-destination"];
  const result = JSON.parse(
    windows
      ? pnpm([...packArgs, '"%SKILLBIND_PACK_DIR%"'], {
          env: { ...process.env, SKILLBIND_PACK_DIR: root },
        })
      : pnpm([...packArgs, root]),
  );
  assert.deepEqual(result.files.map(({ path }) => path).sort(), [
    "LICENSE",
    "dist/catalog.json",
    "dist/clack-core.LICENSE",
    "dist/clack-prompts.LICENSE",
    "dist/cli.mjs",
    "dist/commander.LICENSE",
    "dist/fast-string-truncated-width.LICENSE",
    "dist/fast-string-width.LICENSE",
    "dist/fast-wrap-ansi.LICENSE",
    "dist/schemas/skill.schema.json",
    "dist/schemas/skillbind-lock.schema.json",
    "dist/schemas/skillbind.schema.json",
    "dist/schemas/technology.schema.json",
    "dist/sisteransi.LICENSE",
    "dist/yaml.LICENSE",
    "dist/zod.LICENSE",
    "package.json",
  ]);

  await mkdir(fixture);
  await writeFile(
    join(fixture, "package.json"),
    JSON.stringify({
      private: true,
      dependencies: { [metadata.name]: `file:../${tarball}` },
    }),
  );
  pnpm(["install", "--offline", "--ignore-scripts", "--store-dir", ".store"], {
    cwd: fixture,
  });

  const installed = join(fixture, "node_modules", metadata.name);
  assert.match(
    await readFile(join(installed, "dist/cli.mjs"), "utf8"),
    /^#!\/usr\/bin\/env node\n/,
  );
  assert.match(
    await readFile(join(installed, "dist/commander.LICENSE"), "utf8"),
    /TJ Holowaychuk/,
  );
  const catalog = JSON.parse(
    await readFile(join(installed, "dist/catalog.json"), "utf8"),
  );
  assert.ok(catalog.technologies.some(({ id }) => id === "nextjs"));
  assert.equal(catalog.technologies.length, 40);
  for (const [name, version] of [
    ["skillbind", "version"],
    ["skillbind-lock", "lockfileVersion"],
  ]) {
    const schema = JSON.parse(
      await readFile(
        join(installed, `dist/schemas/${name}.schema.json`),
        "utf8",
      ),
    );
    assert.equal(schema.properties[version].const, 1);
  }
  const cli = (...args) =>
    pnpm(["exec", "skillbind", ...args], { cwd: fixture });
  assert.match(cli("--help"), /^Usage: skillbind \[options\]/);
  assert.equal(cli("--version").trim(), metadata.version);
  assert.throws(() => cli("--unknown"), { status: 2 });
  assert.match(cli("init", "--help"), /--plain/);
  assert.throws(() => cli("init", "--dry-run"), {
    status: 3,
    stderr: /requires an interactive terminal/,
  });
  console.log(
    "Packed CLI passed help, version, argument-error, redirected init, catalog, and state-schema smoke checks.",
  );
} finally {
  await rm(root, { force: true, recursive: true });
}
