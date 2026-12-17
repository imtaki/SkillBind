import assert from "node:assert/strict";
import { execFileSync, execSync } from "node:child_process";
import { createHash } from "node:crypto";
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
    "README.md",
    "dist/catalog.json",
    "dist/clack-core.LICENSE",
    "dist/clack-prompts.LICENSE",
    "dist/cli.mjs",
    "dist/commander.LICENSE",
    "dist/fast-string-truncated-width.LICENSE",
    "dist/fast-string-width.LICENSE",
    "dist/fast-wrap-ansi.LICENSE",
    "dist/schemas/history.schema.json",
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
  assert.ok(Array.isArray(catalog.history));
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
  assert.match(cli("list"), /No SkillBind configuration/);
  assert.throws(() => cli("install"), { status: 2 });
  await writeFile(
    join(fixture, "skillbind.json"),
    JSON.stringify({
      version: 1,
      technologies: [],
      agents: ["codex"],
      skills: [],
      excludedSkills: [],
    }),
  );
  await writeFile(
    join(fixture, "skillbind-lock.json"),
    JSON.stringify({ lockfileVersion: 1, skills: {} }),
  );
  assert.match(cli("list"), /No skills are locked/);
  assert.match(cli("install"), /No changes/);
  assert.match(cli("update", "--dry-run"), /No reviewed updates available/);
  assert.throws(() => cli("add", "missing", "--dry-run"), { status: 2 });

  // Inject a synthetic archive into the disposable installed copy only.
  const archived = {
    id: "fixtures/archived",
    name: "Archived fixture",
    installName: "archived",
    description: "Synthetic packed CLI fixture.",
    publisher: "Fixture",
    trust: "community",
    license: "MIT",
    source: {
      type: "github",
      repository: "fixtures/repository",
      path: "skills/archived",
      commit: "1234567890abcdef".repeat(3).slice(0, 40),
    },
    integrity: `sha256-${"1234567890abcdef".repeat(4)}`,
    dependencies: [],
    conflicts: [],
    noticePaths: [],
  };
  await writeFile(
    join(installed, "dist/catalog.json"),
    JSON.stringify({
      ...catalog,
      history: [
        { id: archived.id, revisions: [{ skill: archived, revoked: true }] },
      ],
    }),
  );
  await writeFile(
    join(fixture, "skillbind.json"),
    JSON.stringify({
      version: 1,
      technologies: [],
      agents: ["codex"],
      skills: [archived.id],
      excludedSkills: [],
    }),
  );
  const archivedLock = JSON.stringify({
    lockfileVersion: 1,
    skills: {
      [archived.id]: {
        name: archived.installName,
        source: archived.source,
        integrity: archived.integrity,
        dependencies: [],
        targets: [".agents/skills/archived"],
      },
    },
  });
  const lockPath = join(fixture, "skillbind-lock.json");
  await writeFile(lockPath, archivedLock);
  assert.match(cli("list"), /Locked pin revoked/);
  assert.throws(() => cli("install"), {
    status: 3,
    stdout: /blocked: revoked/,
  });
  assert.equal(await readFile(lockPath, "utf8"), archivedLock);

  if (process.argv.includes("--keep-artifact")) {
    const bytes = await readFile(join(root, tarball));
    const digest = createHash("sha256").update(bytes).digest("hex");
    const destination = join("artifacts", "release");
    await mkdir(destination, { recursive: true });
    await writeFile(join(destination, tarball), bytes);
    await writeFile(
      join(destination, `${tarball}.sha256`),
      `${digest}  ${tarball}\n`,
    );
    console.log(`Verified package ${join(destination, tarball)}`);
    console.log(`SHA-256 ${digest}`);
  }

  console.log(
    "Packed CLI passed help, version, argument-error, redirected init, lifecycle, catalog, and state-schema smoke checks.",
  );
} finally {
  await rm(root, { force: true, recursive: true });
}
